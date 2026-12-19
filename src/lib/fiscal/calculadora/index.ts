// SOMENTE no servidor (usa a chave de serviço).
// Chama a calculadora do Simples Nacional e grava o cálculo, com a versão dela,
// em tributos_calculos. NADA aqui é usado na emissão de nota: hoje só o botão
// "Testar cálculo" dos Perfis fiscais chama.
//
// O endereço vem de CALCULADORA_SIMPLES_URL (ex.: http://localhost:8082/api).
// Sem ele, a calculadora não existe para o sistema e o botão nem aparece.
import { createAdminClient } from "@/lib/supabase/admin";
import { lerResposta, type PedidoSimples, type ResultadoSimples } from "./simples";

const endereco = () => (process.env.CALCULADORA_SIMPLES_URL ?? "").trim().replace(/\/+$/, "");
export const calculadoraInstalada = () => endereco() !== "";

export type CalculoFeito = ResultadoSimples & { id: string | null; versaoApp: string | null; versaoBase: string | null };

export async function calcularSimples(
  pedido: PedidoSimples,
  dono: { empresaId: string; usuarioId: string | null; perfilId?: string | null; ref?: string | null; teste: boolean },
): Promise<CalculoFeito> {
  let saida: unknown = null;
  let versaoApp: string | null = null;
  let versaoBase: string | null = null;
  let r: ResultadoSimples;
  try {
    if (!calculadoraInstalada()) throw new Error("sem endereço");
    const resp = await fetch(`${endereco()}/calculadora/observabilidade/simples-nacional/nao-assistido`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(pedido),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    versaoApp = resp.headers.get("X-CALC-APP-VERSION");
    versaoBase = resp.headers.get("X-CALC-DB-VERSION");
    saida = await resp.json().catch(() => null);
    r = lerResposta(resp.status, saida);
  } catch {
    r = { situacao: "erro", cbs: null, ibs: null, itens: [], erro: "A calculadora da Receita não respondeu. Veja se ela está ligada e tente de novo." };
  }
  // Grava também o que deu errado. Só o servidor escreve nesta tabela (0369).
  const { data, error } = await createAdminClient().from("tributos_calculos").insert({
    empresa_id: dono.empresaId, criado_por: dono.usuarioId, teste: dono.teste, calculadora: "simples",
    versao_app: versaoApp, versao_base: versaoBase, ref: dono.ref ?? null, perfil_id: dono.perfilId ?? null,
    entrada: pedido, saida, cbs_total: r.cbs, ibs_total: r.ibs, situacao: r.situacao, erro: r.erro,
  }).select("id").single();
  if (error) console.error("tributos_calculos: não gravou", error.message);
  return { ...r, id: (data?.id as string | undefined) ?? null, versaoApp, versaoBase };
}
