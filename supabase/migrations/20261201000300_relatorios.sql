-- Sistema completo · fase 3: indicadores e relatórios.
-- Os KPIs e relatórios são calculados pela API (supabase/functions/_shared/metricas.ts) sobre as
-- linhas do período. Aqui ficam os relatórios personalizados salvos e os índices por período.

create table tickets.relatorios_personalizados (
  id            uuid primary key default gen_random_uuid(),
  conta_id      uuid not null references tickets.contas (id),
  nome          text not null check (length(nome) between 1 and 100),
  fonte         text not null check (fonte in ('chamados', 'chats', 'avaliacoes')),
  agrupar_por   text not null,
  metrica       text not null,
  periodo_dias  integer not null check (periodo_dias between 1 and 90),
  visualizacao  text not null default 'grafico' check (visualizacao in ('grafico', 'tabela')),
  criado_por    uuid,
  criado_em     timestamptz not null default now(),
  foreign key (conta_id, criado_por) references tickets.usuarios (conta_id, id)
);
create index relatorios_personalizados_conta_idx on tickets.relatorios_personalizados (conta_id, criado_em desc);

-- Leituras por período (criados, resolvidos, escalações, conversas e pausas).
create index tickets_criado_idx on tickets.tickets (conta_id, criado_em);
create index tickets_resolvido_idx on tickets.tickets (conta_id, resolvido_em) where resolvido_em is not null;
create index ticket_eventos_nivel_idx on tickets.ticket_eventos (conta_id, criado_em) where tipo = 'nivel';
create index chats_periodo_idx on tickets.chats (conta_id, entrou_fila_em);
create index pausas_periodo_idx on tickets.pausas (conta_id, inicio);

alter table tickets.relatorios_personalizados enable row level security;
create policy isolamento_conta on tickets.relatorios_personalizados for all to tickets_api
  using (conta_id = tickets.conta_atual()) with check (conta_id = tickets.conta_atual());
grant select, insert, delete on tickets.relatorios_personalizados to tickets_api;
