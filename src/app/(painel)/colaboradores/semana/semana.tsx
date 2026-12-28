"use client";

import { Icone } from "@/components/icone";
import { dinheiroOuZero, lerDinheiro } from "@/lib/dinheiro";
import { CopiarPix } from "@/components/copiar-pix";
import { avisar, confirmar } from "@/components/dialogo";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { brl, rotuloDia, rotuloSemana, somarDias, deYmd, segundaDe, vinculoDoTurno } from "@/lib/equipe";
import { EnvelopeCofre } from "./envelope-cofre";
import { ArquivoPix, type CandidatoPix } from "./arquivo-pix";
import { LigarPagamento, deOnde, sugestaoPara, type PagoFora, type QuemFalta } from "./ligar-pagamento";
import { desfazerAcerto, desfazerLigacaoPagamento, ligarPagamentoFeito } from "./actions";
import { BotaoAcao } from "@/components/enviar";
import type { PagoConfirmado } from "./pix-lote-actions";
import { useGuardado } from "@/lib/use-guardado";
import { descreverQuantidades, envelopeAceito, montarEnvelope, montarEnvelopes, tetoDoEnvelope, valorDe, valorDoEnvelope, type Quantidades } from "@/lib/cofre";
import { criarEsporadico, excluirAdiantamento, excluirDezPorCento, lancarComplementoSemana, lancarPagamentosSemana, marcarPresenca, preencherEscalaFixa, presencasDaSemana, registrarAdiantamento, salvarDescontoDez, tirarDoCofrePagos, salvarDezPorCento, salvarExtra, type Turno } from "./actions";
import { repartirDez } from "@/lib/dez-repartir";
import { pareceVersaoVelha, recarregarUmaVez } from "@/components/vigia-versao";

export type Pessoa = {
  id: string;
  nome: string;
  turno: "dia" | "noite" | "ambos" | "proprietario";
  vinculo: "clt" | "freelance";
  vinculo_noite: "clt" | "freelance" | null;
  bate_ponto?: boolean;
  funcao: string | null;
  valor_dia: number | null;
  valor_noite: number | null;
  valor_free?: number | null;    // CLT trabalhando fora da escala (free)
  dias_dia?: number[] | null;    // escala (0=dom): pra CLT, dia fora daqui = free
  dias_noite?: number[] | null;
  salario_base: number | null;
  recebe_10: boolean;
  peso_10: number;
  esporadico: boolean;
  ativo: boolean;
  pix_tipo?: string | null;     // chave Pix pra pagar (0323)
  pix_chave?: string | null;
  tem_cpf?: boolean;            // o arquivo Pix exige o CPF de quem recebe
};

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

const inputCls =
  "campo";

const numBRtxt = dinheiroOuZero;
const fmtNum = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Pago = { id?: string; colaborador_id: string; valor: number; lancamento_id: string | null; desconto: number };
/** Acerto ligado a um pagamento que já tinha saído do caixa ou do cofre. */
type Ligado = { pagamentoId: string; colaborador_id: string; origem: "caixa" | "cofre"; data: string };
/** O último lançamento da pessoa na semana, feito por esta tela. */
type Desfazivel = { pagamentoId: string; colaborador_id: string; valor: number; temDesconto: boolean; conta: "aberta" | "paga" | "cofre" | "sumiu" };
// Adiantamento em aberto: dinheiro dado antes do acerto, descontado na próxima semana lançada.
type Adiantamento = { id: string; colaborador_id: string; nome: string; valor: number; data: string; motivo: string | null };

