-- Prato do cardápio do dia que NÃO entra no bloco Cardápio do dia da TV nem no site
-- (01/12/2026, pedido do Rafael): coisa feita só pra marmita do dia
-- ("Massa penne", "Bife de frango", "Aipim cozido") continua indo pras
-- marmitas (delivery e Kern), mas não entra na lista do buffet. Marmitas Kern
-- e saladas da TV não mudam. Vazio = tudo aparece.
alter table public.cardapio_dia add column if not exists fora_do_buffet text[] not null default '{}';
notify pgrst, 'reload schema';
