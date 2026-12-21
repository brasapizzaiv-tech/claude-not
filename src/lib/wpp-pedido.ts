// Pedido pela conversa (etapa 4 da atendente do WhatsApp, migration 0362):
// regras puras, sem banco. A IA só PREENCHE o que o cliente pediu; quem confere
// o cardápio, calcula taxa e total, escreve o resumo e cria o pedido é o
// sistema (wpp-pedido-ia.ts). O pedido só nasce depois de o cliente responder
// SIM ao resumo que o sistema mandou.

export type ItemIA = { produto: string; qtd: number; pratos: string[]; carnes: string[]; outras: string[]; obs: string;
  /** Só na pizza: os sabores e a borda ("" = sem borda). Faltam no resumo guardado antes de 18/12/2026. */
  sabores?: string[]; borda?: string };
export const PASSOS = ["nenhum", "montando", "fechar", "confirmar"] as const;
export type Passo = (typeof PASSOS)[number];
export type PedidoIA = {
  passo: Passo;
  itens: ItemIA[];
  tipo: "" | "entrega" | "retirada";
  rua: string; numero: string; bairro: string; complemento: string; cidade: string; referencia: string;
  pagamento: string;
  trocoPara: number;
  horario: string; // "" = para agora; "HH:MM" = agendado para hoje
  nome: string;
};

const TEXTO = { type: "string" } as const;
const LISTA = { type: "array", items: TEXTO } as const;

/** O pedaço "pedido" da resposta da IA (entra no esquema só com o interruptor ligado). */
export const ESQUEMA_PEDIDO = {
  type: "object",
  properties: {
    passo: { type: "string", enum: [...PASSOS] },
    itens: {
      type: "array",
      items: {
        type: "object",
        properties: { produto: TEXTO, qtd: { type: "integer" }, pratos: LISTA, carnes: LISTA, outras: LISTA, sabores: LISTA, borda: TEXTO, obs: TEXTO },
        required: ["produto", "qtd", "pratos", "carnes", "outras", "sabores", "borda", "obs"],
        additionalProperties: false,
      },
    },
    tipo: { type: "string", enum: ["", "entrega", "retirada"] },
    rua: TEXTO, numero: TEXTO, bairro: TEXTO, complemento: TEXTO, cidade: TEXTO, referencia: TEXTO,
    pagamento: TEXTO,
    troco_para: { type: "number" },
    horario: TEXTO,
    nome: TEXTO,
  },
  required: ["passo", "itens", "tipo", "rua", "numero", "bairro", "complemento", "cidade", "referencia", "pagamento", "troco_para", "horario", "nome"],
  additionalProperties: false,
} as const;

const txt = (v: unknown, max = 120) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const lista = (v: unknown) => (Array.isArray(v) ? v.map((x) => txt(x, 80)).filter(Boolean).slice(0, 12) : []);

/** Lê o "pedido" que a IA devolveu. null = não veio ou não dá pra usar. */
export function lerPedidoIA(v: unknown): PedidoIA | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!PASSOS.includes(o.passo as Passo)) return null;
  const itens: ItemIA[] = (Array.isArray(o.itens) ? o.itens : []).slice(0, 12).flatMap((x) => {
    if (!x || typeof x !== "object") return [];
    const i = x as Record<string, unknown>;
    const produto = txt(i.produto, 80);
    if (!produto) return [];
    const qtd = Math.min(20, Math.max(1, Math.round(Number(i.qtd) || 1)));
    return [{ produto, qtd, pratos: lista(i.pratos), carnes: lista(i.carnes), outras: lista(i.outras), sabores: lista(i.sabores), borda: txt(i.borda, 80), obs: txt(i.obs, 200) }];
  });
  const troco = Number(o.troco_para ?? o.trocoPara);
  return {
    passo: o.passo as Passo, itens,
    tipo: o.tipo === "entrega" || o.tipo === "retirada" ? o.tipo : "",
    rua: txt(o.rua), numero: txt(o.numero, 20), bairro: txt(o.bairro, 80), complemento: txt(o.complemento, 80), cidade: txt(o.cidade, 60), referencia: txt(o.referencia),
    pagamento: txt(o.pagamento, 60),
    trocoPara: Number.isFinite(troco) && troco > 0 ? Math.round(troco * 100) / 100 : 0,
    horario: txt(o.horario, 10), nome: txt(o.nome, 60),
  };
}

