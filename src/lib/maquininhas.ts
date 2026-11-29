// Conferência das maquininhas (Rafael, 29/11/2026): o mesmo trabalho que a
// Sifra faz, feito aqui. De um lado o que PASSOU na máquina (vendas do pinpad
// em tef_transacoes + cartão lançado no caixa sem o pinpad); do outro o que
// CAIU NA CONTA (créditos do extrato OFX em transacoes_banco). Cada depósito é
// reconhecido pela descrição ("SICREDI DEBITO MASTER-…", "BANRI A VISTA",
// "TED … ALELO S.A."), cada venda ganha o dia em que deveria cair, e a
// diferença entre o vendido e o recebido é a taxa que cada um cobrou.
//
// Regras puras (sem banco): a tela /financeiro/maquininhas busca e chama.

export type Tipo = "debito" | "credito" | "voucher";
/** d1: cai no dia útil seguinte · semanal: as vendas de segunda a domingo caem
 *  na segunda seguinte (antecipação automática do Sicredi) · livre: cada um
 *  paga no seu ciclo, só confere o total do mês. */
export type Regra = "d1" | "semanal" | "livre";

export type Grupo = { chave: string; nome: string; maquina: string; tipo: Tipo; regra: Regra; banco: string };

export const GRUPOS: Grupo[] = [
  { chave: "Sicredi|debito", nome: "Sicredi · débito", maquina: "Sicredi", tipo: "debito", regra: "d1", banco: "Sicredi" },
  { chave: "Sicredi|credito", nome: "Sicredi · crédito", maquina: "Sicredi", tipo: "credito", regra: "semanal", banco: "Sicredi" },
  { chave: "Sicredi|voucher", nome: "Sicredi · vale e outras bandeiras", maquina: "Sicredi", tipo: "voucher", regra: "livre", banco: "Sicredi" },
  { chave: "Vero|debito", nome: "Vero · débito", maquina: "Vero", tipo: "debito", regra: "d1", banco: "Banrisul" },
  { chave: "Vero|credito", nome: "Vero · crédito", maquina: "Vero", tipo: "credito", regra: "livre", banco: "Banrisul" },
  { chave: "Vero|voucher", nome: "Vero · Banricard", maquina: "Vero", tipo: "voucher", regra: "livre", banco: "Banrisul" },
  { chave: "Lecard|voucher", nome: "Lecard", maquina: "Lecard", tipo: "voucher", regra: "livre", banco: "Sicredi" },
  { chave: "Alelo|voucher", nome: "Alelo", maquina: "Alelo", tipo: "voucher", regra: "livre", banco: "Sicredi" },
  { chave: "VR|voucher", nome: "VR", maquina: "VR", tipo: "voucher", regra: "livre", banco: "Sicredi" },
  { chave: "Pluxee|voucher", nome: "Pluxee (Sodexo)", maquina: "Pluxee", tipo: "voucher", regra: "livre", banco: "Sicredi" },
  { chave: "Ticket|voucher", nome: "Ticket", maquina: "Ticket", tipo: "voucher", regra: "livre", banco: "Sicredi" },
];
export const grupoPorChave = new Map(GRUPOS.map((g) => [g.chave, g]));

// ── Taxas combinadas ────────────────────────────────────────────────────────
// Ponto de partida: o relatório da Sifra de outubro/2026 (MDR por bandeira).
// Nos vales, a média do mês (PAT 3,6% misturado com auxílio 6,5–6,9%), porque
// a venda não diz se o cartão é PAT. Dá pra trocar sem publicar: pdv_config
// "maquininha_taxas" = {"Sicredi|credito|Elo": 3.45, "Alelo|voucher|*": 4.1}.
export const TAXAS_PADRAO: Record<string, number> = {
  "Sicredi|debito|*": 0.99,
  "Sicredi|debito|Elo": 2.45,
  "Sicredi|credito|*": 1.53,
  "Sicredi|credito|Elo": 3.45,
  "Sicredi|credito|Amex": 3.45,
  "Sicredi|credito|Hipercard": 3.45,
  "Sicredi|voucher|*": 2.93,
  "Sicredi|voucher|Cabal": 3.6,
  "Vero|debito|*": 1.59,
  "Vero|debito|Banricompras": 1.49,
  "Vero|credito|*": 2.99,
  "Vero|voucher|*": 3.67,
  "Lecard|voucher|*": 4.5,
  "Alelo|voucher|*": 4.09,
  "VR|voucher|*": 6.56,
  "Pluxee|voucher|*": 6.0,
  "Ticket|voucher|*": 3.74,
};
/** Antecipação do crédito no Sicredi, por cima da taxa da bandeira (out/2026:
 *  R$ 937 sobre R$ 98,7 mil de crédito ≈ 0,95%). Chave "Sicredi|antecipacao". */
