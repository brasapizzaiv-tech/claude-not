import { headers } from "next/headers";
import { exigirAcesso } from "@/lib/permissoes-server";
import { perfilDaSessao } from "@/lib/sessao";
import { createAdminClient } from "@/lib/supabase/admin";
import { enderecoDoConector, origemDeHost } from "@/lib/conector/endereco";
import { ConectorClient, type Conexao } from "./client";

export const metadata = { title: "Conector do Claude" };

// Conector do Claude (pedido do Rafael, 18/12/2026; migration 0367): o dono
// que assina o Claude liga o sistema nele e pergunta pelo próprio Claude.
// Aqui fica o endereço para colar e a lista do que está ligado. Só o dono
// (rota em SO_DONO). As tabelas do conector não têm política de RLS: a
// leitura é pela chave mestra, sempre presa à empresa do dono.

/** Agora e 30 dias atrás (fora do componente: a regra do React não quer relógio na tela). */
function instantes() {
  const ms = new Date().getTime();
  return { agora: new Date(ms).toISOString(), trinta: new Date(ms - 30 * 24 * 3600_000).toISOString() };
}

export default async function ConectorPage() {
  await exigirAcesso("/conector");
  const perfil = await perfilDaSessao();
  const empresaId = perfil?.empresa_id ?? "";
  const h = await headers();
  const endereco = enderecoDoConector(origemDeHost(h.get("x-forwarded-host") ?? h.get("host"), h.get("x-forwarded-proto")));
  const { agora, trinta } = instantes();
  const admin = createAdminClient();

  const [{ data: acessos }, { count: consultas }, { count: acoes }] = await Promise.all([
    admin
      .from("conector_acessos")
      .select("id, usuario_id, cliente_nome, criado_em, usado_em")
      .eq("empresa_id", empresaId)
      .is("desligado_em", null)
      .gt("renovar_expira", agora)
      .order("criado_em", { ascending: false })
      .limit(100),
    admin.from("conector_chamadas").select("id", { count: "exact", head: true }).eq("empresa_id", empresaId).gte("criado_em", trinta),
    admin
      .from("ajudante_acoes")
      .select("id", { count: "exact", head: true })
      .eq("empresa_id", empresaId)
      .eq("origem", "conector")
      .eq("status", "feita")
      .gte("criado_em", trinta),
  ]);
  const lista = (acessos ?? []) as { id: string; usuario_id: string; cliente_nome: string; criado_em: string; usado_em: string | null }[];

  const ids = [...new Set(lista.map((a) => a.usuario_id))];
  const nomes = new Map<string, string>();
  if (ids.length) {
    const { data } = await admin.from("profiles").select("id, nome").in("id", ids);
    for (const p of (data ?? []) as { id: string; nome: string | null }[]) {
      nomes.set(p.id, p.nome?.trim() && !p.nome.includes("@") ? p.nome.trim() : "O dono");
    }
  }
  const conexoes: Conexao[] = lista.map((a) => ({
    id: a.id,
    quem: nomes.get(a.usuario_id) ?? "O dono",
    onde: a.cliente_nome,
    desde: a.criado_em,
    uso: a.usado_em,
  }));

  return <ConectorClient endereco={endereco} conexoes={conexoes} consultas30={consultas ?? 0} acoes30={acoes ?? 0} />;
}
