"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { confirmar, perguntar } from "@/components/dialogo";
import { useAgenteTef } from "@/components/cobrar-pinpad";
import { BotaoAcao } from "@/components/enviar";
import { Foco, Periodo, Topo } from "@/components/financeiro-pecas";
import { ListaComResumo, useAosPoucos, Vazio } from "@/components/lista-com-resumo";
import { Mais } from "@/components/mais";
import { PainelAoLado } from "@/components/painel-ao-lado";
import { Bloco, CabecaPainel, Cartao, Dado, Escolha, linhaDaLista, NOME_DA_LINHA, usePainelAberto } from "@/components/painel-pecas";
import { Etiqueta, Filtro, Filtros, type TomEtiqueta } from "@/components/pecas";
import { diaSP, finalDoCartao, frasePeriodo, nomeDoCartao, periodosProntos, quandoCurto, situacaoDoTef, somarPor, type SituacaoTef } from "@/lib/caixa-historico";
import { dinheiroOuZero, lerDinheiro } from "@/lib/dinheiro";
import { dataBR, moedaBR } from "@/lib/format";
import { tefAdm, tefCancelar, tefConfirmar, tefPix } from "@/lib/tef-client";
import { conferirAntesDeCancelarTef, registrarCancelamentoTef, registrarPixTeste, reimprimirTef, resolverTefAConferir } from "../../actions";

// Cancelamento aprovado no pinpad que não chegou a ser gravado (internet caiu
// nessa hora): fica guardado neste PC e é gravado na próxima abertura (PAG-03).
const CHAVE_CANC = "tef-cancelamentos-pendentes";
type CancPendente = { transacaoId: string; r: Parameters<typeof registrarCancelamentoTef>[1] };
const lerCanc = (): CancPendente[] => { try { return JSON.parse(localStorage.getItem(CHAVE_CANC) || "[]"); } catch { return []; } };
const gravarCanc = (v: CancPendente[]) => { try { localStorage.setItem(CHAVE_CANC, JSON.stringify(v)); } catch { /* sem armazenamento */ } };

export type TefLinha = {
  id: string; tipo: string | null; valor: number; parcelas: number; rede: string | null; bandeira: string | null;
  nsu: string | null; autorizacao: string | null; status: string; mensagem: string | null; pan_mascarado: string | null; criado_em: string;
  /** Nulo quando a cobrança não passou pelo caixa (Pix avulso do pinpad). */
  mov_id?: string | null;
};

