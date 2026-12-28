"use client";

// A tela cheia de PAGAMENTO, hoje usada pelo pedido do delivery. O caixa do salão
// e o PDV mostram a mesma lógica na ColunaPagamento (pedido do Rafael, 08/12/2026: "o caixa tem que
// ser igual para todos, com todas as funções"). Antes cada tela tinha a sua, e
// só a do salão dava desconto, convênio, vários pagamentos e pinpad por parte;
// só a do PDV tinha desconto de funcionário; a do delivery só escolhia a forma.
//
// Quem abre a tela diz QUAL é a conta (valor, itens) e COMO gravar (`receber`).
// Daqui pra dentro é igual: desconto em R$ ou %, convênio, funcionário, 5% no
// dinheiro, acréscimo, dividir por pessoas, vários pagamentos (pinpad, QR Pix,
// vale-presente, compra da equipe, saldo do cliente, cortesia) e o Finalizar,
// que confirma ou desfaz o cartão conforme a venda gravou ou não.
//
// A conta e a proteção do pinpad moram em usar-pagamento.ts (o caixa novo do
// salão usa a mesma peça, com outro desenho); aqui é só a tela cheia.
//
// Fica sempre montada pelo dono (prop `aberta`): os pagamentos lançados não
// somem ao voltar pra conta, e sair da página com cartão aprovado manda ele pra
// "Recebido sem conta" em vez de perder (BUG-001).
import { TelaCheia } from "@/components/janela";
import { dinheiroOuZero } from "@/lib/dinheiro";
import { PainelPagamentos, type ColabMini } from "@/app/(painel)/salao/caixa/pagamentos";
import { usePagamento, type ContaPagamento, type DadosPagamento, type RespostaReceber } from "@/components/caixa/usar-pagamento";
import { PixQr } from "@/components/pix-qr";
import { DescontosDaConta } from "@/components/caixa/descontos-da-conta";
import { rotuloConvenio, type Convenio } from "@/lib/convenios";
import { naoEntraNoCaixa, type FormaOpcao } from "@/lib/formas-pagamento";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = dinheiroOuZero;
const r2 = (n: number) => Math.round(n * 100) / 100;

export type { ContaPagamento, DadosPagamento, ItemDaConta, PagamentoEnviado, RespostaReceber } from "@/components/caixa/usar-pagamento";

