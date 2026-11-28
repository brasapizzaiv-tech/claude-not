-- Pagamento dividido no delivery (pedido do Rafael, 28/11/2026): o cliente
-- paga uma parte em dinheiro e o resto no cartão (ou outra forma).
-- [{ "forma": "Dinheiro", "valor": 50 }, { "forma": "Cartão de crédito", "valor": 45.9 }]
-- Antes de receber = como o cliente disse que vai pagar (sai na via do
-- motoboy); depois de receber = como entrou no caixa (um movimento por parte).
-- forma_pagamento continua com a forma principal (a 1ª).
alter table public.delivery_pedidos add column if not exists pagamentos jsonb;