const SITUACOES: Record<SituacaoTef, { nome: string; filtro: string; tom: TomEtiqueta }> = {
  aprovado: { nome: "Aprovado", filtro: "Aprovados", tom: "ok" },
  recusado: { nome: "Recusado", filtro: "Recusados", tom: "urgente" },
  cancelado: { nome: "Cancelado", filtro: "Cancelados", tom: "neutra" },
  desfeito: { nome: "Desfeito", filtro: "Desfeitos", tom: "neutra" },
  aConferir: { nome: "A conferir", filtro: "A conferir", tom: "urgente" },
  semConfirmar: { nome: "Sem confirmar", filtro: "Sem confirmar", tom: "aviso" },
  erro: { nome: "Erro no pinpad", filtro: "Erro no pinpad", tom: "urgente" },
};
const GRADE = "grid min-h-[56px] items-center gap-x-3 px-5 py-2 grid-cols-[minmax(0,1fr)_auto] @[640px]:grid-cols-[100px_minmax(0,1fr)_104px_88px_132px]";
/** A data no formato que o gerenciador pede no cancelamento (DDMMAAAA). */
const dataTef = (iso: string) => dataBR(diaSP(iso)).replaceAll("/", "");
const deQue = (l: TefLinha) => [l.rede, finalDoCartao(l.pan_mascarado)].filter(Boolean).join(", ");
const recusou = (l: TefLinha) => l.status === "negada" || l.status === "erro";
const cartoes = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "cartão" : "cartões"}`;

export function TefLista({ linhas, de, ate, hoje, buscaInicial }: { linhas: TefLinha[]; de: string; ate: string; hoje: string; buscaInicial: string }) {
  const router = useRouter();
  const agente = useAgenteTef();
  const { aberto, abrir } = usePainelAberto("o cartão");
  const [ver, setVer] = useState<SituacaoTef | "todos">("todos"), [busca, setBusca] = useState(buscaInicial), [por, setPor] = useState<"bandeira" | "maquina">("bandeira");
  // O recado do pinpad. `de` = a linha de que ele fala: com o painel dela aberto, sai lá dentro.
  const [recado, setRecado] = useState<{ texto: string; de: string | null } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const { cabem, mais } = useAosPoucos();

  // Grava o que ficou pendente de um cancelamento aprovado (internet caiu).
  useEffect(() => {
    const pend = lerCanc();
    if (pend.length === 0) return;
    void (async () => {
      const resto: CancPendente[] = [];
      for (const p of pend) {
        try { await registrarCancelamentoTef(p.transacaoId, p.r); } catch { resto.push(p); }
      }
      gravarCanc(resto);
      if (resto.length < pend.length) router.refresh();
    })();
  }, [router]);

  /** Uma coisa por vez no pinpad: enquanto roda, os outros botões esperam. */
  async function rodar(id: string | null, fazer: (diz: (texto: string) => void) => Promise<void>) {
    const diz = (texto: string) => setRecado({ texto, de: id });
    setOcupado(true);
    try { await fazer(diz); } catch (e) {
      if (String((e as { digest?: unknown } | null)?.digest ?? "").startsWith("NEXT_")) throw e;
      diz(e instanceof Error ? e.message : "Falha ao falar com o agente.");
    } finally { setOcupado(false); }
  }

  const resolver = (l: TefLinha, entrou: boolean) => rodar(l.id, async (diz) => {
    const r = await resolverTefAConferir(l.id, entrou);
    diz(r.ok ? (entrou ? `Marcado: os ${moedaBR(l.valor)} entraram.` : `Marcado: os ${moedaBR(l.valor)} não entraram (voltaram para o cliente). Acerte a venda no caixa.`) : r.mensagem);
    router.refresh();
  });

  const reimprimir = (l: TefLinha) => rodar(l.id, async (diz) => {
    const r = await reimprimirTef(l.id);
    diz(r.ok ? `Via do cliente (NSU ${l.nsu ?? "sem número"}) mandada para a impressora.` : r.mensagem);
  });

  async function cancelar(l: TefLinha) {
    if (!agente) { setRecado({ texto: "O programa do pinpad não está rodando neste computador, e o cancelamento precisa dele.", de: l.id }); return; }
    if (!l.nsu) { setRecado({ texto: "Essa transação não tem NSU, não dá para cancelar pelo pinpad.", de: l.id }); return; }
    // Cobrança que não passou pelo caixa (o Pix avulso do pinpad) não gera estorno lá:
    // prometer isso no aviso seria mentira.
    const aviso = l.mov_id
      ? "O valor sai do caixa e a via do cancelamento é impressa."
      : "Essa cobrança não entrou no caixa, então nada sai de lá: só a via do cancelamento é impressa.";
    // A armadilha que derrubou o terminal em 16/09: a janela da Elgin pediu a senha de
    // supervisor, o operador fechou a janela sem digitar, e o Hub executou "Manutenção":
    // desativou o terminal na adquirente. Só volta com a Elgin reprovisionando. Então o
    // aviso diz o que fazer nessa hora.
    const armadilha =
      'ATENÇÃO: se a janela da Elgin pedir SENHA DE SUPERVISOR, NÃO feche a janela nem aperte Esc. Fechar sem a senha DESATIVA o terminal. Digite a senha ou responda "Não" na pergunta anterior.';
    if (!await confirmar(`Cancelar a venda de ${moedaBR(l.valor)} (NSU ${l.nsu})?\n\nO pinpad vai pedir o cartão do cliente de novo. ${aviso}\n\n${armadilha}`, { perigo: true, okTexto: "Cancelar a venda" })) return;
    await rodar(l.id, async (diz) => {
      const pode = await conferirAntesDeCancelarTef(l.id);
      if (!pode.ok) { diz(pode.mensagem); return; }
      // O NSU vai na requisição (012-000); se mesmo assim a janela da Elgin perguntar a
      // data ou o "Número do Documento", a tela já diz o que responder.
      diz(`Olhe a janela da Elgin e peça o cartão ao cliente. Se ela perguntar a data da venda, é ${dataBR(diaSP(l.criado_em))}; se perguntar o "Número do Documento", é o NSU ${l.nsu}. Tem até 10 minutos.`);
      const r = await tefCancelar({ nsu: l.nsu!, valor: Number(l.valor), data: dataTef(l.criado_em) });
      if (!r.ok) { diz(r.erro ?? "O agente não respondeu."); return; }
      if (!r.aprovada) { diz(`Cancelamento não aprovado: ${r.mensagem || "sem detalhe"}.`); return; }
      const dados = {
        nsu: r.nsu ?? null, autorizacao: r.autorizacao ?? null, rede: r.rede ?? null, bandeira: r.bandeira ?? null,
        viaCliente: r.viaCliente ?? [], viaLoja: r.viaLoja ?? [], idAgente: r.idAgente ?? null, terminal: r.terminal ?? null,
      };
      // Já cancelou na adquirente: guarda antes de gravar, pra não perder se a internet cair agora.
      gravarCanc([...lerCanc(), { transacaoId: l.id, r: dados }]);
      const g = await registrarCancelamentoTef(l.id, dados);
      gravarCanc(lerCanc().filter((p) => p.transacaoId !== l.id));
      diz(g.ok ? (g.aviso ?? `Venda de ${moedaBR(l.valor)} cancelada. Via do cancelamento mandada para a impressora.`) : g.mensagem);
      router.refresh();
    });
  }

  // "Manutenção" nesse menu desativa o terminal na adquirente (foi o que aconteceu em
  // 16/09) e só a Elgin reativa. Quem abre o menu precisa saber.
  const adm = () => rodar(null, async (diz) => {
    diz('Abrindo o menu administrativo do gerenciador. Olhe a janela da Elgin. CUIDADO: a opção "Manutenção" DESATIVA o terminal, e só a Elgin reativa.');
    const r = await tefAdm();
    diz(r.ok ? `Menu administrativo: ${r.mensagem || "encerrado"}.` : (r.erro ?? "O agente não respondeu."));
  });

  // PIX PELO PINPAD
  //
  // Fica aqui, e não no caixa, de propósito. O Pix do dia a dia é o do Sicoob, que não
  // tem taxa; este passa pela adquirente e tem. Existe porque é item do roteiro de
  // homologação da Elgin, e porque serve de reserva se o Sicoob cair.
  //
  // Pede o valor e cobra: o gerenciador desenha o QR na tela do pinpad. Não registra
  // pagamento nenhum no caixa: é uma cobrança avulsa, de teste.
  async function pix() {
    const digitado = await perguntar("Valor do Pix pelo pinpad", "1,00", { detalhe: "Só para teste: não entra no caixa." });
    if (digitado === null) return;
    const valor = dinheiroOuZero(digitado);
    if (!(valor > 0)) { setRecado({ texto: "Valor inválido.", de: null }); return; }
    await rodar(null, async (diz) => {
      diz("Mandei para o pinpad: o QR aparece na tela dele. Esperando o cliente pagar…");
      const r = await tefPix({ valor });
      if (!r.ok) { diz(r.erro ?? "O agente não respondeu."); return; }
      if (!r.aprovada) {
        // "Erro ao obter os dados de habilitação": o gerenciador processou, mas o Pix não
        // está liberado pra esse CNPJ na adquirente. Sem a dica, procura do lado errado.
        const m = r.mensagem ?? "";
        diz(`Pix não aprovado: ${m || "recusado"}.${/habilita/i.test(m) ? " O Pix não está habilitado para esse CNPJ: isso é liberação da Elgin/adquirente, não é ajuste aqui." : ""}`);
        return;
      }
      // Aprovou: confirma na hora. Aqui não há venda pra gravar antes (é cobrança
      // avulsa), então o CNF vai direto, senão o gerenciador desfaz.
      if (r.requerConfirmacao && r.idAgente) await tefConfirmar(r.idAgente);
      // E guarda na lista: é o que permite CANCELAR esse Pix depois (item do roteiro).
      // Não entra no caixa: fica com mov_id nulo.
      const g = await registrarPixTeste({
        valor, nsu: r.nsu ?? null, nsuHost: r.nsuHost ?? null, autorizacao: r.autorizacao ?? null,
        rede: r.rede ?? null, bandeira: r.bandeira ?? null, produto: r.produto ?? null,
        viaCliente: r.viaCliente ?? [], viaLoja: r.viaLoja ?? [], idAgente: r.idAgente ?? null, terminal: r.terminal ?? null,
      });
      diz(`Pix aprovado, NSU ${r.nsu ?? "sem número"}. Confirmado.${g.ok ? " Está na lista, dá para cancelar." : ` Não consegui guardar na lista: ${g.mensagem}`}`);
      router.refresh();
    });
  }

  // Busca: NSU, autorização, final do cartão, bandeira, máquina, mensagem ou valor (12,50).
  const q = busca.trim().toLowerCase(), qValor = q ? lerDinheiro(busca.trim()) : null;
  const achadas = !q ? linhas : linhas.filter((l) => [l.nsu, l.autorizacao, l.pan_mascarado, nomeDoCartao(l), l.bandeira, l.rede, l.mensagem].some((v) => (v ?? "").toLowerCase().includes(q)) || (qValor !== null && Math.abs(Number(l.valor) - qValor) < 0.005));
  const conta = (s: SituacaoTef) => achadas.filter((l) => situacaoDoTef(l) === s).length;
  const vistas = ver === "todos" ? achadas : achadas.filter((l) => situacaoDoTef(l) === ver);
  const aprovadas = linhas.filter((l) => l.status === "confirmada"), escolhida = linhas.find((l) => l.id === aberto);
  const prontos = periodosProntos(hoje, "2026-09-01"), atalhos = [prontos.hoje, prontos.sete, prontos.mes, prontos.passado, prontos.tudo];
  const endereco = (p: { de: string; ate: string }) => `/salao/caixa/tef?de=${p.de}&ate=${p.ate}`;
  const mostraRecado = (id: string | null) => recado && (id ? recado.de === id : !escolhida || recado.de !== escolhida.id) && <p role="status" className="rounded-controle bg-info-fundo px-3.5 py-2.5 text-[14.5px] leading-snug text-info-texto [overflow-wrap:anywhere]">{recado.texto}</p>;

  return (
    <div className="pagina">
      <Topo titulo="Cartões" sobre="Tudo que passou no pinpad">
        <Etiqueta tom={agente ? "ok" : "neutra"} title={agente ? `Agente TEF ${agente.versao}, ${agente.terminal}` : "O programa do pinpad não respondeu neste computador"}>{!agente ? "Sem pinpad neste computador" : agente.gerenciador ? "Pinpad ligado" : "Pinpad sem o gerenciador da Elgin"}</Etiqueta>
        {agente && !ocupado && <Mais itens={[
          { nome: "Menu administrativo da Elgin", icone: "ajustes", dica: "Abre a janela do gerenciador", fazer: () => void adm() },
          { nome: "Pix pelo pinpad", icone: "celular", dica: "Só para teste, não entra no caixa", fazer: () => void pix() },
        ]} />}
      </Topo>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <Filtros rotulo="Período" rola className="max-w-full">{atalhos.map((a) => <Filtro key={a.rotulo} ativo={a.de === de && a.ate === ate} href={endereco(a)}>{a.rotulo}</Filtro>)}</Filtros>
        <Periodo key={de + ate} de={de} ate={ate} para={endereco({ de: "{de}", ate: "{ate}" })} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Filtros rotulo="Situação" rola className="max-w-full">
          <Filtro ativo={ver === "todos"} contador={achadas.length} aoClicar={() => setVer("todos")}>Todos</Filtro>
          {(Object.keys(SITUACOES) as SituacaoTef[]).filter((s) => s === "aprovado" || s === ver || linhas.some((l) => situacaoDoTef(l) === s)).map((s) => <Filtro key={s} ativo={ver === s} contador={conta(s)} urgente={s === "aConferir" && conta(s) > 0} aoClicar={() => setVer(s)}>{SITUACOES[s].filtro}</Filtro>)}
        </Filtros>
        <input type="search" aria-label="Buscar por NSU, final do cartão, bandeira ou valor" placeholder="NSU, final do cartão ou valor" value={busca} onChange={(e) => setBusca(e.target.value)} className="campo min-w-0 flex-1 basis-56" />
      </div>
      {recado && <div className="mb-4 empty:hidden">{mostraRecado(null)}</div>}
      <ListaComResumo
        foco={<Foco nome={`Aprovado ${frasePeriodo(de, ate, atalhos)}`} valor={moedaBR(aprovadas.reduce((s, l) => s + Number(l.valor), 0))} sobre={`${cartoes(aprovadas.length)}.`} />}
        painel={escolhida && <Painel key={escolhida.id} l={escolhida} temAgente={!!agente} ocupado={ocupado} recado={mostraRecado(escolhida.id)} aoFechar={() => abrir(null)} reimprimir={reimprimir} cancelar={cancelar} resolver={resolver} />}
        resto={aprovadas.length > 0 && (
          <Cartao titulo={por === "bandeira" ? "Por bandeira" : "Por máquina"} direita={<div role="group" aria-label="Somar por" className="flex gap-2"><Escolha ligado={por === "bandeira"} aoTocar={() => setPor("bandeira")}>Bandeira</Escolha><Escolha ligado={por === "maquina"} aoTocar={() => setPor("maquina")}>Máquina</Escolha></div>}>
            <div className="border-t border-borda px-5 py-3">{somarPor(aprovadas, (l) => por === "maquina" ? l.rede ?? "" : nomeDoCartao({ ...l, parcelas: 1 })).map((g) => <Dado key={g.nome} nome={`${g.nome}, ${g.n.toLocaleString("pt-BR")}`}>{moedaBR(g.valor)}</Dado>)}</div>
          </Cartao>
        )}>
        <section aria-label="Cartões" className="cartao @container overflow-hidden">
          <div aria-hidden className={`${GRADE} rotulo !min-h-10 @max-[640px]:hidden`}><span>Quando</span><span>Cartão</span><span className="text-right">Valor</span><span>NSU</span><span /></div>
          {!vistas.length && <Vazio texto={q ? "Nenhum cartão com essa busca." : "Nenhum cartão neste período."} outros={ver !== "todos" ? [{ nome: "Todos", n: achadas.length, ir: () => setVer("todos") }] : []} />}
          <ul>
            {cabem(vistas).map((l) => {
              const s = SITUACOES[situacaoDoTef(l)], sobre = recusou(l) && l.mensagem ? l.mensagem : deQue(l);
              return (
                <li key={l.id} className={`relative ${GRADE} ${linhaDaLista(aberto === l.id)}`}>
                  <span className="text-[14.5px] text-texto-suave @max-[640px]:hidden">{quandoCurto(l.criado_em)}</span>
                  <div className="min-w-0">
                    <button type="button" aria-expanded={aberto === l.id} onClick={() => abrir(aberto === l.id ? null : l.id)} className={NOME_DA_LINHA}>{nomeDoCartao(l)}</button>
                    <p className="text-[13.5px] text-texto-suave [overflow-wrap:anywhere]"><span className="@[640px]:hidden">{quandoCurto(l.criado_em)}{sobre && ", "}</span>{sobre}</p>
                  </div>
                  <div className="text-right"><span className="font-numero text-[15.5px] font-semibold text-texto">{moedaBR(l.valor)}</span><p className="mt-1 @[640px]:hidden"><Etiqueta tom={s.tom}>{s.nome}</Etiqueta></p></div>
                  <span className="font-numero text-[14.5px] text-texto [overflow-wrap:anywhere] @max-[640px]:hidden">{l.nsu}</span>
                  <span className="text-right @max-[640px]:hidden"><Etiqueta tom={s.tom}>{s.nome}</Etiqueta></span>
                </li>
              );
            })}
          </ul>
          {mais(vistas)}
        </section>
      </ListaComResumo>
    </div>
  );
}

function Painel({ l, temAgente, ocupado, recado, aoFechar, reimprimir, cancelar, resolver }: {
  l: TefLinha; temAgente: boolean; ocupado: boolean; recado: React.ReactNode; aoFechar: () => void;
  reimprimir: (l: TefLinha) => Promise<void>; cancelar: (l: TefLinha) => Promise<void>; resolver: (l: TefLinha, entrou: boolean) => Promise<void>;
}) {
  const s = situacaoDoTef(l), final = finalDoCartao(l.pan_mascarado).replace("final ", "");
  const imprime = s === "aprovado" || s === "cancelado", cancela = s === "aprovado" && !!l.nsu;
  return (
    <PainelAoLado rotuladoPor="titulo-cartao" aoFechar={aoFechar} solto>
      <CabecaPainel id="titulo-cartao" titulo={`${nomeDoCartao(l)}, ${moedaBR(l.valor)}`} sobre={`${quandoCurto(l.criado_em)}${l.rede ? `, ${l.rede}` : ""}`} aoFechar={aoFechar} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Bloco>
          <p className="mb-2"><Etiqueta tom={SITUACOES[s].tom}>{SITUACOES[s].nome}</Etiqueta></p>
          {l.nsu && <Dado nome="NSU">{l.nsu}</Dado>}
          {l.autorizacao && <Dado nome="Autorização">{l.autorizacao}</Dado>}
          {final && <Dado nome="Final do cartão">{final}</Dado>}
          {l.mensagem && <p className="mt-1 text-[14.5px] leading-snug text-texto-suave [overflow-wrap:anywhere]">{l.mensagem}</p>}
          {!l.mov_id && s === "aprovado" && <p className="mt-1 text-[14.5px] text-texto-suave">Não entrou no caixa.</p>}
        </Bloco>
        {recado && <Bloco>{recado}</Bloco>}
        {s === "aConferir" && (
          <Bloco titulo="Confira no extrato da maquininha">
            <div className="flex flex-wrap gap-2">
              <BotaoAcao aoClicar={() => resolver(l, true)} disabled={ocupado} className="btn-grafite">Entrou no extrato</BotaoAcao>
              <BotaoAcao aoClicar={() => resolver(l, false)} disabled={ocupado} className="btn-mini">Não entrou</BotaoAcao>
            </div>
          </Bloco>
        )}
        {(imprime || cancela) && (
          <Bloco>
            <div className="flex flex-wrap gap-2">
              {imprime && <BotaoAcao aoClicar={() => reimprimir(l)} disabled={ocupado} className="btn-grafite">Reimprimir a via</BotaoAcao>}
              {cancela && <BotaoAcao aoClicar={() => cancelar(l)} disabled={ocupado || !temAgente} className="btn-mini">Cancelar a venda</BotaoAcao>}
            </div>
            {cancela && !temAgente && <p className="mt-2 text-[13.5px] text-texto-suave">Para cancelar, abra esta tela no computador do pinpad.</p>}
          </Bloco>
        )}
      </div>
    </PainelAoLado>
  );
}
