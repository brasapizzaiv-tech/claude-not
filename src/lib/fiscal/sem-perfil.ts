// Produto sem perfil fiscal: nem dele, nem da categoria. Na nota ele sai com o
// padrão da Config fiscal, a mesma regra da emissão (salao/fiscal-actions.ts).
// Sem import: testado em scripts/calculadora-simples.test.mjs.

type Item = { categoria: string | null; perfil_fiscal_id: string | null };
type Cat = { nome: string; perfil_fiscal_id: string | null };

export function semPerfilFiscal<T extends Item>(itens: T[], categorias: Cat[]): T[] {
  const comPerfil = new Set(categorias.filter((c) => c.perfil_fiscal_id).map((c) => c.nome));
  return itens.filter((i) => !i.perfil_fiscal_id && !(i.categoria && comPerfil.has(i.categoria)));
}
