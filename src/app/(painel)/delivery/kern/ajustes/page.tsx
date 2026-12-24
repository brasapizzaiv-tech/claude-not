import { Suspense } from "react";
import Link from "next/link";
import { Enviar } from "@/components/enviar";
import { AcessosKern, FiliaisKern, HorariosKern } from "@/components/kern/ajustes";
import { empresaAtualId } from "@/lib/empresa";
import { lerOpcoesKern } from "@/lib/kern-avisos";
import { getCfg } from "@/lib/marmitas-cfg";
import { addDias, agoraBR } from "@/lib/marmitas-regras";
import { exigirAcesso } from "@/lib/permissoes-server";
import { perfilDaSessao } from "@/lib/sessao";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { salvarKernDelivery } from "../actions";
import { GerarAgora } from "../gerar";
import { Ajustes } from "../pesquisa/partes";
import { ListaWhats } from "./lista-whats";

export const metadata = { title: "Ajustes do Kern · Delivery" };
export const dynamic = "force-dynamic";

const TITULO = "font-numero text-[18px] font-bold tracking-tight";
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const ST: Record<string, string> = { pendente: "Pendente", aceito: "Aceito", em_preparo: "Em preparo", pronto: "Pronto", saiu: "Saiu", entregue: "Entregue", cancelado: "Cancelado" };

