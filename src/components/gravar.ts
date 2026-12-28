import { avisar } from "@/components/dialogo";

type Falha = { ok: false; mensagem?: string; erro?: string };

/** Chama a ação do servidor no clique (com <BotaoAcao>). Deu certo, devolve a
 *  resposta. Recusou ou a internet caiu, mostra o motivo e devolve null: quem
 *  chamou deixa a tela como a pessoa digitou. */
export async function gravar<T extends { ok: boolean }>(chamar: () => Promise<T>): Promise<Extract<T, { ok: true }> | null> {
  try {
    const r = await chamar();
    if (r.ok) return r as Extract<T, { ok: true }>;
    const f = r as unknown as Falha;
    await avisar(f.mensagem ?? f.erro ?? "Não deu para gravar.");
  } catch (e) {
    // Sem permissão ou sessão vencida: o Next troca de tela por conta própria.
    if (String((e as { digest?: unknown } | null)?.digest ?? "").startsWith("NEXT_")) throw e;
    await avisar("Não deu para gravar.", "Confira a internet e tente de novo.");
  }
  return null;
}
