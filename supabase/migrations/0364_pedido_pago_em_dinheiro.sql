-- Compra conferida que já foi paga em dinheiro (14/12/2026).
--
-- Pedido sem nota, pago na hora com dinheiro do cofre ou do caixa: o pagamento
-- já entrou no financeiro como despesa paga ("Pago pelo cofre", "Pago no
-- caixa") e, quando o escritório confere o pedido, nascia de novo como conta a
-- pagar "Compra conferida". A mesma despesa aparecia duas vezes.
--
-- Agora o pedido pode ser LIGADO ao pagamento já feito: a conta em aberto some
-- e o pagamento (o lançamento do cofre/caixa) passa a valer como a despesa
-- daquele pedido, com o fornecedor e a categoria da compra. Um pagamento paga
-- um pedido só.
--
-- Pode rodar duas vezes.

alter table public.pedidos
  add column if not exists pago_lancamento_id uuid references public.lancamentos(id) on delete set null,
  add column if not exists pago_antes jsonb,
  add column if not exists pago_ligado_em timestamptz,
  add column if not exists pago_ligado_por text;

comment on column public.pedidos.pago_lancamento_id is
  'Pagamento em dinheiro (lançamento de origem cofre ou caixa) que já pagou este pedido. Com ele, a conferência não cria a conta a pagar.';
comment on column public.pedidos.pago_antes is
  'Como o pagamento estava antes de ser ligado (categoria e fornecedor), para desfazer a ligação.';

create unique index if not exists pedidos_pago_lancamento_uq
  on public.pedidos (pago_lancamento_id) where pago_lancamento_id is not null;
