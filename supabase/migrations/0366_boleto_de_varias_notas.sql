-- Um boleto que paga mais de uma nota (16/12/2026).
--
-- Pedido do Rafael: pede na segunda, complementa na terça, e o fornecedor
-- entrega tudo na quinta com DUAS notas e UM boleto. Cada nota recebia o valor
-- do boleto inteiro: a mesma conta aparecia duas vezes no Contas a pagar, e o
-- que passava da nota virava "Despesas Bancárias" que nunca existiu
-- (notas de R$ 320,28 e R$ 245,32, boleto de R$ 567,40: R$ 569,20 de despesa
-- bancária, quando as custas eram R$ 1,80).
--
-- Agora as notas do mesmo boleto levam o mesmo notas_fiscais.boleto_grupo e
-- cada uma guarda em valor_boleto só a PARTE dela: a soma das partes é o
-- boleto, e as custas (ou o desconto) ficam numa nota só, a de maior valor.
-- Os lançamentos delas levam o mesmo grupo_id (0162), que a conciliação
-- bancária já trata como um pagamento só.
--
-- As contas são feitas aqui, e não na tela, para entrar tudo ou nada.
-- Pode rodar duas vezes.

alter table public.notas_fiscais add column if not exists boleto_grupo uuid;

comment on column public.notas_fiscais.boleto_grupo is
  'Notas pagas pelo mesmo boleto têm o mesmo valor aqui; valor_boleto é a parte desta nota.';

create index if not exists notas_fiscais_boleto_grupo
  on public.notas_fiscais (boleto_grupo) where boleto_grupo is not null;

