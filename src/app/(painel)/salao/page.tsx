import { createClient } from "@/lib/supabase/server";
import { buscarPorLotesOuErro, buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import { MesasGrid, type Mesa, type ComandaMini } from "./mesas";
import { lerMesasPuladas, numerosDasMesas } from "@/lib/mesas";

type Aberta = {
  id: string; numero: number; mesa: string | null; valor_buffet: number; aberta_em: string | null;
  conta_pedida_em: string | null; conta_pedida_por: string | null; obs_mesa: string | null; atencao_mesa: string | null;
};
// (fora do componente por causa da regra de pureza do React)
const relogio = () => Date.now();

export default async function SalaoPage() {
  const supabase = await createClient();
  const [todasAbertas, { data: cfgRows }] = await Promise.all([
    buscarTodasOuErro<Aberta>((de, ate) => supabase
      .from("pdv_comandas")
      .select("id, numero, mesa, valor_buffet, aberta_em, conta_pedida_em, conta_pedida_por, obs_mesa, atencao_mesa")
      .eq("status", "aberta")
      .order("numero", { ascending: true })
      .order("id")
      .range(de, ate)),
    supabase.from("pdv_config").select("chave, valor").then(conferir),
  ]);

  const cfg: Record<string, string> = {};
  for (const r of cfgRows ?? []) cfg[r.chave] = r.valor;
  const qtdMesas = Number(cfg.qtd_mesas || 40);

  // Comandas de delivery têm painel próprio (/delivery) — não entram no salão.
  let comandas = todasAbertas;
  if (todasAbertas.length) {
    const dels = await buscarPorLotesOuErro<{ comanda_id: string }>(todasAbertas.map((c) => c.id), (lote) =>
      supabase.from("delivery_pedidos").select("comanda_id").in("comanda_id", lote));
    const delIds = new Set(dels.map((d) => d.comanda_id));
    if (delIds.size) comandas = todasAbertas.filter((c) => !delIds.has(c.id));
  }

  // soma dos itens por comanda
  const ids = comandas.map((c) => c.id);
  const totItens = new Map<string, number>();
  // Lotes pequenos: em dia cheio são centenas de comandas e o banco corta a
  // resposta em 1000 linhas (os totais sairiam menores, sem aviso).
  const itens = await buscarPorLotesOuErro<{ comanda_id: string; qtd: number; preco_unit: number }>(ids, (lote) =>
    supabase.from("pdv_comanda_itens").select("comanda_id, qtd, preco_unit").in("comanda_id", lote), 25);
  for (const it of itens) {
    const v = Number(it.qtd) * Number(it.preco_unit);
    totItens.set(it.comanda_id, (totItens.get(it.comanda_id) || 0) + v);
  }

  // agrupa comandas abertas por mesa
  const porMesa = new Map<string, ComandaMini[]>();
  for (const c of comandas) {
    const nome = c.mesa || "Balcão";
    const total = Number(c.valor_buffet) + (totItens.get(c.id) || 0);
    porMesa.set(nome, [
      ...(porMesa.get(nome) ?? []),
      { id: c.id, numero: c.numero, total, contaPedida: !!c.conta_pedida_em, contaPor: c.conta_pedida_por ?? null, abertaEm: c.aberta_em, obs: c.obs_mesa, atencao: c.atencao_mesa },
    ]);
  }

  // monta a lista fixa de mesas: Balcão, Mesa 1..N, Balança
  const nomes: { nome: string; tipo: Mesa["tipo"] }[] = [
    { nome: "Balcão", tipo: "balcao" },
    ...numerosDasMesas(qtdMesas, lerMesasPuladas(cfg.mesas_puladas)).map((n) => ({
      nome: `Mesa ${n}`,
      tipo: "mesa" as const,
    })),
    { nome: "Balança", tipo: "balanca" },
  ];
  const mesas: Mesa[] = nomes.map((m) => ({
    ...m,
    comandas: porMesa.get(m.nome) ?? [],
  }));

  // comandas de mesas fora da lista (ex.: a mesa foi reduzida) — não somem
  for (const [nome, cs] of porMesa) {
    if (!mesas.some((m) => m.nome === nome)) {
      mesas.push({ nome, tipo: "mesa", comandas: cs });
    }
  }

  const nOcupadas = mesas.filter((m) => m.comandas.length > 0).length;
  const nConta = mesas.filter((m) => m.comandas.some((c) => c.contaPedida)).length;
  const nAtencao = mesas.filter((m) => m.comandas.some((c) => c.atencao)).length;
  return (
    <div className="pagina">
      <p className="rotulo">Operação</p>
      <h1 className="mb-4 mt-1 flex flex-wrap items-center gap-3 titulo-pagina">
        Mesas e comandas
        <span className="pilula">{nOcupadas} {nOcupadas === 1 ? "ocupada" : "ocupadas"}</span>
        {nConta > 0 && <span className="pilula pilula-urgente">{nConta} {nConta === 1 ? "pediu" : "pediram"} a conta</span>}
        {nAtencao > 0 && <span className="pilula pilula-urgente-solido">{nAtencao} com atenção</span>}
      </h1>
      <MesasGrid mesas={mesas} agoraServidor={relogio()} />
    </div>
  );
}
