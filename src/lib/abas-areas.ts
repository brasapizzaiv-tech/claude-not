// Abas de cada área do painel (Etapas 3 e 4 do plano dos menus, 29/11/2026).
// O menu lateral mostra as ÁREAS; dentro de cada uma, as telas dela aparecem
// numa fileira de abas no topo — nenhuma tela só se acha por dentro de outra.
// Mapa aprovado pelo Rafael: https://claude.ai/artifact/8MLFrSfdGT6vvWG4VoVJgU
//
// A fileira é desenhada uma vez só, no layout do painel (AbasArea), pra
// qualquer página que caia num conjunto daqui. A aba ativa é a de endereço
// mais específico que casa com a página (detalhe /delivery/123 → Pedidos;
// /delivery/campanhas/nova → Campanhas; /colaboradores/ponto/diario → Diário).
// Cada pessoa só vê as abas que a permissão dela deixa (filtro no layout);
// sobrando uma aba só, a fileira some.
//
// Tela nova numa área: põe aqui no conjunto dela (e, se for área nova, no
// menu em sidebar.tsx). Tela fora de qualquer conjunto fica sem abas.

/** exceto: endereços que começam com o href mas NÃO são desta aba (ex.: a
 *  Balança mora em /salao/balanca, mas não é aba de Mesas e comandas). */
export type Aba = { rotulo: string; href: string; exceto?: string[] };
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
      { rotulo: "iFood", href: "/delivery/ifood" },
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
      { rotulo: "WhatsApp", href: "/delivery/whatsapp", exceto: ["/delivery/whatsapp/atendente"] },
      { rotulo: "Atendente (IA)", href: "/delivery/whatsapp/atendente" },
    ],
  },
];

export const ABAS_FIN_RELATORIOS: ConjuntoAbas = {
  nome: "Relatórios do financeiro",
  abas: [
    { rotulo: "DRE", href: "/financeiro/dre" },
    { rotulo: "CMV / Consumo", href: "/financeiro/cmv" },
    { rotulo: "Orçamento", href: "/financeiro/orcamento" },
    { rotulo: "Vendas", href: "/financeiro/vendas" },
    { rotulo: "Produtos vendidos", href: "/financeiro/vendidos" },
    { rotulo: "Buffet: livre × quilo", href: "/financeiro/buffet" },
  ],
};

export const ABAS_FIN_DINHEIRO: ConjuntoAbas = {
  nome: "Conferir o dinheiro",
  abas: [
    { rotulo: "Fechamento de caixa", href: "/financeiro/caixa" },
    { rotulo: "Conciliação bancária", href: "/financeiro/banco" },
    { rotulo: "Maquininhas", href: "/financeiro/maquininhas" },
    { rotulo: "Fatura do cartão", href: "/financeiro/fatura" },
  ],
};

export const ABAS_RODIZIO: ConjuntoAbas = {
  nome: "Rodízio",
  abas: [
    { rotulo: "Relatório", href: "/cozinha/relatorio" },
    { rotulo: "Massas", href: "/cozinha/massas" },
    { rotulo: "Recados e links da TV", href: "/cozinha/recados" },
  ],
};

export const ABAS_IMPRESSOES: ConjuntoAbas = {
  nome: "Impressões",
  abas: [
    { rotulo: "Central de impressões", href: "/impressao" },
    { rotulo: "Downloads", href: "/downloads" },
  ],
};

