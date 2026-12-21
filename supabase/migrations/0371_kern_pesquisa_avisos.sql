-- 0371 — Kern: pesquisa das marmitas e avisos no celular (Rafael, 21/12/2026)
--
-- O app das marmitas passa a perguntar como estava a comida, a receber "veio
-- errado" na hora, a fazer votação de pratos e a avisar no celular quando os
-- pedidos abrem e quando estão para fechar.
--
-- Tudo aqui é lido e gravado SÓ pelo servidor (service_role): RLS ligado e
-- nenhuma política. O funcionário da Kern não tem login, e quem administra o
-- app pela Kern não pode ver as respostas.

create table if not exists public.mkt_avaliacoes (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null default public.empresa_atual() references public.empresas (id),
  pedido_id      text not null unique references public.mkt_pedidos (id) on delete cascade,
  data           text not null,
  filial         text not null,
  colaborador_id text,
  cliente        text not null,
  nota           text not null check (nota in ('boa', 'meio', 'ruim')),
  pratos         jsonb not null default '[]'::jsonb check (jsonb_typeof(pratos) = 'array'),
  motivos        jsonb not null default '[]'::jsonb check (jsonb_typeof(motivos) = 'array'),
  comentario     text check (char_length(comentario) <= 300),
  criado_em      timestamptz not null default now()
);
create index if not exists mkt_avaliacoes_dia on public.mkt_avaliacoes (empresa_id, data);

create table if not exists public.mkt_erradas (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null default public.empresa_atual() references public.empresas (id),
  pedido_id      text not null unique references public.mkt_pedidos (id) on delete cascade,
  data           text not null,
  filial         text not null,
  numero         int,
  cliente        text not null,
  tipo           text not null check (tipo in ('faltou', 'trocado', 'outra', 'nao_chegou')),
  comentario     text check (char_length(comentario) <= 300),
  foto           text, -- caminho no bucket kern-fotos
  criado_em      timestamptz not null default now(),
  resolvido_em   timestamptz
);
create index if not exists mkt_erradas_dia on public.mkt_erradas (empresa_id, data);

-- Foto da marmita errada. Bucket fechado e sem policy: só o servidor grava e lê.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kern-fotos', 'kern-fotos', false, 3145728, array['image/jpeg'])
on conflict (id) do nothing;

-- opcoes = [{"grupo": "Massas", "nome": "Massa caseira"}], fixas quando abre:
-- mudar o cardápio depois não mexe numa votação em andamento.
create table if not exists public.mkt_votacoes (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null default public.empresa_atual() references public.empresas (id),
  opcoes       jsonb not null check (jsonb_typeof(opcoes) = 'array'),
  ate          text not null check (ate ~ '^\d{4}-\d{2}-\d{2}$'),
  criado_em    timestamptz not null default now(),
  encerrada_em timestamptz
);
-- Uma votação aberta por vez.
create unique index if not exists mkt_votacoes_uma_aberta on public.mkt_votacoes (empresa_id) where encerrada_em is null;

create table if not exists public.mkt_votos (
  votacao_id     uuid not null references public.mkt_votacoes (id) on delete cascade,
  empresa_id     uuid not null default public.empresa_atual() references public.empresas (id),
  colaborador_id text not null,
  mais           jsonb not null default '[]'::jsonb check (jsonb_typeof(mais) = 'array' and jsonb_array_length(mais) <= 5),
  tira           jsonb not null default '[]'::jsonb check (jsonb_typeof(tira) = 'array' and jsonb_array_length(tira) <= 5),
  sugestao       text check (char_length(sugestao) <= 120),
  atualizado_em  timestamptz not null default now(),
  primary key (votacao_id, colaborador_id)
);

-- Celulares com o aplicativo Motelli Marmitas que pediram para ser avisados.
create table if not exists public.mkt_dispositivos (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null default public.empresa_atual() references public.empresas (id),
  colaborador_id text not null,
  token          text not null unique check (char_length(token) <= 500),
  plataforma     text not null check (plataforma in ('android', 'ios')),
  avisa_abrir    boolean not null default true,
  avisa_fechar   boolean not null default true,
  criado_em      timestamptz not null default now(),
  visto_em       timestamptz not null default now()
);
create index if not exists mkt_dispositivos_colab on public.mkt_dispositivos (empresa_id, colaborador_id);

-- Trava: cada aviso sai uma vez por dia de entrega.
create table if not exists public.mkt_avisos_envios (
  empresa_id uuid not null default public.empresa_atual() references public.empresas (id),
  data       text not null,
  tipo       text not null check (tipo in ('abre', 'fecha')),
  enviados   int not null default 0,
  falhas     int not null default 0,
  criado_em  timestamptz not null default now(),
  primary key (empresa_id, data, tipo)
);

-- Código que a pessoa digita no aplicativo Motelli Marmitas para achar a empresa.
insert into public.mkt_config (empresa_id, chave, valor)
select empresa_id, 'codigoApp', 'KERN' from public.mkt_config where chave = 'colaboradores'
on conflict do nothing;
create unique index if not exists mkt_config_codigo_app on public.mkt_config (valor) where chave = 'codigoApp';

do $$
declare t text;
begin
  foreach t in array array['mkt_avaliacoes', 'mkt_erradas', 'mkt_votacoes', 'mkt_votos', 'mkt_dispositivos', 'mkt_avisos_envios'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
