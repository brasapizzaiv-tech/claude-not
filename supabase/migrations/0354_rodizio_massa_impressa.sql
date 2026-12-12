-- Massa do rodízio também sai em papel (pedido do Rafael, 12/12/2026).
--
-- Até aqui o rodízio só aparecia na TV e no tablet. A massa passa a sair numa
-- impressora de cozinha: a que tiver a caixinha "Recebe as massas do rodízio"
-- marcada na Estação de impressão. O papel é um item novo da fila
-- (tipo 'rodizio', ref_id = pedidos_rodizio.id).

alter table public.impressoras
  add column if not exists recebe_massas boolean not null default false;

-- Ponto de partida: a impressora que já recebe as pizzas montadas. Só marca
-- se a casa ainda não escolheu nenhuma.
update public.impressoras i
   set recebe_massas = true
 where i.ativo and i.recebe_comandas and i.recebe_pizzas
   and not exists (select 1 from public.impressoras o where o.empresa_id = i.empresa_id and o.recebe_massas);

alter table public.impressao_fila drop constraint if exists impressao_fila_tipo_check;
alter table public.impressao_fila add constraint impressao_fila_tipo_check
  check (tipo in ('etiqueta', 'comanda', 'teste', 'teste_etiqueta', 'marmita', 'nfce', 'fechamento', 'tef', 'vale', 'rodizio'));
