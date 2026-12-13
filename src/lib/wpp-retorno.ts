// "Valeu a pena?" das mensagens do WhatsApp: quanto custou na Meta × quanto
// compraram depois quem recebeu. Usado nos Gatilhos, na lista de campanhas e
// na tela de cada campanha (pedido do Rafael, 12/12/2026).
import type { createClient } from "@/lib/supabase/server";
import { buscarPorLotes } from "@/lib/supabase/todas";
import { foneCandidatos, foneChave } from "@/lib/telefone";
import { resumoRecompra, type CompraPessoa, type PrimeiraCompra, type ResumoRecompra } from "@/lib/wpp-recompra";

type Supa = Awaited<ReturnType<typeof createClient>>;
export type EnvioRetorno = { id: string; cliente_id: string | null; enviado_em: string | null; criado_em: string; status: string };
export type Venda = { numero: number; rotulo: string; valor: number; em: string };

// Quanto tempo depois da mensagem a compra ainda conta como "veio dela".
export const JANELA_H = 72;
// Mensagem que saiu (a Meta só cobra a que chegou, mas "enviada" quase sempre chega).
export const SAIU_OK = ["enviada", "entregue", "lida"] as const;

// A mesma pessoa pode ter dois cadastros (o importado e o que o app criou,
// telefone com e sem o 9). Na campanha de 12/12/2026 a tela mostrou 7 de 12
// compras: 5 caíram no outro cadastro. Devolve, pra cada cadastro (os que
// receberam e os "gêmeos" deles), a chave da pessoa: o telefone quando tem,
// senão o próprio cadastro.
async function pessoasDosCadastros(supabase: Supa, clientes: string[]): Promise<Map<string, string>> {
  type Cad = { id: string; telefone_digitos: string | null };
  const pessoaDe = new Map<string, string>(clientes.map((id) => [id, id]));
  const cads = await buscarPorLotes<Cad>(clientes, (l) => supabase.from("clientes").select("id, telefone_digitos").in("id", l));
  const fones = new Set<string>();
  for (const c of cads) {
    const chave = foneChave(c.telefone_digitos);
    if (!chave) continue;
    pessoaDe.set(c.id, chave);
    for (const f of foneCandidatos(c.telefone_digitos)) fones.add(f);
  }
  const gemeos = await buscarPorLotes<Cad>([...fones], (l) => supabase.from("clientes").select("id, telefone_digitos").in("telefone_digitos", l).limit(1000));
  for (const c of gemeos) {
    const chave = foneChave(c.telefone_digitos);
    if (chave) pessoaDe.set(c.id, chave);
  }
  return pessoaDe;
}

type Achado = {
  /** Por mensagem: a 1ª compra da pessoa dentro da janela. */
  vendas: Map<string, Venda>;
  /** As mesmas compras, por pessoa (pra contar a recompra). */
  primeiras: PrimeiraCompra[];
  /** Tudo que essas pessoas compraram da 1ª mensagem pra cá. */
  compras: CompraPessoa[];
};