// ---------------------------------------------------------------- nomes

/** Sem acento, sem caixa, sem pontuação: "SALADA: Beterraba" = "salada beterraba". */
export const normNome = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const semPlural = (t: string) => t.split(" ").map((p) => (p.length > 3 && p.endsWith("s") ? p.slice(0, -1) : p)).join(" ");

export type Achado<T> = { um: T } | { varios: T[] } | null;

/**
 * Acha um nome numa lista: igual (sem acento/caixa); senão, o ÚNICO que contém
 * o que foi dito ("frango" → "Frango grelhado"). Dois ou mais contendo
 * ("arroz" → branco, integral) não é chute: devolve os candidatos.
 * `exato` = só aceita a opção que CONTÉM o que foi dito, nunca o contrário: numa
 * lista de sabores, "Frango com Bacon" (que não existe) não pode virar "Bacon".
 */
export function acharNome<T extends { nome: string }>(opcoes: T[], dito: string, exato = false): Achado<T> {
  const d = semPlural(normNome(dito));
  if (!d) return null;
  const igual = opcoes.filter((o) => semPlural(normNome(o.nome)) === d);
  if (igual.length >= 1) return { um: igual[0] };
  const contem = opcoes.filter((o) => {
    const n = semPlural(normNome(o.nome));
    return ` ${n} `.includes(` ${d} `) || (!exato && ` ${d} `.includes(` ${n} `));
  });
  if (contem.length === 1) return { um: contem[0] };
  if (contem.length > 1) return { varios: contem };
  return null;
}

// ---------------------------------------------------------------- o que dá pra anotar

export type OpcaoPedir = { id: string; nome: string; preco: number };
export type EscolhaPedir = { id: string; titulo: string; papel: "pratos" | "carnes" | "outras"; min: number; max: number; repete: boolean; opcoes: OpcaoPedir[] };
/** Produto que a IA pode anotar: marmita (com escolhas) ou item simples (sem). */
export type ProdutoPedir = { id: string; nome: string; preco: number; escolhas: EscolhaPedir[] };
export type FormaPedir = { nome: string; rotulo: string; tipo: string; explica?: string };
/** Um tamanho de pizza, com os sabores e as bordas à venda NELE (preço do sabor = a pizza inteira daquele sabor). */
export type PizzaPedir = { id: string; nome: string; maxSabores: number; sabores: OpcaoPedir[]; bordas: OpcaoPedir[] };
export type DadosPedir = { pizzas?: PizzaPedir[]; produtos: ProdutoPedir[]; formas: FormaPedir[]; cidades: string[] };

const reais = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;
const quantos = (e: Pick<EscolhaPedir, "min" | "max">) =>
  e.min > 0 && e.max > e.min ? `de ${e.min} a ${e.max}` : e.min > 0 && e.max === e.min ? `${e.min}` : e.max > 0 ? `até ${e.max}` : e.min > 0 ? `${e.min} ou mais` : "quantos quiser";

const mesmoNome = (a: string, b: string) => semPlural(normNome(a)) === semPlural(normNome(b));
/** O adicional pago que é a mesma comida desta opção ("Costelinha suína assada" da carne → a do grupo Adicionais). */
const adicionalDe = (escolhas: EscolhaPedir[], nome: string): OpcaoPedir | null =>
  escolhas.filter((e) => e.papel === "outras").flatMap((e) => e.opcoes).find((o) => o.preco > 0 && mesmoNome(o.nome, nome)) ?? null;
const temAMais = (p: ProdutoPedir, papel: "carnes" | "pratos") =>
  p.escolhas.some((e) => e.papel === papel && e.opcoes.some((o) => adicionalDe(p.escolhas, o.nome)));

