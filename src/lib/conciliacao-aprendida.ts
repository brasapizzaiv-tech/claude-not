// Conciliação que LEMBRA (02/12/2026): o que o banco cobra sempre igual
// (Tarifa Pix, cesta, juros do cheque especial, parcela do empréstimo, FGTS…)
// foi lançado sempre na mesma categoria. Em vez de escolher de novo toda vez,
// a tela olha como as transações com a MESMA descrição (mesmo banco, mesmo
// sentido) foram lançadas antes e sugere: "Lançar em Tarifas" com um toque.
//
// Nada é lançado sozinho: a pessoa confirma (um a um ou "Conciliar selecionadas").

export type Historico = { banco: string | null; valor: number; descricao: string | null; categoria_id: string; data: string };

export type Aprendida = {
  categoriaId: string;
  vezes: number;
  /** Pode lançar com um toque (e entrar no "Conciliar selecionadas").
   *  Falso = só deixa a categoria já escolhida no "Lançar ▾". */
  direto: boolean;
};

/** Mesma "cara" da transação: banco + entrada/saída + descrição só com letras
 *  (tira números de documento, datas e valores que mudam a cada linha). */
export function chaveTransacao(banco: string | null, valor: number, descricao: string | null) {
  const texto = (descricao ?? "")
    .toUpperCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Z ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return `${(banco ?? "").trim()}|${valor > 0 ? "E" : "S"}|${texto}`;
}

/** Monta as regras a partir do histórico (lançamentos criados do extrato, sem
 *  nota e sem divisão em categorias). */
export function aprenderRegras(hist: Historico[]) {
  const porChave = new Map<string, Historico[]>();
  for (const h of hist) {
    const k = chaveTransacao(h.banco, Number(h.valor), h.descricao);
    if (k.endsWith("|")) continue; // sem descrição não dá pra reconhecer
    const l = porChave.get(k) ?? [];
    l.push(h);
    porChave.set(k, l);
  }
  const regras = new Map<string, Aprendida>();
  for (const [k, l] of porChave) {
    if (l.length < 2) continue;
    l.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));
    // As 5 últimas vezes foram na mesma categoria (se mudou de categoria um
    // dia, vale a de agora — a Unimed passou de Medicina do Trabalho pra
    // Plano de Saúde em setembro).
    const ultimas = l.slice(0, 5);
    const cat = ultimas[0].categoria_id;
    if (!ultimas.every((x) => x.categoria_id === cat)) continue;
    const share = l.filter((x) => x.categoria_id === cat).length / l.length;
    // Boleto de fornecedor normalmente tem nota/conta a pagar: lançar direto
    // do extrato duplicaria quando a nota chegar. Ali só deixa a categoria
    // pronta no "Lançar ▾". Descrição genérica ("PIX EMITIDO", "COMPRA DEBIT")
    // cai fora pela regra dos 80%: já foi pra várias categorias.
    const boleto = /BOLETO/.test(k);
    regras.set(k, { categoriaId: cat, vezes: l.length, direto: !boleto && l.length >= 3 && share >= 0.8 });
  }
  return regras;
}
