-- Sabor "em falta hoje" no app do delivery (pedido do Rafael, 28/11/2026):
-- some do app (montador e combos) até esta hora e volta sozinho (06:00 do dia
-- seguinte). Garçom, rodízio e PDV não mudam. null = à venda.
alter table public.pdv_pizza_sabores add column if not exists em_falta_ate timestamptz;