/** O bloco "Pedido pela conversa" do que a IA sabe: só o que ela pode anotar. */
export function montarBlocoPedir(d: DadosPedir): string {
  const L: string[] = ["## Pedido pela conversa (o que você pode anotar)"];
  const marmitas = d.produtos.filter((p) => p.escolhas.length > 0);
  const simples = d.produtos.filter((p) => p.escolhas.length === 0);
  const pizzas = d.pizzas ?? [];
  if (marmitas.length === 0 && simples.length === 0 && pizzas.length === 0) {
    L.push("Agora não há nada que dê para anotar pela conversa: quem quer pedir recebe o link.");
    return L.join("\n");
  }
  L.push(`Só o que está neste bloco, com estes nomes. O resto do cardápio (${pizzas.length ? "" : "pizza, "}combo e o que não aparece aqui) continua pelo link.`);
  for (const m of marmitas) {
    L.push("", `### ${m.nome} (${reais(m.preco)})`);
    for (const e of m.escolhas) {
      const ops = e.opcoes.map((o) => (o.preco > 0 ? `${o.nome} (+${reais(o.preco)})` : o.nome)).join("; ");
      const campo = e.papel === "pratos" ? "pratos" : e.papel === "carnes" ? "carnes" : "outras";
      L.push(`- ${e.titulo} (${quantos(e)}${e.repete ? ", pode repetir" : ""}; vai no campo "${campo}"): ${ops || "nada disponível hoje"}.`);
    }
    // Segunda carne (21/12/2026): a cliente pediu duas e a atendente insistia em "só uma" ou oferecia outra marmita.
    for (const e of m.escolhas) {
      if (e.papel === "outras" || e.max < 1) continue;
      const pagos = e.opcoes.flatMap((o) => { const a = adicionalDe(m.escolhas, o.nome); return a ? [`${o.nome} +${reais(a.preco)}`] : []; });
      const oque = e.papel === "carnes" ? "Carne a mais" : "Prato quente a mais";
      if (pagos.length) L.push(`- ${oque}: PODE, como adicional pago: ${pagos.join("; ")}. Já vem com ${e.max}; o que passar disso é cobrado, e o sistema cobra sempre o mais barato dos escolhidos. Escreva todos em "${e.papel}".`);
      else if (e.papel === "carnes" && e.opcoes.length) {
        const onde = marmitas.filter((x) => x !== m && temAMais(x, "carnes")).map((x) => x.nome);
        L.push(`- ${oque}: esta marmita não tem${onde.length ? ` (quem quer mais carne pode pedir a ${juntar(onde)})` : ""}.`);
      }
    }
  }
  if (pizzas.length) {
    L.push("", "### Pizza (sabores, bordas e preços estão em \"Pizzas\", no cardápio acima)");
    for (const p of pizzas) L.push(`- ${p.nome}: ${p.maxSabores > 1 ? `de 1 a ${p.maxSabores} sabores` : "1 sabor"}${p.bordas.length ? ", borda recheada se o cliente quiser" : ", sem borda recheada"}.`);
    L.push("Em \"produto\" vai o tamanho, com o nome desta lista; em \"sabores\", os nomes dos sabores; em \"borda\", o nome da borda (vazio = sem borda).");
  }
  if (simples.length) {
    L.push("", "### Itens sem escolha (o preço está no cardápio acima)", `${simples.map((p) => p.nome).join("; ")}.`);
  }
  L.push("", "### Pagamento (escreva em \"pagamento\" o nome exato)");
  for (const f of d.formas) L.push(`- ${f.nome}${f.rotulo !== f.nome ? ` (diga ao cliente: "${f.rotulo}")` : ""}${f.explica ? `: ${f.explica}` : ""}`);
  if (d.cidades.length > 1) L.push("", `Entrega: a casa atende ${d.cidades.join(", ")}. Pergunte a cidade junto com o endereço.`);
  L.push("A taxa de entrega e o total quem calcula é o sistema, pelo endereço: não calcule nem prometa valor de taxa. A promoção da entrega (em \"Pedidos pelo link\") você pode contar.");
  return L.join("\n");
}

// ---------------------------------------------------------------- do que a IA anotou ao pedido

export type LinhaConversa =
  | { kind: "item"; itemId: string; qtd: number; obs?: string }
  | { kind: "combo"; itemId: string; opcaoIds: string[]; qtd: number; obs?: string }
  | { kind: "pizza"; tamanhoId: string; saborIds: string[]; bordaId: string | null; qtd: number; obs?: string };