export const ANTECIPACAO_PADRAO = 0.95;

export type Taxas = { pct: Record<string, number>; antecipacao: number };

export function lerTaxas(cfg: Record<string, string>): Taxas {
  const pct = { ...TAXAS_PADRAO };
  let antecipacao = ANTECIPACAO_PADRAO;
  try {
    const extra = JSON.parse(cfg.maquininha_taxas || "{}") as Record<string, unknown>;
    for (const [k, v] of Object.entries(extra)) {
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > 20) continue;
      if (k === "Sicredi|antecipacao") antecipacao = n;
      else if (k.split("|").length === 3) pct[k] = n;
    }
  } catch {
    /* config quebrada: fica o padrão */
  }
  return { pct, antecipacao };
}

/** Custos fixos das máquinas por mês, descontados dos depósitos (por isso não
 *  aparecem no extrato como saída). Out/2026 pela Sifra. `vale`: vai pra linha
 *  "Tickets" do DRE; os outros, pra "Cartão de Crédito e Débito". Dá pra trocar
 *  em pdv_config "maquininha_fixos" = [{"nome":"…","valor":143.5,"vale":false}]. */
export type Fixo = { nome: string; valor: number; vale: boolean };
export const FIXOS_PADRAO: Fixo[] = [
  { nome: "Aluguel da máquina Sicredi", valor: 143.5, vale: false },
  { nome: "Aluguel da máquina Vero", valor: 319.2, vale: false },
  { nome: "Conectividade Vero", valor: 25, vale: false },
  { nome: "Conectividade Lecard", valor: 66.5, vale: true },
];

export function lerFixos(cfg: Record<string, string>): Fixo[] {
  if (!cfg.maquininha_fixos) return FIXOS_PADRAO;
  try {
    const lista = JSON.parse(cfg.maquininha_fixos) as unknown;
    if (!Array.isArray(lista)) return FIXOS_PADRAO;
    return lista
      .map((f) => ({ nome: String((f as Fixo)?.nome ?? "").trim().slice(0, 60), valor: Number((f as Fixo)?.valor), vale: !!(f as Fixo)?.vale }))
      .filter((f) => f.nome && Number.isFinite(f.valor) && f.valor > 0);
  } catch {
    return FIXOS_PADRAO;
  }
}

/** Taxa do mês pro DRE: o que as máquinas ficaram das vendas (taxa combinada
 *  sobre o que passou) mais os fixos, separado em cartão e vales. */
export function taxaDoMes(grupos: ResumoGrupo[], fixos: Fixo[]): { cartao: number; vales: number; vendido: number } {
  let cartao = 0;
  let vales = 0;
  let vendido = 0;
  for (const g of grupos) {
    vendido += g.vendido;
    if (g.grupo.tipo === "voucher") vales += g.taxaEsperada;
    else cartao += g.taxaEsperada;
  }
  if (vendido > 0)
    for (const f of fixos) {
      if (f.vale) vales += f.valor;
      else cartao += f.valor;
    }
  return { cartao: r2(cartao), vales: r2(vales), vendido: r2(vendido) };
}

/** Taxa total (%) que a venda paga: a da bandeira (ou a geral do grupo) e, no
 *  crédito do Sicredi, a antecipação por cima. */
export function taxaDaVenda(t: Taxas, grupo: string, bandeira: string): number {
  const base = t.pct[`${grupo}|${bandeira}`] ?? t.pct[`${grupo}|*`] ?? 0;
  return grupo === "Sicredi|credito" ? base + t.antecipacao : base;
}

