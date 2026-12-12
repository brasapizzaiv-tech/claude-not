-- Dados pessoais da equipe numa tabela própria, com a regra "só quem tem a
-- permissão Colaboradores" escrita no RLS, e a visão colaboradores_dados
-- passando a rodar com a permissão de quem consulta (security_invoker).
--
-- Antes: a visão rodava como dona do banco (security definer) porque a sessão
-- não lê as colunas pessoais na tabela colaboradores (0295); o filtro de
-- empresa + permissão morava só dentro da visão. O Security Advisor da
-- Supabase marca toda visão assim como ERRO.
-- Agora:
--   * colaboradores_pessoal guarda uma cópia das 29 colunas pessoais, uma
--     linha por colaborador, com RLS: empresa da sessão + permissão Colaboradores;
--   * um gatilho na tabela colaboradores mantém a cópia em dia (o código
--     continua gravando onde sempre gravou; nenhuma tela muda);
--   * a visão junta as duas tabelas e roda como quem consulta: quem não tem a
--     permissão não enxerga linha nenhuma, igual a hoje.
-- As colunas pessoais continuam na tabela colaboradores (fora da sessão, como
-- desde a 0295): o servidor ainda lê de lá. Tirar de lá é outra etapa.

-- 1) A tabela, já com os dados de hoje.
create table public.colaboradores_pessoal as
select c.id as colaborador_id, c.empresa_id,
       c.cpf, c.rg, c.pis, c.ctps, c.cnh, c.cnh_categoria, c.cnh_validade, c.nascimento,
       c.cep, c.endereco, c.endereco_numero, c.bairro, c.cidade, c.uf,
       c.telefone, c.telefone_emergencia, c.nome_pai, c.nome_mae, c.genero, c.tipo_sanguineo,
       c.conjuge, c.filhos,
       c.salario_base, c.valor_dia, c.valor_noite, c.valor_free, c.numero_folha,
       c.pix_tipo, c.pix_chave
  from public.colaboradores c;

alter table public.colaboradores_pessoal
  add constraint colaboradores_pessoal_pkey primary key (colaborador_id),
  add constraint colaboradores_pessoal_colaborador_fkey
    foreign key (colaborador_id) references public.colaboradores (id) on delete cascade,
  add constraint colaboradores_pessoal_empresa_fkey
    foreign key (empresa_id) references public.empresas (id),
  alter column empresa_id set not null;

create index colaboradores_pessoal_empresa_idx on public.colaboradores_pessoal (empresa_id);

comment on table public.colaboradores_pessoal is
  'Dados pessoais e de pagamento do colaborador (cópia mantida por gatilho a partir de colaboradores). Só lê quem tem a permissão Colaboradores. SEC-04.';

-- 2) A regra, agora no RLS da tabela de base. Só leitura pra sessão: sem
--    política de escrita, a sessão não grava aqui (quem grava é o gatilho).
alter table public.colaboradores_pessoal enable row level security;

create policy colaboradores_pessoal_leitura on public.colaboradores_pessoal
  for select to authenticated
  using (
    empresa_id = (select public.empresa_atual())
    and (select public.tem_permissao('colaboradores'))
  );

revoke all on public.colaboradores_pessoal from anon, public, authenticated;
grant select on public.colaboradores_pessoal to authenticated;
grant all on public.colaboradores_pessoal to service_role;

