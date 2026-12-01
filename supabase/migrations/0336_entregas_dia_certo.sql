-- CONFERÊNCIA DAS ENTREGAS: DIA CERTO POR FORNECEDOR + UMA TELA SÓ (01/12/2026)
-- Pedido do Rafael: a pergunta obrigatória do 0228 virou chata. Todo pedido de
-- segunda era cobrado na terça (dia seguinte), mas a maioria chega na quarta
-- ou quinta; o app perguntava um por um e o pessoal respondia "ainda não
-- chegou" 23 vezes seguidas (01/12, em 14 segundos).
--
-- 1) Dia da entrega aprende com o histórico: sem data remarcada nem prazo na
--    cotação, usa a MEDIANA de dias entre o pedido e o "Chegou" dos últimos 8
--    pedidos conferidos do fornecedor (120 dias, só de 0 a 7 dias). Fornecedor
--    novo (menos de 2) segue o dia seguinte. Domingo passa pra segunda.
-- 2) "Ainda não chegou" pergunta de novo no dia seguinte (era 2 h).
-- 3) colaboradores.cobra_entregas: quem faz contagem mas não precisa ser
--    cobrado pela tela (o dono). Continua vendo e conferindo a lista.

alter table public.colaboradores add column if not exists cobra_entregas boolean not null default true;

create index if not exists pedidos_fornecedor_conf_idx
  on public.pedidos (fornecedor_id, data desc) where conf_colab_em is not null;

create or replace function public.fornecedor_dias_entrega(p_fornecedor uuid) returns int
language sql stable set search_path = public as $$
  select greatest(1, percentile_disc(0.5) within group (order by t.lag))::int
  from (
    select ((p.conf_colab_em at time zone 'America/Sao_Paulo')::date - p.data) as lag
      from pedidos p
     where p.fornecedor_id = p_fornecedor
       and p.conf_colab_em is not null
       and p.data >= current_date - 120
       and ((p.conf_colab_em at time zone 'America/Sao_Paulo')::date - p.data) between 0 and 7
     order by p.data desc
     limit 8
  ) t
  having count(*) >= 2;
$$;
grant execute on function public.fornecedor_dias_entrega(uuid) to authenticated, service_role;

create or replace function public.pedido_dia_entrega(p public.pedidos) returns date
language sql stable set search_path = public as $$
  select coalesce(
    p.entrega_prevista,
    (select cf.prazo_entrega from cotacao_fornecedores cf
      where cf.cotacao_id = p.cotacao_id and cf.fornecedor_id = p.fornecedor_id limit 1),
    (select x.d + case when extract(isodow from x.d) = 7 then 1 else 0 end
       from (select p.data + coalesce(public.fornecedor_dias_entrega(p.fornecedor_id), 1) as d) x)
  );
$$;

create or replace function public.colaborador_responder_entrega(p_token text, p_pin text, p_pedido_id uuid, p_resposta text, p_obs text default null::text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare c record;
begin
  select * into c from public._colab_conferente(p_token, p_pin);
  if c.v_erro is not null then return c.v_erro; end if;
  if p_resposta = 'adiar' then
    -- Pergunta de novo amanhã (meia-noite de Brasília).
    update pedidos
       set adiado_ate = ((now() at time zone 'America/Sao_Paulo')::date + 1)::timestamp at time zone 'America/Sao_Paulo'
     where id = p_pedido_id and empresa_id = c.v_empresa and conf_colab_em is null and status <> 'conferido';
  elsif p_resposta = 'nao_veio' then
    update pedidos set nao_veio_em = now(), nao_veio_por = c.v_nome,
           nao_veio_obs = nullif(left(trim(coalesce(p_obs, '')), 300), ''), adiado_ate = null
     where id = p_pedido_id and empresa_id = c.v_empresa and conf_colab_em is null and status <> 'conferido';
  else
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object('ok', true);
end; $function$;

notify pgrst, 'reload schema';
