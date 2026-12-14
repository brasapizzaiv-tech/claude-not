-- Pedido de compra: produto colocado à mão no pedido (14/12/2026).
--
-- Na tela "Pedidos" da cotação o dono lembra de mais um produto para comprar
-- daquele fornecedor e coloca direto no pedido, sem passar pela cotação
-- (compra direta, sem preço: o preço se confirma na entrega ou na nota).
--
-- A marca "avulso" existe para o item não sumir: "Gerar pedidos" deixa cada
-- pedido igual ao que foi escolhido na comparação e tira o que não está lá.
-- Item avulso não está na comparação e mesmo assim fica no pedido.
--
-- Pode rodar duas vezes.

alter table public.pedido_itens
  add column if not exists avulso boolean not null default false;

comment on column public.pedido_itens.avulso is
  'Item colocado à mão no pedido, fora da cotação. Gerar pedidos de novo não tira.';
