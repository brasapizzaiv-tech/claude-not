-- Cliente SEM BENEFÍCIOS + ajuste manual do cashback (05/12/2026, pedido do Rafael).
--
-- Cliente de convênio não ganha essas coisas: marcado "sem benefícios", ele
--   * não recebe mensagem de promoção (campanhas e gatilhos do WhatsApp — filtro
--     no lib/whatsapp-marketing.ts);
--   * não ganha cashback (crédito automático recusado aqui, no banco) e o saldo
--     que tinha é zerado na hora de marcar;
--   * não usa cupom no app (recusado no envio do pedido, pedir/actions.ts).
--
-- Ajuste manual: o dono põe ou tira cashback de um cliente, com motivo.
--   Pôr = crédito novo (vale pelos dias da configuração).
--   Tirar = movimento "ajuste", que gasta dos créditos mais velhos primeiro.

alter table public.clientes
  add column if not exists sem_beneficios boolean not null default false,
  add column if not exists sem_beneficios_motivo text;

alter table public.cashback_mov add column if not exists criado_por uuid;
alter table public.cashback_mov drop constraint if exists cashback_mov_tipo_check;
alter table public.cashback_mov add constraint cashback_mov_tipo_check check (tipo in ('credito', 'resgate', 'ajuste'));

-- ------------------------------------------------------------------ travas
-- Crédito automático (delivery, balcão) pra cliente sem benefícios não entra.
-- O manual (criado_por preenchido) passa — mas a função de ajuste já recusa.
create or replace function public.cashback_mov_sem_beneficios()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.tipo = 'credito' and new.criado_por is null
     and exists (select 1 from clientes where id = new.cliente_id and sem_beneficios) then
    return null;
  end if;
  return new;
end;
$$;
drop trigger if exists cashback_mov_sem_beneficios on public.cashback_mov;
create trigger cashback_mov_sem_beneficios before insert on public.cashback_mov
  for each row execute function public.cashback_mov_sem_beneficios();

-- Pedido do delivery de cliente sem benefícios: base do cashback = 0 (o
-- gatilho delivery_pedidos_cashback roda DEPOIS deste — ordem alfabética — e
-- assim nem marca "ganhou R$ X" no pedido).
create or replace function public.delivery_pedido_sem_beneficios()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.cliente_id is not null and coalesce(new.cashback_base, 0) > 0
     and exists (select 1 from clientes where id = new.cliente_id and sem_beneficios) then
    new.cashback_base := 0;
  end if;
  return new;
end;
$$;
drop trigger if exists delivery_pedidos_beneficios on public.delivery_pedidos;
create trigger delivery_pedidos_beneficios before insert or update on public.delivery_pedidos
  for each row execute function public.delivery_pedido_sem_beneficios();

-- Marcou "sem benefícios": zera o saldo que ele tinha (fica o registro).
create or replace function public.clientes_sem_beneficios_zera()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total numeric;
  v_aloc  jsonb;
begin
  if new.sem_beneficios and not coalesce(old.sem_beneficios, false) then
    select coalesce(round(sum(restante), 2), 0),
           coalesce(jsonb_agg(jsonb_build_object('credito_id', id, 'valor', restante)), '[]'::jsonb)
      into v_total, v_aloc
      from cashback_mov
     where cliente_id = new.id and tipo = 'credito' and estornado_em is null
       and restante > 0 and expira_em > now();
    if v_total > 0 then
      update cashback_mov set restante = 0
       where cliente_id = new.id and tipo = 'credito' and estornado_em is null
         and restante > 0 and expira_em > now();
      insert into cashback_mov (empresa_id, cliente_id, tipo, valor, alocacao, obs, criado_por)
      values (new.empresa_id, new.id, 'ajuste', v_total, v_aloc, 'Cliente marcado sem benefícios', auth.uid());
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists clientes_sem_beneficios on public.clientes;
create trigger clientes_sem_beneficios after update of sem_beneficios on public.clientes
  for each row execute function public.clientes_sem_beneficios_zera();

-- ------------------------------------------------------------------ ajuste
-- p_valor > 0 põe, < 0 tira. Só o dono (ou o servidor). Devolve o saldo novo.
create or replace function public.cashback_ajustar(p_cliente uuid, p_valor numeric, p_motivo text)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_papel text := coalesce(auth.role(), '');
  v_val   numeric := round(coalesce(p_valor, 0), 2);
  v_emp   uuid;
  v_bloq  boolean;
  v_dias  int;
  v_falta numeric;
  v_usado numeric := 0;
  v_aloc  jsonb := '[]'::jsonb;
  v_tira  numeric;
  r       record;
begin
  if v_papel = 'anon' then raise exception 'acesso negado' using errcode = '42501'; end if;
  if v_papel = 'authenticated' and not public.sou_dono() then raise exception 'so_dono' using errcode = '42501'; end if;
  select empresa_id, sem_beneficios into v_emp, v_bloq from clientes where id = p_cliente;
  if v_emp is null then raise exception 'cliente_nao_encontrado'; end if;
  if v_papel = 'authenticated' and v_emp is distinct from public.empresa_atual() then
    raise exception 'acesso negado' using errcode = '42501';
  end if;

  if v_val > 0 then
    if v_bloq then raise exception 'sem_beneficios'; end if;
    select validade_dias into v_dias from cashback_config where empresa_id = v_emp;
    insert into cashback_mov (empresa_id, cliente_id, tipo, valor, restante, expira_em, obs, criado_por)
    values (v_emp, p_cliente, 'credito', v_val, v_val, now() + make_interval(days => coalesce(v_dias, 30)),
            nullif(btrim(coalesce(p_motivo, '')), ''), auth.uid());
  elsif v_val < 0 then
    v_falta := -v_val;
    for r in
      select id, restante from cashback_mov
       where cliente_id = p_cliente and empresa_id = v_emp and tipo = 'credito' and estornado_em is null
         and restante > 0 and expira_em > now()
       order by expira_em, criado_em
       for update
    loop
      exit when v_falta <= 0;
      v_tira := least(r.restante, v_falta);
      update cashback_mov set restante = round(restante - v_tira, 2) where id = r.id;
      v_aloc := v_aloc || jsonb_build_object('credito_id', r.id, 'valor', v_tira);
      v_usado := round(v_usado + v_tira, 2);
      v_falta := round(v_falta - v_tira, 2);
    end loop;
    if v_usado > 0 then
      insert into cashback_mov (empresa_id, cliente_id, tipo, valor, alocacao, obs, criado_por)
      values (v_emp, p_cliente, 'ajuste', v_usado, v_aloc, nullif(btrim(coalesce(p_motivo, '')), ''), auth.uid());
    end if;
  end if;

  return (select coalesce(round(sum(restante), 2), 0) from cashback_mov
           where cliente_id = p_cliente and empresa_id = v_emp and tipo = 'credito'
             and estornado_em is null and restante > 0 and expira_em > now());
end;
$$;
revoke all on function public.cashback_ajustar(uuid, numeric, text) from public, anon;
grant execute on function public.cashback_ajustar(uuid, numeric, text) to authenticated, service_role;

notify pgrst, 'reload schema';
