-- Desconto dado na hora de receber o pedido do delivery (08/12/2026, pedido do
-- Rafael: "o caixa tem que ser igual para todos, com todas as funções").
--
-- A tela de pagamento do delivery passou a ser a mesma do caixa do salão e do
-- PDV: dá desconto em R$ ou %, convênio, funcionário e 5% no dinheiro. Esse
-- desconto precisa ficar no pedido (a nota, o caixa do motoboy e o total de
-- todas as telas saem dele).
--
-- delivery_pedidos.desconto continua sendo o desconto TODO do pedido (o do
-- pedido, cupom e cashback + o do caixa): nenhuma conta de total muda.
-- desconto_caixa diz quanto desse total foi dado no caixa, pra tela abrir com
-- ele preenchido e poder trocar ou tirar sem mexer no desconto do pedido.
alter table public.delivery_pedidos
  add column if not exists desconto_caixa numeric(12, 2) not null default 0,
  add column if not exists desconto_caixa_motivo text;

notify pgrst, 'reload schema';
