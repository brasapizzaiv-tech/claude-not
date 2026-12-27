// Tela inicial do app da equipe, já com o PIN conferido (etapa 9, 27/12/2026).
//
// Três grupos: "Para fazer agora", "Trabalho" e "Meu espaço". Cada bloco só
// aparece se a caixinha da pessoa está marcada E a empresa contratou o módulo
// (empresas.modulos, 0322; NULL = todos, a Brasa). Grupo vazio some: quem só tem
// o básico vê direto "Meu espaço".
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { adminDaEmpresa } from "@/lib/supabase/admin-empresa";
import { buscarTodas } from "@/lib/supabase/todas";
import { modulosDaEmpresa } from "@/lib/modulos-empresa";
import { empresaTem, type ModuloKey } from "@/lib/permissoes";
import { listasDoDia } from "@/lib/checklists-core";
import { contarFaixas, hojeSP } from "@/lib/etiqueta-vencimentos";
import { lembretesDoColaborador } from "@/lib/lembretes-server";
import { pontoAResponder } from "@/lib/ponto-espelho";
import { dataBR, moedaBR } from "@/lib/format";
import {
  dataPorExtenso, fraseDoQueFalta, iniciais, primeiroNome, resumoChecklists, separarPedidos, TEXTO_GARCOM_NEGADO,
  type ListaResumo, type MotivoGarcom,
} from "@/lib/app-equipe-tela";
import type { PedidoColab } from "./pedidos";
import { LembretesFeitos, LembretesPendentes } from "./lembretes-hoje";
import { MinhasCompras, type MinhaCompra } from "./minhas-compras";
import { EntregasDoDia } from "./entregas-do-dia";
import { AvisosCelular } from "./avisos-celular";
import { AtualizarAoVoltar } from "./atualizar-ao-voltar";
import { RenovarAcesso } from "./renovar-acesso";
import { TentarDeNovo } from "./tentar-de-novo";
import { SairEu } from "./sair-eu";
import { BLOCO, BOTAO_MEU, CartaoTarefa, GRADE, Grupo, TextoBloco, TextoMeu } from "./pecas";

const agoraMs = () => Date.now(); // fora do componente (regra de pureza)

// Entregas esperadas (migration 0336): pedidos cobrados, ainda sem conferir,
// já feitos (data até hoje). `cobrar` = previsto até hoje, sem "não veio" e
// fora do "ainda não chegou" (que agora vale até amanhã).
function entregasEsperadas(pedidos: PedidoColab[], hoje: string, agora: number) {
  const espera = pedidos
    .filter((p) => p.cobrar && (p.status === "rascunho" || p.status === "enviado") && !p.conf_em && p.data <= hoje)
    .sort((a, b) => String(a.entrega ?? a.data).localeCompare(String(b.entrega ?? b.data)));
  const paraHoje = espera.filter((p) => !p.nao_veio_em && !!p.entrega && p.entrega <= hoje);
  const cobrar = paraHoje.filter((p) => !p.adiado_ate || new Date(p.adiado_ate).getTime() <= agora).map((p) => p.id);
  return { espera, cobrar, temParaHoje: paraHoje.length > 0 };
}
// Depois das 15 h (Brasília) a lista abre sozinha se tem o que responder.
const HORA_DE_COBRAR = 15;
const horaSP = () => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23" }).format(new Date()));

const COLUNAS = "id, faz_contagem, cobra_entregas, faz_etiquetas, faz_contas, faz_garcom, faz_cardapio, faz_cofre, faz_recepcao, ve_agenda, checklist_setores, bate_ponto, empresa_id";
export type Contagem = { token: string; descricao: string | null; data: string | null };
type Conta = { vencimento: string | null; dre_categorias: { tipo?: string } | { tipo?: string }[] | null };
const um = <T,>(x: T | T[] | null) => (Array.isArray(x) ? (x[0] ?? null) : x);
const nomes = (l: ListaResumo[], max: number) => `${l.slice(0, max).map((x) => x.nome).join(" · ")}${l.length > max ? ` e mais ${l.length - max}` : ""}`;

