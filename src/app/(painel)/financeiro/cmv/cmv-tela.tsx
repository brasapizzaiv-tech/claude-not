"use client";

// CMV da semana (dez/2026): a conta inteira no topo (inicial + compras − final), os
// produtos por categoria e, ao lado, o faturamento por turno e o que subiu de preço.
// Os campos gravam ao sair deles; se não der, ficam vermelhos com o que foi digitado.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { Foco, Setas, Topo } from "@/components/financeiro-pecas";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { Cartao, Explicacao } from "@/components/painel-pecas";
import { Filtro, Filtros } from "@/components/pecas";
import { campoDinheiro, dinheiroOuZero, lerDinheiro } from "@/lib/dinheiro";
import { comSinal, consumo, faturamentoDaSemana, fracao, fracaoDaMeta, lerQuantidade, porcento, semanaEmTexto } from "@/lib/financeiro-tela";
import { moedaBR } from "@/lib/format";
import { definirEntraCmvCategoria, definirEntraCmvProduto, salvarComprasManual, salvarContagemItem, salvarFaturamentoDia } from "./actions";

export type CmvRow = {
  produtoId: string; nome: string; unidade: string; grupo: string; categoriaId: string | null; entra: boolean;
  custo: number; nivel: number; eiQtd: number; efQtd: number;
  /** compras: o valor corrigido à mão ou, sem correção, o automático. */
  compras: number; comprasAuto: number; precoCompra: number; precoAnterior: number; variacao: number | null;
};
type Ver = "todos" | "comprar" | "fora";
const DIA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const diaDe = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const outra = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const qtd = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const campoQtd = (n: number) => (n ? String(n).replace(".", ",") : "");
const semAcento = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const GRADE = "grid items-center gap-x-3 gap-y-2 grid-cols-3 @[820px]:grid-cols-[44px_minmax(0,1fr)_84px_132px_84px_118px_112px]";

/** Campo que grava ao sair dele. Só grava o que mudou e o que dá para entender. */
function CampoQueGrava({ rotulo, valor, vazio, ler, aoMudar, salvar, claro = false }: {
  rotulo: string; valor: string; vazio: string; ler: (t: string) => number | null; aoMudar: (t: string) => void;
  salvar: (n: number | null) => Promise<{ ok: boolean }>; claro?: boolean;
}) {
  const [salvo, setSalvo] = useState(valor);
  const [erro, setErro] = useState("");
  async function sair() {
    if (valor.trim() === salvo.trim()) { setErro(""); return; }
    const n = valor.trim() ? ler(valor) : null;
    if (valor.trim() && (n === null || n < 0)) { setErro("Não entendi"); return; }
    if (await gravar(() => salvar(n))) { setSalvo(valor); setErro(""); } else setErro("Não gravou");
  }
  return (
    <span className="block min-w-0">
      <input inputMode="decimal" aria-label={rotulo} aria-invalid={!!erro} value={valor} placeholder={vazio} onChange={(e) => aoMudar(e.target.value)} onBlur={sair}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} className={`campo w-full !px-2.5 text-right font-numero ${erro ? "!border-urgente-texto" : claro ? "!border-primaria !bg-destaque" : ""}`} />
      {erro && <span role="alert" className="mt-0.5 block text-right text-[13px] font-semibold text-urgente-texto">{erro}</span>}
    </span>
  );
}

function Meta({ meta, ir }: { meta: number; ir: (m: number) => void }) {
  const [aberto, setAberto] = useState(false), [texto, setTexto] = useState(campoDinheiro(Math.round(meta * 1000) / 10));
  const nova = fracaoDaMeta(texto);
  if (!aberto) return <button type="button" onClick={() => setAberto(true)} className="btn-foco">Mudar a meta</button>;
  return (
    <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (nova) { setAberto(false); ir(nova); } }}>
      <label className="text-[14px]">Meta (%)<input autoFocus inputMode="decimal" value={texto} onChange={(e) => setTexto(e.target.value)} className="campo mt-1 block w-24 text-right font-numero" /></label>
      <button disabled={!nova} className="btn-foco disabled:opacity-50">Usar</button>
    </form>
  );
}

