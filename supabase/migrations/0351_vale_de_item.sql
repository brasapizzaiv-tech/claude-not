-- VALE-PRESENTE DE ITEM (pedido do Rafael, 11/12/2026)
-- Às vezes quem dá o presente não quer o valor escrito no vale, e sim o que a
-- pessoa ganhou ("1 rodízio de pizza para 2 pessoas"). O vale passa a ter dois
-- jeitos:
--   * de VALOR (como sempre): tem saldo e é usado aos poucos;
--   * de ITEM (coluna `item` preenchida): no vale sai o item, sem valor. Vale
--     UMA vez: o caixa digita o código, lança quanto aquele item custa na conta
--     e o vale fica usado (`usado_em`). O `valor` guarda só o que o cliente
--     pagou na compra (zero quando a casa deu de cortesia).

alter table public.vales_presente add column if not exists item text;
alter table public.vales_presente add column if not exists usado_em timestamptz;

-- Vários vales de uma vez (mesmo dia, 11/12/2026): uma empresa leva um lote pra
-- dar aos clientes dela e paga tudo junto (em geral no Saldo cliente). Todos os
-- vales da mesma venda levam o mesmo `lote`, pra imprimir juntos depois.
-- `nome_em_branco`: o cartão sai com um espaço claro escrito "Para", pra quem
-- deu o presente escrever o nome à mão.
alter table public.vales_presente add column if not exists lote uuid;
alter table public.vales_presente add column if not exists nome_em_branco boolean not null default false;
create index if not exists vales_presente_lote_idx on public.vales_presente (lote) where lote is not null;

-- O valor só pode ser zero no vale de item (cortesia sem valor).
alter table public.vales_presente drop constraint if exists vales_presente_valor_check;
alter table public.vales_presente add constraint vales_presente_valor_check
  check (valor > 0 or (valor = 0 and item is not null));

-- Baixa: o vale de valor segue igual (confere o saldo). O de item não olha o
-- saldo: aceita o valor lançado, uma vez só, e fica usado.
create or replace function public.vale_presente_debitar(
  p_codigo text, p_valor numeric, p_origem text default 'caixa', p_comanda uuid default null
) returns json
language plpgsql security invoker set search_path = public as $$
declare
  v public.vales_presente;
  cod text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'));
  val numeric(10,2) := round(coalesce(p_valor, 0), 2);
  uso uuid;
begin
  if val <= 0 then return json_build_object('ok', false, 'erro', 'Valor inválido.'); end if;
  select * into v from public.vales_presente where codigo = cod for update;
  if not found then return json_build_object('ok', false, 'erro', 'Código de vale não encontrado.'); end if;
  if v.status <> 'ativo' then return json_build_object('ok', false, 'erro', 'Este vale foi cancelado.'); end if;
  if v.validade < (now() at time zone 'America/Sao_Paulo')::date then
    return json_build_object('ok', false, 'erro', 'Vale vencido em ' || to_char(v.validade, 'DD/MM/YYYY') || '. Pra aceitar, prorrogue a validade em Vales-presente.');
  end if;

  if v.item is not null then
    if v.usado_em is not null then
      return json_build_object('ok', false, 'erro', 'Este vale já foi usado em ' || to_char(v.usado_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || '.');
    end if;
    update public.vales_presente set usado_em = now(), saldo = 0 where id = v.id;
    insert into public.vales_presente_usos (empresa_id, vale_id, tipo, valor, origem, comanda_id)
      values (v.empresa_id, v.id, 'uso', val, p_origem, p_comanda) returning id into uso;
    return json_build_object('ok', true, 'uso_id', uso, 'vale_id', v.id, 'saldo', 0, 'para', v.para_nome, 'codigo', v.codigo, 'item', v.item);
  end if;

  if v.saldo < val then
    return json_build_object('ok', false, 'erro', 'O vale só tem R$ ' || replace(to_char(v.saldo, 'FM999990.00'), '.', ',') || ' de saldo.');
  end if;
  update public.vales_presente set saldo = saldo - val where id = v.id;
  insert into public.vales_presente_usos (empresa_id, vale_id, tipo, valor, origem, comanda_id)
    values (v.empresa_id, v.id, 'uso', val, p_origem, p_comanda) returning id into uso;
  return json_build_object('ok', true, 'uso_id', uso, 'vale_id', v.id, 'saldo', v.saldo - val, 'para', v.para_nome, 'codigo', v.codigo, 'item', null);
end $$;

-- Devolução de uma baixa: no vale de valor o saldo volta; no de item o vale
-- volta a valer (e o saldo volta a ser o que foi pago na compra).
create or replace function public.vale_presente_estornar(p_uso uuid, p_obs text default null)
returns json
language plpgsql security invoker set search_path = public as $$
declare
  u public.vales_presente_usos;
  v public.vales_presente;
begin
  select * into u from public.vales_presente_usos where id = p_uso and tipo = 'uso' for update;
  if not found then return json_build_object('ok', false, 'erro', 'Baixa não encontrada.'); end if;
  if exists (select 1 from public.vales_presente_usos where tipo = 'estorno' and obs like 'uso:' || p_uso::text || '%') then
    return json_build_object('ok', false, 'erro', 'Essa baixa já foi devolvida.');
  end if;
  select * into v from public.vales_presente where id = u.vale_id for update;
  if v.item is not null then
    update public.vales_presente set usado_em = null, saldo = valor where id = u.vale_id;
  else
    update public.vales_presente set saldo = saldo + u.valor where id = u.vale_id;
  end if;
  insert into public.vales_presente_usos (empresa_id, vale_id, tipo, valor, origem, obs)
    values (u.empresa_id, u.vale_id, 'estorno', u.valor, 'painel', 'uso:' || p_uso::text || coalesce(' · ' || nullif(trim(p_obs), ''), ''));
  return json_build_object('ok', true);
end $$;

revoke execute on function public.vale_presente_debitar(text, numeric, text, uuid) from public;
revoke execute on function public.vale_presente_estornar(uuid, text) from public;
grant execute on function public.vale_presente_debitar(text, numeric, text, uuid) to authenticated, service_role;
grant execute on function public.vale_presente_estornar(uuid, text) to authenticated, service_role;
