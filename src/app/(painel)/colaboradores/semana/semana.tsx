"use client";

import { Icone, type NomeIcone } from "@/components/icone";
import { Filtro, Filtros } from "@/components/pecas";
import { dinheiroOuZero } from "@/lib/dinheiro";
import { avisar, confirmar } from "@/components/dialogo";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { brl, rotuloDia, rotuloSemana, somarDias, deYmd, segundaDe, vinculoDoTurno } from "@/lib/equipe";
import { AbaDez } from "./aba-dez";
import { ContaDaSemana, ListaPagar, ListaTurno, QuadroLancar, type Pagamento } from "./aba-pagar";
import { AbaPresenca } from "./aba-presenca";
import { EnvelopeCofre } from "./envelope-cofre";
import { ArquivoPix, type CandidatoPix } from "./arquivo-pix";
import { LigarPagamento, deOnde, sugestaoPara, type PagoFora, type QuemFalta } from "./ligar-pagamento";
import { desfazerAcerto, desfazerLigacaoPagamento, ligarPagamentoFeito } from "./actions";
import { JanelaAdiantamento, JanelaFree, type Adiantamento } from "./janelas-semana";
import { diaMes, plural, type Desfazivel, type ExtraSem, type FiltroTurno, type Ligado, type LinhaPagar, type Pessoa } from "./linha";
import { PainelPessoa } from "./painel-pessoa";
import type { PagoConfirmado } from "./pix-lote-actions";
import { useGuardado } from "@/lib/use-guardado";
import { descreverQuantidades, envelopeAceito, montarEnvelope, montarEnvelopes, tetoDoEnvelope, valorDe, valorDoEnvelope, type Quantidades } from "@/lib/cofre";
import { criarEsporadico, excluirAdiantamento, excluirDezPorCento, lancarComplementoSemana, lancarPagamentosSemana, marcarPresenca, preencherEscalaFixa, presencasDaSemana, registrarAdiantamento, tirarDoCofrePagos, salvarDezPorCento, salvarExtra, type Turno } from "./actions";
import { repartirDez } from "@/lib/dez-repartir";
import { pareceVersaoVelha, recarregarUmaVez } from "@/components/vigia-versao";

type Presenca = { colaborador_id: string; data: string; turno: Turno };
// divisao: quem entrava na divisão daquela noite e com que peso, congelado no
// primeiro pagamento da semana (EQP-02). Sem ela, vale a configuração de hoje.
type Dez = { data: string; valor: number; pagar_em: string; origem?: string; desconto_pct?: number; divisao?: Record<string, number> | null };
// Linha do painel de 10%: valor como texto (digitação) + em que semana é pago.
type DezLinha = { data: string; valor: string; pagar_em: string; origem?: string; desconto_pct: number; divisao?: Record<string, number> | null };

const chave = (id: string, data: string, turno: Turno) => `${id}|${data}|${turno}`;
// Recado guardado no navegador quando a tela recarrega no meio das marcações.
const AVISO_MARCAS = "semana-aviso-marcas";
// A própria tela mandou recarregar (versão nova): aí o navegador não pergunta "sair?".
let recarregandoPorVersao = false;

/** Dia fora da escala da pessoa no turno (sem escala cadastrada = nunca é "fora"). */
function foraDaEscala(p: Pessoa, turno: Turno, dow: number) {
  const escala = (turno === "dia" ? p.dias_dia : p.dias_noite) ?? [];
  return escala.length > 0 && !escala.includes(dow);
}

const numBRtxt = dinheiroOuZero;
const fmtNum = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Pago = { id?: string; colaborador_id: string; valor: number; lancamento_id: string | null; desconto: number };
type Aba = "presenca" | "dez" | "pagar";