// ── Bandeiras ───────────────────────────────────────────────────────────────
export function nomeBandeira(b: string | null | undefined): string {
  const s = (b ?? "").trim();
  if (!s) return "Sem bandeira";
  if (/master|maestro/i.test(s)) return "Master";
  if (/visa/i.test(s)) return "Visa";
  if (/^elo/i.test(s)) return "Elo";
  if (/amex|american/i.test(s)) return "Amex";
  if (/hiper/i.test(s)) return "Hipercard";
  if (/cabal/i.test(s)) return "Cabal";
  if (/banricompras|^banrisul$/i.test(s)) return "Banricompras";
  return s.replace(/\s+/g, " ");
}

// ── O que passou: venda do pinpad ───────────────────────────────────────────
export type Classe = { grupo: string; bandeira: string };

/** Venda do pinpad → máquina/tipo/bandeira. Pix (Shipay) fica de fora: não tem taxa. */
export function grupoDaVendaTef(rede: string | null, produto: string | null, bandeira: string | null): Classe | null {
  const r = (rede ?? "").toLowerCase();
  const p = (produto ?? "").toLowerCase();
  const b = bandeira ?? "";
  if (r.includes("shipay") || p.includes("pix")) return null;
  if (r.includes("vero")) {
    if (p.includes("convenio") || p.includes("voucher") || /banricard/i.test(b)) return { grupo: "Vero|voucher", bandeira: "Banricard" };
    if (p.includes("credito")) return { grupo: "Vero|credito", bandeira: nomeBandeira(b) };
    return { grupo: "Vero|debito", bandeira: nomeBandeira(b) };
  }
  if (p.includes("voucher")) {
    if (/lecard|le card/i.test(b)) return { grupo: "Lecard|voucher", bandeira: "Lecard" };
    if (/alelo/i.test(b)) return { grupo: "Alelo|voucher", bandeira: "Alelo" };
    if (/^vr\b|^vr$/i.test(b)) return { grupo: "VR|voucher", bandeira: "VR" };
    if (/sodexo|pluxee/i.test(b)) return { grupo: "Pluxee|voucher", bandeira: "Pluxee" };
    if (/ticket/i.test(b)) return { grupo: "Ticket|voucher", bandeira: "Ticket" };
    return { grupo: "Sicredi|voucher", bandeira: nomeBandeira(b) };
  }
  if (p.includes("credito")) return { grupo: "Sicredi|credito", bandeira: nomeBandeira(b) };
  if (p.includes("debito")) return { grupo: "Sicredi|debito", bandeira: nomeBandeira(b) };
  return null;
}

/** Cartão lançado no caixa SEM o pinpad (maquininha avulsa, motoboy): conta
 *  como Sicredi, que é a máquina avulsa da casa. Vale sem bandeira não entra
 *  (não dá pra saber de qual empresa é). */
export function grupoDaVendaAvulsa(forma: string | null, bandeira: string | null): Classe | null {
  const f = (forma ?? "").toLowerCase();
  if (f.includes("pix")) return null;
  if (f.includes("débito") || f.includes("debito")) return { grupo: "Sicredi|debito", bandeira: nomeBandeira(bandeira) };
  if (f.includes("crédito") || f.includes("credito") || f === "cartão" || f === "cartao")
    return { grupo: "Sicredi|credito", bandeira: nomeBandeira(bandeira) };
  return null;
}