export function TelaPagamento({
  aberta,
  conta,
  formas,
  colaboradores = [],
  convenios = [],
  fiado = null,
  avisoFiado = "Saldo cliente: vincule o cliente pra conta ir pro fiado dele.",
  pix = null,
  dinheiro5Padrao = false,
  semAcrescimo = false,
  pronta = true,
  cashbackTeto = 0,
  descontoInicial = 0,
  topo,
  outraAcao,
  receber,
  aoReceber,
  aoVoltar,
  aoMudarPagos,
  aoAtualizar,
}: {
  aberta: boolean;
  conta: ContaPagamento;
  formas: FormaOpcao[];
  colaboradores?: ColabMini[];
  /** Convênios de empresa (pdv_config "convenios"): botão que dá o desconto. */
  convenios?: Convenio[];
  /** Cliente ligado à conta, pro "Saldo cliente" (fiado). */
  fiado?: { nome: string; saldo: number; limite: number | null } | null;
  avisoFiado?: string;
  /** QR do Pix online na tela (quando a empresa tem). */
  pix?: { descricao: string; origem: "caixa" | "pdv" } | null;
  /** "5% no dinheiro" já vem ligado (só no salão). */
  dinheiro5Padrao?: boolean;
  semAcrescimo?: boolean;
  /** A conta tem o que receber (itens escolhidos). */
  pronta?: boolean;
  /** Cashback que o cliente quer usar (saldo, até o limite por venda). */
  cashbackTeto?: number;
  /** Desconto que já estava salvo nesta conta (delivery): vem preenchido. */
  descontoInicial?: number;
  /** Bloco de quem abriu, no alto da tela (ex.: cliente e cashback no PDV). */
  topo?: React.ReactNode;
  /** Segundo botão, que NÃO recebe (delivery: "Só salvar, o boy cobra na entrega"). */
  outraAcao?: { rotulo: string; titulo?: string; executar: (dados: DadosPagamento) => Promise<{ ok: boolean; mensagem?: string | null }> };
  /** Grava a venda. Se a conexão cair, pode lançar erro: a tela confere o cartão antes de desfazer. */
  receber: (dados: DadosPagamento) => Promise<RespostaReceber>;
  aoReceber: (dados: DadosPagamento, resposta: Extract<RespostaReceber, { ok: true }>) => void;
  aoVoltar: () => void;
  aoMudarPagos?: (info: { qtd: number; pinpad: boolean }) => void;
  /** A venda gravou mas a resposta se perdeu: o dono recarrega os dados. */
  aoAtualizar?: () => void;
}) {
  const pag = usePagamento({
    aberta, conta, formas, fiado, dinheiro5Padrao, semAcrescimo, pronta, cashbackTeto, descontoInicial, outraAcao,
    receber, aoReceber, aoMudarPagos, aoAtualizar,
  });
  const {
    proc, convenio, acr, pagos, pessoas, setPessoas, msg, setMsg, pinpadOcupado, setPinpadOcupado, tipo, c, usaSaldoCliente, fatorDaForma,
    zerouComPagamento, fecha, descontoDemais, podeFinalizar, finalizar, executarOutra, tirarPagamento, lancarPagamento, marcarConfirmado,
  } = pag;

  if (!aberta) return null;

  // O "Só salvar" não recebe: não aceita o que só existe recebendo (pinpad,
  // fiado, compra da equipe, vale-presente, cortesia).
  const outraBloqueada = !outraAcao || proc || pinpadOcupado || !fecha || pagos.length === 0
    || pagos.some((x) => !!x.tef?.idAgente || ["saldo", "equipe"].includes(tipo(x.forma)) || naoEntraNoCaixa(tipo(x.forma)));

  return (
    <TelaCheia rotulo="Pagamento" onFechar={() => { if (!pinpadOcupado && !proc) { setMsg(null); aoVoltar(); } }} className="z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-3 sm:p-6">
      <div className="w-full max-w-3xl rounded-cartao bg-painel-cartao">
        <div className="flex items-center justify-between gap-3 border-b border-borda px-4 py-3">
          <div className="min-w-0">
            <p className="text-lg font-bold text-texto">Pagamento</p>
            <p className="truncate text-xs text-texto-suave">{conta.subtitulo}</p>
          </div>
          <button
            onClick={() => { setMsg(null); aoVoltar(); }}
            disabled={pinpadOcupado || proc}
            title={pinpadOcupado ? "O pinpad está esperando o cliente. Espere terminar, ou cancele na maquininha." : undefined}
            className="btn-mini shrink-0"
          >
            ← Voltar
          </button>
        </div>
        <div className="p-4">
          {!pronta ? (
            <div className="space-y-3">
              <p className="py-10 text-center text-sm text-texto-fraco">Nenhum item para pagamento.</p>
              {msg && <p role="alert" className="rounded-controle bg-destaque px-3 py-2 text-sm text-texto">{msg}</p>}
            </div>
          ) : (
            <div className="space-y-3">
              {topo}

              <DescontosDaConta p={pag} conta={conta} convenios={convenios} semAcrescimo={semAcrescimo} />

              {/* ---------- resumo ---------- */}
              <div className="rounded-controle bg-superficie-suave p-2">
                {(conta.linhas ?? []).map((l) => (
                  <div key={l.rotulo} className="flex items-center justify-between text-sm text-texto-suave">
                    <span>{l.rotulo}</span>
                    <span className={l.riscado ? "line-through" : ""}>{l.valor != null ? brl(l.valor) : ""}</span>
                  </div>
                ))}
                <div className="flex items-center justify-between text-sm text-texto-suave">
                  <span>Subtotal</span>
                  <span>{brl(conta.bruto)}</span>
                </div>
                {c.desc > 0.005 && (
                  <div className="flex items-center justify-between text-sm text-texto-suave">
                    <span>{convenio ? rotuloConvenio(convenio) : "Desconto"}</span>
                    <span>− {brl(c.desc)}</span>
                  </div>
                )}
                {c.descFuncionario > 0.005 && (
                  <div className="flex items-center justify-between text-sm text-texto-suave">
                    <span>Desconto de funcionário</span>
                    <span>− {brl(c.descFuncionario)}</span>
                  </div>
                )}
                {c.descDinheiro > 0.005 && (
                  <div className="flex items-center justify-between text-sm text-texto-suave">
                    <span>Desconto do dinheiro (5% do consumo pago em dinheiro)</span>
                    <span>− {brl(c.descDinheiro)}</span>
                  </div>
                )}
                {acr > 0.005 && (
                  <div className="flex items-center justify-between text-sm text-texto-suave">
                    <span>Acréscimo</span>
                    <span>+ {brl(acr)}</span>
                  </div>
                )}
                {c.cashback > 0.005 && (
                  <div className="flex items-center justify-between text-sm text-ok-texto">
                    <span>Cashback usado</span>
                    <span>− {brl(c.cashback)}</span>
                  </div>
                )}
                <div className="mt-1 flex items-center justify-between text-lg font-black text-texto">
                  <span>Total</span>
                  <span className="font-numero">{brl(c.total)}</span>
                </div>
              </div>
              {descontoDemais && (
                <p role="alert" className="text-xs font-semibold text-urgente-texto">O desconto zerou a conta. Desconto de 100% não fecha: se é por conta da casa, use a forma Cortesia (ela pede o motivo).</p>
              )}

              {/* ---------- dividir por pessoa (calculadora) ---------- */}
              <div className="flex flex-wrap items-center gap-2 text-xs text-texto-suave">
                <span>Dividir por</span>
                {[2, 3, 4].map((n) => (
                  <button key={n} type="button" aria-pressed={num(pessoas) === n} onClick={() => setPessoas(num(pessoas) === n ? "" : String(n))}
                    className={`min-h-11 min-w-11 rounded-controle px-2 font-semibold ${num(pessoas) === n ? "bg-orange-500 text-marca-sobre-primaria" : "border border-borda-forte text-texto-suave"}`}>
                    {n}
                  </button>
                ))}
                <input aria-label="Número de pessoas" inputMode="numeric" value={pessoas} onChange={(e) => setPessoas(e.target.value)} placeholder="nº"
                  className="min-h-11 w-14 rounded-controle border border-borda-forte bg-painel-cartao px-1.5 text-center" />
                {num(pessoas) >= 2 && (
                  <span className="font-bold text-texto">= {brl(r2(c.total / Math.round(num(pessoas))))}/pessoa</span>
                )}
              </div>

              <PainelPagamentos
                formas={formas}
                total={c.total}
                pagos={pagos}
                onAdicionar={lancarPagamento}
                conta={conta.conta}
                onOcupado={setPinpadOcupado}
                comSemConta
                onRemover={tirarPagamento}
                onTefConfirmado={marcarConfirmado}
                ativo={pronta && !proc}
                fatorDinheiro={c.fator({ dinheiro: true, pctFunc: 30 })}
                fatorDaForma={fatorDaForma}
                fiado={fiado}
                colaboradores={colaboradores}
                qrPix={pix ? (v, aoPagar) => <PixQr valor={v} descricao={pix.descricao} origem={pix.origem} onPago={aoPagar} compacto /> : undefined}
              />

              {usaSaldoCliente && !fiado && <p className="text-xs text-aviso-texto">{avisoFiado}</p>}
              {zerouComPagamento && <p className="text-xs text-aviso-texto">A conta zerou e ainda tem pagamento lançado: tire o pagamento (✕) pra finalizar.</p>}

              <button
                onClick={finalizar}
                disabled={proc || pinpadOcupado || !podeFinalizar}
                className="btn-principal w-full"
              >
                {proc ? "Recebendo..." : c.falta > 0.005 ? `Falta lançar ${brl(c.falta)}` : `Finalizar ${brl(c.total)}`}
              </button>
              {outraAcao && (
                <button type="button" onClick={executarOutra} disabled={outraBloqueada} title={outraAcao.titulo} className="btn-secundario min-h-11 w-full text-sm">
                  {outraAcao.rotulo}
                </button>
              )}
              {msg && <p role="alert" className="rounded-controle bg-destaque px-3 py-2 text-sm text-texto">{msg}</p>}
            </div>
          )}
        </div>
      </div>
    </TelaCheia>
  );
}
