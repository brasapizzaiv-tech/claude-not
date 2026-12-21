// Regras da pesquisa das marmitas da Kern (21/12/2026). Só conta: nada de
// banco aqui, para o teste rodar direto no node.
import { addDias, janelaPedido, semEntrega, temCardapio, type Cfg } from "./marmitas-regras";

export type Agora = { data: string; hora: string };
export type Nota = "boa" | "meio" | "ruim";
export type Opcao = { grupo: string; nome: string };
export type PedidoDaPessoa = { id: string; data: string; pratos: string[]; proteina: string; salada: string };

export const MOTIVOS = ["Fria", "Sem sal", "Salgada", "Dura ou seca", "Mal passada", "Veio pouca", "Gosto ruim"];
export const ERRADAS = { faltou: "Faltou alguma coisa", trocado: "Veio prato trocado", outra: "Veio a de outra pessoa", nao_chegou: "Não chegou" } as const;
export type TipoErrada = keyof typeof ERRADAS;
export const MAX_ESCOLHAS = 5;
/** Até que horas dá para avisar que a marmita veio errada. */
export const FIM_ERRADA = "14:00";
const DIAS_PARA_AVALIAR = 7;

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const LIGACAO = new Set(["de", "do", "da", "dos", "das", "ao", "a", "com", "e", "na", "no", "gado"]);

/**
 * O mesmo prato aparece escrito de vários jeitos no cardápio ("Bife Acebolado",
 * "Bife de gado acebolado"). Esta chave junta: sem acento, sem maiúscula, sem
 * palavra de ligação e sem "gado" (bife sem dizer de quê é de gado).
 */
export function chavePrato(nome: string): string {
  const p = semAcento(nome).split(/[^a-z0-9]+/).filter((x) => x && !LIGACAO.has(x));
  // "Coxa assada" e "Coxa de frango assada" são a mesma coisa.
  return (p[0] === "coxa" ? p.filter((x) => x !== "frango") : p).join(" ");
}

const TODO_DIA = new Set(["arroz", "arroz branco", "feijao"]);

export function grupoDoPrato(nome: string, ehProteina: boolean): string {
  if (ehProteina) return "Carnes";
  const s = semAcento(nome);
  if (/^(massa|penne|espaguete|macarrao|lasanha|nhoque|talharim)/.test(s)) return "Massas";
  if (/^(arroz|carreteiro|galinhada|risoto)/.test(s)) return "Arroz";
  return "Batata, polenta e outros";
}
const ORDEM_GRUPOS = ["Massas", "Arroz", "Batata, polenta e outros", "Carnes"];

const capital = (s: string) => { const t = s.trim(); return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase(); };

/** Os pratos das 4 semanas, sem repetir e sem o que vai todo dia. */
export function opcoesDaVotacao(semanas: Cfg["cardapios"]["semanas"]): Opcao[] {
  const vistos = new Map<string, Opcao>();
  for (const s of semanas) for (const d of Object.values(s.dias ?? {})) {
    for (const [lista, prot] of [[d.pratos, false], [d.proteinas, true]] as const) for (const nome of lista ?? []) {
      const k = chavePrato(nome);
      if (k && !TODO_DIA.has(k) && !vistos.has(k)) vistos.set(k, { grupo: grupoDoPrato(nome, prot), nome: capital(nome) });
    }
  }
  return [...vistos.values()].sort((a, b) => ORDEM_GRUPOS.indexOf(a.grupo) - ORDEM_GRUPOS.indexOf(b.grupo) || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** A marmita já foi entregue? */
export const jaEntregue = (data: string, ag: Agora, horaEntrega: string) => data < ag.data || (data === ag.data && ag.hora >= horaEntrega);

/** A última marmita entregue (até 7 dias), se ainda não foi avaliada. */
export function marmitaParaAvaliar<T extends { id: string; data: string }>(pedidos: T[], avaliados: Set<string>, ag: Agora, horaEntrega: string): T | null {
  const ultima = pedidos.filter((p) => jaEntregue(p.data, ag, horaEntrega) && p.data >= addDias(ag.data, -DIAS_PARA_AVALIAR)).sort((a, b) => (a.data < b.data ? 1 : -1))[0];
  return ultima && !avaliados.has(ultima.id) ? ultima : null;
}

/** "Veio errado" fica aberto da entrega até as 14:00 do mesmo dia. */
export const erradaAberta = (ag: Agora, horaEntrega: string) => ag.hora >= horaEntrega && ag.hora < FIM_ERRADA;

const textos = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).map((x) => String(x).trim()).filter(Boolean))];
const curto = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max) || null;

