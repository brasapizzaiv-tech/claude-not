-- Vários endereços por cliente (pedido do Rafael, 12/12/2026).
--
-- O cadastro guardava UM endereço: o do último pedido de entrega era gravado
-- por cima do anterior, e quem pede ora em casa, ora no trabalho ficava com o
-- cadastro trocando de um pro outro. Agora cada cliente tem uma lista de
-- endereços de entrega. O endereço do cadastro (clientes.logradouro etc.)
-- continua existindo: é o da nota fiscal e o que as telas antigas leem.
--
-- A lista se enche sozinha: todo pedido de entrega ligado a um cliente guarda
-- (ou atualiza) o endereço dele aqui, pelo gatilho abaixo — vale pro app, pro
-- painel, pro Editar pedido e pro Alterar cliente, sem depender de cada tela.
-- Dois pedidos na mesma rua e número são o MESMO endereço (a "chave" ignora
-- maiúsculas e espaços); complemento, bairro, cidade, CEP e referência ficam
-- com o que veio por último.

create table if not exists public.cliente_enderecos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.empresa_atual() references public.empresas (id),
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  -- Nome que a casa ou o cliente dá: "Casa", "Trabalho". Opcional.
  apelido text check (apelido is null or char_length(btrim(apelido)) between 1 and 30),
  logradouro text not null check (char_length(btrim(logradouro)) between 1 and 160),
  numero text,
  complemento text,
  bairro text,
  municipio text,
  cep text,
  referencia text,
  chave text generated always as (
    lower(regexp_replace(btrim(logradouro), '\s+', ' ', 'g')) || '|' || lower(btrim(coalesce(numero, '')))
  ) stored,
  -- Última vez que um pedido foi pra este endereço (vazio = só cadastrado).
  usado_em timestamptz,
  criado_em timestamptz not null default now()
);

create unique index if not exists cliente_enderecos_chave_idx on public.cliente_enderecos (cliente_id, chave);
create index if not exists cliente_enderecos_empresa_idx on public.cliente_enderecos (empresa_id);

alter table public.cliente_enderecos enable row level security;

-- A mesma regra do cadastro de clientes (0298): quem vende ou fatura.
drop policy if exists cliente_enderecos_modulo on public.cliente_enderecos;
create policy cliente_enderecos_modulo on public.cliente_enderecos for all to authenticated
  using (empresa_id = public.empresa_atual() and ((select public.tem_permissao('salao')) or (select public.tem_permissao('pdv')) or (select public.tem_permissao('delivery')) or (select public.tem_permissao('financeiro'))))
  with check (empresa_id = public.empresa_atual() and ((select public.tem_permissao('salao')) or (select public.tem_permissao('pdv')) or (select public.tem_permissao('delivery')) or (select public.tem_permissao('financeiro'))));

grant select, insert, update, delete on public.cliente_enderecos to authenticated;
grant all on public.cliente_enderecos to service_role;

-- O pedido de entrega ensina o endereço. Nunca derruba o pedido: se der
-- qualquer erro aqui, o pedido segue e o endereço só não entra na lista.
create or replace function public.cliente_enderecos_aprender()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.cliente_id is null or new.tipo is distinct from 'entrega' or new.status = 'cancelado'
     or coalesce(btrim(new.logradouro), '') = '' or coalesce(new.origem, '') = 'ifood' then
    return new;
  end if;
  begin
    insert into public.cliente_enderecos (empresa_id, cliente_id, logradouro, numero, complemento, bairro, municipio, cep, referencia, usado_em)
    select c.empresa_id, c.id, left(btrim(new.logradouro), 160), nullif(btrim(coalesce(new.numero, '')), ''),
           nullif(btrim(coalesce(new.complemento, '')), ''), nullif(btrim(coalesce(new.bairro, '')), ''),
           nullif(btrim(coalesce(new.cidade, '')), ''), nullif(btrim(coalesce(new.cep, '')), ''),
           nullif(btrim(coalesce(new.referencia, '')), ''), now()
      from public.clientes c
     where c.id = new.cliente_id
    on conflict (cliente_id, chave) do update set
      complemento = coalesce(excluded.complemento, public.cliente_enderecos.complemento),
      bairro = coalesce(excluded.bairro, public.cliente_enderecos.bairro),
      municipio = coalesce(excluded.municipio, public.cliente_enderecos.municipio),
      cep = coalesce(excluded.cep, public.cliente_enderecos.cep),
      referencia = coalesce(excluded.referencia, public.cliente_enderecos.referencia),
      usado_em = now();
  exception when others then
    null;
  end;
  return new;
end;
$$;

