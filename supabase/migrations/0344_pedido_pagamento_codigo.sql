-- Cupom com código no pedido do delivery (05/12/2026, pedido do Rafael).
--
-- O cliente paga uma parte (ou tudo) com um cupom que tem código — hoje o
-- Juntos Sicredi — e digita o código já no app. O código fica guardado no
-- pedido pra quem recebe não precisar pedir de novo e pra casa poder trocar o
-- cupom depois. As partes do pagamento seguem em delivery_pedidos.pagamentos
-- (0329); aqui mora só o código.
alter table public.delivery_pedidos add column if not exists pagamento_codigo text;

notify pgrst, 'reload schema';
