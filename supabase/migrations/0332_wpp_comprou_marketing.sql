-- GATILHO "COMPROU" RESPEITA QUEM NÃO QUER PROMOÇÃO (Rafael, 30/11/2026).
-- O "Comprou" foi ligado com o modelo brasa_obrigado (agradece e pede avaliação
-- no Google), que a Meta classifica como marketing. Então ele passa a seguir a
-- mesma regra dos gatilhos de marketing: não vai pra quem marcou que não quer
-- promoções (aceita_promocoes = false). Quem nunca foi perguntado (null) recebe,
-- e quem respondeu SAIR já não recebia. Resto da função igual à que está no ar.
CREATE OR REPLACE FUNCTION public.wpp_candidatos(p_empresa uuid, p_chave text, p_dias integer, p_intervalo integer)
 RETURNS TABLE(cliente_id uuid, nome text, telefone text, ref text, extra jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_marketing boolean := p_chave in ('comprou', 'inativo', 'em_risco', 'nunca_comprou', 'aniversario', 'carrinho_abandonado');
  v_dias integer := coalesce(p_dias, 0);
begin
  perform public.exigir_logado();
  return query
  with base as (
    -- comprou / primeira compra / cupom / campanha: pedidos entregues nas últimas 24 h
    select d.cliente_id as cid, 'ped:' || d.id as r,
           jsonb_build_object('cupom', substring(coalesce(d.desconto_motivo, '') from 'Cupom ([A-Z0-9]+)')) as ex
      from delivery_pedidos d
      left join cliente_compras(p_empresa) cc on cc.cliente_id = d.cliente_id
     where p_chave in ('comprou', 'primeira_compra', 'cupom', 'campanha')
       and d.empresa_id = p_empresa and d.status = 'entregue' and d.cliente_id is not null
       and d.entregue_em > now() - interval '24 hours'
       and (p_chave <> 'primeira_compra' or cc.n = 1)
       and (p_chave <> 'cupom' or d.desconto_motivo ilike '%Cupom %')
       and (p_chave <> 'campanha' or d.campanha_id is not null)
    union all
    -- balcão com cliente vinculado (comprou / primeira compra)
    select c.cliente_id, 'cmd:' || c.id, '{}'::jsonb
      from pdv_comandas c
      left join cliente_compras(p_empresa) cc on cc.cliente_id = c.cliente_id
     where p_chave in ('comprou', 'primeira_compra')
       and c.empresa_id = p_empresa and c.status = 'fechada' and c.cliente_id is not null
       and c.fechada_em > now() - interval '24 hours'
       and not exists (select 1 from delivery_pedidos d2 where d2.comanda_id = c.id)
       and (p_chave <> 'primeira_compra' or cc.n = 1)
    union all
    -- ganhou cashback (últimas 24 h)
    select m.cliente_id, 'cb:' || m.id,
           jsonb_build_object('valor', m.valor, 'vence', m.expira_em)
      from cashback_mov m
     where p_chave = 'cashback_ganho'
       and m.empresa_id = p_empresa and m.tipo = 'credito' and m.estornado_em is null
       and m.criado_em > now() - interval '24 hours'
    union all
    -- cashback vencendo nos próximos N dias
    select m.cliente_id, 'cbx:' || m.id,
           jsonb_build_object('valor', m.restante, 'vence', m.expira_em)
      from cashback_mov m
     where p_chave = 'cashback_expira'
       and m.empresa_id = p_empresa and m.tipo = 'credito' and m.estornado_em is null
       and m.restante > 0 and m.expira_em > now()
       and m.expira_em <= now() + make_interval(days => greatest(v_dias, 1))
    union all
    -- inativo: última compra passou de N dias (até N+30, pra não acordar quem sumiu há anos)
    select cc.cliente_id, 'inat:' || cc.cliente_id || ':' || cc.ultima::date,
           jsonb_build_object('dias_sem', floor(extract(epoch from now() - cc.ultima) / 86400))
      from cliente_compras(p_empresa) cc
     where p_chave = 'inativo'
       and cc.ultima < now() - make_interval(days => greatest(v_dias, 1))
       and cc.ultima > now() - make_interval(days => greatest(v_dias, 1) + 30)
    union all
    -- em risco: já comprou 3+ vezes e está passando 1,5× do intervalo normal dele
    select cc.cliente_id, 'risco:' || cc.cliente_id || ':' || cc.ultima::date,
           jsonb_build_object('dias_sem', floor(extract(epoch from now() - cc.ultima) / 86400))
      from cliente_compras(p_empresa) cc
     where p_chave = 'em_risco'
       and cc.n >= 3 and cc.intervalo_medio is not null and cc.intervalo_medio > 0
       and now() - cc.ultima > make_interval(secs => (cc.intervalo_medio * 1.5 * 86400)::double precision)
       and now() - cc.ultima < interval '60 days'
    union all
    -- nunca comprou: cadastrou há N dias (até N+30 — a base antiga vai por campanha)
    select cl.id, 'nunca:' || cl.id, '{}'::jsonb
      from clientes cl
     where p_chave = 'nunca_comprou'
       and cl.empresa_id = p_empresa
       and cl.criado_em < now() - make_interval(days => greatest(v_dias, 1))
       and cl.criado_em > now() - make_interval(days => greatest(v_dias, 1) + 30)
       and not exists (select 1 from cliente_compras(p_empresa) cc where cc.cliente_id = cl.id)
    union all
    -- aniversário: no dia (N = 0) ou N dias antes; só quem quis
    select cl.id, 'aniv:' || cl.id || ':' || extract(year from (now() at time zone 'America/Sao_Paulo') + make_interval(days => v_dias))::int,
           jsonb_build_object('aniversario', cl.nascimento)
      from clientes cl
     where p_chave = 'aniversario'
       and cl.empresa_id = p_empresa and cl.aceita_aniversario and cl.nascimento is not null
       and to_char(cl.nascimento, 'MM-DD') = to_char((now() at time zone 'America/Sao_Paulo') + make_interval(days => v_dias), 'MM-DD')
    union all
    -- carrinho abandonado: montou o carrinho com telefone, largou há N minutos
    -- (N = os minutos da vitrine; até 6 h depois) e não fez pedido depois.
    select vc.cliente_id, 'carr:' || vc.cliente_id || ':' || to_char(vc.atualizado_em, 'YYYYMMDDHH24MI'),
           jsonb_build_object('total', vc.total, 'resumo', vc.resumo)
      from vitrine_carrinhos vc
      join vitrine_gatilhos vg on vg.empresa_id = vc.empresa_id and vg.chave = 'abandonado'
     where p_chave = 'carrinho_abandonado'
       and vc.empresa_id = p_empresa and vc.cliente_id is not null and vc.fechado_em is null
       and vc.atualizado_em < now() - make_interval(mins => greatest(coalesce(vg.minutos, 20), 5))
       and vc.atualizado_em > now() - interval '6 hours'
       and not exists (
         select 1 from delivery_pedidos d
          where d.empresa_id = p_empresa and d.cliente_id = vc.cliente_id and d.criado_em > vc.atualizado_em - interval '5 minutes'
       )
  )
  select distinct on (b.r) cl.id, cl.nome, cl.telefone, b.r, b.ex
    from base b
    join clientes cl on cl.id = b.cid
   where cl.ativo
     and cl.wpp_sair_em is null
     and (not v_marketing or coalesce(cl.aceita_promocoes, true))
     and length(regexp_replace(coalesce(cl.telefone, ''), '\D', '', 'g')) between 10 and 13
     and not exists (select 1 from wpp_envios e where e.gatilho = p_chave and e.ref = b.r)
     and not exists (
       select 1 from wpp_envios e
        where e.cliente_id = cl.id and e.gatilho is not null and e.status <> 'pulada' and e.status <> 'falha'
          and e.enviado_em > now() - make_interval(days => greatest(coalesce(p_intervalo, 0), 0))
     );
end;
$function$;

notify pgrst, 'reload schema';
