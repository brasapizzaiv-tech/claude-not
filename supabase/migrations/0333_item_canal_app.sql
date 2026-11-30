-- Item só pro delivery lançado no painel, fora do app do cliente (pedido do
-- Rafael, 30/11/2026: "a marmita de duas carnes a gente vende no delivery mas
-- não fica no app"). Até aqui a coluna `delivery` valia pros dois. Agora:
--   delivery  = aparece no Delivery do painel (atendente lança o pedido)
--   canal_app = aparece no app do cliente (/pedir)
-- Quem já estava no delivery continua no app (canal_app = delivery).
alter table public.pdv_itens add column if not exists canal_app boolean not null default true;
update public.pdv_itens set canal_app = delivery where canal_app is distinct from delivery;

notify pgrst, 'reload schema';