// Tudo o que se ajusta nas marmitas do Kern: quem entra, horários, filiais, o
// pedido de entrega automático (0219, src/lib/kern-delivery.ts) e os avisos.
export default async function AjustesKernPage() {
  await exigirAcesso("/delivery");
  const empresaId = await empresaAtualId();
  if (!empresaId) return null;
  const supabase = await createClient(), db = createAdminClient(), hoje = agoraBR().data;

  const [cfg, opc, perfil, { data: cfgRow }, { data: itens }, { data: clientes }, { data: pedHoje }, { data: hist }, { data: emp }, { data: codigo }, { data: disp }, { data: push }] = await Promise.all([
    getCfg(db),
    lerOpcoesKern(db),
    perfilDaSessao(),
    supabase.from("kern_delivery_config").select("ativo, item_id, clientes").maybeSingle(),
    supabase.from("pdv_itens").select("id, nome, preco").eq("ativo", true).ilike("nome", "%marmit%").order("nome"),
    supabase.from("clientes").select("id, nome, bairro, logradouro").ilike("nome", "%kern%").order("nome"),
    supabase.from("mkt_pedidos").select("filial").eq("data", hoje),
    supabase.from("kern_delivery").select("data, filial, qtd, pedido_id, atualizado_em, delivery_pedidos(status, pago)").gte("data", addDias(hoje, -14)).order("data", { ascending: false }).order("filial"),
    supabase.from("empresas").select("dominio").eq("id", empresaId).maybeSingle(),
    db.from("mkt_config").select("valor").eq("chave", "codigoApp").maybeSingle(),
    db.from("mkt_dispositivos").select("colaborador_id").eq("empresa_id", empresaId).limit(1000),
    db.from("dispositivos_push").select("colaborador_id, colaboradores(nome, ativo)").eq("empresa_id", empresaId).limit(1000),
  ]);
  const entrega = (cfgRow as { ativo: boolean; item_id: string | null; clientes: Record<string, string> } | null) ?? { ativo: false, item_id: null, clientes: {} };
  const listaItens = (itens ?? []) as { id: string; nome: string; preco: number }[];
  const listaClientes = (clientes ?? []) as { id: string; nome: string; bairro: string | null; logradouro: string | null }[];
  const item = listaItens.find((i) => i.id === entrega.item_id);
  const contHoje = new Map<string, number>();
  for (const p of (pedHoje ?? []) as { filial: string | null }[]) contHoje.set(p.filial ?? "", (contHoje.get(p.filial ?? "") ?? 0) + 1);
  type Hist = { data: string; filial: string; qtd: number; pedido_id: string | null; atualizado_em: string | null; delivery_pedidos: { status: string; pago: boolean } | { status: string; pago: boolean }[] | null };
  const historico = (hist ?? []) as Hist[];
  const semRua = listaClientes.filter((c) => Object.values(entrega.clientes ?? {}).includes(c.id) && !c.logradouro).length;

  const equipe = new Map<string, string>();
  for (const d of (push ?? []) as { colaborador_id: string; colaboradores: { nome: string; ativo: boolean } | { nome: string; ativo: boolean }[] | null }[]) {
    const c = Array.isArray(d.colaboradores) ? d.colaboradores[0] : d.colaboradores;
    if (c?.ativo) equipe.set(d.colaborador_id, c.nome);
  }
  const celulares = new Set(((disp ?? []) as { colaborador_id: string }[]).map((d) => d.colaborador_id)).size;
  const dominio = ((emp as { dominio?: string | null } | null)?.dominio || "www.brasarestaurante.com.br").replace(/^www\./, "");

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      {perfil?.papel === "dono" ? <AcessosKern endereco={`${dominio}/kern`} /> : (
        <section className="cartao min-w-0 p-5"><h2 className={TITULO}>Quem do Kern pode entrar</h2><p className="mt-1 text-sm text-texto-suave">Só o dono cria e troca essas senhas.</p></section>
      )}

      <HorariosKern inicial={{ horaAbertura: cfg.horaAbertura, horaLimite: cfg.horaLimite, horaEntrega: cfg.horaEntrega, bloquearAposLimite: cfg.bloquearAposLimite, filiais: cfg.filiais }} />

      <section className="cartao min-w-0 p-5">
        <h2 className={TITULO}>Filiais e pedido de entrega</h2>
        <p className="mb-3 mt-0.5 text-sm text-texto-suave">De segunda a sábado, às 08:35, cada filial vira um pedido no Delivery para as {cfg.horaEntrega}, em &quot;Saldo cliente&quot;. Ao receber, vira conta a receber do Kern.</p>
        <form action={salvarKernDelivery} className="flex flex-col gap-4">
          <label className="flex min-h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" name="ativo" defaultChecked={entrega.ativo} className="h-5 w-5 accent-[var(--marca-primaria)]" />Criar os pedidos sozinho</label>
          <div>
            <label className="mb-1 block text-sm font-semibold" htmlFor="item_id">Item cobrado por marmita</label>
            <select id="item_id" name="item_id" defaultValue={entrega.item_id ?? ""} className="campo w-full">
              <option value="">Escolher</option>
              {listaItens.map((i) => <option key={i.id} value={i.id}>{i.nome}, {brl(Number(i.preco))}</option>)}
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {cfg.filiais.map((f) => (
              <div key={f}>
                <label className="mb-1 block text-sm font-semibold" htmlFor={`cli-${f}`}>Cliente de {f}</label>
                <select id={`cli-${f}`} name={`cliente:${f}`} defaultValue={entrega.clientes?.[f] ?? ""} className="campo w-full">
                  <option value="">Sem cliente (não cria pedido)</option>
                  {listaClientes.map((c) => <option key={c.id} value={c.id}>{c.nome}{c.bairro ? `, ${c.bairro}` : ""}{c.logradouro ? "" : " (sem rua)"}</option>)}
                </select>
              </div>
            ))}
          </div>
          {semRua > 0 && <p className="text-sm text-texto-suave">{semRua === 1 ? "Um desses clientes está" : `${semRua} desses clientes estão`} sem rua no cadastro. Complete em <Link href="/clientes" className="link">Clientes</Link> para o entregador receber o endereço inteiro.</p>}
          <Enviar className="btn-mini self-start">Salvar pedido de entrega</Enviar>
        </form>
        <FiliaisKern inicial={cfg.filiais} />
      </section>

      <section className="cartao min-w-0 p-5">
        <h2 className={TITULO}>Pesquisa e avisos</h2>
        <p className="mt-0.5 text-sm text-texto-suave">
          {celulares === 0 ? "Nenhum funcionário do Kern ligou os avisos no celular ainda." : `${celulares} ${celulares === 1 ? "funcionário do Kern ligou" : "funcionários do Kern ligaram"} os avisos no celular.`} O aviso de pedidos abertos sai às {cfg.horaAbertura}.
          {(codigo as { valor?: string } | null)?.valor && <> O código da empresa no aplicativo Motelli Marmitas é <b className="text-texto">{(codigo as { valor: string }).valor}</b>.</>}
        </p>
        <Ajustes pesquisa={opc.pesquisa} errada={opc.errada} minutos={opc.minutosFecha} limite={cfg.horaLimite} equipe={[...equipe].map(([id, nome]) => ({ id, nome, marcado: opc.avisar.includes(id) })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))} />
      </section>

      <section className="cartao min-w-0 p-5 xl:col-span-2">
        <h2 className={TITULO}>Lista no WhatsApp</h2>
        <p className="mt-0.5 text-sm text-texto-suave">Cinco minutos depois de fechar os pedidos, a lista de conferência vai em PDF para estes números, sem ninguém clicar.</p>
        <Suspense fallback={<p role="status" className="mt-3 text-sm text-texto-suave">Carregando</p>}>
          <ListaWhats empresaId={empresaId} filiais={cfg.filiais} limite={cfg.horaLimite} dono={perfil?.papel === "dono"} />
        </Suspense>
      </section>

      <section className="cartao min-w-0 p-5 xl:col-span-2">
        <h2 className={TITULO}>Pedidos de entrega criados</h2>
        <p className="mb-3 mt-0.5 text-sm text-texto-suave">
          Hoje até agora: {cfg.filiais.map((f) => `${f} ${contHoje.get(f) ?? 0}`).join(", ")}{item ? `, a ${brl(Number(item.preco))} cada` : ""}. Se entrar marmita depois das 08:35, atualize aqui antes de o entregador sair.
        </p>
        <GerarAgora />
        <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Pedidos de entrega dos últimos 15 dias">
          <table className="w-full min-w-[480px] text-sm">
            <thead className="rotulo text-left"><tr><th className="py-2 pr-3">Dia</th><th className="py-2 pr-3">Filial</th><th className="py-2 pr-3 text-right">Marmitas</th><th className="py-2 pr-3 text-right">Valor</th><th className="py-2 text-right">Pedido</th></tr></thead>
            <tbody className="divide-y divide-borda border-t border-borda">
              {historico.map((h) => {
                const p = Array.isArray(h.delivery_pedidos) ? h.delivery_pedidos[0] : h.delivery_pedidos;
                return (
                  <tr key={`${h.data}|${h.filial}`}>
                    <td className="py-2 pr-3 font-numero">{h.data.slice(8, 10)}/{h.data.slice(5, 7)}</td>
                    <td className="py-2 pr-3">{h.filial}</td>
                    <td className="py-2 pr-3 text-right"><span className="font-numero font-bold">{h.qtd}</span>{h.atualizado_em && <span className="block text-[13px] text-texto-suave">atualizado</span>}</td>
                    <td className="py-2 pr-3 text-right font-numero">{item ? brl(h.qtd * Number(item.preco)) : ""}</td>
                    <td className="py-2 text-right">{h.pedido_id && <Link href={`/delivery/${h.pedido_id}`} className="btn-mini">{p ? `${ST[p.status] ?? p.status}${p.pago ? ", recebido" : ""}` : "Abrir"}</Link>}</td>
                  </tr>
                );
              })}
              {historico.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-texto-suave">Nenhum pedido criado ainda. O primeiro sai na próxima manhã de entrega, às 08:35.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
