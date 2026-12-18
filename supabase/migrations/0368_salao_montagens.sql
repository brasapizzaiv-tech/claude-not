-- 0368 — Montar o salão (pedido do Rafael, 18/12/2026)
--
-- Em Reservas, a equipe arrasta as mesas na planta, junta, vira e põe cada
-- reserva no grupo de mesas. Uma montagem por dia e turno. Os números das
-- mesas também vão para reservas.mesa, que a recepção já lê no celular.
--
-- dados  = posição das mesas, quem está em cada grupo, cadeiras de ponta
--          (formato em src/lib/montar-salao.ts, conferido no servidor)
-- textos = {id da reserva: "36 a 39"} que ESTA montagem escreveu em
--          reservas.mesa; serve para não apagar mesa digitada à mão
-- versao = sobe a cada gravação; quem grava por cima de versão velha é barrado

create table if not exists public.salao_montagens (
  empresa_id     uuid not null default public.empresa_atual() references public.empresas (id),
  data           date not null,
  turno          text not null check (char_length(turno) between 1 and 40),
  dados          jsonb not null check (jsonb_typeof(dados) = 'object'),
  textos         jsonb not null default '{}'::jsonb check (jsonb_typeof(textos) = 'object'),
  versao         int not null default 1,
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid default auth.uid(),
  primary key (empresa_id, data, turno)
);

alter table public.salao_montagens enable row level security;

-- Vê quem cuida das reservas ou da recepção; mexe só quem cuida das reservas.
drop policy if exists salao_montagens_ver on public.salao_montagens;
create policy salao_montagens_ver on public.salao_montagens for select to authenticated
  using (empresa_id = public.empresa_atual() and ((select public.tem_permissao('reservas')) or (select public.tem_permissao('recepcao'))));
drop policy if exists salao_montagens_criar on public.salao_montagens;
create policy salao_montagens_criar on public.salao_montagens for insert to authenticated
  with check (empresa_id = public.empresa_atual() and (select public.tem_permissao('reservas')));
drop policy if exists salao_montagens_mudar on public.salao_montagens;
create policy salao_montagens_mudar on public.salao_montagens for update to authenticated
  using (empresa_id = public.empresa_atual() and (select public.tem_permissao('reservas')))
  with check (empresa_id = public.empresa_atual() and (select public.tem_permissao('reservas')));

revoke all on public.salao_montagens from anon, authenticated;
grant select, insert, update on public.salao_montagens to authenticated;
grant all on public.salao_montagens to service_role;

-- Grava a montagem e a mesa de cada reserva numa vez só. Devolve a versão
-- nova, ou -1 quando outra pessoa gravou no meio do caminho.
create or replace function public.salvar_montagem_salao(
  p_data date, p_turno text, p_versao int, p_dados jsonb, p_textos jsonb
) returns int
language plpgsql
security invoker
set search_path to 'public'
as $$
declare
  v_emp uuid := public.empresa_atual();
  v_versao int;
  v_velhos jsonb;
begin
  if v_emp is null or not public.tem_permissao('reservas') then
    raise exception 'Sem permissão para montar o salão.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('salao:' || v_emp || ':' || p_data || ':' || p_turno, 0));
  select versao, textos into v_versao, v_velhos
    from salao_montagens where empresa_id = v_emp and data = p_data and turno = p_turno;
  if coalesce(v_versao, 0) <> coalesce(p_versao, 0) then
    return -1;
  end if;
  v_velhos := coalesce(v_velhos, '{}'::jsonb);

  insert into salao_montagens (empresa_id, data, turno, dados, textos, versao, atualizado_em, atualizado_por)
  values (v_emp, p_data, p_turno, p_dados, p_textos, 1, now(), auth.uid())
  on conflict (empresa_id, data, turno) do update
    set dados = excluded.dados, textos = excluded.textos, versao = salao_montagens.versao + 1,
        atualizado_em = now(), atualizado_por = auth.uid()
  returning versao into v_versao;

  -- Só mexe na reserva cujo texto MUDOU nesta gravação. Ao tirar da mesa, só
  -- limpa se a mesa ainda é a que a montagem tinha escrito.
  update reservas r
     set mesa = n.novo
    from (
      select k.id, v_velhos ->> k.id as velho, p_textos ->> k.id as novo
        from (select jsonb_object_keys(v_velhos) as id union select jsonb_object_keys(p_textos)) k
    ) n
   where r.empresa_id = v_emp and r.data = p_data and r.turno = p_turno
     and r.id::text = n.id
     and n.velho is distinct from n.novo
     and (n.novo is not null or r.mesa is not distinct from n.velho);

  return v_versao;
end;
$$;

revoke all on function public.salvar_montagem_salao(date, text, int, jsonb, jsonb) from public, anon;
grant execute on function public.salvar_montagem_salao(date, text, int, jsonb, jsonb) to authenticated;

notify pgrst, 'reload schema';
