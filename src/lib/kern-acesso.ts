import { cookies } from "next/headers";
import type { createAdminClient } from "@/lib/supabase/admin";
import { perfilDaSessao, usuarioDaSessao } from "@/lib/sessao";
import { modulosDaEmpresa } from "@/lib/modulos-empresa";
import { podeAcessar } from "@/lib/permissoes";
import { criarSessao, lerSessao } from "@/lib/marmitas-senha";
import { parseObj, type Cfg } from "@/lib/marmitas-regras";

// Quem está mexendo na administração das marmitas: alguém do painel do Brasa
// (login do sistema) ou o administrativo do convênio (senha própria, em /kern).
type Db = ReturnType<typeof createAdminClient>;
export type AcessoKern = { id: string | null; nome: string; permissoes: string[] };

export const PERMISSOES = ["pedidos_add", "pedidos_edit", "cardapio", "relatorio", "colaboradores", "ajustes", "usuarios"];
export const COOKIE_KERN = "kern_sessao";
const DIAS_SESSAO = 30;
// O que o convênio pode ter na entrada /kern, mesmo com uma senha antiga de tudo.
export const PERMISSOES_KERN = ["pedidos_add", "colaboradores", "relatorio"];

const segredo = () => `kern:${process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""}`;

/** Quem tem a tela do Delivery administra tudo; as senhas são só do dono. */
export async function acessoDoPainel(): Promise<AcessoKern | null> {
  try {
    const { user } = await usuarioDaSessao();
    if (!user) return null;
    const p = await perfilDaSessao();
    const dono = p?.papel === "dono";
    if (!podeAcessar("/delivery", dono, p?.permissoes ?? [], await modulosDaEmpresa(p?.empresa_id ?? null))) return null;
    return { id: null, nome: p?.nome || "Brasa", permissoes: PERMISSOES.filter((x) => dono || x !== "usuarios") };
  } catch {
    return null;
  }
}

/** O administrativo do convênio, pelo cookie da entrada /kern. */
export async function acessoDoKern(cfg: Cfg): Promise<AcessoKern | null> {
  const u = lerSessao((await cookies()).get(COOKIE_KERN)?.value, cfg.usuarios, segredo(), Date.now());
  return u ? { id: u.id, nome: u.nome, permissoes: PERMISSOES_KERN.filter((p) => (u.permissoes || []).includes(p)) } : null;
}

export async function entrarNoKern(u: { id: string; senha: string }) {
  const ate = Date.now() + DIAS_SESSAO * 86400000;
  (await cookies()).set(COOKIE_KERN, criarSessao(u, segredo(), ate), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: DIAS_SESSAO * 86400,
  });
}
export async function sairDoKern() {
  (await cookies()).delete(COOKIE_KERN);
}

/** Último uso de cada senha do convênio (aparece em Ajustes). De hora em hora basta. */
export async function lerUsos(db: Db): Promise<Record<string, string>> {
  const { data } = await db.from("mkt_config").select("valor").eq("chave", "acessosKern").maybeSingle();
  return parseObj<Record<string, string>>((data as { valor?: string } | null)?.valor, {});
}
export async function marcarUso(db: Db, id: string, ids: string[]) {
  const usos = await lerUsos(db);
  if (usos[id] && Date.now() - Date.parse(usos[id]) < 3600000) return;
  const novo = Object.fromEntries([...Object.entries(usos).filter(([k]) => ids.includes(k)), [id, new Date().toISOString()]]);
  await db.from("mkt_config").upsert({ chave: "acessosKern", valor: JSON.stringify(novo) });
}
