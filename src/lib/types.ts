// Tipos das tabelas do banco (Módulo 1).

export type Papel = "dono" | "comprador" | "conferente";

export type Profile = {
  id: string;
  nome: string | null;
  papel: Papel;
  criado_em: string;
};

export type Fornecedor = {
  id: string;
  nome: string;
  cnpj: string | null;
  contato: string | null;
  telefone: string | null;
  email: string | null;
  whatsapp: string | null;
  observacoes: string | null;
  ativo: boolean;
  criado_em: string;
  dre_categoria_id?: string | null; // categoria padrão das notas desse fornecedor
  tipo_nota?: "mercadoria" | "servico" | null;
  categoria_ids?: string[]; // categorias de produto que ele fornece (cotação)
  cotacao_padrao?: boolean; // "Sempre convidar" pras cotações (migration 0242)
};

export type Categoria = {
  id: string;
  nome: string;
};

export type Colaborador = {
  id: string;
  nome: string;
  whatsapp: string | null;
  token: string | null;
  pin: string | null;
  ativo: boolean;
  faz_contagem: boolean;
  /** Faz contagem mas a lista de entregas não abre sozinha pra ele (0336). */
  cobra_entregas?: boolean;
  faz_etiquetas: boolean;
  faz_contas?: boolean;
  faz_garcom?: boolean;
  faz_cardapio?: boolean;
  /** Recebe no celular o aviso de cardápio publicado com prato repetido (0318). */
  recebe_alerta_cardapio?: boolean;
  faz_cofre?: boolean;
  faz_recepcao?: boolean;
  /** Vê no app "Reservas e folgas" dos próximos 15 dias (0340). */
  ve_agenda?: boolean;
  bate_ponto?: boolean;
  cpf?: string | null;
  valor_free?: number | null;
  pix_tipo?: string | null;   // chave Pix pra pagar (0323)
  pix_chave?: string | null;
  checklist_setores?: string[] | null;
  desligado_em?: string | null;
  desligado_motivo?: string | null;
  // Quadro de funcionários (migration 0126)
  nascimento?: string | null;
  admissao?: string | null;
  turno?: "dia" | "noite" | "ambos" | "proprietario";
  vinculo?: "clt" | "freelance";
  vinculo_noite?: "clt" | "freelance" | null; // só quando turno = ambos (dia com carteira, noite free…)
  funcao?: string | null;
  salario_base?: number | null;
  valor_dia?: number | null;
  valor_noite?: number | null;
  recebe_10?: boolean;
  peso_10?: number;
  esporadico?: boolean;
  filhos?: boolean | null;
  conjuge?: boolean | null;
  uniforme_estilo?: string | null;
  uniforme_qtd?: number | null;
  uniforme_tamanho?: string | null;
  dias_dia?: number[];
  dias_noite?: number[];
  criado_em: string;
  /** Código de 6 números pra entrar no app Motelli Equipe (migration 0232). */
  codigo?: string | null;
  /** Até quando o código vale; depois de usado some (migration 0280). */
  codigo_ate?: string | null;
};

export type StatusContagem = "rascunho" | "finalizada";

export type Contagem = {
  id: string;
  descricao: string | null;
  data: string;
  responsavel_id: string | null;
  status: StatusContagem;
  criado_em: string;
};

export type ContagemItem = {
  id: string;
  contagem_id: string;
  produto_id: string;
  qtd_estoque: number;
  qtd_pedir: number;
  /** Detalhe da contagem por local/etiqueta (jsonb) — ver lib/contagem-parcelas. */
  parcelas?: unknown;
};

