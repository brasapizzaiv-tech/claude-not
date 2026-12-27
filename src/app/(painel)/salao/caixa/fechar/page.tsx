import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";
import { turnoDoCaixa } from "@/lib/caixa-fechamento";
import { pendenciasDoFechamento } from "../../actions";
import { FecharCaixa } from "./fechar-caixa";

export const metadata = { title: "Fechar caixa" };
export const dynamic = "force-dynamic";

// Contagem às cegas: daqui NÃO sai valor nenhum do movimento do caixa. O
// esperado e as vendas só vêm pelas ações, depois de contar.
export default async function FecharCaixaPage() {
  await exigirAcesso("/salao");
  if ((await cookies()).get("caixa_antigo")?.value === "1") redirect("/salao/caixa");
  const db = await createClient();
  const { data: caixa } = await db.from("pdv_caixas").select("id, nome, aberto_em").eq("status", "aberto").order("aberto_em", { ascending: false }).limit(1).maybeSingle();
  if (!caixa) return <FecharCaixa caixa={null} pendencias={null} anteriores={[]} />;
  const id = String(caixa.id);
  const [pendencias, { data: antes }] = await Promise.all([
    pendenciasDoFechamento(id).catch(() => null), // sem leitura, a tela pede para conferir de novo
    db.from("pdv_caixa_contagens").select("criado_em, contado_nome").eq("caixa_id", id).order("criado_em").limit(50),
  ]);
  const abertoEm = String(caixa.aberto_em);
  return (
    <FecharCaixa
      caixa={{
        id,
        nome: String(caixa.nome),
        turno: turnoDoCaixa(abertoEm),
        abertoHora: new Date(abertoEm).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }),
      }}
      pendencias={pendencias}
      anteriores={((antes as { criado_em: string; contado_nome: string | null }[]) ?? []).map((c) => ({ quando: c.criado_em, nome: c.contado_nome }))}
    />
  );
}