-- 3) O gatilho que mantém a cópia em dia. Roda como dono do banco (a sessão
--    não tem política de escrita na tabela nova).
create or replace function privado.colab_pessoal_sincroniza()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.colaboradores_pessoal as p (
    colaborador_id, empresa_id,
    cpf, rg, pis, ctps, cnh, cnh_categoria, cnh_validade, nascimento,
    cep, endereco, endereco_numero, bairro, cidade, uf,
    telefone, telefone_emergencia, nome_pai, nome_mae, genero, tipo_sanguineo,
    conjuge, filhos,
    salario_base, valor_dia, valor_noite, valor_free, numero_folha,
    pix_tipo, pix_chave
  ) values (
    new.id, new.empresa_id,
    new.cpf, new.rg, new.pis, new.ctps, new.cnh, new.cnh_categoria, new.cnh_validade, new.nascimento,
    new.cep, new.endereco, new.endereco_numero, new.bairro, new.cidade, new.uf,
    new.telefone, new.telefone_emergencia, new.nome_pai, new.nome_mae, new.genero, new.tipo_sanguineo,
    new.conjuge, new.filhos,
    new.salario_base, new.valor_dia, new.valor_noite, new.valor_free, new.numero_folha,
    new.pix_tipo, new.pix_chave
  )
  on conflict (colaborador_id) do update set
    empresa_id = excluded.empresa_id,
    cpf = excluded.cpf, rg = excluded.rg, pis = excluded.pis, ctps = excluded.ctps,
    cnh = excluded.cnh, cnh_categoria = excluded.cnh_categoria, cnh_validade = excluded.cnh_validade,
    nascimento = excluded.nascimento,
    cep = excluded.cep, endereco = excluded.endereco, endereco_numero = excluded.endereco_numero,
    bairro = excluded.bairro, cidade = excluded.cidade, uf = excluded.uf,
    telefone = excluded.telefone, telefone_emergencia = excluded.telefone_emergencia,
    nome_pai = excluded.nome_pai, nome_mae = excluded.nome_mae, genero = excluded.genero,
    tipo_sanguineo = excluded.tipo_sanguineo, conjuge = excluded.conjuge, filhos = excluded.filhos,
    salario_base = excluded.salario_base, valor_dia = excluded.valor_dia,
    valor_noite = excluded.valor_noite, valor_free = excluded.valor_free,
    numero_folha = excluded.numero_folha,
    pix_tipo = excluded.pix_tipo, pix_chave = excluded.pix_chave;
  return null;
end;
$$;

revoke all on function privado.colab_pessoal_sincroniza() from public, anon, authenticated;

-- "after insert or update" sem lista de colunas, de propósito: uma lista
-- esquecida numa coluna nova deixaria a cópia velha sem ninguém notar.
create trigger colab_pessoal_sincroniza
  after insert or update on public.colaboradores
  for each row execute function privado.colab_pessoal_sincroniza();

-- 4) A visão: mesmas colunas, mesma ordem, agora com a permissão de quem
--    consulta. (Sem "check option": visão com junção não aceita, e a sessão
--    já não grava por ela.)
drop view public.colaboradores_dados;

create view public.colaboradores_dados
with (security_invoker = on, security_barrier = true) as
select
  c.id, c.nome, c.nome_social, c.whatsapp, c.ativo, c.criado_em, c.empresa_id,
  c.funcao, c.turno, c.vinculo, c.vinculo_noite, c.esporadico, c.bate_ponto,
  c.dias_dia, c.dias_noite, c.recebe_10, c.peso_10,
  p.salario_base, p.valor_dia, p.valor_noite, p.valor_free,
  p.cpf, p.rg, p.pis, p.ctps, p.cnh, p.cnh_categoria, p.cnh_validade,
  p.nascimento, p.cep, p.endereco, p.endereco_numero, p.bairro, p.cidade, p.uf,
  p.telefone, p.telefone_emergencia, p.nome_pai, p.nome_mae, p.genero, p.tipo_sanguineo,
  p.conjuge, p.filhos, c.matricula, p.numero_folha, c.admissao, c.obs_cartao_ponto,
  c.departamento_id, c.cargo_id, c.superior_id, c.motivo_demissao_id,
  c.desligado_em, c.desligado_motivo,
  p.pix_tipo, p.pix_chave
from public.colaboradores c
join public.colaboradores_pessoal p on p.colaborador_id = c.id
-- O RLS das duas tabelas já faz este filtro pra sessão. Fica repetido aqui pra
-- o servidor (que ignora RLS) continuar como hoje: sem linha nenhuma por esta
-- visão, em vez de passar a ver a equipe de todas as empresas.
where c.empresa_id = public.empresa_atual()
  and public.tem_permissao('colaboradores');

comment on view public.colaboradores_dados is
  'Ficha completa do colaborador (menos token/PIN/código). Roda com a permissão de quem consulta: as colunas pessoais vêm de colaboradores_pessoal, que só mostra linha pra quem tem a permissão Colaboradores. SEC-04.';

revoke all on public.colaboradores_dados from anon, public, authenticated;
grant select on public.colaboradores_dados to authenticated;
grant select on public.colaboradores_dados to service_role;

notify pgrst, 'reload schema';
