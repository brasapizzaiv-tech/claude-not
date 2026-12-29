import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { conferir } from "@/lib/supabase/todas";
import { situacaoDoCupom, type Cupom } from "@/lib/cupons-tela";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { listarModelosCompletos } from "@/lib/whatsapp";
import { NovaCampanha } from "./nova-client";

export const metadata = { title: "Nova campanha · Delivery" };
export const dynamic = "force-dynamic";

export default async function NovaCampanhaPage() {
  const supabase = await createClient();
  const [mods, { data: cupRows }, { data: cfg }] = await Promise.all([
    listarModelosCompletos(),
    supabase.from("cupons").select("id, codigo, tipo, valor, minimo, validade, max_usos, usos, ativo, uma_vez_por_cliente").eq("ativo", true).order("codigo").then(conferir),
    supabase.from("wpp_config").select("limite_dia, preco_marketing, preco_utilidade").maybeSingle().then(conferir),
  ]);
  const c = cfg as { limite_dia: number; preco_marketing: number | null; preco_utilidade: number | null } | null;
  // Cupom vencido ou esgotado não entra na lista: a mensagem sairia com um
  // código que o cliente não consegue usar (aconteceu em 12/12/2026).
  const hoje = hojeSP(), cupons = (cupRows as Cupom[] | null) ?? [], fora = cupons.filter((x) => situacaoDoCupom(x, hoje) !== "valendo").map((x) => x.codigo), um = fora.length === 1;
  return (
    <NovaCampanha
      modelos={mods.ok ? mods.modelos : []}
      cupons={cupons.filter((x) => !fora.includes(x.codigo))}
      hoje={hoje}
      limiteDia={c?.limite_dia ?? 250}
      precoMarketing={c?.preco_marketing != null ? Number(c.preco_marketing) : null}
      precoUtilidade={c?.preco_utilidade != null ? Number(c.preco_utilidade) : null}
      avisoModelos={mods.ok ? null : <p role="alert" className="mb-4 rounded-controle bg-urgente-fundo px-3.5 py-3 text-[14.5px] text-urgente-texto">Não consegui ler os modelos na Meta: {mods.erro}</p>}
      avisoCupons={fora.length > 0 && <p className="text-[13.5px] text-texto-suave">{um ? "O cupom" : "Os cupons"} <b className="text-texto">{fora.join(", ")}</b> {um ? "não aparece" : "não aparecem"} porque {um ? "venceu ou esgotou" : "venceram ou esgotaram"}. Para usar, mude em <Link href="/delivery/cupons" className="link">Cupons</Link>.</p>}
    />
  );
}
