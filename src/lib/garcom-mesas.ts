// A tela "Mesas" do app do garçom: em que situação cada mesa está, a ordem delas e
// o que o número digitado pode ser. Sem tela e sem banco (scripts/garcom-app.test.mjs).

export type ComandaDaMesa = { id: string; numero: number; cartao: string | null; abertaEm: string | null; conta: boolean; atencao: boolean };
export type MesaDoGarcom = { nome: string; comandas: ComandaDaMesa[] };
export type Situacao = "atencao" | "conta" | "ocupada" | "livre";

export function situacaoDaMesa(m: MesaDoGarcom): Situacao {
  if (m.comandas.some((c) => c.atencao)) return "atencao";
  if (m.comandas.some((c) => c.conta)) return "conta";
  return m.comandas.length ? "ocupada" : "livre";
}

const PESO: Record<Situacao, number> = { atencao: 0, conta: 1, ocupada: 2, livre: 3 };
/** Balcão e Balança não são mesa: ficam sempre no fim, na mesma posição. */
export const ehMesa = (nome: string) => nome !== "Balcão" && nome !== "Balança";

/** Atenção, conta pedida, ocupadas e livres; dentro de cada grupo, a ordem do salão. */
export function ordenarMesas(mesas: MesaDoGarcom[]): MesaDoGarcom[] {
  const peso = (m: MesaDoGarcom) => (ehMesa(m.nome) ? PESO[situacaoDaMesa(m)] : 9);
  return mesas.map((m, i) => ({ m, i })).sort((a, b) => peso(a.m) - peso(b.m) || a.i - b.i).map((x) => x.m);
}

/** A comanda aberta há mais tempo na mesa. */
export const abertaDesde = (m: MesaDoGarcom): string | null =>
  m.comandas.reduce<string | null>((v, c) => (c.abertaEm && (!v || Date.parse(c.abertaEm) < Date.parse(v)) ? c.abertaEm : v), null);

/** "comanda 318", "318 e 320", "3 comandas". */
export function textoComandas(m: MesaDoGarcom): string {
  const n = m.comandas.map((c) => c.numero);
  return n.length === 0 ? "" : n.length === 1 ? `comanda ${n[0]}` : n.length === 2 ? `${n[0]} e ${n[1]}` : `${n.length} comandas`;
}

export type Achado =
  | { tipo: "mesa"; mesa: string; livre: boolean }
  | { tipo: "comanda"; id: string; numero: number; mesa: string }
  /** Ninguém aberto com esse número: abrir a comanda (depois escolhe a mesa). */
  | { tipo: "abrir"; codigo: string }
  /** Código de cartão ou QR: quem sabe é o servidor. */
  | { tipo: "procurar"; codigo: string };

/** O que o digitado pode ser. "12" é a mesa 12 E a comanda 12: volta os dois. */
export function acharNoSalao(texto: string, mesas: MesaDoGarcom[]): Achado[] {
  const v = texto.trim();
  if (!v) return [];
  const mesa = (nome: string): Achado[] => mesas.filter((m) => m.nome.toLowerCase() === nome.toLowerCase()).map((m) => ({ tipo: "mesa", mesa: m.nome, livre: m.comandas.length === 0 }));
  if (/^\d{1,4}$/.test(v)) {
    const n = Number(v);
    if (n === 0) return [];
    const doCartao = (c: ComandaDaMesa) => c.cartao === v;
    const doNumero = (c: ComandaDaMesa) => c.numero === n;
    const dona = mesas.find((m) => m.comandas.some(doCartao)) ?? mesas.find((m) => m.comandas.some(doNumero));
    const com = dona && (dona.comandas.find(doCartao) ?? dona.comandas.find(doNumero));
    return [...mesa(`Mesa ${n}`), com && dona ? { tipo: "comanda", id: com.id, numero: com.numero, mesa: dona.nome } : { tipo: "abrir", codigo: v }];
  }
  const m = v.match(/^mesa\s*(\d+)$/i);
  if (m) return mesa(`Mesa ${Number(m[1])}`);
  if (/^[^\d]+$/.test(v)) {
    const nomes = mesas.filter((x) => !/\d/.test(x.nome) && x.nome.toLowerCase().startsWith(v.toLowerCase()));
    if (nomes.length) return nomes.flatMap((x) => mesa(x.nome));
  }
  return [{ tipo: "procurar", codigo: v }];
}
