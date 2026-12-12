-- Massas do rodízio (12/12/2026).
--
-- Hoje a massa passa junto no rodízio das pizzas e não funciona bem. A ideia
-- do Rafael: uma folha na mesa com os tipos de massa e de molho; a pessoa
-- escolhe uma massa e um molho e ganha uma porção pequena. O garçom lança, e o
-- pedido aparece na TV da cozinha, na TV da saída e no tablet, no mesmo quadro
-- das pizzas.
--
-- 1) Cadastro das massas e dos molhos (é a lista da folha da mesa).
-- 2) O pedido do rodízio passa a aceitar o tipo "massa", com o molho ao lado.

create table if not exists public.rodizio_massas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.empresa_atual() references public.empresas (id),
  grupo text not null check (grupo in ('massa', 'molho')),
  nome text not null check (char_length(btrim(nome)) between 2 and 40),
  ativo boolean not null default true,
  ordem integer not null default 0,
  criado_em timestamptz not null default now()
);

create index if not exists rodizio_massas_empresa_idx on public.rodizio_massas (empresa_id, grupo, ordem);
-- O mesmo nome não entra duas vezes no mesmo grupo ("Penne" e "penne").
create unique index if not exists rodizio_massas_nome_idx on public.rodizio_massas (empresa_id, grupo, lower(btrim(nome)));

alter table public.rodizio_massas enable row level security;

-- Ler: qualquer login da empresa. Mexer na lista: só quem tem a permissão do
-- tablet da cozinha (o dono sempre tem).
drop policy if exists rodizio_massas_ler on public.rodizio_massas;
create policy rodizio_massas_ler on public.rodizio_massas for select to authenticated
  using (empresa_id = public.empresa_atual());

drop policy if exists rodizio_massas_criar on public.rodizio_massas;
create policy rodizio_massas_criar on public.rodizio_massas for insert to authenticated
  with check (empresa_id = public.empresa_atual() and public.tem_permissao('rodizio'));

drop policy if exists rodizio_massas_alterar on public.rodizio_massas;
create policy rodizio_massas_alterar on public.rodizio_massas for update to authenticated
  using (empresa_id = public.empresa_atual() and public.tem_permissao('rodizio'))
  with check (empresa_id = public.empresa_atual() and public.tem_permissao('rodizio'));

drop policy if exists rodizio_massas_excluir on public.rodizio_massas;
create policy rodizio_massas_excluir on public.rodizio_massas for delete to authenticated
  using (empresa_id = public.empresa_atual() and public.tem_permissao('rodizio'));

grant select, insert, update, delete on public.rodizio_massas to authenticated;
grant all on public.rodizio_massas to service_role;

-- O pedido: tipo "massa" (o nome da massa vai em "sabor") e o molho escolhido.
alter table public.pedidos_rodizio add column if not exists molho text;

alter table public.pedidos_rodizio drop constraint if exists pedidos_rodizio_tipo_check;
alter table public.pedidos_rodizio
  add constraint pedidos_rodizio_tipo_check check (tipo in ('salgada', 'doce', 'massa'));
