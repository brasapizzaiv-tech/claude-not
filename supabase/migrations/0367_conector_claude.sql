-- 0367 — Conector do sistema no Claude (pedido do Rafael, 18/12/2026)
--
-- O dono que assina o Claude liga o sistema como "conector" (servidor MCP em
-- /mcp) e pergunta pelo próprio Claude: "quanto vendemos na semana?", "o que
-- vence até sexta?". É o mesmo conector do TeimoFit (plataforma-treinos,
-- 0066), com duas diferenças decididas pelo Rafael: só o DONO liga, e além
-- das consultas o Claude PREPARA ações (as mesmas do Ajudante) — que só
-- acontecem quando o dono abre o link no sistema e clica em Confirmar
-- (ajudante_acoes, 0316). Pelo conector nada é gravado sozinho.
--
-- O login é OAuth 2.1 (o que o Claude exige): o Claude se registra sozinho
-- (conector_clientes), o dono entra no sistema e clica "Permitir"
-- (conector_codigos, vale 5 minutos, uma vez) e o Claude troca o código por
-- um acesso (conector_acessos). Só o RESUMO (hash) de cada segredo fica no
-- banco: quem lê o banco não consegue usar um acesso.
--
-- Tudo passa pelo servidor com a chave mestra; o navegador não lê nem grava
-- nenhuma destas tabelas (sem política de RLS = ninguém pela sessão).

-- Quem se registrou (o Claude cria um por conexão nova). Não é de empresa
-- nenhuma: só diz o nome e para onde o login pode voltar.
create table if not exists public.conector_clientes (
  id             text primary key,
  nome           text not null check (length(nome) between 1 and 120),
  redirect_uris  text[] not null,
  criado_em      timestamptz not null default now()
);
create index if not exists conector_clientes_criado_idx on public.conector_clientes (criado_em desc);

-- O "Permitir" do dono: um código que o Claude troca pelo acesso.
create table if not exists public.conector_codigos (
  hash          text primary key,
  empresa_id    uuid not null references public.empresas (id) on delete cascade,
  cliente_id    text not null references public.conector_clientes (id) on delete cascade,
  usuario_id    uuid not null references auth.users (id) on delete cascade,
  redirect_uri  text not null,
  desafio       text not null,
  expira_em     timestamptz not null,
  usado_em      timestamptz,
  criado_em     timestamptz not null default now()
);
create index if not exists conector_codigos_empresa_idx on public.conector_codigos (empresa_id);

-- Cada Claude ligado: de quem, em qual empresa, até quando. O acesso vale
-- 1 hora; a renovação, 30 dias desde o último uso, e troca a cada uso.
create table if not exists public.conector_acessos (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresas (id) on delete cascade,
  usuario_id      uuid not null references auth.users (id) on delete cascade,
  cliente_id      text not null references public.conector_clientes (id) on delete cascade,
  cliente_nome    text not null,
  token_hash      text not null unique,
  token_expira    timestamptz not null,
  renovar_hash    text not null unique,
  renovar_expira  timestamptz not null,
  criado_em       timestamptz not null default now(),
  usado_em        timestamptz,
  desligado_em    timestamptz,
  desligado_por   uuid
);
create index if not exists conector_acessos_empresa_idx on public.conector_acessos (empresa_id, criado_em desc);

-- Cada consulta ou ação preparada pelo Claude: serve para o limite e para o
-- dono ver o uso. Não guarda o que voltou, só o nome da ferramenta.
create table if not exists public.conector_chamadas (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas (id) on delete cascade,
  acesso_id   uuid not null references public.conector_acessos (id) on delete cascade,
  usuario_id  uuid not null,
  ferramenta  text not null,
  erro        text,
  criado_em   timestamptz not null default now()
);
create index if not exists conector_chamadas_acesso_idx on public.conector_chamadas (acesso_id, criado_em desc);
create index if not exists conector_chamadas_empresa_idx on public.conector_chamadas (empresa_id, criado_em desc);

alter table public.conector_clientes enable row level security;
alter table public.conector_codigos enable row level security;
alter table public.conector_acessos enable row level security;
alter table public.conector_chamadas enable row level security;
revoke all on public.conector_clientes, public.conector_codigos, public.conector_acessos, public.conector_chamadas from anon, authenticated;
grant select, insert, update, delete on public.conector_clientes, public.conector_codigos, public.conector_acessos, public.conector_chamadas to service_role;

-- A ação preparada pelo conector fica marcada: o link de confirmação mostra
-- "pedido pelo Claude" e a tela de uso conta à parte.
alter table public.ajudante_acoes add column if not exists origem text not null default 'ajudante';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ajudante_acoes_origem_ck') then
    alter table public.ajudante_acoes add constraint ajudante_acoes_origem_ck check (origem in ('ajudante', 'conector'));
  end if;
end $$;
