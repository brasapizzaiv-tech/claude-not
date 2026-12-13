-- Atendente (IA) do WhatsApp: estudo das conversas antigas (13/12/2026).
--
-- A IA lê uma amostra do histórico que a Meta entregou (0359): o que o cliente
-- perguntou e o que a equipe respondeu, sem as listas de transmissão e com
-- telefone e documento escondidos. Em partes, pela rotina, ela monta uma
-- PROPOSTA de "jeito da casa". O dono lê, corrige e aprova; só o texto aprovado
-- (wpp_config.ia_jeito) passa a ser lido pela atendente, que continua em modo
-- silencioso (não envia nada).
--
-- Pode rodar duas vezes.

alter table public.wpp_config
  add column if not exists ia_jeito text,
  add column if not exists ia_jeito_em timestamptz;

comment on column public.wpp_config.ia_jeito is
  'Jeito da casa: como a equipe responde, tirado das conversas antigas e aprovado pelo dono. A atendente lê.';

create table if not exists public.wpp_ia_estudos (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null default public.empresa_atual() references public.empresas (id),
  estado          text not null default 'lendo' check (estado in ('lendo', 'pronto', 'erro', 'aprovado')),
  lotes           integer not null,               -- em quantas partes a amostra foi dividida
  lotes_feitos    integer not null default 0,
  trocas          integer,                        -- trocas (pergunta + resposta) na amostra
  conversas       integer,
  de_em           timestamptz,                    -- período das trocas lidas
  ate_em          timestamptz,
  -- Anotações de cada parte ([{lote, notas}]); esvaziado quando a proposta fica pronta.
  parciais        jsonb not null default '[]'::jsonb,
  proposta        text,                           -- o texto que a IA propôs
  conferir        jsonb not null default '[]'::jsonb,  -- preços, horários e dúvidas pro dono confirmar
  erro            text,
  tentativas      integer not null default 0,     -- falhas seguidas
  trabalhando_ate timestamptz,                    -- trava: uma rodada por vez
  modelo          text,
  tokens_entrada  integer not null default 0,
  tokens_saida    integer not null default 0,
  custo_usd       numeric not null default 0,
  criado_em       timestamptz not null default now(),
  criado_por      uuid,
  pronto_em       timestamptz,
  aprovado_em     timestamptz,
  aprovado_por    uuid
);

-- Um estudo em andamento por empresa.
create unique index if not exists wpp_ia_estudos_lendo_uidx on public.wpp_ia_estudos (empresa_id) where estado = 'lendo';
create index if not exists wpp_ia_estudos_empresa_idx on public.wpp_ia_estudos (empresa_id, criado_em desc);

alter table public.wpp_ia_estudos enable row level security;

drop policy if exists wpp_ia_estudos_delivery on public.wpp_ia_estudos;
create policy wpp_ia_estudos_delivery on public.wpp_ia_estudos for all to authenticated
  using (empresa_id = public.empresa_atual() and (select public.tem_permissao('delivery')))
  with check (empresa_id = public.empresa_atual() and (select public.tem_permissao('delivery')));

grant select, insert, update, delete on public.wpp_ia_estudos to authenticated;
grant all on public.wpp_ia_estudos to service_role;