export function SemanaClient({
  segunda, dias, pessoas, presencasIniciais, dezIniciais, servicoCaixa = {}, descontoDezPadrao = 0, pagos, fiadoPor, extrasIniciais, adiantamentos, inativos10 = [], novos10 = [], batidasPonto = [], pontoSemPessoa = [], cofreSaldo = null, pagosParaCofre = [], ligados = [], desfaziveis = [], pagosFora = [],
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
      setMsg(`✓ Adiantamento de ${brl(v)} registrado pra ${p.nome}${doCofre ? " (saiu do cofre)" : ""}. Sai no próximo acerto.`);
      router.refresh();
    });
  }
  // Extra e desconto por pessoa na semana (valor + motivo; extra tem turno).
  type ExtraSem = { valor: string; motivo: string; turno: Turno; desconto: string; descMotivo: string };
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
  function salvarExtraDe(p: Pessoa, patch?: Partial<ExtraSem>) {
    const e = { ...extraDe(p), ...patch };
    const v = numBRtxt(e.valor);
    const d = numBRtxt(e.desconto);
    setExtrasSem((o) => ({ ...o, [p.id]: { ...e, valor: v ? fmtNum(v) : "", desconto: d ? fmtNum(d) : "" } }));
    start(async () => {
      const r = await salvarExtra(segunda, p.id, v, e.motivo, e.turno, d, e.descMotivo);
      if (r.erro) setErro(r.erro);
    });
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
    start(async () => {
      const r = await lancarComplementoSemana(segunda, p.id, p.nome, diferenca, detalhe, { jaPago, data: dataPag, forma: formaPag || null });
      setMsg("erro" in r && r.erro ? r.erro : `✓ Diferença de ${brl(diferenca)} lançada pra ${p.nome}.`);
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
  const [jaPago, setJaPago] = useState(false);
  const [dataPag, setDataPag] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [formaPag, setFormaPag] = useState("Dinheiro");
  const [msg, setMsg] = useState<string | null>(null);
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
  const [dez, setDez] = useState<DezLinha[]>(() =>
    dezIniciais.map((d) => ({ data: d.data, valor: Number(d.valor) ? fmtNum(Number(d.valor)) : "", pagar_em: d.pagar_em, origem: d.origem, desconto_pct: Number(d.desconto_pct) || 0, divisao: d.divisao ?? null })),
  );
  const [novaNoite, setNovaNoite] = useState("");
  const [extras, setExtras] = useState<Set<string>>(new Set()); // esporádicos trazidos pra semana
  const [erro, setErro] = useState<string | null>(null);
  const [addAberto, setAddAberto] = useState(false);
  const [novoNome, setNovoNome] = useState("");
  const [novoDia, setNovoDia] = useState("");
  const [novoNoite, setNovoNoite] = useState("");
  const [buscaExtra, setBuscaExtra] = useState("");
  const [modo, setModo] = useState<"grade" | "resumo">("grade");
  const [turnoFiltro, setTurnoFiltro] = useState<"todos" | "dia" | "noite">("todos");
  // Ordem da tabela do Resumo: por nome (igual ao relatório impresso) ou pelo
  // maior valor. Fica lembrada neste computador.
  // (entra logo depois da primeira montagem, que sai igual à do servidor: ver use-guardado)
  const [ordemGuardada, guardarOrdem] = useGuardado("semana_ordem_resumo");
  const ordemResumo: "nome" | "valor" = ordemGuardada === "valor" ? "valor" : "nome";
  const setOrdemResumo = (o: "nome" | "valor") => guardarOrdem(o);
  // Pessoas puxadas pro Resumo só pra receber um extra (ex.: CLT que fez algo a mais, sem contar como dia).
  const [soExtra, setSoExtra] = useState<Set<string>>(new Set());
  const [escolhendoExtra, setEscolhendoExtra] = useState("");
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
      const custo = Math.round(arrecadado * (Number(e.desconto_pct) || 0)) / 100;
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
      return { data: e.data, pagar_em: e.pagar_em, arrecadado, custo, pct: Number(e.desconto_pct) || 0, pool, presentes: presentes.length, pesoTotal, unit, pesoDe, parteDe, nestaSemana: e.pagar_em === segunda };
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
  }, [dias, dez, naGrade, pessoas, marcadas, segunda, extrasSem, inativos10, novos10]);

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
          try { sessionStorage.setItem(AVISO_MARCAS, "O sistema foi atualizado enquanto você marcava e a tela recarregou. As últimas marcações (as que ainda estavam salvando) podem não ter entrado: confira a grade."); } catch { /* sem armazenamento */ }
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
  function addNoite() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(novaNoite)) return;
    if (dez.some((e) => e.data === novaNoite)) { setErro("Essa noite já está na lista."); return; }
    const pagarEm = somarDias(segundaDe(novaNoite), 7);
    setDez((l) => [...l, { data: novaNoite, valor: "", pagar_em: pagarEm, desconto_pct: descontoDezPadrao }].sort((a, b) => (a.data < b.data ? -1 : 1)));
    setNovaNoite("");
    start(async () => {
      const r = await salvarDezPorCento(novaNoite, 0, pagarEm);
      if (r.erro) setErro(r.erro);
      else router.refresh(); // carrega as presenças daquela noite se for de outra semana
    });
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

  const hoje = new Date();
  const ehHoje = (d: string) => deYmd(d).toDateString() === hoje.toDateString();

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
      setMsg(`✓ ${r.n} pagamento(s) saíram do cofre (${brl(totalRetro)}).`);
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
        fora.push(`${x.p.nome}: lançado o que foi pago (${brl(p.valor)}); falta ${brl(total - p.valor)}, use "Lançar diferença" na tabela`);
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
        (talvezPagos.length ? `\n\nAtenção: ${talvezPagos.join(", ")} ${talvezPagos.length > 1 ? "parecem" : "parece"} já ter recebido pelo caixa ou pelo cofre. Se já recebeu, volte e use o botão "Ligar" na linha da pessoa, senão o pagamento conta duas vezes.` : "") +
        (totalDesconto > 0 ? `\n\nFiado descontado: ${brl(totalDesconto)} (sai em mãos ${brl(totalALancar - totalDesconto)}). As compras internas dessas pessoas serão marcadas como pagas.` : ""),
      nCofre ? { detalhe: `Sai do cofre: ${brl(totalCofre)} em ${nCofre} envelope(s), cada um arredondado pra cima até a moeda que fecha. Essas contas já entram pagas, em Dinheiro.`, okTexto: "Lançar e tirar do cofre" } : undefined,
    );
    if (!ok) return;
    start(async () => {
      const r = await lancarPagamentosSemana(
        segunda,
        aLancar.map((x) => itemLancar(x, doCofre(x.p.id) ? envelopes[x.p.id] ?? null : null)),
        { jaPago, data: dataPag, forma: formaPag || null },
      );
      if (r.erro) setErro(r.erro);
      else {
        setMsg(`${r.n} lançamento(s) criado(s) no Contas a pagar${r.totalDesc ? `, descontado em mãos ${brl(r.totalDesc)} (adiantamento/fiado)` : ""}${nCofre ? `; ${brl(totalCofre)} saiu do cofre` : ""}.`);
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
    setErro(null);
    setMsg(`✓ Semana de ${x.p.nome} ligada ao pagamento de ${brl(l.valor)} feito ${deOnde(l.origem)}. Nada foi lançado de novo.`);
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
    setErro(null);
    setMsg(`✓ Acerto de ${nome} desfeito: ${brl(d.valor)} voltou a ficar a pagar.`);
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
    setErro(null);
    setMsg(`✓ Ligação desfeita: a semana de ${nome} voltou a ficar a pagar.`);
    router.refresh();
  }

  const ajusteInicial = ajustando ? (ajustando.id === "__adiant" ? adiantEnv : envelopes[ajustando.id] ?? envelopesRetro[ajustando.id] ?? null) : null;

  return (
    <div className="pagina">
      {pixAberto && <ArquivoPix segunda={segunda} candidatos={candidatosPix} onPagos={lancarPagosPix} onFechar={() => setPixAberto(false)} />}
      {ligando && <LigarPagamento segunda={segunda} pessoas={quemFalta} inicial={ligando.pessoaId} pagos={pagosFora} aoLigar={ligarPago} aoFechar={() => setLigando(null)} />}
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
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="titulo-pagina">Semana e 10%</h1>
          <p className="mt-1 text-sm text-texto-suave">
            Marque quem trabalhou em cada dia (dia ou noite). O 10% de cada noite é dividido por quem trabalhou naquela noite e entra no acerto da semana seguinte.
            {" "}<Link href="/colaboradores" className="link">Cadastro da equipe</Link>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/colaboradores/semana?s=${somarDias(segunda, -7)}`} className="btn-mini">← anterior</Link>
          <span className="flex min-h-11 items-center rounded-controle bg-destaque px-3 text-sm font-semibold text-texto-marca-pilula">{rotuloSemana(segunda)}</span>
          <Link href={`/colaboradores/semana?s=${somarDias(segunda, 7)}`} className="btn-mini">próxima →</Link>
        </div>
      </div>

      {pontoSemPessoa.length > 0 && (
        <div className="mb-4 rounded-cartao border border-aviso-texto/40 bg-aviso-fundo px-4 py-2 text-sm text-aviso-texto">
          <b>Batidas no relógio sem colaborador ligado:</b>{" "}
          {pontoSemPessoa.map((x) => `${x.nome || "sem nome"} (CPF final ${x.cpf.slice(-4)}, ${x.n} batida${x.n === 1 ? "" : "s"})`).join(" · ")}.
          {" "}Cadastre o CPF da pessoa em <Link href="/colaboradores" className="link">Colaboradores</Link>; as próximas batidas entram sozinhas.
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setModo("grade")} aria-pressed={modo === "grade"} className="filtro"><span className="inline-flex items-center gap-1.5"><Icone nome="horario" tamanho={14} /> Grade</span></button>
          <button onClick={() => setModo("resumo")} aria-pressed={modo === "resumo"} className="filtro"><span className="inline-flex items-center gap-1.5"><Icone nome="dinheiro" tamanho={14} /> Resumo pra pagar</span></button>
        </div>
        <button disabled={pending}
          onClick={() => start(async () => { const r = await preencherEscalaFixa(segunda); if (r.erro) setErro(r.erro); else router.refresh(); })}
          className="btn-mini"
          title="Marca os dias fixos de cada pessoa (não apaga o que já foi marcado)"
        >
          <Icone nome="brilho" tamanho={15} className="mr-1.5" /> Preencher com a escala fixa
        </button>
        <button onClick={() => setAddAberto((v) => !v)} className="btn-mini text-texto-marca">
          + Free esporádico
        </button>
        <button
          onClick={() => setAdiantAberto((v) => !v)}
          className="btn-mini text-texto-marca"
          title="Dinheiro dado antes do acerto; sai do valor em mãos na próxima semana lançada"
        >
          <Icone nome="dinheiro" tamanho={15} className="mr-1.5" /> Adiantamento{adiantamentos.length > 0 ? ` (${adiantamentos.length})` : ""}
        </button>
        <button
          onClick={() => setLigando({ pessoaId: null })}
          className="btn-mini"
          title="A pessoa já recebeu por uma saída do caixa ou pelo cofre: liga a semana a esse pagamento, sem lançar de novo"
        >
          <Icone nome="dinheiro" tamanho={15} className="mr-1.5" /> Já foi pago
        </button>
        <button
          onClick={() => setPixAberto(true)}
          className="btn-mini"
          title="Monta o arquivo pra pagar todo mundo por Pix de uma vez no Internet Banking"
        >
          <Icone nome="dinheiro" tamanho={15} className="mr-1.5" /> Arquivo Pix
        </button>
        <button onClick={baixarCsv} className="btn-mini">
          <Icone nome="baixar" tamanho={15} className="mr-1.5" /> Planilha (CSV)
        </button>
        <button
          onClick={abrirRelatorio}
          className="btn-mini"
          title="Abre numa aba nova, pronto pra imprimir ou salvar em PDF, com coluna de assinatura"
        >
          <Icone nome="imprimir" tamanho={15} className="mr-1.5" /> Relatório dos pagamentos
        </button>
        <div className="flex flex-wrap gap-2" title="Filtrar por turno">
          {([["todos", "Todos"], ["dia", "Dia"], ["noite", "Noite"]] as const).map(([k, rot]) => (
            <button key={k} onClick={() => setTurnoFiltro(k)} aria-pressed={turnoFiltro === k} className="filtro">
              {rot}
            </button>
          ))}
        </div>
        {modo !== "grade" && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-texto-suave">Ordem:</span>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Ordem da lista">
              {([["nome", "Nome (A–Z)"], ["valor", "Maior valor"]] as const).map(([k, rot]) => (
                <button key={k} type="button" aria-pressed={ordemResumo === k} onClick={() => setOrdemResumo(k)} className="filtro">
                  {rot}
                </button>
              ))}
            </div>
          </div>
        )}
        {/* O aviso de "salvando" flutua no pé da tela: dentro da barra ele quebrava
            linha a cada clique e a tabela inteira pulava pra baixo e voltava. */}
        {(temMarcaSalvando || pending) && (
          <span role="status" className="pilula pilula-info pointer-events-none fixed bottom-4 left-1/2 z-40 -translate-x-1/2 shadow-lg">
            {temMarcaSalvando
              ? `Salvando ${salvandoMarca.size} ${salvandoMarca.size === 1 ? "marcação" : "marcações"}… não saia da tela`
              : "Salvando…"}
          </span>
        )}
        {erro && <span role="alert" className="text-xs text-urgente-texto">{erro}</span>}
      </div>
      {avisoMarcas && (
        <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-cartao bg-destaque px-4 py-3 text-sm text-texto">
          <span>{avisoMarcas}</span>
          <button type="button" onClick={() => setAvisoMarcas(null)} className="btn-mini">Fechar</button>
        </div>
      )}

      {adiantAberto && (
        <div className="mb-4 rounded-cartao border border-primaria/50 bg-destaque p-4">
          <p className="mb-1 text-sm font-medium">Adiantamento</p>
          <p className="mb-3 text-xs text-texto-suave">
            Dinheiro que você deu antes do acerto. Fica em aberto e sai do valor em mãos no próximo acerto lançado, separado do fiado das compras internas.
            A conta no Contas a pagar continua com o valor cheio. Se o dinheiro saiu do caixa, faça também a sangria lá.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <select value={adiantPessoa} onChange={(e) => setAdiantPessoa(e.target.value)} className={`${inputCls} w-56`}>
              <option value="">Pessoa…</option>
              {pessoas.filter((p) => p.turno !== "proprietario").map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
            {(() => { const p = pessoas.find((x) => x.id === adiantPessoa); return p ? <CopiarPix tipo={p.pix_tipo} chave={p.pix_chave} /> : null; })()}
            <input aria-label="R$ valor" value={adiantValor} onChange={(e) => setAdiantValor(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") registrarAdiant(); }} placeholder="R$ valor" inputMode="decimal" className={`${inputCls} w-28`} />
            <input type="date" value={adiantData} onChange={(e) => setAdiantData(e.target.value)} className={inputCls} />
            <input aria-label="motivo (opcional)" value={adiantMotivo} onChange={(e) => setAdiantMotivo(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") registrarAdiant(); }} placeholder="motivo (opcional)" className={`${inputCls} w-48`} />
            <button onClick={registrarAdiant} disabled={pending} className="btn-principal min-h-11 px-3 text-sm">
              Registrar adiantamento
            </button>
          </div>
          {cofreSaldo && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <label className="flex cursor-pointer items-center gap-1 text-texto-suave">
                <input type="checkbox" checked={adiantCofre} onChange={(e) => setAdiantCofre(e.target.checked)} /> dinheiro do cofre
              </label>
              {adiantCofre && adiantV > 0 && (adiantEnv ? (
                <span className="text-texto-fraco">sai: {descreverQuantidades(adiantEnv)}</span>
              ) : (
                <span className="text-urgente-texto">o cofre não tem notas pra esse valor</span>
              ))}
              {adiantCofre && adiantV > 0 && (
                <button type="button" onClick={() => setAjustando({ id: "__adiant", nome: "adiantamento", alvo: adiantV })} className="btn-mini">
                  Ajustar notas
                </button>
              )}
            </div>
          )}
          {adiantamentos.length > 0 && (
            <div className="mt-3">
              <p className="mb-1 text-xs font-bold text-texto-fraco">Em aberto (saem no próximo acerto de cada pessoa)</p>
              <ul className="space-y-1 text-sm">
                {adiantamentos.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{a.nome}</span>
                    <span className="text-texto-suave">{rotuloDia(a.data)}</span>
                    <span className="font-semibold">{brl(Number(a.valor))}</span>
                    {a.motivo && <span className="text-xs text-texto-suave">{a.motivo}</span>}
                    <button disabled={pending}
                      onClick={async () => {
                        if (!await confirmar(`Excluir o adiantamento de ${brl(Number(a.valor))} de ${a.nome}?`)) return;
                        start(async () => { const r = await excluirAdiantamento(a.id); if (r.erro) setErro(r.erro); else router.refresh(); });
                      }}
                      className="btn-mini btn-perigo"
                    >
                      Excluir
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {addAberto && (
        <div className="mb-4 rounded-cartao border border-primaria/50 bg-destaque p-4">
          <p className="mb-2 text-sm font-medium">Trazer alguém pra esta semana</p>
          {foraDaGrade.length > 0 && (
            <div className="mb-3">
              <input aria-label="Buscar quem já está cadastrado"
                value={buscaExtra}
                onChange={(e) => setBuscaExtra(e.target.value)}
                placeholder="Buscar quem já está cadastrado…"
                className={`${inputCls} mb-2 w-full sm:w-72`}
              />
              <div className="flex flex-wrap gap-1.5">
                {foraDaGrade
                  .filter((p) => !buscaExtra || p.nome.toLowerCase().includes(buscaExtra.toLowerCase()))
                  .slice(0, 30)
                  .map((p) => (
                    <button
                      key={p.id}
                      onClick={() => { setExtras((s) => new Set(s).add(p.id)); setAddAberto(false); }}
                      className="rounded-full border border-borda-forte bg-painel-cartao px-3 py-1 text-sm hover:border-orange-500"
                    >
                      {p.nome}{p.esporadico ? " · free" : ""}
                    </button>
                  ))}
              </div>
            </div>
          )}
          <p className="mb-1 text-xs font-bold text-texto-fraco">Ou cadastrar um free novo</p>
          <div className="flex flex-wrap items-center gap-2">
            <input aria-label="Nome" value={novoNome} onChange={(e) => setNovoNome(e.target.value)} placeholder="Nome" className={`${inputCls} w-48`} />
            <input aria-label="R$ dia" value={novoDia} onChange={(e) => setNovoDia(e.target.value)} placeholder="R$ dia" inputMode="decimal" className={`${inputCls} w-24`} />
            <input aria-label="R$ noite" value={novoNoite} onChange={(e) => setNovoNoite(e.target.value)} placeholder="R$ noite" inputMode="decimal" className={`${inputCls} w-24`} />
            <button disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await criarEsporadico(novoNome, numBRtxt(novoDia) || null, numBRtxt(novoNoite) || null);
                  if (r.erro) { setErro(r.erro); return; }
                  if (r.id) setExtras((s) => new Set(s).add(r.id!));
                  setNovoNome(""); setNovoDia(""); setNovoNoite(""); setAddAberto(false);
                  router.refresh();
                })
              }
              className="btn-principal min-h-11 px-3 text-sm"
            >
              Cadastrar e trazer
            </button>
          </div>
        </div>
      )}

      {/* 10% da noite: painel separado. Cada noite tem a data em que foi gerada e a
          semana em que é paga (padrão: a seguinte). A divisão usa quem trabalhou NAQUELA noite. */}
      <div className="mb-4 rounded-cartao border border-borda bg-info-fundo p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="flex items-center gap-1.5 font-semibold"><Icone nome="noite" tamanho={15} /> 10% da noite</p>
            <p className="text-xs text-texto-suave">
              Digite o arrecadado de cada noite. Entra no acerto desta semana ({rotuloSemana(segunda)}) o que está marcado como <b>paga nesta semana</b> — normalmente as noites da semana passada.
            </p>
            <DescontoDez pct={descontoDezPadrao} segunda={segunda} />
          </div>
          <div className="flex items-center gap-2 text-sm">
            <input type="date" value={novaNoite} onChange={(e) => setNovaNoite(e.target.value)} className={inputCls} />
            <button onClick={addNoite} disabled={!novaNoite} className="btn-secundario">
              + Adicionar noite
            </button>
          </div>
        </div>
        {dez.length === 0 ? (
          <p className="text-sm text-texto-suave">Nenhuma noite lançada. Adicione a data da noite e digite o valor.</p>
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabela (role para os lados se precisar)">
            <table className="min-w-[720px] w-full text-sm">
              <thead className="rotulo text-left">
                <tr>
                  <th className="px-2 py-1">Noite</th>
                  <th className="px-2 py-1 text-right">10% arrecadado</th>
                  <th className="px-2 py-1">Paga em</th>
                  <th className="px-2 py-1 text-center">Trabalharam</th>
                  <th className="px-2 py-1 text-right">Cada um</th>
                  <th className="px-2 py-1"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {calc.porNoite.map((n, i) => {
                  const e = dez[i];
                  const opcoesPagar = Array.from(new Set([somarDias(segundaDe(n.data), 7), segunda, somarDias(segunda, 7), n.pagar_em])).sort();
                  return (
                    <tr key={n.data} className={n.nestaSemana ? "bg-painel-cartao " : "opacity-70"}>
                      <td className="px-2 py-1 font-medium whitespace-nowrap">
                        {rotuloDia(n.data)}
                        {(n.data < dias[0] || n.data > dias[6]) && <span className="ml-1 text-mini text-texto-fraco">(outra semana)</span>}
                      </td>
                      <td className="px-2 py-1 text-right">
                        <input aria-label="0,00"
                          value={e.valor}
                          onChange={(ev) => setDez((l) => l.map((x) => (x.data === n.data ? { ...x, valor: ev.target.value } : x)))}
                          onBlur={(ev) => salvarDez(n.data, ev.target.value, e.pagar_em)}
                          onKeyDown={(ev) => { if (ev.key === "Enter") (ev.target as HTMLInputElement).blur(); }}
                          inputMode="decimal"
                          placeholder="0,00"
                          className={`${inputCls} w-28 text-right font-semibold`}
                        />
                        {n.pct > 0 && n.arrecadado > 0 && (
                          <div className="mt-0.5 text-mini text-texto-suave">− {brl(n.custo)} custos ({n.pct}%) · divide {brl(n.pool)}</div>
                        )}
                        {servicoCaixa[n.data] != null && (() => {
                          const cx = servicoCaixa[n.data];
                          const igual = Math.abs(cx - numBRtxt(e.valor)) < 0.01;
                          return (
                            <div className={`mt-0.5 text-mini ${igual ? "text-texto-fraco" : "text-aviso-texto"}`}>
                              caixa {brl(cx)}
                              {!igual && (
                                <button type="button" onClick={() => salvarDez(n.data, fmtNum(cx), e.pagar_em)} className="btn-mini ml-1">Usar</button>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="px-2 py-1">
                        <select
                          value={e.pagar_em}
                          onChange={(ev) => salvarDez(n.data, e.valor, ev.target.value)}
                          className={`${inputCls}  ${n.nestaSemana ? "border-info-texto font-medium" : ""}`}
                        >
                          {opcoesPagar.map((s) => (
                            <option key={s} value={s}>
                              semana {rotuloSemana(s)}{s === segunda ? " (esta)" : ""}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-1 text-center">
                        {n.presentes > 0 ? <span className="inline-flex items-center gap-1">{n.presentes} <Icone nome="noite" tamanho={13} /></span> : n.pool > 0 ? <span className="text-urgente-texto">ninguém marcado nessa noite</span> : "—"}
                      </td>
                      <td className="px-2 py-1 text-right font-semibold">{n.presentes > 0 ? brl(n.unit) : "—"}</td>
                      <td className="px-2 py-1 text-right">
                        <button onClick={() => removerNoite(n.data)} className="btn-icone btn-perigo"><Icone nome="lixeira" tamanho={15} titulo="Excluir" /></button>
                      </td>
                    </tr>
                  );
                })}
                <tr className="border-t border-borda font-semibold">
                  <td className="px-2 py-1" colSpan={1}>Entra nesta semana</td>
                  <td className="px-2 py-1 text-right">
                    {brl(calc.totalPool)}
                    {calc.totalCusto > 0 && <div className="text-mini font-normal text-texto-suave">arrecadado {brl(calc.totalArrecadado)} − custos {brl(calc.totalCusto)}</div>}
                  </td>
                  <td className="px-2 py-1 text-xs font-normal text-texto-suave" colSpan={4}>
                    {calc.noitesPagas.length} noite{calc.noitesPagas.length === 1 ? "" : "s"} · quem trabalhou nelas recebe no acerto desta semana, mesmo sem trabalhar agora
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modo === "grade" ? (
        <div className="overflow-x-auto rounded-cartao bg-painel-cartao" tabIndex={0} role="region" aria-label="Tabela (role para os lados se precisar)">
          <table className="w-full text-sm">
            <thead className="rotulo">
              <tr>
                <th className="sticky left-0 z-10 bg-superficie-suave px-3 py-2 text-left">Pessoa</th>
                {dias.map((d) => (
                  <th key={d} className={`px-1 py-2 text-center ${ehHoje(d) ? "text-orange-600" : ""}`}>{rotuloDia(d)}</th>
                ))}
                <th className="px-3 py-2 text-right">Semana</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borda">
              {calc.porPessoa.filter((x) => cabeNoFiltro(x.p)).map(({ p, nDias, nNoites, total, clt, cltDia, cltNoite }) => (
                <tr key={p.id} className="">
                  <td className="sticky left-0 z-10 bg-painel-cartao px-3 py-1.5">
                    <div className="font-medium text-texto">
                      {p.nome}
                      {p.esporadico && <span className="ml-1 rounded bg-aviso-fundo px-1 text-mini text-aviso-texto">free</span>}
                    </div>
                    <div className="text-mini text-texto-fraco">
                      {clt
                        ? "CLT"
                        : [
                            p.turno !== "noite" ? (cltDia ? "dia CLT" : p.valor_dia ? `dia ${fmtNum(Number(p.valor_dia))}` : "") : "",
                            p.turno !== "dia" ? (cltNoite ? "noite CLT" : p.valor_noite ? `noite ${fmtNum(Number(p.valor_noite))}` : "") : "",
                          ].filter(Boolean).join(" · ")}
                      {p.recebe_10 ? " · 10%" : ""}
                    </div>
                  </td>
                  {dias.map((d) => {
                    const kd = marcadas.has(chave(p.id, d, "dia"));
                    const kn = marcadas.has(chave(p.id, d, "noite"));
                    const sd = salvandoMarca.has(chave(p.id, d, "dia"));
                    const sn = salvandoMarca.has(chave(p.id, d, "noite"));
                    const mostraDia = p.turno !== "noite" && turnoFiltro !== "noite";
                    const mostraNoite = p.turno !== "dia" && turnoFiltro !== "dia";
                    return (
                      <td key={d} className={`px-1 py-1 text-center ${ehHoje(d) ? "bg-destaque" : ""}`}>
                        <div className="flex justify-center gap-0.5">
                          <button
                            onClick={() => toggle(p, d, "dia")}
                            title="Trabalhou de dia"
                            className={`h-8 w-8 rounded-controle border text-base ${kd ? "border-aviso-texto/40 bg-aviso-texto text-texto" : "border-borda text-texto-fraco hover:border-aviso-texto/40 "}  ${mostraDia ? "" : "opacity-30"} ${sd ? "animate-pulse" : ""}`}
                          >
                            <Icone nome="dia" tamanho={17} titulo="Trabalhou de dia" />
                          </button>
                          <button
                            onClick={() => toggle(p, d, "noite")}
                            title="Trabalhou de noite"
                            className={`h-8 w-8 rounded-controle border text-base ${kn ? "border-info-texto bg-info-texto text-painel-cartao" : "border-borda text-texto-fraco hover:border-info-texto "}  ${mostraNoite ? "" : "opacity-30"} ${sn ? "animate-pulse" : ""}`}
                          >
                            <Icone nome="noite" tamanho={17} titulo="Trabalhou de noite" />
                          </button>
                        </div>
                        {(() => {
                          // CLT trabalhando fora da escala = free (pago pelo "valor do free").
                          const dow = deYmd(d).getDay();
                          const fDia = kd && vinculoDoTurno(p, "dia") === "clt" && foraDaEscala(p, "dia", dow);
                          const fNoite = kn && vinculoDoTurno(p, "noite") === "clt" && foraDaEscala(p, "noite", dow);
                          if (!fDia && !fNoite) return null;
                          return <div className="mt-0.5 text-xs font-semibold text-ok-texto" title={p.valor_free ? `Free: ${brl(Number(p.valor_free))}` : "Free sem valor: preencha o valor do free no cadastro"}>free{p.valor_free ? "" : " ?"}</div>;
                        })()}
                        {(() => {
                          // Horários do relógio de ponto (migration 0221), primeiro e último de cada turno.
                          const faixa = (t: Turno) => {
                            const hs = horasPonto.get(`${p.id}|${d}|${t}`);
                            if (!hs?.length) return null;
                            return hs.length === 1 ? hs[0] : `${hs[0]}–${hs[hs.length - 1]}`;
                          };
                          const fd = faixa("dia"), fn = faixa("noite");
                          if (!fd && !fn) return null;
                          return (
                            <div className="mt-0.5 text-xs leading-tight text-texto-fraco" title="Batidas no relógio de ponto">
                              {fd && <div>{fd}</div>}
                              {fn && <div>{fn}</div>}
                            </div>
                          );
                        })()}
                      </td>
                    );
                  })}
                  <td className="px-3 py-1.5 text-right">
                    <div className="flex items-center justify-end gap-2 text-xs text-texto-suave">
                      <span className="inline-flex items-center gap-1">{nDias} <Icone nome="dia" tamanho={12} /></span>
                      <span className="inline-flex items-center gap-1">{nNoites} <Icone nome="noite" tamanho={12} /></span>
                    </div>
                    <div className="font-semibold text-texto">{brl(total)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-hidden rounded-cartao bg-painel-cartao">
          {/* Gasto por turno da semana */}
          <div className="grid gap-3 border-b border-borda bg-superficie-suave p-3 sm:grid-cols-3">
            <div className={`rounded-cartao border bg-painel-cartao p-3 ${turnoFiltro === "dia" ? "border-aviso-texto/40" : "border-borda"}`}>
              <div className="flex items-center gap-1.5 text-xs font-bold text-texto-suave"><Icone nome="dia" tamanho={13} /> Dia</div>
              <div className="text-lg font-semibold">{brl(calc.turnoDia.diarias + calc.turnoDia.extras)}</div>
              <div className="text-xs text-texto-suave">{calc.turnoDia.presencas} presença{calc.turnoDia.presencas === 1 ? "" : "s"} · diárias {brl(calc.turnoDia.diarias)}{calc.turnoDia.extras > 0 ? ` + extras ${brl(calc.turnoDia.extras)}` : ""} (CLT não entra)</div>
            </div>
            <div className={`rounded-cartao border bg-painel-cartao p-3 ${turnoFiltro === "noite" ? "border-info-texto" : "border-borda"}`}>
              <div className="flex items-center gap-1.5 text-xs font-bold text-texto-suave"><Icone nome="noite" tamanho={13} /> Noite</div>
              <div className="text-lg font-semibold">{brl(calc.turnoNoite.diarias + calc.turnoNoite.dez + calc.turnoNoite.extras)}</div>
              <div className="text-xs text-texto-suave">{calc.turnoNoite.presencas} presença{calc.turnoNoite.presencas === 1 ? "" : "s"} · diárias {brl(calc.turnoNoite.diarias)} + 10% {brl(calc.turnoNoite.dez)}{calc.turnoNoite.extras > 0 ? ` + extras ${brl(calc.turnoNoite.extras)}` : ""}</div>
            </div>
            <div className="cartao p-3">
              <div className="text-xs font-bold text-texto-suave">Semana</div>
              <div className="text-lg font-semibold">{brl(calc.totalDiarias + calc.totalDez + calc.totalExtras)}</div>
              <div className="text-xs text-texto-suave">diárias {brl(calc.totalDiarias)} + 10% {brl(calc.totalDez)}{calc.totalExtras > 0 ? ` + extras ${brl(calc.totalExtras)}` : ""}</div>
            </div>
          </div>
          {turnoFiltro === "todos" && (
            <div className="flex flex-wrap items-center gap-2 border-b border-borda px-4 py-2 text-sm">
              <span className="text-texto-suave">Dar um extra pra alguém que não está na lista (ex.: carteira assinada que fez algo a mais — não conta como dia):</span>
              <select
                value={escolhendoExtra}
                onChange={(e) => {
                  const id = e.target.value;
                  if (id) {
                    const pes = pessoas.find((x) => x.id === id);
                    setSoExtra((s) => new Set(s).add(id));
                    setExtrasSem((o) => ({ ...o, [id]: o[id] ?? { valor: "", motivo: "", turno: pes ? turnoPadraoExtra(pes) : "noite" } }));
                  }
                  setEscolhendoExtra("");
                }}
                className={inputCls}
              >
                <option value="">+ escolher pessoa…</option>
                {pessoas
                  .filter((p) => p.turno !== "proprietario" && !soExtra.has(p.id))
                  .filter((p) => { const x = calc.porPessoa.find((y) => y.p.id === p.id); return !x || (x.nDias + x.nNoites === 0 && x.dez10 < 0.005 && x.extra < 0.005 && !pagoDe.has(p.id)); })
                  .map((p) => <option key={p.id} value={p.id}>{p.nome}{vinculoDoTurno(p, "dia") === "clt" || vinculoDoTurno(p, "noite") === "clt" ? " (CLT)" : ""}</option>)}
              </select>
            </div>
          )}
          {turnoFiltro !== "todos" && (
            <div className="border-b border-aviso-texto/40 bg-aviso-fundo px-4 py-2 text-xs text-aviso-texto">
              Mostrando só o turno {turnoFiltro === "dia" ? "DIA" : "NOITE"}: os valores abaixo são só desse turno. Pra lançar o pagamento, volte em <b>Todos</b>.
            </div>
          )}
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabela (role para os lados se precisar)">
          <table className="w-full min-w-[1080px] text-sm">
            <thead className="rotulo text-left">
              <tr>
                {turnoFiltro === "todos" && (() => {
                  // Marcar/desmarcar todo mundo que pode ser lançado (tem valor e ainda não foi pago).
                  const selecionaveis = calc.porPessoa.filter((x) => x.total > 0.005 && !pagoDe.has(x.p.id)).map((x) => x.p.id);
                  const todos = selecionaveis.length > 0 && selecionaveis.every((id) => !desmarcados.has(id));
                  const nenhum = selecionaveis.every((id) => desmarcados.has(id));
                  return (
                    <th className="px-2 py-3 text-center" title={todos ? "Desmarcar todos" : "Marcar todos"}>
                      <input
                        type="checkbox"
                        checked={todos}
                        ref={(el) => { if (el) el.indeterminate = !todos && !nenhum; }}
                        onChange={(e) => setDesmarcados(e.target.checked ? new Set() : new Set(selecionaveis))}
                      />
                    </th>
                  );
                })()}
                <th className="px-3 py-3">Pessoa</th>
                <th className="px-2 py-3 text-center" title="Presenças: dias e noites">Pres.</th>
                <th className="px-3 py-3 text-right">Diárias</th>
                {turnoFiltro !== "dia" && <th className="px-3 py-3 text-right">10%</th>}
                <th className="px-3 py-3 text-right" title="Algo que fez a mais nesta semana (conta no turno escolhido)">Extra</th>
                {turnoFiltro === "todos" && <th className="px-3 py-3 text-right" title="Atraso, falta… abate do total">Desconto</th>}
                <th className="px-4 py-3 text-right">Total a pagar</th>
                {turnoFiltro === "todos" && <th className="px-3 py-3 text-right" title="Adiantamento (sai por padrão) e compras internas em aberto (opcional descontar)">Adiant. / fiado</th>}
                {turnoFiltro === "todos" && <th className="px-4 py-3 text-right">Em mãos</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-borda">
              {calc.porPessoa
                .filter((x) => cabeNoFiltro(x.p))
                .map((x) => ({
                  ...x,
                  // No filtro por turno, mostra só a parte daquele turno.
                  diariasM: turnoFiltro === "dia" ? x.diariasDia : turnoFiltro === "noite" ? x.diariasNoite : x.diarias,
                  dezM: turnoFiltro === "dia" ? 0 : x.dez10,
                  extraM: turnoFiltro === "dia" ? x.extraDia : turnoFiltro === "noite" ? x.extraNoite : x.extra,
                  presM: turnoFiltro === "dia" ? x.nDias : turnoFiltro === "noite" ? x.nNoites : x.nDias + x.nNoites,
                }))
                .map((x) => ({ ...x, totalM: turnoFiltro === "todos" ? x.total : x.diariasM + x.dezM + x.extraM }))
                .filter((x) => x.presM > 0 || x.dezM > 0.005 || x.extraM > 0.005 || (turnoFiltro === "todos" && (pagoDe.has(x.p.id) || soExtra.has(x.p.id) || !!extrasSem[x.p.id]?.motivo || x.descontoSem > 0)))
                .sort((a, b) => (ordemResumo === "nome" ? a.p.nome.localeCompare(b.p.nome, "pt-BR") : b.totalM - a.totalM))
                .map(({ p, nDias, nNoites, diariasM, dezM, extraM, totalM, total, rotuloVinculo }) => (
                  <tr key={p.id} className={`bg-painel-cartao ${pagoDe.has(p.id) ? "opacity-70" : ""}`}>
                    {turnoFiltro === "todos" && <td className="px-3 py-2 text-center">
                      {pagoDe.has(p.id) ? (
                        <span className="text-xs text-ok-texto" title={`Lançado: ${brl(Number(pagoDe.get(p.id)!.valor))}`}>✓</span>
                      ) : total > 0.005 ? (
                        <input
                          type="checkbox"
                          checked={!desmarcados.has(p.id)}
                          onChange={(e) => setDesmarcados((s) => { const n = new Set(s); if (e.target.checked) n.delete(p.id); else n.add(p.id); return n; })}
                        />
                      ) : null}
                    </td>}
                    <td className="px-4 py-2">
                      <div className="font-medium text-texto">{p.nome}</div>
                      <div className="text-mini text-texto-fraco">
                        {rotuloVinculo}{p.funcao ? ` · ${p.funcao}` : ""}
                        {pagoDe.has(p.id) && <span className="ml-1 text-ok-texto">· lançado no contas a pagar ({brl(Number(pagoDe.get(p.id)!.valor))}{pagoDe.get(p.id)!.n > 1 ? `, ${pagoDe.get(p.id)!.n} lançamentos` : ""})</span>}
                      </div>
                      <CopiarPix tipo={p.pix_tipo} chave={p.pix_chave} className="-ml-2" />
                      {pagoDe.has(p.id) && total - pagoDe.get(p.id)!.valor > 0.005 && (
                        <button
                          type="button"
                          onClick={() => lancarDiferenca(p, Math.round((total - pagoDe.get(p.id)!.valor) * 100) / 100)}
                          disabled={pending}
                          className="btn-mini text-aviso-texto mr-2 mt-1"
                          title="Esqueceu algo? Lança só a diferença entre o total de agora e o que já foi lançado."
                        >
                          + Lançar diferença {brl(total - pagoDe.get(p.id)!.valor)}
                        </button>
                      )}
                      {desfazivelDe.has(p.id) && (
                        <BotaoAcao aoClicar={() => desfazer(desfazivelDe.get(p.id)!, p.nome)} aria-label={`Desfazer o acerto de ${p.nome}`} className="btn-mini mt-1">
                          {pagoDe.get(p.id)!.n > 1 ? `Desfazer o último (${brl(desfazivelDe.get(p.id)!.valor)})` : "Desfazer"}
                        </BotaoAcao>
                      )}
                      {ligadosDe(p.id).map((g) => (
                        <div key={g.pagamentoId} className="mt-1 flex flex-wrap items-center gap-2 text-mini text-texto-suave">
                          <span>ligado ao pagamento feito {deOnde(g.origem)} em {g.data.slice(8, 10)}/{g.data.slice(5, 7)}</span>
                          <BotaoAcao aoClicar={() => desfazerLigacao(g, p.nome)} className="btn-mini">Desfazer ligação</BotaoAcao>
                        </div>
                      ))}
                      {sugestoes.get(p.id) && (
                        <div className="mt-1">
                          <button
                            type="button"
                            onClick={() => setLigando({ pessoaId: p.id })}
                            className="btn-mini text-left"
                            title="Achei um pagamento do caixa ou do cofre que cita esta pessoa e ainda não está ligado a nenhum acerto"
                          >
                            Pago {deOnde(sugestoes.get(p.id)!.origem)} em {sugestoes.get(p.id)!.data.slice(8, 10)}/{sugestoes.get(p.id)!.data.slice(5, 7)} ({brl(sugestoes.get(p.id)!.valor)})? Ligar
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-2 text-center whitespace-nowrap text-texto-suave">
                      <span className="inline-flex items-center justify-center gap-2">
                          {turnoFiltro !== "noite" && <span className="inline-flex items-center gap-1">{nDias} <Icone nome="dia" tamanho={12} /></span>}
                          {turnoFiltro !== "dia" && <span className="inline-flex items-center gap-1">{nNoites} <Icone nome="noite" tamanho={12} /></span>}
                        </span>
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">{brl(diariasM)}</td>
                    {turnoFiltro !== "dia" && <td className="px-3 py-2 text-right">{brl(dezM)}</td>}
                    <td className="px-3 py-2 text-right">
                      {turnoFiltro !== "todos" ? (
                        <span className={extraM > 0 ? "" : "text-texto-fraco"}>{extraM > 0 ? brl(extraM) : "—"}</span>
                      ) : (
                        <div className="flex flex-col items-end gap-0.5">
                          <div className="flex items-center gap-1">
                            {(extraDe(p).valor || extraDe(p).motivo) && (
                              <select
                                value={extraDe(p).turno}
                                onChange={(e) => salvarExtraDe(p, { turno: e.target.value as Turno })}
                                title="Em que turno esse extra conta"
                                className={`${inputCls} px-1 py-1 text-xs`}
                              >
                                <option value="dia">dia</option>
                                <option value="noite">noite</option>
                              </select>
                            )}
                            <input aria-label="0,00"
                              value={extraDe(p).valor}
                              onChange={(e) => setExtrasSem((o) => ({ ...o, [p.id]: { ...extraDe(p), valor: e.target.value } }))}
                              onBlur={() => salvarExtraDe(p)}
                              onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                              inputMode="decimal"
                              placeholder="0,00"
                              className={`${inputCls} w-20 text-right`}
                            />
                          </div>
                          {(extraDe(p).valor || extraDe(p).motivo) && (
                            <input aria-label="motivo (ex.: hora extra)"
                              value={extraDe(p).motivo}
                              onChange={(e) => setExtrasSem((o) => ({ ...o, [p.id]: { ...extraDe(p), motivo: e.target.value } }))}
                              onBlur={() => salvarExtraDe(p)}
                              onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                              placeholder="motivo (ex.: hora extra)"
                              className={`${inputCls} w-28 px-1 py-0.5 text-mini`}
                            />
                          )}
                        </div>
                      )}
                    </td>
                    {turnoFiltro === "todos" && <td className="px-3 py-2 text-right">
                      {(
                        <div className="flex flex-col items-end gap-0.5">
                          <input aria-label="0,00"
                            value={extraDe(p).desconto}
                            onChange={(e) => setExtrasSem((o) => ({ ...o, [p.id]: { ...extraDe(p), desconto: e.target.value } }))}
                            onBlur={() => salvarExtraDe(p)}
                            onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                            inputMode="decimal"
                            placeholder="0,00"
                            className={`${inputCls} w-20 text-right ${extraDe(p).desconto ? "border-urgente-texto/40 text-urgente-texto" : ""}`}
                          />
                          {(extraDe(p).desconto || extraDe(p).descMotivo) && (
                            <input aria-label="motivo (ex.: atraso)"
                              value={extraDe(p).descMotivo}
                              onChange={(e) => setExtrasSem((o) => ({ ...o, [p.id]: { ...extraDe(p), descMotivo: e.target.value } }))}
                              onBlur={() => salvarExtraDe(p)}
                              onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                              placeholder="motivo (ex.: atraso)"
                              className={`${inputCls} w-28 px-1 py-0.5 text-mini`}
                            />
                          )}
                        </div>
                      )}
                    </td>}
                    <td className="px-4 py-2 text-right font-semibold text-texto">{brl(totalM)}</td>
                    {turnoFiltro === "todos" && <td className="px-3 py-2 text-right whitespace-nowrap">
                      {pagoDe.has(p.id) ? (
                        Number(pagoDe.get(p.id)!.desconto) > 0 ? <span className="text-xs text-texto-suave">− {brl(Number(pagoDe.get(p.id)!.desconto))}</span> : <span className="text-texto-fraco">—</span>
                      ) : (adiantPor[p.id]?.valor ?? 0) > 0.005 || (fiadoPor[p.id]?.valor ?? 0) > 0.005 ? (
                        <div className="flex flex-col items-end gap-0.5">
                          {(adiantPor[p.id]?.valor ?? 0) > 0.005 && (
                            <label className="flex cursor-pointer items-center justify-end gap-1 text-xs text-aviso-texto" title={`${adiantPor[p.id].n} adiantamento(s) em aberto — desmarque só se for descontar em outra semana`}>
                              <input
                                type="checkbox"
                                checked={descontarAdiant.has(p.id)}
                                onChange={(e) => setDescontarAdiant((s) => { const n = new Set(s); if (e.target.checked) n.add(p.id); else n.delete(p.id); return n; })}
                              />
                              adiant. {brl(adiantPor[p.id].valor)}
                            </label>
                          )}
                          {(fiadoPor[p.id]?.valor ?? 0) > 0.005 && (
                            <div className="flex items-center justify-end gap-1.5 text-xs text-urgente-texto">
                              <label className="flex cursor-pointer items-center gap-1" title={`${fiadoPor[p.id].n} compra(s) em aberto — marque pra descontar no acerto`}>
                                <input
                                  type="checkbox"
                                  checked={descontar.has(p.id)}
                                  onChange={(e) => setDescontar((s) => { const n = new Set(s); if (e.target.checked) n.add(p.id); else n.delete(p.id); return n; })}
                                />
                                deve {brl(fiadoPor[p.id].valor)}
                              </label>
                              {/* Quanto descontar agora: vem cheio (o que couber) e pode ser diminuído — parte do fiado fica pra depois. */}
                              {descontar.has(p.id) && (
                                <input
                                  value={descontarValor[p.id] ?? fmtNum(fiadoDe(p.id, total, adiantDe(p.id, total)))}
                                  onChange={(e) => setDescontarValor((o) => ({ ...o, [p.id]: e.target.value }))}
                                  inputMode="decimal"
                                  title="Quanto do fiado descontar neste acerto (pode ser só uma parte)"
                                  className={`${inputCls} w-20 text-right text-urgente-texto`}
                                />
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-texto-fraco">—</span>
                      )}
                    </td>}
                    {turnoFiltro === "todos" && <td className="px-4 py-2 text-right font-semibold text-ok-texto">
                      {pagoDe.has(p.id)
                        ? brl(Number(pagoDe.get(p.id)!.valor) - Number(pagoDe.get(p.id)!.desconto || 0))
                        : brl(total - descontoDe(p.id, total))}
                      {pagoDe.has(p.id) && cofreSaldo && pagosParaCofre.includes(p.id) && pagosMaos(p.id) > 0.005 && (
                        <div className="mt-1 flex flex-col items-end gap-0.5 text-xs font-normal">
                          <label className="flex cursor-pointer items-center gap-1 text-texto-suave" title="Pago em dinheiro antes da caixinha do cofre existir">
                            <input
                              type="checkbox"
                              checked={!semCofre.has(p.id)}
                              onChange={(e) => setSemCofre((s) => { const n = new Set(s); if (e.target.checked) n.delete(p.id); else n.add(p.id); return n; })}
                            />
                            tirar do cofre
                          </label>
                          {!semCofre.has(p.id) && envelopeRetroDe(p.id) - pagosMaos(p.id) > 0.005 && (
                            <span className="text-texto-suave">no envelope {brl(envelopeRetroDe(p.id))}</span>
                          )}
                          {!semCofre.has(p.id) && (envelopesRetro[p.id] ? (
                            <span className="max-w-[220px] text-right text-texto-fraco">{descreverQuantidades(envelopesRetro[p.id]!)}</span>
                          ) : (
                            <span className="text-urgente-texto">faltam notas no cofre</span>
                          ))}
                          {!semCofre.has(p.id) && (
                            <button type="button" onClick={() => setAjustando({ id: p.id, nome: p.nome, alvo: valorDoEnvelope(pagosMaos(p.id)), ate: tetoDoEnvelope(pagosMaos(p.id)) })} className="btn-mini">
                              Ajustar notas
                            </button>
                          )}
                        </div>
                      )}
                      {!pagoDe.has(p.id) && cofreSaldo && total > 0.005 && !desmarcados.has(p.id) && (
                        <div className="mt-1 flex flex-col items-end gap-0.5 text-xs font-normal">
                          <label className="flex cursor-pointer items-center gap-1 text-texto-suave">
                            <input
                              type="checkbox"
                              checked={doCofre(p.id)}
                              onChange={(e) => setSemCofre((s) => { const n = new Set(s); if (e.target.checked) n.delete(p.id); else n.add(p.id); return n; })}
                            />
                            do cofre
                          </label>
                          {doCofre(p.id) && envelopeDe(p.id, total) - emMaosDe(p.id, total) > 0.005 && (
                            <span className="text-texto-suave">no envelope {brl(envelopeDe(p.id, total))} (+{brl(envelopeDe(p.id, total) - emMaosDe(p.id, total))})</span>
                          )}
                          {doCofre(p.id) && (envelopes[p.id] ? (
                            <span className="max-w-[220px] text-right text-texto-fraco">{descreverQuantidades(envelopes[p.id]!) || "nada em mãos"}</span>
                          ) : (
                            <span className="text-urgente-texto">faltam notas no cofre</span>
                          ))}
                          {doCofre(p.id) && emMaosDe(p.id, total) > 0.005 && (
                            <button type="button" onClick={() => setAjustando({ id: p.id, nome: p.nome, alvo: envelopeMin(p.id, total), ate: tetoDoEnvelope(emMaosDe(p.id, total)) })} className="btn-mini">
                              Ajustar notas
                            </button>
                          )}
                        </div>
                      )}
                    </td>}
                  </tr>
                ))}
              {turnoFiltro === "todos" ? (
                <tr className="bg-superficie-suave font-semibold">
                  <td className="px-4 py-3" colSpan={3}>Total da semana</td>
                  <td className="px-3 py-3 text-right">{brl(calc.totalDiarias)}</td>
                  <td className="px-3 py-3 text-right">{brl(calc.totalDez)}</td>
                  <td className="px-3 py-3 text-right">{brl(calc.totalExtras)}</td>
                  <td className="px-3 py-3 text-right text-urgente-texto">{calc.totalDescontosSem > 0 ? `− ${brl(calc.totalDescontosSem)}` : ""}</td>
                  <td className="px-4 py-3 text-right">{brl(calc.totalDiarias + calc.totalDez + calc.totalExtras - calc.totalDescontosSem)}</td>
                  <td className="px-3 py-3 text-right text-urgente-texto">{totalDesconto > 0 ? `− ${brl(totalDesconto)}` : ""}</td>
                  <td className="px-4 py-3 text-right text-ok-texto">{brl(calc.totalDiarias + calc.totalDez + calc.totalExtras - calc.totalDescontosSem - totalDesconto)}</td>
                </tr>
              ) : turnoFiltro === "dia" ? (
                <tr className="bg-superficie-suave font-semibold">
                  <td className="px-4 py-3" colSpan={2}><span className="inline-flex items-center gap-1.5">Total do turno <Icone nome="dia" tamanho={13} /> Dia</span></td>
                  <td className="px-3 py-3 text-right">{brl(calc.turnoDia.diarias)}</td>
                  <td className="px-3 py-3 text-right">{brl(calc.turnoDia.extras)}</td>
                  <td className="px-4 py-3 text-right">{brl(calc.turnoDia.diarias + calc.turnoDia.extras)}</td>
                </tr>
              ) : (
                <tr className="bg-superficie-suave font-semibold">
                  <td className="px-4 py-3" colSpan={2}><span className="inline-flex items-center gap-1.5">Total do turno <Icone nome="noite" tamanho={13} /> Noite</span></td>
                  <td className="px-3 py-3 text-right">{brl(calc.turnoNoite.diarias)}</td>
                  <td className="px-3 py-3 text-right">{brl(calc.turnoNoite.dez)}</td>
                  <td className="px-3 py-3 text-right">{brl(calc.turnoNoite.extras)}</td>
                  <td className="px-4 py-3 text-right">{brl(calc.turnoNoite.diarias + calc.turnoNoite.dez + calc.turnoNoite.extras)}</td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
          <div className="border-t border-borda p-3 text-xs text-texto-suave">
            10% que entra neste acerto: <b>{brl(calc.totalPool)}</b> ({calc.noitesPagas.map((n) => rotuloDia(n.data)).join(", ") || "nenhuma noite"})
            {Math.abs(calc.totalPool - calc.totalDez) > 0.01 && (
              <span className="ml-2 text-aviso-texto">— {brl(calc.totalPool - calc.totalDez)} sem ninguém marcado pra receber.</span>
            )}
          </div>

          {/* Pagar → Contas a pagar (CMO Eventual / Diaristas) */}
          {turnoFiltro === "todos" && <div className="flex flex-wrap items-center gap-3 border-t border-borda bg-destaque p-3 text-sm">
            <label className="flex items-center gap-1">
              Data
              <input type="date" value={dataPag} onChange={(e) => setDataPag(e.target.value)} className={inputCls} />
            </label>
            <select value={formaPag} onChange={(e) => setFormaPag(e.target.value)} className={inputCls}>
              <option value="Dinheiro">Dinheiro</option>
              <option value="Pix">Pix</option>
              <option value="Transferência">Transferência</option>
              <option value="">(sem forma)</option>
            </select>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={jaPago} onChange={(e) => setJaPago(e.target.checked)} /> já paguei (entra como pago)
            </label>
            <button
              onClick={lancar}
              disabled={pending || aLancar.length === 0}
              className="btn-principal min-h-11 px-4 text-sm"
            >
              <Icone nome="dinheiro" tamanho={16} className="mr-1.5" /> Lançar {aLancar.length} pagamento{aLancar.length === 1 ? "" : "s"} · {brl(totalALancar)} no Contas a pagar
            </button>
            <span className="text-xs text-texto-suave">categoria: CMO Eventual / Diaristas · a conta entra com o valor cheio; o fiado só abate o que sai em mãos</span>
            {comFiado.length > 0 && (
              <button
                type="button"
                onClick={() => setDescontar((s) => (s.size >= comFiado.length ? new Set() : new Set(comFiado.map((x) => x.p.id))))}
                className="btn-mini btn-perigo"
              >
                {descontar.size >= comFiado.length ? "não descontar fiado de ninguém" : `descontar fiado de todos (${comFiado.length})`}
              </button>
            )}
            {retroIds.length > 0 && (
              <button type="button" onClick={tirarRetro} disabled={pending} className="btn-secundario text-sm">
                Tirar do cofre {retroIds.length} pago{retroIds.length === 1 ? "" : "s"} em dinheiro · {brl(totalRetro)}
              </button>
            )}
            {msg && <span role="status" className="text-xs text-ok-texto">{msg} <Link href="/financeiro/contas" className="link">Ver em Contas a pagar</Link></span>}
          </div>}
        </div>
      )}
    </div>
  );
}

/** % do 10% que fica com a casa pros custos de nota e cartão (migration 0256). Muda as noites ainda não pagas. */
function DescontoDez({ pct, segunda }: { pct: number; segunda: string }) {
  const router = useRouter();
  const [valor, setValor] = useState(String(pct));
  const [salvando, start] = useTransition();
  function salvar() {
    const n = lerDinheiro(valor);
    if (n === null || n < 0 || n > 50 || n === pct) { setValor(String(pct)); return; }
    start(async () => {
      const r = await salvarDescontoDez(n, segunda);
      if (r.erro) { void avisar(r.erro); setValor(String(pct)); return; }
      router.refresh();
    });
  }
  return (
    <label className="mt-1 inline-flex items-center gap-1.5 text-xs text-texto-suave">
      Custos de nota e cartão (fica com a casa):
      <input value={valor} onChange={(e) => setValor(e.target.value)} onBlur={salvar} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        inputMode="decimal" aria-label="Percentual dos custos de nota e cartão" disabled={salvando} className="min-h-11 w-14 rounded-controle border border-borda-forte bg-painel-cartao px-2 text-right text-sm text-texto" />
      % do 10%
    </label>
  );
}
