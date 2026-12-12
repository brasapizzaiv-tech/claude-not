-- Campanha do WhatsApp com teto: "parar depois de N mensagens" (pedido do
-- Rafael, 12/12/2026). A Meta subiu o limite do número pra 2.000 por dia e ele
-- quis mandar a campanha "volta" só pra 500 pessoas, não pras 1.436 da lista.
--
-- Conta como mensagem tudo o que saiu (enviada, entregue, lida e também a que
-- falhou). Ao chegar no teto, quem sobrou na fila fica "pulada" com o erro
-- 'Guardada: passou do teto da campanha' e volta pra fila se o teto subir.

alter table public.wpp_campanhas
  add column if not exists max_envios integer;

alter table public.wpp_campanhas drop constraint if exists wpp_campanhas_max_envios_check;
alter table public.wpp_campanhas add constraint wpp_campanhas_max_envios_check
  check (max_envios is null or max_envios > 0);
