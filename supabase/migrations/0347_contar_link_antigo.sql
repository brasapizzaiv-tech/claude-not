-- CONTAGEM: LINK ANTIGO NÃO ACEITA MAIS CONTAGEM (07/12/2026)
-- Aviso do Rafael: o Rodrigo contou Embalagens e Materiais de Limpeza num link
-- antigo que estava no celular (contagem de 19/10, nunca finalizada). O link
-- aceitou e gravou os 78 itens lá dentro; a contagem do dia ficou vazia e
-- parecia que nada tinha sido registrado.
--
-- Regra: um link é ANTIGO quando existe uma contagem criada depois, da mesma
-- empresa, que cobre TODAS as categorias que eram desta pessoa neste link.
-- (Cobrir só uma parte não conta: uma avulsa de uma categoria não derruba o
-- link de quem ainda está contando as outras.)
-- Link antigo não grava. Se a pessoa também está na contagem nova e ela ainda
-- não foi finalizada, a função devolve o link novo dela, e a tela leva pra lá.

create or replace function public.contar_situacao(p_token text)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $function$
  select jsonb_build_object(
    'antiga', n.id is not null,
    'descricao', c.descricao,
    'nova_descricao', n.descricao,
    'nova_token', (
      select l2.token from contagem_links l2
       where n.status <> 'finalizada'
         and l2.contagem_id = n.id and l2.colaborador_id = cl.colaborador_id
    )
  )
  from contagem_links cl
  join contagens c on c.id = cl.contagem_id
  left join lateral (
    select c2.id, c2.descricao, c2.status
      from contagens c2
     where c2.empresa_id is not distinct from c.empresa_id
       and c2.id <> c.id
       and c2.criado_em > c.criado_em
       and exists (
         select 1 from contagem_atribuicoes a1
          where a1.contagem_id = c.id and a1.colaborador_id = cl.colaborador_id
       )
       and not exists (
         select 1 from contagem_atribuicoes a1
          where a1.contagem_id = c.id and a1.colaborador_id = cl.colaborador_id
            and not exists (
              select 1 from contagem_atribuicoes a2
               where a2.contagem_id = c2.id and a2.categoria_id = a1.categoria_id
            )
       )
     order by c2.criado_em desc
     limit 1
  ) n on true
  where cl.token = p_token;
$function$;

revoke all on function public.contar_situacao(text) from public;
grant execute on function public.contar_situacao(text) to anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.contar_salvar(p_token text, p_itens jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_link record;
  v_item jsonb;
  v_count int := 0;
  v_valid uuid[];
  v_pid uuid;
  v_pre boolean;
  v_parc jsonb;
  v_sn boolean;
begin
  select cl.contagem_id, cl.colaborador_id, c.status, c.empresa_id
    into v_link
  from contagem_links cl
  join contagens c on c.id = cl.contagem_id
  where cl.token = p_token;
  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Link inválido.');
  end if;
  if v_link.status = 'finalizada' then
    return jsonb_build_object('ok', false, 'erro', 'Essa contagem já foi finalizada e não aceita mais mudanças. Peça um link novo.');
  end if;
  -- Link de contagem antiga (0347): já existe uma mais nova desses produtos.
  if coalesce((public.contar_situacao(p_token)->>'antiga')::boolean, false) then
    return jsonb_build_object('ok', false, 'antiga', true,
      'erro', 'Este link é de uma contagem antiga e já existe uma mais nova. Abra o link da contagem nova.');
  end if;
  select array_agg(p.id) into v_valid from produtos p where p.ativo and p.empresa_id = v_link.empresa_id;
  for v_item in select * from jsonb_array_elements(p_itens)
  loop
    begin
      v_pid := (v_item->>'produto_id')::uuid;
    exception when others then
      continue;
    end;
    v_pre := coalesce(v_item->>'preenchido', '') = 'true';
    v_parc := case when jsonb_typeof(v_item->'parcelas') = 'array' then v_item->'parcelas' else null end;
    v_sn := case when jsonb_typeof(v_item->'precisa_comprar') = 'boolean' then (v_item->>'precisa_comprar')::boolean else null end;
    if v_pid = any(v_valid)
       and (v_pre
            or coalesce((v_item->>'qtd_estoque')::numeric, 0) > 0
            or coalesce((v_item->>'qtd_pedir')::numeric, 0) > 0) then
      insert into contagem_itens (contagem_id, produto_id, qtd_estoque, qtd_pedir, parcelas, precisa_comprar)
      values (
        v_link.contagem_id,
        v_pid,
        coalesce((v_item->>'qtd_estoque')::numeric, 0),
        coalesce((v_item->>'qtd_pedir')::numeric, 0),
        v_parc,
        v_sn
      )
      on conflict (contagem_id, produto_id)
      do update set qtd_estoque = excluded.qtd_estoque,
                    qtd_pedir = excluded.qtd_pedir,
                    parcelas = excluded.parcelas,
                    precisa_comprar = excluded.precisa_comprar;
      v_count := v_count + 1;
    end if;
  end loop;
  update contagem_links set status = 'preenchida' where token = p_token;
  return jsonb_build_object('ok', true, 'gravados', v_count);
end;
$function$;

-- O app da equipe (/eu) listava em "Você tem contagem para fazer" todo link de
-- contagem não finalizada, inclusive as antigas: foi por ali que a de 19/10
-- continuava aparecendo pro Rodrigo. Contagem antiga sai da lista.
CREATE OR REPLACE FUNCTION public.colaborador_home(p_token text, p_pin text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id uuid; v_nome text; v_pin text;
begin
  select id, nome, pin into v_id, v_nome, v_pin
    from colaboradores where token = p_token and ativo;
  if not found then return null; end if;
  if not public.colab_pin_ok(p_token, p_pin) then
    return jsonb_build_object('erro', 'pin');
  end if;
  return jsonb_build_object(
    'nome', v_nome,
    'contagens', coalesce((
      select jsonb_agg(jsonb_build_object(
        'token', cl.token, 'descricao', c.descricao, 'data', c.data
      ) order by c.criado_em desc)
      from contagem_links cl
      join contagens c on c.id = cl.contagem_id
      where cl.colaborador_id = v_id and c.status <> 'finalizada'
        -- contagem antiga (já existe uma mais nova desses produtos) não é tarefa (0347)
        and not coalesce((public.contar_situacao(cl.token)->>'antiga')::boolean, false)
    ), '[]'::jsonb)
  );
end; $function$;

notify pgrst, 'reload schema';
