import Link from "next/link";
import { Icone } from "@/components/icone";
import { createClient } from "@/lib/supabase/server";
import { listarModelosCompletos } from "@/lib/whatsapp";
import { NovaCampanha } from "./nova-client";
import { hojeSP } from "@/lib/etiqueta-vencimentos";

export const metadata = { title: "Nova campanha · Delivery" };
export const dynamic = "force-dynamic";

export default async function NovaCampanhaPage() {
  const supabase = await createClient();
  const [mods, { data: cupRows }, { data: cfg }] = await Promise.all([
    listarModelosCompletos(),
    supabase.from("cupons").select("codigo, validade, max_usos, usos").eq("ativo", true).order("codigo"),
    supabase.from("wpp_config").select("limite_dia, preco_marketing, preco_utilidade").maybeSingle(),
  ]);
  const c = cfg as { limite_dia: number; preco_marketing: number | null; preco_utilidade: number | null } | null;
  // Cupom vencido ou esgotado não entra na lista: a mensagem sairia com um
  // código que o cliente não consegue usar (aconteceu em 12/12/2026).
  const hoje = hojeSP();
  const todosCupons = (cupRows as { codigo: string; validade: string | null; max_usos: number | null; usos: number }[] | null) ?? [];
  const semUso = (x: (typeof todosCupons)[number]) => (x.validade != null && x.validade < hoje) || (x.max_usos != null && x.usos >= x.max_usos);
  const foraDaLista = todosCupons.filter(semUso).map((x) => x.codigo);
  return (
    <div className="pagina">
      <Link href="/delivery/campanhas" className="btn-mini">← Voltar pras campanhas</Link>
      <h1 className="mb-4 mt-2 flex items-center gap-2 titulo-pagina"><Icone nome="megafone" tamanho={19} /> Nova campanha</h1>
      {!mods.ok && <p className="mb-3 rounded-controle bg-urgente-fundo px-3 py-2 text-sm text-urgente-texto">Não consegui ler os modelos na Meta: {mods.erro}</p>}
      {foraDaLista.length > 0 && (
        <p className="mb-3 rounded-controle bg-superficie-suave px-3 py-2 text-sm text-texto-suave">
          {foraDaLista.length === 1 ? "O cupom" : "Os cupons"} <b className="text-texto">{foraDaLista.join(", ")}</b> {foraDaLista.length === 1 ? "não aparece" : "não aparecem"} na lista porque {foraDaLista.length === 1 ? "está vencido ou esgotado" : "estão vencidos ou esgotados"}. Pra usar, mude a data em <Link href="/delivery/cupons" className="link">Cupons</Link>.
        </p>
      )}
      <NovaCampanha
        modelos={mods.ok ? mods.modelos : []}
        cupons={todosCupons.filter((x) => !semUso(x)).map((x) => x.codigo)}
        limiteDia={c?.limite_dia ?? 250}
        precoMarketing={c?.preco_marketing != null ? Number(c.preco_marketing) : null}
        precoUtilidade={c?.preco_utilidade != null ? Number(c.preco_utilidade) : null}
      />
    </div>
  );
}
