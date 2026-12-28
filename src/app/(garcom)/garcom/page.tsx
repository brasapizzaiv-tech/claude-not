import { redirect } from "next/navigation";
import { sessaoGarcom, destinoSemSessaoGarcom } from "@/lib/garcom-auth";
import { lerMesasPuladas, numerosDasMesas } from "@/lib/mesas";
import { buscarPorLotesOuErro, buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import type { ComandaDaMesa } from "@/lib/garcom-mesas";
import { MesasGarcom } from "./mesas";

type Aberta = {
  id: string; numero: number; mesa: string | null; cartao: string | null;
  aberta_em: string | null; conta_pedida_em: string | null; atencao_mesa: string | null;
};
// (fora do componente por causa da regra de pureza do React)
const relogio = () => Date.now();

export default async function GarcomPage() {
  const sessao = await sessaoGarcom();
  if (!sessao) redirect(await destinoSemSessaoGarcom());
  const supabase = sessao.db;
  const [todas, { data: cfgRows }] = await Promise.all([
    buscarTodasOuErro<Aberta>((de, ate) => supabase
      .from("pdv_comandas")
      .select("id, numero, mesa, cartao, aberta_em, conta_pedida_em, atencao_mesa")
      .eq("status", "aberta").order("numero").order("id").range(de, ate)),
    supabase.from("pdv_config").select("chave, valor").in("chave", ["qtd_mesas", "mesas_puladas"]).then(conferir),
  ]);
  // Comanda do delivery não é do salão (tem o painel dela).
  const doDelivery = new Set((await buscarPorLotesOuErro<{ comanda_id: string }>(todas.map((c) => c.id), (lote) =>
    supabase.from("delivery_pedidos").select("comanda_id").in("comanda_id", lote))).map((d) => d.comanda_id));

  const porMesa = new Map<string, ComandaDaMesa[]>();
  for (const c of todas) {
    if (doDelivery.has(c.id)) continue;
    const nome = c.mesa || "Balcão";
    porMesa.set(nome, [...(porMesa.get(nome) ?? []), { id: c.id, numero: c.numero, cartao: c.cartao, abertaEm: c.aberta_em, conta: !!c.conta_pedida_em, atencao: !!c.atencao_mesa }]);
  }
  const cfg = new Map((cfgRows ?? []).map((r) => [r.chave as string, r.valor as string]));
  const nomes = [...numerosDasMesas(Number(cfg.get("qtd_mesas") || 40), lerMesasPuladas(cfg.get("mesas_puladas"))).map((n) => `Mesa ${n}`), "Balcão", "Balança"];
  // Mesa fora da lista (a quantidade diminuiu) não some enquanto tem comanda.
  for (const nome of porMesa.keys()) if (!nomes.includes(nome)) nomes.push(nome);

  return (
    <MesasGarcom
      mesas={nomes.map((nome) => ({ nome, comandas: porMesa.get(nome) ?? [] }))}
      agoraServidor={relogio()}
      nome={sessao.viaColab ? sessao.nome : null}
      voltarPara={sessao.viaColab && !sessao.avulso && sessao.token ? `/eu/${sessao.token}` : null}
    />
  );
}
