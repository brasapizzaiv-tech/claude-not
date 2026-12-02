-- PIX DO APP: o banco só aceitava 'aguardando', 'pago' e 'erro' (0116). O
-- sistema já gravava 'cancelado' ("Aceitar sem o Pix", 28/11) e
-- 'pago_devolver' (Pix que cai em pedido cancelado, DEL-10) — e o banco recusava
-- calado: o pedido #4 de 28/11 foi aceito sem o Pix e seguiu "aguardando".
-- Agora (02/12/2026) a rotina também cancela sozinha o pedido sem Pix em 15
-- min e grava 'cancelado' quando o QR foi cancelado no banco.
alter table public.delivery_pedidos drop constraint if exists delivery_pedidos_pix_status_check;
alter table public.delivery_pedidos add constraint delivery_pedidos_pix_status_check
  check (pix_status in ('aguardando', 'pago', 'erro', 'cancelado', 'pago_devolver'));

notify pgrst, 'reload schema';
