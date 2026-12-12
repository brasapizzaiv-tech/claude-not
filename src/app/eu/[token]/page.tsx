import Link from "next/link";
import { lerMarca } from "@/lib/marca";
import { Icone } from "@/components/icone";
import { cookies } from "next/headers";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { dataBR } from "@/lib/format";
import { CriarPin, EntrarPin } from "./pin";
import { PedidosColab, type PedidoColab } from "./pedidos";
import { PainelVencimentos } from "@/components/etiqueta-ui";
import { contarFaixas, hojeSP } from "@/lib/etiqueta-vencimentos";
import { lembretesDoColaborador } from "@/lib/lembretes-server";
import { LembretesHoje } from "./lembretes-hoje";
import { SairEu } from "./sair-eu";
import { RenovarAcesso } from "./renovar-acesso";
import { AvisosCelular } from "./avisos-celular";
import { EntregasDoDia } from "./entregas-do-dia";
import { pontoAResponder } from "@/lib/ponto-espelho";
import { buscarTodas } from "@/lib/supabase/todas";
import { modulosDaEmpresa } from "@/lib/modulos-empresa";
import { empresaTem, type ModuloKey } from "@/lib/permissoes";

const agoraMs = () => Date.now(); // fora do componente (regra de pureza)

// Entregas esperadas (migration 0336): pedidos cobrados, ainda sem conferir,
// já feitos (data até hoje). `cobrar` = previsto até hoje, sem "não veio" e
// fora do "ainda não chegou" (que agora vale até amanhã).
function entregasEsperadas(pedidos: PedidoColab[], hoje: string) {
  const agora = agoraMs();
  const espera = pedidos
    .filter((p) => p.cobrar && (p.status === "rascunho" || p.status === "enviado") && !p.conf_em && p.data <= hoje)
    .sort((a, b) => String(a.entrega ?? a.data).localeCompare(String(b.entrega ?? b.data)));
  const cobrar = espera
    .filter((p) => !p.nao_veio_em && !!p.entrega && p.entrega <= hoje && (!p.adiado_ate || new Date(p.adiado_ate).getTime() <= agora))
    .map((p) => p.id);
  return { espera, cobrar };
}
// Depois das 15 h (Brasília) a lista abre sozinha se tem o que responder.
const HORA_DE_COBRAR = 15;
function horaSP() {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const { nomeCurto } = await lerMarca();
  return {
    title: { absolute: `${nomeCurto} · Equipe` },
    appleWebApp: { capable: true, statusBarStyle: "default", title: nomeCurto },
    // Manifesto próprio: o app instalado abre no link da pessoa, não no site.
    manifest: `/eu/${token}/manifest.json`,
  };
}

async function Moldura({ children }: { children: React.ReactNode }) {
  const { logoUrl: logoDaEmpresa, nomeCurto } = await lerMarca();
  return (
    <div className="flex min-h-screen items-center justify-center bg-painel-fundo p-6">
      <div className="cartao w-full max-w-sm p-6">
        <div className="mb-5 flex flex-col items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoDaEmpresa} alt="" className="h-14 w-14 object-contain" />
          <p className="mt-2 text-xs font-semibold text-texto-fraco">
            {nomeCurto} · Equipe
          </p>
        </div>
        {children}
        <SairEu />
      </div>
    </div>
  );
}

