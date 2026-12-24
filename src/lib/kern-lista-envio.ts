import type { createAdminClient } from "@/lib/supabase/admin";
import { getCfg } from "@/lib/marmitas-cfg";
import { agoraBR, parseLista, semEntrega, type Cfg } from "@/lib/marmitas-regras";
import { diaNome, dm, textoPedido } from "@/lib/kern-painel";
import { gerarListaPdf, type FolhaFilial } from "@/lib/kern-lista-pdf";
import {
  doDestino, faltaMandar, horaDeMandar, lerConfigLista, lerEstadoLista, MODELO_LISTA, resumoDaLista, TENTATIVAS,
  type ConfigLista, type Destino, type Envio, type EstadoLista,
} from "@/lib/kern-lista";
import { criarModeloComPdf, enviarModeloComPdf, listarModelosCompletos } from "@/lib/whatsapp";
import { registrarErro } from "@/lib/saude";

// Envio da lista do Kern pelo WhatsApp (regras em kern-lista.ts). Os números e o
// que já saiu no dia moram em mkt_config, que só o servidor e o dono leem.
type Db = ReturnType<typeof createAdminClient>;
type Linha = { numero: number | null; filial: string; cliente: string; matricula: string | null; pratos: string | null; proteina: string | null; salada: string | null };
type Pedido = { filial: string; numero: number | null; nome: string; matricula: string; marmita: string };

const CFG = "listaWhats", ESTADO = "listaWhatsEnvio";
const CORPO = "Os pedidos de marmita do convênio {{1}} para {{2}} foram encerrados. Total: {{3}}. Entrega às {{4}}. A lista para conferência está no arquivo acima.";

export async function lerLista(db: Db, empresaId: string, data: string): Promise<{ cfg: ConfigLista; estado: EstadoLista; bruto: string | null }> {
  const { data: rows, error } = await db.from("mkt_config").select("chave, valor").eq("empresa_id", empresaId).in("chave", [CFG, ESTADO]);
  if (error) throw new Error(`lista do WhatsApp: ${error.message}`);
  const m = new Map(((rows ?? []) as { chave: string; valor: string }[]).map((r) => [r.chave, r.valor]));
  return { cfg: lerConfigLista(m.get(CFG)), estado: lerEstadoLista(m.get(ESTADO), data), bruto: m.get(ESTADO) ?? null };
}

export async function gravarConfigLista(db: Db, empresaId: string, cfg: ConfigLista) {
  const { error } = await db.from("mkt_config").upsert({ empresa_id: empresaId, chave: CFG, valor: JSON.stringify(cfg) }, { onConflict: "empresa_id,chave" });
  if (error) throw new Error(error.message);
}

/** Grava só se ninguém gravou no meio: é o que impede a lista de sair em dobro. */
async function trocarEstado(db: Db, empresaId: string, antes: string | null, novo: EstadoLista): Promise<boolean> {
  const valor = JSON.stringify(novo);
  if (antes === null) {
    const { error } = await db.from("mkt_config").insert({ empresa_id: empresaId, chave: ESTADO, valor });
    if (error && error.code !== "23505") throw new Error(error.message);
    return !error;
  }
  const { data, error } = await db.from("mkt_config").update({ valor }).eq("empresa_id", empresaId).eq("chave", ESTADO).eq("valor", antes).select("chave");
  if (error) throw new Error(error.message);
  return (data ?? []).length === 1;
}
async function anotar(db: Db, empresaId: string, data: string, id: string, envio: Envio) {
  for (let i = 0; i < 5; i++) {
    const { estado, bruto } = await lerLista(db, empresaId, data);
    if (await trocarEstado(db, empresaId, bruto, { data, envios: { ...estado.envios, [id]: envio } })) return;
  }
  throw new Error("não consegui anotar o envio da lista");
}