-- Junta as notas num boleto só, de valor p_total. Nota que já estava em outro
-- boleto junto traz as companheiras. Chamar de novo refaz a conta (é assim que
-- se muda o valor de um boleto já junto).
create or replace function public.juntar_boleto(p_notas uuid[], p_total numeric, p_vencimento date default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_emp     uuid := public.empresa_atual();
  v_total   numeric := round(p_total, 2);
  v_ids     uuid[];
  v_maior   uuid;
  v_soma    numeric;
  v_custas  numeric;
  v_grupo   uuid;
  v_venc    date;
  v_pago    record;
  v_cat     uuid;
  v_nota    record;
  v_base    record;
  v_itens   numeric;
  v_ajuste  numeric;
  v_manter  uuid;
  v_viraram int := 0;
begin
  if v_emp is null or not (public.tem_permissao('notas') or public.tem_permissao('contas')) then
    return jsonb_build_object('ok', false, 'erro', 'Você não tem permissão para mexer no boleto das notas.');
  end if;
  if v_total is null or v_total <= 0 then
    return jsonb_build_object('ok', false, 'erro', 'Informe o valor do boleto.');
  end if;

  -- Trava as notas: duas pessoas juntando ao mesmo tempo esperam a vez.
  perform 1 from notas_fiscais n
    where n.empresa_id = v_emp
      and (n.id = any (p_notas)
           or n.boleto_grupo in (select x.boleto_grupo from notas_fiscais x
                                  where x.empresa_id = v_emp and x.id = any (p_notas) and x.boleto_grupo is not null))
    order by n.id
    for update;

  select array_agg(n.id), sum(n.valor) into v_ids, v_soma
    from notas_fiscais n
   where n.empresa_id = v_emp
     and coalesce(n.situacao, '') <> 'cancelada'
     and (n.id = any (p_notas)
          or n.boleto_grupo in (select x.boleto_grupo from notas_fiscais x
                                 where x.empresa_id = v_emp and x.id = any (p_notas) and x.boleto_grupo is not null));

  if coalesce(array_length(v_ids, 1), 0) < 2 then
    return jsonb_build_object('ok', false, 'erro', 'Escolha pelo menos duas notas que não estejam canceladas.');
  end if;

  if (select count(distinct n.fornecedor_id) <> 1 or bool_or(n.fornecedor_id is null) from notas_fiscais n where n.id = any (v_ids))
     and (select count(distinct left(n.emit_cnpj, 8)) <> 1 or bool_or(n.emit_cnpj is null) from notas_fiscais n where n.id = any (v_ids)) then
    return jsonb_build_object('ok', false, 'erro', 'As notas são de fornecedores diferentes.');
  end if;

  -- Parcelada = vários boletos da mesma nota: não dá para saber qual deles é este.
  if exists (select 1 from lancamentos l where l.nota_id = any (v_ids) and l.empresa_id = v_emp
              group by l.nota_id having count(distinct coalesce(l.vencimento, '1900-01-01')) > 1)
     or exists (select 1 from nota_parcelas p where p.nota_id = any (v_ids)
                 and not exists (select 1 from lancamentos l where l.nota_id = p.nota_id)
                 group by p.nota_id having count(*) > 1) then
    return jsonb_build_object('ok', false, 'erro', 'Uma das notas é parcelada. Só dá para juntar nota de um boleto só.');
  end if;

  -- Cada nota já casada com um pagamento do banco: foram boletos separados.
  if (select count(distinct l.nota_id) from transacoes_banco t join lancamentos l on l.id = t.lancamento_id
       where l.nota_id = any (v_ids) and l.empresa_id = v_emp) > 1 then
    return jsonb_build_object('ok', false, 'erro', 'Cada nota já está conciliada com um pagamento diferente do banco, então foram boletos separados.');
  end if;

  select n.id into v_maior from notas_fiscais n where n.id = any (v_ids) order by n.valor desc, n.id limit 1;
  v_soma   := round(v_soma, 2);
  v_custas := v_total - v_soma;
  if (select n.valor + v_custas from notas_fiscais n where n.id = v_maior) <= 0 then
    return jsonb_build_object('ok', false, 'erro', 'O valor do boleto é bem menor que a soma das notas. Confira o valor.');
  end if;

  v_grupo := coalesce((select n.boleto_grupo from notas_fiscais n where n.id = any (v_ids) and n.boleto_grupo is not null limit 1), gen_random_uuid());

  -- Uma das notas já paga = o boleto foi pago, e com ele as outras.
  select l.pago_em, l.banco, l.forma_pagamento, l.vencimento into v_pago
    from lancamentos l where l.nota_id = any (v_ids) and l.empresa_id = v_emp and l.pago
   order by exists (select 1 from transacoes_banco t where t.lancamento_id = l.id) desc, l.pago_em limit 1;

  v_venc := coalesce(p_vencimento, v_pago.vencimento, (select min(n.vencimento) from notas_fiscais n where n.id = any (v_ids)));

  update notas_fiscais n
     set boleto_grupo = v_grupo,
         vencimento   = coalesce(v_venc, n.vencimento),
         valor_boleto = round(n.valor, 2) + case when n.id = v_maior then v_custas else 0 end
   where n.id = any (v_ids);

  select c.id into v_cat from dre_categorias c
   where c.empresa_id = v_emp and c.tipo = 'financeira'
   order by (c.nome = 'Despesas Bancárias') desc, c.nome limit 1;

  if v_pago.pago_em is not null then
    update lancamentos l
       set pago = true, pago_em = v_pago.pago_em,
           banco = coalesce(l.banco, v_pago.banco),
           forma_pagamento = coalesce(l.forma_pagamento, v_pago.forma_pagamento)
     where l.nota_id = any (v_ids) and l.empresa_id = v_emp and not l.pago;
    get diagnostics v_viraram = row_count;
  end if;

  update lancamentos l set grupo_id = v_grupo, vencimento = coalesce(v_venc, l.vencimento)
   where l.nota_id = any (v_ids) and l.empresa_id = v_emp;

  -- O que passa (ou falta) da mercadoria em cada nota já lançada.
  for v_nota in select n.id, n.valor_boleto from notas_fiscais n where n.id = any (v_ids) loop
    select l.* into v_base from lancamentos l
     where l.nota_id = v_nota.id and l.empresa_id = v_emp and not coalesce(l.ajuste, false)
     order by l.valor desc, l.id limit 1;
    continue when not found;

    select coalesce(sum(l.valor), 0) into v_itens from lancamentos l
     where l.nota_id = v_nota.id and l.empresa_id = v_emp and not coalesce(l.ajuste, false);
    v_ajuste := round(v_nota.valor_boleto - v_itens, 2);

    v_manter := null;
    if abs(v_ajuste) >= 0.01 then
      select l.id into v_manter from lancamentos l
       where l.nota_id = v_nota.id and l.empresa_id = v_emp and l.ajuste order by l.criado_em, l.id limit 1;
    end if;

    -- A conciliação aponta para um lançamento só: se for um que vai sair, passa para a mercadoria.
    update transacoes_banco t set lancamento_id = v_base.id
     where t.empresa_id = v_emp and t.lancamento_id in (
       select l.id from lancamentos l where l.nota_id = v_nota.id and l.empresa_id = v_emp and l.ajuste);
    delete from lancamentos l
     where l.nota_id = v_nota.id and l.empresa_id = v_emp and l.ajuste and l.id is distinct from v_manter;

    if v_manter is not null then
      update lancamentos l
         set valor = v_ajuste,
             descricao = coalesce(v_base.descricao, 'Boleto') || case when v_ajuste >= 0 then ' — custas do boleto' else ' — desconto no boleto' end
       where l.id = v_manter;
    elsif abs(v_ajuste) >= 0.01 then
      insert into lancamentos (empresa_id, data, categoria_id, valor, descricao, fornecedor_id, origem, nota_id,
                               lancamento_em, vencimento, pago, pago_em, banco, forma_pagamento, ajuste, grupo_id)
      values (v_emp, v_base.data, v_cat, v_ajuste,
              coalesce(v_base.descricao, 'Boleto') || case when v_ajuste >= 0 then ' — custas do boleto' else ' — desconto no boleto' end,
              v_base.fornecedor_id, 'nota', v_nota.id, v_base.lancamento_em, v_base.vencimento, v_base.pago, v_base.pago_em,
              v_base.banco, v_base.forma_pagamento, true, v_grupo);
    end if;
  end loop;

  return jsonb_build_object('ok', true, 'grupo', v_grupo, 'notas', array_length(v_ids, 1),
                            'custas', v_custas, 'viraram_pagas', v_viraram > 0);
end;
$$;

-- Desfaz: cada nota volta a ser uma conta, com a parte dela (as custas ficam na
-- nota em que estavam). Não mexe em pagamento.
create or replace function public.separar_boleto(p_nota uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_emp   uuid := public.empresa_atual();
  v_grupo uuid;
begin
  if v_emp is null or not (public.tem_permissao('notas') or public.tem_permissao('contas')) then
    return jsonb_build_object('ok', false, 'erro', 'Você não tem permissão para mexer no boleto das notas.');
  end if;
  select n.boleto_grupo into v_grupo from notas_fiscais n where n.id = p_nota and n.empresa_id = v_emp;
  if v_grupo is null then
    return jsonb_build_object('ok', false, 'erro', 'Esta nota não está junto com outra. Atualize a tela.');
  end if;
  update lancamentos l set grupo_id = null
   where l.empresa_id = v_emp and l.grupo_id = v_grupo and l.nota_id is not null;
  update notas_fiscais n set boleto_grupo = null where n.empresa_id = v_emp and n.boleto_grupo = v_grupo;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.juntar_boleto(uuid[], numeric, date) from public, anon;
revoke all on function public.separar_boleto(uuid) from public, anon;
grant execute on function public.juntar_boleto(uuid[], numeric, date) to authenticated;
grant execute on function public.separar_boleto(uuid) to authenticated;
