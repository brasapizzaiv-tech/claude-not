-- COTAÇÃO: "COMPRAMOS DE OUTRO POR TANTO" NO LINK DO FORNECEDOR (07/12/2026)
-- Pedido do Rafael: quando o item NÃO foi comprado deste fornecedor na última
-- vez, ele vê por quanto a gente comprou ("pra criar uma competição: ele pagou
-- menos, deixa eu ver se consigo fazer menos").
--
-- Cada item do link (os dele e os "outros") ganha `comprado`: a última compra
-- do produto antes desta cotação (item de pedido com preço, até 90 dias),
-- com a embalagem e o tamanho em que o vencedor cotou. Vem vazio quando a
-- última compra foi DESTE fornecedor ou quando não há compra com preço.
-- O nome do outro fornecedor NÃO vai pro link: só o preço e a data.

-- Peça interna (como a _cotar_anterior): só roda chamada por dentro de
-- cotar_fornecedor_dados.
create or replace function public._cotar_ultima_compra(p_cot uuid, p_forn uuid, p_prod uuid)
returns jsonb
language sql
stable
security invoker
set search_path to 'public'
as $function$
  select public.exigir_interno();
  select case when u.fornecedor_id = p_forn then null else jsonb_build_object(
           'data', u.data,
           'preco_unit', u.preco_unit,
           'embalagem', u.embalagem,
           'tamanho_embalagem', u.tamanho_embalagem,
           'st_inclusa', u.st_inclusa,
           'st_pct', u.st_pct
         ) end
    from (
      select pe.fornecedor_id, c2.data, pi.preco_unit,
             coalesce(ex.embalagem, cp.embalagem) as embalagem,
             coalesce(ex.tamanho_embalagem, cp.tamanho_embalagem) as tamanho_embalagem,
             coalesce(ex.st_inclusa, cp.st_inclusa) as st_inclusa,
             coalesce(ex.st_pct, cp.st_pct) as st_pct
        from pedido_itens pi
        join pedidos pe on pe.id = pi.pedido_id
        join cotacoes c2 on c2.id = pe.cotacao_id
        join cotacoes c on c.id = p_cot
        -- embalagem em que o vencedor cotou (o preço do pedido é o da cotação)
        left join cotacao_precos cp
          on cp.cotacao_id = pe.cotacao_id and cp.fornecedor_id = pe.fornecedor_id
         and cp.produto_id = pi.produto_id
        -- se a escolha foi outra marca do mesmo fornecedor, vale a embalagem dela
        left join lateral (
          select e.embalagem, e.tamanho_embalagem, e.st_inclusa, e.st_pct
            from cotacao_ofertas_extra e
           where pi.marca is not null and e.marca = pi.marca
             and e.cotacao_id = pe.cotacao_id and e.fornecedor_id = pe.fornecedor_id
             and e.produto_id = pi.produto_id
           limit 1
        ) ex on true
       where pi.produto_id = p_prod
         and pi.preco_unit > 0
         and pi.qtd > 0
         and pe.nao_veio_em is null
         and pe.cotacao_id <> p_cot
         and c2.empresa_id is not distinct from c.empresa_id
         and (c2.data, c2.criado_em) < (c.data, c.criado_em)
         and c2.data >= c.data - 90   -- compra de mais de 3 meses não vale mostrar
       order by c2.data desc, c2.criado_em desc, pi.preco_unit asc
       limit 1
    ) u;
$function$;

revoke all on function public._cotar_ultima_compra(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public._cotar_ultima_compra(uuid, uuid, uuid) to service_role;

CREATE OR REPLACE FUNCTION public.cotar_fornecedor_dados(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_cf record;
  v_result jsonb;
begin
  select cf.cotacao_id, cf.fornecedor_id, cf.prazo_entrega, cf.pedido_minimo,
         cf.condicao_pagamento, cf.observacao, cf.promocao_texto, cf.promocao_foto
    into v_cf
  from cotacao_fornecedores cf
  where cf.token = p_token;

  if not found then
    return null;
  end if;

  select jsonb_build_object(
    'cotacao', (
      select jsonb_build_object('id', c.id, 'descricao', c.descricao,
                                'prazo', c.prazo, 'status', c.status)
      from cotacoes c where c.id = v_cf.cotacao_id
    ),
    'fornecedor', (select nome from fornecedores where id = v_cf.fornecedor_id),
    'prazo_entrega', v_cf.prazo_entrega,
    'pedido_minimo', v_cf.pedido_minimo,
    'condicao_pagamento', v_cf.condicao_pagamento,
    'observacao', v_cf.observacao,
    'promocao_texto', v_cf.promocao_texto,
    'promocao_foto', v_cf.promocao_foto,
    -- Condições da última resposta dele (0337).
    'anterior_condicoes', (
      select jsonb_build_object('pedido_minimo', cf2.pedido_minimo,
                                'condicao_pagamento', cf2.condicao_pagamento)
        from cotacao_fornecedores cf2
        join cotacoes c2 on c2.id = cf2.cotacao_id
        join cotacoes c on c.id = v_cf.cotacao_id
       where cf2.fornecedor_id = v_cf.fornecedor_id
         and cf2.cotacao_id <> v_cf.cotacao_id
         and cf2.status = 'respondido'
         and (c2.data, c2.criado_em) < (c.data, c.criado_em)
       order by c2.data desc, c2.criado_em desc
       limit 1
    ),
    'produtos', coalesce((
      select jsonb_agg(item order by nome) from (
        select p.nome as nome, jsonb_build_object(
                 'produto_id', p.id, 'nome', p.nome, 'unidade', p.unidade,
                 'marca', p.marca, 'qtd', ci.qtd,
                 'preco_unit', pr.preco_unit,
                 'disponivel', coalesce(pr.disponivel, true),
                 'foto_url', pr.foto_url,
                 'embalagem', pr.embalagem,
                 'tamanho_embalagem', pr.tamanho_embalagem,
                 'observacao', pr.observacao,
                 'tem_st', p.tem_st, 'st_pct_padrao', p.st_pct_padrao,
                 'st_inclusa', pr.st_inclusa, 'st_pct', pr.st_pct,
                 'extras', public._cotar_extras(v_cf.cotacao_id, v_cf.fornecedor_id, p.id),
                 'anterior', public._cotar_anterior(v_cf.cotacao_id, v_cf.fornecedor_id, p.id),
                 'comprado', public._cotar_ultima_compra(v_cf.cotacao_id, v_cf.fornecedor_id, p.id)
               ) as item
        from cotacao_itens ci
        join produtos p on p.id = ci.produto_id
        join fornecedor_produto fp
          on fp.produto_id = p.id and fp.fornecedor_id = v_cf.fornecedor_id
        left join cotacao_precos pr
          on pr.cotacao_id = v_cf.cotacao_id and pr.fornecedor_id = v_cf.fornecedor_id
         and pr.produto_id = p.id
        where ci.cotacao_id = v_cf.cotacao_id and ci.qtd > 0
      ) t
    ), '[]'::jsonb),
    'outros', coalesce((
      select jsonb_agg(item order by nome) from (
        select p.nome as nome, jsonb_build_object(
                 'produto_id', p.id, 'nome', p.nome, 'unidade', p.unidade,
                 'marca', p.marca, 'qtd', ci.qtd,
                 'preco_unit', pr.preco_unit,
                 'disponivel', coalesce(pr.disponivel, true),
                 'foto_url', pr.foto_url,
                 'embalagem', pr.embalagem,
                 'tamanho_embalagem', pr.tamanho_embalagem,
                 'observacao', pr.observacao,
                 'tem_st', p.tem_st, 'st_pct_padrao', p.st_pct_padrao,
                 'st_inclusa', pr.st_inclusa, 'st_pct', pr.st_pct,
                 'extras', public._cotar_extras(v_cf.cotacao_id, v_cf.fornecedor_id, p.id),
                 'anterior', public._cotar_anterior(v_cf.cotacao_id, v_cf.fornecedor_id, p.id),
                 'comprado', public._cotar_ultima_compra(v_cf.cotacao_id, v_cf.fornecedor_id, p.id)
               ) as item
        from cotacao_itens ci
        join produtos p on p.id = ci.produto_id
        left join cotacao_precos pr
          on pr.cotacao_id = v_cf.cotacao_id and pr.fornecedor_id = v_cf.fornecedor_id
         and pr.produto_id = p.id
        where ci.cotacao_id = v_cf.cotacao_id and ci.qtd > 0
          -- exclusivo NÃO aparece pros outros fornecedores
          and not coalesce(p.exclusivo, false)
          -- nem o produto que hoje só tem UM fornecedor (0345): ele já sai no
          -- pedido direto desse fornecedor
          and not public._produto_so_de_outro(p.id, v_cf.fornecedor_id)
          and not exists (
            select 1 from fornecedor_produto fp
            where fp.produto_id = p.id and fp.fornecedor_id = v_cf.fornecedor_id
          )
      ) t
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$function$;

notify pgrst, 'reload schema';
