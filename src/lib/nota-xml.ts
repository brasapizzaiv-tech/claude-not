import type { SupabaseClient } from "@supabase/supabase-js";
import { xmlGuardavel } from "@/lib/nfe-espelho";

// Guarda o arquivo XML da nota de compra (nota_xml, migration 0365), para a
// tela da nota oferecer "Baixar XML" e "Ver e imprimir a nota".
//
// Regras:
//  - um arquivo por nota; se já tem, não troca (o primeiro que chegou fica);
//  - a empresa vai escrita (é a da própria nota): a busca da SEFAZ roda sem
//    ninguém logado, e ali o padrão da coluna não saberia de quem é;
//  - nunca derruba a importação: se não der para guardar, a nota entra igual e
//    só fica sem o arquivo.
export type XmlGuardado = "guardado" | "ja-tinha" | "nao";

export async function guardarXmlDaNota(
  db: SupabaseClient,
  nota: { id: string; empresa_id: string | null },
  xml: string,
): Promise<XmlGuardado> {
  try {
    if (!nota.id || !nota.empresa_id || !xmlGuardavel(xml)) return "nao";
    const { error } = await db.from("nota_xml").insert({ nota_id: nota.id, empresa_id: nota.empresa_id, xml });
    if (!error) return "guardado";
    return error.code === "23505" ? "ja-tinha" : "nao";
  } catch {
    return "nao";
  }
}
