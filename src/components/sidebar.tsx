"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { PERMISSOES_CLIENTES, empresaTem, podeAcessar, type ModuloKey, type ModulosEmpresa } from "@/lib/permissoes";
import { Icone, type NomeIcone } from "@/components/icone";
import { TEMA_PADRAO, type Tema } from "@/lib/tema";
import { SeletorTema } from "@/components/seletor-tema";
import { teclaDe } from "@/lib/atalhos";
import { ABAS_DELIVERY, enderecosDoConjunto } from "@/lib/abas-areas";

// Menu lateral — barra estreita só de ícones (72 px).
//
// Por que assim: o sistema tem 7 grupos e cerca de 40 telas. Em 72 px cabem os
// 7 ícones de grupo, não as 40 telas. Então a barra mostra os grupos, e clicar
// num deles abre um painel ao lado com as telas daquele grupo. O conteúdo ganha
// ~176 px de largura, que é onde as tabelas agradecem.
//
// No celular continua o menu que desliza por cima, porque já existia e dá conta
// das 40 telas melhor que uma barra embaixo com 5 lugares.
//
// Layout novo (out/2026): logo num quadrado (grafite com a inicial em laranja
// no claro, laranja no escuro), item ativo em pêssego com o ícone no laranja de
// texto, avatar da pessoa embaixo — que abre tema e sair.

// ativoEm: outros endereços que acendem este item (as abas da área — ex.:
// "App do delivery" acende em /delivery/cupons, que também começa com /delivery).
type Item = { href: string; label: string; icon: NomeIcone; external?: boolean; aviso?: number; ativoEm?: string[] };
type Grupo = { key: string; label: string; icon: NomeIcone; itens: Item[]; aviso?: number };

const RAIL = 72; // largura da barra, em pixels
const K_ABERTOS = "sidebar_grupos";

// Quais grupos estão abertos no menu do celular, lembrado no navegador.
const ouvintes = new Set<() => void>();
function subscribe(cb: () => void) {
  ouvintes.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    ouvintes.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
function lerAbertosRaw() {
  try { return localStorage.getItem(K_ABERTOS) || "{}"; } catch { return "{}"; }
}
function gravarAbertos(v: Record<string, boolean>) {
  try { localStorage.setItem(K_ABERTOS, JSON.stringify(v)); } catch {}
  ouvintes.forEach((f) => f());
}

// Rodinha no item que a pessoa acabou de clicar, enquanto a tela vem.
// Só funciona dentro de um <Link>.
function Rodinha() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span
      aria-hidden
      className="ml-auto h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-borda-forte border-t-primaria"
    />
  );
}

// Botão da barra estreita. Fora do componente de cima: componente criado
// dentro do render perde o estado a cada desenho.
function BotaoRail({
  icone, rotulo, ativo, aviso, onClick, href,
}: {
  icone: NomeIcone; rotulo: string; ativo: boolean; aviso?: number;
  onClick?: () => void; href?: string;
}) {
  // 44 px de alvo, que é o mínimo confortável pro dedo.
  const cls = `group relative flex h-11 w-11 items-center justify-center rounded-controle transition ${
      ativo ? "bg-destaque text-texto-marca" : "text-texto-fraco hover:bg-superficie-suave hover:text-texto"
    }`;
  const dentro = (
    <>
      <Icone nome={icone} tamanho={20} />
      {!!aviso && <Badge n={aviso} canto />}
      {/* O nome aparece ao lado quando o mouse passa. */}
      <span className="pointer-events-none absolute left-full z-50 ml-2 hidden whitespace-nowrap rounded-mesa bg-painel-foco-fundo px-2.5 py-1.5 text-xs font-semibold text-painel-foco-texto shadow-controle group-hover:block group-focus-visible:block">
        {rotulo}
      </span>
    </>
  );
  return href ? (
    <Link href={href} aria-label={rotulo} className={cls}>{dentro}</Link>
  ) : (
    <button type="button" onClick={onClick} aria-label={rotulo} aria-expanded={ativo} className={cls}>
      {dentro}
    </button>
  );
}

function Badge({ n, canto = false }: { n: number; canto?: boolean }) {
  return (
    <span
      className={`flex h-4 min-w-4 items-center justify-center rounded-full bg-urgente-solido px-1 text-mini font-bold text-marca-escuro ${
        canto ? "absolute -right-0.5 -top-0.5" : ""
      }`}
    >
      {n > 9 ? "9+" : n}
    </span>
  );
}