/** Um item como vai no resumo (o preço entra depois, do cadastro). */
export type ItemResumo = { qtd: number; nome: string; partes: { titulo: string; nomes: string[] }[]; obs: string; preco?: number };
export type Resolvido = { ok: true; linhas: LinhaConversa[]; itens: ItemResumo[] } | { ok: false; mensagem: string };

const juntar = (nomes: string[]) => (nomes.length <= 1 ? nomes.join("") : `${nomes.slice(0, -1).join(", ")} ou ${nomes[nomes.length - 1]}`);

const semBorda = (t: string) => normNome(t).replace(/^(com )?bordas? (recheada )?((de|do|com) )?/, "").trim();

/** Uma pizza: tamanho, sabores (até o máximo do tamanho) e borda, só com o que está à venda naquele tamanho. */
function resolverPizzaDita(it: ItemIA, pizzas: PizzaPedir[], qtd: number): { ok: true; linha: LinhaConversa; resumo: ItemResumo } | { ok: false; mensagem: string } {
  const a = acharNome(pizzas, it.produto);
  if (!a || "varios" in a) return { ok: false, mensagem: `Qual o tamanho da pizza? Temos ${juntar((a && "varios" in a ? a.varios : pizzas).map((p) => p.nome))}.` };
  const p = a.um;
  const sabores: OpcaoPedir[] = [];
  for (const dito of it.sabores ?? []) {
    const s = acharNome(p.sabores, dito, true);
    if (!s) return { ok: false, mensagem: `Hoje não temos o sabor "${dito}" na ${p.nome}. Quer trocar por outro?` };
    if ("varios" in s) return { ok: false, mensagem: `O sabor "${dito}" pode ser ${juntar(s.varios.slice(0, 8).map((o) => o.nome))}. Qual você quer?` };
    if (!sabores.some((x) => x.id === s.um.id)) sabores.push(s.um);
  }
  if (sabores.length === 0) return { ok: false, mensagem: `Quais sabores você quer na ${p.nome}? ${p.maxSabores > 1 ? `Dá para escolher até ${p.maxSabores}.` : "Ela vai com 1 sabor."}` };
  if (sabores.length > p.maxSabores) return { ok: false, mensagem: `A ${p.nome} vai com até ${p.maxSabores} ${p.maxSabores === 1 ? "sabor" : "sabores"}, e você escolheu ${sabores.length}. Qual fica de fora?` };
  let borda: OpcaoPedir | null = null;
  const dita = semBorda(it.borda ?? "");
  if (dita && !/^(nao|sem|nenhuma|normal|tradicional|comum|simples)\b/.test(dita)) {
    if (p.bordas.length === 0) return { ok: false, mensagem: `A ${p.nome} não tem borda recheada. Pode ser sem borda?` };
    const b = acharNome(p.bordas.map((o) => ({ nome: semBorda(o.nome), o })), dita, true);
    if (!b) return { ok: false, mensagem: `Não temos a borda "${it.borda}" na ${p.nome}. Tem: ${p.bordas.map((o) => o.nome).join(", ")}.` };
    if ("varios" in b) return { ok: false, mensagem: `A borda pode ser ${juntar(b.varios.map((x) => x.o.nome))}. Qual você quer?` };
    borda = b.um.o;
  }
  return {
    ok: true,
    linha: { kind: "pizza", tamanhoId: p.id, saborIds: sabores.map((s) => s.id), bordaId: borda?.id ?? null, qtd, ...(it.obs ? { obs: it.obs } : {}) },
    resumo: {
      qtd, nome: p.nome, obs: it.obs,
      partes: [
        { titulo: sabores.length > 1 ? "Sabores" : "Sabor", nomes: sabores.map((s) => s.nome) },
        ...(borda ? [{ titulo: "Borda", nomes: [`${borda.nome.replace(/^borda (de )?/i, "")}${borda.preco > 0 ? ` (+${reais(borda.preco)}, já no preço)` : ""}`] }] : []),
      ],
    },
  };
}

/**
 * O cliente quis mais carnes (ou pratos quentes) do que vem na marmita: o que
 * passa vira adicional pago, se a casa vende aquela comida como adicional. Entre
 * os escolhidos, o mais barato é o cobrado. Não deu (nome em dúvida, sem
 * adicional): devolve como veio, e a conferência de sempre explica a regra.
 */
