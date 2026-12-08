-- LIGAÇÃO COM O IFOOD (08/12/2026, pedido do Rafael)
--
-- O pedido feito no iFood entra sozinho no board do Delivery, com origem
-- "ifood". O iFood avisa o sistema por webhook (um POST por evento, assinado
-- com o segredo do aplicativo) e manda um "KEEPALIVE" a cada 30 segundos: é a
-- resposta a ele que mantém a loja aberta no app do iFood.
--
-- - ifood_lojas: qual loja do iFood (merchant) é de qual empresa daqui.
-- - ifood_eventos: tudo que o iFood mandou, uma linha por evento. O id é o do
--   iFood: evento repetido (ele manda "pelo menos uma vez") não entra de novo.
--   processado_em vazio = ainda falta tratar (a rotina tenta de novo).
-- - ifood_acesso: a chave de acesso em uso (vale algumas horas; só renova
--   quando vence, regra da homologação). Só o servidor enxerga.
-- - delivery_pedidos: o id e o número do pedido no iFood e um resumo do que o
--   iFood mandou (quem entrega, código de coleta, cupom e quem paga, pagamento).
--   ifood_status: a última etapa combinada com o iFood (o painel, a cozinha e
--   o app do entregador mudam a etapa aqui; o sistema avisa o iFood em seguida).

alter table public.delivery_pedidos drop constraint if exists delivery_pedidos_origem_check;
alter table public.delivery_pedidos add constraint delivery_pedidos_origem_check
  check (origem in ('app', 'whatsapp', 'instagram', 'telefone', 'balcao', 'convenio', 'ifood'));

alter table public.delivery_pedidos
  add column if not exists ifood_pedido_id text,
  add column if not exists ifood_numero text,
  add column if not exists ifood jsonb,
  -- Até que etapa o iFood já sabe (ou avisou). Diferente do status = falta
  -- avisar o iFood (a rotina de 1 em 1 minuto tenta de novo, até 10 vezes).
  add column if not exists ifood_status text,
  add column if not exists ifood_tentativas integer not null default 0;
create unique index if not exists delivery_pedidos_ifood_uq
  on public.delivery_pedidos (ifood_pedido_id) where ifood_pedido_id is not null;

create table if not exists public.ifood_lojas (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null default public.empresa_atual() references public.empresas(id) on delete cascade,
  merchant_id     text not null unique,
  nome            text,
  ativo           boolean not null default true,
  -- Aceita o pedido sozinho ao chegar (senão alguém aceita no board; o iFood
  -- cancela o pedido que ninguém confirmar em 8 minutos).
  aceitar_sozinho boolean not null default false,
  criado_em       timestamptz not null default now()
);
create index if not exists ifood_lojas_empresa_idx on public.ifood_lojas (empresa_id);
alter table public.ifood_lojas enable row level security;
-- Quem usa o painel só LÊ as lojas da própria empresa e mexe nas duas chaves.
-- Ligar loja (insert) e trocar o merchant_id só pelo servidor, que confere no
-- iFood se a loja autorizou o aplicativo.
drop policy if exists ifood_lojas_da_empresa on public.ifood_lojas;
drop policy if exists ifood_lojas_ler on public.ifood_lojas;
drop policy if exists ifood_lojas_chaves on public.ifood_lojas;
create policy ifood_lojas_ler on public.ifood_lojas for select to authenticated
  using (empresa_id = public.empresa_atual());
create policy ifood_lojas_chaves on public.ifood_lojas for update to authenticated
  using (empresa_id = public.empresa_atual()) with check (empresa_id = public.empresa_atual());
revoke all on table public.ifood_lojas from authenticated, anon;
grant select on table public.ifood_lojas to authenticated;
grant update (ativo, aceitar_sozinho) on table public.ifood_lojas to authenticated;
grant all on table public.ifood_lojas to service_role;

create table if not exists public.ifood_eventos (
  id            text primary key,
  empresa_id    uuid references public.empresas(id) on delete cascade,
  merchant_id   text,
  pedido_id     text,
  codigo        text,
  nome          text,
  criado_em     timestamptz,
  recebido_em   timestamptz not null default now(),
  dados         jsonb,
  processado_em timestamptz,
  tentativas    integer not null default 0,
  erro          text
);
create index if not exists ifood_eventos_pendentes_idx on public.ifood_eventos (recebido_em) where processado_em is null;
create index if not exists ifood_eventos_pedido_idx on public.ifood_eventos (pedido_id);
alter table public.ifood_eventos enable row level security;
drop policy if exists ifood_eventos_ler on public.ifood_eventos;
create policy ifood_eventos_ler on public.ifood_eventos for select to authenticated
  using (empresa_id = public.empresa_atual());
grant select on table public.ifood_eventos to authenticated;
grant all on table public.ifood_eventos to service_role;

-- Uma linha só. Sem policy: quem está logado não lê (a chave abre a API do
-- iFood de todas as lojas ligadas ao aplicativo).
create table if not exists public.ifood_acesso (
  id        boolean primary key default true check (id),
  token     text,
  vence_em  timestamptz
);
alter table public.ifood_acesso enable row level security;
revoke all on table public.ifood_acesso from authenticated, anon;
grant all on table public.ifood_acesso to service_role;

notify pgrst, 'reload schema';
