import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { SituacaoLink } from "./actions";
import type { Produto } from "@/lib/types";
import { PreencherClient } from "./preencher";
import type { Referencia } from "@/lib/contagem-referencia";

type RpcProduto = {
  id: string;
  nome: string;
  unidade: string;
  categoria: string | null;
  sim_nao?: boolean;
  medida?: "kg" | "L" | null;
  tamanhos?: number[] | null;
};

export default async function ContarPublicoPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const supabase = await createClient();

  const [{ data }, { data: ref }, { data: sit }] = await Promise.all([
    supabase.rpc("contar_dados", { p_token: token }),
    supabase.rpc("contar_referencia", { p_token: token }),
    supabase.rpc("contar_situacao", { p_token: token }),
  ]);

  // Link de contagem antiga (0347): quem também está na contagem nova vai direto
  // pra ela; quem não está fica sabendo antes de contar, e não depois.
  const situacao = (sit as SituacaoLink | null) ?? null;
  if (data && situacao?.antiga) {
    if (situacao.nova_token) redirect(`/contar/${situacao.nova_token}`);
    return (
      <div className="flex min-h-screen items-center justify-center bg-painel-fundo p-6">
        <div className="cartao max-w-md p-8 text-center">
          <h1 className="text-xl font-bold text-texto">Este link é de uma contagem antiga</h1>
          <p className="mt-2 text-texto-suave">
            Ele é da contagem <b>{data.contagem?.descricao ?? "anterior"}</b> e já existe uma mais nova
            {situacao.nova_descricao ? <> (<b>{situacao.nova_descricao}</b>)</> : null}. Por este link nada é
            gravado: peça o link da contagem nova a quem cuida das compras.
          </p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-6 dark:bg-zinc-950">
        <div className="rounded-cartao border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-900">
          <h1 className="text-xl font-bold text-zinc-900 dark:text-zinc-50">
            Link inválido
          </h1>
          <p className="mt-2 text-zinc-500">
            Este link não é válido ou foi removido. Peça um novo ao responsável.
          </p>
        </div>
      </div>
    );
  }

  const produtos: Produto[] = ((data.produtos as RpcProduto[]) ?? []).map(
    (p) =>
      ({
        id: p.id,
        nome: p.nome,
        unidade: p.unidade,
        categorias: p.categoria ? { nome: p.categoria } : null,
        contagem_sim_nao: !!p.sim_nao,
        medida: p.medida ?? null,
        tamanhos: (p.tamanhos ?? []).map(Number).filter((n) => n > 0),
      }) as Produto,
  );

  return (
    <PreencherClient
      token={token}
      descricao={data.contagem?.descricao ?? "Contagem"}
      colaborador={data.colaborador ?? ""}
      finalizada={data.contagem?.status === "finalizada"}
      produtos={produtos}
      itens={data.itens ?? []}
      referencia={(ref as Referencia[] | null) ?? []}
    />
  );
}
