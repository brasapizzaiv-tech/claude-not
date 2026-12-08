-- iFood: quem está logado só LÊ as lojas da própria empresa.
--
-- A 0349 deixava o logado alterar a própria linha e limitava as colunas por
-- GRANT (só as duas chaves). Mas o scripts/migrate.mjs devolve o GRANT da
-- tabela inteira a cada rodada, então a trava de coluna não se segura: pela
-- API daria pra trocar o merchant_id da própria linha pelo de outra loja.
-- Agora ligar a loja e mexer nas chaves é só pelo servidor (service_role),
-- que confere a empresa e, ao ligar, se a loja autorizou o aplicativo.
drop policy if exists ifood_lojas_chaves on public.ifood_lojas;
drop policy if exists ifood_lojas_da_empresa on public.ifood_lojas;

notify pgrst, 'reload schema';
