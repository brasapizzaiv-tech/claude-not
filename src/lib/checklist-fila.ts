// Fila do checklist sem internet: contas puras, sem banco nem navegador
// (teste em scripts/checklist-fila.test.mjs).
//
// A marcação guarda a lista e o dia, não só o número da execução: quem abre a
// lista já sem sinal ainda não tem execução nenhuma. Antes disso a marca aparecia
// na tela e se perdia (27/12/2026).

export type DadosResposta = { feito?: boolean; valor?: number | null; texto?: string | null };
export type Pendente = {
  itemId: string; dados: DadosResposta;
  /** null = a lista ainda não foi aberta no servidor; abre na hora de subir. */
  execucaoId: string | null;
  /** Marcação guardada antes de 27/12/2026 não tem estes dois. */
  modeloId?: string; dia?: string;
};
type Lista = Pick<Pendente, "execucaoId" | "modeloId" | "dia">;

// A fila é de cada pessoa: num celular dividido, a marca de quem saiu subia no nome
// de quem entrou (27/12/2026). O endereço leva a pessoa; dentro vai o primeiro nome,
// para dizer de quem é o que está esperando.
export const FILA_SEM_DONO = "checklist_fila";
export const chaveDaFila = (pessoa: string) => `${FILA_SEM_DONO}:${pessoa}`;
export const textoDaFila = (nome: string, fila: Pendente[]) => JSON.stringify({ nome, fila: fila.slice(-200) });

/** Lê o que está guardado: o de agora ({ nome, fila }) ou o antigo, só a lista. */
export function lerTextoDaFila(texto: string | null): { nome: string; fila: Pendente[] } {
  try {
    const v = JSON.parse(texto || "[]") as Pendente[] | { nome?: string; fila?: Pendente[] };
    return Array.isArray(v) ? { nome: "", fila: v } : { nome: v?.nome ?? "", fila: Array.isArray(v?.fila) ? v.fila : [] };
  } catch { return { nome: "", fila: [] }; }
}

/** Marcas de outras pessoas esperando neste aparelho. */
export function filasDosOutros(guardado: [chave: string, texto: string | null][], pessoa: string): { nome: string; quantas: number }[] {
  return guardado.flatMap(([chave, texto]) => {
    if (!chave.startsWith(`${FILA_SEM_DONO}:`) || chave === chaveDaFila(pessoa)) return [];
    const { nome, fila } = lerTextoDaFila(texto);
    return fila.length ? [{ nome: nome || "outra pessoa", quantas: fila.length }] : [];
  });
}

const mesmaLista = (a: Lista, b: Lista) =>
  (!!a.execucaoId && a.execucaoId === b.execucaoId) || (!!a.modeloId && a.modeloId === b.modeloId && a.dia === b.dia);
const campo = (p: Pendente) => Object.keys(p.dados)[0];

/** Guarda a marcação. A mais nova do mesmo item e campo toma o lugar da antiga. */
export function porNaFila(fila: Pendente[], p: Pendente): Pendente[] {
  return [...fila.filter((x) => !(mesmaLista(x, p) && x.itemId === p.itemId && campo(x) === campo(p))), p];
}

/** Tira só o que subiu. O que a pessoa marcou enquanto a fila subia continua nela. */
export function tirarDaFila(fila: Pendente[], subiram: Pendente[]): Pendente[] {
  const foi = new Set(subiram.map((p) => JSON.stringify(p)));
  return fila.filter((p) => !foi.has(JSON.stringify(p)));
}

/** O que está guardado de uma lista, por item: volta para a tela ao reabrir. */
export function respostasNaFila(fila: Pendente[], lista: Lista): Record<string, DadosResposta> {
  const r: Record<string, DadosResposta> = {};
  for (const p of fila) if (mesmaLista(p, lista)) r[p.itemId] = { ...r[p.itemId], ...p.dados };
  return r;
}
