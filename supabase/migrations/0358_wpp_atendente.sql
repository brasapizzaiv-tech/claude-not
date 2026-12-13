-- Atendente (IA) do WhatsApp, etapas 1 e 2 (13/12/2026).
--
-- Etapa 1: o que a equipe responde pelo celular da loja (app Business, em
-- coexistência) passa a ser gravado em whatsapp_mensagens como "saida" com
-- payload.origem = 'celular' (aviso smb_message_echoes da Meta). Não precisa
-- de coluna nova.
--
-- Etapa 2, MODO SILENCIOSO: a IA lê cada vez que o cliente escreve e guarda o
-- que responderia, sem enviar nada. O Rafael avalia na tela (Boa / Ruim) pra
-- decidir quando e em que assuntos ligar de verdade.
--
-- Pode rodar duas vezes.

alter table public.wpp_config
  add column if not exists ia_modo text not null default 'desligado',
  add column if not exists ia_conhecimento text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'wpp_config_ia_modo_chk') then
    alter table public.wpp_config
      add constraint wpp_config_ia_modo_chk check (ia_modo in ('desligado', 'silencioso'));
  end if;
end $$;

comment on column public.wpp_config.ia_modo is
  'Atendente do WhatsApp: desligado, ou silencioso (escreve o rascunho e não envia).';
comment on column public.wpp_config.ia_conhecimento is
  'O que a IA sabe: regras da casa escritas pelo dono (rodízio, reservas, formas de pagamento...).';

create table if not exists public.wpp_ia_rascunhos (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null default public.empresa_atual() references public.empresas (id),
  telefone       text not null,                 -- como veio da Meta (55DDDNÚMERO)
  nome           text,                          -- nome do perfil do cliente no WhatsApp
  -- Última mensagem do cliente que o rascunho cobre. Uma por rascunho: a rotina
  -- não escreve duas vezes pra mesma vez. Some junto com a mensagem.
  ultima_msg_id  uuid not null references public.whatsapp_mensagens (id) on delete cascade,
  de_em          timestamptz not null,          -- primeira mensagem dessa vez
  ate_em         timestamptz not null,          -- última mensagem dessa vez
  pergunta       text not null,                 -- o que o cliente escreveu (uma linha por mensagem)
  assunto        text,
  acao           text check (acao in ('responder', 'chamar_pessoa', 'nao_responder')),
  resposta       text,                          -- o que a IA mandaria
  faltou         text,                          -- o que ela precisava saber e não sabia
  modelo         text,
  tokens_entrada integer,
  tokens_saida   integer,
  custo_usd      numeric,
  erro           text,
  avaliacao      text check (avaliacao in ('boa', 'ruim')),
  avaliacao_nota text,
  avaliado_em    timestamptz,
  avaliado_por   uuid,
  criado_em      timestamptz not null default now()
);

create unique index if not exists wpp_ia_rascunhos_msg_uidx on public.wpp_ia_rascunhos (ultima_msg_id);
create index if not exists wpp_ia_rascunhos_empresa_idx on public.wpp_ia_rascunhos (empresa_id, ate_em desc);

alter table public.wpp_ia_rascunhos enable row level security;

drop policy if exists wpp_ia_rascunhos_delivery on public.wpp_ia_rascunhos;
create policy wpp_ia_rascunhos_delivery on public.wpp_ia_rascunhos for all to authenticated
  using (empresa_id = public.empresa_atual() and (select public.tem_permissao('delivery')))
  with check (empresa_id = public.empresa_atual() and (select public.tem_permissao('delivery')));

grant select, insert, update, delete on public.wpp_ia_rascunhos to authenticated;
grant all on public.wpp_ia_rascunhos to service_role;

-- LGPD: quando a mensagem do cliente é apagada pelo "esquecer cliente"
-- (0299 troca o telefone por 'removido'), o rascunho que copiou o texto dela
-- vai junto.
create or replace function public.wpp_ia_rascunho_esquecer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.telefone = 'removido' and old.telefone is distinct from 'removido'
     and length(regexp_replace(old.telefone, '\D', '', 'g')) >= 8 then
    delete from public.wpp_ia_rascunhos
     where empresa_id = old.empresa_id
       and right(regexp_replace(telefone, '\D', '', 'g'), 8) = right(regexp_replace(old.telefone, '\D', '', 'g'), 8);
  end if;
  return new;
end $$;

revoke all on function public.wpp_ia_rascunho_esquecer() from public, anon, authenticated;

drop trigger if exists wpp_ia_rascunho_esquecer on public.whatsapp_mensagens;
create trigger wpp_ia_rascunho_esquecer
  after update of telefone on public.whatsapp_mensagens
  for each row execute function public.wpp_ia_rascunho_esquecer();

-- A rotina lê as mensagens das últimas horas a cada rodada.
create index if not exists whatsapp_mensagens_empresa_criado_idx
  on public.whatsapp_mensagens (empresa_id, criado_em desc);
