-- COTAÇÃO: "ÚLTIMA VEZ" NO LINK DO FORNECEDOR (01/12/2026)
-- Pedido do Rafael: o fornecedor digita toda semana o mesmo preço, a mesma
-- embalagem e o mesmo tamanho. Na cotação de 30/11, 256 dos 267 preços eram de
-- itens que ele já tinha cotado antes e 113 vieram com o preço igual.
--
-- Agora cada item do link traz `anterior`: o que ESTE fornecedor mandou na
-- última cotação anterior a esta (preço, embalagem, tamanho, ST e as outras
-- marcas), só com preço maior que zero, disponível e dos últimos 90 dias. A tela mostra "Última vez", o botão
-- "Mesmo preço" e "Repetir os preços da última vez" (o preço nunca entra
-- sozinho: o fornecedor tem que tocar ou digitar).
-- `anterior_condicoes`: pedido mínimo e condição de pagamento da última
-- resposta dele, pra já virem preenchidos.

create index if not exists cotacao_precos_forn_prod_idx
  on public.cotacao_precos (fornecedor_id, produto_id);

-- Peça interna (como a _cotar_extras): só roda chamada por dentro de
-- cotar_fornecedor_dados.
create or replace function public._cotar_anterior(p_cot uuid, p_forn uuid, p_prod uuid)
returns jsonb
language sql
stable
security invoker
set search_path to 'public'
as $function$
  select public.exigir_interno();
  select jsonb_build_object(
           'data', c2.data,
           'preco_unit', p2.preco_unit,
           'embalagem', p2.embalagem,
           'tamanho_embalagem', p2.tamanho_embalagem,
           'st_inclusa', p2.st_inclusa,
           'st_pct', p2.st_pct,
           'extras', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'marca', e.marca, 'preco_unit', e.preco_unit,
                      'embalagem', e.embalagem, 'tamanho_embalagem', e.tamanho_embalagem,
                      'observacao', e.observacao, 'st_inclusa', e.st_inclusa, 'st_pct', e.st_pct
                    ) order by e.criado_em)
               from cotacao_ofertas_extra e
              where e.cotacao_id = p2.cotacao_id and e.fornecedor_id = p_forn
                and e.produto_id = p_prod and e.preco_unit is not null
           ), '[]'::jsonb)
         )
    from cotacao_precos p2
    join cotacoes c2 on c2.id = p2.cotacao_id
    join cotacoes c on c.id = p_cot
   where p2.fornecedor_id = p_forn
     and p2.produto_id = p_prod
     and p2.cotacao_id <> p_cot
     and p2.preco_unit > 0
     and coalesce(p2.disponivel, true)
     and c2.empresa_id is not distinct from c.empresa_id
     and (c2.data, c2.criado_em) < (c.data, c.criado_em)
     and c2.data >= c.data - 90   -- preço de mais de 3 meses não vale sugerir
   order by c2.data desc, c2.criado_em desc
   limit 1;
$function$;

revoke all on function public._cotar_anterior(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public._cotar_anterior(uuid, uuid, uuid) to service_role;

create or replace function public.cotar_fornecedor_dados(p_token text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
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
                 'anterior', public._cotar_anterior(v_cf.cotacao_id, v_cf.fornecedor_id, p.id)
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
                 'anterior', public._cotar_anterior(v_cf.cotacao_id, v_cf.fornecedor_id, p.id)
               ) as item
        from cotacao_itens ci
        join produtos p on p.id = ci.produto_id
        left join cotacao_precos pr
          on pr.cotacao_id = v_cf.cotacao_id and pr.fornecedor_id = v_cf.fornecedor_id
         and pr.produto_id = p.id
        where ci.cotacao_id = v_cf.cotacao_id and ci.qtd > 0
          -- exclusivo NÃO aparece pros outros fornecedores
          and not coalesce(p.exclusivo, false)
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