// Pra cada mensagem enviada: a 1ª compra da PESSOA nas 72 h seguintes
// (delivery, app ou balcão com o cliente na comanda, em qualquer cadastro com
// o mesmo telefone; pedido cancelado e convênio não contam).
async function comprasDosEnvios(supabase: Supa, envios: EnvioRetorno[]): Promise<Achado> {
  const res = new Map<string, Venda>();
  const vazio: Achado = { vendas: res, primeiras: [], compras: [] };
  const enviados = envios.filter((e) => e.cliente_id && (SAIU_OK as readonly string[]).includes(e.status));
  if (!enviados.length) return vazio;
  const desde = enviados.reduce((m, e) => ((e.enviado_em ?? e.criado_em) < m ? (e.enviado_em ?? e.criado_em) : m), enviados[0].enviado_em ?? enviados[0].criado_em);
  const pessoaDe = await pessoasDosCadastros(supabase, [...new Set(enviados.map((e) => e.cliente_id!))]);
  const pessoa = (clienteId: string) => pessoaDe.get(clienteId) ?? clienteId;
  const clientes = [...pessoaDe.keys()];
  type Comanda = { id: string; numero: number; cliente_id: string; aberta_em: string; valor_buffet: number | null };
  const [comandasCli, pedsCli] = await Promise.all([
    buscarPorLotes<Comanda>(clientes, (l) =>
      supabase.from("pdv_comandas").select("id, numero, cliente_id, aberta_em, valor_buffet").in("cliente_id", l).gte("aberta_em", desde).limit(1000)),
    // A comanda do pedido do delivery só ganha o cliente quando fecha: o
    // pedido ainda aberto (ex.: o da própria noite da campanha) vem pelo pedido.
    buscarPorLotes<{ comanda_id: string | null; cliente_id: string }>(clientes, (l) =>
      supabase.from("delivery_pedidos").select("comanda_id, cliente_id").in("cliente_id", l).gte("criado_em", desde).neq("status", "cancelado").limit(1000)),
  ]);
  const jaTem = new Set(comandasCli.map((c) => c.id));
  const clienteDaComanda = new Map(pedsCli.filter((p) => p.comanda_id && !jaTem.has(p.comanda_id)).map((p) => [p.comanda_id!, p.cliente_id]));
  const extras = clienteDaComanda.size
    ? (await buscarPorLotes<Omit<Comanda, "cliente_id">>([...clienteDaComanda.keys()], (l) =>
      supabase.from("pdv_comandas").select("id, numero, aberta_em, valor_buffet").in("id", l))).map((c) => ({ ...c, cliente_id: clienteDaComanda.get(c.id)! }))
    : [];
  const comandas = [...comandasCli, ...extras];
  if (!comandas.length) return vazio;
  const ids = comandas.map((c) => c.id);
  const [itens, peds] = await Promise.all([
    buscarPorLotes<{ comanda_id: string; qtd: number; preco_unit: number | null }>(ids, (l) =>
      supabase.from("pdv_comanda_itens").select("comanda_id, qtd, preco_unit").in("comanda_id", l).limit(1000), 100),
    buscarPorLotes<{ comanda_id: string; status: string; taxa_entrega: number | null; desconto: number | null; cashback_resgate: number | null; numero_turno: number | null; turno: string | null; origem: string | null; cupom_id: string | null; desconto_motivo: string | null }>(ids, (l) =>
      supabase.from("delivery_pedidos").select("comanda_id, status, taxa_entrega, desconto, cashback_resgate, numero_turno, turno, origem, cupom_id, desconto_motivo").in("comanda_id", l)),
  ]);
  const pedDe = new Map(peds.map((p) => [p.comanda_id, p]));
  const somaItens = new Map<string, number>();
  for (const i of itens) somaItens.set(i.comanda_id, (somaItens.get(i.comanda_id) ?? 0) + Number(i.qtd) * Number(i.preco_unit ?? 0));
  const compras = comandas
    // Cancelado não conta; convênio (Kern) entra sozinho toda semana, não veio da mensagem.
    .filter((c) => { const p = pedDe.get(c.id); return p?.status !== "cancelado" && p?.origem !== "convenio"; })
    .map((c) => {
      const p = pedDe.get(c.id);
      const valor = (somaItens.get(c.id) ?? 0) + Number(c.valor_buffet ?? 0) + (p ? Number(p.taxa_entrega ?? 0) - Number(p.desconto ?? 0) - Number(p.cashback_resgate ?? 0) : 0);
      const rotulo = p ? `pedido #${p.numero_turno ?? "?"}${p.turno ? ` ${p.turno}` : ""}${p.origem === "app" ? " pelo app" : ""}` : `comanda ${c.numero} no balcão`;
      const cupom = !!p && (!!p.cupom_id || /cupom /i.test(p.desconto_motivo ?? ""));
      return { id: c.id, pessoa: pessoa(c.cliente_id), em: c.aberta_em, numero: c.numero, rotulo, valor: Math.round(valor * 100) / 100, cupom };
    })
    .sort((a, b) => a.em.localeCompare(b.em));
  const primeiras: PrimeiraCompra[] = [];
  for (const e of enviados) {
    const t0 = Date.parse(e.enviado_em ?? e.criado_em);
    const quem = pessoa(e.cliente_id!);
    const v = compras.find((c) => c.pessoa === quem && Date.parse(c.em) > t0 && Date.parse(c.em) <= t0 + JANELA_H * 3600000);
    if (!v) continue;
    res.set(e.id, { numero: v.numero, rotulo: v.rotulo, valor: v.valor, em: v.em });
    primeiras.push({ pessoa: quem, id: v.id, em: v.em });
  }
  return { vendas: res, primeiras, compras: compras.map((c) => ({ id: c.id, pessoa: c.pessoa, em: c.em, valor: c.valor, cupom: c.cupom })) };
}

export async function vendasDepois(supabase: Supa, envios: EnvioRetorno[]): Promise<Map<string, Venda>> {
  return (await comprasDosEnvios(supabase, envios)).vendas;
}

// O mesmo "Valeu a pena?" + a recompra: de quem comprou depois da mensagem,
// quem pediu de novo em 30, 60 e 90 dias (tela da campanha).
export async function vendasERecompra(supabase: Supa, envios: EnvioRetorno[], agora = Date.now()): Promise<{ vendas: Map<string, Venda>; recompra: ResumoRecompra }> {
  const a = await comprasDosEnvios(supabase, envios);
  return { vendas: a.vendas, recompra: resumoRecompra(a.primeiras, a.compras, agora) };
}

// Custo estimado e retorno: null quando falta o preço por mensagem.
export function retorno(mensagens: number, vendido: number, preco: number | null) {
  if (preco == null || !(preco > 0)) return null;
  const custo = Math.round(mensagens * preco * 100) / 100;
  return { custo, porReal: custo > 0 ? vendido / custo : null };
}

// "R$ 1 → R$ 12,40": quanto voltou em vendas pra cada real gasto.
export const textoRetorno = (porReal: number | null) =>
  porReal == null ? "—" : `R$ 1 → ${porReal.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: porReal >= 100 ? 0 : 2 })}`;