export default async function AppColaboradorPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const supabase = await createClient();
  const { data: status } = await supabase.rpc("colaborador_status", {
    p_token: token,
  });

  if (!status) {
    return (
      <Moldura>
        <h1 className="text-center text-lg font-bold text-texto">
          Link inválido
        </h1>
        <p className="mt-2 text-center text-sm text-texto-suave">
          Peça um novo link ao responsável.
        </p>
      </Moldura>
    );
  }

  const nome = status.nome as string;
  const temPin = status.tem_pin as boolean;
  const saudacao = (
    <h1 className="mb-4 text-center text-xl font-bold text-texto">
      Olá, {nome}
    </h1>
  );

  if (!temPin) {
    return (
      <Moldura>
        {saudacao}
        <CriarPin token={token} />
      </Moldura>
    );
  }

  const jar = await cookies();
  const pinCookie = jar.get(`eu_${token}`)?.value ?? "";
  let home: { nome: string; contagens: Contagem[] } | null = null;
  let pedidos: PedidoColab[] = [];
  let produtos: { id: string; nome: string }[] = [];
  if (pinCookie) {
    const [{ data }, { data: peds }] = await Promise.all([
      supabase.rpc("colaborador_home", { p_token: token, p_pin: pinCookie }),
      supabase.rpc("colaborador_pedidos", { p_token: token, p_pin: pinCookie }),
    ]);
    if (data && !data.erro) home = data as { nome: string; contagens: Contagem[] };
    if (peds && !peds.erro) {
      pedidos = (peds.pedidos as PedidoColab[]) ?? [];
      produtos = (peds.produtos as { id: string; nome: string }[]) ?? [];
    }
  }

  if (!home) {
    return (
      <Moldura>
        {saudacao}
        <EntrarPin token={token} />
      </Moldura>
    );
  }

  const contagens = home.contagens ?? [];

  // Hub: se a pessoa tem perfil de folga, mostra o atalho "Minhas folgas".
  const admin = createAdminClient();
  const [{ data: folgaProf }, { data: colab }] = await Promise.all([
    admin.from("folgas_funcionarios").select("id").eq("token", token).eq("ativo", true).maybeSingle(),
    admin.from("colaboradores").select("id, faz_contagem, cobra_entregas, faz_etiquetas, faz_contas, faz_garcom, faz_cardapio, faz_cofre, faz_recepcao, ve_agenda, checklist_setores, bate_ponto, empresa_id").eq("token", token).maybeSingle(),
  ]);
  // Cada atalho só aparece se a caixinha da pessoa está marcada E a empresa
  // contratou o módulo (empresas.modulos, 0322; NULL = todos, a Brasa).
  const mods = await modulosDaEmpresa((colab?.empresa_id as string | null) ?? null);
  const tem = (...k: ModuloKey[]) => k.some((m) => empresaTem(mods, m));
  const temFolga = !!folgaProf && tem("folgas");
  const fazContagem = (colab?.faz_contagem ?? true) && tem("contagem");
  const fazEtiquetas = !!colab?.faz_etiquetas && tem("etiquetas");
  const fazContas = !!colab?.faz_contas && tem("contas", "financeiro");
  const fazGarcom = !!colab?.faz_garcom && tem("garcom", "salao");
  const fazRodizio = fazGarcom && tem("rodizio");
  const fazCardapio = !!colab?.faz_cardapio && tem("cardapio_dia");
  const fazCofre = !!colab?.faz_cofre && tem("cofre");
  const fazRecepcao = !!colab?.faz_recepcao && tem("recepcao", "reservas");
  const veAgenda = !!colab?.ve_agenda && tem("reservas", "folgas");
  const fazChecklist = ((colab?.checklist_setores as string[] | null) ?? []).length > 0 && tem("checklists");
  const temConferencia = (colab?.faz_contagem ?? true) && tem("conferencia");
  const temRetiradas = tem("retiradas");
  const entregas = entregasEsperadas(pedidos, hojeSP());
  const temSolicitacoes = tem("solicitacoes");
  const temLembretes = tem("lembretes");

  // Contas abertas (só pra quem tem a função gerencial).
  let contasAbertas = 0;
  let contasVencidas = 0;
  if (fazContas) {
    const { data: abertas } = await buscarTodas<Record<string, unknown>>((de, ate) => admin.from("lancamentos").select("vencimento, dre_categorias(tipo)").eq("empresa_id", colab?.empresa_id as string).eq("pago", false).order("id").range(de, ate)).then((data) => ({ data }));
    const hojeC = new Date(new Date().getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);
    for (const l of (abertas as { vencimento: string | null; dre_categorias: { tipo?: string } | { tipo?: string }[] | null }[]) ?? []) {
      const cat = Array.isArray(l.dre_categorias) ? l.dre_categorias[0] : l.dre_categorias;
      if (cat?.tipo === "receita") continue;
      contasAbertas++;
      if (l.vencimento && l.vencimento < hojeC) contasVencidas++;
    }
  }

  // Painel de vencimentos das etiquetas (só pra quem mexe com etiquetas).
  let contagemEtq = null as ReturnType<typeof contarFaixas> | null;
  if (fazEtiquetas) {
    const { data: ativas } = await buscarTodas<Record<string, unknown>>((de, ate) => admin.from("etiquetas").select("validade").eq("empresa_id", colab?.empresa_id as string).eq("status", "ativa").order("id").range(de, ate)).then((data) => ({ data }));
    contagemEtq = contarFaixas((ativas as { validade: string | null }[]) ?? [], hojeSP());
  }

  // Minhas compras internas (só leitura).
  let compras: { item: string; valor: number; data: string; status: string; data_pagamento: string | null; obs_pagamento: string | null }[] = [];
  if (colab?.id && temRetiradas) {
    const { data: rets } = await admin
      .from("retiradas")
      .select("item, valor, data, status, data_pagamento, obs_pagamento")
      .eq("colaborador_id", colab.id)
      .order("data", { ascending: false })
      .limit(60);
    compras = (rets as typeof compras) ?? [];
  }
  const abertoTotal = compras.filter((r) => r.status === "aberto").reduce((s, r) => s + Number(r.valor), 0);

  // Último acerto da semana (Meus pagamentos).
  let ultimoPag: { segunda: string; emMaos: number; pago: boolean } | null = null;
  if (colab?.id) {
    const { data: sp } = await admin
      .from("semana_pagamentos")
      .select("segunda, valor, desconto, lancamentos(pago)")
      .eq("colaborador_id", colab.id)
      .order("segunda", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (sp) {
      const lanc = Array.isArray(sp.lancamentos) ? (sp.lancamentos as { pago: boolean }[])[0] : (sp.lancamentos as { pago: boolean } | null);
      ultimoPag = { segunda: sp.segunda as string, emMaos: Number(sp.valor) - (Number(sp.desconto) || 0), pago: !!lanc?.pago };
    }
  }
  // Pedidos de compra pendentes desta pessoa (botão "Pedir compra").
  let pedidosCompra = 0;
  if (colab?.id) {
    const { count } = await admin
      .from("solicitacoes_compra")
      .select("id", { count: "exact", head: true })
      .eq("colaborador_id", colab.id)
      .eq("status", "pendente");
    pedidosCompra = count ?? 0;
  }
  // Meu ponto: o mês fechado sem resposta, ou que mudou depois dela (migration 0254).
  const pontoPendente = colab?.id && colab.bate_ponto ? await pontoAResponder(admin, colab.id as string, colab.empresa_id as string) : null;
  // Documentos pra assinar (migration 0257).
  let docsPendentes = 0, docsTotal = 0;
  if (colab?.id) {
    const { data: ds } = await admin.from("colaborador_documentos").select("assinado_em").eq("colaborador_id", colab.id).eq("pedir_assinatura", true);
    docsTotal = ds?.length ?? 0;
    docsPendentes = ((ds ?? []) as { assinado_em: string | null }[]).filter((d) => !d.assinado_em).length;
  }
  // Lembretes da gestão pra hoje (Visto / Feito).
  const lembretes = colab?.id && temLembretes ? await lembretesDoColaborador(colab.id as string) : [];
  const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const fData = (s: string) => { const [, m, d] = s.split("-"); return `${d}/${m}`; };

  return (
    <Moldura>
      {saudacao}
      {/^\d{4}$/.test(pinCookie) && <RenovarAcesso token={token} />}
      <AvisosCelular token={token} />
      <LembretesHoje token={token} itens={lembretes} />
      {temConferencia && entregas.espera.length > 0 && (
        <EntregasDoDia
          token={token}
          pedidos={entregas.espera}
          produtos={produtos}
          hoje={hojeSP()}
          cobrarIds={entregas.cobrar}
          obrigar={colab?.cobra_entregas !== false && horaSP() >= HORA_DE_COBRAR}
        />
      )}
      {temFolga && (
        <Link
          href={`/folga/${token}`}
          className="cartao-foco mb-3 flex min-h-[64px] items-center justify-center p-4 text-center font-semibold"
        >
          <Icone nome="folga" tamanho={17} className="mr-1.5" /> Minhas folgas
        </Link>
      )}
      {fazContas && (
        <Link
          href={`/eu/${token}/contas`}
          className="cartao mb-3 flex min-h-[64px] items-center justify-between gap-3 p-4 font-semibold text-texto transition hover:bg-superficie-suave"
        >
          <span className="inline-flex items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-controle bg-destaque text-texto-marca-pilula"><Icone nome="dinheiro" tamanho={18} /></span> Contas a pagar</span>
          <span className="text-xs font-normal text-texto-suave">
            {contasAbertas} aberta(s){contasVencidas > 0 ? ` · ${contasVencidas} vencida(s)` : ""}
          </span>
        </Link>
      )}
      {fazGarcom && (
        <a
          href={`/eu/${token}/garcom`}
          className="cartao mb-3 flex min-h-[64px] items-center justify-between gap-3 p-4 font-semibold text-texto transition hover:bg-superficie-suave"
        >
          <span className="inline-flex items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-controle bg-destaque text-texto-marca-pilula"><Icone nome="garcom" tamanho={18} /></span> Modo garçom</span>
          <span className="text-xs font-normal text-texto-suave">mesas, pedidos, conta →</span>
        </a>
      )}
      {fazRecepcao && (
        <Link
          href={`/eu/${token}/reservas`}
          className="cartao mb-3 flex min-h-[64px] items-center justify-between gap-3 p-4 font-semibold text-texto transition hover:bg-superficie-suave"
        >
          <span className="inline-flex items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-controle bg-destaque text-texto-marca-pilula"><Icone nome="agenda" tamanho={18} /></span> Reservas de hoje</span>
          <span className="text-xs font-normal text-texto-suave">quem chegou, mesa →</span>
        </Link>
      )}
      {veAgenda && (
        <Link
          href={`/eu/${token}/agenda`}
          className="cartao mb-3 flex min-h-[64px] items-center justify-between gap-3 p-4 font-semibold text-texto transition hover:bg-superficie-suave"
        >
          <span className="inline-flex items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-controle bg-destaque text-texto-marca-pilula"><Icone nome="agenda" tamanho={18} /></span> Reservas e folgas</span>
          <span className="text-xs font-normal text-texto-suave">próximos 15 dias →</span>
        </Link>
      )}
      {fazChecklist && (
        <Link
          href={`/eu/${token}/checklist`}
          className="cartao mb-3 flex min-h-[64px] items-center justify-between gap-3 p-4 font-semibold text-texto transition hover:bg-superficie-suave"
        >
          <span className="inline-flex items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-controle bg-destaque text-texto-marca-pilula"><Icone nome="checklist" tamanho={18} /></span> Checklists</span>
          <span className="text-xs font-normal text-texto-suave">abertura e fechamento →</span>
        </Link>
      )}
      {fazCardapio && (
        <Link
          href={`/eu/${token}/cardapio`}
          className="cartao mb-3 flex min-h-[64px] items-center justify-between gap-3 p-4 font-semibold text-texto transition hover:bg-superficie-suave"
        >
          <span className="inline-flex items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-controle bg-destaque text-texto-marca-pilula"><Icone nome="salao" tamanho={18} /></span> Cardápio do dia</span>
          <span className="text-xs font-normal text-texto-suave">buffet, saladas, marmitas →</span>
        </Link>
      )}
      {fazCofre && (
        <Link
          href={`/eu/${token}/cofre`}
          className="cartao mb-3 flex min-h-[64px] items-center justify-between gap-3 p-4 font-semibold text-texto transition hover:bg-superficie-suave"
        >
          <span className="inline-flex items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-controle bg-destaque text-texto-marca-pilula"><Icone nome="cofre" tamanho={18} /></span> Cofre</span>
          <span className="text-xs font-normal text-texto-suave">saldo, guardar, pagar →</span>
        </Link>
      )}
      {fazRodizio && (
        <Link
          href={`/eu/${token}/rodizio`}
          className="cartao mb-3 flex min-h-[64px] items-center justify-between gap-3 p-4 font-semibold text-texto transition hover:bg-superficie-suave"
        >
          <span className="inline-flex items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-controle bg-destaque text-texto-marca-pilula"><Icone nome="pizza" tamanho={18} /></span> Rodízio</span>
          <span className="text-xs font-normal text-texto-suave">pedir pizza ou massa pra mesa →</span>
        </Link>
      )}
      {fazEtiquetas && contagemEtq && (
        <div className="mb-3">
          <p className="mb-1.5 text-center text-mini font-semibold text-texto-fraco">Vencimentos das etiquetas</p>
          <PainelVencimentos contagem={contagemEtq} base={`/eu/${token}/etiqueta/vencimentos`} />
        </div>
      )}
      {fazEtiquetas && (
        <div className="mb-3 grid grid-cols-2 gap-3">
          <Link href={`/eu/${token}/etiqueta`} className="btn-principal min-h-[64px] text-base">
            <Icone nome="etiqueta" tamanho={17} className="mr-1.5" /> Nova etiqueta
          </Link>
          <Link href={`/eu/${token}/baixa`} className="btn-secundario min-h-[64px] text-base">
            <Icone nome="camera" tamanho={17} className="mr-1.5" /> Dar baixa
          </Link>
        </div>
      )}
      {docsTotal > 0 && (
        <Link
          href={`/eu/${token}/documentos`}
          className="cartao mb-3 flex min-h-[64px] items-center justify-between gap-3 p-4 font-semibold text-texto transition hover:bg-superficie-suave"
        >
          <span className="inline-flex items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-controle bg-destaque text-texto-marca-pilula"><Icone nome="checklist" tamanho={18} /></span> Meus documentos</span>
          {docsPendentes > 0 ? <span className="pilula pilula-urgente">{docsPendentes} pra assinar</span> : <span className="text-xs font-normal text-texto-suave">assinados</span>}
        </Link>
      )}
      {colab?.bate_ponto && (
        <Link
          href={`/eu/${token}/ponto`}
          className="cartao mb-3 flex min-h-[64px] items-center justify-between gap-3 p-4 font-semibold text-texto transition hover:bg-superficie-suave"
        >
          <span className="inline-flex items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-controle bg-destaque text-texto-marca-pilula"><Icone nome="relogio" tamanho={18} /></span> Meu ponto</span>
          {pontoPendente ? <span className="pilula pilula-urgente">assinar {pontoPendente}</span> : <span className="text-xs font-normal text-texto-suave">batidas e horas</span>}
        </Link>
      )}
      <Link
        href={`/eu/${token}/pagamentos`}
        className="cartao mb-3 flex min-h-[64px] items-center justify-between gap-3 p-4 font-semibold text-texto transition hover:bg-superficie-suave"
      >
        <span className="inline-flex items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-controle bg-destaque text-texto-marca-pilula"><Icone nome="dinheiro" tamanho={18} /></span> Meus pagamentos</span>
        <span className="text-xs font-normal text-texto-suave">
          {ultimoPag
            ? `${ultimoPag.segunda.slice(8, 10)}/${ultimoPag.segunda.slice(5, 7)}: ${brl(ultimoPag.emMaos)} ${ultimoPag.pago ? "✓" : "· aguardando"}`
            : "ver semanas"}
        </span>
      </Link>
      {temSolicitacoes && <Link
        href={`/eu/${token}/compras`}
        className="cartao mb-3 flex min-h-[64px] items-center justify-between gap-3 p-4 font-semibold text-texto transition hover:bg-superficie-suave"
      >
        <span className="inline-flex items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-controle bg-destaque text-texto-marca-pilula"><Icone nome="ferramenta" tamanho={18} /></span> Compra ou manutenção</span>
        <span className="text-xs font-normal text-texto-suave">
          {pedidosCompra > 0 ? `${pedidosCompra} aguardando` : "faltou algo ou quebrou? avise aqui"}
        </span>
      </Link>}
      {compras.length > 0 && (
        <div className="cartao mb-3 p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="inline-flex items-center gap-2 font-semibold text-texto"><Icone nome="compras" tamanho={17} /> Minhas compras</span>
            <span className={`text-sm font-bold ${abertoTotal > 0 ? "text-aviso-texto" : "text-ok-texto"}`}>
              {abertoTotal > 0 ? `Em aberto: ${brl(abertoTotal)}` : "Tudo pago ✓"}
            </span>
          </div>
          <ul className="space-y-1 text-sm">
            {compras.slice(0, 8).map((r, i) => (
              <li key={i} className="flex items-start justify-between gap-2 text-texto-suave">
                <span className="min-w-0">
                  <span className="block truncate">{fData(r.data)} · {r.item}</span>
                  {r.status === "pago" && (r.data_pagamento || r.obs_pagamento) && (
                    <span className="block text-xs text-ok-texto">pago{r.data_pagamento ? ` ${fData(r.data_pagamento)}` : ""}{r.obs_pagamento ? ` · ${r.obs_pagamento}` : ""}</span>
                  )}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {brl(Number(r.valor))}
                  <span className={r.status === "pago" ? "text-ok-texto" : "text-aviso-texto"}>{r.status === "pago" ? "pago" : "aberto"}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {fazContagem && (
        <>
          {contagens.length === 0 ? (
            <div className="rounded-cartao bg-painel-cartao p-8 text-center text-sm text-texto-suave">
              Nenhuma contagem agora.
              <br />
              Volte no dia da contagem.
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-center text-sm text-texto-suave">
                Você tem contagem para fazer:
              </p>
              {contagens.map((c) => (
                <Link
                  key={c.token}
                  href={`/contar/${c.token}`}
                  className="block rounded-cartao bg-orange-500 p-4 text-center font-semibold text-marca-sobre-primaria hover:brightness-105"
                >
                  <Icone nome="pacote" tamanho={15} className="mr-1.5" /> {c.descricao || "Contagem"}
                  {c.data && (
                    <span className="mt-0.5 block text-xs font-normal text-orange-100">
                      {dataBR(c.data)}
                    </span>
                  )}
                </Link>
              ))}
            </div>
          )}

          <PedidosColab token={token} pedidos={pedidos} produtos={produtos} />
        </>
      )}
    </Moldura>
  );
}

type Contagem = { token: string; descricao: string | null; data: string | null };