export function Sidebar({
  nome,
  papel,
  admin,
  permissoes,
  modulos = null,
  reservasNovas = 0,
  pedidosCompra = 0,
  sugestoes = 0,
  tema = TEMA_PADRAO,
  logoUrl = "/logo-brasa.png",
  empresaNome = "",
}: {
  nome: string;
  papel: string;
  admin: boolean;
  permissoes: string[];
  /** Módulos que a empresa contratou (0322). NULL = todos. */
  modulos?: ModulosEmpresa;
  reservasNovas?: number;
  pedidosCompra?: number;
  /** Sugestões do sistema esperando (só o dono). */
  sugestoes?: number;
  tema?: Tema;
  /** Logo da empresa. Vem do cadastro (Etapa 3); o padrão é o da Brasa. */
  logoUrl?: string;
  /** Nome da empresa: a inicial vai no quadrado do topo da barra. */
  empresaNome?: string;
}) {
  const [contaAberta, setContaAberta] = useState(false);
  const iniciais = (nome || "U").trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "U";
  const pathname = usePathname();
  const abertosRaw = useSyncExternalStore(subscribe, lerAbertosRaw, () => "{}");
  // O que está aberto guarda TAMBÉM em qual tela abriu. Assim, quando a pessoa
  // troca de tela, o painel se fecha sozinho por dedução — sem precisar de um
  // efeito que mexe em estado, que rende renderização em cascata.
  const [flyoutEm, setFlyoutEm] = useState<{ key: string; rota: string } | null>(null);
  const [mobileEm, setMobileEm] = useState<string | null>(null);
  const flyout = flyoutEm?.rota === pathname ? flyoutEm.key : null;
  const mobileAberto = mobileEm === pathname;

  const abrirFlyout = (key: string | null) =>
    setFlyoutEm(key ? { key, rota: pathname } : null);
  const setMobileAberto = (v: boolean) => setMobileEm(v ? pathname : null);

  // Esc fecha o painel.
  useEffect(() => {
    if (!flyout) return;
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === "Escape") setFlyoutEm(null); };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [flyout]);

  // Telas de tela cheia (celular): sem menu lateral.
  if (pathname === "/garcom" || pathname.startsWith("/garcom/") || pathname.startsWith("/reservas/hoje")) return null;
  // Tablet da cozinha e TV: tela cheia, sem menu (o relatório do rodízio mantém o menu).
  if (pathname === "/cozinha" || pathname === "/tv" || pathname.startsWith("/tv/")) return null;

  // A pessoa pode E a empresa contratou (0322).
  const has = (key: ModuloKey) => empresaTem(modulos, key) && (admin || permissoes.includes(key));
  // "só aparece se a pessoa tem a permissão". Tipado como Item (e não genérico)
  // pra o TypeScript conferir o nome do ícone de cada linha do menu.
  const so = (cond: boolean, ...v: Item[]) => (cond ? v : []);

  // ---------- Grupos (só com o que o usuário pode ver) ----------
  // Anotado aqui em cima (e não depois do .filter) pra o TypeScript conferir os
  // nomes dos ícones um por um: nome errado vira erro na hora de compilar.
  const todosGrupos: Grupo[] = [
    {
      key: "operacao", label: "Operação", icon: "pizza",
      itens: [
        ...so(has("salao"),
          { href: "/salao", label: "Mesas e comandas", icon: "pizza" },
          { href: "/salao/caixa", label: "Caixa", icon: "dinheiro" },
        ),
        ...so(has("garcom") || has("salao"), { href: "/garcom", label: "Garçom (celular)", icon: "cozinha" }),
        ...so(has("pdv"), { href: "/pdv", label: "PDV balcão", icon: "cupom" }),
        ...so(has("delivery"),
          { href: "/delivery", label: "Delivery", icon: "entrega" },
          { href: "/delivery/vitrine", label: "App do delivery", icon: "celular", ativoEm: enderecosDoConjunto(ABAS_DELIVERY[1]) },
        ),
        ...so(has("salao"),
          { href: "/salao/cardapio", label: "Cardápio e config", icon: "caderno" },
          { href: "/salao/notas-fiscais", label: "Notas fiscais (NFC-e)", icon: "cupom" },
          { href: "/salao/cancelados", label: "Cancelados", icon: "documento" },
        ),
      ],
    },
    {
      key: "cozinha", label: "Cozinha", icon: "panela",
      itens: [
        ...so(has("salao"), { href: "/salao/balanca", label: "Balança do buffet", icon: "balanca" }),
        ...so(has("rodizio"), { href: "/cozinha", label: "Tablet da cozinha", icon: "pizza" }),
        ...so(has("rodizio"), { href: "/cozinha/relatorio", label: "Rodízio · relatório", icon: "grafico" }),
        ...so(has("rodizio"), { href: "/cozinha/recados", label: "Recados da TV", icon: "tv" }),
        ...so(has("etiquetas"), { href: "/etiquetas", label: "Etiquetas de validade", icon: "etiqueta" }),
        ...so(has("fichas"), { href: "/fichas-tecnicas", label: "Fichas técnicas", icon: "caderno" }),
      ],
    },
    {
      key: "estoque", label: "Estoque e compras", icon: "pacote",
      itens: [
        ...so(has("produtos"), { href: "/produtos", label: "Produtos", icon: "pacote" }),
        ...so(has("contagem"), { href: "/contagens", label: "Contagem de estoque", icon: "lista" }),
        ...so(has("cotacoes"), { href: "/cotacoes", label: "Cotações", icon: "moedas" }),
        ...so(has("conferencia"), { href: "/conferencia", label: "Conferência", icon: "entrada" }),
        ...so(has("notas"), { href: "/notas", label: "Notas de entrada", icon: "cupom" }),
        ...so(has("fornecedores"), { href: "/fornecedores", label: "Fornecedores", icon: "caminhao" }),
        ...so(has("solicitacoes"), { href: "/solicitacoes", label: "Pedidos da equipe", icon: "ferramenta", aviso: pedidosCompra || undefined }),
      ],
    },
    {
      key: "equipe", label: "Equipe", icon: "equipe",
      itens: [
        ...so(has("mural"), { href: "/mural", label: "Mural do escritório", icon: "aparelho" }),
        ...so(has("feriados"), { href: "/feriados", label: "Feriados e eventos", icon: "agenda" }),
        ...so(has("lembretes"), { href: "/lembretes", label: "Lembretes", icon: "sino" }),
        ...so(has("colaboradores"),
          { href: "/colaboradores", label: "Colaboradores", icon: "pessoa" },
          { href: "/colaboradores/semana", label: "Semana e 10%", icon: "horario" },
          { href: "/colaboradores/assiduidade", label: "Assiduidade", icon: "relogio" },
          { href: "/colaboradores/ponto", label: "Relatórios de ponto", icon: "lista" },
        ),
        ...so(has("folgas"), { href: "/folgas", label: "Folgas", icon: "folga" }),
        ...so(has("retiradas"), { href: "/retiradas", label: "Compras internas", icon: "compras" }),
        ...so(has("checklists"),
          { href: "/checklists", label: "Checklists de hoje", icon: "checklist" },
          { href: "/checklists/revisao", label: "Revisar checklists", icon: "buscar" },
          { href: "/checklists/modelos", label: "Modelos de checklist", icon: "editar" },
        ),
      ],
    },
    {
      key: "financeiro", label: "Financeiro", icon: "grafico",
      itens: [...(has("financeiro")
        ? ([
            { href: "/financeiro", label: "Movimentações", icon: "dinheiro" },
            { href: "/financeiro/caixa", label: "Fechamento de caixa", icon: "calculadora" },
            { href: "/financeiro/cmv", label: "CMV / Consumo", icon: "descendo" },
            { href: "/financeiro/contas", label: "Contas a pagar", icon: "documento" },
            { href: "/financeiro/orcamento", label: "Orçamento", icon: "alvo" },
            { href: "/financeiro/banco", label: "Conciliação bancária", icon: "banco" },
            { href: "/financeiro/fatura", label: "Fatura do cartão", icon: "cartao" },
            { href: "/financeiro/vendas", label: "Vendas", icon: "compras" },
            { href: "/financeiro/vendidos", label: "Produtos vendidos", icon: "pizza" },
            { href: "/financeiro/buffet", label: "Buffet: livre × quilo", icon: "balanca" },
            { href: "/financeiro/dre", label: "DRE", icon: "subindo" },
          ] as Item[])
        : [
            ...so(has("cmv"), { href: "/financeiro/cmv", label: "CMV / Consumo", icon: "descendo" }),
            ...so(has("contas"), { href: "/financeiro/contas", label: "Contas a pagar", icon: "documento" }),
          ]),
        ...so(has("cofre"), { href: "/cofre", label: "Cofre", icon: "cofre" }),
      ],
    },
    {
      key: "site", label: "Site e apps", icon: "internet", aviso: reservasNovas || undefined,
      itens: [
        ...so(has("reservas"), { href: "/reservas", label: "Reservas", icon: "agenda", aviso: reservasNovas || undefined }),
        ...so(has("cardapio_dia"), { href: "/cardapio-do-dia", label: "Cardápio do dia", icon: "salao" }),
        ...so(empresaTem(modulos, "delivery"), { href: "/marmitas", label: "Marmitas (convênio)", icon: "marmita", external: true }),
      ],
    },
    {
      key: "config", label: "Configurações", icon: "ajustes", aviso: sugestoes || undefined,
      itens: [
        ...so(admin, { href: "/fiscal", label: "Config fiscal", icon: "cupom" }, { href: "/fiscal/perfis", label: "Perfis fiscais", icon: "etiqueta" }),
        ...so(has("impressao"), { href: "/impressao", label: "Central de impressões", icon: "imprimir" }),
        ...so(has("cotacoes") || has("impressao"), { href: "/downloads", label: "Downloads", icon: "baixar" }),
        ...so(admin || has("impressao") || has("salao"), { href: "/saude", label: "Saúde do sistema", icon: "alerta" }),
        ...so(PERMISSOES_CLIENTES.some((p) => has(p)), { href: "/clientes", label: "Clientes (NF-e)", icon: "cracha" }),
        ...so(admin, { href: "/usuarios", label: "Usuários e permissões", icon: "chave" }),
        ...so(admin, { href: "/aparencia", label: "Aparência da empresa", icon: "brilho" }),
        ...so(admin, { href: "/formas-pagamento", label: "Formas de pagamento", icon: "cartao" }),
        ...so(admin, { href: "/sugestoes", label: "Sugestões do sistema", icon: "conversa", aviso: sugestoes || undefined }),
      ],
    },
  ];
  // Empresa com módulos escolhidos: cada linha passa pela mesma regra do
  // bloqueio de rota (pega as telas do dono que pertencem a um módulo, como a
  // Config fiscal). Na Brasa (NULL) o menu fica exatamente como era.
  const grupos = todosGrupos
    .map((g) => (modulos ? { ...g, itens: g.itens.filter((i) => i.external || podeAcessar(i.href, admin, permissoes, modulos)) } : g))
    .filter((g) => g.itens.length > 0);

  // Item ativo = o de href mais específico que casa com a página atual.
  const todosItens = grupos.flatMap((g) => g.itens.map((i) => ({ ...i, grupo: g.key })));
  // Cada item casa pelo seu endereço e pelos de ativoEm; vale o mais comprido.
  const casaCom = (i: Item) => Math.max(-1, ...[i.href, ...(i.ativoEm ?? [])].filter((h) => pathname === h || pathname.startsWith(h + "/")).map((h) => h.length));
  const ativo = todosItens
    .filter((i) => casaCom(i) >= 0)
    .sort((a, b) => casaCom(b) - casaCom(a))[0];
  const grupoAtivo = ativo?.grupo ?? null;
  const noInicio = pathname === "/dashboard";

  let abertos: Record<string, boolean> = {};
  try { abertos = JSON.parse(abertosRaw) as Record<string, boolean>; } catch {}
  const estaAberto = (key: string) => abertos[key] ?? key === grupoAtivo;
  const alternar = (key: string) => gravarAbertos({ ...abertos, [key]: !estaAberto(key) });

  const grupoAberto = grupos.find((g) => g.key === flyout) ?? null;

  // ---------- Botão da barra estreita ----------
  // ---------- A barra estreita (computador) ----------
  const rail = (
    <div className="flex h-full flex-col items-center gap-2 bg-painel-cartao py-5" style={{ boxShadow: "1px 0 0 var(--borda), 6px 0 24px color-mix(in srgb, var(--marca-escuro) 5%, transparent)" }}>
      <Link
        href="/dashboard"
        aria-label={`${empresaNome} — início`}
        className="mb-3 flex h-10 w-10 items-center justify-center rounded-controle bg-marca-escuro font-numero text-lg font-bold text-primaria dark:bg-primaria dark:text-marca-sobre-primaria"
      >
        {(empresaNome.trim()[0] ?? "M").toUpperCase()}
      </Link>

      <BotaoRail icone="inicio" rotulo="Início" ativo={noInicio} href="/dashboard" />

      <nav className="flex flex-1 flex-col items-center gap-1 overflow-y-auto">
        {grupos.map((g) => (
          <BotaoRail
            key={g.key}
            icone={g.icon}
            rotulo={g.label}
            aviso={g.aviso}
            ativo={g.key === flyout || (flyout === null && g.key === grupoAtivo)}
            onClick={() => abrirFlyout(flyout === g.key ? null : g.key)}
          />
        ))}
      </nav>

      {/* Avatar: abre o menu da conta (tema e sair). */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setContaAberta((v) => !v)}
          aria-label={`${nome} — conta, tema e sair`}
          aria-expanded={contaAberta}
          className="flex h-11 w-11 items-center justify-center rounded-full"
        >
          <span className="flex h-[38px] w-[38px] items-center justify-center rounded-full text-[12.5px] font-bold text-marca-escuro" style={{ background: "linear-gradient(135deg, color-mix(in srgb, var(--marca-primaria) 60%, white) 0%, var(--marca-primaria) 100%)" }}>
            {iniciais}
          </span>
        </button>
        {contaAberta && (
          <>
            <button aria-label="Fechar" className="fixed inset-0 z-40 cursor-default" onClick={() => setContaAberta(false)} />
            <div className="cartao absolute bottom-0 left-full z-50 ml-3 w-60 p-3">
              <p className="truncate text-sm font-semibold text-texto">{nome}</p>
              <p className="rotulo mt-0.5">{papel}</p>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-borda pt-3">
                <span className="text-sm text-texto-suave">Tema</span>
                <SeletorTema inicial={tema} />
              </div>
              <form action="/auth/signout" method="post" className="mt-2">
                <button className="flex min-h-11 w-full items-center gap-2 rounded-controle px-2 text-sm font-medium text-texto-suave transition hover:bg-superficie-suave hover:text-texto">
                  <Icone nome="sair" tamanho={17} /> Sair
                </button>
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );

  // ---------- Lista de telas de um grupo ----------
  const listaDoGrupo = (g: Grupo, aoClicar?: () => void) => (
    <div className="flex flex-col gap-0.5">
      {g.itens.map((it) => {
        const ehAtivo = ativo?.href === it.href;
        const cls = `flex items-center gap-2.5 rounded-controle px-2.5 py-2 text-sm transition ${
          ehAtivo ? "bg-destaque font-semibold text-texto" : "text-texto-suave hover:bg-superficie-suave hover:text-texto"
        }`;
        const dentro = (
          <>
            <span className="relative flex h-5 w-5 items-center justify-center">
              <Icone nome={it.icon} tamanho={17} className={ehAtivo ? "text-texto-marca" : ""} />
            </span>
            <span className="truncate">{it.label}</span>
            {!!it.aviso && <Badge n={it.aviso} />}
            {teclaDe(it.href) && <kbd className="ml-auto shrink-0 rounded-[6px] border border-borda px-1.5 font-numero text-[11px] font-semibold text-texto-fraco" title={`Tecla rápida: ${teclaDe(it.href)}`}>{teclaDe(it.href)}</kbd>}
          </>
        );
        return it.external ? (
          <a key={it.href} href={it.href} className={cls}>{dentro}</a>
        ) : (
          <Link key={it.href} href={it.href} className={cls} onClick={aoClicar}>
            {dentro}
            <Rodinha />
          </Link>
        );
      })}
    </div>
  );

  return (
    <>
      {/* ---------- Celular: barra no topo ---------- */}
      <div className="fixed inset-x-0 top-0 z-40 flex h-14 items-center gap-3 border-b border-borda bg-painel-cartao px-3 md:hidden">
        <button
          type="button"
          onClick={() => setMobileAberto(true)}
          aria-label="Abrir menu"
          className="flex h-11 w-11 items-center justify-center rounded-controle text-texto"
        >
          <Icone nome="cards" tamanho={22} />
        </button>
        <Link href="/dashboard" className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoUrl} alt="" className="h-8 w-8 rounded-controle object-contain" />
          <span className="font-semibold text-texto">{empresaNome}</span>
        </Link>
        {!!reservasNovas && (
          <span className="pilula pilula-urgente-solido ml-auto">
            {reservasNovas} reservas
          </span>
        )}
      </div>
      <div className="h-14 shrink-0 md:hidden" />

      {/* ---------- Celular: menu que desliza por cima ---------- */}
      {mobileAberto && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            aria-label="Fechar menu"
            className="absolute inset-0 cursor-default bg-black/50"
            onClick={() => setMobileAberto(false)}
          />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col bg-painel-cartao">
            <div className="flex items-center gap-2 border-b border-borda px-3 py-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logoUrl} alt="" className="h-9 w-9 rounded-controle object-contain" />
              <span className="flex-1 font-semibold text-texto">{empresaNome}</span>
              <button
                type="button"
                onClick={() => setMobileAberto(false)}
                aria-label="Fechar menu"
                className="flex h-10 w-10 items-center justify-center rounded-controle text-texto-suave"
              >
                <Icone nome="fechar" tamanho={18} />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto p-2">
              <Link
                href="/dashboard"
                className={`mb-1 flex items-center gap-2.5 rounded-controle px-2.5 py-2 text-sm ${
                  noInicio ? "bg-destaque font-semibold text-texto" : "text-texto-suave"
                }`}
              >
                <Icone nome="inicio" tamanho={18} className={noInicio ? "text-texto-marca" : ""} /> Início
              </Link>
              {grupos.map((g) => (
                <div key={g.key} className="mt-1">
                  <button
                    type="button"
                    onClick={() => alternar(g.key)}
                    className="flex w-full items-center gap-2.5 rounded-controle px-2.5 py-2 text-sm font-semibold text-texto"
                  >
                    <Icone nome={g.icon} tamanho={18} className={g.key === grupoAtivo ? "text-texto-marca" : "text-texto-suave"} />
                    <span className="flex-1 text-left">{g.label}</span>
                    {!!g.aviso && !estaAberto(g.key) && <Badge n={g.aviso} />}
                    <Icone
                      nome="seguir"
                      tamanho={15}
                      className={`text-texto-fraco transition-transform ${estaAberto(g.key) ? "rotate-90" : ""}`}
                    />
                  </button>
                  {estaAberto(g.key) && (
                    <div className="ml-4 border-l border-borda pl-2">
                      {listaDoGrupo(g, () => setMobileAberto(false))}
                    </div>
                  )}
                </div>
              ))}
            </nav>

            <div className="flex items-center gap-2 border-t border-borda px-3 py-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-superficie-suave text-sm font-semibold text-texto">
                {(nome?.[0] ?? "U").toUpperCase()}
              </div>
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-sm font-medium text-texto">{nome}</p>
                <p className="text-mini text-texto-fraco">{papel}</p>
              </div>
              <SeletorTema inicial={tema} />
              <form action="/auth/signout" method="post">
                <button
                  aria-label="Sair"
                  className="flex h-10 w-10 items-center justify-center rounded-controle text-texto-suave"
                >
                  <Icone nome="sair" tamanho={18} />
                </button>
              </form>
            </div>
          </aside>
        </div>
      )}

      {/* ---------- Computador: barra fixa de 72 px ---------- */}
      <div className="hidden shrink-0 md:block print:!hidden" style={{ width: RAIL }} />
      <aside className="fixed inset-y-0 left-0 z-40 hidden md:block print:!hidden" style={{ width: RAIL }}>
        {rail}
      </aside>

      {/* ---------- Computador: painel do grupo ---------- */}
      {grupoAberto && (
        <>
          <button
            aria-label="Fechar"
            className="fixed inset-0 z-30 hidden cursor-default md:block"
            onClick={() => abrirFlyout(null)}
          />
          <div
            className="fixed inset-y-0 z-40 hidden w-64 bg-painel-cartao p-3 shadow-cartao md:block"
            style={{ left: RAIL }}
          >
            <p className="rotulo px-2.5 pb-3 pt-3">{grupoAberto.label}</p>
            {listaDoGrupo(grupoAberto, () => abrirFlyout(null))}
          </div>
        </>
      )}
    </>
  );
}