export type Produto = {
  id: string;
  nome: string;
  unidade: string;
  categoria_id: string | null;
  estoque_minimo: number;
  estoque_ideal: number;
  fardo: number;
  exclusivo: boolean;
  /** Na contagem só pergunta "precisa comprar?" (item difícil de contar). */
  contagem_sim_nao?: boolean;
  validade_dias: number | null;
  validade_congelado: number | null;
  validade_resfriado: number | null;
  validade_ambiente: number | null;
  observacoes: string | null;
  marca: string | null;
  aceita_similar: boolean;
  preco_referencia: number | null;
  codigo: string | null;
  ativo: boolean;
  tem_st: boolean;
  st_pct_padrao: number | null;
  ncm: string | null;
  cest: string | null;
  cfop: string | null;
  csosn: string | null;
  origem: string | null;
  criado_em: string;
  // Vem do join com categorias.
  categorias?: { nome: string } | null;
  medida?: "kg" | "L" | null; // tamanhos da embalagem (migration 0245)
  tamanhos?: number[] | null;
};

export type StatusCotacao = "aberta" | "fechada";

export type Cotacao = {
  id: string;
  descricao: string | null;
  contagem_id: string | null;
  data: string;
  prazo: string | null;
  status: StatusCotacao;
  criado_em: string;
  /** Prazo pra responder (migration 0247): passou, o link trava e fecha sozinha. */
  respostas_ate?: string | null;
};

export type CotacaoItem = {
  id: string;
  cotacao_id: string;
  produto_id: string;
  qtd: number;
};

export type CotacaoFornecedor = {
  id: string;
  cotacao_id: string;
  fornecedor_id: string;
  status: "enviado" | "respondido";
  token: string | null;
};

export type NotaFiscal = {
  id: string;
  chave: string;
  numero: string | null;
  serie: string | null;
  modelo: string | null;
  emit_cnpj: string | null;
  emit_nome: string | null;
  dest_cnpj: string | null;
  valor: number;
  valor_boleto: number | null; // valor cobrado no boleto (com custas/juros); em boleto junto, a parte desta nota
  boleto_grupo?: string | null; // notas pagas pelo mesmo boleto têm o mesmo valor aqui (0366)
  data_emissao: string | null;
  vencimento: string | null;
  fornecedor_id: string | null;
  pedido_id: string | null;
  status: "importada" | "conciliada";
  tipo: "mercadoria" | "servico";
  dre_categoria_id: string | null;
  entrada_em: string | null; // quando a mercadoria deu entrada (Lançar grava; editável)
  criado_em: string;
};

export type NotaItem = {
  id: string;
  nota_id: string;
  cprod: string | null;
  descricao: string | null;
  ncm: string | null;
  ean: string | null;
  unidade: string | null;
  qtd: number;
  valor_unit: number | null;
  valor_total: number | null;
  produto_id: string | null;
  fator?: number; // unidades do produto por unidade da nota (caixa com 27 → 27)
};

export type DreTipo =
  | "receita"
  | "deducao"
  | "cmv"
  | "cmo"
  | "tarifa"
  | "imposto"
  | "despesa_fixa"
  | "financeira"
  | "nao_operacional";

export type DreCategoria = {
  id: string;
  tipo: DreTipo;
  grupo: string;
  nome: string;
  ordem: number;
  ativo: boolean;
};

export type Lancamento = {
  id: string;
  data: string;
  descricao: string | null;
  categoria_id: string | null;
  valor: number;
  forma_pagamento: string | null;
  fornecedor_id: string | null;
  pedido_id: string | null;
  origem: "manual" | "pedido";
  vencimento: string | null;
  pago: boolean;
  pago_em: string | null;
  criado_em: string;
};

export type StatusPedido = "rascunho" | "enviado" | "recebido" | "conferido";

export type Pedido = {
  id: string;
  cotacao_id: string | null;
  fornecedor_id: string | null;
  data: string;
  status: StatusPedido;
  observacoes: string | null;
  conferido_em: string | null;
  criado_em: string;
};

export type PedidoItem = {
  id: string;
  pedido_id: string;
  produto_id: string;
  qtd: number;
  preco_unit: number | null;
  qtd_recebida: number | null;
  preco_recebido: number | null;
  obs: string | null;
};

export type CotacaoPreco = {
  id: string;
  cotacao_id: string;
  fornecedor_id: string;
  produto_id: string;
  preco_unit: number | null;
  disponivel: boolean;
  observacao: string | null;
};