async function pedidosDoDia(db: Db, empresaId: string, data: string): Promise<Pedido[]> {
  const { data: rows, error } = await db.from("mkt_pedidos").select("numero, filial, cliente, matricula, pratos, proteina, salada").eq("empresa_id", empresaId).eq("data", data).limit(1000);
  // Consulta que falhou não pode virar "ninguém pediu".
  if (error) throw new Error(`pedidos do dia: ${error.message}`);
  return ((rows ?? []) as Linha[]).map((r) => ({
    filial: r.filial, numero: r.numero, nome: r.cliente, matricula: r.matricula ?? "",
    marmita: textoPedido({ pratos: parseLista(r.pratos), proteina: r.proteina ?? "", salada: r.salada && r.salada !== "0" ? "salada" : "" }),
  }));
}

function folhas(pedidos: Pedido[], ordem: string[]): FolhaFilial[] {
  const pos = (f: string) => { const i = ordem.indexOf(f); return i < 0 ? 99 : i; };
  return [...new Set(pedidos.map((p) => p.filial))].sort((a, b) => pos(a) - pos(b) || a.localeCompare(b, "pt-BR"))
    .map((filial) => ({ filial, linhas: pedidos.filter((p) => p.filial === filial).sort((a, b) => (a.numero ?? 9999) - (b.numero ?? 9999) || a.nome.localeCompare(b.nome, "pt-BR")) }));
}

async function mandar(cfg: Cfg, empresaId: string, d: Pick<Destino, "telefone">, data: string, pedidos: Pedido[], teste: boolean) {
  const dia = `${diaNome(data)}, ${dm(data)}`;
  const pdf = await gerarListaPdf(folhas(pedidos, cfg.filiais), { convenio: cfg.nomeConvenio, dia: teste ? `${dia} (TESTE, nomes inventados)` : dia, horaEntrega: cfg.horaEntrega });
  const total = resumoDaLista(pedidos, cfg.filiais);
  return enviarModeloComPdf(d.telefone, MODELO_LISTA, [cfg.nomeConvenio, teste ? `${dia} (TESTE)` : dia, total, cfg.horaEntrega], pdf,
    `Marmitas ${cfg.nomeConvenio} ${dm(data).replace("/", "-")}${teste ? " TESTE" : ""}.pdf`,
    { texto: `[Lista de marmitas em PDF${teste ? ", teste" : ""}] ${dia}: ${total}`, empresaId, origem: "kern-lista" });
}

/** Gente e pratos inventados: serve para o teste e para o exemplo que a Meta pede. */
function exemplo(filiais: string[]): Pedido[] {
  const nomes = ["Pessoa Exemplo Um", "Pessoa Exemplo Dois", "Pessoa Exemplo Três", "Pessoa Exemplo Quatro"];
  return nomes.map((nome, i) => ({ filial: filiais[i % Math.min(filiais.length, 2)] ?? "Matriz", numero: Math.floor(i / 2) + 1, nome, matricula: `000${i + 1}`, marmita: "Arroz, Feijão, Massa + Frango grelhado + salada" }));
}

export type SituacaoModelo = { situacao: "aprovado" | "analise" | "recusado" | "falta" | "sem-resposta"; motivo?: string | null; categoria?: string };
export async function situacaoDoModelo(): Promise<SituacaoModelo> {
  const r = await listarModelosCompletos();
  if (!r.ok) return { situacao: "sem-resposta", motivo: r.erro };
  const m = r.modelos.find((x) => x.nome === MODELO_LISTA);
  if (!m) return { situacao: "falta" };
  return { situacao: m.status === "APPROVED" ? "aprovado" : m.status === "PENDING" || m.status === "IN_APPEAL" ? "analise" : "recusado", motivo: m.motivo ?? m.status, categoria: m.categoria };
}

export async function pedirModelo(db: Db) {
  const cfg = await getCfg(db), hoje = agoraBR().data;
  const pdf = await gerarListaPdf(folhas(exemplo(cfg.filiais), cfg.filiais), { convenio: cfg.nomeConvenio, dia: `${diaNome(hoje)}, ${dm(hoje)}`, horaEntrega: cfg.horaEntrega });
  return criarModeloComPdf({ nome: MODELO_LISTA, corpo: CORPO, exemplos: [cfg.nomeConvenio, "sábado, 26/12", "70 marmitas (Matriz 40, Centro 30)", cfg.horaEntrega], pdf, arquivo: "exemplo.pdf" });
}