// ── O que caiu: depósito do extrato ─────────────────────────────────────────
/** Crédito do extrato → máquina/tipo/bandeira, ou null se não é de maquininha. */
export function grupoDoDeposito(descricao: string | null, banco: string | null): Classe | null {
  const d = (descricao ?? "").toUpperCase().replace(/\s+/g, " ");
  const bk = (banco ?? "").toLowerCase();
  let m = d.match(/^SICREDI (?:ANTEC|ANTECIPACAO) ([A-Z]+)/);
  if (m) return { grupo: "Sicredi|credito", bandeira: nomeBandeira(m[1]) };
  if (/^SICREDI CREDITO VOUCHER/.test(d)) return { grupo: "Sicredi|voucher", bandeira: "Visa" };
  m = d.match(/^SICREDI CREDITO ([A-Z]+)/);
  if (m) return { grupo: "Sicredi|credito", bandeira: nomeBandeira(m[1]) };
  m = d.match(/^SICREDI DEBITO ([A-Z]+)/);
  if (m) return { grupo: "Sicredi|debito", bandeira: nomeBandeira(m[1]) };
  if (/^SUB CR OUTRAS BAND/.test(d)) return { grupo: "Sicredi|voucher", bandeira: /CBL/.test(d) ? "Cabal" : "Outras" };
  if (bk.includes("banrisul") || /^(BANRI|VERO|CREDITO VERO)/.test(d)) {
    if (/^BANRI A VISTA|^VERO PRAZO/.test(d)) return { grupo: "Vero|debito", bandeira: "Banricompras" };
    if (/^VERO DEBITO/.test(d)) return { grupo: "Vero|debito", bandeira: "Outras" };
    if (/^CREDITO VERO/.test(d)) return { grupo: "Vero|credito", bandeira: "Outras" };
    if (/^VERO BANRICARD/.test(d)) return { grupo: "Vero|voucher", bandeira: "Banricard" };
  }
  if (/LE ?CARD ADMINISTRADORA/.test(d)) return { grupo: "Lecard|voucher", bandeira: "Lecard" };
  if (/ALELO S\.?A/.test(d)) return { grupo: "Alelo|voucher", bandeira: "Alelo" };
  if (/VR BENEFICIOS/.test(d)) return { grupo: "VR|voucher", bandeira: "VR" };
  if (/PLUXEE|SODEXO/.test(d)) return { grupo: "Pluxee|voucher", bandeira: "Pluxee" };
  if (/TICKET SERVICOS/.test(d)) return { grupo: "Ticket|voucher", bandeira: "Ticket" };
  return null;
}

// ── Dias úteis dos bancos ───────────────────────────────────────────────────
const isoUTC = (d: Date) => d.toISOString().slice(0, 10);
export function somarDiasISO(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return isoUTC(d);
}
const diaDaSemana = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

function pascoa(ano: number): string {
  // Algoritmo de Meeus/Jones/Butcher.
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}
const cacheFeriados = new Map<number, Set<string>>();
/** Feriados nacionais em que banco não abre (Carnaval incluso). */
export function feriadosBancarios(ano: number): Set<string> {
  const pronto = cacheFeriados.get(ano);
  if (pronto) return pronto;
  const p = pascoa(ano);
  const s = new Set(
    ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"].map((md) => `${ano}-${md}`),
  );
  for (const n of [-48, -47, -2, 60]) s.add(somarDiasISO(p, n));
  cacheFeriados.set(ano, s);
  return s;
}
export function diaUtil(iso: string): boolean {
  const w = diaDaSemana(iso);
  return w !== 0 && w !== 6 && !feriadosBancarios(Number(iso.slice(0, 4))).has(iso);
}
export function proximoDiaUtil(iso: string): string {
  let d = somarDiasISO(iso, 1);
  while (!diaUtil(d)) d = somarDiasISO(d, 1);
  return d;
}
/** Dia em que a venda deveria cair na conta (null na regra livre). */
export function diaDoPagamento(regra: Regra, venda: string): string | null {
  if (regra === "d1") return proximoDiaUtil(venda);
  if (regra === "semanal") {
    const w = diaDaSemana(venda); // segunda da semana seguinte
    const seg = somarDiasISO(venda, w === 0 ? 1 : 8 - w);
    return diaUtil(seg) ? seg : proximoDiaUtil(seg);
  }
  return null;
}

/** Data de Brasília (sem horário de verão desde 2019) de um timestamp. */
export const diaSP = (ts: string) => isoUTC(new Date(Date.parse(ts) - 3 * 3600e3));

// ── Conferência ─────────────────────────────────────────────────────────────
export type Venda = { dia: string; grupo: string; bandeira: string; valor: number; avulsa: boolean };
export type Deposito = { dia: string; grupo: string; bandeira: string; valor: number; banco: string; descricao: string };

