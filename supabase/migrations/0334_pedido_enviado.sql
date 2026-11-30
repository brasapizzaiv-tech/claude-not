-- Pedido enviado ao fornecedor (pedido do Rafael, 30/11/2026): ao apertar
-- "Enviar no WhatsApp" na tela de pedidos da cotação, fica gravado quando e
-- por quem, pra saber o que já foi e o que falta mandar. Não mexe no status
-- (rascunho continua editável até chegar).
alter table public.pedidos add column if not exists enviado_em timestamptz;
alter table public.pedidos add column if not exists enviado_por text;

notify pgrst, 'reload schema';
