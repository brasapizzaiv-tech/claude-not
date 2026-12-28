// A busca e os filtros da tela de Fornecedores (dez/2026).
import { semAcento } from "./ajudante/acoes/financeiro-core";

export type FiltroFornecedores = "ativos" | "sempre" | "semzap" | "inativos";

type F = { nome: string; cnpj: string | null; contato: string | null; whatsapp: string | null; ativo: boolean; cotacao_padrao?: boolean };

const digitos = (s: string | null | undefined) => String(s ?? "").replace(/\D/g, "");

export const temWhatsApp = (f: { whatsapp: string | null }) => digitos(f.whatsapp).length >= 10;

export function noFiltro(f: F, filtro: FiltroFornecedores): boolean {
  if (filtro === "inativos") return !f.ativo;
  if (!f.ativo) return false;
  return filtro === "ativos" || (filtro === "sempre" ? !!f.cotacao_padrao : !temWhatsApp(f));
}

/** Nome e contato sem ligar para acento; CNPJ com ou sem pontuação (4 números ou mais). */
export function filtrarFornecedores<T extends F>(lista: T[], filtro: FiltroFornecedores, busca: string): T[] {
  const q = semAcento(busca), n = digitos(q), porNumero = n.length >= 4 && !/[a-z]/.test(q);
  return lista.filter((f) => noFiltro(f, filtro) && (!q || semAcento(f.nome).includes(q) || semAcento(f.contato ?? "").includes(q) || (porNumero && digitos(f.cnpj).includes(n))));
}
