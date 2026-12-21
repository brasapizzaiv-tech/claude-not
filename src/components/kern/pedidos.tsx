"use client";

import { useMemo, useState } from "react";
import { confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { itensForaDoCardapio } from "@/lib/marmitas-regras";
import { contar, diaNome, dm, folhaConferencia, folhaEtiquetas, outroDia, textoPedido, type PedidoKern } from "@/lib/kern-painel";
import { Busca, Esperando, FaixaErro, TITULO, mensagem, semAcento, useDados, useKern } from "./comum";
import { PedidoLateral, type Dia } from "./pedido-lateral";

const horaSP = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

export function PedidosKern() {
  const { entrada, chamar, avisa } = useKern();
  const doKern = entrada === "kern";
  const [data, setData] = useState("");
  const [filial, setFilial] = useState("");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<PedidoKern | "novo" | null>(null);
  // A tela fica aberta horas: sem a recarga, "Imprimir" mandava a lista de quando
  // ela abriu (15/10/2026: pedido das 08:29 ficou fora da impressão das 08:41).
  const { dados: d, erro, recarregar } = useDados<Dia>(`dia${data ? `?data=${data}` : ""}`, 60000, (novo, antes) => {
    if (!antes || antes.data !== novo.data) return;
    const tinha = new Set(antes.pedidos.map((p) => p.id));
    const n = novo.pedidos.filter((p) => !tinha.has(p.id) && p.origem === "colaborador").length;
    if (n) avisa(n === 1 ? "Entrou 1 pedido novo" : `Entraram ${n} pedidos novos`);
  });
  const doFiltro = useMemo(() => (d?.pedidos ?? []).filter((p) => !filial || p.filial === filial), [d, filial]);
  if (!d) return <Esperando erro={erro} tentar={recarregar} />;

  const pode = (p: string) => d.permissoes.includes(p);
  const edita = pode("pedidos_edit");
  const visiveis = doFiltro.filter((p) => !busca || semAcento(`${p.cliente} ${p.matricula ?? ""}`).includes(semAcento(busca)));
  const faltam = edita ? doFiltro.filter((p) => p.etiqueta === null) : [];
  const fora = (p: PedidoKern) => (d.cardapio.pratos.length ? [...new Set(itensForaDoCardapio(d.cardapio, p))] : []);
  const comFora = doFiltro.filter((p) => fora(p).length).length;
  const eHoje = d.data === d.hoje;
  const quando = eHoje ? "hoje" : `${diaNome(d.data)} ${dm(d.data)}`;
  const filiais = [...new Set([...d.filiais, ...d.pedidos.map((p) => p.filial)])];
  const cabeca = { convenio: d.convenio, dia: d.data, horaEntrega: d.horaEntrega };
  const daFilial = (l: PedidoKern[]) => l.filter((p) => !filial || p.filial === filial);

  // A janela abre no clique (senão o navegador bloqueia) e recebe a folha depois
  // que a lista chegar atualizada.
  async function folha(monta: (lista: PedidoKern[]) => string, escolhe: (p: PedidoKern[]) => PedidoKern[]) {
    const w = window.open("", "_blank");
    if (!w) return avisa("O navegador bloqueou a folha. Libere as janelas deste site e tente de novo.", true);
    w.document.write("<p style='font-family:Arial;padding:20px'>Atualizando a lista</p>");
    try {
      const lista = escolhe((await recarregar()).pedidos);
      if (!lista.length) {
        w.close();
        return avisa("Nenhum pedido para imprimir.", true);
      }
      w.document.open();
      w.document.write(monta(lista));
      w.document.close();
    } catch (e) {
      w.close();
      avisa(mensagem(e), true);
    }
  }
  const conferencia = () => folha((l) => folhaConferencia(l, cabeca), daFilial);

  async function etiquetas(escolhe: (l: PedidoKern[]) => PedidoKern[], perguntar = false) {
    if (!d!.impressora) return folha((l) => folhaEtiquetas(l, cabeca), escolhe);
    try {
      const lista = escolhe((await recarregar()).pedidos);
      if (!lista.length) return avisa("Nenhuma etiqueta para imprimir.", true);
      if (perguntar && !(await confirmar(`Imprimir ${lista.length} ${lista.length === 1 ? "etiqueta" : "etiquetas"}?`, { detalhe: "As que já saíram vão sair de novo.", okTexto: "Imprimir todas" }))) return;
      const r = await chamar<{ quantidade: number; impressora: string }>("imprimir", { ids: lista.map((p) => p.id) });
      avisa(`${r.quantidade} ${r.quantidade === 1 ? "etiqueta enviada" : "etiquetas enviadas"} para a impressora ${r.impressora}`);
      await recarregar();
    } catch (e) {
      avisa(mensagem(e), true);
    }
  }
  async function excluir(p: PedidoKern) {
    if (!(await confirmar(`Excluir o pedido de ${p.cliente}?`, { detalhe: "O pedido some de vez. A pessoa pode pedir de novo se ainda der tempo.", perigo: true, okTexto: "Excluir" }))) return;
    try {
      await chamar(`pedidos?id=${p.id}`, undefined, "DELETE");
      avisa("Pedido excluído");
      await recarregar();
    } catch (e) {
      avisa(mensagem(e), true);
    }
  }

  const [titulo, sub] = situacao(d, doFiltro, faltam.length, edita, quando);
  // Lançar depois do limite: o Brasa pode, o convênio não (o servidor também recusa).
  const lanca = pode("pedidos_add") && d.cardapio.pratos.length > 0 && !(doKern && (d.bloqueio || d.data < d.hoje || (eHoje && d.hora > d.horaLimite)));

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
          <button type="button" className="btn-icone shrink-0" aria-label="Dia anterior" onClick={() => setData(outroDia(d.data, -1))}><Icone nome="voltar" tamanho={18} /></button>
          <button type="button" className="btn-icone order-1 shrink-0" aria-label="Próximo dia" onClick={() => setData(outroDia(d.data, 1))}><Icone nome="seguir" tamanho={18} /></button>
          <div className="min-w-0">
            <div className="font-semibold first-letter:uppercase">{eHoje ? "Hoje, " : ""}{diaNome(d.data)} {dm(d.data)}</div>
            <div className="text-[13px] text-texto-suave">{d.semana ? `Cardápio da ${d.semana}${d.soNesteDia ? ", trocado só neste dia" : ""}. ` : ""}Entrega às {d.horaEntrega}.</div>
          </div>
          </div>
          {!eHoje && <button type="button" className="btn-mini" onClick={() => setData("")}>Ir para hoje</button>}
        </div>
        {lanca && <button type="button" className="btn-secundario text-sm" onClick={() => setAberto("novo")}><Icone nome="novo" tamanho={18} /> Lançar pedido</button>}
      </div>
      <FaixaErro erro={erro} />

      <section className="cartao-foco mb-4 flex flex-wrap items-center gap-x-8 gap-y-4 p-5">
        <div>
          <div className="rotulo !text-painel-foco-rotulo">{filial || "Todas as filiais"}</div>
          <div className="numero-grande text-[52px]">{doFiltro.length}</div>
          <div className="text-sm text-painel-foco-suave">{doFiltro.length === 1 ? "marmita" : "marmitas"} para {quando}</div>
        </div>
        <div className="min-w-56 flex-1"><p className="font-semibold">{titulo}</p>{sub && <p className="text-sm text-painel-foco-suave">{sub}</p>}</div>
        {doFiltro.length > 0 && (
          <div className="flex flex-wrap gap-2.5">
            {faltam.length > 0 && (
              <BotaoAcao className="btn-principal text-sm" aoClicar={() => etiquetas((l) => daFilial(l).filter((p) => p.etiqueta === null))}>
                <Icone nome="imprimir" tamanho={18} /> {faltam.length === 1 ? "Imprimir a etiqueta que falta" : faltam.length === doFiltro.length ? `Imprimir as ${faltam.length} etiquetas` : `Imprimir as ${faltam.length} que faltam`}
              </BotaoAcao>
            )}
            <BotaoAcao className={`${faltam.length ? "btn-foco" : "btn-principal"} text-sm`} aoClicar={conferencia}><Icone nome="checklist" tamanho={18} /> Lista de conferência</BotaoAcao>
            {edita && faltam.length < doFiltro.length && <BotaoAcao className="btn-foco text-sm" aoClicar={() => etiquetas(daFilial, true)}><Icone nome="imprimir" tamanho={18} /> Imprimir todas</BotaoAcao>}
          </div>
        )}
      </section>

      <div role="group" aria-label="Filtrar por filial" className="mb-4 flex gap-2 overflow-x-auto px-0.5 pb-1.5 [scrollbar-width:thin]">
        {["", ...filiais].map((f) => (
          <button key={f || "todas"} type="button" aria-pressed={filial === f} onClick={() => setFilial(f)} className="filtro shrink-0">
            {f || "Todas"} <span className="filtro-contador">{f ? d.pedidos.filter((p) => p.filial === f).length : d.pedidos.length}</span>
          </button>
        ))}
      </div>
      {comFora > 0 && <p className="mb-4 rounded-controle bg-aviso-fundo px-4 py-3 text-sm text-aviso-texto">{comFora === 1 ? "1 pedido tem" : `${comFora} pedidos têm`} item fora do cardápio do dia. {doKern ? "Confira com a pessoa." : "Confira antes de imprimir."}</p>}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="cartao min-w-0 p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className={TITULO}>Pedidos</h2><Busca valor={busca} trocar={setBusca} /></div>
          {visiveis.length === 0 && <p className="py-8 text-center text-sm text-texto-suave">{busca ? "Ninguém com esse nome pediu neste dia." : d.pedidos.length ? "Nenhum pedido desta filial neste dia." : "Nenhum pedido neste dia."}</p>}
          <ul className="divide-y divide-borda">
            {visiveis.map((p) => {
              const f = fora(p);
              return (
                <li key={p.id} className="grid grid-cols-[44px_minmax(0,1fr)] items-center gap-x-3 gap-y-2 py-3 sm:grid-cols-[44px_minmax(0,1fr)_auto]">
                  <span title={`Número ${p.numero ?? "sem número"}`} className={`grid h-10 w-10 place-items-center rounded-mesa font-numero text-base font-bold ${p.etiqueta === null ? "bg-destaque text-texto-marca-pilula" : "bg-superficie-suave"}`}>{p.numero ?? "?"}</span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold">{p.cliente}</span>
                      {p.matricula && <span className="text-[13px] text-texto-fraco">{p.matricula}</span>}
                      <span className="pilula pilula-neutra">{p.filial}</span>
                      {p.etiqueta === null && <span className="pilula">sem etiqueta</span>}
                      {f.length > 0 && <span className="pilula pilula-aviso !whitespace-normal">fora do cardápio: {f.join(", ")}</span>}
                    </div>
                    <div className="text-sm text-texto-suave">{textoPedido(p)}</div>
                  </div>
                  {edita && (
                    <div className="col-start-2 flex gap-1.5 sm:col-start-3">
                      <BotaoAcao className="btn-icone" title="Imprimir etiqueta" aria-label={`Imprimir etiqueta de ${p.cliente}`} aoClicar={() => etiquetas((l) => l.filter((x) => x.id === p.id))}><Icone nome="imprimir" tamanho={18} /></BotaoAcao>
                      <button type="button" className="btn-icone" title="Editar" aria-label={`Editar pedido de ${p.cliente}`} onClick={() => setAberto(p)}><Icone nome="editar" tamanho={18} /></button>
                      <BotaoAcao className="btn-icone btn-perigo" title="Excluir" aria-label={`Excluir pedido de ${p.cliente}`} aoClicar={() => excluir(p)}><Icone nome="lixeira" tamanho={18} /></BotaoAcao>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
        <Resumo pedidos={doFiltro} titulo={doKern ? "O que foi pedido" : "Para a cozinha fazer"} />
      </div>

      {aberto && (
        <PedidoLateral
          dia={d}
          pedido={aberto === "novo" ? null : aberto}
          filialInicial={filial}
          fechar={() => setAberto(null)}
          pronto={(texto) => {
            setAberto(null);
            avisa(texto);
            void recarregar().catch(() => {});
          }}
        />
      )}
    </>
  );
}

/** A frase do cartão de foco: o que pede atenção agora neste dia. */
function situacao(d: Dia, lista: PedidoKern[], faltam: number, edita: boolean, quando: string): [string, string] {
  const eHoje = d.data === d.hoje;
  if (d.bloqueio) return [`Sem marmita: ${d.bloqueio.replace(/^Feriado \((.*)\)$/, "$1")}`, lista.length ? "Mesmo assim há pedidos neste dia. Confira com quem pediu." : "O aplicativo não aceita pedido para este dia."];
  if (edita && d.data >= d.hoje && lista.length) {
    if (faltam) return [`${faltam} sem etiqueta impressa`, d.ultimaEtiqueta ? `A última etiqueta saiu às ${horaSP(d.ultimaEtiqueta)}.` : "Nenhuma etiqueta deste dia foi impressa ainda."];
    const naFila = lista.filter((p) => p.etiqueta === "fila").length;
    if (naFila) return [`${naFila} na fila da impressora`, "Se não saírem em um minuto, confira se a impressora está ligada e com papel."];
    return ["Todas as etiquetas foram impressas", d.ultimaEtiqueta ? `A última às ${horaSP(d.ultimaEtiqueta)}${d.impressora ? `, na impressora ${d.impressora}` : ""}.` : ""];
  }
  if (d.janela.aberto && d.janela.alvo === d.data) return ["Pedidos abertos", `Fecham às ${d.horaLimite} ${eHoje ? "de hoje" : `de ${quando}`}.`];
  if (d.data > d.hoje) return ["Os pedidos deste dia ainda não abriram", `Abrem às ${d.horaAbertura} do dia de entrega anterior.`];
  if (!eHoje) return ["Dia já entregue", ""];
  return [`Pedidos de hoje encerrados às ${d.horaLimite}`, d.janela.aberto ? `Os de ${diaNome(d.janela.alvo)} ${dm(d.janela.alvo)} já estão abertos: ${d.janela.pedidos} até agora.` : `Os próximos abrem às ${d.horaAbertura}.`];
}

function Resumo({ pedidos, titulo }: { pedidos: PedidoKern[]; titulo: string }) {
  const blocos = [
    ["Pratos, em porções", contar(pedidos.flatMap((p) => p.pratos))],
    ["Proteína", contar(pedidos.map((p) => p.proteina))],
    ["Salada", contar(pedidos.map((p) => p.salada))],
  ] as const;
  return (
    <section className="cartao min-w-0 p-5">
      <h2 className={TITULO}>{titulo}</h2>
      {pedidos.length === 0 && <p className="mt-2 text-sm text-texto-suave">Aparece aqui quando entrar o primeiro pedido.</p>}
      {blocos.filter(([, l]) => l.length).map(([t, l]) => (
        <div key={t} className="mt-4">
          <div className="rotulo mb-1.5">{t}</div>
          {l.map((x) => <div key={x.nome} className="flex justify-between gap-3 py-1 text-sm"><span>{x.nome}</span><b className="font-numero">{x.q}</b></div>)}
        </div>
      ))}
    </section>
  );
}
