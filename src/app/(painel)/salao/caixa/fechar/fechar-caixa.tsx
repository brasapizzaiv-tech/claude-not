"use client";

// Fechar o caixa em tela inteira (Etapa 3): conta a gaveta às cegas, vê se
// bateu, explica a diferença e fecha. A confirmação fica até a pessoa sair.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { ContagemNotas } from "@/components/contagem-notas";
import { Icone } from "@/components/icone";
import { valorDe, type Quantidades } from "@/lib/cofre";
import { dinheiroOuZero, lerDinheiro } from "@/lib/dinheiro";
import { reimprimirFechamento, type pendenciasDoFechamento } from "../../actions";
import { CupomZ, imprimirNoNavegador, type Fechamento } from "../fechamento-feito";
import { contarGaveta, fecharDepoisDeContar, vendasDepoisDeContar, type ContagemFeita, type MovimentoMostrado } from "./actions";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const TZ = "America/Sao_Paulo";
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).replace(":", "h");
const diaHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

type Pendencias = Awaited<ReturnType<typeof pendenciasDoFechamento>>;
type Resultado = { contado: number; esperado: number; diferenca: number; resultado: "bateu" | "falta" | "sobra"; notas: Quantidades | null; total: number };

const Linha = ({ nome, valor, forte }: { nome: string; valor: string; forte?: boolean }) => (
  <p className={`flex min-h-8 items-center justify-between gap-3 text-sm baixa:min-h-7 ${forte ? "font-semibold text-texto" : "text-texto-suave"}`}><span className="min-w-0">{nome}</span><span className="shrink-0 font-numero font-semibold text-texto">{valor}</span></p>
);

