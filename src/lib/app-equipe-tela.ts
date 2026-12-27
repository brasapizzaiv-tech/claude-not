// Regras da tela inicial do app da equipe (/eu). Sem banco e sem tela, pra dar
// pra testar (scripts/app-equipe-tela.test.mjs).

/** "Maria de Souza" → "Maria". */
export const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? "";

/** "Maria de Souza" → "MS"; "Luana" → "L". */
export function iniciais(nome: string): string {
  const p = nome.trim().split(/\s+/).filter((x) => x && !/^(da|de|do|das|dos|e)$/i.test(x));
  const letras = p.length > 1 ? [p[0], p[p.length - 1]] : p;
  return letras.map((x) => [...x][0]).join("").toUpperCase();
}

/** "Domingo, 27 de dezembro" a partir de "2026-12-27". */
export function dataPorExtenso(dia: string): string {
  const s = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${dia}T12:00:00Z`));
  return (s.charAt(0).toUpperCase() + s.slice(1)).replace("-feira", "");
}

// ---------- Checklist ----------

export type ListaResumo = {
  id: string; nome: string; total: number; feitos: number; concluida: boolean;
  /** O que ainda não foi respondido, na ordem da lista. */
  faltam: { texto: string; obrigatorio: boolean }[];
};

/** Começada = tem pelo menos um item marcado. Só abrir a lista já cria a
 *  execução do dia, e isso não quer dizer que alguém começou. */
export function resumoChecklists(listas: ListaResumo[]) {
  const abertas = listas.filter((l) => !l.concluida && l.total > 0);
  return {
    andamento: abertas.filter((l) => l.feitos > 0),
    porComecar: abertas.filter((l) => l.feitos === 0),
    prontas: listas.filter((l) => l.concluida).length,
    total: listas.filter((l) => l.concluida || l.total > 0).length,
  };
}

const curto = (s: string, max = 42) => {
  const t = s.trim().replace(/\s+/g, " ").replace(/[.;,:]+$/, "");
  if (t.length <= max) return t;
  const corte = t.slice(0, max).replace(/\s+\S*$/, "");
  return `${corte || t.slice(0, max)}…`;
};

/** O que falta, com o nome dos itens. O obrigatório vem primeiro: é ele que
 *  não deixa concluir. */
export function fraseDoQueFalta(faltam: ListaResumo["faltam"], max = 3): string {
  if (faltam.length === 0) return "Tudo marcado. Falta só tocar em Concluir.";
  const ordem = [...faltam.filter((f) => f.obrigatorio), ...faltam.filter((f) => !f.obrigatorio)];
  const nomes = ordem.slice(0, max).map((f) => curto(f.texto));
  const resto = ordem.length - nomes.length;
  return `Falta: ${nomes.join(" · ")}${resto > 0 ? ` e mais ${resto}` : ""}`;
}

// ---------- Pedidos de fornecedor ----------

type PedidoParaSeparar = { conf_em: string | null; entrega?: string | null; prazo_entrega: string | null; data: string };

/** A conferir, antigos (mais de 7 dias da entrega prevista) e conferidos. */
export function separarPedidos<T extends PedidoParaSeparar>(pedidos: T[], agora: number) {
  const idade = (p: T) => {
    const [y, m, d] = (p.entrega ?? p.prazo_entrega ?? p.data).split("-").map(Number);
    return Math.floor((agora - Date.UTC(y, m - 1, d)) / 86400000);
  };
  return {
    pendentes: pedidos.filter((p) => !p.conf_em && idade(p) <= 7),
    antigos: pedidos.filter((p) => !p.conf_em && idade(p) > 7),
    conferidos: pedidos.filter((p) => !!p.conf_em),
  };
}

// ---------- Modo garçom negado ----------

export type MotivoGarcom = "vencido" | "caixinha" | "modulo" | "pin" | "leitura";

/** Por que o "Modo garçom" não abre (null = pode abrir). A ordem importa: não
 *  adianta pedir o PIN de quem não tem a liberação. */
export function motivoGarcomNegado(
  c: { faz_garcom: boolean; garcom_ate: string | null; temPin: boolean },
  temModulo: boolean, pinConfere: boolean, agora: number,
): MotivoGarcom | null {
  if (c.garcom_ate && new Date(c.garcom_ate).getTime() <= agora) return "vencido";
  if (!c.faz_garcom) return "caixinha";
  if (!temModulo) return "modulo";
  if (c.temPin && !pinConfere) return "pin";
  return null;
}

export const TEXTO_GARCOM_NEGADO: Record<MotivoGarcom, { titulo: string; texto: string }> = {
  vencido: { titulo: "Seu acesso de garçom terminou", texto: "O link que você recebeu valia só para aquela noite. Peça um link novo no caixa." },
  caixinha: { titulo: "O modo garçom não está liberado para você", texto: "Peça para o responsável marcar a caixinha \"Garçom\" no seu cadastro, em Colaboradores. Depois é só abrir de novo." },
  modulo: { titulo: "O modo garçom não está ligado nesta empresa", texto: "Fale com o responsável." },
  pin: { titulo: "Não deu para conferir o seu PIN", texto: "Toque em \"Modo garçom\" de novo. Se continuar, saia deste aparelho e entre outra vez." },
  leitura: { titulo: "O modo garçom não abriu agora", texto: "Confira a internet e toque em \"Modo garçom\" de novo." },
};
export const motivoValido = (m: string | undefined): MotivoGarcom | null => (m && Object.hasOwn(TEXTO_GARCOM_NEGADO, m) ? (m as MotivoGarcom) : null);
