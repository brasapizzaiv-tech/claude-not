-- Histórico de compras de FORA do sistema, por cliente (05/12/2026, pedido do Rafael).
--
-- O delivery (app, WhatsApp, telefone) rodou no Suitable até 26/11/2026 e aqui
-- a partir de 27/11/2026. Sem o histórico de lá, quase todo cliente aparecia
-- como "nunca comprou" e o público "não compra há X dias" dava zero.
--
-- Fica À PARTE: uma linha por cliente e fonte, com o resumo que o Suitable
-- exporta (pedidos, total, 1ª e última compra). Não mexe em pedido, comanda
-- nem caixa daqui. `ate` é o último dia que a fonte conta: o que veio depois é
-- do sistema. Os dois não se sobrepõem (um pedido foi feito num lugar só), por
-- isso cliente_compras() soma os dois.
--
-- Quem grava é o importador (scripts/importar-historico-suitable.mjs), com a
-- chave do servidor. A tela só lê.

create table if not exists public.clientes_historico_externo (
  cliente_id    uuid not null references public.clientes(id) on delete cascade,
  empresa_id    uuid not null default public.empresa_atual() references public.empresas(id) on delete cascade,
  fonte         text not null default 'suitable',
  pedidos       integer not null default 0 check (pedidos >= 0),
  total         numeric(12, 2) not null default 0,
  primeira      date,
  ultima        date,
  ate           date not null,
  importado_em  timestamptz not null default now(),
  primary key (cliente_id, fonte)
);
create index if not exists clientes_historico_externo_empresa_idx on public.clientes_historico_externo (empresa_id);
alter table public.clientes_historico_externo enable row level security;
drop policy if exists clientes_historico_externo_ler on public.clientes_historico_externo;
create policy clientes_historico_externo_ler on public.clientes_historico_externo for select to authenticated
  using (empresa_id = public.empresa_atual());
grant select on table public.clientes_historico_externo to authenticated;
grant all on table public.clientes_historico_externo to service_role;

-- A mesma pessoa aparece com o telefone escrito de vários jeitos ("51 9xxxx-xxxx",
-- "51 xxxx-xxxx" sem o 9, com 55 na frente). A chave é DDD + os 8 últimos dígitos.
create or replace function public.fone_chave(p_telefone text)
returns text
language sql
immutable
set search_path = public
as $$
  with d as (select regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g') as t),
       s as (select case when length(t) >= 12 and left(t, 2) = '55' then substr(t, 3) else t end as t from d)
  select case when length(t) >= 10 then left(t, 2) || right(t, 8) end from s;
$$;
grant execute on function public.fone_chave(text) to authenticated, service_role;

-- Compras de cada cliente: as do sistema + o resumo de fora.
create or replace function public.cliente_compras(p_empresa uuid)
returns table (cliente_id uuid, n integer, primeira timestamptz, ultima timestamptz, intervalo_medio numeric)
language sql
stable
security definer
set search_path = public
as $$
  select public.exigir_logado();
  with compras as (
    select d.cliente_id, coalesce(d.entregue_em, d.criado_em) as em
      from delivery_pedidos d
     where d.empresa_id = p_empresa and d.status = 'entregue' and d.cliente_id is not null
    union all
    select c.cliente_id, coalesce(c.fechada_em, c.aberta_em)
      from pdv_comandas c
     where c.empresa_id = p_empresa and c.cliente_id is not null and c.status = 'fechada'
       and not exists (select 1 from delivery_pedidos d2 where d2.comanda_id = c.id)
  ),
  daqui as (
    select cliente_id, count(*)::int as n, min(em) as primeira, max(em) as ultima from compras group by cliente_id
  ),
  -- meio-dia do dia da compra (a fonte só dá a data)
  fora as (
    select h.cliente_id, sum(h.pedidos)::int as n,
           min((h.primeira + time '12:00') at time zone 'America/Sao_Paulo') as primeira,
           max((h.ultima + time '12:00') at time zone 'America/Sao_Paulo') as ultima
      from clientes_historico_externo h
     where h.empresa_id = p_empresa and h.pedidos > 0 and h.ultima is not null
     group by h.cliente_id
  ),
  junto as (
    select coalesce(a.cliente_id, f.cliente_id) as cliente_id,
           coalesce(a.n, 0) + coalesce(f.n, 0) as n,
           least(a.primeira, coalesce(f.primeira, f.ultima)) as primeira,
           greatest(a.ultima, f.ultima) as ultima
      from daqui a
      full join fora f on f.cliente_id = a.cliente_id
  )
  select cliente_id, n, primeira, ultima,
         case when n > 1 and ultima > primeira
              then round((extract(epoch from (ultima - primeira)) / 86400.0 / (n - 1))::numeric, 1) end
    from junto;
$$;
grant execute on function public.cliente_compras(uuid) to authenticated, service_role;

-- Público da campanha POR PESSOA, não por cadastro. Havia 821 pessoas com dois
-- cadastros (telefone com e sem o 9): a campanha mandava duas vezes, e quem
-- tinha compra num cadastro aparecia como "nunca comprou" no outro. Agora:
--   * o filtro olha a pessoa (soma os cadastros dela);
--   * sai um cadastro só, de preferência o do telefone com o 9;
--   * se qualquer cadastro dela pediu pra sair, não aceita promoção ou está
--     "sem benefícios", a pessoa fica de fora.
create or replace function public.wpp_publico(p_empresa uuid, p_tipo text, p_dias integer default null, p_min integer default null)
returns table (cliente_id uuid, nome text, telefone text)
language sql
stable
security definer
set search_path = public
as $$
  select public.exigir_logado();
  with cad as (
    select cl.id, cl.nome, cl.telefone,
           fone_chave(cl.telefone) as chave,
           length(regexp_replace(cl.telefone, '\D', '', 'g')) as digitos,
           (cl.wpp_sair_em is not null or not coalesce(cl.aceita_promocoes, true) or coalesce(cl.sem_beneficios, false)) as fora,
           coalesce(cc.n, 0) as n, cc.ultima
      from clientes cl
      left join cliente_compras(p_empresa) cc on cc.cliente_id = cl.id
     where cl.empresa_id = p_empresa
       and cl.ativo
       and length(regexp_replace(coalesce(cl.telefone, ''), '\D', '', 'g')) between 10 and 13
  ),
  pessoa as (
    select chave, bool_or(fora) as fora, sum(n)::int as n, max(ultima) as ultima
      from cad
     group by chave
  )
  select distinct on (c.chave) c.id, c.nome, c.telefone
    from cad c
    join pessoa p on p.chave = c.chave
   where not p.fora
     and case p_tipo
           when 'todos'      then true
           when 'nunca'      then p.n = 0
           when 'recentes'   then p.ultima >= now() - make_interval(days => coalesce(p_dias, 30))
           when 'inativos'   then p.ultima <  now() - make_interval(days => coalesce(p_dias, 30))
           when 'frequentes' then p.n >= coalesce(p_min, 3)
           when 'cashback'   then exists (select 1 from cad c2 where c2.chave = c.chave and cashback_saldo(c2.id) > 0)
           else false
         end
   order by c.chave, (c.digitos >= 11) desc, c.ultima desc nulls last, c.id;
$$;
grant execute on function public.wpp_publico(uuid, text, integer, integer) to authenticated, service_role;

notify pgrst, 'reload schema';
