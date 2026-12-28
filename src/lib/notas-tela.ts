// O que a lista de Notas de entrada mostra (dez/2026): filtros, vencimento,
// situação do pedido e como está a busca na SEFAZ. Sem banco: dá para testar.
import { semAcento } from "./ajudante/acoes/financeiro-core";
import { MODELO_RASCUNHO } from "./rascunho";

/** A lista abre com as notas deste tanto de dias; as mais antigas vêm no botão. */
export const DIAS_NA_LISTA = 60;

export type FiltroNotas = "lancar" | "lancadas" | "canceladas" | "todas";

export type NotaLinha = {
  id: string;
  numero: string | null;
  modelo: string | null;
  fornecedor: string | null;
  valor: number;
  emissao: string | null;
  vencimento: string | null;
  situacao: string;
  servico: boolean;
  /** Veio só com o valor: falta pedir os itens à SEFAZ. */
  semItens: boolean;
  /** Os itens já foram pedidos; a SEFAZ manda sozinha. */
  itensPedidos: boolean;
  ligada: boolean;
  parcelas: number;
  lancadaEm: string | null;
};

const SITUACAO: Record<Exclude<FiltroNotas, "todas">, string> = { lancar: "pendente", lancadas: "lancada", canceladas: "cancelada" };

export function filtrarNotas(notas: NotaLinha[], filtro: FiltroNotas, busca: string): NotaLinha[] {
  const q = semAcento(busca);
  return notas.filter((n) => (filtro === "todas" || n.situacao === SITUACAO[filtro]) && (!q || semAcento(n.fornecedor ?? "").includes(q) || (n.numero ?? "").toLowerCase().includes(q)));
}

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
/** Dia e mês; com o ano quando não é o deste ano. */
export const diaCurto = (iso: string, hoje: string) => (iso.slice(0, 4) === hoje.slice(0, 4) ? dm(iso) : `${dm(iso)}/${iso.slice(0, 4)}`);

/** "Nota 45.120, de 26/12" · "Cupom 88, de 21/12" · "Rascunho, semana de 21/12". */
export function nomeDaNota(n: { numero: string | null; modelo: string | null; emissao: string | null }, hoje: string): string {
  const dia = n.emissao ? diaCurto(n.emissao, hoje) : null;
  if (n.modelo === MODELO_RASCUNHO) return `Rascunho à mão${dia ? `, semana de ${dia}` : ""}`;
  return `${n.modelo === "65" ? "Cupom" : "Nota"}${n.numero ? ` ${n.numero}` : " sem número"}${dia ? `, de ${dia}` : ""}`;
}

export function vencimentoDaNota(n: Pick<NotaLinha, "vencimento" | "situacao" | "parcelas">, hoje: string): { texto: string; urgente: boolean } {
  const vezes = n.parcelas > 1 ? `, ${n.parcelas} vezes` : "";
  if (!n.vencimento) return { texto: `Sem vencimento${vezes}`, urgente: false };
  const dia = n.vencimento.slice(0, 10), espera = n.situacao === "pendente";
  if (espera && dia === hoje) return { texto: `Vence hoje${vezes}`, urgente: true };
  if (espera && dia < hoje) return { texto: `Venceu ${diaCurto(dia, hoje)}${vezes}`, urgente: true };
  return { texto: `Vence ${diaCurto(dia, hoje)}${vezes}`, urgente: false };
}

/** "10 notas. Uma vence hoje. 3 já venceram." */
export function resumoParaLancar(notas: NotaLinha[], hoje: string): { total: number; texto: string } {
  const espera = notas.filter((n) => n.situacao === "pendente");
  const hojeN = espera.filter((n) => n.vencimento?.slice(0, 10) === hoje).length;
  const antes = espera.filter((n) => n.vencimento && n.vencimento.slice(0, 10) < hoje).length;
  const partes = [espera.length === 0 ? "Nenhuma nota esperando" : `${espera.length} ${espera.length === 1 ? "nota" : "notas"}`];
  if (hojeN) partes.push(hojeN === 1 ? "Uma vence hoje" : `${hojeN} vencem hoje`);
  if (antes) partes.push(antes === 1 ? "Uma já venceu" : `${antes} já venceram`);
  return { total: espera.reduce((s, n) => s + n.valor, 0), texto: `${partes.join(". ")}.` };
}

export type ConfigSefazTela = { temCertificado: boolean; ultimaBusca: string | null; ultimaBoa: string | null; bloqueadoAte: string | null; validade: string | null };
export type SituacaoSefaz = { nome: string; tom: "ok" | "urgente" | "neutra"; ultima: string; proxima: string; certificado: string | null; certificadoUrgente: boolean };

const TZ = { timeZone: "America/Sao_Paulo" } as const;
export const horaCurta = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { ...TZ, hour: "2-digit", minute: "2-digit" }).replace(":", "h");
const diaDe = (iso: string) => new Date(iso).toLocaleDateString("en-CA", TZ);

/** Como está a ligação com a SEFAZ, em palavras. `agora` e `hoje` vêm de fora para o teste. */
export function situacaoDaSefaz(c: ConfigSefazTela, agora: number, hoje: string): SituacaoSefaz {
  const quando = (iso: string | null) => (!iso ? "nenhuma ainda" : diaDe(iso) === hoje ? `hoje, ${horaCurta(iso)}` : `${diaCurto(diaDe(iso), hoje)}, ${horaCurta(iso)}`);
  const faltam = c.validade ? Math.round((Date.parse(`${c.validade.slice(0, 10)}T00:00:00Z`) - Date.parse(`${hoje}T00:00:00Z`)) / 864e5) : null;
  const certificado = faltam === null ? null : faltam < 0 ? `venceu em ${diaCurto(c.validade!, hoje)}` : faltam === 0 ? "vence hoje" : `vence em ${faltam} ${faltam === 1 ? "dia" : "dias"}`;
  const parada = !c.ultimaBoa || agora - Date.parse(c.ultimaBoa) > 24 * 36e5;
  const [nome, tom]: [string, SituacaoSefaz["tom"]] = !c.temCertificado ? ["Sem certificado", "neutra"] : faltam !== null && faltam < 0 ? ["Certificado vencido", "urgente"] : parada ? ["Sem resposta", "urgente"] : ["Funcionando", "ok"];
  return {
    nome, tom,
    ultima: quando(c.ultimaBusca),
    proxima: c.bloqueadoAte && Date.parse(c.bloqueadoAte) > agora ? horaCurta(c.bloqueadoAte) : "agora",
    certificado, certificadoUrgente: faltam !== null && faltam <= 30,
  };
}