export function SemanaClient({
  segunda, dias, abaInicial = "presenca", pessoas, presencasIniciais, dezIniciais, servicoCaixa = {}, descontoDezPadrao = 0, pagos, fiadoPor, extrasIniciais, adiantamentos, inativos10 = [], novos10 = [], batidasPonto = [], pontoSemPessoa = [], cofreSaldo = null, pagosParaCofre = [], ligados = [], desfaziveis = [], pagosFora = [],
}: {
  /** O que dá pra desfazer: o último lançamento de cada pessoa. */
  desfaziveis?: Desfazivel[];
  /** Acertos desta semana ligados a um pagamento do caixa ou do cofre (dá pra desfazer a ligação). */
  ligados?: Ligado[];
  /** Pagamentos já feitos pelo caixa ou pelo cofre, ainda sem ligação com acerto ("Já foi pago"). */
  pagosFora?: PagoFora[];
  /** Já pagos em dinheiro nesta semana sem ter saído do cofre (dá pra tirar agora). */
  pagosParaCofre?: string[];
  /** Saldo do cofre por nota (null = cofre não começou): o acerto e o adiantamento podem sair dele. */
  cofreSaldo?: Quantidades | null;
  /** Batidas do relógio de ponto da semana (migration 0221). */
  batidasPonto?: { colaborador_id: string; data: string; turno: Turno; hora: string }[];
  /** Batidas sem colaborador ligado (CPF não cadastrado). */
  pontoSemPessoa?: { nome: string | null; cpf: string; n: number }[];
  /** Desativados que trabalharam nas noites de 10%: entram só na divisão. */
  inativos10?: { id: string; peso_10: number | null }[];
  /** Cadastrados (com 10%) depois que a divisão da semana congelou: entram com a configuração de hoje. */
  novos10?: string[];
  segunda: string;
  dias: string[];
  abaInicial?: Aba;
  pessoas: Pessoa[];
  presencasIniciais: Presenca[];
  dezIniciais: Dez[];
  /** 10% cobrado no caixa por noite (data → valor), migration 0250. */
  servicoCaixa?: Record<string, number>;
  /** % do 10% que fica pra casa (custos de nota e cartão) nas noites novas, migration 0256. */
  descontoDezPadrao?: number;
  pagos: Pago[];
  fiadoPor: Record<string, { valor: number; n: number }>;
  extrasIniciais: { colaborador_id: string; valor: number; motivo: string | null; turno: Turno; desconto?: number; desconto_motivo?: string | null }[];
  adiantamentos: Adiantamento[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // Adiantamentos em aberto por pessoa. Diferente do fiado, saem no acerto por
  // padrão (a caixinha já vem marcada) — dar adiantamento é exatamente isso.
  const adiantPor = useMemo(() => {
    const o: Record<string, { valor: number; n: number }> = {};
    for (const a of adiantamentos) {
      const x = (o[a.colaborador_id] ??= { valor: 0, n: 0 });
      x.valor = Math.round((x.valor + Number(a.valor)) * 100) / 100;
      x.n++;
    }
    return o;
  }, [adiantamentos]);
  const [descontarAdiant, setDescontarAdiant] = useState<Set<string>>(() => new Set(adiantamentos.map((a) => a.colaborador_id)));
  // Recado no pé da tela: o que deu certo ou o que falhou, um por vez.
  const [recado, setRecado] = useState<{ texto: string; erro?: boolean; contas?: boolean } | null>(null);
  const setErro = (texto: string | null) => setRecado(texto ? { texto, erro: true } : null);
  const setMsg = (texto: string, contas = false) => setRecado({ texto, contas });
  const [adiantAberto, setAdiantAberto] = useState(false);
  const [semCofre, setSemCofre] = useState<Set<string>>(new Set());
  const [envFixo, setEnvFixo] = useState<Record<string, Quantidades>>({});
  const [ajustando, setAjustando] = useState<{ id: string; nome: string; alvo: number; ate?: number } | null>(null);
  const [adiantPessoa, setAdiantPessoa] = useState("");
  const [adiantValor, setAdiantValor] = useState("");
  const [adiantData, setAdiantData] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [adiantMotivo, setAdiantMotivo] = useState("");
  // Adiantamento em dinheiro sai do cofre (pedido do Rafael, 09/11): vem marcado
  // quando o cofre já começou; o sistema sugere as notas.
  const [adiantCofre, setAdiantCofre] = useState(!!cofreSaldo);
  const [adiantEnvFixo, setAdiantEnvFixo] = useState<Quantidades | null>(null);
  const adiantV = numBRtxt(adiantValor);
  const adiantEnv: Quantidades | null =
    cofreSaldo && adiantCofre && adiantV > 0
      ? adiantEnvFixo && Math.abs(valorDe(adiantEnvFixo) - adiantV) < 0.005 ? adiantEnvFixo : montarEnvelope(Math.round(adiantV * 100), cofreSaldo)
      : null;
  function registrarAdiant() {
    const p = pessoas.find((x) => x.id === adiantPessoa);
    const v = numBRtxt(adiantValor);
    if (!p || !(v > 0)) { setErro("Escolha a pessoa e informe o valor do adiantamento."); return; }
    const doCofre = !!cofreSaldo && adiantCofre;
    if (doCofre && !adiantEnv) { setErro("O cofre não tem notas pra fechar esse valor. Ajuste as notas ou desmarque \"do cofre\"."); return; }
    start(async () => {
      const r = await registrarAdiantamento(p.id, p.nome, v, adiantData, adiantMotivo, doCofre ? adiantEnv : null);
      if (r.erro) { setErro(r.erro); return; }
      setDescontarAdiant((s) => new Set(s).add(p.id));
      setAdiantValor(""); setAdiantMotivo(""); setAdiantEnvFixo(null);
      setMsg(`Adiantamento de ${brl(v)} registrado para ${p.nome}${doCofre ? " (saiu do cofre)" : ""}. Sai no próximo acerto.`);
      router.refresh();
    });
  }
  // Extra e desconto por pessoa na semana (valor + motivo; extra tem turno).
  const [extrasSem, setExtrasSem] = useState<Record<string, ExtraSem>>(() => {
    const o: Record<string, ExtraSem> = {};
    for (const e of extrasIniciais)
      o[e.colaborador_id] = {
        valor: Number(e.valor) ? fmtNum(Number(e.valor)) : "",
        motivo: e.motivo ?? "",
        turno: e.turno === "dia" ? "dia" : "noite",
        desconto: Number(e.desconto) ? fmtNum(Number(e.desconto)) : "",
        descMotivo: e.desconto_motivo ?? "",
      };
    return o;
  });
  // Turno padrão do extra: quem é só de dia → dia; os demais → noite.
  const turnoPadraoExtra = (p: Pessoa): Turno => (p.turno === "dia" ? "dia" : "noite");
  const extraDe = (p: Pessoa): ExtraSem => extrasSem[p.id] ?? { valor: "", motivo: "", turno: turnoPadraoExtra(p), desconto: "", descMotivo: "" };
  // O extra grava à parte do resto da tela: com o campo aberto, o clique em
  // "Lançar" também tira o foco do campo, e travar o botão nessa hora perdia o
  // clique. Quem lança espera esta gravação terminar.
  const extraGravado = useRef<Record<string, string>>({});
  const extraIndo = useRef<Promise<boolean>>(Promise.resolve(true));
  const [extrasIndo, setExtrasIndo] = useState(0);
  function salvarExtraDe(p: Pessoa, patch?: Partial<ExtraSem>) {
    const e = { ...extraDe(p), ...patch };
    const v = numBRtxt(e.valor);
    const d = numBRtxt(e.desconto);
    setExtrasSem((o) => ({ ...o, [p.id]: { ...e, valor: v ? fmtNum(v) : "", desconto: d ? fmtNum(d) : "" } }));
    const marca = (valor: number, motivo: string, turno: string, desconto: number, dm: string) => JSON.stringify([valor, motivo.trim(), turno, desconto, dm.trim()]);
    const era = extrasIniciais.find((x) => x.colaborador_id === p.id);
    const gravado = extraGravado.current[p.id] ?? marca(Number(era?.valor) || 0, era?.motivo ?? "", era ? (era.turno === "dia" ? "dia" : "noite") : turnoPadraoExtra(p), Number(era?.desconto) || 0, era?.desconto_motivo ?? "");
    const agora = marca(v || 0, e.motivo, e.turno, d || 0, e.descMotivo);
    if (agora === gravado) return;
    extraGravado.current[p.id] = agora;
    setExtrasIndo((n) => n + 1);
    const antes = extraIndo.current;
    extraIndo.current = (async () => {
      await antes;
      let erro: string | undefined;
      try {
        erro = (await salvarExtra(segunda, p.id, v, e.motivo, e.turno, d, e.descMotivo)).erro ?? undefined;
      } catch {
        erro = `Não salvei o extra de ${p.nome}. Confira a internet e tente de novo.`;
      }
      setExtrasIndo((n) => n - 1);
      if (erro) { extraGravado.current[p.id] = ""; setErro(erro); }
      return !erro;
    })();
  }
  // Soma por pessoa (pode ter o lançamento da semana + complementos).
  const pagoDe = useMemo(() => {
    const m = new Map<string, { valor: number; desconto: number; n: number }>();
    for (const p of pagos) {
      const a = m.get(p.colaborador_id) ?? { valor: 0, desconto: 0, n: 0 };
      a.valor = Math.round((a.valor + Number(p.valor)) * 100) / 100;
      a.desconto = Math.round((a.desconto + Number(p.desconto || 0)) * 100) / 100;
      a.n++;
      m.set(p.colaborador_id, a);
    }
    return m;
  }, [pagos]);
  // Esqueceu algo depois de lançar: lança só a diferença.
  async function lancarDiferenca(p: Pessoa, diferenca: number) {
    const ex = extrasSem[p.id];
    const detalhe = ex?.motivo ? `extra ${ex.motivo}` : "valor esquecido";
    if (!await confirmar(`Lançar mais ${brl(diferenca)} pra ${p.nome} (semana ${rotuloSemana(segunda)}) no Contas a pagar${jaPago ? ", já marcado como pago" : ""}?`)) return;
    if (!(await extraIndo.current)) return;
    start(async () => {
      const r = await lancarComplementoSemana(segunda, p.id, p.nome, diferenca, detalhe, { jaPago, data: dataPag, forma: formaPag || null });
      if ("erro" in r && r.erro) setErro(r.erro);
      else setMsg(`Diferença de ${brl(diferenca)} lançada para ${p.nome}.`, true);
      router.refresh();
    });
  }
  const [desmarcados, setDesmarcados] = useState<Set<string>>(new Set()); // quem NÃO lançar agora
  const [descontar, setDescontar] = useState<Set<string>>(new Set()); // de quem descontar o fiado (opcional)
  // Quanto do fiado descontar (texto digitado); sem nada digitado = tudo que couber.
  const [descontarValor, setDescontarValor] = useState<Record<string, string>>({});
  // A marcação do fiado fica guardada NESTE computador, por semana: o F5 não
  // apaga mais o que foi marcado (Rafael, 22/11). Some depois de lançar.
  const chaveFiado = `semana-fiado:${segunda}`;
  const fiadoCarregado = useRef(false);
  useEffect(() => {
    let vivo = true;
    queueMicrotask(() => {
      if (!vivo) return;
      try {
        const salvo = JSON.parse(localStorage.getItem(chaveFiado) ?? "null") as { ids?: string[]; valores?: Record<string, string> } | null;
        if (salvo?.ids?.length) setDescontar(new Set(salvo.ids));
        if (salvo?.valores) setDescontarValor(salvo.valores);
      } catch { /* sem armazenamento: segue sem lembrar */ }
      fiadoCarregado.current = true;
    });
    return () => { vivo = false; };
  }, [chaveFiado]);
  useEffect(() => {
    if (!fiadoCarregado.current) return;
    try {
      if (descontar.size || Object.keys(descontarValor).length) localStorage.setItem(chaveFiado, JSON.stringify({ ids: [...descontar], valores: descontarValor }));
      else localStorage.removeItem(chaveFiado);
    } catch { /* sem armazenamento */ }
  }, [chaveFiado, descontar, descontarValor]);
  const [pagamento, setPagamento] = useState<Pagamento>(() => {
    const d = new Date();
    return { data: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, forma: "Dinheiro", jaPago: false };
  });
  const { data: dataPag, forma: formaPag, jaPago } = pagamento;
  const [pixAberto, setPixAberto] = useState(false);
  // Janela "Já foi pago" (pessoaId = quem já vem escolhido; null = escolher lá).
  const [ligando, setLigando] = useState<{ pessoaId: string | null } | null>(null);
  const horasPonto = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const b of batidasPonto) {
      const k = `${b.colaborador_id}|${b.data}|${b.turno}`;
      const a = m.get(k) ?? [];
      a.push(b.hora);
      m.set(k, a);
    }
    for (const a of m.values()) a.sort((x, y) => (x < "05:00" ? "24" + x : x).localeCompare(y < "05:00" ? "24" + y : y));
    return m;
  }, [batidasPonto]);
  // Marcações (revisão de 06/12/2026). Antes era UMA lista montada ao abrir a
  // tela e nunca mais conferida: voltar pelo navegador trazia a cópia antiga da
  // página e o que a Ana tinha marcado "sumia" (estava gravado, a tela é que
  // mostrava o velho); o "Preencher com a escala fixa" também não aparecia.
  // Agora são duas partes: o que o BANCO tem (conferido ao abrir, ao voltar pra
  // aba e a cada resposta) e o que ainda está SALVANDO (por cima).
  const [servidor, setServidor] = useState<Set<string>>(
    () => new Set(presencasIniciais.map((p) => chave(p.colaborador_id, p.data, p.turno))),
  );
  const [salvandoMarca, setSalvandoMarca] = useState<Map<string, boolean>>(new Map());
  const vezDaMarca = useRef(new Map<string, number>());
  // A página mandou dados novos (router.refresh): passam a valer.
  const [presVistas, setPresVistas] = useState(presencasIniciais);
  if (presVistas !== presencasIniciais) {
    setPresVistas(presencasIniciais);
    setServidor(new Set(presencasIniciais.map((p) => chave(p.colaborador_id, p.data, p.turno))));
  }
  const marcadas = useMemo(() => {
    if (salvandoMarca.size === 0) return servidor;
    const n = new Set(servidor);
    for (const [k, v] of salvandoMarca) { if (v) n.add(k); else n.delete(k); }
    return n;
  }, [servidor, salvandoMarca]);
  // A parte da casa vem sempre do banco: mudou o percentual, a conta muda na hora.
  const pctGravado = useMemo(() => new Map(dezIniciais.map((d) => [d.data, Number(d.desconto_pct) || 0])), [dezIniciais]);
  const [dez, setDez] = useState<DezLinha[]>(() =>
    dezIniciais.map((d) => ({ data: d.data, valor: Number(d.valor) ? fmtNum(Number(d.valor)) : "", pagar_em: d.pagar_em, origem: d.origem, desconto_pct: Number(d.desconto_pct) || 0, divisao: d.divisao ?? null })),
  );
  const [extras, setExtras] = useState<Set<string>>(new Set()); // esporádicos trazidos pra semana
  const [addAberto, setAddAberto] = useState(false);
  // A aba fica no endereço: trocar de semana ou voltar pelo navegador não perde.
  const [aba, setAba] = useState<Aba>(abaInicial);
  function trocarAba(a: Aba) {
    setAba(a);
    window.history.replaceState(null, "", `/colaboradores/semana?s=${segunda}&aba=${a}`);
  }
  const [turnoFiltro, setTurnoFiltro] = useState<FiltroTurno>("todos");
  // Quem está aberto no painel da aba Pagar.
  const [abertaId, setAbertaId] = useState<string | null>(null);
  // Ordem da lista de Pagar: por nome (igual ao relatório impresso) ou pelo
  // maior valor. Fica lembrada neste computador.
  // (entra logo depois da primeira montagem, que sai igual à do servidor: ver use-guardado)
  const [ordemGuardada, guardarOrdem] = useGuardado("semana_ordem_resumo");
  const ordemResumo: "nome" | "valor" = ordemGuardada === "valor" ? "valor" : "nome";
  const setOrdemResumo = (o: "nome" | "valor") => guardarOrdem(o);
  // Pessoas puxadas pra Pagar só pra receber um extra (ex.: CLT que fez algo a mais, sem contar como dia).
  const [soExtra, setSoExtra] = useState<Set<string>>(new Set());
  const cabeNoFiltro = (p: Pessoa) =>
    turnoFiltro === "todos" || p.turno === "ambos" || p.turno === turnoFiltro;

  // Quem aparece na grade: fixos (não esporádicos, não proprietários) + esporádicos
  // que têm presença na semana ou foram adicionados agora.
  const naGrade = useMemo(() => {
    const comPresenca = new Set(presencasIniciais.map((p) => p.colaborador_id));
    for (const k of marcadas) comPresenca.add(k.split("|")[0]);
    for (const e of extrasIniciais) if (Number(e.valor) > 0) comPresenca.add(e.colaborador_id);
    return pessoas.filter(
      (p) => p.turno !== "proprietario" && (!p.esporadico || comPresenca.has(p.id) || extras.has(p.id) || soExtra.has(p.id)),
    );
  }, [pessoas, presencasIniciais, marcadas, extras, extrasIniciais, soExtra]);

  const foraDaGrade = useMemo(() => {
    const ids = new Set(naGrade.map((p) => p.id));
    return pessoas.filter((p) => !ids.has(p.id) && p.turno !== "proprietario");
  }, [pessoas, naGrade]);

  // Cálculo: cada noite de 10% é dividida entre quem trabalhou NAQUELA noite e
  // recebe 10% (proporcional ao peso — normalmente 1 pra todo mundo). Entram no
  // acerto desta semana as noites com pagar_em = esta segunda (em geral, a
  // semana passada). As diárias são só dos dias desta semana.
  const calc = useMemo(() => {
    const novosSet = new Set(novos10);
    const porNoite = dez.map((e) => {
      // Do arrecadado sai a parte da casa pros custos de nota e cartão (migration 0256); o resto é dividido.
      const arrecadado = numBRtxt(e.valor);
      const pct = pctGravado.get(e.data) ?? e.desconto_pct;
      const custo = Math.round(arrecadado * pct) / 100;
      const pool = Math.round((arrecadado - custo) * 100) / 100;
      // Noite de semana já paga: a divisão é a congelada no pagamento (EQP-02).
      // Mudar "recebe 10%" ou o peso depois não mexe mais nela; a presença sim.
      const congelada = e.divisao && typeof e.divisao === "object" ? e.divisao : null;
      const presentes: { id: string; peso: number }[] = congelada
        ? [
            ...Object.entries(congelada)
              .filter(([id]) => marcadas.has(chave(id, e.data, "noite")))
              .map(([id, peso]) => ({ id, peso: Number(peso) || 1 })),
            // Cadastrado depois do congelamento: não tinha como estar na lista.
            ...pessoas
              .filter((p) => p.recebe_10 && novosSet.has(p.id) && !(p.id in congelada) && marcadas.has(chave(p.id, e.data, "noite")))
              .map((p) => ({ id: p.id, peso: Number(p.peso_10) || 1 })),
          ]
        : [
            ...pessoas.filter((p) => p.recebe_10),
            ...inativos10, // desativados depois: a parte deles já foi paga, não sobra pros outros
          ]
            .filter((p) => marcadas.has(chave(p.id, e.data, "noite")))
            .map((p) => ({ id: p.id, peso: Number(p.peso_10) || 1 }));
      const pesoTotal = presentes.reduce((s, p) => s + p.peso, 0);
      const unit = pesoTotal > 0 ? pool / pesoTotal : 0;
      const pesoDe = new Map(presentes.map((p) => [p.id, p.peso]));
      // EQP-04: a parte de cada um em centavos, somando exatamente o pool.
      const parteDe = repartirDez(pool, presentes);
      return { data: e.data, pagar_em: e.pagar_em, arrecadado, custo, pct, pool, presentes: presentes.length, pesoTotal, unit, pesoDe, parteDe, nestaSemana: e.pagar_em === segunda };
    });
    const noitesPagas = porNoite.filter((n) => n.nestaSemana);
    const porPessoa = naGrade.map((p) => {
      let nDias = 0, nNoites = 0, dez10 = 0, freeDia = 0, freeNoite = 0;
      for (const d of dias) {
        const dow = deYmd(d).getDay();
        if (marcadas.has(chave(p.id, d, "dia"))) { nDias++; if (foraDaEscala(p, "dia", dow)) freeDia++; }
        if (marcadas.has(chave(p.id, d, "noite"))) { nNoites++; if (foraDaEscala(p, "noite", dow)) freeNoite++; }
      }
      // Cada noite já sabe quem estava na divisão e com que peso (congelado ou de hoje).
      for (const n of noitesPagas) dez10 += n.parteDe.get(p.id) ?? 0;
      dez10 = Math.round(dez10 * 100) / 100;
      // Carteira assinada = salário à parte (não entra diária); pode ser CLT de dia e free de noite.
      const cltDia = vinculoDoTurno(p, "dia") === "clt";
      const cltNoite = vinculoDoTurno(p, "noite") === "clt";
      // CLT: só o "free" (dia fora da escala) é pago, pelo valor do free.
      const nFree = (cltDia ? freeDia : 0) + (cltNoite ? freeNoite : 0);
      const diariasDia = cltDia ? freeDia * (Number(p.valor_free) || 0) : nDias * (Number(p.valor_dia) || 0);
      const diariasNoite = cltNoite ? freeNoite * (Number(p.valor_free) || 0) : nNoites * (Number(p.valor_noite) || 0);
      const diarias = diariasDia + diariasNoite;
      const clt = cltDia && cltNoite;
      const rotuloVinculo = cltDia && cltNoite ? "CLT (salário fixo — só o 10%)"
        : !cltDia && !cltNoite ? "Freelance"
        : cltDia ? "CLT de dia · free de noite" : "free de dia · CLT de noite";
      const extra = numBRtxt(extrasSem[p.id]?.valor ?? "");
      const extraMotivo = extrasSem[p.id]?.motivo ?? "";
      const extraTurno: Turno = extrasSem[p.id]?.turno ?? (p.turno === "dia" ? "dia" : "noite");
      const extraDia = extraTurno === "dia" ? extra : 0;
      const extraNoite = extraTurno === "noite" ? extra : 0;
      // Desconto (atraso, falta…) abate do total; nunca fica negativo.
      const descontoSem = numBRtxt(extrasSem[p.id]?.desconto ?? "");
      const descontoMotivo = extrasSem[p.id]?.descMotivo ?? "";
      const bruto = diarias + dez10 + extra;
      const total = Math.max(0, bruto - descontoSem);
      return { p, nDias, nNoites, nFree, diarias, diariasDia, diariasNoite, dez10, extra, extraMotivo, extraTurno, extraDia, extraNoite, descontoSem: Math.min(descontoSem, bruto), descontoMotivo, total, clt, cltDia, cltNoite, rotuloVinculo };
    });
    const totalPool = noitesPagas.reduce((s, n) => s + n.pool, 0);
    const totalArrecadado = noitesPagas.reduce((s, n) => s + n.arrecadado, 0);
    const totalCusto = noitesPagas.reduce((s, n) => s + n.custo, 0);
    const totalDiarias = porPessoa.reduce((s, x) => s + x.diarias, 0);
    const totalDez = porPessoa.reduce((s, x) => s + x.dez10, 0);
    const totalExtras = porPessoa.reduce((s, x) => s + x.extra, 0);
    const totalDescontosSem = porPessoa.reduce((s, x) => s + x.descontoSem, 0);
    // Gasto por turno: dia = diárias de dia + extras do dia; noite = diárias de noite + 10% + extras da noite.
    const turnoDia = {
      presencas: porPessoa.reduce((s, x) => s + x.nDias, 0),
      diarias: porPessoa.reduce((s, x) => s + x.diariasDia, 0),
      extras: porPessoa.reduce((s, x) => s + x.extraDia, 0),
    };
    const turnoNoite = {
      presencas: porPessoa.reduce((s, x) => s + x.nNoites, 0),
      diarias: porPessoa.reduce((s, x) => s + x.diariasNoite, 0),
      dez: totalDez,
      extras: porPessoa.reduce((s, x) => s + x.extraNoite, 0),
    };
    return { porNoite, noitesPagas, porPessoa, totalPool, totalArrecadado, totalCusto, totalDiarias, totalDez, totalExtras, totalDescontosSem, turnoDia, turnoNoite };
  }, [pctGravado, dias, dez, naGrade, pessoas, marcadas, segunda, extrasSem, inativos10, novos10]);

  // Busca no banco o que está marcado e troca a lista da tela. O que ainda
  // está salvando continua por cima, então nada pisca.
  const datasForaRef = useRef<string[]>([]);
  useEffect(() => {
    const fim = somarDias(segunda, 6);
    datasForaRef.current = dez.map((e) => e.data).filter((d) => d < segunda || d > fim);
  }, [dez, segunda]);
  const ultimaConferencia = useRef(0);
  // Conta cada marcação que sai e que volta: uma conferência que cruzou com
  // uma marcação é descartada (a resposta pode ser de antes dela).
  const mexidas = useRef(0);
  useEffect(() => {
    let vivo = true;
    const conferir = async () => {
      if (document.visibilityState !== "visible" || Date.now() - ultimaConferencia.current < 5000) return;
      ultimaConferencia.current = Date.now();
      const antes = mexidas.current;
      try {
        const r = await presencasDaSemana(segunda, datasForaRef.current);
        if (mexidas.current !== antes) { ultimaConferencia.current = 0; return; }
        if (vivo && "presencas" in r && r.presencas) setServidor(new Set(r.presencas.map((x) => chave(x.colaborador_id, x.data, x.turno))));
      } catch { /* sem rede ou versão velha: fica o que está na tela */ }
    };
    void conferir();
    document.addEventListener("visibilitychange", conferir);
    window.addEventListener("focus", conferir);
    return () => {
      vivo = false;
      document.removeEventListener("visibilitychange", conferir);
      window.removeEventListener("focus", conferir);
    };
  }, [segunda]);

  // Sair (F5, fechar a aba) com marcação ainda salvando: o navegador pergunta.
  const temMarcaSalvando = salvandoMarca.size > 0;
  useEffect(() => {
    if (!temMarcaSalvando) return;
    const segurar = (e: BeforeUnloadEvent) => { if (!recarregandoPorVersao) e.preventDefault(); };
    window.addEventListener("beforeunload", segurar);
    return () => window.removeEventListener("beforeunload", segurar);
  }, [temMarcaSalvando]);

  // Recado deixado antes de recarregar por causa de versão nova (ver toggle).
  const [avisoMarcas, setAvisoMarcas] = useState<string | null>(null);
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const a = sessionStorage.getItem(AVISO_MARCAS);
        if (a) { sessionStorage.removeItem(AVISO_MARCAS); setAvisoMarcas(a); }
      } catch { /* sem armazenamento */ }
    });
  }, []);

  function toggle(p: Pessoa, d: string, turno: Turno) {
    const k = chave(p.id, d, turno);
    const marcar = !marcadas.has(k);
    const vez = (vezDaMarca.current.get(k) ?? 0) + 1;
    vezDaMarca.current.set(k, vez);
    mexidas.current++;
    setSalvandoMarca((prev) => new Map(prev).set(k, marcar));
    start(async () => {
      let erroMarca: string | null = null;
      try {
        const r = await marcarPresenca(p.id, d, turno, marcar);
        if (r.erro) erroMarca = r.erro;
      } catch (e) {
        if (pareceVersaoVelha(e)) {
          // O sistema foi publicado com a tela aberta: esta marcação não entrou.
          // Recarrega (como o resto do painel) e deixa o recado pra depois.
          try { sessionStorage.setItem(AVISO_MARCAS, "O sistema foi atualizado enquanto você marcava e a tela recarregou. As últimas marcações (as que ainda estavam salvando) podem não ter entrado: confira a Presença."); } catch { /* sem armazenamento */ }
          recarregandoPorVersao = true;
          recarregarUmaVez();
        }
        erroMarca = `Não gravou a marcação de ${p.nome.split(" ")[0]} (${rotuloDia(d)}). Confira a internet e marque de novo.`;
      }
      mexidas.current++;
      if (erroMarca) setErro(erroMarca);
      else setServidor((prev) => { const n = new Set(prev); if (marcar) n.add(k); else n.delete(k); return n; });
      // Só o último clique na mesma caixinha tira o "salvando" (clique duplo rápido).
      if (vezDaMarca.current.get(k) === vez) setSalvandoMarca((prev) => { const n = new Map(prev); n.delete(k); return n; });
    });
  }

  function salvarDez(data: string, valorTxt: string, pagarEm: string) {
    const v = numBRtxt(valorTxt);
    // Igual ao do caixa = continua "do caixa" (acompanha comanda fechada depois);
    // diferente = digitado à mão, o caixa não troca mais.
    const cx = servicoCaixa[data];
    const origem = cx != null && Math.abs(cx - v) < 0.01 ? "caixa" : "manual";
    setDez((lista) => lista.map((e) => (e.data === data ? { ...e, valor: v ? fmtNum(v) : "", pagar_em: pagarEm, origem } : e)));
    start(async () => {
      const r = await salvarDezPorCento(data, v, pagarEm, origem);
      if (r.erro) setErro(r.erro);
    });
  }
  function addNoite(novaNoite: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(novaNoite)) return false;
    if (dez.some((e) => e.data === novaNoite)) { setErro("Essa noite já está na lista."); return false; }
    const pagarEm = somarDias(segundaDe(novaNoite), 7);
    setDez((l) => [...l, { data: novaNoite, valor: "", pagar_em: pagarEm, desconto_pct: descontoDezPadrao }].sort((a, b) => (a.data < b.data ? -1 : 1)));
    start(async () => {
      const r = await salvarDezPorCento(novaNoite, 0, pagarEm);
      if (r.erro) setErro(r.erro);
      else router.refresh(); // carrega as presenças daquela noite se for de outra semana
    });
    return true;
  }
  async function removerNoite(data: string) {
    if (!await confirmar(`Excluir o 10% da noite ${rotuloDia(data)}?`)) return;
    setDez((l) => l.filter((e) => e.data !== data));
    start(async () => {
      const r = await excluirDezPorCento(data);
      if (r.erro) setErro(r.erro);
    });
  }

  function baixarCsv() {
    const linhas: string[][] = [
      ["Semana", rotuloSemana(segunda)],
      [],
      ["Nome", "Vínculo", "Dias", "Noites", "Valor dia", "Valor noite", "Diárias dia", "Diárias noite", "10%", "Extra", "Turno do extra", "Motivo extra", "Desconto", "Motivo desconto", "Total"],
      ...calc.porPessoa.map(({ p, nDias, nNoites, diariasDia, diariasNoite, dez10, extra, extraTurno, extraMotivo, descontoSem, descontoMotivo, total, rotuloVinculo }) => [
        p.nome, rotuloVinculo, String(nDias), String(nNoites),
        fmtNum(Number(p.valor_dia) || 0), fmtNum(Number(p.valor_noite) || 0),
        fmtNum(diariasDia), fmtNum(diariasNoite), fmtNum(dez10), fmtNum(extra), extra > 0 ? extraTurno : "", extraMotivo, fmtNum(descontoSem), descontoMotivo, fmtNum(total),
      ]),
      [],
      ["Turno", "Presenças", "Diárias", "10%", "Extras", "Total"],
      ["Dia", String(calc.turnoDia.presencas), fmtNum(calc.turnoDia.diarias), "0,00", fmtNum(calc.turnoDia.extras), fmtNum(calc.turnoDia.diarias + calc.turnoDia.extras)],
      ["Noite", String(calc.turnoNoite.presencas), fmtNum(calc.turnoNoite.diarias), fmtNum(calc.turnoNoite.dez), fmtNum(calc.turnoNoite.extras), fmtNum(calc.turnoNoite.diarias + calc.turnoNoite.dez + calc.turnoNoite.extras)],
      [],
      ["Noite (10% pago nesta semana)", "10% arrecadado", "Custos nota e cartão", "A dividir", "Presentes", "Cada um"],
      ...calc.noitesPagas.map((n) => [rotuloDia(n.data), fmtNum(n.arrecadado), n.custo > 0 ? `${fmtNum(n.custo)} (${n.pct}%)` : "", fmtNum(n.pool), String(n.presentes), fmtNum(n.unit)]),
    ];
    const csv = linhas.map((l) => l.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `semana-${segunda}.csv`;
    a.click();
  }

  // Quem entra no lançamento: tem valor, ainda não foi lançado e não foi desmarcado.
  const aLancar = calc.porPessoa.filter((x) => x.total > 0.005 && !pagoDe.has(x.p.id) && !desmarcados.has(x.p.id));
  const totalALancar = aLancar.reduce((s, x) => s + x.total, 0);
  // O que sai do valor em mãos (a conta continua cheia): o adiantamento primeiro,
  // e o fiado, se marcado, no que sobrar. Nunca passa do valor da pessoa.
  // Igual ao servidor (EQP-01): só adiantamentos INTEIROS, do mais antigo, até o
  // primeiro que não cabe. Antes a tela descontava min(total, valor) e mostrava um
  // "em mãos" diferente do que o servidor lançava.
  const adiantDe = (id: string, total: number) => {
    if (!descontarAdiant.has(id)) return 0;
    let soma = 0;
    for (const a of adiantamentos) {
      if (a.colaborador_id !== id) continue;
      const v = Number(a.valor) || 0;
      if (soma + v > total + 0.005) break;
      soma = Math.round((soma + v) * 100) / 100;
    }
    return soma;
  };
  // Fiado pedido: o que foi digitado, ou tudo (Infinity) se o campo está como veio.
  const fiadoPedido = (id: string) => (descontarValor[id] === undefined ? Infinity : numBRtxt(descontarValor[id]));
  const fiadoDe = (id: string, total: number, a: number) =>
    descontar.has(id) ? Math.max(0, Math.min(fiadoPor[id]?.valor ?? 0, fiadoPedido(id), total - a)) : 0;
  const descontoDe = (id: string, total: number) => {
    const a = adiantDe(id, total);
    return a + fiadoDe(id, total, a);
  };
  const totalDesconto = aLancar.reduce((s, x) => s + descontoDe(x.p.id, x.total), 0);
  const comFiado = aLancar.filter((x) => (fiadoPor[x.p.id]?.valor ?? 0) > 0.005);

  // Dinheiro do cofre no acerto: caixinha por pessoa (vem marcada); o sistema
  // monta cada envelope com o menor número de notas, só com o que tem no cofre,
  // um depois do outro. "ajustar" troca as notas de alguém.
  const emMaosDe = (id: string, total: number) => Math.round((total - descontoDe(id, total)) * 100) / 100;
  // No envelope vai o em mãos arredondado pra cima até a moeda (R$ 0,05); se o
  // cofre não tem moeda pra fechar, sobe de 5 em 5 centavos até o real (Rafael, 16/11).
  const envelopeMin = (id: string, total: number) => valorDoEnvelope(emMaosDe(id, total));
  const doCofre = (id: string) => !!cofreSaldo && !semCofre.has(id);
  const envelopes = useMemo(() => {
    if (!cofreSaldo) return {} as Record<string, Quantidades | null>;
    const pedidos = aLancar
      .filter((x) => doCofre(x.p.id))
      .map((x) => {
        const emMaos = emMaosDe(x.p.id, x.total);
        const fixo = envFixo[x.p.id];
        return {
          id: x.p.id,
          centavos: Math.round(valorDoEnvelope(emMaos) * 100),
          ate: Math.round(tetoDoEnvelope(emMaos) * 100),
          fixo: fixo && envelopeAceito(emMaos, valorDe(fixo)) ? fixo : null,
        };
      });
    return montarEnvelopes(pedidos, cofreSaldo).envelopes;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cofreSaldo, aLancar, semCofre, envFixo, descontarAdiant, descontar, descontarValor]);
  // Valor que de fato vai no envelope (o que o cofre conseguiu fechar).
  const envelopeDe = (id: string, total: number) => (envelopes[id] ? valorDe(envelopes[id]!) : envelopeMin(id, total));
  const totalCofre = aLancar.filter((x) => doCofre(x.p.id)).reduce((s, x) => s + envelopeDe(x.p.id, x.total), 0);

  // Semana já paga em dinheiro, antes da caixinha existir: tirar do cofre agora.
  const pagosMaos = (id: string) => (pagoDe.has(id) ? Math.round((Number(pagoDe.get(id)!.valor) - Number(pagoDe.get(id)!.desconto || 0)) * 100) / 100 : 0);
  const retroIds = cofreSaldo ? pagosParaCofre.filter((id) => !semCofre.has(id) && pagosMaos(id) > 0.005) : [];
  const envelopesRetro = useMemo(() => {
    if (!cofreSaldo) return {} as Record<string, Quantidades | null>;
    return montarEnvelopes(
      retroIds.map((id) => {
        const emMaos = pagosMaos(id);
        const fixo = envFixo[id];
        return {
          id,
          centavos: Math.round(valorDoEnvelope(emMaos) * 100),
          ate: Math.round(tetoDoEnvelope(emMaos) * 100),
          fixo: fixo && envelopeAceito(emMaos, valorDe(fixo)) ? fixo : null,
        };
      }),
      cofreSaldo,
    ).envelopes;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cofreSaldo, pagosParaCofre, semCofre, envFixo, pagos]);
  const envelopeRetroDe = (id: string) => (envelopesRetro[id] ? valorDe(envelopesRetro[id]!) : valorDoEnvelope(pagosMaos(id)));
  const totalRetro = retroIds.reduce((s, id) => s + envelopeRetroDe(id), 0);
  async function tirarRetro() {
    const falta = retroIds.filter((id) => !envelopesRetro[id]);
    const nome = (id: string) => pessoas.find((p) => p.id === id)?.nome ?? id;
    if (falta.length) { setErro(`O cofre não tem notas pro envelope de ${falta.map(nome).join(", ")}. Ajuste ou desmarque.`); return; }
    if (!(await confirmar(`Tirar do cofre ${brl(totalRetro)} dos ${retroIds.length} pagamento(s) em dinheiro desta semana?`, {
      detalhe: "Esses pagamentos já foram lançados e feitos. Aqui só registra a saída do dinheiro no cofre (cada envelope arredondado pra cima até a moeda que fecha; a diferença entra na conta).",
      okTexto: "Tirar do cofre",
    }))) return;
    start(async () => {
      const r = await tirarDoCofrePagos(segunda, retroIds.map((id) => ({ colaboradorId: id, nome: nome(id), cofre: envelopesRetro[id]! })));
      if (r.erro) { setErro(r.erro); return; }
      setMsg(`${r.n} pagamento(s) saíram do cofre (${brl(totalRetro)}).`);
      setEnvFixo({});
      router.refresh();
    });
  }

  // Relatório dos pagamentos da semana: abre numa aba nova, pronto pra imprimir
  // ou salvar em PDF. É montado daqui, com o mesmo cálculo da tela (o CSV também
  // é), então mostra exatamente o que o Resumo mostra — inclusive o que ainda
  // não foi lançado. Tem coluna de assinatura porque o acerto é em mãos.
  function abrirRelatorio() {
    const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
    const linhas = calc.porPessoa.filter((x) => x.total > 0.005 || pagoDe.has(x.p.id));
    const fiadoDescDe = (id: string, total: number) => (pagoDe.has(id) ? Number(pagoDe.get(id)!.desconto || 0) : descontoDe(id, total));
    const emMaosDe = (id: string, total: number) =>
      pagoDe.has(id) ? Number(pagoDe.get(id)!.valor) - Number(pagoDe.get(id)!.desconto || 0) : total - descontoDe(id, total);
    const totalFiado = linhas.reduce((s, x) => s + fiadoDescDe(x.p.id, x.total), 0);
    const totalEmMaos = linhas.reduce((s, x) => s + emMaosDe(x.p.id, x.total), 0);
    const totalGeral = calc.totalDiarias + calc.totalDez + calc.totalExtras - calc.totalDescontosSem;
    const agora = new Date().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
    const n = (v: number) => (v > 0.005 ? fmtNum(v) : "");
    const corpo = linhas
      .map((x) => {
        const extraTxt = x.extra > 0.005 ? `${fmtNum(x.extra)}${x.extraMotivo ? `<div class="mini">${esc(x.extraMotivo)}</div>` : ""}` : "";
        const descTxt = x.descontoSem > 0.005 ? `− ${fmtNum(x.descontoSem)}${x.descontoMotivo ? `<div class="mini">${esc(x.descontoMotivo)}</div>` : ""}` : "";
        const fiado = fiadoDescDe(x.p.id, x.total);
        const situacao = pagoDe.has(x.p.id) ? "Lançado" : x.total > 0.005 ? "A lançar" : "—";
        return `<tr>
          <td>${esc(x.p.nome)}<div class="mini">${esc(x.rotuloVinculo)}${x.p.funcao ? ` · ${esc(x.p.funcao)}` : ""}</div></td>
          <td class="c">${x.nDias || ""}</td><td class="c">${x.nNoites || ""}</td>
          <td class="r">${n(x.diarias)}</td><td class="r">${n(x.dez10)}</td><td class="r">${extraTxt}</td><td class="r neg">${descTxt}</td>
          <td class="r b">${fmtNum(x.total)}</td><td class="r neg">${fiado > 0.005 ? `− ${fmtNum(fiado)}` : ""}</td>
          <td class="r b">${fmtNum(emMaosDe(x.p.id, x.total))}</td><td class="c">${situacao}</td><td class="ass"></td>
        </tr>`;
      })
      .join("");
    const noites = calc.noitesPagas
      .map((x) => `<tr><td>${esc(rotuloDia(x.data))}</td><td class="r">${fmtNum(x.arrecadado)}</td><td class="r neg">${x.custo > 0 ? `− ${fmtNum(x.custo)}` : ""}</td><td class="r">${fmtNum(x.pool)}</td><td class="c">${x.presentes}</td><td class="r">${fmtNum(x.unit)}</td></tr>`)
      .join("");
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Pagamentos ${esc(rotuloSemana(segunda))}</title>
<style>
  @page { size: A4 landscape; margin: 12mm; }
  body { font: 11px/1.35 Arial, Helvetica, sans-serif; color: #111; margin: 0; padding: 16px; }
  h1 { font-size: 18px; margin: 0 0 2px; } .sub { color: #555; margin-bottom: 12px; }
  h2 { font-size: 13px; margin: 16px 0 6px; }
  table { border-collapse: collapse; width: 100%; } th, td { border: 1px solid #bbb; padding: 4px 6px; vertical-align: top; }
  th { background: #eee; text-align: left; font-weight: 600; } .c { text-align: center; } .r { text-align: right; white-space: nowrap; }
  .b { font-weight: 700; } .neg { color: #b00; } .mini { font-size: 9px; color: #666; font-weight: 400; } .ass { width: 120px; }
  tfoot td { background: #f4f4f4; font-weight: 700; } .peq { width: 45%; }
  .botao { position: fixed; right: 16px; top: 12px; padding: 8px 14px; font: 600 13px Arial; background: #222; color: #fff; border: 0; border-radius: 6px; cursor: pointer; }
  @media print { .botao { display: none; } body { padding: 0; } }
</style></head><body>
<button class="botao" onclick="window.print()">Imprimir / salvar PDF</button>
<h1>Pagamentos da semana · ${esc(rotuloSemana(segunda))}</h1>
<div class="sub">Semana e 10% · gerado em ${esc(agora)} · valores em reais</div>
<table><thead><tr>
  <th>Nome</th><th class="c">Dias</th><th class="c">Noites</th><th class="r">Diárias</th><th class="r">10%</th><th class="r">Extra</th><th class="r">Desconto</th>
  <th class="r">Total</th><th class="r">Adiant./fiado</th><th class="r">Em mãos</th><th class="c">Situação</th><th class="ass">Assinatura</th>
</tr></thead><tbody>${corpo}</tbody>
<tfoot><tr><td>Total · ${linhas.length} pessoa${linhas.length === 1 ? "" : "s"}</td><td class="c">${calc.turnoDia.presencas}</td><td class="c">${calc.turnoNoite.presencas}</td>
  <td class="r">${fmtNum(calc.totalDiarias)}</td><td class="r">${fmtNum(calc.totalDez)}</td><td class="r">${fmtNum(calc.totalExtras)}</td><td class="r neg">${calc.totalDescontosSem > 0.005 ? `− ${fmtNum(calc.totalDescontosSem)}` : ""}</td>
  <td class="r">${fmtNum(totalGeral)}</td><td class="r neg">${totalFiado > 0.005 ? `− ${fmtNum(totalFiado)}` : ""}</td><td class="r">${fmtNum(totalEmMaos)}</td><td></td><td></td></tr></tfoot>
</table>
<div style="display:flex; gap:24px; align-items:flex-start">
<div class="peq"><h2>Por turno</h2>
<table><thead><tr><th>Turno</th><th class="c">Presenças</th><th class="r">Diárias</th><th class="r">10%</th><th class="r">Extras</th><th class="r">Total</th></tr></thead><tbody>
<tr><td>Dia</td><td class="c">${calc.turnoDia.presencas}</td><td class="r">${fmtNum(calc.turnoDia.diarias)}</td><td class="r"></td><td class="r">${fmtNum(calc.turnoDia.extras)}</td><td class="r b">${fmtNum(calc.turnoDia.diarias + calc.turnoDia.extras)}</td></tr>
<tr><td>Noite</td><td class="c">${calc.turnoNoite.presencas}</td><td class="r">${fmtNum(calc.turnoNoite.diarias)}</td><td class="r">${fmtNum(calc.turnoNoite.dez)}</td><td class="r">${fmtNum(calc.turnoNoite.extras)}</td><td class="r b">${fmtNum(calc.turnoNoite.diarias + calc.turnoNoite.dez + calc.turnoNoite.extras)}</td></tr>
</tbody></table></div>
<div class="peq"><h2>10% que entra neste acerto</h2>
<table><thead><tr><th>Noite</th><th class="r">Arrecadado</th><th class="r">Custos</th><th class="r">A dividir</th><th class="c">Presentes</th><th class="r">Cada um</th></tr></thead>
<tbody>${noites || `<tr><td colspan="6">Nenhuma noite de 10% neste acerto.</td></tr>`}</tbody>
<tfoot><tr><td>Total</td><td class="r">${fmtNum(calc.totalArrecadado)}</td><td class="r neg">${calc.totalCusto > 0 ? `− ${fmtNum(calc.totalCusto)}` : ""}</td><td class="r">${fmtNum(calc.totalPool)}</td><td></td><td></td></tr></tfoot></table>
${calc.totalCusto > 0 ? `<div class="mini" style="margin-top:4px">Custos = parte da casa pra nota fiscal e taxa do cartão.</div>` : ""}
${Math.abs(calc.totalPool - calc.totalDez) > 0.01 ? `<div class="mini" style="margin-top:4px">${fmtNum(calc.totalPool - calc.totalDez)} do 10% sem ninguém marcado pra receber.</div>` : ""}
</div></div>
</body></html>`;
    const w = window.open("", "_blank");
    if (!w) { setErro("O navegador bloqueou a aba do relatório. Libere pop-ups pra este site e tente de novo."); return; }
    w.document.open();
    w.document.write(html);
    w.document.close();
  }

  // Uma pessoa no formato do lançamento (o mesmo pro botão "Lançar" e pro Pix confirmado).
  const itemLancar = (x: (typeof calc.porPessoa)[number], cofre: Quantidades | null) => ({
    colaboradorId: x.p.id,
    nome: x.p.nome,
    valor: Math.round(x.total * 100) / 100,
    detalhe: [
      x.nDias ? `${x.nDias} dia${x.nDias > 1 ? "s" : ""}` : "",
      x.nNoites ? `${x.nNoites} noite${x.nNoites > 1 ? "s" : ""}` : "",
      x.nFree ? `${x.nFree} free${x.nFree > 1 ? "s" : ""} fora da escala` : "",
      x.dez10 > 0.005 ? `10% ${fmtNum(x.dez10)}` : "",
      x.extra > 0.005 ? `extra ${x.extraTurno === "dia" ? "dia" : "noite"} ${fmtNum(x.extra)}${x.extraMotivo ? ` ${x.extraMotivo}` : ""}` : "",
      x.descontoSem > 0.005 ? `desconto ${fmtNum(x.descontoSem)}${x.descontoMotivo ? ` ${x.descontoMotivo}` : ""}` : "",
    ].filter(Boolean).join(", "),
    descontarFiado: descontar.has(x.p.id),
    fiadoValor: fiadoDe(x.p.id, x.total, adiantDe(x.p.id, x.total)),
    descontarAdiantamento: descontarAdiant.has(x.p.id),
    cofre,
  });

  // Adiantamentos inteiros que cabem no valor (do mais antigo), como o servidor faz.
  const adiantInteiros = (id: string, total: number) => {
    let soma = 0;
    for (const a of adiantamentos) {
      if (a.colaborador_id !== id) continue;
      const v = Number(a.valor) || 0;
      if (soma + v > total + 0.005) break;
      soma = Math.round((soma + v) * 100) / 100;
    }
    return soma;
  };

  // Pix que o banco confirmou (comprovante lido na janela Arquivo Pix): lança
  // como pago em Pix, na data do comprovante. O desconto do fiado é tirado do
  // próprio valor pago (total − adiantamento − pago), porque a marcação de
  // "descontar" da tela pode ter mudado desde o arquivo. Só fica de fora quem
  // não fecha nem assim (o total da semana mudou): esse vai à mão.
  async function lancarPagosPix(lista: PagoConfirmado[]): Promise<string> {
    const porId = new Map(calc.porPessoa.map((x) => [x.p.id, x]));
    const porData = new Map<string, ReturnType<typeof itemLancar>[]>();
    const fora: string[] = [];
    for (const p of lista) {
      const x = porId.get(p.colaboradorId);
      if (!x || pagoDe.has(p.colaboradorId)) continue;
      const total = Math.round(x.total * 100) / 100;
      const aberto = fiadoPor[x.p.id]?.valor ?? 0;
      // Primeiro como a tela está; depois com o adiantamento ao contrário.
      const tentativas = [descontarAdiant.has(x.p.id), !descontarAdiant.has(x.p.id)];
      let item: ReturnType<typeof itemLancar> | null = null;
      for (const comAdiant of tentativas) {
        const a = comAdiant ? adiantInteiros(x.p.id, total) : 0;
        const fiado = Math.round((total - a - p.valor) * 100) / 100;
        if (fiado < -0.009 || fiado > aberto + 0.009) continue;
        item = {
          ...itemLancar(x, null),
          descontarAdiantamento: comAdiant,
          descontarFiado: fiado > 0.005,
          fiadoValor: fiado > 0.005 ? fiado : 0,
        };
        break;
      }
      // Pagou MENOS que o total de agora (marcou um dia depois do arquivo, ex.:
      // Vinicios 22/11): lança o que o banco pagou; o resto aparece em "Lançar
      // diferença" na tabela, pra pagar à parte.
      if (!item && p.valor > 0.005 && p.valor < total - 0.005) {
        const base = itemLancar(x, null);
        item = {
          ...base,
          valor: Math.round(p.valor * 100) / 100,
          detalhe: `${base.detalhe} · pago no Pix; falta ${fmtNum(total - p.valor)} (lançar diferença)`,
          descontarAdiantamento: false,
          descontarFiado: false,
          fiadoValor: 0,
        };
        fora.push(`${x.p.nome}: lançado o que foi pago (${brl(p.valor)}); falta ${brl(total - p.valor)}, abra a pessoa em Pagar e use "Lançar diferença"`);
      }
      if (!item) {
        fora.push(`${x.p.nome} (pago ${brl(p.valor)}, total da semana agora ${brl(total)}): lance à mão`);
        continue;
      }
      porData.set(p.data, [...(porData.get(p.data) ?? []), item]);
    }
    let n = 0;
    for (const [data, itens] of porData) {
      const r = await lancarPagamentosSemana(segunda, itens, { jaPago: true, data, forma: "Pix" });
      if (r.erro) return `Parte não foi lançada: ${r.erro}`;
      n += r.n ?? 0;
    }
    router.refresh();
    return [
      n ? `${n} pagamento(s) lançado(s) como pagos em Pix.` : "",
      fora.length ? `Atenção: ${fora.join("; ")}.` : "",
    ].filter(Boolean).join(" ");
  }

  async function lancar() {
    if (!aLancar.length) return;
    const semNotas = aLancar.filter((x) => doCofre(x.p.id) && !envelopes[x.p.id]);
    if (semNotas.length) { setErro(`O cofre não tem notas pra fechar o envelope de ${semNotas.map((x) => x.p.nome).join(", ")}. Ajuste as notas ou desmarque "do cofre".`); return; }
    const nCofre = aLancar.filter((x) => doCofre(x.p.id)).length;
    // Quem parece já ter recebido pelo caixa ou pelo cofre: lançar de novo contaria duas vezes.
    const talvezPagos = aLancar.filter((x) => sugestoes.get(x.p.id)).map((x) => x.p.nome);
    const ok = await confirmar(
      `Lançar ${aLancar.length} pagamento(s) somando ${brl(totalALancar)} no Contas a pagar (CMO Eventual / Diaristas)${jaPago ? ", já marcados como pagos" : ""}?` +
        (talvezPagos.length ? `\n\nAtenção: ${talvezPagos.join(", ")} ${talvezPagos.length > 1 ? "parecem" : "parece"} já ter recebido pelo caixa ou pelo cofre. Se já recebeu, volte, abra a pessoa e use "Conferir e ligar", senão o pagamento conta duas vezes.` : "") +
        (totalDesconto > 0 ? `\n\nFiado descontado: ${brl(totalDesconto)} (sai em mãos ${brl(totalALancar - totalDesconto)}). As compras internas dessas pessoas serão marcadas como pagas.` : ""),
      nCofre ? { detalhe: `Sai do cofre: ${brl(totalCofre)} em ${nCofre} envelope(s), cada um arredondado pra cima até a moeda que fecha. Essas contas já entram pagas, em Dinheiro.`, okTexto: "Lançar e tirar do cofre" } : undefined,
    );
    if (!ok || !(await extraIndo.current)) return;
    start(async () => {
      const r = await lancarPagamentosSemana(
        segunda,
        aLancar.map((x) => itemLancar(x, doCofre(x.p.id) ? envelopes[x.p.id] ?? null : null)),
        { jaPago, data: dataPag, forma: formaPag || null },
      );
      if (r.erro) setErro(r.erro);
      else {
        setMsg(`${r.n} lançamento(s) criado(s) no Contas a pagar${r.totalDesc ? `, descontado em mãos ${brl(r.totalDesc)} (adiantamento/fiado)` : ""}${nCofre ? `; ${brl(totalCofre)} saiu do cofre` : ""}.`, true);
        setEnvFixo({});
        setDescontar(new Set());
        setDescontarValor({});
        router.refresh();
      }
    });
  }

  // Arquivo Pix em lote (0324): o que vai na mão de cada um. Já lançado = o que
  // foi lançado menos o descontado; senão, o "em mãos" de agora.
  const candidatosPix: CandidatoPix[] = calc.porPessoa
    .filter((x) => x.total > 0.005)
    .map((x) => {
      const pg = pagoDe.get(x.p.id);
      const valor = pg ? Math.max(0, Math.round((pg.valor - pg.desconto) * 100) / 100) : emMaosDe(x.p.id, x.total);
      return {
        id: x.p.id,
        nome: x.p.nome,
        valor,
        temChave: !!x.p.pix_chave?.trim(),
        temCpf: !!x.p.tem_cpf || x.p.pix_tipo === "CPF",
        tipoChave: x.p.pix_tipo ?? null,
        jaLancado: !!pg,
        emDinheiro: !pg && doCofre(x.p.id),
      };
    });

  // "Já foi pago": a pessoa recebeu pelo caixa ou pelo cofre em vez de por aqui.
  // O que falta acertar de cada um e, se algum pagamento solto cita o nome dela,
  // a sugestão que aparece na própria linha.
  const quemFalta: QuemFalta[] = calc.porPessoa
    .map((x) => ({ id: x.p.id, nome: x.p.nome, falta: Math.round((x.total - (pagoDe.get(x.p.id)?.valor ?? 0)) * 100) / 100 }))
    .filter((x) => x.falta > 0.005)
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const sugestoes = new Map(quemFalta.map((q) => [q.id, sugestaoPara(q.nome, q.falta, pagosFora)]));
  const ligadosDe = (id: string) => ligados.filter((g) => g.colaborador_id === id);
  async function ligarPago(pessoaId: string, l: PagoFora): Promise<string | null> {
    const x = calc.porPessoa.find((y) => y.p.id === pessoaId);
    if (!x) return "Não achei essa pessoa nesta semana. Atualize a tela e tente de novo.";
    let r: Awaited<ReturnType<typeof ligarPagamentoFeito>>;
    try { r = await ligarPagamentoFeito(segunda, pessoaId, l.id, itemLancar(x, null).detalhe); }
    catch { return "Não consegui ligar agora. Confira a internet e tente de novo."; }
    if ("erro" in r && r.erro) return r.erro;
    setLigando(null);
    setMsg(`Semana de ${x.p.nome} ligada ao pagamento de ${brl(l.valor)} feito ${deOnde(l.origem)}. Nada foi lançado de novo.`);
    router.refresh();
    return null;
  }
  const desfazivelDe = new Map(desfaziveis.map((d) => [d.colaborador_id, d]));
  async function desfazer(d: Desfazivel, nome: string) {
    const ok = await confirmar(`Desfazer o acerto de ${nome}, ${brl(d.valor)}?`, {
      detalhe: [
        d.conta === "sumiu" ? "A conta já não está no financeiro. A semana volta a ficar a pagar." : "A conta sai do Contas a pagar e a semana volta a ficar a pagar.",
        d.temDesconto && "O adiantamento e o fiado descontados voltam a ficar em aberto.",
        d.conta === "cofre" && "O dinheiro volta para o saldo do cofre: guarde as notas lá.",
        d.conta === "paga" && "Ela está como paga: se o dinheiro já foi entregue, acerte com a pessoa.",
      ].filter(Boolean).join(" "),
      okTexto: "Desfazer",
    });
    if (!ok) return;
    let r: Awaited<ReturnType<typeof desfazerAcerto>>;
    try { r = await desfazerAcerto(d.pagamentoId); }
    catch { void avisar("Não sei se desfiz o acerto.", "Confira a internet, atualize a tela e veja se a semana voltou a ficar a pagar."); return; }
    router.refresh();
    if ("erro" in r) { void avisar("Não desfiz o acerto.", r.erro); return; }
    setMsg(`Acerto de ${nome} desfeito: ${brl(d.valor)} voltou a ficar a pagar.`);
  }
  async function desfazerLigacao(g: Ligado, nome: string) {
    const ok = await confirmar(`Desfazer a ligação da semana de ${nome} com o pagamento feito ${deOnde(g.origem)}?`, {
      detalhe: "A conta do caixa ou do cofre continua como está. Só a semana volta a ficar a pagar.",
      okTexto: "Desfazer ligação",
    });
    if (!ok) return;
    let r: Awaited<ReturnType<typeof desfazerLigacaoPagamento>>;
    try { r = await desfazerLigacaoPagamento(g.pagamentoId); }
    catch { setErro("Não consegui desfazer agora. Confira a internet e tente de novo."); return; }
    if ("erro" in r && r.erro) { setErro(r.erro); return; }
    setMsg(`Ligação desfeita: a semana de ${nome} voltou a ficar a pagar.`);
    router.refresh();
  }

  const ajusteInicial = ajustando ? (ajustando.id === "__adiant" ? adiantEnv : envelopes[ajustando.id] ?? envelopesRetro[ajustando.id] ?? null) : null;

  async function excluirAdiant(a: Adiantamento) {
    if (!(await confirmar(`Excluir o adiantamento de ${brl(Number(a.valor))} de ${a.nome}?`, { perigo: true, okTexto: "Excluir" }))) return;
    const r = await excluirAdiantamento(a.id);
    if (r.erro) setErro(r.erro);
    else { setRecado(null); router.refresh(); }
  }
  async function cadastrarFree(nome: string, dia: string, noite: string) {
    const r = await criarEsporadico(nome, numBRtxt(dia) || null, numBRtxt(noite) || null);
    if (r.erro) { setErro(r.erro); return; }
    if (r.id) setExtras((s) => new Set(s).add(r.id!));
    setAddAberto(false);
    setMsg(`${nome.trim()} foi cadastrado e está na semana. Marque a presença.`);
    router.refresh();
  }
  async function preencher() {
    const r = await preencherEscalaFixa(segunda);
    if (r.erro) setErro(r.erro);
    else router.refresh();
  }

  // ---------- O que cada aba recebe pronto ----------
  const linhas: LinhaPagar[] = calc.porPessoa.filter((x) => cabeNoFiltro(x.p)).map((x) => {
    const id = x.p.id, pago = pagoDe.get(id) ?? null, ad = adiantPor[id], fi = fiadoPor[id];
    const marcada = !pago && x.total > 0.005 && !desmarcados.has(id);
    const adiantado = adiantDe(id, x.total), fiado = fiadoDe(id, x.total, adiantado);
    const retro = !!pago && !!cofreSaldo && pagosParaCofre.includes(id) && pagosMaos(id) > 0.005;
    const emMaos = pago ? pagosMaos(id) : emMaosDe(id, x.total);
    const notas = retro ? envelopesRetro[id] : envelopes[id];
    return {
      ...x, pago, marcada, emMaos,
      falta: Math.max(0, Math.round((x.total - (pago?.valor ?? 0)) * 100) / 100),
      adiant: !pago && (ad?.valor ?? 0) > 0.005 ? { aberto: ad.valor, n: ad.n, tira: descontarAdiant.has(id), valor: adiantado } : null,
      fiado: !pago && (fi?.valor ?? 0) > 0.005 ? { aberto: fi.valor, n: fi.n, tira: descontar.has(id), valor: fiado, texto: descontarValor[id] ?? fmtNum(fiado) } : null,
      cofre: retro || (marcada && cofreSaldo) ? {
        retro, tira: !semCofre.has(id), emMaos,
        envelope: retro ? envelopeRetroDe(id) : envelopeDe(id, x.total),
        notas: notas ? descreverQuantidades(notas) : null,
        alvo: valorDoEnvelope(emMaos), ate: tetoDoEnvelope(emMaos),
      } : null,
      sugestao: sugestoes.get(id) ?? null,
      ligados: ligadosDe(id),
      desfazivel: desfazivelDe.get(id) ?? null,
    };
  });
  const parteDoTurno = (x: LinhaPagar) => (turnoFiltro === "dia" ? x.diariasDia + x.extraDia : turnoFiltro === "noite" ? x.diariasNoite + x.extraNoite + x.dez10 : x.total);
  const paraPagar = linhas
    .filter((x) => (turnoFiltro === "dia" ? x.nDias > 0 : turnoFiltro === "noite" ? x.nNoites > 0 : x.nDias + x.nNoites > 0) || parteDoTurno(x) > 0.005
      || (turnoFiltro === "todos" && (!!x.pago || soExtra.has(x.p.id) || x.extra > 0.005 || !!extrasSem[x.p.id]?.motivo || x.descontoSem > 0)))
    .sort((a, b) => (ordemResumo === "nome" ? a.p.nome.localeCompare(b.p.nome, "pt-BR") : parteDoTurno(b) - parteDoTurno(a)));
  const aberta = turnoFiltro === "todos" ? paraPagar.find((x) => x.p.id === abertaId) ?? null : null;
  /** Fecha o painel gravando o campo que ficou em edição (Esc e ✕ não tiram o foco sozinhos). */
  function fecharPessoa() {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setAbertaId(null);
  }
  const alternar = (s: Set<string>, id: string, liga: boolean) => { const n = new Set(s); if (liga) n.add(id); else n.delete(id); return n; };

  const faltaPagar = quemFalta.reduce((s, q) => s + q.falta, 0);
  const lancado = [...pagoDe.values()].reduce((s, p) => s + p.valor, 0);
  const semNinguem = Math.round((calc.totalPool - calc.totalDez) * 100) / 100;
  const noitesTxt = calc.noitesPagas.map((n) => diaMes(n.data));
  // Quem não está na lista e pode ganhar um extra (ex.: carteira assinada que fez algo a mais).
  const podemExtra = pessoas
    .filter((p) => p.turno !== "proprietario" && !soExtra.has(p.id))
    .filter((p) => { const x = calc.porPessoa.find((y) => y.p.id === p.id); return !x || (x.nDias + x.nNoites === 0 && x.dez10 < 0.005 && x.extra < 0.005 && !pagoDe.has(p.id)); });

  const seletorTurno = (
    <select aria-label="Turno" value={turnoFiltro} onChange={(e) => setTurnoFiltro(e.target.value as FiltroTurno)} className="campo font-semibold">
      <option value="todos">Todos os turnos</option>
      <option value="dia">Só o dia</option>
      <option value="noite">Só a noite</option>
    </select>
  );
  const enderecoSemana = (d: string) => `/colaboradores/semana?s=${d}&aba=${aba}`;

  return (
    <div className="pagina">
      {pixAberto && <ArquivoPix segunda={segunda} candidatos={candidatosPix} onPagos={lancarPagosPix} onFechar={() => setPixAberto(false)} />}
      {ligando && <LigarPagamento segunda={segunda} pessoas={quemFalta} inicial={ligando.pessoaId} pagos={pagosFora} aoLigar={ligarPago} aoFechar={() => setLigando(null)} />}
      {adiantAberto && (
        <JanelaAdiantamento
          pessoas={pessoas.filter((p) => p.turno !== "proprietario")} abertos={adiantamentos}
          campos={{ pessoa: adiantPessoa, valor: adiantValor, data: adiantData, motivo: adiantMotivo, doCofre: adiantCofre }}
          aoMudar={(c) => {
            setRecado(null);
            if (c.pessoa !== undefined) setAdiantPessoa(c.pessoa);
            if (c.valor !== undefined) setAdiantValor(c.valor);
            if (c.data !== undefined) setAdiantData(c.data);
            if (c.motivo !== undefined) setAdiantMotivo(c.motivo);
            if (c.doCofre !== undefined) setAdiantCofre(c.doCofre);
          }}
          temCofre={!!cofreSaldo} valor={adiantV} notas={adiantEnv} ocupado={pending}
          erro={recado?.erro ? recado.texto : null} recado={recado && !recado.erro ? recado.texto : null}
          aoAjustar={() => setAjustando({ id: "__adiant", nome: "adiantamento", alvo: adiantV })}
          aoRegistrar={registrarAdiant} aoExcluir={excluirAdiant} aoFechar={() => setAdiantAberto(false)}
        />
      )}
      {addAberto && (
        <JanelaFree pessoas={foraDaGrade} erro={recado?.erro ? recado.texto : null}
          aoTrazer={(id) => { setExtras((s) => new Set(s).add(id)); setAddAberto(false); trocarAba("presenca"); }}
          aoCadastrar={cadastrarFree} aoFechar={() => setAddAberto(false)} />
      )}
      {ajustando && cofreSaldo && (
        <EnvelopeCofre
          titulo={ajustando.id === "__adiant" ? "Adiantamento" : ajustando.nome}
          alvo={ajustando.alvo}
          ate={ajustando.ate}
          inicial={ajusteInicial}
          saldo={cofreSaldo}
          aoFechar={() => setAjustando(null)}
          aoSalvar={(q) => {
            if (ajustando.id === "__adiant") setAdiantEnvFixo(q);
            else setEnvFixo((o) => ({ ...o, [ajustando.id]: q }));
            setAjustando(null);
          }}
        />
      )}

      <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-3">
        <h1 className="titulo-pagina mr-auto max-sm:-order-2">Semana e 10%</h1>
        <div className="flex items-center gap-1 max-sm:w-full max-sm:justify-between">
          <Link href={enderecoSemana(somarDias(segunda, -7))} aria-label="Semana anterior" className="btn-icone"><Icone nome="voltar" tamanho={20} /></Link>
          <span className="px-2 font-numero text-lg font-bold whitespace-nowrap text-texto">{rotuloSemana(segunda)}</span>
          <Link href={enderecoSemana(somarDias(segunda, 7))} aria-label="Próxima semana" className="btn-icone"><Icone nome="seguir" tamanho={20} /></Link>
        </div>
        <button type="button" onClick={() => { setRecado(null); setAdiantAberto(true); }} className="btn-secundario max-sm:flex-1 max-sm:px-3">Adiantamento{adiantamentos.length > 0 && <span className="filtro-contador">{adiantamentos.length}</span>}</button>
        <button type="button" onClick={() => { setRecado(null); setAddAberto(true); }} className="btn-secundario max-sm:flex-1 max-sm:px-3">Free esporádico</button>
        <Mais className="max-sm:-order-1" itens={[
          { nome: "Já foi pago", icone: "certo", dica: "Recebeu pelo caixa ou pelo cofre: liga a semana sem lançar de novo", fazer: () => setLigando({ pessoaId: null }) },
          { nome: "Arquivo Pix", icone: "banco", dica: "Paga todo mundo de uma vez no Internet Banking", fazer: () => setPixAberto(true) },
          { nome: "Relatório dos pagamentos", icone: "imprimir", dica: "Para imprimir, com lugar para assinar", fazer: abrirRelatorio },
          { nome: "Planilha (CSV)", icone: "baixar", dica: "Para abrir no Excel", fazer: baixarCsv },
        ]} />
      </div>

      {pontoSemPessoa.length > 0 && (
        <div className="mb-4 rounded-controle bg-aviso-fundo px-4 py-3 text-[15px] text-aviso-texto">
          <b>Batidas no relógio sem colaborador ligado:</b>{" "}
          {pontoSemPessoa.map((x) => `${x.nome || "sem nome"} (CPF final ${x.cpf.slice(-4)}, ${plural(x.n, "batida")})`).join(" · ")}.
          {" "}Cadastre o CPF da pessoa em <Link href="/colaboradores" className="link">Colaboradores</Link>; as próximas batidas entram sozinhas.
        </div>
      )}
      {avisoMarcas && (
        <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-controle bg-destaque px-4 py-3 text-[15px] text-texto">
          <span className="min-w-0 flex-1">{avisoMarcas}</span>
          <button type="button" onClick={() => setAvisoMarcas(null)} className="btn-mini">Fechar</button>
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <Numero rotulo="Falta pagar" valor={faltaPagar} info={quemFalta.length ? plural(quemFalta.length, "pessoa") : "ninguém"} destaque />
        <Numero rotulo="Já lançado" valor={lancado} info={pagoDe.size ? plural(pagoDe.size, "pessoa") : "ninguém"} />
        <Numero rotulo="Total da semana" valor={calc.totalDiarias + calc.totalDez + calc.totalExtras - calc.totalDescontosSem} info="diárias, 10% e extras" />
        <Numero rotulo="10% nesta semana" valor={calc.totalPool}
          info={noitesTxt.length === 0 ? "nenhuma noite" : noitesTxt.length === 1 ? `noite de ${noitesTxt[0]}` : `noites de ${noitesTxt.slice(0, -1).join(", ")} e ${noitesTxt.at(-1)}`}
          alerta={semNinguem > 0.01 ? `${brl(semNinguem)} sem ninguém marcado` : undefined} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Filtros rotulo="Partes da tela" className="mr-auto">
          <Filtro ativo={aba === "presenca"} aoClicar={() => trocarAba("presenca")}>Presença</Filtro>
          <Filtro ativo={aba === "dez"} contador={calc.noitesPagas.length} aoClicar={() => trocarAba("dez")}>10% da noite</Filtro>
          <Filtro ativo={aba === "pagar"} contador={quemFalta.length} aoClicar={() => trocarAba("pagar")}>Pagar</Filtro>
        </Filtros>
        {aba === "pagar" && (
          <>
            {seletorTurno}
            <select aria-label="Ordem da lista" value={ordemResumo} onChange={(e) => setOrdemResumo(e.target.value as "nome" | "valor")} className="campo font-semibold">
              <option value="nome">Nome (A–Z)</option>
              <option value="valor">Maior valor</option>
            </select>
          </>
        )}
      </div>

      {aba === "presenca" && (
        <AbaPresenca dias={dias} linhas={linhas} turno={turnoFiltro} seletorTurno={seletorTurno}
          marcada={(id, d, t) => marcadas.has(chave(id, d, t))} salvando={(id, d, t) => salvandoMarca.has(chave(id, d, t))}
          horas={(id, d, t) => horasPonto.get(`${id}|${d}|${t}`) ?? []} fora={foraDaEscala} aoMarcar={toggle} aoPreencher={preencher} />
      )}

      {aba === "dez" && (
        <AbaDez segunda={segunda} pct={descontoDezPadrao}
          noites={calc.porNoite.map((n, i) => ({ ...n, valor: dez[i].valor, caixa: servicoCaixa[n.data] ?? null }))}
          total={calc.totalPool} arrecadado={calc.totalArrecadado} custo={calc.totalCusto} semNinguem={semNinguem}
          aoDigitar={(data, valor) => setDez((l) => l.map((x) => (x.data === data ? { ...x, valor } : x)))}
          aoSalvar={salvarDez} aoAdicionar={addNoite} aoExcluir={removerNoite} />
      )}

      {aba === "pagar" && (turnoFiltro !== "todos" ? <ListaTurno linhas={paraPagar} turno={turnoFiltro} /> : (
        <div className="grid gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_392px] min-[1200px]:grid-rows-[auto_1fr]">
          <ListaPagar linhas={paraPagar} escolhida={aberta?.p.id ?? null}
            aoAbrir={(id) => (aberta?.p.id === id ? fecharPessoa() : setAbertaId(id))}
            aoMarcar={(id, v) => setDesmarcados((s) => alternar(s, id, !v))}
            aoMarcarTodos={(v) => setDesmarcados(v ? new Set() : new Set(paraPagar.filter((x) => !x.pago && x.total > 0.005).map((x) => x.p.id)))} />

          <div className="flex min-w-0 flex-col gap-4 min-[1200px]:sticky min-[1200px]:top-4 min-[1200px]:col-start-2 min-[1200px]:row-span-2 min-[1200px]:row-start-1 min-[1200px]:self-start">
            {aberta && (
              <PainelPessoa key={aberta.p.id} x={aberta} campos={extraDe(aberta.p)} ocupado={pending} aoFechar={fecharPessoa}
                aoDigitar={(c) => setExtrasSem((o) => ({ ...o, [aberta.p.id]: { ...extraDe(aberta.p), ...c } }))}
                aoSalvar={(c) => salvarExtraDe(aberta.p, c)}
                aoAdiant={(v) => setDescontarAdiant((s) => alternar(s, aberta.p.id, v))}
                aoFiado={(v) => setDescontar((s) => alternar(s, aberta.p.id, v))}
                aoFiadoValor={(t) => setDescontarValor((o) => ({ ...o, [aberta.p.id]: t }))}
                aoCofre={(v) => setSemCofre((s) => alternar(s, aberta.p.id, !v))}
                aoAjustarNotas={() => aberta.cofre && setAjustando({ id: aberta.p.id, nome: aberta.p.nome, alvo: aberta.cofre.alvo, ate: aberta.cofre.ate })}
                aoLigar={() => setLigando({ pessoaId: aberta.p.id })}
                aoLancarDiferenca={() => lancarDiferenca(aberta.p, aberta.falta)}
                aoDesfazer={() => desfazer(aberta.desfazivel!, aberta.p.nome)}
                aoDesfazerLigacao={(id) => desfazerLigacao(aberta.ligados.find((g) => g.pagamentoId === id)!, aberta.p.nome)} />
            )}
            <QuadroLancar marcados={aLancar.length} total={totalALancar} emMaos={totalALancar - totalDesconto}
              cofre={totalCofre > 0.005 ? { valor: totalCofre, n: aLancar.filter((x) => doCofre(x.p.id)).length } : null}
              pagamento={pagamento} aoMudar={setPagamento} ocupado={pending} aoLancar={lancar}
              fiado={comFiado.length ? { n: comFiado.length, todos: comFiado.every((x) => descontar.has(x.p.id)), aoMudar: () => setDescontar(comFiado.every((x) => descontar.has(x.p.id)) ? new Set() : new Set(comFiado.map((x) => x.p.id))) } : null}
              retro={retroIds.length ? { n: retroIds.length, valor: totalRetro, aoTirar: tirarRetro } : null} />
          </div>

          <div className="@container flex min-w-0 flex-col gap-4">
            {podemExtra.length > 0 && (
              <label className="cartao flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-[15px] text-texto">
                <span className="min-w-0 flex-1 basis-60">Extra para quem não está na lista<span className="block text-[13.5px] text-texto-suave">Carteira assinada que fez algo a mais, por exemplo. Não conta como dia.</span></span>
                <select value="" onChange={(e) => { const id = e.target.value; if (id) { setSoExtra((s) => new Set(s).add(id)); setAbertaId(id); } }} className="campo max-sm:w-full">
                  <option value="">Escolha a pessoa…</option>
                  {podemExtra.map((p) => <option key={p.id} value={p.id}>{p.nome}{vinculoDoTurno(p, "dia") === "clt" || vinculoDoTurno(p, "noite") === "clt" ? " (CLT)" : ""}</option>)}
                </select>
              </label>
            )}
            <ContaDaSemana linhas={paraPagar} dia={calc.turnoDia} noite={calc.turnoNoite} />
          </div>
        </div>
      ))}

      {recado && !adiantAberto && !addAberto && (
        <div className="barra-de-baixo mt-4">
          <div role={recado.erro ? "alert" : "status"} className="flex items-center gap-3 rounded-controle bg-painel-cartao px-4 py-2 text-[15px] font-semibold text-texto shadow-foco-cartao">
            <Icone nome={recado.erro ? "alerta" : "certo"} tamanho={20} className={`shrink-0 ${recado.erro ? "text-urgente-texto" : "text-ok-texto"}`} />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{recado.texto}{recado.contas && <> <Link href="/financeiro/contas" className="link">Ver em Contas a pagar</Link></>}</span>
            <button type="button" aria-label="Fechar o aviso" onClick={() => setRecado(null)} className="btn-icone">✕</button>
          </div>
        </div>
      )}
      {/* Flutua: dentro da página, a tabela pularia a cada clique. */}
      {(temMarcaSalvando || pending || extrasIndo > 0) && (
        <span role="status" className={`pilula pilula-info pointer-events-none fixed left-1/2 z-40 -translate-x-1/2 shadow-lg ${recado ? "bottom-24" : "bottom-4"}`}>
          {temMarcaSalvando ? `Salvando ${plural(salvandoMarca.size, "marcação", "marcações")}… não saia da tela` : "Salvando…"}
        </span>
      )}
    </div>
  );
}

function Numero({ rotulo, valor, info, destaque = false, alerta }: { rotulo: string; valor: number; info: string; destaque?: boolean; alerta?: string }) {
  return (
    <div className={`min-w-0 rounded-cartao px-4 py-3.5 sm:px-5 ${destaque ? "bg-destaque" : "bg-painel-cartao shadow-cartao"}`}>
      <p className="text-[13.5px] font-semibold text-texto-suave">{rotulo}</p>
      <p className="numero-grande mt-1 text-[clamp(19px,5.4vw,28px)] whitespace-nowrap text-texto">{brl(valor)}</p>
      <p className="mt-0.5 text-[13.5px] text-texto-suave">{info}</p>
      {alerta && <p className="mt-0.5 text-[13.5px] font-semibold text-urgente-texto">{alerta}</p>}
    </div>
  );
}

/** "Mais": o que se usa de vez em quando. Fecha com Esc, tocando fora ou ao escolher. */
function Mais({ className = "", itens }: { className?: string; itens: { nome: string; icone: NomeIcone; dica: string; fazer: () => void }[] }) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setAberto(false); botao.current?.focus(); } };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  return (
    <div ref={caixa} className={`relative ${className}`}>
      <button ref={botao} type="button" aria-expanded={aberto} onClick={() => setAberto((v) => !v)} className="btn-secundario max-sm:px-3">Mais <Icone nome="mais" tamanho={18} /></button>
      {aberto && (
        <div className="absolute right-0 top-full z-30 mt-2 w-[min(320px,calc(100vw-32px))] rounded-cartao bg-painel-cartao p-1.5 shadow-foco-cartao">
          {itens.map((i) => (
            <button key={i.nome} type="button" onClick={() => { botao.current?.focus(); setAberto(false); i.fazer(); }} className="flex min-h-11 w-full items-center gap-3 rounded-controle px-3 py-2 text-left hover:bg-superficie-suave">
              <Icone nome={i.icone} tamanho={20} className="shrink-0 text-texto-suave" />
              <span className="min-w-0"><span className="block text-[15px] font-semibold text-texto">{i.nome}</span><span className="block text-[13.5px] text-texto-suave">{i.dica}</span></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
