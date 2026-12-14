-- Atendente (IA) do WhatsApp, etapa 4: anotar pedido pela conversa (13/12/2026).
--
-- Com o interruptor ligado, a IA anota o que o cliente pede (as marmitas do
-- cardápio do dia e os itens sem escolha). O SISTEMA confere contra o cadastro,
-- calcula a taxa e o total, manda o resumo e só cria o pedido depois de o
-- cliente responder SIM. O pedido nasce pelo mesmo núcleo do link, com origem
-- "whatsapp", e cai no painel do Delivery como os outros.
--
-- Nasce DESLIGADO. Pode rodar duas vezes.

alter table public.wpp_config
  add column if not exists ia_pedidos boolean not null default false;

comment on column public.wpp_config.ia_pedidos is
  'Atendente do WhatsApp: anota pedido pela conversa (resumo com o total e SIM do cliente antes de criar). Só cria pedido com ia_modo = responde.';

alter table public.wpp_ia_rascunhos
  add column if not exists pedido jsonb,            -- o pedido conferido que foi (ou seria) mostrado no resumo
  add column if not exists pedido_passo text,       -- resumo (esperando o SIM) / criando / criado / falhou
  add column if not exists pedido_id uuid references public.delivery_pedidos (id) on delete set null;

alter table public.wpp_ia_rascunhos drop constraint if exists wpp_ia_rascunhos_pedido_passo_chk;
alter table public.wpp_ia_rascunhos
  add constraint wpp_ia_rascunhos_pedido_passo_chk check (pedido_passo in ('resumo', 'criando', 'criado', 'falhou'));

-- A cada rodada a atendente procura o último rascunho com pedido de cada telefone.
create index if not exists wpp_ia_rascunhos_pedido_idx
  on public.wpp_ia_rascunhos (empresa_id, ate_em) where pedido_passo is not null;