export const TODAS_AREAS: ConjuntoAbas[] = [
  ...ABAS_DELIVERY,
  {
    nome: "Salão",
    abas: [
      { rotulo: "Mesas e comandas", href: "/salao", exceto: ["/salao/balanca", "/salao/cardapio"] },
      { rotulo: "Cancelados", href: "/salao/cancelados" },
    ],
  },
  {
    nome: "Cardápio",
    abas: [
      { rotulo: "Cardápio", href: "/salao/cardapio" },
      { rotulo: "Buffet, serviço e cupom", href: "/salao/cardapio/config" },
    ],
  },
  {
    nome: "Caixa",
    abas: [
      { rotulo: "Frente de caixa", href: "/salao/caixa" },
      { rotulo: "Movimentações", href: "/salao/caixa/movimentos" },
      { rotulo: "Fechamentos", href: "/salao/caixa/fechamentos" },
      { rotulo: "Sangrias", href: "/salao/caixa/sangrias" },
      { rotulo: "Fiado", href: "/salao/caixa/fiado" },
      { rotulo: "Pix", href: "/salao/caixa/pix" },
      { rotulo: "Cartões TEF", href: "/salao/caixa/tef" },
      { rotulo: "Vales-presente", href: "/salao/caixa/vales" },
      { rotulo: "Cortesias", href: "/salao/caixa/cortesias" },
    ],
  },
  {
    nome: "Notas fiscais",
    abas: [
      { rotulo: "Notas emitidas", href: "/salao/notas-fiscais" },
      { rotulo: "Nota avulsa", href: "/salao/notas-fiscais/avulsa" },
    ],
  },
  ABAS_RODIZIO,
  {
    nome: "Etiquetas",
    abas: [
      { rotulo: "Etiquetas", href: "/etiquetas" },
      { rotulo: "Impressas", href: "/etiquetas/impressas" },
      { rotulo: "Itens e categorias", href: "/etiquetas/itens" },
      { rotulo: "Scanner", href: "/etiquetas/scanner" },
    ],
  },
  {
    nome: "Produtos",
    abas: [
      { rotulo: "Produtos", href: "/produtos" },
      { rotulo: "Categorias", href: "/categorias" },
    ],
  },
  {
    nome: "Contagem",
    abas: [
      { rotulo: "Contagens", href: "/contagens" },
      { rotulo: "Agendamentos", href: "/contagens/agendamentos" },
      { rotulo: "Consumo", href: "/contagens/consumo" },
    ],
  },
  {
    nome: "Conferência",
    abas: [
      { rotulo: "Conferências", href: "/conferencia" },
      { rotulo: "Divergências", href: "/conferencia/divergencias" },
    ],
  },
  {
    nome: "Notas de entrada",
    abas: [
      { rotulo: "Notas", href: "/notas" },
      { rotulo: "SEFAZ automático", href: "/notas/sefaz" },
      { rotulo: "Rascunho à mão", href: "/notas/rascunho" },
    ],
  },
  {
    nome: "Colaboradores",
    abas: [
      { rotulo: "Lista", href: "/colaboradores" },
      { rotulo: "Cadastros", href: "/colaboradores/cadastros" },
      { rotulo: "Semana e 10%", href: "/colaboradores/semana" },
      { rotulo: "Assiduidade", href: "/colaboradores/assiduidade" },
    ],
  },
  {
    nome: "Ponto",
    abas: [
      { rotulo: "Resumo", href: "/colaboradores/ponto" },
      { rotulo: "Diário", href: "/colaboradores/ponto/diario" },
      { rotulo: "Espelhos", href: "/colaboradores/ponto/espelhos" },
      { rotulo: "Relatórios", href: "/colaboradores/ponto/relatorios" },
      { rotulo: "Horários", href: "/colaboradores/ponto/horarios" },
      { rotulo: "Escala de folgas", href: "/colaboradores/ponto/escala" },
      { rotulo: "Justificativas", href: "/colaboradores/ponto/regras" },
    ],
  },
  {
    nome: "Checklists",
    abas: [
      { rotulo: "Hoje", href: "/checklists" },
      { rotulo: "Revisar", href: "/checklists/revisao" },
      { rotulo: "Apontamentos", href: "/checklists/apontamentos" },
      { rotulo: "Histórico", href: "/checklists/historico" },
      { rotulo: "Modelos", href: "/checklists/modelos" },
    ],
  },
  {
    nome: "Movimentações",
    abas: [
      { rotulo: "Movimentações", href: "/financeiro" },
      { rotulo: "Contas a pagar", href: "/financeiro/contas" },
      { rotulo: "Categorias do DRE", href: "/financeiro/categorias" },
    ],
  },
  ABAS_FIN_DINHEIRO,
  ABAS_FIN_RELATORIOS,
  {
    nome: "Reservas",
    abas: [
      { rotulo: "Reservas", href: "/reservas" },
      { rotulo: "Montar o salão", href: "/reservas/salao" },
      { rotulo: "Reservas de hoje", href: "/reservas/hoje" },
    ],
  },
  {
    nome: "Fiscal",
    abas: [
      { rotulo: "Config fiscal", href: "/fiscal" },
      { rotulo: "Perfis fiscais", href: "/fiscal/perfis" },
      { rotulo: "Alíquotas do Simples", href: "/fiscal/aliquotas" },
    ],
  },
  ABAS_IMPRESSOES,
];