export function CmvTela({ rows, semana, eiId, efId, origem, emAndamento, fatAuto, fatManual, dias, meta }: {
  rows: CmvRow[]; semana: { de: string; ate: string; atual: string }; eiId: string; efId: string;
  origem: { inicial: string; final: string; compras: string };
  /** Sem contagem final ainda: o CMV não fecha, mostra compras e faturamento até agora. */
  emAndamento: boolean;
  /** Faturamento por "AAAA-MM-DD|dia" e "|noite": da planilha ou do caixa, e o digitado. */
  fatAuto: Record<string, number>; fatManual: Record<string, number>;
  dias: string[]; meta: number;
}) {
  const router = useRouter();
  const inicial = (f: (r: CmvRow) => string) => Object.fromEntries(rows.map((r) => [r.produtoId, f(r)]));
  const [ei, setEi] = useState(() => inicial((r) => campoQtd(r.eiQtd)));
  const [ef, setEf] = useState(() => inicial((r) => campoQtd(r.efQtd)));
  const [compras, setCompras] = useState(() => inicial((r) => campoDinheiro(r.compras || null)));
  const [entra, setEntra] = useState<Record<string, boolean>>(() => Object.fromEntries(rows.map((r) => [r.produtoId, r.entra])));
  const [fat, setFat] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(fatManual).map(([k, v]) => [k, campoDinheiro(v || null)])));
  const [voltou, setVoltou] = useState<Record<string, number>>({});
  const [busca, setBusca] = useState(""), [ver, setVer] = useState<Ver>("todos");
  const [abertas, setAbertas] = useState<Record<string, boolean>>({});

  const dentro = rows.filter((r) => entra[r.produtoId]), fora = rows.filter((r) => !entra[r.produtoId]);
  const gasto = (r: CmvRow) => consumo(r.custo, ei[r.produtoId], compras[r.produtoId], ef[r.produtoId]);
  const soma = (l: CmvRow[], f: (r: CmvRow) => number) => l.reduce((s, r) => s + f(r), 0);
  const emEstoque = (r: CmvRow, q: Record<string, string>) => (lerQuantidade(q[r.produtoId]) ?? 0) * r.custo;
  const total = { inicial: soma(dentro, (r) => emEstoque(r, ei)), compras: soma(dentro, (r) => dinheiroOuZero(compras[r.produtoId])), final: soma(dentro, (r) => emEstoque(r, ef)), cmv: soma(dentro, gasto) };
  const faturou = faturamentoDaSemana(fatAuto, fat), conta = emAndamento ? total.compras : total.cmv, parte = fracao(conta, faturou), passou = conta - meta * faturou;

  // Falta comprar: pela contagem final; com a semana em andamento, pela última que existe.
  const falta = (r: CmvRow) => (r.nivel > 0 ? Math.max(0, Math.round((r.nivel - (lerQuantidade((emAndamento ? ei : ef)[r.produtoId]) ?? 0)) * 1000) / 1000) : 0);
  const comprar = dentro.filter((r) => falta(r) > 0);
  const q = semAcento(busca.trim()), acha = (r: CmvRow) => !q || semAcento(`${r.nome} ${r.grupo}`).includes(q);
  const vistas = (ver === "comprar" ? comprar : ver === "fora" ? fora : dentro).filter(acha);
  const grupos = useMemo(() => {
    const m = new Map<string, { chave: string; nome: string; categoriaId: string | null; todos: CmvRow[] }>();
    for (const r of rows) { const k = r.categoriaId ?? "sem"; const g = m.get(k) ?? { chave: k, nome: r.grupo, categoriaId: r.categoriaId, todos: [] }; g.todos.push(r); m.set(k, g); }
    return [...m.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [rows]);
  const comItens = grupos.map((g) => ({ ...g, itens: vistas.filter((r) => (r.categoriaId ?? "sem") === g.chave) })).filter((g) => g.itens.length);
  const abreTudo = !!q || ver !== "todos", estaAberta = (k: string, i: number) => abreTudo || (abertas[k] ?? i === 0);

  const link = (de: string, m = meta) => `/financeiro/cmv?di=${de}&meta=${campoDinheiro(Math.round(m * 1000) / 10)}`;
  async function marcaProduto(r: CmvRow, sim: boolean) {
    if (await gravar(() => definirEntraCmvProduto(r.produtoId, sim))) setEntra((s) => ({ ...s, [r.produtoId]: sim }));
  }
  async function marcaCategoria(g: (typeof grupos)[number], sim: boolean) {
    const mudam = g.todos.filter((r) => entra[r.produtoId] !== sim).length, prod = mudam === 1 ? "1 produto" : `${mudam} produtos`;
    if (!(await confirmar(sim ? `Pôr ${g.nome} inteira no CMV?` : `Tirar ${g.nome} inteira do CMV?`, { detalhe: sim ? `Entra na conta: ${prod}.` : `Sai da conta: ${prod}. Dá para trazer de volta em Fora do CMV.`, okTexto: sim ? "Pôr no CMV" : "Tirar do CMV" }))) return;
    if (await gravar(() => definirEntraCmvCategoria(g.categoriaId, sim))) setEntra((s) => ({ ...s, ...Object.fromEntries(g.todos.map((r) => [r.produtoId, sim])) }));
  }
  const corrigida = (r: CmvRow) => Math.abs(dinheiroOuZero(compras[r.produtoId]) - r.comprasAuto) >= 0.005;
  /** Em branco ou igual ao automático: tira a correção. */
  const salvaCompra = (r: CmvRow) => (n: number | null) => salvarComprasManual(efId, r.produtoId, n === null || Math.abs(n - r.comprasAuto) < 0.005 ? null : n);
  async function voltaAuto(r: CmvRow) {
    if (!(await gravar(() => salvarComprasManual(efId, r.produtoId, null)))) return;
    setCompras((s) => ({ ...s, [r.produtoId]: campoDinheiro(r.comprasAuto || null) }));
    setVoltou((s) => ({ ...s, [r.produtoId]: (s[r.produtoId] ?? 0) + 1 })); // campo novo: esquece o valor antigo
  }

  const subiram = rows.filter((r) => (r.variacao ?? 0) > 0.005).sort((a, b) => (b.variacao ?? 0) - (a.variacao ?? 0)).slice(0, 6);
  const turnos = dias.map((d) => { const s = diaDe(d); const tem = (t: string) => !!fatAuto[`${d}|${t}`] || !!fat[`${d}|${t}`]; return { d, dia: (s >= 1 && s <= 6) || tem("dia"), noite: s === 5 || s === 6 || tem("noite") }; }).filter((x) => x.dia || x.noite);
  const parcela = (nome: string, valor: string, sobre: string) => <div className="min-w-0"><p className="text-[13.5px] text-texto-suave">{nome}</p><p className="whitespace-nowrap font-numero text-[22px] font-bold leading-tight text-texto max-sm:text-lg">{valor}</p><p className="text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{sobre}</p></div>;
  const sinal = (s: string) => <span aria-hidden className="font-numero text-[22px] font-bold text-texto-fraco max-sm:hidden">{s}</span>;
  const campoTurno = (d: string, t: "dia" | "noite") => {
    const k = `${d}|${t}`;
    return <CampoQueGrava rotulo={`${DIA[diaDe(d)]}, ${t === "dia" ? "almoço" : "noite"}`} valor={fat[k] ?? ""} vazio={fatAuto[k] ? fatAuto[k].toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "0,00"} ler={lerDinheiro} claro={!!(fat[k] ?? "").trim()} aoMudar={(v) => setFat((s) => ({ ...s, [k]: v }))} salvar={(n) => salvarFaturamentoDia(d, t, n ?? 0)} />;
  };

  return (
    <div className="pagina">
      <Topo titulo="CMV" sobre={emAndamento ? "Semana em andamento" : "Semana fechada"}>
        <Setas de="Semana" anterior={link(outra(semana.de, -7))} proximo={semana.de < semana.atual ? link(outra(semana.de, 7)) : null}>{semanaEmTexto(semana.de, semana.ate)}</Setas>
        {semana.de !== semana.atual && <Link href={link(semana.atual)} className="btn-mini">Semana atual</Link>}
        <input type="date" aria-label="Ir para a semana deste dia" title="Ir para a semana deste dia" value={semana.de} max={outra(semana.atual, 6)} onChange={(e) => { if (/^20\d{2}-\d{2}-\d{2}$/.test(e.target.value)) router.push(link(e.target.value)); }} className="campo" />
        <Explicacao botao="Como é feita a conta" className="btn-mini">
          <p><b>Consumo</b> é o estoque inicial, mais as compras, menos o estoque final. O estoque vale a quantidade contada vezes o preço de referência do produto.</p>
          <p><b>A semana</b> vai de segunda a domingo. A contagem da segunda é o inicial; a da segunda seguinte (ou a do sábado, nas bebidas) é o final. Enquanto ela não for finalizada, a semana fica em andamento.</p>
          <p><b>Compras</b> são as notas pela data de emissão, mais os pedidos conferidos que ainda não têm nota. Dá para corrigir à mão depois da contagem final: o campo fica laranja.</p>
          <p><b>Inicial e final</b> também se corrigem aqui, e mudam a contagem.</p>
          <p><b>Falta</b> compara o que foi contado com o estoque ideal do produto (ou o mínimo, se não tiver ideal).</p>
        </Explicacao>
      </Topo>

      <div className="grid items-start gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-label="A conta da semana" className="cartao grid grid-cols-2 gap-4 px-5 py-4 sm:flex sm:flex-wrap sm:items-center sm:justify-between min-[1200px]:col-span-2">
          {parcela("Estoque inicial", moedaBR(total.inicial), origem.inicial || "Sem contagem no começo")}{sinal("+")}
          {parcela(emAndamento ? "Compras até agora" : "Compras", moedaBR(total.compras), origem.compras || "Nenhuma nota")}{sinal("−")}
          {emAndamento ? parcela("Estoque final", "Falta contar", "Fecha com a próxima contagem") : parcela("Estoque final", moedaBR(total.final), origem.final)}{sinal("=")}
          {emAndamento ? parcela("Consumo da semana", "—", "Depois da contagem") : parcela("Consumo da semana", comSinal(total.cmv), faturou > 0 ? `${porcento(parte)} do faturamento` : "Sem faturamento")}
        </section>

        <section aria-label="Produtos" className="cartao @container overflow-hidden max-[1199px]:order-3">
          <div className="flex flex-wrap items-center gap-3 p-4 pb-3">
            <input type="search" aria-label="Buscar produto" placeholder="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} className="campo min-w-0 flex-1 basis-44" />
            <Filtros rotulo="Mostrar">
              <Filtro ativo={ver === "todos"} contador={dentro.length} aoClicar={() => setVer("todos")}>No CMV</Filtro>
              <Filtro ativo={ver === "comprar"} contador={comprar.length} aoClicar={() => setVer("comprar")}>Comprar</Filtro>
              <Filtro ativo={ver === "fora"} contador={fora.length} aoClicar={() => setVer("fora")}>Fora do CMV</Filtro>
            </Filtros>
          </div>
          {ver !== "fora" && <div aria-hidden className={`${GRADE} rotulo hidden px-4 pb-2.5 @[820px]:grid`}><span /><span>Produto</span><span className="text-right">Inicial</span><span className="text-right">Compras (R$)</span><span className="text-right">Final</span><span className="text-right">Consumo</span><span className="text-right">Estoque</span></div>}
          {comItens.length === 0 && <p className="border-t border-borda px-5 py-10 text-center text-texto-suave">{q ? "Nenhum produto com esse nome." : ver === "comprar" ? "Nada abaixo do estoque ideal." : ver === "fora" ? "Todos os produtos entram no CMV." : "Nenhum produto entra no CMV."}</p>}
          {comItens.map((g, i) => {
            const aberta = estaAberta(g.chave, i), tira = g.todos.filter((r) => !entra[r.produtoId]).length, n = g.itens.length;
            return (
              <section key={g.chave} aria-label={g.nome}>
                <div className="flex min-h-[54px] items-center gap-3 border-t border-borda bg-superficie-suave px-4">
                  {ver !== "comprar" && <label className="-ml-2 flex size-11 shrink-0 cursor-pointer items-center justify-center"><input type="checkbox" aria-label={`${g.nome} inteira no CMV`} checked={!tira} ref={(e) => { if (e) e.indeterminate = tira > 0 && tira < g.todos.length; }} onChange={() => marcaCategoria(g, tira > 0)} className="size-5 accent-primaria" /></label>}
                  <h2 className="min-w-0 flex-1"><button type="button" aria-expanded={aberta} disabled={abreTudo} onClick={() => setAbertas({ ...abertas, [g.chave]: !aberta })} className="flex min-h-11 w-full flex-wrap items-center gap-x-2 text-left text-[15.5px] font-semibold text-texto"><Icone nome="seguir" tamanho={16} className={`shrink-0 text-texto-fraco transition-transform ${aberta ? "rotate-90" : ""}`} />{g.nome}<span className="text-[13.5px] font-normal text-texto-suave">{n} {n === 1 ? "produto" : "produtos"}{ver === "todos" && tira ? `, ${tira} fora` : ""}</span></button></h2>
                  {ver !== "fora" && <b className="shrink-0 font-numero text-[15.5px] font-semibold text-texto">{moedaBR(soma(g.itens, emAndamento ? (r) => dinheiroOuZero(compras[r.produtoId]) : gasto))}</b>}
                </div>
                {aberta && ver === "fora" && (
                  <ul>{g.itens.map((r) => <li key={r.produtoId} className="flex min-h-[56px] items-center justify-between gap-3 border-t border-borda px-4 py-1.5"><span className="min-w-0 text-[15px] text-texto [overflow-wrap:anywhere]">{r.nome}</span><BotaoAcao aoClicar={() => marcaProduto(r, true)} aria-label={`Pôr ${r.nome} no CMV`} className="btn-mini shrink-0">Pôr no CMV</BotaoAcao></li>)}</ul>
                )}
                {aberta && ver !== "fora" && (
                  <ul>
                    {g.itens.map((r) => {
                      const id = r.produtoId, v = r.variacao ?? 0, f = falta(r), mudouPreco = Math.abs(v) > 0.005, manual = !emAndamento && corrigida(r);
                      return (
                        <li key={id} className={`${GRADE} border-t border-borda px-4 py-2.5`}>
                          <label className="-ml-2 flex size-11 cursor-pointer items-center justify-center @max-[820px]:hidden"><input type="checkbox" aria-label={`${r.nome} entra no CMV`} checked onChange={() => marcaProduto(r, false)} className="size-5 accent-primaria" /></label>
                          <span className="min-w-0 @max-[820px]:col-span-2">
                            <b className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{r.nome}</b>
                            <span className="block text-[13.5px] text-texto-suave">{r.custo > 0 ? `${moedaBR(r.custo)}/${r.unidade}` : `Sem preço, por ${r.unidade}`}{mudouPreco && <>, <b title={`De ${moedaBR(r.precoAnterior)} para ${moedaBR(r.precoCompra)}`} className={v > 0 ? "text-urgente-texto" : "text-ok-texto"}>{v > 0 ? "+" : "−"}{Math.abs(Math.round(v * 100))}%</b></>}</span>
                          </span>
                          <span className="text-right @[820px]:hidden"><b className="font-numero text-[15.5px] font-semibold text-texto">{emAndamento ? "" : comSinal(gasto(r))}</b><button type="button" onClick={() => marcaProduto(r, false)} className="btn-mini ml-auto mt-1 block !px-2.5">Tirar do CMV</button></span>
                          <span className="min-w-0"><span className="mb-1 block text-[13px] text-texto-suave @[820px]:hidden">Inicial</span>
                            {eiId ? <CampoQueGrava rotulo={`Estoque inicial de ${r.nome}`} valor={ei[id]} vazio="0" ler={lerQuantidade} aoMudar={(t) => setEi((s) => ({ ...s, [id]: t }))} salvar={(n) => salvarContagemItem(eiId, id, n ?? 0)} /> : <span className="block text-right text-texto-fraco">—</span>}</span>
                          <span className="min-w-0"><span className="mb-1 block text-[13px] text-texto-suave @[820px]:hidden">Compras (R$)</span>
                            {emAndamento ? <span className="flex min-h-11 items-center justify-end font-numero text-[15px] text-texto">{r.comprasAuto ? moedaBR(r.comprasAuto) : <span className="text-texto-fraco">—</span>}</span>
                              : <CampoQueGrava key={voltou[id] ?? 0} rotulo={`Compras de ${r.nome}`} valor={compras[id]} vazio="0,00" ler={lerDinheiro} claro={manual} aoMudar={(t) => setCompras((s) => ({ ...s, [id]: t }))} salvar={salvaCompra(r)} />}</span>
                          <span className="min-w-0"><span className="mb-1 block text-[13px] text-texto-suave @[820px]:hidden">Final</span>
                            {emAndamento ? <span className="flex min-h-11 items-center justify-end text-[14px] text-texto-fraco">Falta contar</span> : <CampoQueGrava rotulo={`Estoque final de ${r.nome}`} valor={ef[id]} vazio="0" ler={lerQuantidade} aoMudar={(t) => setEf((s) => ({ ...s, [id]: t }))} salvar={(n) => salvarContagemItem(efId, id, n ?? 0)} />}</span>
                          <b className="text-right font-numero text-[15.5px] font-semibold text-texto @max-[820px]:hidden">{emAndamento ? <span className="text-texto-fraco">—</span> : comSinal(gasto(r))}</b>
                          <span className="text-right @max-[820px]:col-span-3 @max-[820px]:flex @max-[820px]:items-center @max-[820px]:gap-2 @max-[820px]:text-left">
                            {r.nivel <= 0 ? <span className="text-texto-fraco @max-[820px]:hidden">—</span> : <><span className={`pilula ${f ? "" : "pilula-ok"}`}>{f ? "Comprar" : "Tem"}</span><span className="block text-[13.5px] text-texto-suave @[820px]:mt-0.5">{f ? `Faltam ${qtd(f)} de ${qtd(r.nivel)}` : `Ideal ${qtd(r.nivel)}`}</span></>}
                          </span>
                          {manual && <span className="col-span-3 text-right @[820px]:col-span-full"><BotaoAcao aoClicar={() => voltaAuto(r)} aria-label={`Voltar as compras de ${r.nome} para ${moedaBR(r.comprasAuto)}`} className="btn-mini">Voltar compras para {moedaBR(r.comprasAuto)}</BotaoAcao></span>}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </section>

        <div className="flex flex-col gap-4 max-[1199px]:contents">
          <Foco className="max-[1199px]:order-first" nome={emAndamento ? "Compras sobre o faturamento" : "CMV da semana"} valor={faturou > 0 ? porcento(parte) : "Sem faturamento"}
            sobre={<>Meta de {porcento(meta)}.{faturou > 0 && Math.abs(passou) >= 0.005 && <> {passou > 0 ? "Passou" : "Sobram"} {moedaBR(Math.abs(passou))} em {moedaBR(faturou)} de faturamento.</>}{emAndamento && " Ainda não é o CMV: falta contar o estoque final."}</>}>
            <Meta meta={meta} ir={(m) => router.push(link(semana.de, m))} />
          </Foco>
          <Cartao titulo="Faturamento" className="max-[1199px]:order-4" direita={<b className="font-numero text-[18px] font-bold text-texto">{moedaBR(faturou)}</b>}>
            <div className="grid grid-cols-[40px_minmax(0,1fr)_minmax(0,1fr)] items-start gap-x-2.5 gap-y-2 border-t border-borda px-5 py-3.5">
              <span /><span className="text-right text-[13.5px] text-texto-suave">Almoço</span><span className="text-right text-[13.5px] text-texto-suave">Noite</span>
              {turnos.map((x) => <div key={x.d} className="contents"><b title={x.d.split("-").reverse().join("/")} className="flex h-11 items-center text-[14.5px] font-semibold text-texto">{DIA[diaDe(x.d)]}</b>{x.dia ? campoTurno(x.d, "dia") : <span />}{x.noite ? campoTurno(x.d, "noite") : <span />}</div>)}
            </div>
            <p className="border-t border-borda px-5 py-3 text-[13.5px] text-texto-suave">O número claro vem do caixa ou da planilha. Digite por cima só para corrigir; apagando, ele volta.</p>
          </Cartao>
          {subiram.length > 0 && (
            <Cartao titulo="Subiram de preço" className="max-[1199px]:order-5">
              <ul>{subiram.map((r) => <li key={r.produtoId} className="flex min-h-[50px] items-center justify-between gap-3 border-t border-borda px-5 py-2"><span className="min-w-0 text-[15px] text-texto [overflow-wrap:anywhere]">{r.nome}<span className="block text-[13.5px] text-texto-suave">{moedaBR(r.precoAnterior)} na semana anterior</span></span><span className="shrink-0 text-right font-numero text-[15px] font-semibold text-texto">{moedaBR(r.precoCompra)}<span className="block text-[13.5px] text-urgente-texto">+{Math.round((r.variacao ?? 0) * 100)}%</span></span></li>)}</ul>
            </Cartao>
          )}
        </div>
      </div>
    </div>
  );
}
