// Desfazer um acerto lançado pela tela "Semana e 10%": as regras, sem banco nem
// tela (teste em scripts/semana-desfazer.test.mjs). Quem lê e grava é a ação
// `desfazerAcerto`, em colaboradores/semana/actions.ts.

type Linha = { id: string; valor: number; desconto: number | null };
type Compra = { id: number; valor: number; obs_pagamento: string | null; data_pagamento: string | null };

const r2 = (n: number) => Math.round(n * 100) / 100;
const emMaos = (l: Linha) => Number(l.valor) - Number(l.desconto || 0);
const dias = (a: string, b: string) => Math.abs(Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / 86_400_000;

/** O texto que o acerto põe na compra interna que ele descontou. */
export const obsDoAcerto = (rotulo: string) => `Descontado no acerto da semana ${rotulo}`;

/** As compras que este acerto descontou. O texto não tem o ano: por isso a data. */
export function comprasDoAcerto<T extends Compra>(compras: T[], rotulo: string, segunda: string): T[] {
  const obs = obsDoAcerto(rotulo);
  return compras.filter((c) => (c.obs_pagamento === obs || c.obs_pagamento?.startsWith(`${obs} · `)) && !!c.data_pagamento && dias(c.data_pagamento, segunda) < 180);
}

/** Pode desfazer? Devolve o motivo de não poder, ou null. */
export function motivoDeNaoDesfazer(p: {
  acerto: Linha;
  /** A conta do acerto; null = já foi excluída no financeiro. */
  conta: { origem: string | null } | null;
  /** Todos os lançamentos da pessoa nesta semana, do mais antigo ao mais novo. */
  daPessoa: Linha[];
  noExtrato: boolean;
  /** Pix desta pessoa e semana que o banco já confirmou (soma). */
  pixConfirmado: number;
  adiantamentos: { valor: number }[];
  compras: { valor: number }[];
}): string | null {
  if (p.conta && p.conta.origem !== "manual") return "Esse acerto é uma ligação com um pagamento do caixa ou do cofre. Use “Desfazer ligação”.";
  if (p.daPessoa.at(-1)?.id !== p.acerto.id) return "Essa pessoa tem outro lançamento mais novo nesta semana. Desfaça primeiro o último.";
  if (p.noExtrato) return "A conta já está conciliada com o extrato do banco. Desfaça a conciliação no Banco antes.";
  const dosOutros = p.daPessoa.filter((l) => l.id !== p.acerto.id).reduce((s, l) => s + emMaos(l), 0);
  if (p.pixConfirmado > r2(dosOutros) + 0.005) return "O banco já confirmou o Pix deste acerto. Para pagar mais, use “+ Lançar diferença”.";
  const soma = (l: { valor: number }[]) => r2(l.reduce((s, x) => s + Number(x.valor), 0));
  const fiado = r2(Number(p.acerto.desconto || 0) - soma(p.adiantamentos));
  // Zero = as compras já estão em aberto: não há o que devolver.
  if (p.compras.length && soma(p.compras) > 0 && Math.abs(fiado - soma(p.compras)) > 0.009)
    return "O fiado descontado neste acerto foi mexido depois e não bate mais. Corrija em Compras internas.";
  return null;
}

export type Passo = {
  /** null = deu certo; texto = o que houve. */
  faz: () => Promise<string | null>;
  /** Põe de volta como estava. Tem que valer mesmo se `faz` só andou pela metade. */
  volta?: () => Promise<boolean>;
};

/** Faz os passos em ordem; se um falha, volta todos os que já tinham andado (do
 *  primeiro ao último, porque os de baixo apontam para o de cima). */
export async function fazerOuVoltar(passos: Passo[]): Promise<{ ok: true } | { ok: false; motivo: string; voltou: boolean }> {
  for (let i = 0; i < passos.length; i++) {
    const motivo = await passos[i].faz().catch((e: unknown) => (e instanceof Error ? e.message : "falhou"));
    if (motivo === null) continue;
    let voltou = true;
    for (const p of passos.slice(0, i + 1)) if (p.volta && !(await p.volta().catch(() => false))) voltou = false;
    return { ok: false, motivo, voltou };
  }
  return { ok: true };
}
