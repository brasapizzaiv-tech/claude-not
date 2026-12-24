import Link from "next/link";
import { Icone } from "@/components/icone";
import { abreSaude, avisosDeSaude } from "@/lib/saude-painel";
import { createClient } from "@/lib/supabase/server";

// Faixa de aviso da Saúde do sistema (tela inicial, caixa e PDV). Só aparece
// quando alguma peça está parada ou pede atenção: impressão sem sinal, comanda
// presa na fila, balança com pesagem que não subiu, SEFAZ parada, certificado
// vencendo, rotina do Kern que não rodou... (auditoria, Onda 2).
export async function AvisoSaude({ empresaId, className = "", sem = [] }: {
  empresaId: string | null;
  className?: string;
  /** Peças que esta tela não mostra (ex.: o caixa não resolve o WhatsApp). */
  sem?: string[];
}) {
  const avisos = await avisosDeSaude(empresaId, sem);
  if (avisos.length === 0) return null;
  // Quem não abre a tela da Saúde lê o aviso, mas sem o "Ver" (não abriria nada).
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: prof } = user ? await supabase.from("profiles").select("papel, permissoes").eq("id", user.id).maybeSingle() : { data: null };
  const p = prof as { papel?: string; permissoes?: string[] | null } | null;
  const abre = abreSaude(p?.papel, p?.permissoes);
  const faixa = `${className} flex min-h-11 items-start gap-3 rounded-cartao bg-urgente-fundo px-4 py-3 text-sm text-urgente-texto`;
  const miolo = (
    <>
      <Icone nome="alerta" tamanho={18} className="mt-0.5 shrink-0" />
      <span className="min-w-0 flex-1">
        <b>{avisos.length === 1 ? "1 aviso" : `${avisos.length} avisos`} na Saúde do sistema:</b>{" "}
        {avisos.slice(0, 3).join(" · ")}
        {avisos.length > 3 ? ` · e mais ${avisos.length - 3}` : ""}
      </span>
      {abre && <span className="shrink-0 font-semibold underline">Ver</span>}
    </>
  );
  return abre ? <Link href="/saude" className={faixa}>{miolo}</Link> : <div role="status" className={faixa}>{miolo}</div>;
}
