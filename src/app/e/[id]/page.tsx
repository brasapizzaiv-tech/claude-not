import { createClient } from "@/lib/supabase/server";
import { lerMarca } from "@/lib/marca";
import { Icone } from "@/components/icone";
import { dataBR } from "@/lib/format";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { BaixaPublica } from "./baixa-publica";

export default async function EtiquetaPublicaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const [{ data }, { nomeCurto }] = await Promise.all([supabase.rpc("etiqueta_por_id", { p_id: id }), lerMarca()]);

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-superficie-suave p-6">
        <div className="rounded-cartao border border-borda bg-painel-cartao p-8 text-center">
          <h1 className="text-xl font-bold text-texto">
            Etiqueta não encontrada
          </h1>
        </div>
      </div>
    );
  }

  const validade = data.validade as string | null;
  const vencida = validade ? validade < hojeSP() : false;
  const manip = data.manipulado_em
    ? new Date(data.manipulado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

  return (
    <div className="flex min-h-screen items-center justify-center bg-superficie-suave p-6">
      <div className="w-full max-w-sm rounded-cartao border border-borda bg-painel-cartao p-6">
        <p className="text-center text-xs font-semibold uppercase tracking-wide text-texto-fraco">
          {nomeCurto} · Etiqueta #{data.numero}
        </p>
        <h1 className="mt-1 text-center text-2xl font-extrabold text-texto">
          {data.produto}
        </h1>
        {(data.conservacao || data.quantidade != null) && (
          <p className="mt-1 text-center text-sm text-texto-fraco">
            {data.conservacao ? String(data.conservacao).toUpperCase() : ""}
            {data.conservacao && data.quantidade != null ? " · " : ""}
            {data.quantidade != null
              ? `${data.quantidade} ${data.unidade ?? ""}`
              : ""}
          </p>
        )}

        <BaixaPublica id={id} statusInicial={(data.status as string) ?? "ativa"} />
        <div
          className={`mt-4 rounded-controle p-4 text-center ${
            vencida
              ? "bg-urgente-fundo text-urgente-texto"
              : "bg-ok-fundo text-ok-texto"
          }`}
        >
          <p className="text-xs uppercase">Validade</p>
          <p className="text-xl font-bold">
            {validade ? dataBR(validade) : "—"}
          </p>
          <p className="text-sm">{vencida
              ? <span className="inline-flex items-center gap-1.5"><Icone nome="alerta" tamanho={14} /> VENCIDA</span>
              : <span className="inline-flex items-center gap-1.5"><Icone nome="certo" tamanho={14} /> dentro da validade</span>}</p>
        </div>

        <div className="mt-4 space-y-1 text-sm text-texto-suave">
          <div>
            Manipulado em: <b className="text-texto">{manip}</b>
          </div>
          <div>
            Por:{" "}
            <b className="text-texto">
              {(data.colaborador as string) ?? "—"}
            </b>
          </div>
        </div>
      </div>
    </div>
  );
}