function passarParaAdicional(it: ItemIA, escolhas: EscolhaPedir[]): ItemIA {
  let saida = it;
  for (const papel of ["carnes", "pratos"] as const) {
    const grupos = escolhas.filter((e) => e.papel === papel);
    if (grupos.length !== 1 || grupos[0].max < 1) continue;
    const g = grupos[0];
    let ditos: OpcaoPedir[] = [];
    let claro = true;
    for (const nome of saida[papel]) {
      const a = acharNome(g.opcoes, nome);
      if (!a || "varios" in a) { claro = false; break; }
      ditos.push(a.um);
    }
    if (!claro) continue;
    if (!g.repete) ditos = ditos.filter((o, i) => ditos.findIndex((x) => x.id === o.id) === i);
    const sobra = ditos.length - g.max;
    if (sobra <= 0) continue;
    // Do mais barato para o mais caro; no empate sai o que o cliente falou por último.
    const pagos = ditos.map((o, i) => ({ i, extra: adicionalDe(escolhas, o.nome) })).filter((x): x is { i: number; extra: OpcaoPedir } => !!x.extra)
      .sort((a, b) => a.extra.preco - b.extra.preco || b.i - a.i).slice(0, sobra);
    if (pagos.length < sobra) continue;
    const saem = new Set(pagos.map((x) => x.i));
    saida = { ...saida, [papel]: ditos.filter((_, i) => !saem.has(i)).map((o) => o.nome), outras: [...saida.outras, ...pagos.map((x) => x.extra.nome)] };
  }
  return saida;
}

/**
 * Confere o que a IA anotou contra o que existe HOJE: produto, cada escolha e a
 * regra de cada grupo (mínimo, máximo, repetir). Qualquer coisa fora volta como
 * uma mensagem pronta para o cliente, e o pedido não segue.
 */