export async function mandarTeste(db: Db, empresaId: string, destinoId: string) {
  const hoje = agoraBR().data, cfg = await getCfg(db);
  const d = (await lerLista(db, empresaId, hoje)).cfg.destinos.find((x) => x.id === destinoId);
  if (!d) return { ok: false as const, erro: "Esse número não está mais na lista." };
  return mandar(cfg, empresaId, d, hoje, doDestino(exemplo(d.filial ? [d.filial] : cfg.filiais), d), true);
}

/**
 * Manda a lista de hoje. `naHora`: a pessoa pediu no botão, então vale fora do
 * horário e vai de novo para quem já recebeu. A rotina manda uma vez só.
 */
export async function mandarListaDoDia(db: Db, empresaId: string, naHora = false): Promise<{ ok: boolean; detalhe: string; enviados: number }> {
  const ag = agoraBR(), nada = (detalhe: string) => ({ ok: true, detalhe, enviados: 0 });
  const inicial = await lerLista(db, empresaId, ag.data);
  if (!inicial.cfg.destinos.length) return naHora ? { ok: false, detalhe: "Adicione um número antes.", enviados: 0 } : nada("");
  if (!naHora && !inicial.cfg.ligada) return nada("");
  const cfg = await getCfg(db);
  if (!naHora && (!horaDeMandar(cfg.horaLimite, ag.hora) || semEntrega(cfg, ag.data))) return nada("");
  const alvo = naHora ? inicial.cfg.destinos : faltaMandar(inicial.cfg.destinos, inicial.estado, Date.now());
  if (!alvo.length) return nada("");

  const pedidos = await pedidosDoDia(db, empresaId, ag.data);
  const comLista = alvo.map((d) => ({ d, lista: doDestino(pedidos, d) })).filter((x) => x.lista.length > 0);
  if (!comLista.length) return naHora ? { ok: false, detalhe: "Hoje não tem pedido de marmita para mandar.", enviados: 0 } : nada("");

  // Reserva antes de mandar: se a rotina rodar duas vezes juntas, só uma manda.
  const em = new Date().toISOString(), envios = { ...inicial.estado.envios };
  for (const { d } of comLista) envios[d.id] = { situacao: "mandando", vezes: naHora ? 1 : (envios[d.id]?.vezes ?? 0) + 1, em };
  if (!(await trocarEstado(db, empresaId, inicial.bruto, { data: ag.data, envios }))) return naHora ? { ok: false, detalhe: "A lista está sendo mandada agora. Espere um minuto.", enviados: 0 } : nada("");

  let enviados = 0;
  const falhas: string[] = [];
  for (const { d, lista } of comLista) {
    const vezes = envios[d.id].vezes;
    let r: Awaited<ReturnType<typeof mandar>>;
    try { r = await mandar(cfg, empresaId, d, ag.data, lista, false); } catch (e) { r = { ok: false, erro: e instanceof Error ? e.message : "falhou" }; }
    await anotar(db, empresaId, ag.data, d.id, { situacao: r.ok ? "foi" : "falhou", vezes, em: new Date().toISOString(), ...(r.ok ? { waId: r.waId } : { erro: r.erro }) });
    if (r.ok) enviados++;
    else {
      falhas.push(r.erro);
      if (!naHora && vezes >= TENTATIVAS) await registrarErro("kern:lista-whatsapp", `A lista do Kern não saiu pelo WhatsApp depois de ${vezes} tentativas: ${r.erro}`, null, empresaId);
    }
  }
  return { ok: !falhas.length, enviados, detalhe: falhas.length ? `lista no WhatsApp: ${enviados} enviada(s), ${falhas.length} falha(s): ${falhas[0]}` : `lista no WhatsApp: ${enviados} enviada(s)` };
}
