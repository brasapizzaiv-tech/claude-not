-- 0369 — Reforma tributária: onde guardar (pedido do Rafael, 18/12/2026)
--
-- Só cria lugar para os dados. A calculadora da Receita nasce DESLIGADA e nada
-- muda na emissão de NFC-e/NF-e: nenhum código de emissão lê o que está aqui.
-- Nenhum cClassTrib é preenchido nem alterado (espera o contador).

-- ---------- 1. Listas oficiais da Receita ----------
-- CST, cClassTrib, atividades do Simples e municípios, copiados da base da
-- calculadora (conteúdo na 0370). É igual para todas as empresas, por isso não
-- tem empresa_id. Ninguém grava pela tela: só migration.
create table if not exists public.fiscal_tabelas_oficiais (
  lista      text not null check (lista in ('cst_ibscbs', 'cclasstrib', 'cativsn', 'municipio')),
  codigo     text not null check (codigo ~ '^[0-9]{2,7}$'),
  descricao  text not null,
  grupo      text,                 -- cclasstrib: o CST dela; cativsn: o anexo; municipio: a UF
  modelos    text[],               -- em que documento vale ('55' NF-e, '65' NFC-e); null = não se aplica
  inicio     date,
  fim        date,
  versao     text not null,        -- versão da base da Receita (ex.: V0074)
  primary key (lista, codigo)
);
create index if not exists fiscal_tabelas_oficiais_grupo_idx on public.fiscal_tabelas_oficiais (lista, grupo);
alter table public.fiscal_tabelas_oficiais enable row level security;
drop policy if exists fiscal_tabelas_oficiais_ler on public.fiscal_tabelas_oficiais;
create policy fiscal_tabelas_oficiais_ler on public.fiscal_tabelas_oficiais
  for select to authenticated using (true);

-- ---------- 2. Alíquotas efetivas do Simples, mês a mês ----------
-- Do PGDAS-D, lançadas pelo dono ou pelo contador. Uma linha por empresa, mês
-- e anexo. Em porcentagem: 0.75 = 0,75%, com todas as casas (a calculadora usa
-- todas). Alíquota de TESTE nunca entra aqui.
create table if not exists public.simples_aliquotas_efetivas (
  id                     uuid primary key default gen_random_uuid(),
  empresa_id             uuid not null default public.empresa_atual() references public.empresas (id),
  mes                    date not null check (extract(day from mes) = 1),
  anexo                  text not null check (anexo in ('I', 'II', 'III', 'IV', 'V')),
  p_cbs                  numeric not null check (p_cbs between 0 and 100),
  p_ibs                  numeric check (p_ibs between 0 and 100),   -- vazio só com impedimento do sublimite
  -- Só para serviço com ISS (anexos III, IV e V): o par sem redistribuir o ISS.
  p_cbs_sem_redist_iss   numeric check (p_cbs_sem_redist_iss between 0 and 100),
  p_ibs_sem_redist_iss   numeric check (p_ibs_sem_redist_iss between 0 and 100),
  fator_r                boolean,  -- true = 28% ou mais (só conta para a atividade 09)
  impedimento_sublimite  boolean not null default false,
  origem                 text not null default 'pgdas' check (origem in ('pgdas', 'contador')),
  obs                    text,
  informado_por          uuid default auth.uid(),
  informado_em           timestamptz not null default now(),
  unique (empresa_id, mes, anexo),
  check (p_ibs is not null or impedimento_sublimite)
);
alter table public.simples_aliquotas_efetivas enable row level security;
drop policy if exists simples_aliquotas_dono on public.simples_aliquotas_efetivas;
create policy simples_aliquotas_dono on public.simples_aliquotas_efetivas for all to authenticated
  using (empresa_id = public.empresa_atual() and (select public.sou_dono()))
  with check (empresa_id = public.empresa_atual() and (select public.sou_dono()));

