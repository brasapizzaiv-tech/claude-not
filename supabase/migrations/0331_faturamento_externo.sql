-- Faturamento de fora do caixa do sistema (revisão do faturamento, 29/11/2026).
--
-- De 01/10 a 26/11/2026 o delivery (app, WhatsApp, telefone) rodou no Suitable;
-- só o convênio (Kern) passava pelo caixa daqui. Essas vendas nunca entraram no
-- faturamento do sistema (DRE, CMV, Notas × Faturamento). Aqui ficam por dia e
-- turno, lidas da tela Insights do Suitable ("Total pedidos" de cada turno,
-- bruto: antes dos pagamentos feitos com o dinheiro do caixa de lá).
-- src/lib/faturamento.ts soma isso ao caixa do sistema no mesmo dia.
create table if not exists public.faturamento_externo (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default public.empresa_atual() references public.empresas(id) on delete cascade,
  dia         date not null,
  turno       text not null check (turno in ('almoco', 'noite')),
  fonte       text not null default 'suitable',
  valor       numeric(12, 2) not null,
  -- Por forma, como veio de lá (pix, cartao, dinheiro, saldo), pra conferência.
  detalhe     jsonb not null default '{}'::jsonb,
  criado_em   timestamptz not null default now(),
  unique (empresa_id, dia, turno, fonte)
);
alter table public.faturamento_externo enable row level security;
drop policy if exists faturamento_externo_modulo on public.faturamento_externo;
create policy faturamento_externo_modulo on public.faturamento_externo for all to authenticated
  using (empresa_id = public.empresa_atual() and ((select public.tem_permissao('financeiro'))))
  with check (empresa_id = public.empresa_atual() and ((select public.tem_permissao('financeiro'))));
grant select, insert, update, delete on table public.faturamento_externo to authenticated;
grant all on table public.faturamento_externo to service_role;

-- Venda da madrugada é da noite do dia anterior (o dia de trabalho vai das 06h
-- às 06h, como no acerto dos motoboys e na TV). Antes uma venda às 00:30
-- contaria como ALMOÇO do dia seguinte.
create or replace function public.faturamento_sistema_dias(p_de date, p_ate date)
returns table (dia date, almoco numeric, noite numeric, vendas integer)
language sql
stable
security invoker
set search_path = public
as $$
  select ((m.criado_em at time zone 'America/Sao_Paulo') - interval '6 hours')::date as dia,
         coalesce(sum(m.valor) filter (where extract(hour from m.criado_em at time zone 'America/Sao_Paulo') >= 6
                                         and extract(hour from m.criado_em at time zone 'America/Sao_Paulo') < 16), 0)::numeric(14,2),
         coalesce(sum(m.valor) filter (where extract(hour from m.criado_em at time zone 'America/Sao_Paulo') >= 16
                                          or extract(hour from m.criado_em at time zone 'America/Sao_Paulo') < 6), 0)::numeric(14,2),
         count(*)::int
    from pdv_caixa_mov m
   where m.tipo = 'venda'
     and not m.recebe_fiado
     and m.criado_em >= ((p_de::timestamp + interval '6 hours') at time zone 'America/Sao_Paulo')
     and m.criado_em <  (((p_ate + 1)::timestamp + interval '6 hours') at time zone 'America/Sao_Paulo')
   group by 1
$$;
grant execute on function public.faturamento_sistema_dias(date, date) to authenticated, service_role;

notify pgrst, 'reload schema';
