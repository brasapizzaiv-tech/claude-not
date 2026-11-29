import Link from "next/link";
import { Enviar } from "@/components/enviar";
import { createClient } from "@/lib/supabase/server";
import type { Contagem } from "@/lib/types";
import { dataBR } from "@/lib/format";
import { criarContagem } from "./actions";
import { RemoverContagem } from "./remover";
import { AvulsaForm } from "./avulsa";

export const metadata = { title: "Contagem de estoque" };

export default async function ContagensPage() {
  const supabase = await createClient();
  const [{ data }, { data: cats }, { data: colabs }] = await Promise.all([
    supabase.from("contagens").select("*").order("criado_em", { ascending: false }),
    supabase.from("categorias").select("id, nome").order("nome"),
    supabase
      .from("colaboradores")
      .select("id, nome, whatsapp")
      .eq("ativo", true)
      .order("nome"),
  ]);

  const contagens = (data as Contagem[]) ?? [];
  const categorias = (cats as { id: string; nome: string }[]) ?? [];
  const colaboradores =
    (colabs as { id: string; nome: string; whatsapp: string | null }[]) ?? [];

  return (
    <div className="pagina">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="titulo-pagina">
            Contagem de estoque
          </h1>
          <p className="mt-1 text-texto-suave">
            Conte o estoque e gere a sugestão do que pedir.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AvulsaForm categorias={categorias} colaboradores={colaboradores} />
          <form action={criarContagem}>
            <Enviar className="btn-principal min-h-11 text-sm">
              + Nova contagem
            </Enviar>
          </form>
        </div>
      </div>

      {contagens.length === 0 ? (
        <div className="rounded-cartao bg-painel-cartao p-12 text-center text-texto-suave">
          Nenhuma contagem ainda. Clique em <b>+ Nova contagem</b> para começar.
        </div>
      ) : (
        <div className="overflow-hidden rounded-cartao bg-painel-cartao">
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabela (role para os lados se precisar)">
            <table className="min-w-[560px] w-full text-sm">
              <thead className="rotulo text-left">
                <tr>
                  <th className="px-4 py-3">Descrição</th>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borda">
                {contagens.map((c) => (
                  <tr
                    key={c.id}
                    className="transition hover:bg-superficie-suave"
                  >
                    <td className="px-4 py-3 font-medium text-texto">
                      <Link
                        href={`/contagens/${c.id}`}
                        className="hover:text-orange-600 hover:underline"
                      >
                        {c.descricao}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-texto-suave">
                      {dataBR(c.data)}
                    </td>
                    <td className="px-4 py-3">
                      {c.status === "finalizada" ? (
                        <span className="pilula pilula-ok">
                          Finalizada
                        </span>
                      ) : (
                        <span className="pilula pilula-aviso">
                          Rascunho
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Link
                        href={`/contagens/${c.id}`}
                        className="mr-3 text-orange-600 hover:underline"
                      >
                        Abrir
                      </Link>
                      {c.status !== "finalizada" && <RemoverContagem id={c.id} nome={c.descricao ?? "sem nome"} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