export function resolverItens(itens: ItemIA[], produtos: ProdutoPedir[], pizzas: PizzaPedir[] = []): Resolvido {
  if (itens.length === 0) return { ok: false, mensagem: "Me diz o que você quer pedir?" };
  const linhas: LinhaConversa[] = [];
  const resumo: ItemResumo[] = [];
  for (const anotado of itens) {
    let it = anotado;
    if (pizzas.length && ((it.sabores ?? []).length > 0 || acharNome(pizzas, it.produto))) {
      const z = resolverPizzaDita(it, pizzas, Math.min(20, Math.max(1, Math.round(it.qtd) || 1)));
      if (!z.ok) return z;
      linhas.push(z.linha);
      resumo.push(z.resumo);
      continue;
    }
    const ach = acharNome(produtos, it.produto);
    if (!ach) return { ok: false, mensagem: `Não consigo anotar "${it.produto}" por aqui. Pelo link dá para pedir o cardápio todo.` };
    if ("varios" in ach) return { ok: false, mensagem: `"${it.produto}" pode ser ${juntar(ach.varios.map((p) => p.nome))}. Qual você quer?` };
    const p = ach.um;
    const qtd = Math.min(20, Math.max(1, Math.round(it.qtd) || 1));
    if (p.escolhas.length === 0) {
      linhas.push({ kind: "item", itemId: p.id, qtd, ...(it.obs ? { obs: it.obs } : {}) });
      resumo.push({ qtd, nome: p.nome, partes: [], obs: it.obs });
      continue;
    }
    it = passarParaAdicional(it, p.escolhas);
    const escolhidas = new Map<string, OpcaoPedir[]>();
    const ditos: { nome: string; papel: EscolhaPedir["papel"] }[] = [
      ...it.pratos.map((nome) => ({ nome, papel: "pratos" as const })),
      ...it.carnes.map((nome) => ({ nome, papel: "carnes" as const })),
      ...it.outras.map((nome) => ({ nome, papel: "outras" as const })),
    ];
    for (const dito of ditos) {
      // Primeiro no grupo em que a IA pôs; se não está lá, nos outros (ela pode ter trocado o campo).
      const ordem = [...p.escolhas.filter((e) => e.papel === dito.papel), ...p.escolhas.filter((e) => e.papel !== dito.papel)];
      let pos = false;
      let duvida: string[] | null = null;
      for (const e of ordem) {
        const a = acharNome(e.opcoes, dito.nome);
        if (!a) continue;
        if ("varios" in a) { duvida ??= a.varios.map((o) => o.nome); continue; }
        const ja = escolhidas.get(e.id) ?? [];
        if (e.repete || !ja.some((o) => o.id === a.um.id)) ja.push(a.um);
        escolhidas.set(e.id, ja);
        pos = true;
        break;
      }
      if (pos) continue;
      if (duvida) return { ok: false, mensagem: `Na ${p.nome}, "${dito.nome}" pode ser ${juntar(duvida)}. Qual você quer?` };
      const doPapel = p.escolhas.filter((e) => e.papel === dito.papel).flatMap((e) => e.opcoes.map((o) => o.nome));
      return { ok: false, mensagem: `Hoje a ${p.nome} não tem "${dito.nome}".${doPapel.length ? ` Tem: ${doPapel.join(", ")}.` : ""}` };
    }
    for (const e of p.escolhas) {
      const n = (escolhidas.get(e.id) ?? []).length;
      const t = e.titulo.toLowerCase();
      if (n < e.min) {
        return { ok: false, mensagem: `Na ${p.nome} falta escolher ${t} (${quantos(e)}). Hoje tem: ${e.opcoes.map((o) => o.nome).join(", ")}.` };
      }
      if (e.max > 0 && n > e.max) {
        return { ok: false, mensagem: `Na ${p.nome} dá para escolher ${quantos(e)} em ${t}, e você escolheu ${n}. Qual fica de fora?` };
      }
    }
    const ids = p.escolhas.flatMap((e) => (escolhidas.get(e.id) ?? []).map((o) => o.id));
    linhas.push({ kind: "combo", itemId: p.id, opcaoIds: ids, qtd, ...(it.obs ? { obs: it.obs } : {}) });
    resumo.push({
      qtd, nome: p.nome, obs: it.obs,
      partes: p.escolhas.filter((e) => (escolhidas.get(e.id) ?? []).length > 0).map((e) => {
        const cont = new Map<string, { k: number; preco: number }>();
        for (const o of escolhidas.get(e.id) ?? []) cont.set(o.nome, { k: (cont.get(o.nome)?.k ?? 0) + 1, preco: o.preco });
        return { titulo: e.titulo, nomes: [...cont].map(([nome, { k, preco }]) => `${k > 1 ? `${k}× ` : ""}${nome}${preco > 0 ? ` (+${reais(preco * k)}, já no preço)` : ""}`) };
      }),
    });
  }
  return { ok: true, linhas, itens: resumo };
}

// ---------------------------------------------------------------- horário

/** "12h", "12:30", "12h30", "1230" → "12:30". Vazio ou "agora" → "" (para já). null = não deu pra entender. */
export function lerHorario(t: string): string | null {
  const s = t.trim().toLowerCase();
  if (!s || /^(agora|ja|já|para agora|pra agora|o quanto antes)$/.test(s)) return "";
  const m = s.match(/^(\d{1,2})\s*(?:[:h.]\s*(\d{2})?|(\d{2}))?\s*(?:h|hs|horas)?$/);
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2] ?? m[3] ?? 0);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** Os horários mais perto do que o cliente pediu (pra oferecer quando o dele não existe). */
export function horariosPerto(rotulos: string[], pedido: string, quantos = 6): string[] {
  const min = (r: string) => Number(r.slice(0, 2)) * 60 + Number(r.slice(3, 5));
  const alvo = /^\d{2}:\d{2}$/.test(pedido) ? min(pedido) : 0;
  return [...rotulos].sort((a, b) => Math.abs(min(a) - alvo) - Math.abs(min(b) - alvo)).slice(0, quantos).sort();
}

// ---------------------------------------------------------------- valor da entrega no meio da conversa

/**
 * Com o endereço na mão, o sistema já diz quanto fica a entrega, sem esperar o
 * resumo (21/12/2026: a cliente passou o endereço, a tele estava grátis e
 * ninguém contou). `chave` serve para não repetir a mesma linha na conversa.
 */