/** Tudo o que a tela mostra, lido de uma vez. `falhou` = alguma leitura não veio:
 *  a tela avisa, em vez de dizer que está tudo em dia. */
async function lerInicio(token: string) {
  let falhou = false;
  const admin = createAdminClient(() => { falhou = true; });
  const [{ data: folga }, { data: colab }] = await Promise.all([
    admin.from("folgas_funcionarios").select("id").eq("token", token).eq("ativo", true).maybeSingle(),
    admin.from("colaboradores").select(COLUNAS).eq("token", token).maybeSingle(),
  ]);
  if (!colab) return null;
  const id = colab.id as string, empresa = colab.empresa_id as string, hoje = hojeSP();
  const db = adminDaEmpresa(empresa, admin);
  const mods = await modulosDaEmpresa(empresa);
  const tem = (...k: ModuloKey[]) => k.some((m) => empresaTem(mods, m));
  const setores = (colab.checklist_setores as string[] | null) ?? [];
  const contagem = colab.faz_contagem ?? true;
  const garcom = !!colab.faz_garcom && tem("garcom", "salao");
  const pode = {
    folga: !!folga && tem("folgas"),
    contagem: contagem && tem("contagem"),
    conferencia: contagem && tem("conferencia"),
    etiquetas: !!colab.faz_etiquetas && tem("etiquetas"),
    contas: !!colab.faz_contas && tem("contas", "financeiro"),
    garcom,
    rodizio: garcom && tem("rodizio"),
    cardapio: !!colab.faz_cardapio && tem("cardapio_dia"),
    cofre: !!colab.faz_cofre && tem("cofre"),
    recepcao: !!colab.faz_recepcao && tem("recepcao", "reservas"),
    agenda: !!colab.ve_agenda && tem("reservas", "folgas"),
    checklist: setores.length > 0 && tem("checklists"),
    ponto: !!colab.bate_ponto,
    solicitacoes: tem("solicitacoes"),
  };

  const [listas, lembretes, contas, etiquetas, reservas, compras, semana, pedidosCompra, ponto, documentos] = await Promise.all([
    pode.checklist ? listasDoDia(db, setores, hoje) : [],
    tem("lembretes") ? lembretesDoColaborador(id, admin) : [],
    pode.contas ? buscarTodas<Conta>((de, ate) => db.from("lancamentos").select("vencimento, dre_categorias(tipo)").eq("pago", false).order("id").range(de, ate)) : [],
    pode.etiquetas ? buscarTodas<{ validade: string | null }>((de, ate) => db.from("etiquetas").select("validade").eq("status", "ativa").order("id").range(de, ate)) : [],
    pode.recepcao ? db.from("reservas").select("id", { count: "exact", head: true }).eq("data", hoje).neq("status", "cancelada") : { count: 0 },
    tem("retiradas")
      ? admin.from("retiradas").select("item, valor, data, status, data_pagamento, obs_pagamento").eq("colaborador_id", id).order("data", { ascending: false }).limit(60)
      : { data: [] },
    admin.from("semana_pagamentos").select("segunda, valor, desconto, lancamentos(pago)").eq("colaborador_id", id).order("segunda", { ascending: false }).limit(1).maybeSingle(),
    pode.solicitacoes ? admin.from("solicitacoes_compra").select("id", { count: "exact", head: true }).eq("colaborador_id", id).eq("status", "pendente") : { count: 0 },
    pode.ponto ? pontoAResponder(admin, id, empresa) : null,
    admin.from("colaborador_documentos").select("assinado_em").eq("colaborador_id", id).eq("pedir_assinatura", true),
  ]);

  const abertas = contas.filter((l) => um(l.dre_categorias)?.tipo !== "receita");
  const sem = semana.data as { segunda: string; valor: number; desconto: number | null; lancamentos: { pago: boolean } | { pago: boolean }[] | null } | null;
  const docs = (documentos.data ?? []) as { assinado_em: string | null }[];
  return {
    falhou, hoje, pode, cobraEntregas: colab.cobra_entregas !== false, lembretes, ponto,
    checklists: resumoChecklists(listas.map((l) => ({
      id: l.modelo.id, nome: l.modelo.nome, total: l.situacao.total, feitos: l.situacao.feitos, concluida: l.situacao.concluida,
      faltam: l.faltam,
    }))),
    contas: { abertas: abertas.length, vencidas: abertas.filter((l) => l.vencimento && l.vencimento < hoje).length },
    etiquetas: contarFaixas(etiquetas, hoje),
    reservas: reservas.count ?? 0,
    compras: (compras.data ?? []) as MinhaCompra[],
    semana: sem && { segunda: sem.segunda, emMaos: Number(sem.valor) - (Number(sem.desconto) || 0), pago: !!um(sem.lancamentos)?.pago },
    pedidosCompra: pedidosCompra.count ?? 0,
    docs: { total: docs.length, pendentes: docs.filter((d) => !d.assinado_em).length },
  };
}