-- ---------- 3. Cada cálculo feito pela calculadora ----------
-- O que entrou, o que saiu e com que versão: é a prova de como a nota foi
-- calculada. O dono lê; ninguém grava, muda ou apaga pela tela (só o servidor).
create table if not exists public.tributos_calculos (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresas (id),
  criado_em     timestamptz not null default now(),
  criado_por    uuid,
  teste         boolean not null default false,   -- true = botão "Testar cálculo"
  calculadora   text not null check (calculadora in ('simples', 'regular')),
  versao_app    text,                             -- cabeçalho X-CALC-APP-VERSION
  versao_base   text,                             -- cabeçalho X-CALC-DB-VERSION
  ref           text,                             -- ref da nota na Focus
  perfil_id     uuid references public.perfis_fiscais (id) on delete set null,
  entrada       jsonb not null,
  saida         jsonb,
  cbs_total     numeric(12,2),
  ibs_total     numeric(12,2),
  situacao      text not null check (situacao in ('ok', 'parcial', 'erro')),
  erro          text
);
create index if not exists tributos_calculos_empresa_idx on public.tributos_calculos (empresa_id, criado_em desc);
create index if not exists tributos_calculos_perfil_idx on public.tributos_calculos (perfil_id) where perfil_id is not null;
alter table public.tributos_calculos enable row level security;
drop policy if exists tributos_calculos_ler on public.tributos_calculos;
create policy tributos_calculos_ler on public.tributos_calculos for select to authenticated
  using (empresa_id = public.empresa_atual() and (select public.sou_dono()));

-- ---------- 4. A nota aponta para o cálculo dela ----------
-- Ficam vazios em toda nota enquanto a calculadora estiver desligada.
alter table public.nfce_emitidas
  add column if not exists calculo_id uuid references public.tributos_calculos (id) on delete set null,
  add column if not exists cbs_total  numeric(12,2),
  add column if not exists ibs_total  numeric(12,2);
create index if not exists nfce_emitidas_calculo_idx on public.nfce_emitidas (calculo_id) where calculo_id is not null;

-- ---------- 5. Perfis fiscais: atividade do Simples ----------
-- 01 = revenda / venda de mercadoria (Anexo I). Os percentuais digitados
-- (is_aliquota, ibs_uf_aliquota, ibs_mun_aliquota, cbs_aliquota) saem da tela,
-- mas continuam no banco com o valor que têm.
alter table public.perfis_fiscais
  add column if not exists c_ativ_sn text not null default '01' check (c_ativ_sn ~ '^[0-9]{2}$');

-- ---------- 6. Configuração fiscal ----------
-- calculadora_modo: 'desligada' | 'so_calcula' | 'calcula_e_manda'
-- ibscbs_apuracao : vazio até o contador responder | 'das' | 'regular'
insert into public.config_fiscal (empresa_id, chave, valor)
select e.id, v.chave, v.valor
  from public.empresas e
 cross join (values ('calculadora_modo', 'desligada'), ('ibscbs_apuracao', '')) as v (chave, valor)
on conflict (empresa_id, chave) do nothing;

alter table public.config_fiscal drop constraint if exists config_fiscal_reforma_valores;
alter table public.config_fiscal add constraint config_fiscal_reforma_valores check (
  (chave <> 'calculadora_modo' or (valor is not null and valor in ('desligada', 'so_calcula', 'calcula_e_manda')))
  and (chave <> 'ibscbs_apuracao' or coalesce(valor, '') in ('', 'das', 'regular'))
);

-- ---------- Permissões ----------
revoke all on public.fiscal_tabelas_oficiais, public.simples_aliquotas_efetivas, public.tributos_calculos from anon, authenticated;
grant select on public.fiscal_tabelas_oficiais, public.tributos_calculos to authenticated;
grant select, insert, update, delete on public.simples_aliquotas_efetivas to authenticated;
grant all on public.fiscal_tabelas_oficiais, public.simples_aliquotas_efetivas, public.tributos_calculos to service_role;

notify pgrst, 'reload schema';
