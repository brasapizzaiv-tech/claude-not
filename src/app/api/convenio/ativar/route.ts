import { createAdminClient } from "@/lib/supabase/admin";
import { corsAtivacao, dominioOk } from "@/lib/ativacao-codigo";
import { registrarErro } from "@/lib/saude";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// CÓDIGO DA EMPRESA → PÁGINA DAS MARMITAS (aplicativo Motelli Marmitas, 0371).
// O aplicativo é um só para todos os convênios e só conhece este endereço, em
// motelli.com.br. O código não é senha: leva à mesma página que já é aberta
// no navegador, então não conta tentativa.
const resposta = (corpo: unknown, status = 200) => Response.json(corpo, { status, headers: corsAtivacao });

// Empresa de mentira, para as lojas revisarem o aplicativo e para mostrar a
// quem quer contratar. Nada do que se faz nela chega ao servidor.
const DEMO = { nome: "Empresa Exemplo", url: "https://www.brasarestaurante.com.br/marmitas?demo=1" };

export function OPTIONS() {
  return new Response(null, { status: 204, headers: corsAtivacao });
}

export async function POST(req: Request) {
  const corpo = (await req.json().catch(() => null)) as { codigo?: unknown } | null;
  const codigo = String(corpo?.codigo ?? "").normalize("NFD").replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 20);
  if (codigo.length < 3) return resposta({ erro: "Digite o código da sua empresa." }, 400);
  if (codigo === "DEMO") return resposta(DEMO);
  try {
    const db = createAdminClient();
    const { data, error } = await db.from("mkt_config").select("empresa_id").eq("chave", "codigoApp").eq("valor", codigo).limit(1).maybeSingle();
    if (error) throw new Error(`código da empresa: ${error.message}`);
    if (!data) return resposta({ erro: "Não achei esse código. Confira com quem cuida das marmitas na sua empresa." }, 404);
    const [{ data: emp, error: e2 }, { data: nome }] = await Promise.all([
      db.from("empresas").select("dominio").eq("id", data.empresa_id).maybeSingle(),
      db.from("mkt_config").select("valor").eq("empresa_id", data.empresa_id).eq("chave", "nomeConvenio").maybeSingle(),
    ]);
    const dominio = String(emp?.dominio ?? "").trim().toLowerCase();
    if (e2 || !dominioOk(dominio)) throw new Error(`endereço da empresa: ${e2?.message ?? "sem domínio no cadastro"}`);
    return resposta({ nome: nome?.valor || codigo, url: `https://${dominio}/marmitas` });
  } catch (e) {
    await registrarErro("marmitas:codigo", e);
    return resposta({ erro: "Não deu certo agora. Tente de novo em instantes." }, 503);
  }
}
