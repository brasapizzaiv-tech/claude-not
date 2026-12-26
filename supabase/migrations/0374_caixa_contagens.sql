-- Fechamento do caixa às cegas (Etapa 3): cada contagem da gaveta fica registrada,
-- com hora e pessoa, mesmo quando ela conta de novo. Só entra linha: ninguém altera
-- nem apaga pelo sistema (ver também a exceção no fim do scripts/migrate.mjs).
create table if not exists public.pdv_caixa_contagens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.empresa_atual() references public.empresas (id),
  caixa_id uuid not null references public.pdv_caixas (id) on delete cascade,
  contado numeric(12,2) not null,
  esperado numeric(12,2) not null,
  diferenca numeric(12,2) not null,
  notas jsonb,                       -- null = digitou só o total
  contado_por uuid default auth.uid(),
  contado_nome text,
  criado_em timestamptz not null default now()
);
create index if not exists pdv_caixa_contagens_caixa_idx on public.pdv_caixa_contagens (empresa_id, caixa_id, criado_em);
alter table public.pdv_caixa_contagens enable row level security;
create policy pdv_caixa_contagens_le on public.pdv_caixa_contagens for select to authenticated
  using (empresa_id = (select public.empresa_atual()) and (select public.ve_caixa()));
create policy pdv_caixa_contagens_grava on public.pdv_caixa_contagens for insert to authenticated
  with check (empresa_id = (select public.empresa_atual()) and (select public.ve_caixa()));
revoke all on public.pdv_caixa_contagens from anon, authenticated;
grant select, insert on public.pdv_caixa_contagens to authenticated;
grant all on public.pdv_caixa_contagens to service_role;

-- volta: drop table if exists public.pdv_caixa_contagens;
