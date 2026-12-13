-- HISTÓRICO ANTIGO DO WHATSAPP (Rafael, 13/12/2026). Com o número em
-- coexistência, a Meta entrega as conversas dos últimos 180 dias do WhatsApp
-- Business do celular (o que o cliente escreveu E o que a equipe respondeu),
-- mas só se o sistema pedir nas 24 horas depois de conectar o número, e uma vez
-- só por conexão (documentação "Onboarding WhatsApp Business app users", lida
-- em 13/12/2026). Serve pra atendente (IA, 0358) aprender como a casa responde.
--
-- Como só há uma chance, o que chega é guardado BRUTO primeiro
-- (wpp_historico_bruto) e organizado depois, por uma rotina, em wpp_historico.
-- Se a leitura tiver erro, o bruto continua lá pra ler de novo.
--
-- As duas tabelas têm conversa de cliente: RLS ligado e NENHUMA política (só o
-- servidor lê, como whatsapp_conta em 0268).

-- 1. Em que pé está o pedido do histórico, na linha do número conectado.
alter table public.whatsapp_conta
  add column if not exists historico_pedido_em timestamptz,
  add column if not exists historico_pedido_id text,
  add column if not exists historico_estado text,
  add column if not exists historico_progresso int,
  add column if not exists historico_aviso text,
  add column if not exists historico_atualizado_em timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'whatsapp_conta_historico_estado_chk') then
    alter table public.whatsapp_conta add constraint whatsapp_conta_historico_estado_chk
      check (historico_estado is null or historico_estado in ('pedido', 'recebendo', 'completo', 'recusado', 'erro'));
  end if;
end $$;

-- 2. O pacote como a Meta mandou.
create table if not exists public.wpp_historico_bruto (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid references public.empresas (id) on delete cascade,
  phone_id     text,
  recebido_em  timestamptz not null default now(),
  payload      jsonb not null,
  -- Preenchidos pela rotina que organiza:
  lido_em      timestamptz,
  mensagens    int,
  erro         text
);
create index if not exists wpp_historico_bruto_fila_idx on public.wpp_historico_bruto (recebido_em) where lido_em is null;

alter table public.wpp_historico_bruto enable row level security;
revoke all on public.wpp_historico_bruto from anon, authenticated;
grant all on public.wpp_historico_bruto to service_role;

-- 3. As mensagens organizadas: uma linha por mensagem, de quem pra quem.
create table if not exists public.wpp_historico (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas (id) on delete cascade,
  -- O cliente da conversa (só números), ou "id:..." quando a Meta não manda o número.
  telefone    text not null,
  direcao     text not null check (direcao in ('entrada', 'saida')),
  wa_id       text not null,
  tipo        text,
  texto       text,
  situacao    text,
  enviado_em  timestamptz not null,
  fase        int,
  criado_em   timestamptz not null default now()
);
-- A Meta repete avisos: a mesma mensagem entra uma vez só.
create unique index if not exists wpp_historico_msg_uidx on public.wpp_historico (empresa_id, wa_id);
create index if not exists wpp_historico_conversa_idx on public.wpp_historico (empresa_id, telefone, enviado_em);

alter table public.wpp_historico enable row level security;
revoke all on public.wpp_historico from anon, authenticated;
grant all on public.wpp_historico to service_role;

-- 4. LGPD: quando os dados de um cliente são apagados (0299 troca o nome por
-- "Cliente removido" e limpa o telefone), as conversas antigas daquele
-- telefone saem do histórico e os rascunhos da IA também. Compara pelos 8
-- últimos números, como o resto da 0299.
create or replace function public.wpp_historico_esquecer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tel text;
begin
  if new.nome = 'Cliente removido' and old.nome is distinct from 'Cliente removido' then
    v_tel := right(regexp_replace(coalesce(old.telefone, ''), '\D', '', 'g'), 8);
    if length(v_tel) = 8 then
      delete from public.wpp_historico
       where empresa_id = old.empresa_id and right(regexp_replace(telefone, '\D', '', 'g'), 8) = v_tel;
      delete from public.wpp_ia_rascunhos
       where empresa_id = old.empresa_id and right(regexp_replace(telefone, '\D', '', 'g'), 8) = v_tel;
    end if;
  end if;
  return new;
end $$;

revoke all on function public.wpp_historico_esquecer() from public, anon, authenticated;

drop trigger if exists wpp_historico_esquecer on public.clientes;
create trigger wpp_historico_esquecer
  after update of nome on public.clientes
  for each row execute function public.wpp_historico_esquecer();