drop trigger if exists delivery_pedidos_aprende_endereco on public.delivery_pedidos;
create trigger delivery_pedidos_aprende_endereco
  after insert or update of cliente_id, tipo, logradouro, numero, complemento, bairro, cidade, cep, referencia
  on public.delivery_pedidos
  for each row execute function public.cliente_enderecos_aprender();

-- O que já existe: os endereços dos pedidos de entrega de cada cliente (o mais
-- recente de cada rua+número) e o endereço que está no cadastro.
insert into public.cliente_enderecos (empresa_id, cliente_id, logradouro, numero, complemento, bairro, municipio, cep, referencia, usado_em)
select distinct on (p.cliente_id, lower(regexp_replace(btrim(p.logradouro), '\s+', ' ', 'g')), lower(btrim(coalesce(p.numero, ''))))
       c.empresa_id, c.id, left(btrim(p.logradouro), 160), nullif(btrim(coalesce(p.numero, '')), ''),
       nullif(btrim(coalesce(p.complemento, '')), ''), nullif(btrim(coalesce(p.bairro, '')), ''),
       nullif(btrim(coalesce(p.cidade, '')), ''), nullif(btrim(coalesce(p.cep, '')), ''),
       nullif(btrim(coalesce(p.referencia, '')), ''), p.criado_em
  from public.delivery_pedidos p
  join public.clientes c on c.id = p.cliente_id
 where p.tipo = 'entrega' and p.status <> 'cancelado' and coalesce(p.origem, '') <> 'ifood'
   and coalesce(btrim(p.logradouro), '') <> ''
 order by p.cliente_id, lower(regexp_replace(btrim(p.logradouro), '\s+', ' ', 'g')), lower(btrim(coalesce(p.numero, ''))), p.criado_em desc
on conflict (cliente_id, chave) do nothing;

insert into public.cliente_enderecos (empresa_id, cliente_id, logradouro, numero, complemento, bairro, municipio, cep)
select c.empresa_id, c.id, left(btrim(c.logradouro), 160), nullif(btrim(coalesce(c.numero, '')), ''),
       nullif(btrim(coalesce(c.complemento, '')), ''), nullif(btrim(coalesce(c.bairro, '')), ''),
       nullif(btrim(coalesce(c.municipio, '')), ''), nullif(btrim(coalesce(c.cep, '')), '')
  from public.clientes c
 where coalesce(btrim(c.logradouro), '') <> ''
on conflict (cliente_id, chave) do nothing;

-- O cadastro acompanha a lista: o endereço escrito no cadastro (na tela de
-- Clientes, por um pedido ou pela nota avulsa) entra nela também, pra lista
-- nunca ficar sem o endereço que o cadastro mostra. E quando os dados do
-- cliente são apagados (LGPD, anonimizar_cliente da 0299), a lista vai junto —
-- essa parte não engole erro: se não apagar, o "Excluir" inteiro falha.
create or replace function public.cliente_enderecos_do_cadastro()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.nome = 'Cliente removido' and new.ativo = false then
    delete from public.cliente_enderecos where cliente_id = new.id;
    return new;
  end if;
  if coalesce(btrim(new.logradouro), '') = '' then
    return new;
  end if;
  begin
    insert into public.cliente_enderecos (empresa_id, cliente_id, logradouro, numero, complemento, bairro, municipio, cep)
    values (new.empresa_id, new.id, left(btrim(new.logradouro), 160), nullif(btrim(coalesce(new.numero, '')), ''),
            nullif(btrim(coalesce(new.complemento, '')), ''), nullif(btrim(coalesce(new.bairro, '')), ''),
            nullif(btrim(coalesce(new.municipio, '')), ''), nullif(btrim(coalesce(new.cep, '')), ''))
    on conflict (cliente_id, chave) do update set
      complemento = coalesce(excluded.complemento, public.cliente_enderecos.complemento),
      bairro = coalesce(excluded.bairro, public.cliente_enderecos.bairro),
      municipio = coalesce(excluded.municipio, public.cliente_enderecos.municipio),
      cep = coalesce(excluded.cep, public.cliente_enderecos.cep);
  exception when others then
    null;
  end;
  return new;
end;
$$;

drop trigger if exists clientes_endereco_na_lista on public.clientes;
create trigger clientes_endereco_na_lista
  after insert or update of nome, ativo, logradouro, numero, complemento, bairro, municipio, cep
  on public.clientes
  for each row execute function public.cliente_enderecos_do_cadastro();

revoke all on function public.cliente_enderecos_aprender() from public, anon, authenticated;
revoke all on function public.cliente_enderecos_do_cadastro() from public, anon, authenticated;

notify pgrst, 'reload schema';
