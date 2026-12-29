import { conferir } from "@/lib/supabase/todas";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { temChaveMapa } from "@/lib/geo";
import { lerMetaTv } from "@/lib/meta-tv";
import { pixDiagnostico } from "@/lib/pix";
import { whatsappConfigurado } from "@/lib/whatsapp";
import { empresaAtualId } from "@/lib/empresa";
import { lerConfigHorarios } from "@/lib/delivery-horarios";
import { lerModoTaxa } from "@/lib/delivery-areas";
import { lerCidades } from "@/lib/delivery-cidades";
import type { ContaWpp } from "./conectar-whatsapp";
import { ConfigClient } from "./client";

export const metadata = { title: "Config · Delivery" };

// Configurações do delivery em nove partes (dez/2026): cada uma salva só o que é dela
// (salvarParteConfig). Antes era uma página só, com um "Salvar" que regravava tudo.
export default async function DeliveryConfigPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("delivery_config")
    .select("origem_endereco, origem_lat, origem_lng, taxa_base, preco_km, raio_max_km, tempo_preparo_min, aberto, aviso, config")
    .maybeSingle()
    // Falhou: não mostra o formulário vazio (salvar apagaria a configuração).
    .then(conferir);
  const c = (data ?? {}) as {
    origem_endereco?: string; origem_lat?: number; origem_lng?: number;
    taxa_base?: number; preco_km?: number; raio_max_km?: number; tempo_preparo_min?: number; aberto?: boolean; aviso?: string | null;
    config?: unknown;
  };
  const horarios = lerConfigHorarios(c.config);
  const { count: areasAtivas } = await supabase.from("delivery_areas").select("id", { count: "exact", head: true }).eq("ativo", true).then(conferir);
  const modoTaxa = lerModoTaxa(c.config, (areasAtivas ?? 0) > 0);
  // Turnos da numeração do delivery (migration 0237) e qual é o de agora.
  const { data: turnosRows } = await supabase.from("delivery_turnos").select("nome, inicio, fim").order("ordem").order("inicio").then(conferir);
  const turnos = ((turnosRows as { nome: string; inicio: string; fim: string }[]) ?? []).map((t) => ({ nome: t.nome, inicio: t.inicio.slice(0, 5), fim: t.fim.slice(0, 5) }));
  const empresaId = await empresaAtualId();
  const { data: agoraT } = empresaId ? await supabase.rpc("delivery_turno_de", { p_empresa: empresaId, p_quando: new Date().toISOString() }) : { data: null };
  const t0 = ((agoraT as { turno: string; turno_data: string }[] | null) ?? [])[0];
  // Número conectado pelo botão (whatsapp_conta só é lida pelo servidor; o token não sai daqui).
  const { data: contaRow } = empresaId
    ? await createAdminClient().from("whatsapp_conta").select("telefone, nome, conectado_em").eq("empresa_id", empresaId).maybeSingle().then(conferir)
    : { data: null };
  const cw = contaRow as { telefone: string | null; nome: string | null; conectado_em: string } | null;
  const contaWpp: ContaWpp = cw ? { telefone: cw.telefone, nome: cw.nome, conectadoEm: cw.conectado_em } : null;
  const turnoAgora = t0 ? `${t0.turno} de ${t0.turno_data.slice(8, 10)}/${t0.turno_data.slice(5, 7)}` : null;

  const modo = c.config as { aceitarAuto?: boolean } | null | undefined;
  return (
    <ConfigClient
      aberto={c.aberto ?? true} aceitarAuto={modo?.aceitarAuto === true}
      horarios={horarios} tempoEntrega={c.tempo_preparo_min ?? 40}
      taxa={{ modo: modoTaxa, base: Number(c.taxa_base ?? 0), porKm: Number(c.preco_km ?? 0), raio: Number(c.raio_max_km ?? 0), areas: areasAtivas ?? 0, comChave: temChaveMapa() }}
      endereco={{ texto: c.origem_endereco ?? "", lat: c.origem_lat != null ? Number(c.origem_lat) : null, lng: c.origem_lng != null ? Number(c.origem_lng) : null, cidades: lerCidades(c.config) }}
      aviso={c.aviso ?? ""} metas={lerMetaTv(c.config)} turnos={turnos} turnoAgora={turnoAgora}
      whatsapp={{ conta: contaWpp, configurado: whatsappConfigurado() || !!contaWpp }} pix={pixDiagnostico()}
    />
  );
}