/** Confere a resposta contra o que a pessoa pediu de verdade. */
export function lerAvaliacao(body: Record<string, unknown> | null, p: PedidoDaPessoa): { erro: string } | { nota: Nota; pratos: string[]; motivos: string[]; comentario: string | null } {
  const nota = body?.nota;
  if (nota !== "boa" && nota !== "meio" && nota !== "ruim") return { erro: "Escolha como estava a marmita" };
  if (nota === "boa") return { nota, pratos: [], motivos: [], comentario: null };
  const dela = new Set([...p.pratos, p.proteina, p.salada].filter(Boolean));
  const pratos = textos(body?.pratos).filter((x) => dela.has(x));
  if (!pratos.length) return { erro: "Toque no que não estava bom" };
  return { nota, pratos, motivos: textos(body?.motivos).filter((x) => MOTIVOS.includes(x)), comentario: curto(body?.comentario, 300) };
}

export function lerErrada(body: Record<string, unknown> | null): { erro: string } | { tipo: TipoErrada; comentario: string | null } {
  const tipo = String(body?.tipo ?? "");
  if (!Object.hasOwn(ERRADAS, tipo)) return { erro: "Escolha o que aconteceu" };
  return { tipo: tipo as TipoErrada, comentario: curto(body?.comentario, 300) };
}

/** Foto que o app manda (JPEG já reduzido no celular). Fora disso, null. */
export function fotoDoEnvio(v: unknown): Buffer | null {
  const inicio = "data:image/jpeg;base64,";
  if (typeof v !== "string" || !v.startsWith(inicio) || v.length > 3_000_000) return null;
  const b = Buffer.from(v.slice(inicio.length), "base64");
  return b.length > 100 && b[0] === 0xff && b[1] === 0xd8 ? b : null;
}

export function lerVoto(body: Record<string, unknown> | null, opcoes: Opcao[]): { erro: string } | { mais: string[]; tira: string[]; sugestao: string | null } {
  const nomes = new Set(opcoes.map((o) => o.nome));
  const mais = textos(body?.mais).filter((x) => nomes.has(x));
  const tira = textos(body?.tira).filter((x) => nomes.has(x) && !mais.includes(x));
  const sugestao = curto(body?.sugestao, 120);
  if (mais.length > MAX_ESCOLHAS || tira.length > MAX_ESCOLHAS) return { erro: `Escolha no máximo ${MAX_ESCOLHAS} pratos` };
  if (!mais.length && !tira.length && !sugestao) return { erro: "Escolha pelo menos um prato" };
  return { mais, tira, sugestao };
}

const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const JANELA_ABRE = 180;
/** Com menos que isto não vale mais avisar que está fechando. */
const MINIMO_FECHA = 4;

