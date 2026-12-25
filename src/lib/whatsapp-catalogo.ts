// Catálogo das campanhas e gatilhos do WhatsApp — sem nada de servidor, pra
// poder ser usado nas telas (componentes do navegador) e no motor.

export const VARIAVEIS = {
  nome: "Nome do cliente",
  link: "Link do cardápio",
  cupom: "Código do cupom",
  cashback_saldo: "Saldo de cashback",
  cashback_valor: "Valor do cashback (ganho ou vencendo)",
  cashback_vence: "Data em que o cashback vence",
  dias_sem: "Dias sem pedir",
  restaurante: "Nome do restaurante",
} as const;
export type Variavel = keyof typeof VARIAVEIS;

export type GatilhoDef = {
  chave: string;
  titulo: string;
  descricao: string;
  icone: string;
  marketing: boolean;               // categoria da Meta: marketing (mais caro) × utilidade
  dias?: { rotulo: string; padrao: number };
  variaveisSugeridas: Variavel[];
  exemplo: string;                  // texto sugerido pro modelo
};

export const GATILHOS: GatilhoDef[] = [
  { chave: "comprou", titulo: "Comprou", icone: "compras", marketing: false,
    descricao: "Mensagem sempre que um cliente tem um pedido entregue (delivery) ou uma compra no balcão com cliente vinculado.",
    variaveisSugeridas: ["nome", "link"],
    exemplo: "Oi {{1}}, obrigado pelo pedido! Se puder, conta pra gente o que achou: {{2}}" },
  { chave: "primeira_compra", titulo: "Primeira compra", icone: "estrela", marketing: false,
    descricao: "Mensagem na primeira compra do cliente com a gente.",
    variaveisSugeridas: ["nome", "link"],
    exemplo: "{{1}}, que bom ter você na Brasa! Obrigado pela primeira compra. Seu próximo pedido é por aqui: {{2}}" },
  { chave: "cupom", titulo: "Cupom", icone: "etiqueta", marketing: false,
    descricao: "Mensagem quando o cliente faz um pedido usando cupom.",
    variaveisSugeridas: ["nome", "cupom"],
    exemplo: "Oi {{1}}, você usou o cupom {{2}}. Obrigado pela preferência!" },
  { chave: "campanha", titulo: "Comprou de campanha", icone: "megafone", marketing: false,
    descricao: "Mensagem quando o cliente faz um pedido pelo link de uma campanha.",
    variaveisSugeridas: ["nome"],
    exemplo: "Oi {{1}}, obrigado por aproveitar nossa promoção!" },
  { chave: "cashback_ganho", titulo: "Cashback", icone: "presente", marketing: false,
    descricao: "Mensagem quando o cliente ganha cashback.",
    variaveisSugeridas: ["nome", "cashback_valor", "cashback_vence", "link"],
    exemplo: "{{1}}, você ganhou {{2}} de cashback! Use até {{3}} no próximo pedido: {{4}}" },
  { chave: "cashback_expira", titulo: "Expiração de cashback", icone: "ampulheta", marketing: true,
    dias: { rotulo: "Avisar quantos dias antes de vencer", padrao: 3 },
    descricao: "Mensagem quando o cashback do cliente está perto de vencer.",
    variaveisSugeridas: ["nome", "cashback_valor", "cashback_vence", "link"],
    exemplo: "{{1}}, seus {{2}} de cashback vencem em {{3}}. Não perca: {{4}}" },
  { chave: "inativo", titulo: "Inativo", icone: "desligado", marketing: true,
    dias: { rotulo: "Sem pedir há quantos dias", padrao: 30 },
    descricao: "Mensagem quando o cliente fica um tempo sem comprar.",
    variaveisSugeridas: ["nome", "link"],
    exemplo: "{{1}}, sentimos sua falta! Que tal uma pizza hoje? {{2}}" },
  { chave: "em_risco", titulo: "Em risco", icone: "alerta", marketing: true,
    descricao: "Mensagem quando um cliente que pedia com frequência (3 ou mais vezes) está demorando bem mais que o normal dele.",
    variaveisSugeridas: ["nome", "link"],
    exemplo: "Oi {{1}}, faz tempo que você não pede! Seu pedido de sempre está a um clique: {{2}}" },
  { chave: "nunca_comprou", titulo: "Nunca comprou", icone: "pessoa", marketing: true,
    dias: { rotulo: "Quantos dias depois do cadastro", padrao: 3 },
    descricao: "Mensagem pra quem se cadastrou e ainda não fez pedido. Vale só pra cadastros novos; a base antiga vai por campanha.",
    variaveisSugeridas: ["nome", "link"],
    exemplo: "{{1}}, que tal fazer seu primeiro pedido na Brasa? {{2}}" },
  { chave: "aniversario", titulo: "Aniversariante", icone: "festa", marketing: true,
    dias: { rotulo: "Quantos dias antes do aniversário (0 = no dia)", padrao: 0 },
    descricao: "Mensagem no aniversário do cliente (só de quem informou a data e aceitou receber).",
    variaveisSugeridas: ["nome", "cupom", "link"],
    exemplo: "Parabéns, {{1}}! Pra comemorar, use o cupom {{2}} no seu pedido: {{3}}" },
  { chave: "carrinho_abandonado", titulo: "Carrinho abandonado", icone: "compras", marketing: true,
    descricao: "Mensagem pra quem montou o carrinho no app (com telefone) e não fechou o pedido. O tempo de espera é o da Vitrine do app (padrão 20 min). Só vai pra quem aceitou promoções, e só se a pessoa montou o carrinho com a casa aceitando pedido e ainda dá tempo de pedir: com a casa fechada não sai.",
    variaveisSugeridas: ["nome", "cupom", "link"],
    exemplo: "{{1}}, seu pedido ficou esperando! Termine com o cupom {{2}}: {{3}}" },
];

