// Histórico antigo do WhatsApp (migration 0359): leitura do pacote "history"
// que a Meta manda depois que o sistema pede as conversas do celular
// (coexistência). Regras puras, sem banco: o servidor fica em wpp-historico-meta.
//
// Formato (documentação "Onboarding WhatsApp Business app users", lida em
// 13/12/2026): value.history[] = { metadata: { phase, chunk_order, progress },
// threads: [{ id: <telefone do cliente>, context: { wa_id, user_id },
// messages: [{ from, id, timestamp, type, <type>: {...}, history_context: { status } }] }] }.
// Quando a loja recusa compartilhar no celular, vem history[].errors com o
// código 2593109. Mensagem "from" = número da loja foi a equipe que mandou.

/** A loja recusou compartilhar o histórico no WhatsApp Business. */
export const ERRO_HISTORICO_RECUSADO = 2593109;
/** O histórico só pode ser pedido nas 24 h depois de conectar o número. */
export const JANELA_PEDIDO_MS = 24 * 3600_000;
/** A Meta manda em 3 fases: 0, 1 e 2. */
const ULTIMA_FASE = 2;
/** Sem pacote novo há este tempo, o que tinha pra vir já veio (histórico curto não tem todas as fases). */
export const PAROU_DE_CHEGAR_MS = 24 * 3600_000;

export type MsgHistorico = {
  telefone: string;
  direcao: "entrada" | "saida";
  waId: string;
  tipo: string;
  texto: string | null;
  situacao: string | null;
  /** ISO. */
  em: string;
  fase: number | null;
};

export type LeituraHistorico = {
  mensagens: MsgHistorico[];
  /**
   * Quanto do histórico já veio, de 0 a 100, somando as 3 fases da Meta (0 = o
   * último dia, 1 = até 90 dias, 2 = até 180). O "progress" que ela manda é de
   * cada fase: a fase 0 chega a 100 no primeiro pacote (visto em 13/12/2026).
   */
  progresso: number | null;
  /** Chegou o fim da última fase: a Meta terminou de mandar. */
  fim: boolean;
  fases: number[];
  recusado: boolean;
  /** Erros que a Meta mandou no lugar das conversas. */
  erros: string[];
  /** Mensagens que não deu pra guardar (sem id, sem hora ou sem saber de quem é a conversa). */
  puladas: number;
};

type Bruto = Record<string, unknown>;
const obj = (v: unknown): Bruto | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Bruto) : null);
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const digitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);

/** Mesmo número? Igual, ou os 8 últimos iguais (a Meta às vezes manda sem o 9). */
function mesmoNumero(a: string, b: string) {
  if (!a || !b) return false;
  return a === b || (a.length >= 8 && b.length >= 8 && a.slice(-8) === b.slice(-8));
}

/** O texto de uma mensagem do histórico; o que não é texto vira "[tipo]". */
export function textoHistorico(m: Bruto): string | null {
  const tipo = str(m.type) ?? "desconhecido";
  const corpo = obj(m[tipo]);
  const interativo = obj(m.interactive);
  const t =
    str(obj(m.text)?.body) ?? str(obj(m.button)?.text) ??
    str(obj(interativo?.button_reply)?.title) ?? str(obj(interativo?.list_reply)?.title) ??
    // Mensagem corrigida pela equipe: o texto novo vem em edit.message.
    str(obj(obj(obj(m.edit)?.message)?.text)?.body) ??
    str(corpo?.caption) ?? str(corpo?.body);
  return (t ?? `[${tipo}]`).slice(0, 4000);
}

/**
 * Lê o "value" de um aviso history. `foneLoja` = número da loja quando o aviso
 * não traz (metadata.display_phone_number costuma trazer).
 */