export type EntregaCalculada = { tipo: "valor"; taxa: number; /** Pedido mínimo da promoção que ainda pode valer. */ gratisAcimaDe?: number | null; /** O cliente ainda não disse a cidade: a conta foi feita com esta. */ seForEm?: string | null } | { tipo: "fora" } | { tipo: "nao_achei" };
export function linhaDaEntrega(end: { rua: string; numero: string }, e: EntregaCalculada): { linha: string; chave: string } {
  const onde = `${end.rua}, ${end.numero}`;
  const fim = e.tipo === "valor" ? `: *${e.taxa > 0 ? reais(e.taxa) : "grátis"}*` : e.tipo === "fora" ? " fica fora da nossa área de entrega" : " eu não encontrei no mapa";
  const linha = e.tipo === "valor" ? `Entrega em ${onde}${fim}${e.taxa > 0 && e.gratisAcimaDe ? ` (grátis em pedido a partir de ${reais(e.gratisAcimaDe)})` : ""}${e.seForEm ? `, se for em ${e.seForEm}` : ""}`
    : e.tipo === "fora" ? `O endereço ${onde}${fim}. Se quiser, dá para retirar no balcão.`
      : `O endereço ${onde}${fim}. Me confirma a rua, o número e o bairro?`;
  return { linha, chave: `, ${end.numero}${fim}` };
}

// ---------------------------------------------------------------- resumo e confirmação

/** O pedido conferido, como fica guardado no rascunho até o cliente dizer SIM. */
export type Proposta = {
  entrada: PedidoIA;
  linhas: LinhaConversa[];
  itens: ItemResumo[];
  nome: string;
  tipo: "entrega" | "retirada";
  endereco: { logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; referencia: string } | null;
  subtotal: number;
  taxa: number;
  taxaMotivo: string | null;
  total: number;
  forma: string;
  formaRotulo: string;
  pix: boolean;
  trocoPara: number | null;
  agendadoPara: string | null;
  quando: string; // "agora (em média 40 min)" ou "hoje às 12:00"
};

export const FRASE_CONFIRMA = "Posso confirmar? Responda *SIM* que eu mando para a cozinha.";

/** O resumo que o cliente recebe antes de confirmar. Os valores são do sistema, nunca da IA. */
export function montarResumo(p: Proposta): string {
  const L: string[] = ["Confere o seu pedido:", ""];
  for (const i of p.itens) {
    L.push(`*${i.qtd}× ${i.nome}*${i.preco != null ? `: ${reais(i.preco * i.qtd)}` : ""}`);
    for (const parte of i.partes) L.push(`${parte.titulo}: ${parte.nomes.join(", ")}`);
    if (i.obs) L.push(`Obs: ${i.obs}`);
    L.push("");
  }
  if (p.tipo === "entrega" && p.endereco) {
    const e = p.endereco;
    L.push(`Entrega: ${[`${e.logradouro}${e.numero ? `, ${e.numero}` : ""}`, e.complemento, e.bairro, e.cidade].filter(Boolean).join(" - ")}`);
    if (e.referencia) L.push(`Referência: ${e.referencia}`);
    L.push(`Taxa de entrega: ${p.taxa > 0 ? reais(p.taxa) : "grátis"}${p.taxaMotivo ? ` (${p.taxaMotivo})` : ""}`);
  } else L.push("Retirada no balcão");
  L.push(`Para: ${p.quando}`);
  L.push(`Pagamento: ${p.formaRotulo}${p.trocoPara ? ` (troco para ${reais(p.trocoPara)})` : ""}`);
  L.push("", `*Total: ${reais(p.total)}*`, "", FRASE_CONFIRMA);
  return L.join("\n");
}

const NEGA = /\b(nao|n|nunca|mas|porem|so que|troca\w*|trocar|muda\w*|tira\w*|sem|cancel\w*|espera\w*|pera|acrescent\w*|adicion\w*|inclu\w*|falt\w*|errad\w*|outro|outra|quanto|qual|que horas|mais|tambem|junto|coloca\w*|bota\w*|poe|e (um|uma|dois|duas|tres|\d+))\b/;
const AFIRMA = /\b(sim|s|ss|sss|simm+|isso|isso mesmo|pode|pode sim|pode confirmar|pode mandar|confirma|confirmo|confirmado|confirmar|ok|okay|okey|certo|certinho|correto|exato|fechado|fechou|beleza|blz|bora|manda|manda ver|perfeito|show|otimo|ta otimo|ta certo|esta certo|tudo certo)\b/;

