"use client";

// Fatura do cartão: sobe o arquivo, confere as compras uma a uma e lança.
// Cada compra vira um lançamento próprio, na sua categoria — a fatura inteira
// fica amarrada como um pagamento só pra conciliação do banco.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChaveForm } from "@/components/chave";
import { Combobox } from "@/components/combobox";
import { avisar, confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { BotaoArquivo, Foco, Topo } from "@/components/financeiro-pecas";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { Cartao } from "@/components/painel-pecas";
import { Campo, Filtro, Filtros } from "@/components/pecas";
import { useSairSemSalvar } from "@/components/usar-sair-sem-salvar";
import { comSinal } from "@/lib/financeiro-tela";
import { dataBR, moedaBR } from "@/lib/format";
import { lancarFatura, lerFatura, type CompraRevisada } from "./actions";

type Cat = { id: string; nome: string; grupo: string };
type Debito = { id: string; data: string; valor: number; descricao: string | null };
type Pagamento = { vencimento: string; competencia: string; banco: string; pago: boolean; transacaoId: string };
const GRADE = "grid items-center gap-x-4 gap-y-2 grid-cols-[minmax(0,1fr)_auto] @[760px]:grid-cols-[88px_minmax(0,1.1fr)_minmax(0,1fr)_116px_44px]";
/** O mesmo estabelecimento: "MERCADO X 01" e "MERCADO X 02". */
const loja = (c: CompraRevisada) => c.descricao.slice(0, 12).toUpperCase();

export function FaturaClient({ categorias, bancos, transacoes }: { categorias: Cat[]; bancos: string[]; transacoes: Debito[] }) {
  const router = useRouter();
  const [compras, setCompras] = useState<CompraRevisada[] | null>(null);
  const [lida, setLida] = useState<{ total: number | null; ignoradas: number }>({ total: null, ignoradas: 0 });
  const [pg, setPg] = useState<Pagamento>({ vencimento: "", competencia: "", banco: bancos[0] ?? "", pago: true, transacaoId: "" });
  const [soSem, setSoSem] = useState(false);
  const muda = (p: Partial<Pagamento>) => setPg((x) => ({ ...x, ...p }));
  useSairSemSalvar(!!compras, "a fatura");

  async function ler(f: File) {
    const fd = new FormData();
    fd.set("arquivo", f);
    const r = await gravar(() => lerFatura(fd));
    if (!r) return;
    setCompras(r.compras); setSoSem(false);
    setLida({ total: r.totalFatura, ignoradas: r.ignoradas });
    if (r.vencimento) {
      // A fatura que vence neste mês costuma ser o débito do extrato.
      const mes = r.vencimento.slice(0, 7), perto = transacoes.find((t) => t.data.slice(0, 7) === mes);
      muda({ vencimento: r.vencimento, competencia: mes, transacaoId: perto?.id ?? "" });
    }
  }
  if (!compras)
    return (
      <div className="pagina">
        <Topo titulo="Fatura do cartão" sobre="Cada compra entra na sua categoria, em vez de uma linha só de cartão no DRE" />
        <div className="cartao p-10 text-center">
          <p className="mx-auto max-w-xl text-[15.5px] text-texto-suave">Baixe a fatura no aplicativo do banco, em PDF ou CSV. O sistema lista as compras, você confere a categoria de cada uma e lança tudo de uma vez.</p>
          <BotaoArquivo rotulo="Escolher o arquivo da fatura" aceita=".pdf,.csv,.txt,application/pdf,text/csv,text/plain" enviar={ler} className="btn-principal mt-5" />
          <p className="mt-4 text-[14px] text-texto-suave">Foto da fatura não dá para ler: tem que ser o arquivo do banco.</p>
        </div>
      </div>
    );

  const total = Math.round(compras.reduce((s, c) => s + c.valor, 0) * 100) / 100, sem = compras.filter((c) => !c.categoriaId).length;
  const dif = lida.total == null ? null : Math.round((lida.total - total) * 100) / 100;
  const vistas = soSem ? compras.filter((c) => !c.categoriaId) : compras;
  const opcoes = categorias.map((x) => ({ value: x.id, label: `${x.nome} (${x.grupo})` }));
  const escolher = (vale: (c: CompraRevisada) => boolean, categoriaId: string) => setCompras((l) => (l ?? []).map((c) => (vale(c) ? { ...c, categoriaId, sugerida: false } : c)));
  const iguais = (c: CompraRevisada) => (c.categoriaId ? compras.filter((x) => x.uid !== c.uid && loja(x) === loja(c) && x.categoriaId !== c.categoriaId).length : 0);

  async function trocar() {
    if (await confirmar("Trocar o arquivo?", { detalhe: "As categorias que você escolheu nesta fatura se perdem.", okTexto: "Trocar o arquivo" })) setCompras(null);
  }
  async function lancar() {
    if (!compras) return;
    const r = await gravar(() => lancarFatura({
      compras: compras.map((c) => ({ descricao: c.descricao, valor: c.valor, categoriaId: c.categoriaId!, data: c.data, parcela: c.parcela })),
      competencia: pg.competencia, vencimento: pg.vencimento, banco: pg.banco || null, pago: pg.pago, transacaoId: pg.transacaoId || null,
    }));
    if (!r) return;
    setCompras(null);
    router.refresh();
    await avisar(`${r.total} ${r.total === 1 ? "compra lançada" : "compras lançadas"}.`, "Na próxima fatura, esses estabelecimentos já vêm com a categoria.");
  }
  const debito = transacoes.find((t) => t.id === pg.transacaoId);
  const trava = !compras.length ? "Nenhuma compra na lista" : sem ? `${sem === 1 ? "Falta 1 categoria" : `Faltam ${sem} categorias`}` : !pg.competencia ? "Falta o mês no DRE" : "";

  return (
    <div className="pagina">
      <Topo titulo="Fatura do cartão" sobre="Confira a categoria de cada compra e lance tudo de uma vez"><button type="button" onClick={trocar} className="btn-secundario">Trocar o arquivo</button></Topo>
      <div className="grid items-start gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_360px]">
        <section aria-label="Compras" className="cartao @container">
          <Filtros rotulo="Mostrar" className="p-4 pb-3">
            <Filtro ativo={!soSem} contador={compras.length} aoClicar={() => setSoSem(false)}>Todas</Filtro>
            <Filtro ativo={soSem} contador={sem} urgente={sem > 0} aoClicar={() => setSoSem(true)}>Sem categoria</Filtro>
          </Filtros>
          <div aria-hidden className={`${GRADE} rotulo hidden px-4 pb-2.5 @[760px]:grid`}><span>Dia</span><span>Compra</span><span>Categoria</span><span className="text-right">Valor</span><span /></div>
          {vistas.length === 0 && <p className="border-t border-borda px-5 py-10 text-center text-texto-suave">{soSem ? "Todas as compras têm categoria." : "Nenhuma compra na lista."}</p>}
          <ul>
            {vistas.map((c) => {
              const outras = iguais(c), dia = c.data ? dataBR(c.data).slice(0, 5) : c.dataTexto;
              const sobre = [c.parcela && `Parcela ${c.parcela}`, c.sugerida && "Já veio classificada"].filter(Boolean).join(", ");
              return (
                <li key={c.uid} className={`${GRADE} border-t border-borda px-4 py-2.5`}>
                  <span className="font-numero text-[15px] text-texto-suave @max-[760px]:hidden">{dia}</span>
                  <span className="min-w-0"><b className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{c.descricao}</b><span className="block text-[13.5px] text-texto-suave"><span className="@[760px]:hidden">{dia}{sobre ? ", " : ""}</span>{sobre}</span></span>
                  <span className="min-w-0 @max-[760px]:order-last">
                    <Combobox options={opcoes} value={c.categoriaId ?? ""} onChange={(v) => escolher((x) => x.uid === c.uid, v)} placeholder={`Categoria de ${c.descricao}`} className={`campo w-full ${c.categoriaId ? "" : "!border-urgente-texto"}`} />
                    {outras > 0 && <button type="button" onClick={() => escolher((x) => loja(x) === loja(c), c.categoriaId!)} className="btn-mini mt-1.5">{outras === 1 ? "Usar na outra compra igual" : `Usar nas outras ${outras} iguais`}</button>}
                  </span>
                  <b className={`text-right font-numero text-[15.5px] font-semibold ${c.valor < 0 ? "text-ok-texto" : "text-texto"}`}>{comSinal(c.valor)}</b>
                  <button type="button" aria-label={`Tirar ${c.descricao} da lista`} title="Tirar da lista" onClick={() => setCompras((l) => (l ?? []).filter((x) => x.uid !== c.uid))} className="btn-icone justify-self-end @max-[760px]:order-last"><Icone nome="fechar" tamanho={18} /></button>
                </li>
              );
            })}
          </ul>
        </section>
        <div className="flex flex-col gap-4 max-[1199px]:contents">
          <Foco className="max-[1199px]:order-first" nome="Total da fatura" valor={comSinal(total)} sobre={<>{compras.length} {compras.length === 1 ? "compra" : "compras"}. {dif == null ? "O arquivo não traz o total para comparar." : Math.abs(dif) < 0.01 ? "Bate com o total impresso." : `A fatura diz ${moedaBR(lida.total!)}: diferença de ${moedaBR(Math.abs(dif))}.`}{lida.ignoradas > 0 && ` ${lida.ignoradas === 1 ? "1 linha não foi entendida" : `${lida.ignoradas} linhas não foram entendidas`}.`}</>}>
            {trava ? <button type="button" disabled className="btn-foco opacity-60">{trava}</button> : <BotaoAcao aoClicar={lancar} className="btn-foco">{compras.length === 1 ? "Lançar a compra" : `Lançar as ${compras.length} compras`}</BotaoAcao>}
          </Foco>
          <Cartao titulo="Pagamento">
            <div className="space-y-3 border-t border-borda px-5 py-4">
              <div className="grid gap-3 sm:max-[1199px]:grid-cols-2">
                <Campo rotulo="Mês no DRE"><input type="month" value={pg.competencia} onChange={(e) => muda({ competencia: e.target.value })} className="campo w-full" /></Campo>
                <Campo rotulo="Vencimento"><input type="date" value={pg.vencimento} onChange={(e) => muda({ vencimento: e.target.value })} className="campo w-full" /></Campo>
              </div>
              <Campo rotulo="Banco"><select value={pg.banco} onChange={(e) => muda({ banco: e.target.value })} className="campo w-full"><option value="">Sem banco</option>{bancos.map((b) => <option key={b}>{b}</option>)}</select></Campo>
              <ChaveForm rotulo="Já foi paga" ligado={pg.pago} aoMudar={(pago) => muda({ pago })} />
              {transacoes.length > 0 && <Campo rotulo="Débito no extrato" dica={debito && Math.abs(Math.abs(debito.valor) - total) >= 0.01 && Math.abs(Math.abs(debito.valor) - (lida.total ?? total)) >= 0.01 ? "O valor deste débito é diferente do total da fatura. Confira se é ele." : undefined}><select value={pg.transacaoId} onChange={(e) => muda({ transacaoId: e.target.value })} className="campo w-full"><option value="">Não conciliar agora</option>{transacoes.map((t) => <option key={t.id} value={t.id}>{dataBR(t.data)}, {moedaBR(Math.abs(t.valor))}, {(t.descricao ?? "").slice(0, 40)}</option>)}</select></Campo>}
            </div>
          </Cartao>
        </div>
      </div>
    </div>
  );
}
