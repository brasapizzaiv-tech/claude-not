import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { FolgaApp } from "./app";
import type { Pedido } from "@/lib/folgas";
import { nomeCurtoDaEmpresa } from "@/lib/marca";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const { data } = await createAdminClient().from("folgas_funcionarios").select("empresa_id").eq("token", token).maybeSingle();
  const nome = await nomeCurtoDaEmpresa(data?.empresa_id as string | undefined);
  return { title: `Minhas folgas · ${nome}`, appleWebApp: { capable: true, statusBarStyle: "default", title: "Folgas" } };
}

function Moldura({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-superficie-suave p-6">
      <div className="w-full max-w-sm rounded-cartao border border-borda bg-painel-cartao p-6 text-center shadow-sm">
        {children}
      </div>
    </div>
  );
}

export default async function FolgaTokenPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const admin = createAdminClient();

  const { data: eu } = await admin
    .from("folgas_funcionarios")
    .select("id, nome, grupo, vinculo, funcao, dias, grupo2, dias2, ativo, empresa_id")
    .eq("token", token)
    .maybeSingle();

  if (!eu || !eu.ativo) {
    return (
      <Moldura>
        <h1 className="text-lg font-bold text-texto">Link inválido</h1>
        <p className="mt-2 text-sm text-texto-fraco">Peça um novo link ao responsável.</p>
      </Moldura>
    );
  }

  const hojeIso = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

  // Tudo preso à empresa do funcionário: a chave administrativa não filtra sozinha.
  const emp = eu.empresa_id as string;
  const empresaNome = await nomeCurtoDaEmpresa(emp);
  const [{ data: funcs }, { data: futuros }, { data: li }, { data: aj }, { data: bl }, { data: meus }, { data: noApp }] =
    await Promise.all([
      admin.from("folgas_funcionarios").select("id, grupo, grupo2").eq("empresa_id", emp),
      admin.from("folgas_pedidos").select("funcionario_id, data, status, grupo_alvo").eq("empresa_id", emp).gte("data", hojeIso),
      admin.from("folgas_limites").select("*").eq("empresa_id", emp),
      admin.from("folgas_ajustes").select("*").eq("empresa_id", emp),
      admin.from("folgas_bloqueios").select("*").eq("empresa_id", emp),
      admin.from("folgas_pedidos").select("*").eq("funcionario_id", eu.id).order("data"),
      // Quem tem o app da equipe (mesmo token) ganha o botão de voltar pra ele.
      admin.from("colaboradores").select("id").eq("token", token).eq("ativo", true).maybeSingle(),
    ]);

  // Vagas ocupadas por data|grupo (sem revelar quem) — contagem no servidor.
  const grupoDe = new Map((funcs ?? []).map((f) => [f.id, { grupo: f.grupo, grupo2: f.grupo2 }]));
  const counts: Record<string, number> = {};
  for (const p of (futuros as { funcionario_id: number; data: string; status: string; grupo_alvo: string | null }[]) ?? []) {
    if (p.status === "Negado") continue;
    const f = grupoDe.get(p.funcionario_id);
    if (!f) continue;
    const grupos = p.grupo_alvo ? [p.grupo_alvo] : [f.grupo, f.grupo2].filter(Boolean);
    for (const g of grupos) counts[`${p.data}|${g}`] = (counts[`${p.data}|${g}`] ?? 0) + 1;
  }

  return (
    <FolgaApp
      token={token}
      empresaNome={empresaNome}
      eu={{
        nome: eu.nome,
        grupo: eu.grupo,
        grupo2: eu.grupo2,
        dias: eu.dias,
        dias2: eu.dias2,
      }}
      counts={counts}
      limitesRows={(li as { grupo: string; dia_semana: number; limite: number | null }[]) ?? []}
      ajustesRows={(aj as { data: string; grupo: string; limite: number }[]) ?? []}
      bloqueiosRows={(bl as { data: string; motivo: string }[]) ?? []}
      meus={(meus as Pedido[]) ?? []}
      hojeIso={hojeIso}
      voltarPara={noApp ? `/eu/${token}` : null}
    />
  );
}