export const PUBLICOS = {
  todos: "Todos os clientes com WhatsApp",
  nunca: "Quem nunca comprou",
  recentes: "Quem comprou nos últimos X dias",
  inativos: "Quem não compra há mais de X dias",
  frequentes: "Quem já comprou X vezes ou mais",
  cashback: "Quem tem saldo de cashback",
} as const;
export type TipoPublico = keyof typeof PUBLICOS;


// Campanha com teto ("parar depois de N mensagens"): quem sobrou na fila fica
// "pulada" com este texto e volta pra fila se o teto subir (migration 0355).
export const GUARDADA_TETO = "Guardada: passou do teto da campanha";
// O que conta pro teto: tudo o que saiu, inclusive o que falhou.
export const STATUS_SAIU = ["enviada", "entregue", "lida", "falha"] as const;

export const STATUS_CAMPANHA: Record<string, { rotulo: string; cor: string }> = {
  rascunho: { rotulo: "Rascunho", cor: "text-texto-suave" },
  agendada: { rotulo: "Aguardando horário", cor: "text-aviso-texto" },
  enviando: { rotulo: "Enviando", cor: "text-info-texto" },
  pausada: { rotulo: "Pausada", cor: "text-aviso-texto" },
  concluida: { rotulo: "Concluída", cor: "text-ok-texto" },
  cancelada: { rotulo: "Cancelada", cor: "text-texto-fraco" },
};

// Qual dado vai em cada {{n}} de um modelo, lendo o texto logo antes dele.
// Em 12/12/2026 o modelo "brasa_volta_25" ("use o cupom {{2}}") ficou com
// {{2}} = Link do cardápio, herdado do modelo escolhido antes: a mensagem saía
// "use o cupom brasarestaurante.com.br/pedir no seu pedido".
export function variavelPeloTexto(corpo: string, n: number): Variavel | null {
  const pos = corpo.indexOf(`{{${n}}}`);
  if (pos < 0) return null;
  // Só o texto depois do {{n}} anterior: em "cupom {{2}}: {{3}}" o {{3}} não é cupom.
  const antes = corpo.slice(Math.max(0, pos - 40), pos).toLowerCase().split("}}").pop() ?? "";
  const perto = antes.slice(-16); // as últimas palavras antes do {{n}}
  if (/cupom|c[óo]digo/.test(perto)) return "cupom";
  if (/cashback/.test(antes) && /(vence|validade|at[ée])\s*(em|dia)?\s*$/.test(perto)) return "cashback_vence";
  if (/cashback/.test(antes) && /(seus?|de|com|ganhou|tem)\s*$/.test(perto)) return "cashback_valor";
  if (/h[áa]\s*$/.test(perto)) return "dias_sem";
  if (/(link|aqui|card[áa]pio|pedir|acesse|pe[çc]a|site)\s*:?\s*$/.test(perto) || /:\s*$/.test(perto)) return "link";
  if (n === 1 || /^\s*$/.test(antes) || /(oi|ol[áa]|e a[ií]|bom dia|boa tarde|boa noite),?\s*$/.test(perto)) return "nome";
  return null;
}

