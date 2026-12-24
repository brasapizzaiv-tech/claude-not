"use server";

import { revalidatePath } from "next/cache";
import { empresaAtualId } from "@/lib/empresa";
import { problemaDoDestino } from "@/lib/kern-lista";
import { gravarConfigLista, lerLista, mandarListaDoDia, mandarTeste, pedirModelo, situacaoDoModelo } from "@/lib/kern-lista-envio";
import { getCfg } from "@/lib/marmitas-cfg";
import { agoraBR } from "@/lib/marmitas-regras";
import { exigirAcesso } from "@/lib/permissoes-server";
import { perfilDaSessao } from "@/lib/sessao";
import { createAdminClient } from "@/lib/supabase/admin";
import { telefoneWa } from "@/lib/whatsapp";

export type Resposta = { ok: boolean; mensagem: string };
const FALHOU: Resposta = { ok: false, mensagem: "Não gravou. Confira a internet e tente de novo." };

// A lista tem nome e matrícula de gente: quem decide para onde ela vai é o dono.
async function comoDono<T extends Resposta>(faz: (b: { db: ReturnType<typeof createAdminClient>; empresaId: string }) => Promise<T>): Promise<T | Resposta> {
  await exigirAcesso("/delivery");
  const [empresaId, perfil] = await Promise.all([empresaAtualId(), perfilDaSessao()]);
  if (!empresaId) return FALHOU;
  if (perfil?.papel !== "dono") return { ok: false, mensagem: "Só o dono mexe nos números da lista." };
  try {
    const r = await faz({ db: createAdminClient(), empresaId });
    revalidatePath("/delivery/kern/ajustes");
    return r;
  } catch {
    return FALHOU;
  }
}

export async function adicionarNumero(_: Resposta | null, fd: FormData): Promise<Resposta> {
  return comoDono(async ({ db, empresaId }) => {
    const nome = String(fd.get("nome") ?? "").trim().slice(0, 60), filial = String(fd.get("filial") ?? "");
    const telefone = telefoneWa(String(fd.get("telefone") ?? ""));
    const [{ cfg }, marmitas] = await Promise.all([lerLista(db, empresaId, agoraBR().data), getCfg(db)]);
    const problema = problemaDoDestino(cfg, { nome, telefone, filial }, marmitas.filiais);
    if (problema || !telefone) return { ok: false, mensagem: problema ?? FALHOU.mensagem };
    await gravarConfigLista(db, empresaId, { ...cfg, destinos: [...cfg.destinos, { id: crypto.randomUUID(), nome, telefone, filial }] });
    return { ok: true, mensagem: `${nome} adicionado.` };
  });
}

export async function excluirNumero(id: string): Promise<Resposta> {
  return comoDono(async ({ db, empresaId }) => {
    const { cfg } = await lerLista(db, empresaId, agoraBR().data);
    const destinos = cfg.destinos.filter((d) => d.id !== id);
    await gravarConfigLista(db, empresaId, { ligada: cfg.ligada && destinos.length > 0, destinos });
    return { ok: true, mensagem: "Número excluído." };
  });
}

export async function ligarLista(ligada: boolean): Promise<Resposta> {
  return comoDono(async ({ db, empresaId }) => {
    const { cfg } = await lerLista(db, empresaId, agoraBR().data);
    if (ligada && !cfg.destinos.length) return { ok: false, mensagem: "Adicione um número antes de ligar." };
    if (ligada && (await situacaoDoModelo()).situacao !== "aprovado") return { ok: false, mensagem: "Espere a Meta aprovar o modelo da mensagem para ligar." };
    await gravarConfigLista(db, empresaId, { ...cfg, ligada });
    return { ok: true, mensagem: ligada ? "Ligado: a lista vai sozinha nos dias com marmita." : "Desligado: a lista não vai mais sozinha." };
  });
}

export async function pedirAprovacao(): Promise<Resposta> {
  return comoDono(async ({ db }) => {
    if ((await situacaoDoModelo()).situacao !== "falta") return { ok: false, mensagem: "O modelo já foi enviado para a Meta. Recarregue a página para ver a situação." };
    const r = await pedirModelo(db);
    return r.ok ? { ok: true, mensagem: r.status === "APPROVED" ? "A Meta já aprovou." : "Enviado. Recarregue a página daqui a alguns minutos para ver se a Meta aprovou." } : { ok: false, mensagem: `A Meta não aceitou: ${r.erro}` };
  });
}

export async function testarNumero(id: string): Promise<Resposta> {
  return comoDono(async ({ db, empresaId }) => {
    const r = await mandarTeste(db, empresaId, id);
    return r.ok ? { ok: true, mensagem: "Teste enviado, com nomes inventados. Confira no WhatsApp." } : { ok: false, mensagem: `Não saiu: ${r.erro}` };
  });
}

export async function mandarHoje(): Promise<Resposta> {
  return comoDono(async ({ db, empresaId }) => {
    const r = await mandarListaDoDia(db, empresaId, true);
    return { ok: r.ok, mensagem: r.ok ? (r.enviados === 1 ? "Lista enviada para 1 número." : `Lista enviada para ${r.enviados} números.`) : r.detalhe };
  });
}