export type LinhaPagamento = {
  /** primeiro e último dia de pagamento juntados nesta linha */
  de: string;
  ate: string;
  /** dias de venda que deveriam cair aqui */
  vendas: string[];
  bruto: number;
  esperado: number;
  recebido: number;
  diferenca: number;
  situacao: "ok" | "a_mais" | "a_menos" | "nao_caiu" | "sem_extrato";
};

export type ResumoGrupo = {
  grupo: Grupo;
  bandeiras: { bandeira: string; bruto: number; taxa: number }[];
  vendido: number;
  avulso: number;
  taxaEsperada: number;
  recebido: number;
  /** taxa que de fato ficou com a máquina, nas linhas que fecharam (%) */
  taxaCobrada: number | null;
  linhas: LinhaPagamento[];
  aReceber: number;
  divergencias: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Junta vendas e depósitos de um mês.
 * - `mes`: AAAA-MM. Vendas do mês contam no "vendido"; nas regras d1/semanal
 *   entram também as vendas do fim do mês anterior que caem neste mês.
 * - `extratoAte`: último dia importado do extrato por banco (o que vence depois
 *   disso aparece como "falta o extrato", não como "não caiu").
 */
export function conferir(
  mes: string,
  vendas: Venda[],
  depositos: Deposito[],
  taxas: Taxas,
  extratoAte: Record<string, string | undefined>,
): ResumoGrupo[] {
  const ini = `${mes}-01`;
  const fimMes = fimDoMes(mes);
  const doMes = (d: string) => d >= ini && d <= fimMes;
  const out: ResumoGrupo[] = [];

  for (const g of GRUPOS) {
    const vs = vendas.filter((v) => v.grupo === g.chave);
    const ds = depositos.filter((d) => d.grupo === g.chave);
    const vsMes = vs.filter((v) => doMes(v.dia));
    if (!vsMes.length && !ds.some((d) => doMes(d.dia))) continue;

    const porBand = new Map<string, number>();
    for (const v of vsMes) porBand.set(v.bandeira, (porBand.get(v.bandeira) ?? 0) + v.valor);
    const bandeiras = [...porBand]
      .map(([bandeira, bruto]) => ({ bandeira, bruto: r2(bruto), taxa: taxaDaVenda(taxas, g.chave, bandeira) }))
      .sort((a, b) => b.bruto - a.bruto);
    const vendido = r2(vsMes.reduce((s, v) => s + v.valor, 0));
    const avulso = r2(vsMes.filter((v) => v.avulsa).reduce((s, v) => s + v.valor, 0));
    const taxaEsperada = r2(vsMes.reduce((s, v) => s + (v.valor * taxaDaVenda(taxas, g.chave, v.bandeira)) / 100, 0));
    const ate = extratoAte[g.banco];

    let linhas: LinhaPagamento[] = [];
    let aReceber = 0;
    let recebido = 0;
    if (g.regra === "livre") {
      recebido = r2(ds.filter((d) => doMes(d.dia)).reduce((s, d) => s + d.valor, 0));
    } else {
      // Esperado por dia de pagamento.
      type Acc = { vendas: Set<string>; bruto: number; esperado: number; recebido: number };
      const dias = new Map<string, Acc>();
      const acc = (d: string) => {
        let a = dias.get(d);
        if (!a) dias.set(d, (a = { vendas: new Set(), bruto: 0, esperado: 0, recebido: 0 }));
        return a;
      };
      for (const v of vs) {
        const pg = diaDoPagamento(g.regra, v.dia)!;
        if (pg < ini) continue; // venda do mês passado já paga no mês passado
        if (ate && pg > ate) {
          if (doMes(v.dia)) aReceber += v.valor * (1 - taxaDaVenda(taxas, g.chave, v.bandeira) / 100);
          continue;
        }
        const a = acc(pg);
        a.vendas.add(v.dia);
        a.bruto += v.valor;
        a.esperado += v.valor * (1 - taxaDaVenda(taxas, g.chave, v.bandeira) / 100);
      }
      for (const d of ds) {
        if (d.dia < ini) continue;
        acc(d.dia).recebido += d.valor;
      }
      // Cada dia de pagamento é uma linha. Se o dia não bate sozinho mas bate
      // somado aos dias seguintes (o banco creditou um dia depois, ou pagou dois
      // dias de uma vez), junta numa linha só — até 4 dias de distância.
      const ordem = [...dias.keys()].sort();
      const bate = (esp: number, rec: number) => rec > 0 && Math.abs(rec - esp) <= Math.max(1, esp * 0.005);
      for (let i = 0; i < ordem.length; ) {
        let fim = i;
        let e = 0;
        let r = 0;
        for (let j = i; j < ordem.length && ordem[j] <= somarDiasISO(ordem[i], 4); j++) {
          e += dias.get(ordem[j])!.esperado;
          r += dias.get(ordem[j])!.recebido;
          if (bate(e, r)) {
            fim = j;
            break;
          }
        }
        const ks = ordem.slice(i, fim + 1);
        const l: LinhaPagamento = { de: ks[0], ate: ks[ks.length - 1], vendas: [], bruto: 0, esperado: 0, recebido: 0, diferenca: 0, situacao: "ok" };
        for (const k of ks) {
          const a = dias.get(k)!;
          l.vendas.push(...[...a.vendas].sort());
          l.bruto += a.bruto;
          l.esperado += a.esperado;
          l.recebido += a.recebido;
        }
        l.bruto = r2(l.bruto);
        l.esperado = r2(l.esperado);
        l.recebido = r2(l.recebido);
        l.diferenca = r2(l.recebido - l.esperado);
        l.situacao = l.recebido === 0 && l.esperado > 0 ? "nao_caiu" : bate(l.esperado, l.recebido) ? "ok" : l.diferenca > 0 ? "a_mais" : "a_menos";
        linhas.push(l);
        i = fim + 1;
      }
      // Linha sem depósito cujo dia ainda não chegou no extrato.
      linhas = linhas.map((l) => (l.situacao === "nao_caiu" && (!ate || l.ate > ate) ? { ...l, situacao: "sem_extrato" } : l));
      recebido = r2(linhas.reduce((s, l) => s + l.recebido, 0));
    }

    const fechadas = linhas.filter((l) => l.situacao === "ok" && l.bruto > 0);
    const brutoF = fechadas.reduce((s, l) => s + l.bruto, 0);
    const recF = fechadas.reduce((s, l) => s + l.recebido, 0);
    out.push({
      grupo: g,
      bandeiras,
      vendido,
      avulso,
      taxaEsperada,
      recebido,
      taxaCobrada: brutoF > 0 ? r2(((brutoF - recF) / brutoF) * 100) : null,
      linhas,
      aReceber: r2(aReceber),
      divergencias: linhas.filter((l) => l.situacao === "a_menos" || l.situacao === "nao_caiu" || l.situacao === "a_mais").length,
    });
  }
  return out;
}

/** Último dia do mês AAAA-MM. */
export function fimDoMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  const prox = m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`;
  return somarDiasISO(prox, -1);
}

// ── Relatório do mês, no formato do da Sifra ────────────────────────────────
export type LinhaRelatorio = { maquina: string; bandeira: string; produto: string; bruto: number; taxa: number; desconto: number; liquido: number };
export type Relatorio = {
  vendas: LinhaRelatorio[];
  adicionais: { nome: string; valor: number }[];
  porProduto: { produto: string; bruto: number; parteBruto: number; despesas: number; parteDespesas: number }[];
  vales: { maquina: string; bruto: number; despesas: number; taxa: number }[];
  bruto: number;
  despesas: number;
  taxaMedia: number;
  liquido: number;
};

const NOME_PRODUTO: Record<Tipo, string> = { credito: "Crédito", debito: "Débito", voucher: "Vale" };

/** Monta o relatório do mês: vendas por máquina/bandeira com a taxa da bandeira
 *  (sem a antecipação), as despesas adicionais (antecipação + aluguel e
 *  conectividade), a taxa média por produto e a dos vales. O total de despesas
 *  bate com taxaDoMes (é o que vai pro DRE). */
export function relatorioDoMes(grupos: ResumoGrupo[], taxas: Taxas, fixos: Fixo[]): Relatorio {
  const vendas: LinhaRelatorio[] = [];
  let antecipacao = 0;
  for (const g of grupos)
    for (const b of g.bandeiras) {
      const ant = g.grupo.chave === "Sicredi|credito" ? taxas.antecipacao : 0;
      const taxa = b.taxa - ant;
      const desconto = r2((b.bruto * taxa) / 100);
      antecipacao += (b.bruto * ant) / 100;
      vendas.push({ maquina: g.grupo.maquina, bandeira: b.bandeira, produto: NOME_PRODUTO[g.grupo.tipo], bruto: b.bruto, taxa, desconto, liquido: r2(b.bruto - desconto) });
    }
  vendas.sort((a, b) => a.maquina.localeCompare(b.maquina) || a.produto.localeCompare(b.produto) || b.bruto - a.bruto);
  const bruto = r2(vendas.reduce((s, v) => s + v.bruto, 0));
  const fixosMes = bruto > 0 ? fixos : [];
  const adicionais = [
    ...(antecipacao > 0 ? [{ nome: `Antecipação do crédito Sicredi (${String(taxas.antecipacao).replace(".", ",")}%)`, valor: r2(antecipacao) }] : []),
    ...fixosMes.map((f) => ({ nome: f.nome, valor: f.valor })),
  ];
  const despesas = r2(vendas.reduce((s, v) => s + v.desconto, 0) + adicionais.reduce((s, a) => s + a.valor, 0));

  // Por produto: como a Sifra, a antecipação e os fixos das máquinas ficam no
  // crédito; os fixos de vale (conectividade da Lecard etc.) ficam no vale.
  const porProdutoMap = new Map<string, { bruto: number; despesas: number }>();
  for (const p of ["Crédito", "Débito", "Vale"]) porProdutoMap.set(p, { bruto: 0, despesas: 0 });
  for (const v of vendas) {
    const p = porProdutoMap.get(v.produto)!;
    p.bruto += v.bruto;
    p.despesas += v.desconto;
  }
  porProdutoMap.get("Crédito")!.despesas += antecipacao;
  for (const f of fixosMes) porProdutoMap.get(f.vale ? "Vale" : "Crédito")!.despesas += f.valor;
  const porProduto = [...porProdutoMap]
    .filter(([, p]) => p.bruto > 0 || p.despesas > 0)
    .map(([produto, p]) => ({
      produto,
      bruto: r2(p.bruto),
      parteBruto: bruto ? (p.bruto / bruto) * 100 : 0,
      despesas: r2(p.despesas),
      parteDespesas: despesas ? (p.despesas / despesas) * 100 : 0,
    }));

  // Vales por empresa, com o fixo que leva o nome dela (ex.: "Conectividade Lecard").
  const valesMap = new Map<string, { bruto: number; despesas: number }>();
  for (const v of vendas.filter((x) => x.produto === "Vale")) {
    const nome = v.maquina === "Sicredi" ? "Sicredi (outras bandeiras)" : v.maquina === "Vero" ? "Banricard" : v.maquina;
    const a = valesMap.get(nome) ?? { bruto: 0, despesas: 0 };
    a.bruto += v.bruto;
    a.despesas += v.desconto;
    valesMap.set(nome, a);
  }
  for (const f of fixosMes.filter((x) => x.vale))
    for (const [nome, a] of valesMap) if (f.nome.toLowerCase().includes(nome.toLowerCase().split(" ")[0])) a.despesas += f.valor;
  const vales = [...valesMap]
    .map(([maquina, a]) => ({ maquina, bruto: r2(a.bruto), despesas: r2(a.despesas), taxa: a.bruto ? (a.despesas / a.bruto) * 100 : 0 }))
    .sort((a, b) => b.bruto - a.bruto);

  return { vendas, adicionais, porProduto, vales, bruto, despesas, taxaMedia: bruto ? (despesas / bruto) * 100 : 0, liquido: r2(bruto - despesas) };
}

/** Rótulo de uma chave de taxa ("Sicredi|credito|Elo" → "Sicredi · crédito · Elo"). */
export function rotuloTaxa(chave: string): string {
  const [maq, tipo, band] = chave.split("|");
  const t = tipo === "credito" ? "crédito" : tipo === "debito" ? "débito" : "vale";
  return `${maq} · ${t}${band === "*" ? "" : ` · ${band}`}`;
}
