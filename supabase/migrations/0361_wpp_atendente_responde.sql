-- Atendente (IA) do WhatsApp, etapa 3: responder de verdade (13/12/2026).
--
-- Até aqui a IA só escrevia o rascunho (modo silencioso, 0358). Agora o dono
-- pode ligar um interruptor e ela ENVIA a resposta ao cliente, só nos assuntos
-- que ele liberar, só para mensagem recente e só quando ninguém da equipe está
-- na conversa. Desligar o interruptor volta ao modo silencioso na hora.
--
-- Junto: o dono pode CORRIGIR a resposta de um rascunho ("meio boa"); as
-- correções viram exemplo para as próximas respostas.
--
-- Pode rodar duas vezes.

alter table public.wpp_config drop constraint if exists wpp_config_ia_modo_chk;
alter table public.wpp_config
  add constraint wpp_config_ia_modo_chk check (ia_modo in ('desligado', 'silencioso', 'responde'));

alter table public.wpp_config
  add column if not exists ia_assuntos jsonb,
  add column if not exists ia_avisa_espera boolean not null default false;

comment on column public.wpp_config.ia_modo is
  'Atendente do WhatsApp: desligado, silencioso (escreve o rascunho e não envia) ou responde (envia nos assuntos liberados).';
comment on column public.wpp_config.ia_assuntos is
  'Assuntos em que a atendente pode responder sozinha (lista de chaves). Vazio (null) = os assuntos seguros de fábrica.';
comment on column public.wpp_config.ia_avisa_espera is
  'Quando a atendente decide chamar uma pessoa, avisa o cliente de que a equipe vai continuar o atendimento.';

alter table public.wpp_ia_rascunhos
  add column if not exists resposta_corrigida text,   -- a resposta como o dono queria (nota "corrigida")
  add column if not exists envio text,                -- null = não enviada; enviando / enviada / falhou
  add column if not exists envio_em timestamptz,
  add column if not exists envio_wa_id text,
  add column if not exists envio_motivo text;         -- por que não enviou (ou o erro do envio)

-- A nota ganha "corrigida". A regra antiga nasceu sem nome próprio (0358).
alter table public.wpp_ia_rascunhos drop constraint if exists wpp_ia_rascunhos_avaliacao_check;
alter table public.wpp_ia_rascunhos
  add constraint wpp_ia_rascunhos_avaliacao_check check (avaliacao in ('boa', 'ruim', 'corrigida'));

alter table public.wpp_ia_rascunhos drop constraint if exists wpp_ia_rascunhos_envio_chk;
alter table public.wpp_ia_rascunhos
  add constraint wpp_ia_rascunhos_envio_chk check (envio in ('enviando', 'enviada', 'falhou'));

-- As correções mais recentes entram no que a IA lê a cada rodada.
create index if not exists wpp_ia_rascunhos_corrigidas_idx
  on public.wpp_ia_rascunhos (empresa_id, avaliado_em desc) where avaliacao = 'corrigida';
