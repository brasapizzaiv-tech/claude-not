-- "Reservas e folgas" no app da equipe (pedido do Rafael, 03/12/2026): quem
-- tem esta caixinha no cadastro vê no app /eu, para os próximos 15 dias,
-- quantas reservas tem por dia e turno e quem está de folga (aprovadas).
-- Só leitura; a conferência é no servidor (src/app/eu/[token]/agenda).
alter table public.colaboradores
  add column if not exists ve_agenda boolean not null default false;

notify pgrst, 'reload schema';
