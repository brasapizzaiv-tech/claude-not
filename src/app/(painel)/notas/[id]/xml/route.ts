import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";
import { chaveDoXml, nomeDoArquivoXml } from "@/lib/nfe-espelho";

// Baixa o arquivo XML da nota de compra, como chegou (nota_xml, 0365).
// Quem enxerga a nota baixa o arquivo: a permissão da tela e a regra do banco
// (a mesma de notas_fiscais) valem as duas.
const texto = (msg: string, status: number) =>
  new Response(msg, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    await exigirAcesso(["/notas", "/financeiro/contas", "/conferencia"]);
  } catch (e) {
    return texto(e instanceof Error ? e.message : "Sem permissão.", 403);
  }
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return texto("Nota não encontrada.", 404);

  const supabase = await createClient();
  const { data } = await supabase.from("nota_xml").select("xml").eq("nota_id", id).maybeSingle();
  const xml = (data as { xml: string } | null)?.xml ?? "";
  if (!xml) return texto("Esta nota não tem o arquivo XML guardado.", 404);

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      // Sempre como arquivo: o conteúdo veio de fora e nunca abre como página.
      "Content-Disposition": `attachment; filename="${nomeDoArquivoXml(chaveDoXml(xml))}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
