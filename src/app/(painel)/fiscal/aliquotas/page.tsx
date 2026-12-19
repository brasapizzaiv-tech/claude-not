import { createClient } from "@/lib/supabase/server";
import { AliquotasClient, type Aliquota } from "./aliquotas-client";

export const metadata = { title: "Alíquotas do Simples do mês" };

export default async function AliquotasPage() {
  const supabase = await createClient();
  const [{ data, error }, { data: cfg }] = await Promise.all([
    supabase
      .from("simples_aliquotas_efetivas")
      .select("id, mes, anexo, p_cbs, p_ibs, p_cbs_sem_redist_iss, p_ibs_sem_redist_iss, fator_r, impedimento_sublimite, origem, obs, informado_em")
      .order("mes", { ascending: false })
      .order("anexo")
      .limit(240),
    supabase.from("config_fiscal").select("valor").eq("chave", "crt").maybeSingle(),
  ]);
  const simples = (cfg?.valor || "1") !== "3";

  return (
    <div className="pagina">
      <h1 className="titulo-pagina">Alíquotas do Simples do mês</h1>
      <p className="mb-5 mt-1 max-w-3xl text-sm text-texto-suave">
        A partir de 2027, a nota de quem é do Simples mostra quanto tem de CBS e de IBS. Essas duas porcentagens mudam todo
        mês e saem do <b>PGDAS-D</b>, o programa em que o contador calcula o DAS. Por enquanto é só cadastro: a calculadora
        está desligada e nada daqui vai para a nota.
      </p>
      {!simples && (
        <p className="mb-4 rounded-controle bg-destaque px-4 py-3 text-sm text-texto">
          O regime desta empresa na Config fiscal é o normal. Esta tela só serve para empresa do Simples.
        </p>
      )}
      <AliquotasClient linhas={(data as Aliquota[]) ?? []} falhou={!!error} />
    </div>
  );
}