export async function InicioDoApp({ token, nome, contagens, pedidos, produtos, pedidosFalharam, pinAntigo, motivo }: {
  token: string; nome: string; contagens: Contagem[];
  pedidos: PedidoColab[]; produtos: { id: string; nome: string }[]; pedidosFalharam: boolean;
  /** Celular que ainda guarda o PIN, e não a chave de acesso. */
  pinAntigo: boolean;
  motivo: MotivoGarcom | null;
}) {
  const d = await lerInicio(token);
  const base = `/eu/${token}`;
  if (!d) {
    return <main className="mx-auto max-w-md p-4"><TentarDeNovo>Não consegui abrir o app agora. Confira a internet e tente de novo.</TentarDeNovo><SairEu /></main>;
  }
  const { pode, checklists: ck, etiquetas: etq } = d;
  const falhou = d.falhou || pedidosFalharam;
  const agora = agoraMs();
  const entregas = entregasEsperadas(pedidos, d.hoje, agora);
  const temEntregas = pode.conferencia && entregas.espera.length > 0;
  const contar = pode.contagem ? contagens : [];
  const lembrar = d.lembretes.filter((l) => !l.confirmado);
  const aConferir = separarPedidos(pedidos, agora).pendentes.length;
  const emAberto = d.compras.filter((r) => r.status === "aberto").reduce((s, r) => s + Number(r.valor), 0);

  const [lista] = ck.andamento;
  const temChecklist = ck.andamento.length + ck.porComecar.length > 0;
  const temTarefa = temChecklist || contar.length > 0 || lembrar.length > 0 || (temEntregas && entregas.temParaHoje) || d.docs.pendentes > 0 || !!d.ponto;
  // Quem tem rotina (checklist ou contagem) vê "Tudo em dia"; os outros não veem o grupo.
  const temRotina = pode.checklist || pode.contagem;
  const entregasDoDia = (forma: "tarefa" | "bloco") => (
    <EntregasDoDia token={token} pedidos={entregas.espera} produtos={produtos} hoje={d.hoje} cobrarIds={entregas.cobrar} obrigar={d.cobraEntregas && horaSP() >= HORA_DE_COBRAR} forma={forma} />
  );

  const temPedidos = pode.contagem && pedidos.length > 0;
  const temTrabalho = pode.garcom || pode.etiquetas || pode.recepcao || pode.agenda || pode.cardapio || pode.contas || pode.cofre || pode.checklist || temPedidos || (temEntregas && !entregas.temParaHoje);

  return (
    <main className="mx-auto flex min-h-[calc(100dvh_-_env(safe-area-inset-top,0px)_-_env(safe-area-inset-bottom,0px))] max-w-md flex-col gap-5 px-4 py-5">
      <AtualizarAoVoltar />
      {pinAntigo && <RenovarAcesso token={token} />}
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-texto-suave">{dataPorExtenso(d.hoje)}</p>
          <h1 className="titulo-pagina mt-0.5 break-words">Oi, {primeiroNome(nome)}</h1>
        </div>
        <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-destaque font-numero text-base font-bold text-texto-marca-pilula">{iniciais(nome)}</span>
      </header>

      {falhou && <TentarDeNovo>Não consegui ler tudo agora. Pode faltar coisa nesta tela.</TentarDeNovo>}
      {motivo && (
        <div role="alert" className="rounded-cartao bg-aviso-fundo p-4 text-sm text-aviso-texto">
          <p className="font-bold">{TEXTO_GARCOM_NEGADO[motivo].titulo}</p>
          <p className="mt-1">{TEXTO_GARCOM_NEGADO[motivo].texto}</p>
        </div>
      )}

      {(temTarefa || (temRotina && !falhou)) && (
        <Grupo titulo="Para fazer agora">
          <div className="space-y-2.5">
            {!temTarefa && (
              <div className="cartao p-4">
                <p className="text-base font-bold text-texto">Tudo em dia</p>
                <p className="mt-0.5 text-sm text-texto-suave">Nada esperando você agora.</p>
              </div>
            )}
            {lista && (
              <CartaoTarefa titulo={lista.nome} texto={`${lista.feitos} de ${lista.total} feitos`} botao="Continuar" href={`${base}/checklist?lista=${lista.id}`}
                extra={
                  <div className="mt-2.5 space-y-1 border-t border-borda pt-2.5 text-sm text-texto-suave">
                    <p>{fraseDoQueFalta(lista.faltam)}</p>
                    {ck.andamento.length > 1 && <p>Também começadas: {nomes(ck.andamento.slice(1), 2)}</p>}
                    {ck.porComecar.length > 0 && <p>Por começar: {nomes(ck.porComecar, 2)}</p>}
                  </div>
                }
              />
            )}
            {!lista && ck.porComecar.length === 1 && (
              <CartaoTarefa titulo={ck.porComecar[0].nome} texto={`Checklist · ${ck.porComecar[0].total} ${ck.porComecar[0].total === 1 ? "item" : "itens"}`} botao="Começar" href={`${base}/checklist?lista=${ck.porComecar[0].id}`} />
            )}
            {!lista && ck.porComecar.length > 1 && (
              <CartaoTarefa titulo="Checklists de hoje" texto={`${ck.porComecar.length} por começar: ${nomes(ck.porComecar, 2)}`} botao="Abrir" href={`${base}/checklist`} />
            )}
            {contar.map((c) => (
              <CartaoTarefa key={c.token} titulo={c.descricao || "Contagem"} texto={c.data ? `Contagem do dia ${dataBR(c.data)}` : "Esperando você contar"} botao="Contar" href={`/contar/${c.token}`} />
            ))}
            {temEntregas && entregas.temParaHoje && entregasDoDia("tarefa")}
            <LembretesPendentes token={token} itens={lembrar} />
            {d.ponto && <CartaoTarefa titulo="Assinar o ponto" texto={`Período de ${d.ponto}`} botao="Assinar" href={`${base}/ponto`} />}
            {d.docs.pendentes > 0 && (
              <CartaoTarefa titulo={d.docs.pendentes === 1 ? "Documento para assinar" : "Documentos para assinar"} texto={d.docs.pendentes === 1 ? "1 esperando você" : `${d.docs.pendentes} esperando você`} botao="Assinar" href={`${base}/documentos`} />
            )}
          </div>
        </Grupo>
      )}
      <LembretesFeitos itens={d.lembretes.filter((l) => l.confirmado)} />
      <AvisosCelular token={token} />

      {temTrabalho && (
        <Grupo titulo="Trabalho">
          <div className={GRADE}>
            {/* <a>, e não <Link>: essa rota grava o acesso e manda pro /garcom. */}
            {pode.garcom && <a href={`${base}/garcom`} className={BLOCO}><TextoBloco titulo="Modo garçom" texto="mesas e pedidos" /></a>}
            {pode.rodizio && <Link href={`${base}/rodizio`} className={BLOCO}><TextoBloco titulo="Rodízio" texto="pizza para a mesa" /></Link>}
            {pode.etiquetas && (
              <>
                <Link href={`${base}/etiqueta`} className={BLOCO}><TextoBloco titulo="Nova etiqueta" texto="com a validade" /></Link>
                <Link href={`${base}/baixa`} className={BLOCO}><TextoBloco titulo="Dar baixa" texto="ler a etiqueta usada" /></Link>
                <Link href={`${base}/etiqueta/vencimentos`} className={BLOCO}>
                  <TextoBloco titulo="Vencimentos" alerta={etq.vencidas > 0}
                    texto={[etq.vencidas > 0 && `${etq.vencidas} ${etq.vencidas === 1 ? "vencida" : "vencidas"}`, etq.hoje > 0 && `${etq.hoje} ${etq.hoje === 1 ? "vence" : "vencem"} hoje`].filter(Boolean).join(" · ") || "nada vence hoje"} />
                </Link>
              </>
            )}
            {pode.recepcao && <Link href={`${base}/reservas`} className={BLOCO}><TextoBloco titulo="Reservas" texto={d.reservas > 0 ? `${d.reservas} hoje` : "nenhuma hoje"} /></Link>}
            {pode.agenda && <Link href={`${base}/agenda`} className={BLOCO}><TextoBloco titulo="Reservas e folgas" texto="próximos 15 dias" /></Link>}
            {pode.cardapio && <Link href={`${base}/cardapio`} className={BLOCO}><TextoBloco titulo="Cardápio do dia" texto="buffet e marmitas" /></Link>}
            {pode.contas && (
              <Link href={`${base}/contas`} className={BLOCO}>
                <TextoBloco titulo="Contas a pagar" alerta={d.contas.vencidas > 0} texto={`${d.contas.abertas} ${d.contas.abertas === 1 ? "aberta" : "abertas"}${d.contas.vencidas > 0 ? ` · ${d.contas.vencidas} ${d.contas.vencidas === 1 ? "vencida" : "vencidas"}` : ""}`} />
              </Link>
            )}
            {pode.cofre && <Link href={`${base}/cofre`} className={BLOCO}><TextoBloco titulo="Cofre" texto="saldo, guardar, pagar" /></Link>}
            {pode.checklist && <Link href={`${base}/checklist`} className={BLOCO}><TextoBloco titulo="Checklists" texto={ck.total > 0 ? `${ck.prontas} de ${ck.total} ${ck.total === 1 ? "pronta" : "prontas"} hoje` : "nenhuma hoje"} /></Link>}
            {temPedidos && <Link href={`${base}/pedidos`} className={BLOCO}><TextoBloco titulo="Pedidos" texto={aConferir > 0 ? `${aConferir} a conferir` : "de fornecedor"} /></Link>}
            {temEntregas && !entregas.temParaHoje && entregasDoDia("bloco")}
          </div>
        </Grupo>
      )}

      <Grupo titulo="Meu espaço">
        <div className={GRADE.replace("gap-2.5", "gap-2")}>
          {pode.ponto && <Link href={`${base}/ponto`} className={BOTAO_MEU}><TextoMeu titulo="Meu ponto" /></Link>}
          {pode.folga && <Link href={`/folga/${token}`} className={BOTAO_MEU}><TextoMeu titulo="Folgas" /></Link>}
          <Link href={`${base}/pagamentos`} className={BOTAO_MEU}>
            <TextoMeu titulo="Pagamentos" texto={d.semana && `${dataBR(d.semana.segunda).slice(0, 5)}: ${moedaBR(d.semana.emMaos)} ${d.semana.pago ? "pago" : "aguardando"}`} />
          </Link>
          {d.docs.total > 0 && <Link href={`${base}/documentos`} className={BOTAO_MEU}><TextoMeu titulo="Documentos" /></Link>}
          {d.compras.length > 0 && (
            <MinhasCompras compras={d.compras} aberto={emAberto} className={BOTAO_MEU}>
              <TextoMeu titulo="Minhas compras" texto={emAberto > 0 ? `${moedaBR(emAberto)} em aberto` : "tudo pago"} />
            </MinhasCompras>
          )}
          {pode.solicitacoes && (
            <Link href={`${base}/compras`} className={BOTAO_MEU}>
              <TextoMeu titulo="Compra ou manutenção" texto={d.pedidosCompra > 0 ? `${d.pedidosCompra} aguardando` : "faltou ou quebrou? avise"} />
            </Link>
          )}
        </div>
      </Grupo>

      <div className="mt-auto [&>div]:mt-0"><SairEu /></div>
    </main>
  );
}
