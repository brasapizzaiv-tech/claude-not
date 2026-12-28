// O que as abas da Semana e 10% recebem prontas da tela (semana.tsx), que faz a conta.
import type { PagoFora } from "./ligar-pagamento";
import type { Turno } from "./actions";

export type Pessoa = {
  id: string;
  nome: string;
  turno: "dia" | "noite" | "ambos" | "proprietario";
  vinculo: "clt" | "freelance";
  vinculo_noite: "clt" | "freelance" | null;
  bate_ponto?: boolean;
  funcao: string | null;
  valor_dia: number | null;
  valor_noite: number | null;
  valor_free?: number | null;    // CLT trabalhando fora da escala (free)
  dias_dia?: number[] | null;    // escala (0=dom): pra CLT, dia fora daqui = free
  dias_noite?: number[] | null;
  salario_base: number | null;
  recebe_10: boolean;
  peso_10: number;
  esporadico: boolean;
  ativo: boolean;
  pix_tipo?: string | null;     // chave Pix pra pagar (0323)
  pix_chave?: string | null;
  tem_cpf?: boolean;            // o arquivo Pix exige o CPF de quem recebe
};

/** Acerto ligado a um pagamento que já tinha saído do caixa ou do cofre. */
export type Ligado = { pagamentoId: string; colaborador_id: string; origem: "caixa" | "cofre"; data: string };
/** O último lançamento da pessoa na semana, feito por esta tela. */
export type Desfazivel = { pagamentoId: string; colaborador_id: string; valor: number; temDesconto: boolean; conta: "aberta" | "paga" | "cofre" | "sumiu" };
/** Extra e desconto da pessoa na semana, como texto (digitação). */
export type ExtraSem = { valor: string; motivo: string; turno: Turno; desconto: string; descMotivo: string };
export type FiltroTurno = "todos" | "dia" | "noite";

/** Uma pessoa na aba Pagar. */
export type LinhaPagar = {
  p: Pessoa;
  nDias: number; nNoites: number; nFree: number;
  diarias: number; diariasDia: number; diariasNoite: number;
  dez10: number; extra: number; extraDia: number; extraNoite: number;
  descontoSem: number; total: number;
  clt: boolean; rotuloVinculo: string;
  /** Já lançado nesta semana (soma dos lançamentos). */
  pago: { valor: number; desconto: number; n: number } | null;
  /** O que ainda não foi lançado: tudo, ou só a diferença. */
  falta: number;
  /** Entra no próximo "Lançar". */
  marcada: boolean;
  /** O que vai (ou foi) na mão. */
  emMaos: number;
  adiant: { aberto: number; n: number; tira: boolean; valor: number } | null;
  fiado: { aberto: number; n: number; tira: boolean; valor: number; texto: string } | null;
  /** Dinheiro do cofre. `retro` = já pago em dinheiro, só falta tirar do cofre. */
  cofre: { retro: boolean; tira: boolean; envelope: number; notas: string | null; emMaos: number; alvo: number; ate: number } | null;
  sugestao: PagoFora | null;
  ligados: Ligado[];
  desfazivel: Desfazivel | null;
};

export const diaMes = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
export const plural = (n: number, um: string, varios = `${um}s`) => `${n} ${n === 1 ? um : varios}`;
/** "4 dias e 2 noites" (sem o que é zero). */
export const diasENoites = (d: number, n: number) => [d && plural(d, "dia"), n && plural(n, "noite")].filter(Boolean).join(" e ") || "sem presença";