// O motivo da falha que a Meta devolve (em inglês, às vezes só o título) em
// português, com o que fazer. Agrupa pelo `titulo`. Pedido do Rafael em
// 12/12/2026: "tinha que fazer um jeito que eu consiga entender".
export type FalhaWpp = { titulo: string; explicacao: string; acao: string; nossa: boolean };
const FALHAS: { teste: RegExp; f: FalhaWpp }[] = [
  { teste: /undeliverable|not a valid whatsapp|recipient.*(not|isn).*whatsapp|131026/i,
    f: { titulo: "Número sem WhatsApp", nossa: false,
      explicacao: "O número não tem WhatsApp, mudou de dono, usa uma versão muito velha do aplicativo ou bloqueou a Brasa.",
      acao: "Se for um cliente que você conhece, confira o telefone no cadastro dele." } },
  { teste: /healthy ecosystem|ecosystem engagement|131049/i,
    f: { titulo: "A Meta segurou: a pessoa já recebeu muita propaganda", nossa: false,
      explicacao: "A Meta limita quantas propagandas cada pessoa recebe de todas as empresas juntas. Essa pessoa já tinha recebido muitas nos últimos dias.",
      acao: "Não é erro nosso. Numa próxima campanha, daqui a alguns dias, ela pode receber." } },
  { teste: /experiment|130472/i,
    f: { titulo: "A Meta deixou a pessoa de fora (teste da Meta)", nossa: false,
      explicacao: "A Meta escolhe alguns números ao acaso que não recebem propaganda de nenhuma empresa, pra medir o efeito das mensagens.",
      acao: "Não tem o que fazer. Não é erro nosso." } },
  { teste: /re-?engagement|24 hours|131047/i,
    f: { titulo: "Conversa fechada há mais de 24 horas", nossa: true,
      explicacao: "Só dá pra mandar texto solto até 24 horas depois da última mensagem do cliente. Depois disso, só modelo aprovado.",
      acao: "Mande usando um modelo aprovado." } },
  { teste: /rate limit|spam|too many|131048|131056|130429/i,
    f: { titulo: "Mensagens rápidas demais", nossa: true,
      explicacao: "A Meta freou porque saíram muitas mensagens em pouco tempo, ou muita gente marcou como spam.",
      acao: "O sistema tenta de novo nas próximas rodadas. Se repetir muito, diminua o limite por dia." } },
  { teste: /template.*(not exist|does not exist|paused|disabled|rejected)|132001|132015|132016/i,
    f: { titulo: "Modelo da mensagem com problema", nossa: true,
      explicacao: "O modelo escolhido foi pausado, desativado ou apagado na Meta (às vezes a Meta pausa por reclamação de clientes).",
      acao: "Confira o modelo em Campanhas, Modelos e limites, e escolha outro aprovado." } },
  { teste: /parameter|132000|131008|131009/i,
    f: { titulo: "Dado da mensagem errado", nossa: true,
      explicacao: "Algum {{n}} da mensagem foi vazio ou não combinou com o modelo.",
      acao: "Confira os dados de cada {{n}} na campanha e mande um teste antes." } },
  { teste: /payment|billing|131042/i,
    f: { titulo: "Pagamento da conta da Meta", nossa: true,
      explicacao: "A Meta não aceitou cobrar a mensagem: cartão da conta do WhatsApp recusado ou sem forma de pagamento.",
      acao: "Confira a forma de pagamento no Gerenciador do WhatsApp da Meta." } },
];
export function explicarFalhaWpp(erro: string | null | undefined): FalhaWpp {
  const t = (erro ?? "").trim();
  const achou = FALHAS.find((x) => x.teste.test(t));
  if (achou) return achou.f;
  return { titulo: "Outro motivo", nossa: true, explicacao: t ? `A Meta respondeu: "${t.slice(0, 120)}"` : "A Meta não disse o motivo.", acao: "Se repetir muito, me mande um print desta tela." };
}
