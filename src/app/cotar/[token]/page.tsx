import { createClient } from "@/lib/supabase/server";
import { CotarPreencher, type LinhaPreco } from "./preencher";
import { compraSemDisputa } from "@/lib/cotacao-compra";
import { custoComSt } from "@/lib/st";

// "Compramos de outro por tanto" (0346) só aparece onde cria disputa: pra quem
// na última vez já tinha preço igual ou menor que o pago, o valor não vai pra tela.
function soOndeDisputa(l: LinhaPreco): LinhaPreco {
  const c = l.comprado;
  const a = l.anterior;
  if (!c || !a) return l;
  const meu = custoComSt(Number(a.preco_unit), l.tem_st, a.st_inclusa, a.st_pct);
  const pago = custoComSt(Number(c.preco_unit), l.tem_st, c.st_inclusa, c.st_pct);
  return compraSemDisputa(meu, a.embalagem, pago, c.embalagem) ? { ...l, comprado: null } : l;
}

export default async function CotarPublicoPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const supabase = await createClient();

  // O prazo primeiro: se venceu, a função já fecha a cotação (migration 0247).
  const { data: pz } = await supabase.rpc("cotar_fornecedor_prazo", { p_token: token });
  const [{ data }, { data: st }] = await Promise.all([
    supabase.rpc("cotar_fornecedor_dados", { p_token: token }),
    supabase.rpc("cotar_fornecedor_status", { p_token: token }),
  ]);
  const respostasAte = (pz as { respostas_ate?: string | null } | null)?.respostas_ate ?? null;

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-6 dark:bg-zinc-950">
        <div className="rounded-cartao border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-900">
          <h1 className="text-xl font-bold text-zinc-900 dark:text-zinc-50">
            Link inválido
          </h1>
          <p className="mt-2 text-zinc-500">
            Este link não é válido ou foi removido. Peça um novo ao comprador.
          </p>
        </div>
      </div>
    );
  }

  const produtos = ((data.produtos as LinhaPreco[]) ?? []).map(soOndeDisputa);
  const outros = ((data.outros as LinhaPreco[]) ?? []).map(soOndeDisputa);
  // Pedido mínimo e condição de pagamento da última resposta dele (0337).
  const ant = (data.anterior_condicoes ?? null) as { pedido_minimo?: number | null; condicao_pagamento?: string | null } | null;
  const pedidoMinimo = data.pedido_minimo ?? ant?.pedido_minimo ?? null;

  return (
    <CotarPreencher
      token={token}
      descricao={data.cotacao?.descricao ?? "Cotação"}
      fornecedor={data.fornecedor ?? ""}
      prazo={data.cotacao?.prazo ?? null}
      fechada={data.cotacao?.status === "fechada"}
      respostasAte={respostasAte}
      jaEnviadoEm={(st as { status?: string; respondido_em?: string } | null)?.status === "respondido" ? ((st as { respondido_em?: string })?.respondido_em ?? "sim") : null}
      produtos={produtos}
      outros={outros}
      meta={{
        prazo_entrega: data.prazo_entrega ?? "",
        pedido_minimo: pedidoMinimo != null ? String(pedidoMinimo).replace(".", ",") : "",
        condicao_pagamento: data.condicao_pagamento ?? ant?.condicao_pagamento ?? "",
        observacao: data.observacao ?? "",
        promocao_texto: data.promocao_texto ?? "",
        promocao_foto: data.promocao_foto ?? "",
      }}
    />
  );
}