export function FecharCaixa({ caixa: aberto, pendencias, anteriores }: {
  caixa: { id: string; nome: string; turno: "Almoço" | "Noite"; abertoHora: string } | null;
  pendencias: Pendencias | null;
  /** Contagens já feitas neste caixa (só hora e pessoa: o valor só depois de contar). */
  anteriores: { quando: string; nome: string | null }[];
}) {
  const router = useRouter();
  // Ao fechar, a página volta do servidor já sem caixa aberto: a tela guarda
  // qual era para a confirmação continuar aqui até a pessoa sair.
  const [caixa, setCaixa] = useState(aberto);
  const [fechando, setFechando] = useState(false);
  const [modo, setModo] = useState<"notas" | "total">("notas");
  const [notas, setNotas] = useState<Quantidades>({});
  const [erroNotas, setErroNotas] = useState(false);
  const [totalTexto, setTotalTexto] = useState("");
  const [res, setRes] = useState<Resultado | null>(null);
  const [contagens, setContagens] = useState<ContagemFeita[]>([]);
  const [mov, setMov] = useState<MovimentoMostrado | null>(null);
  const [obs, setObs] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState<Fechamento | null>(null);
  if (aberto && !feito && aberto.id !== caixa?.id) setCaixa(aberto);
  // Muda a cada "Contar de novo": resposta atrasada de "Mostrar as vendas" não pode
  // aparecer no meio de uma contagem nova.
  const rodada = useRef(0);
  const terminei = useRef<HTMLDivElement>(null);
  const resultado = useRef<HTMLParagraphElement>(null);

  // Sem impressora de nota cadastrada, o cupom sai pela impressão do navegador.
  useEffect(() => {
    if (!feito || feito.impressoras > 0) return;
    const t = setTimeout(imprimirNoNavegador, 400);
    return () => clearTimeout(t);
  }, [feito]);

  const porNotas = modo === "notas";
  const contado = res ? res.contado : porNotas ? valorDe(notas) : dinheiroOuZero(totalTexto);
  const preenchido = porNotas ? Object.keys(notas).length > 0 && !erroNotas : lerDinheiro(totalTexto) !== null;
  const qtdPend = (pendencias?.comandas.length ?? 0) + (pendencias?.delivery.length ?? 0);

  async function terminar() {
    if (!caixa || !preenchido) return;
    setErro(null);
    const envio = { total: contado, notas: porNotas ? notas : null };
    try {
      const r = await contarGaveta(caixa.id, envio);
      if (!r.ok) { setErro(r.mensagem); if (r.pendente) router.refresh(); return; }
      setRes({ contado: r.contado, esperado: r.esperado, diferenca: r.diferenca, resultado: r.resultado, ...envio });
      setContagens(r.contagens);
      setTimeout(() => resultado.current?.focus(), 0);
    } catch { setErro("Sem conexão. A contagem continua aqui: tente de novo."); }
  }
  function contarDeNovo() { rodada.current++; setRes(null); setMov(null); setErro(null); }
  async function verVendas() {
    if (!caixa) return;
    const desta = rodada.current;
    try {
      const r = await vendasDepoisDeContar(caixa.id);
      if (desta !== rodada.current) return;
      if (r.ok) setMov(r.mov); else void avisar(r.mensagem);
    } catch { void avisar("Sem conexão.", "Confira a internet e tente de novo."); }
  }
  async function fechar() {
    if (!caixa || !res) return;
    setErro(null);
    setFechando(true);
    try {
      const r = await fecharDepoisDeContar(caixa.id, { total: res.total, notas: res.notas, esperado: res.esperado, obs });
      if (!r.ok) { setErro(r.mensagem); if (r.contar) { rodada.current++; setRes(null); setMov(null); } return; }
      setMov(r.mov);
      setFeito({
        caixaId: caixa.id, nome: caixa.nome, abertoHora: caixa.abertoHora, fechadoEm: new Date().toLocaleString("pt-BR", { timeZone: TZ }),
        saldoInicial: r.mov.saldoInicial, vendasPorForma: r.mov.vendasPorForma, suprimentos: r.mov.suprimentos, sangrias: r.mov.sangrias,
        totalVendas: r.mov.totalVendas, semDinheiro: r.mov.semDinheiro, obs: obs.trim(), esperado: r.esperado, contado: r.contado, quebra: r.quebra, impressoras: r.impressoras,
      });
    } catch { setErro("Sem conexão. Atualize a página e confira se o caixa fechou antes de tentar de novo."); }
    finally { setFechando(false); }
  }

  if (!caixa || (!aberto && !feito && !fechando)) {
    return (
      <div className="pagina">
        <div className="cartao flex flex-col items-start gap-3 p-6">
          <h1 className="titulo-pagina">Fechar caixa</h1>
          <p className="text-sm text-texto-suave">Nenhum caixa aberto agora.</p>
          <div className="flex flex-wrap gap-2">
            <Link href="/salao/caixa" className="btn-principal">Abrir o caixa</Link>
            <Link href="/salao/caixa/fechamentos" className="btn-secundario">Ver os fechamentos</Link>
          </div>
        </div>
      </div>
    );
  }
  const { turno } = caixa;
  const nomes = { bateu: "Bateu certinho", falta: "Falta na gaveta", sobra: "Sobra na gaveta" };
  const pilula = { bateu: "pilula-ok", falta: "pilula-urgente", sobra: "pilula-info" };

  return (
    <div className="pagina caixa-tela">
      <div className="mb-4 flex shrink-0 flex-wrap items-center gap-3 baixa:mb-3">
        {!feito && <Link href="/salao/caixa" className="btn-secundario text-sm"><Icone nome="voltar" tamanho={15} /> Voltar ao caixa</Link>}
        <h1 className="titulo-pagina">{feito ? "Caixa fechado" : "Fechar caixa"}</h1>
        {!feito && <p className="text-sm text-texto-suave">{turno} · aberto às {caixa.abertoHora.replace(":", "h")}</p>}
      </div>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[232px_minmax(0,1fr)_340px] min-[87.5rem]:grid-cols-[292px_minmax(0,1fr)_392px] baixa:gap-3">
        {/* ---------- vendas (só depois de contar) ---------- */}
        <section aria-label="Vendas" className="cartao order-3 flex min-h-0 flex-col p-5 lg:order-1 baixa:p-4">
          <div className="min-h-0 flex-1 overflow-y-auto">
            <h2 className="font-numero text-lg font-bold text-texto">{turno === "Almoço" ? "Vendas do almoço" : "Vendas da noite"}</h2>
            {!mov ? (
              <>
                <p className="mt-3 rounded-controle bg-superficie-suave p-3.5 text-sm text-texto-suave">As vendas e o movimento em dinheiro aparecem depois da contagem.</p>
                {res && <BotaoAcao aoClicar={verVendas} className="btn-mini mt-3"><Icone nome="ver" tamanho={15} /> Mostrar as vendas</BotaoAcao>}
              </>
            ) : (
              <>
                <p className="numero-grande mt-2 text-[34px] text-texto baixa:mt-1 baixa:text-[28px]">{brl(mov.totalVendas)}</p>
                <div className="mt-2">
                  {mov.vendasPorForma.map(([f, v]) => <Linha key={f} nome={f} valor={brl(v)} />)}
                  {mov.semDinheiro.map(([f, v]) => <Linha key={`s${f}`} nome={`${f} (sem dinheiro, fora do total)`} valor={brl(v)} />)}
                  {mov.recebidoFiado >= 0.01 && <p className="text-xs text-texto-suave">Inclui {brl(mov.recebidoFiado)} de fiado recebido.</p>}
                </div>
                <h3 className="mt-4 border-t border-borda pt-4 baixa:mt-2 baixa:pt-2 font-numero font-bold text-texto">Movimento em dinheiro</h3>
                <Linha nome="Troco inicial" valor={brl(mov.saldoInicial)} />
                <Linha nome="Vendas em dinheiro" valor={brl(mov.vendasDinheiro)} />
                {mov.suprimentos > 0 && <Linha nome="Entradas" valor={brl(mov.suprimentos)} />}
                <Linha nome="Sangrias" valor={mov.sangrias > 0 ? `− ${brl(mov.sangrias)}` : brl(0)} />
              </>
            )}
            {(res ? contagens.length > 1 : anteriores.length > 0) && !feito && (
              <div className="mt-4 border-t border-borda pt-4">
                <h3 className="text-sm font-semibold text-texto">Contagens deste caixa</h3>
                <ul className="mt-1 text-sm text-texto-suave">
                  {res
                    ? contagens.map((c) => <li key={c.quando} className="flex justify-between gap-2 py-1"><span>{hora(c.quando)}{c.nome ? ` · ${c.nome}` : ""}</span><span className="font-numero font-semibold text-texto">{brl(c.contado)}</span></li>)
                    : anteriores.map((c) => <li key={c.quando} className="py-1">{hora(c.quando)}{c.nome ? ` · ${c.nome}` : ""}</li>)}
                </ul>
              </div>
            )}
            {pendencias && pendencias.depois.length > 0 && !feito && (
              <div className="mt-4 rounded-controle bg-destaque p-3.5 text-sm text-texto">
                <p className="font-semibold">{pendencias.depois.length === 1 ? "Fica 1 encomenda para depois" : `Ficam ${pendencias.depois.length} encomendas para depois`}</p>
                <p className="mt-0.5 text-xs text-texto-suave">Não impede de fechar. Na hora da entrega, abra o caixa seguinte para receber.</p>
                <ul className="mt-1.5 space-y-1">{pendencias.depois.map((d, i) => <li key={i}>#{d.numero ?? "?"} · {d.nome} · {diaHora(d.para)}</li>)}</ul>
              </div>
            )}
          </div>
          {qtdPend === 0 && <p className="mt-3 flex shrink-0 items-center gap-2 rounded-controle bg-ok-fundo p-3.5 text-sm font-semibold text-ok-texto"><Icone nome="ok" tamanho={16} /> Comandas e entregas: tudo recebido</p>}
        </section>

        {/* ---------- contagem, ou o que falta receber ---------- */}
        <section aria-label={qtdPend > 0 ? "Contas sem receber" : "Conte a gaveta"} className="cartao order-1 flex min-h-0 flex-col p-5 lg:order-2 baixa:p-4">
          {qtdPend > 0 && pendencias && !feito ? (
            <>
              <h2 className="font-numero text-[22px] font-bold tracking-apertada text-texto">Ainda não dá para fechar</h2>
              <p className="mt-1 text-sm text-texto-suave">{qtdPend === 1 ? "Tem 1 conta" : `Tem ${qtdPend} contas`} sem receber. Receba cada uma, ou exclua a comanda aberta por engano.</p>
              <ul className="mt-3 min-h-0 flex-1 divide-y divide-borda overflow-y-auto">
                {pendencias.comandas.map((c) => (
                  <li key={c.id} className="flex min-h-14 flex-wrap items-center gap-2 py-1.5">
                    <span className="min-w-0 flex-1 text-sm"><b className="text-texto">Comanda {c.numero}</b>{c.mesa ? ` · ${c.mesa}` : ""}<span className="block text-xs text-texto-suave">aberta {diaHora(c.abertaEm)} · falta {brl(c.falta)}</span></span>
                    <Link href={`/salao/comandas/${c.id}`} className="btn-mini">Abrir</Link>
                    <Link href={`/salao/caixa?abrir=${c.id}`} className="btn-mini"><Icone nome="dinheiro" tamanho={15} /> Receber</Link>
                  </li>
                ))}
                {pendencias.delivery.map((d, i) => (
                  <li key={`d${i}`} className="flex min-h-14 flex-wrap items-center gap-2 py-1.5">
                    <span className="min-w-0 flex-1 text-sm"><b className="text-texto">Entrega #{d.numero ?? "?"}</b> · {d.nome}<span className="block text-xs text-texto-suave">{d.motivo}</span></span>
                    <Link href="/delivery" className="btn-mini">Abrir no Delivery</Link>
                  </li>
                ))}
              </ul>
              <BotaoAcao aoClicar={() => router.refresh()} className="btn-secundario mt-3 shrink-0"><Icone nome="atualizar" tamanho={15} /> Conferir de novo</BotaoAcao>
            </>
          ) : (
            <>
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
                <h2 className="font-numero text-[22px] font-bold tracking-apertada text-texto">{feito ? "O que foi contado" : "Conte a gaveta"}</h2>
                {!res && <button type="button" onClick={() => setModo(porNotas ? "total" : "notas")} className="btn-mini">{porNotas ? "Digitar só o total" : "Contar nota por nota"}</button>}
              </div>
              <fieldset disabled={!!res} className="mt-3 min-h-0 flex-1 overflow-y-auto disabled:opacity-70 baixa:mt-2">
                <legend className="sr-only">Contagem da gaveta</legend>
                {porNotas ? (
                  <ContagemNotas valor={notas} onChange={setNotas} aoMudarErro={setErroNotas} focoInicial lado grande aoTerminar={() => terminei.current?.querySelector("button")?.focus()} />
                ) : (
                  <div className="max-w-sm">
                    <label htmlFor="contado-total" className="mb-1 block text-sm font-semibold text-texto">Dinheiro contado (R$)</label>
                    <input id="contado-total" autoFocus inputMode="decimal" value={totalTexto} onChange={(e) => setTotalTexto(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); terminei.current?.querySelector("button")?.focus(); } }} placeholder="0,00" className="campo min-h-14 w-full text-right font-numero !text-2xl font-bold" />
                    <p className="mt-2 text-sm text-texto-suave">Só com o total, o Cofre vai pedir a contagem das notas depois.</p>
                  </div>
                )}
              </fieldset>
              <p className="mt-3 flex shrink-0 items-center justify-between border-t border-borda pt-3 baixa:mt-2 baixa:pt-2"><span className="font-semibold text-texto">Contado na gaveta</span><span className="numero-grande text-[32px] text-texto baixa:text-[26px]">{brl(contado)}</span></p>
            </>
          )}
        </section>

        {/* ---------- resultado e fechar ---------- */}
        <section aria-label="Resultado" className="cartao-foco order-2 flex min-h-0 flex-col p-5 lg:order-3 baixa:p-4" style={{ "--foco": "var(--painel-foco-texto)" } as React.CSSProperties}>
          <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
            {qtdPend > 0 && !feito ? (
              <>
                <p className="rotulo !text-painel-foco-rotulo">Falta receber</p>
                <p className="numero-grande mt-1 text-[48px] baixa:text-[40px]">{qtdPend} {qtdPend === 1 ? "conta" : "contas"}</p>
                <p className="mt-3 text-painel-foco-suave">Depois de receber a última, a contagem da gaveta abre aqui.</p>
              </>
            ) : !res ? (
              <>
                <p className="rotulo !text-painel-foco-rotulo">Contado até agora</p>
                <p className="numero-grande mt-1 text-[48px] baixa:text-[40px]">{brl(contado)}</p>
                <p className="mt-3 text-painel-foco-suave">Conte tudo que está na gaveta, com o troco junto. O sistema compara quando você terminar.</p>
              </>
            ) : (
              <>
                <p ref={resultado} tabIndex={-1} role="status" className="flex items-center gap-2"><span className={`pilula ${pilula[res.resultado]}`}>{nomes[res.resultado]}</span></p>
                <p className="numero-grande mt-2 text-[48px] baixa:text-[40px]">{res.resultado === "bateu" ? brl(res.contado) : brl(Math.abs(res.diferenca))}</p>
                <div className="mt-3 rounded-controle bg-painel-foco-texto/10 px-4 py-2 text-sm">
                  <p className="flex min-h-8 items-center justify-between"><span className="text-painel-foco-suave">Esperado</span><span className="font-numero font-semibold">{brl(res.esperado)}</span></p>
                  <p className="flex min-h-8 items-center justify-between"><span className="text-painel-foco-suave">Contado</span><span className="font-numero font-semibold">{brl(res.contado)}</span></p>
                </div>
                {!feito ? (
                  <>
                    <label className="mt-4 block text-sm font-semibold baixa:mt-3">O que aconteceu? <span className="font-normal text-painel-foco-suave">(opcional)</span>
                      <textarea value={obs} onChange={(e) => setObs(e.target.value.slice(0, 500))} rows={3} placeholder="Ex.: paguei o motoboy e não lancei a saída" className="campo mt-1.5 w-full font-normal" />
                    </label>
                    <p className="mt-3 text-sm text-painel-foco-suave">Depois de fechar, não entra mais venda neste caixa. O resumo sai na impressora da nota.</p>
                  </>
                ) : (
                  <>
                    {feito.obs && <p className="mt-3 text-sm text-painel-foco-suave">{feito.obs}</p>}
                    <p role="status" className="mt-3 text-sm text-painel-foco-suave">
                      Fechado em {feito.fechadoEm}. {feito.impressoras > 0
                        ? `O resumo foi para a impressora da nota${feito.impressoras > 1 ? ` (${feito.impressoras} impressoras)` : ""}.`
                        : "Nenhuma impressora está marcada para a NFC-e na Central de Impressões: abri a impressão do navegador."}
                    </p>
                  </>
                )}
              </>
            )}
            {erro && <p role="alert" className="mt-3 rounded-controle bg-aviso-fundo px-3 py-2 text-sm font-medium text-aviso-texto">{erro}</p>}
          </div>
          <div ref={terminei} className="mt-3 shrink-0 space-y-2.5">
            {feito ? (
              <>
                <BotaoAcao aoClicar={async () => { const r = await reimprimirFechamento(feito.caixaId); void avisar(r.ok ? "Enviado de novo para a impressora." : r.mensagem); }} className="btn-foco w-full"><Icone nome="imprimir" tamanho={15} /> Imprimir de novo</BotaoAcao>
                <button type="button" onClick={imprimirNoNavegador} className="btn-foco w-full">Imprimir pelo navegador</button>
                <Link href="/salao/caixa" className="btn-principal !min-h-16 w-full text-lg baixa:!min-h-[52px]">Concluir</Link>
              </>
            ) : !res ? (
              <BotaoAcao aoClicar={terminar} disabled={!preenchido || qtdPend > 0} className="btn-principal !min-h-16 w-full text-lg disabled:!bg-painel-foco-texto/10 disabled:!text-painel-foco-suave baixa:!min-h-[52px]">{qtdPend > 0 ? "Receba as contas primeiro" : "Terminei de contar"}</BotaoAcao>
            ) : (
              <>
                <button type="button" onClick={contarDeNovo} className="btn-foco w-full">Contar de novo</button>
                <BotaoAcao aoClicar={fechar} className="btn-principal !min-h-16 w-full text-lg baixa:!min-h-[52px]">Fechar e imprimir</BotaoAcao>
              </>
            )}
          </div>
        </section>
      </div>
      {feito && <CupomZ feito={feito} />}
    </div>
  );
}
