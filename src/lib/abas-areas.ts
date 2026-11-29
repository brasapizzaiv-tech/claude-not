// Abas de cada área do painel (Etapa 3 do plano dos menus, 29/11/2026).
// O menu lateral mostra as ÁREAS; dentro de cada uma, as telas dela aparecem
// numa fileira de abas no topo — nenhuma tela só se acha por dentro de outra.
// Mapa aprovado pelo Rafael: https://claude.ai/artifact/8MLFrSfdGT6vvWG4VoVJgU
//
// Uma área pode ter mais de um conjunto de abas (ex.: Delivery e App do
// delivery moram no mesmo endereço /delivery/...). A aba ativa é a de endereço
// mais específico que casa com a página (detalhe /delivery/123 → Pedidos;
// /delivery/campanhas/nova → Campanhas).

export type Aba = { rotulo: string; href: string };
export type ConjuntoAbas = { nome: string; abas: Aba[] };

export const ABAS_DELIVERY: ConjuntoAbas[] = [
  {
    nome: "Delivery",
    abas: [
      { rotulo: "Pedidos", href: "/delivery" },
      { rotulo: "Novo pedido", href: "/delivery/novo" },
      { rotulo: "Entregadores", href: "/delivery/entregadores" },
      { rotulo: "Acerto", href: "/delivery/entregadores/acerto" },
      { rotulo: "Caixa dos motoboys", href: "/delivery/entregadores/caixa" },
      { rotulo: "Kern", href: "/delivery/kern" },
      { rotulo: "Relatórios", href: "/delivery/relatorios" },
      { rotulo: "Config", href: "/delivery/config" },
      { rotulo: "Áreas de entrega", href: "/delivery/areas" },
    ],
  },
  {
    nome: "App do delivery",
    abas: [
      { rotulo: "Vitrine do app", href: "/delivery/vitrine" },
      { rotulo: "Cupons", href: "/delivery/cupons" },
      { rotulo: "Cashback", href: "/delivery/cashback" },
      { rotulo: "Campanhas", href: "/delivery/campanhas" },
      { rotulo: "Gatilhos automáticos", href: "/delivery/gatilhos" },
      { rotulo: "WhatsApp", href: "/delivery/whatsapp" },
    ],
  },
];

// Telas onde a fileira de abas não aparece. Vazia: o Rafael quer o menu também
// no Novo pedido e no Editar (29/11/2026) — a tela do pedido encolheu na
// altura das abas (novo-client.tsx) pro "Criar pedido" seguir à vista.
export const SEM_ABAS: RegExp[] = [];

const casa = (pathname: string, href: string) => pathname === href || pathname.startsWith(href + "/");

/** O conjunto e a aba da página atual (a de endereço mais específico). */
export function abaAtual(conjuntos: ConjuntoAbas[], pathname: string): { conjunto: ConjuntoAbas; aba: Aba } | null {
  let melhor: { conjunto: ConjuntoAbas; aba: Aba } | null = null;
  for (const conjunto of conjuntos) {
    for (const aba of conjunto.abas) {
      if (casa(pathname, aba.href) && (!melhor || aba.href.length > melhor.aba.href.length)) melhor = { conjunto, aba };
    }
  }
  return melhor;
}

/** Endereços que acendem uma entrada do menu (todas as abas do conjunto). */
export const enderecosDoConjunto = (c: ConjuntoAbas) => c.abas.map((a) => a.href);
