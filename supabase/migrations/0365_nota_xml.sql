-- Notas de compra: guardar o arquivo XML da nota (16/12/2026).
--
-- Pedido do Rafael: o sistema lia o XML (enviado na tela ou vindo da SEFAZ),
-- guardava fornecedor, itens e valores e jogava o arquivo fora. Não dava para
-- baixar a nota nem ver a nota inteira. Agora o XML fica guardado, um por nota,
-- e a tela da nota ganha "Baixar XML" e "Ver e imprimir a nota".
--
-- Fica numa tabela à parte (e não numa coluna de notas_fiscais) porque as
-- telas leem notas_fiscais com "select *": o arquivo viria junto em toda
-- lista, sem ninguém pedir.
--
-- Vale para as notas que entrarem daqui para frente. As antigas ganham o
-- arquivo quando o mesmo XML chegar de novo (envio na tela ou a busca da SEFAZ
-- "desde o início", que alcança uns 90 dias).
--
-- Pode rodar duas vezes.

create table if not exists public.nota_xml (
  nota_id    uuid primary key references public.notas_fiscais (id) on delete cascade,
  empresa_id uuid not null default public.empresa_atual() references public.empresas (id),
  xml        text not null,
  criado_em  timestamptz not null default now()
);

comment on table public.nota_xml is
  'Arquivo XML da nota de compra (NF-e), como chegou. Um por nota; some junto com a nota.';

create index if not exists nota_xml_empresa_idx on public.nota_xml (empresa_id);

alter table public.nota_xml enable row level security;

-- Quem enxerga a nota enxerga o arquivo dela (a mesma regra de notas_fiscais).
drop policy if exists nota_xml_modulo on public.nota_xml;
create policy nota_xml_modulo on public.nota_xml for all to authenticated
  using (empresa_id = public.empresa_atual() and (
    (select public.tem_permissao('notas')) or (select public.tem_permissao('contas')) or (select public.tem_permissao('conferencia'))))
  with check (empresa_id = public.empresa_atual() and (
    (select public.tem_permissao('notas')) or (select public.tem_permissao('contas')) or (select public.tem_permissao('conferencia'))));

grant select, insert, update, delete on public.nota_xml to authenticated;
grant all on public.nota_xml to service_role;