// "Ir para…" (Ctrl+K, Etapa 5 dos menus): toda tela do painel que tem
// caminho. As das abas vêm de TODAS_AREAS; estas são as telas soltas (uma
// entrada no menu, sem abas). palavras: outros nomes que a equipe usa.
export type Destino = { nome: string; area: string; href: string; palavras?: string };
export const DESTINOS_SOLTOS: Destino[] = [
  { nome: "Início", area: "Painel", href: "/dashboard" },
  { nome: "PDV balcão", area: "Operação", href: "/pdv", palavras: "balcao venda" },
  { nome: "Cardápio e config", area: "Operação", href: "/salao/cardapio", palavras: "produtos preços sabores pizza" },
  { nome: "Tablet da cozinha", area: "Cozinha", href: "/cozinha", palavras: "kds" },
  { nome: "Links das TVs (cozinha e saída do rodízio)", area: "Cozinha", href: "/cozinha/recados", palavras: "tv link endereco saida rodizio mapa" },
  { nome: "Balança do buffet", area: "Cozinha", href: "/salao/balanca", palavras: "quilo peso" },
  { nome: "Fichas técnicas", area: "Cozinha", href: "/fichas-tecnicas", palavras: "receitas custo" },
  { nome: "Cotações", area: "Compras", href: "/cotacoes", palavras: "compras fornecedor preço estoque" },
  { nome: "Fornecedores", area: "Compras", href: "/fornecedores", palavras: "estoque" },
  { nome: "Pedidos da equipe", area: "Compras", href: "/solicitacoes", palavras: "solicitações compra manutenção estoque" },
  { nome: "Folgas", area: "Equipe", href: "/folgas" },
  { nome: "Compras internas", area: "Equipe", href: "/retiradas", palavras: "fiado funcionários retiradas" },
  { nome: "Mural do escritório", area: "Equipe", href: "/mural", palavras: "tv" },
  { nome: "Feriados e eventos", area: "Equipe", href: "/feriados" },
  { nome: "Lembretes", area: "Equipe", href: "/lembretes" },
  { nome: "Cofre", area: "Financeiro", href: "/cofre", palavras: "troco" },
  { nome: "Cardápio do dia", area: "Site e apps", href: "/cardapio-do-dia" },
  { nome: "Saúde do sistema", area: "Ajustes", href: "/saude", palavras: "avisos erros configurações" },
  { nome: "Clientes", area: "Ajustes", href: "/clientes", palavras: "configurações nf-e nota cashback" },
  { nome: "Usuários e permissões", area: "Ajustes", href: "/usuarios", palavras: "senha acesso configurações" },
  { nome: "Aparência da empresa", area: "Ajustes", href: "/aparencia", palavras: "cores logo configurações" },
  { nome: "Formas de pagamento", area: "Ajustes", href: "/formas-pagamento", palavras: "configurações" },
  { nome: "Sugestões do sistema", area: "Ajustes", href: "/sugestoes", palavras: "configurações" },
  { nome: "Conector do Claude", area: "Ajustes", href: "/conector", palavras: "ia inteligencia artificial mcp configurações" },
];
// Outros nomes pras telas das abas (o que a equipe digita).
const PALAVRAS_ABAS: Record<string, string> = {
  "/delivery/entregadores/acerto": "motoboy pagar boys",
  "/financeiro/maquininhas": "cartao taxa sifra pinpad deposito",
  "/delivery/entregadores/caixa": "motoboy fechar",
  "/delivery/novo": "telefone pedido",
  "/salao/caixa": "receber pagar comanda",
  "/salao/caixa/fiado": "saldo cliente",
  "/financeiro/dre": "resultado lucro",
  "/financeiro/contas": "boletos financeiro",
  "/colaboradores/semana": "10% dez por cento pagamento semanal",
  "/colaboradores/ponto/espelhos": "assinatura",
  "/delivery/whatsapp": "modelos mensagens",
  "/delivery/whatsapp/atendente": "ia robo respostas automaticas rascunho",
};

/** Todos os destinos (abas + telas soltas), na ordem do menu. */
export function todosDestinos(conjuntos: ConjuntoAbas[] = TODAS_AREAS): Destino[] {
  const vistos = new Set<string>();
  const out: Destino[] = [];
  for (const c of conjuntos) for (const a of c.abas) {
    if (vistos.has(a.href)) continue;
    vistos.add(a.href);
    out.push({ nome: a.rotulo, area: c.nome, href: a.href, palavras: PALAVRAS_ABAS[a.href] });
  }
  for (const d of DESTINOS_SOLTOS) if (!vistos.has(d.href)) { vistos.add(d.href); out.push(d); }
  return out;
}

// Telas onde a fileira de abas não aparece. Vazia: o Rafael quer o menu também
// no Novo pedido e no Editar (29/11/2026) — a tela do pedido encolheu na
// altura das abas (novo-client.tsx) pro "Criar pedido" seguir à vista.
export const SEM_ABAS: RegExp[] = [];

const casa = (pathname: string, a: Aba) =>
  (pathname === a.href || pathname.startsWith(a.href + "/")) &&
  !(a.exceto ?? []).some((e) => pathname === e || pathname.startsWith(e + "/"));

/** O conjunto e a aba da página atual (a de endereço mais específico). */
export function abaAtual(conjuntos: ConjuntoAbas[], pathname: string): { conjunto: ConjuntoAbas; aba: Aba } | null {
  let melhor: { conjunto: ConjuntoAbas; aba: Aba } | null = null;
  for (const conjunto of conjuntos) {
    for (const aba of conjunto.abas) {
      if (casa(pathname, aba) && (!melhor || aba.href.length > melhor.aba.href.length)) melhor = { conjunto, aba };
    }
  }
  return melhor;
}

/** Endereços que acendem uma entrada do menu (todas as abas do conjunto). */
export const enderecosDoConjunto = (c: ConjuntoAbas) => c.abas.map((a) => a.href);
