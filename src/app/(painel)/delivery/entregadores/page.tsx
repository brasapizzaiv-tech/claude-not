import { headers } from "next/headers";
import QRCode from "qrcode";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { conferir } from "@/lib/supabase/todas";
import { empresaAtual, empresaAtualId } from "@/lib/empresa";
import { exigirAcesso } from "@/lib/permissoes-server";
import { vistoEm } from "@/lib/entregadores-tela";
import { EntregadoresClient, type EntregadorLinha } from "./client";

export const metadata = { title: "Entregadores · Delivery" };
export const dynamic = "force-dynamic";

const agoraMs = () => Date.now(); // fora do componente (regra de pureza)

// Entregadores: cadastro, entrada no app (/entrega/{token}), valores (fixo por
// turno + por tele + regra do almoço) e onde está agora (GPS do app). Os fixos vêm
// de Colaboradores; os eventuais são cadastrados aqui.
export default async function EntregadoresPage() {
  await exigirAcesso("/delivery");
  const supabase = await createClient();
  const h = await headers();
  const origem = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host") ?? "www.brasarestaurante.com.br"}`;
  const [{ data }, { data: cols }, empresa] = await Promise.all([
    // token/código só pelo servidor (SEC-04), com a permissão do delivery.
    createAdminClient().from("entregadores")
      .select("id, nome, telefone, ativo, token, codigo, codigo_ate, colaborador_id, valor_fixo_dia, valor_fixo_noite, valor_tele, gratis_incluidas_dia, valor_gratis_extra_dia, trabalha_dia, trabalha_noite, troco_inicial, ultima_lat, ultima_lng, ultima_pos_em")
      .eq("empresa_id", (await empresaAtualId()) ?? "").order("nome").then(conferir),
    supabase.from("colaboradores").select("id, nome, nome_social").eq("ativo", true).order("nome").then(conferir),
    empresaAtual(),
  ]);
  type Row = { id: string; nome: string; telefone: string | null; ativo: boolean; token: string | null; codigo: string | null; codigo_ate: string | null; colaborador_id: string | null; valor_fixo_dia: number | null; valor_fixo_noite: number | null; valor_tele: number | null; gratis_incluidas_dia: number | null; valor_gratis_extra_dia: number | null; trabalha_dia: boolean; trabalha_noite: boolean; troco_inicial: number | null; ultima_lat: number | null; ultima_lng: number | null; ultima_pos_em: string | null };
  const rows = (data ?? []) as Row[];
  const ligados = new Set(rows.map((e) => e.colaborador_id).filter(Boolean));
  const livres = ((cols ?? []) as { id: string; nome: string; nome_social: string | null }[]).filter((c) => !ligados.has(c.id)).map((c) => ({ id: c.id, nome: c.nome_social || c.nome }));
  const agora = agoraMs(), n = (v: number | null) => (v == null ? null : Number(v));

  const lista: EntregadorLinha[] = await Promise.all(rows.map(async (e) => {
    const link = e.token ? `${origem}/entrega/${e.token}` : null;
    // Código de entrada: vale uma vez e por 7 dias (migration 0280).
    const vale = !!e.codigo && !!e.codigo_ate && Date.parse(e.codigo_ate) > agora;
    return {
      id: e.id, nome: e.nome, telefone: e.telefone, ativo: e.ativo, fixo: !!e.colaborador_id,
      dia: e.trabalha_dia, noite: e.trabalha_noite, fixoDia: n(e.valor_fixo_dia), fixoNoite: n(e.valor_fixo_noite), valorTele: n(e.valor_tele),
      gratisIncluidas: n(e.gratis_incluidas_dia), gratisExtra: n(e.valor_gratis_extra_dia), troco: Number(e.troco_inicial ?? 63),
      visto: vistoEm(e.ultima_pos_em, agora),
      mapa: e.ultima_lat != null && e.ultima_lng != null ? `https://www.google.com/maps/search/?api=1&query=${e.ultima_lat},${e.ultima_lng}` : null,
      link,
      // QR = o link pessoal; o app lê na tela inicial.
      qr: link ? await QRCode.toString(link, { type: "svg", margin: 1, width: 220 }) : null,
      codigo: vale ? `${e.codigo!.slice(0, 3)} ${e.codigo!.slice(3)}` : null,
      codigoAte: vale ? new Date(e.codigo_ate!).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }) : null,
    };
  }));
  return <EntregadoresClient lista={lista} livres={livres} casa={empresa?.nome ?? null} />;
}
