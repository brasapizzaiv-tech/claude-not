-- Campanha com BOTÃO: resposta automática e lembrete (pedido do Rafael,
-- 13/12/2026: "aproveitar a janela de 24 horas que a Meta dá de graça").
--
-- A regra da Meta: pagar o modelo (R$ 0,32) NÃO abre a janela de 24 h; só a
-- mensagem do CLIENTE abre. Tocar num botão de resposta do modelo ("Quero meu
-- cupom") conta como mensagem dele. Então:
--   1. o modelo da campanha leva um botão de resposta;
--   2. quem toca recebe na hora um texto livre (cupom + link do cardápio);
--   3. quem tocou e não pediu recebe UM lembrete antes de a janela fechar.
-- Os dois textos são da campanha; {nome}, {cupom} e {link} são trocados na hora.

alter table public.wpp_campanhas
  add column if not exists resposta_texto text,     -- texto livre na hora do toque (null = não responde)
  add column if not exists lembrete_texto text,     -- texto livre do lembrete (null = sem lembrete)
  add column if not exists lembrete_horas integer not null default 20;  -- quantas horas depois do toque

alter table public.wpp_campanhas drop constraint if exists wpp_campanhas_lembrete_horas_check;
alter table public.wpp_campanhas add constraint wpp_campanhas_lembrete_horas_check
  check (lembrete_horas between 1 and 23);

alter table public.wpp_envios
  add column if not exists tocou_em    timestamptz,  -- o cliente tocou no botão do modelo
  add column if not exists tocou_botao text,         -- o que estava escrito no botão
  add column if not exists resposta_em timestamptz,  -- a resposta automática saiu
  add column if not exists lembrete_em timestamptz,  -- o lembrete foi tentado (uma vez só)
  add column if not exists lembrete_ok boolean;      -- o lembrete saiu

-- A rotina dos lembretes olha só quem tocou e ainda não teve lembrete.
create index if not exists wpp_envios_lembrete_idx on public.wpp_envios (empresa_id, tocou_em)
  where tocou_em is not null and lembrete_em is null;