/**
 * O cliente disse SIM ao resumo? Regra de propósito curta e sem IA: mensagem
 * pequena, com uma palavra de aceite e sem nada que pareça mudança ou dúvida.
 * Na dúvida é "não": o sistema pergunta de novo em vez de criar pedido errado.
 */
export function pareceSim(texto: string): boolean {
  if (/^\s*(👍|👍🏻|👍🏼|👍🏽|👍🏾|👍🏿|✅|👌)\s*$/u.test(texto)) return true;
  const t = normNome(texto);
  if (!t || t.length > 60) return false;
  if (NEGA.test(t)) return false;
  return AFIRMA.test(t);
}

export const PEDE_SIM = "Só para eu ter certeza: posso confirmar o pedido como está no resumo? Responda *SIM*.";

/**
 * A mensagem da loja pediu o SIM? O SIM do cliente só cria pedido como resposta
 * direta a uma mensagem assim (o resumo, ou o lembrete). Um "ok" depois de outra
 * resposta qualquer não confirma nada.
 */
export const esperaSim = (texto: string | null | undefined): boolean => /responda \*sim\*/i.test(String(texto ?? ""));

/** As mensagens depois de o pedido nascer: a confirmação e, com Pix, o código sozinho (fácil de copiar). */
export function textosDoPedidoCriado(p: { numero: string; total: number; valorPix: number | null; copiaECola: string | null; prazoMin: number; pixFalhou: boolean; aceito: boolean; link: string; /** "hoje às 12:15" quando o pedido é agendado. */ agendado?: string | null }): string[] {
  const n = p.numero ? ` *nº ${p.numero}*` : "";
  if (p.copiaECola && p.valorPix) {
    return [
      `Pedido${n} anotado ✅\nTotal: *${reais(p.total)}*\n\nPara a cozinha começar, pague o Pix de *${reais(p.valorPix)}* em até ${p.prazoMin} minutos. O código copia e cola vai na próxima mensagem; passando do prazo, o pedido é cancelado sozinho.\n\nAcompanhe: ${p.link}`,
      p.copiaECola,
    ];
  }
  const pix = p.pixFalhou ? "\n\nNão consegui gerar o código do Pix agora: o pagamento fica para a entrega ou a retirada (a equipe combina com você)." : "";
  const segue = !p.aceito ? "A loja confirma em instantes e você recebe o aviso por aqui." : p.agendado ? `Confirmado para ${p.agendado}.` : "Já está com a cozinha.";
  return [`Pedido${n} anotado ✅\nTotal: *${reais(p.total)}*\n${segue}${pix}\n\nAcompanhe: ${p.link}`];
}

/** O bloco da conversa de UM cliente: o que vale agora pra anotar o pedido dele. */
export function montarParaPedido(c: {
  paraJa: boolean; fechaEm: string | null; tempoEntrega: number; tempoRetirada: number; horarios: string[]; soRetirada: boolean;
  enderecos: string[]; resumoEsperando: { hora: string; total: number } | null;
}): string {
  const L: string[] = ["## Para anotar pedido agora"];
  L.push(c.paraJa
    ? `Para já: sim${c.fechaEm ? `, até as ${c.fechaEm}` : ""} (entrega em média ${c.tempoEntrega} min; retirada em média ${c.tempoRetirada} min).`
    : "Para já: não (a casa não está aceitando pedido para agora).");
  L.push(c.horarios.length ? `Horários de hoje para agendar: ${c.horarios.join(", ")}.` : "Horários de hoje para agendar: nenhum. (O bloco \"Agora\" diz quando o agendamento abre.)");
  if (c.soRetirada) L.push("Agora só com retirada no balcão (sem entrega).");
  if (c.enderecos.length) L.push(`Endereços em que este cliente já recebeu: ${c.enderecos.map((e, i) => `${i + 1}) ${e}`).join("  ")}`);
  L.push(c.resumoEsperando
    ? `Resumo esperando o SIM do cliente: enviado às ${c.resumoEsperando.hora}, total ${reais(c.resumoEsperando.total)}.`
    : "Resumo esperando o SIM do cliente: nenhum.");
  return L.join("\n");
}
