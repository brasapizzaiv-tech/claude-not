-- Observação e ATENÇÃO da mesa (05/12/2026, tela "Saída do rodízio").
--
-- obs_mesa: o garçom escreve no app dele ("mesa vegetariana", "alergia a
--   camarão", "aniversário") e a TV da saída mostra no mapa do salão.
-- atencao_mesa: reclamação — quem passa nas mesas perguntando se está tudo
--   certo anota ("pouca pizza", "não veio a pizza tal") e a mesa fica em
--   vermelho na TV até alguém tirar. atencao_mesa_em = quando foi posta.
--
-- Moram na COMANDA: saem do mapa sozinhas quando a comanda é quitada, e
-- acompanham a comanda se ela trocar de mesa.
alter table public.pdv_comandas
  add column if not exists obs_mesa text,
  add column if not exists atencao_mesa text,
  add column if not exists atencao_mesa_em timestamptz;

-- A numeração das mesas do Brasa PULA O 13 (src/lib/mesas.ts): as 46 mesas vão
-- de 1 a 47. Vale só pra casa que hoje tem 46 mesas (o Brasa); as outras
-- continuam sem pular nada. O último grupo do painel inicial ganha a mesa 47.
insert into public.pdv_config (empresa_id, chave, valor)
select empresa_id, 'mesas_puladas', '13' from public.pdv_config
 where chave = 'qtd_mesas' and valor = '46'
on conflict (empresa_id, chave) do nothing;

update public.pdv_config
   set valor = '[{"nome":"Salão","de":1,"ate":30},{"nome":"Deck","de":31,"ate":47}]'
 where chave = 'mesa_grupos'
   and valor = '[{"nome":"Salão","de":1,"ate":30},{"nome":"Deck","de":31,"ate":46}]';

notify pgrst, 'reload schema';
