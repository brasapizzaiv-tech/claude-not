-- COTAÇÃO: "ÚLTIMA VEZ" LEMBRA TUDO DO ITEM (01/12/2026)
-- Pedido do Rafael: além de preço, embalagem, tamanho (quantidade na caixa),
-- ST e outras marcas (0337), o link também traz a OBSERVAÇÃO e a FOTO que o
-- fornecedor mandou no item da última vez.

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
           'observacao', p2.observacao,
           'foto_url', p2.foto_url,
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

notify pgrst, 'reload schema';
