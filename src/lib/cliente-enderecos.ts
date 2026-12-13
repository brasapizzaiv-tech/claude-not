// Endereços de entrega de um cliente (migration 0356): a lista se enche
// sozinha a cada pedido de entrega e pode ser arrumada no cadastro.
export type EnderecoCliente = {
  id: string;
  apelido: string | null;
  logradouro: string;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  municipio: string | null;
  cep: string | null;
  referencia: string | null;
  usado_em: string | null;
};

export const COLUNAS_ENDERECO = "id, apelido, logradouro, numero, complemento, bairro, municipio, cep, referencia, usado_em";

/** A mesma "chave" do banco: rua + número, sem ligar pra maiúsculas e espaços. */
export const chaveEndereco = (logradouro: string | null | undefined, numero: string | null | undefined) =>
  `${String(logradouro ?? "").trim().replace(/\s+/g, " ").toLowerCase()}|${String(numero ?? "").trim().toLowerCase()}`;

/** "Rua das Flores, 120 · Centro" (com o apelido na frente, quando tem). */
export function textoEndereco(e: Pick<EnderecoCliente, "logradouro" | "numero" | "bairro"> & { apelido?: string | null; municipio?: string | null }, comCidade = false): string {
  const rua = [e.logradouro, e.numero].map((v) => (v ?? "").trim()).filter(Boolean).join(", ");
  const resto = [rua, (e.bairro ?? "").trim(), comCidade ? (e.municipio ?? "").trim() : ""].filter(Boolean).join(" · ");
  const ap = (e.apelido ?? "").trim();
  return ap ? `${ap}: ${resto}` : resto;
}

/** Mais usado por último primeiro; os só cadastrados (sem uso) no fim. */
export const ordenarEnderecos = <T extends { usado_em: string | null }>(l: T[]) =>
  [...l].sort((a, b) => (b.usado_em ?? "").localeCompare(a.usado_em ?? ""));