/** Qual aviso deve sair agora, e para qual dia de entrega. */
export function avisosDevidos(cfg: Cfg, ag: Agora, minutosAntes: number): { tipo: "abre" | "fecha"; data: string; faltam: number }[] {
  const saida: { tipo: "abre" | "fecha"; data: string; faltam: number }[] = [];
  const hora = min(ag.hora);
  const faltam = min(cfg.horaLimite) - hora;
  if (minutosAntes > 0 && faltam >= MINIMO_FECHA && faltam <= minutosAntes && !semEntrega(cfg, ag.data) && temCardapio(cfg, ag.data)) {
    saida.push({ tipo: "fecha", data: ag.data, faltam });
  }
  // Domingo ou feriado com pedido aberto desde a véspera não reabre: só avisa
  // no próprio dia em que abriu. Se o cardápio atrasar, tenta por 3 horas.
  const desde = hora - min(cfg.horaAbertura);
  if (desde >= 0 && desde < JANELA_ABRE && !semEntrega(cfg, ag.data)) {
    const { alvo, aberto } = janelaPedido(cfg, ag);
    if (aberto && alvo > ag.data && temCardapio(cfg, alvo)) saida.push({ tipo: "abre", data: alvo, faltam: 0 });
  }
  return saida;
}

export type Avaliacao = { pedido_id: string; data: string; nota: Nota; pratos: string[]; motivos: string[] };

export function resumoDias(avs: Pick<Avaliacao, "data" | "nota">[], dias: string[]) {
  return dias.map((data) => {
    const n = (q: Nota) => avs.filter((a) => a.data === data && a.nota === q).length;
    return { data, boa: n("boa"), meio: n("meio"), ruim: n("ruim") };
  });
}

/** O pior dia: maior parte de respostas que não foram "boa". Só com 3 ou mais respostas e alguma queixa. */
export function piorDia(dias: ReturnType<typeof resumoDias>): string | null {
  const c = dias.map((d) => ({ data: d.data, t: d.boa + d.meio + d.ruim, q: d.meio + d.ruim })).filter((d) => d.t >= 3 && d.q > 0).sort((a, b) => b.q / b.t - a.q / a.t);
  return c.length && (c.length === 1 || c[0].q / c[0].t > c[1].q / c[1].t) ? c[0].data : null;
}

/** Por prato: quantos comeram e responderam, quantos marcaram, e o motivo que mais aparece. */
export function resumoPratos(avs: Avaliacao[], pedidos: Map<string, PedidoDaPessoa>) {
  const m = new Map<string, { nome: string; comeram: number; queixas: number; motivos: Map<string, number>; dias: Set<string> }>();
  for (const a of avs) {
    const p = pedidos.get(a.pedido_id);
    if (!p) continue;
    const marcados = new Set(a.pratos.map(chavePrato));
    const vistos = new Set<string>();
    for (const nome of [...p.pratos, p.proteina, p.salada].filter(Boolean)) {
      const k = chavePrato(nome);
      if (!k || vistos.has(k)) continue;
      vistos.add(k);
      const x = m.get(k) ?? { nome: capital(nome), comeram: 0, queixas: 0, motivos: new Map<string, number>(), dias: new Set<string>() };
      x.comeram++;
      if (marcados.has(k)) { x.queixas++; x.dias.add(a.data); for (const q of a.motivos) x.motivos.set(q, (x.motivos.get(q) ?? 0) + 1); }
      m.set(k, x);
    }
  }
  return [...m.values()].filter((x) => x.queixas > 0)
    .sort((a, b) => b.queixas - a.queixas || b.queixas / b.comeram - a.queixas / a.comeram)
    .map((x) => ({ nome: x.nome, comeram: x.comeram, queixas: x.queixas, dias: [...x.dias].sort(), motivo: [...x.motivos].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null }));
}

export function resumoVotos(votos: { mais: string[]; tira: string[] }[], opcoes: Opcao[]) {
  return opcoes.map((o) => ({ nome: o.nome, mais: votos.filter((v) => v.mais.includes(o.nome)).length, tira: votos.filter((v) => v.tira.includes(o.nome)).length }))
    .filter((o) => o.mais + o.tira > 0).sort((a, b) => (b.mais - b.tira) - (a.mais - a.tira) || b.mais - a.mais);
}