export function lerHistorico(value: unknown, foneLoja?: string | null): LeituraHistorico {
  const v = obj(value) ?? {};
  const loja = digitos(obj(v.metadata)?.display_phone_number) || digitos(foneLoja);
  const r: LeituraHistorico = { mensagens: [], progresso: null, fim: false, fases: [], recusado: false, erros: [], puladas: 0 };
  const vistos = new Set<string>();

  for (const itemBruto of lista(v.history)) {
    const item = obj(itemBruto);
    if (!item) continue;
    for (const eBruto of lista(item.errors)) {
      const e = obj(eBruto) ?? {};
      if (Number(e.code) === ERRO_HISTORICO_RECUSADO) r.recusado = true;
      r.erros.push(`${e.code ?? "?"}: ${str(e.title) ?? str(e.message) ?? "erro"}`.slice(0, 200));
    }
    const meta = obj(item.metadata) ?? {};
    const fase = Number.isFinite(Number(meta.phase)) && meta.phase != null ? Number(meta.phase) : null;
    if (fase != null && !r.fases.includes(fase)) r.fases.push(fase);
    const prog = Number(meta.progress);
    if (meta.progress != null && Number.isFinite(prog)) {
      const daFase = Math.min(100, Math.max(0, prog));
      // Sem fase no pacote, o número vale pelo todo.
      const geral = fase == null ? daFase : (Math.min(ULTIMA_FASE, Math.max(0, fase)) * 100 + daFase) / (ULTIMA_FASE + 1);
      r.progresso = Math.max(r.progresso ?? 0, Math.round(geral));
      if (daFase >= 100 && (fase == null || fase >= ULTIMA_FASE)) r.fim = true;
    }

    for (const tBruto of lista(item.threads)) {
      const t = obj(tBruto);
      if (!t) continue;
      const ctx = obj(t.context) ?? {};
      const idUsuario = str(ctx.user_id) ?? str(ctx.parent_user_id);
      const foneConversa = digitos(t.id) || digitos(ctx.wa_id);
      for (const mBruto of lista(t.messages)) {
        const m = obj(mBruto);
        const waId = m ? str(m.id) : null;
        const seg = m ? Number(m.timestamp) : NaN;
        if (!m || !waId || !(seg > 0)) { r.puladas++; continue; }
        const de = digitos(m.from);
        // Da loja: o "from" é o número dela. Sem saber o número da loja, quem
        // não é o cliente da conversa é a loja.
        const daLoja = loja ? mesmoNumero(de, loja) : !!foneConversa && !!de && !mesmoNumero(de, foneConversa);
        const telefone = foneConversa || (!daLoja ? de : "") || (idUsuario ? `id:${idUsuario}` : "");
        if (!telefone) { r.puladas++; continue; }
        if (vistos.has(waId)) continue;
        vistos.add(waId);
        r.mensagens.push({
          telefone, direcao: daLoja ? "saida" : "entrada", waId, tipo: str(m.type) ?? "desconhecido",
          texto: textoHistorico(m), situacao: str(obj(m.history_context)?.status),
          em: new Date(seg * 1000).toISOString(), fase,
        });
      }
    }
  }
  return r;
}

/**
 * O aviso é só de arquivos de mídia das últimas 2 semanas? Vem sem conversas:
 * "messages" (o que o cliente mandou) ou "message_echoes" (o que a loja mandou).
 */
export function soMidia(value: unknown) {
  const v = obj(value) ?? {};
  return lista(v.history).length === 0 && (lista(v.message_echoes).length > 0 || lista(v.messages).length > 0);
}

export type EstadoHistorico = "pedido" | "recebendo" | "completo" | "recusado" | "erro";

/** Em que pé fica o pedido depois de um aviso (nunca volta de "completo"). */
export function estadoDepois(atual: EstadoHistorico | null, l: Pick<LeituraHistorico, "progresso" | "fim" | "recusado" | "mensagens" | "erros">): EstadoHistorico | null {
  if (atual === "completo") return "completo";
  if (l.recusado) return "recusado";
  if (l.fim) return "completo";
  if (l.mensagens.length > 0 || l.progresso != null) return "recebendo";
  if (l.erros.length > 0) return "erro";
  return atual;
}

/** Ainda dá pra pedir? Só nas 24 h depois de conectar, e uma vez. */
export function podePedirHistorico(conectadoEm: string | null, estado: EstadoHistorico | null, agora: number) {
  if (!conectadoEm) return false;
  if (estado && estado !== "erro") return false;
  return agora - Date.parse(conectadoEm) < JANELA_PEDIDO_MS;
}
