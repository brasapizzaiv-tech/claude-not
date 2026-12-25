// O nome de cada etapa do pedido do delivery, um só no sistema inteiro (quadro,
// lista, mapa, detalhe, Kern e ajudante). O texto que o CLIENTE lê no app
// (/pedir) continua o dele: "Saiu pra entrega" diz mais pra quem espera.
export const NOME_ETAPA: Record<string, string> = {
  pendente: "Novo",
  aceito: "Aceito",
  em_preparo: "Na cozinha",
  pronto: "Pronto",
  saiu: "Na rua",
  entregue: "Entregue",
  cancelado: "Cancelado",
};
