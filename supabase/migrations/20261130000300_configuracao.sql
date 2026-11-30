-- Etapa 2 · Configuração por conta: calendários, feriados, filas, políticas de SLA,
-- categorias, respostas padrão e configurações gerais.

create table tickets.configuracoes_conta (
  conta_id                uuid primary key references tickets.contas (id),
  -- Decisão pendente 6: encerramento automático em "Aguardando cliente" (dias úteis).
  dias_encerramento_auto  integer not null default 5 check (dias_encerramento_auto > 0),
  -- Decisão pendente 5: prazo de reabertura de "Resolvido" (dias corridos).
  dias_reabertura         integer not null default 7 check (dias_reabertura > 0),
  -- Decisão pendente 15: tamanho máximo de anexo (MB).
  tamanho_max_anexo_mb    integer not null default 20 check (tamanho_max_anexo_mb between 1 and 50),
  mensagem_deflexao       text not null default
    'Você já olhou o nosso tutorial? Você já olhou o nosso FAQ? De toda forma, o nosso time está aqui para te atender.',
  criado_em               timestamptz not null default now(),
  atualizado_em           timestamptz not null default now()
);

create table tickets.calendarios (
  id             uuid primary key default gen_random_uuid(),
  conta_id       uuid not null references tickets.contas (id),
  nome           text not null,
  fuso           text not null default 'America/Sao_Paulo',
  padrao         boolean not null default false,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (conta_id, nome),
  unique (conta_id, id)
);
-- No máximo um calendário padrão por conta.
create unique index calendarios_um_padrao_por_conta
  on tickets.calendarios (conta_id) where padrao;

create table tickets.calendario_turnos (
  id             uuid primary key default gen_random_uuid(),
  conta_id       uuid not null,
  calendario_id  uuid not null,
  -- 0 = domingo ... 6 = sábado (igual a extract(dow)).
  dia_semana     smallint not null check (dia_semana between 0 and 6),
  inicio         time not null,
  fim            time not null,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  check (fim > inicio),
  foreign key (conta_id, calendario_id)
    references tickets.calendarios (conta_id, id) on delete cascade
);
create index calendario_turnos_idx
  on tickets.calendario_turnos (conta_id, calendario_id, dia_semana, inicio);

create table tickets.feriados (
  id                uuid primary key default gen_random_uuid(),
  conta_id          uuid not null,
  calendario_id     uuid not null,
  data              date not null,
  descricao         text not null,
  -- Se verdadeiro, vale todo ano no mesmo dia e mês.
  recorrente_anual  boolean not null default false,
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now(),
  unique (conta_id, calendario_id, data),
  foreign key (conta_id, calendario_id)
    references tickets.calendarios (conta_id, id) on delete cascade
);

create table tickets.filas (
  id             uuid primary key default gen_random_uuid(),
  conta_id       uuid not null references tickets.contas (id),
  nome           text not null,
  nivel          tickets.nivel_suporte not null,
  ativa          boolean not null default true,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (conta_id, nome),
  unique (conta_id, id)
);

create table tickets.fila_membros (
  conta_id       uuid not null,
  fila_id        uuid not null,
  usuario_id     uuid not null,
  ativo          boolean not null default true,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  primary key (fila_id, usuario_id),
  foreign key (conta_id, fila_id) references tickets.filas (conta_id, id) on delete cascade,
  foreign key (conta_id, usuario_id) references tickets.usuarios (conta_id, id)
);
create index fila_membros_usuario_idx on tickets.fila_membros (conta_id, usuario_id);

create table tickets.politicas_sla (
  id                           uuid primary key default gen_random_uuid(),
  conta_id                     uuid not null references tickets.contas (id),
  nivel                        tickets.nivel_suporte not null,
  -- Nulo = vale para todas as prioridades (decisão pendente 7: Urgente sem prazo próprio no MVP).
  prioridade                   tickets.prioridade_ticket,
  prazo_resolucao_min          integer not null check (prazo_resolucao_min > 0),
  -- Decisão pendente 2: prazo de primeira resposta (nulo = sem prazo).
  prazo_primeira_resposta_min  integer check (prazo_primeira_resposta_min > 0),
  -- Decisão pendente 4: percentual do alerta.
  alerta_percentual            integer not null default 80 check (alerta_percentual between 1 and 100),
  calendario_id                uuid not null,
  ativa                        boolean not null default true,
  criado_em                    timestamptz not null default now(),
  atualizado_em                timestamptz not null default now(),
  unique (conta_id, id),
  foreign key (conta_id, calendario_id) references tickets.calendarios (conta_id, id)
);
-- Uma política ativa por (conta, nível, prioridade).
create unique index politicas_sla_ativa_unica
  on tickets.politicas_sla (conta_id, nivel, prioridade) nulls not distinct where ativa;

create table tickets.categorias (
  id                    uuid primary key default gen_random_uuid(),
  conta_id              uuid not null references tickets.contas (id),
  nome                  text not null,
  descricao             text,
  nivel_padrao          tickets.nivel_suporte not null,
  fila_padrao_id        uuid not null,
  -- Lista de campos extras: [{ "chave", "rotulo", "tipo", "obrigatorio" }].
  campos_extras_schema  jsonb not null default '[]'::jsonb check (jsonb_typeof(campos_extras_schema) = 'array'),
  -- Lista de artigos do FAQ/tutoriais: [{ "titulo", "url" }].
  artigos_sugeridos     jsonb not null default '[]'::jsonb check (jsonb_typeof(artigos_sugeridos) = 'array'),
  ordem                 integer not null default 0,
  ativa                 boolean not null default true,
  criado_em             timestamptz not null default now(),
  atualizado_em         timestamptz not null default now(),
  unique (conta_id, nome),
  unique (conta_id, id),
  foreign key (conta_id, fila_padrao_id) references tickets.filas (conta_id, id)
);

create table tickets.respostas_padrao (
  id             uuid primary key default gen_random_uuid(),
  conta_id       uuid not null references tickets.contas (id),
  titulo         text not null,
  -- Suporta variáveis {{cliente_nome}} e {{numero}}.
  corpo          text not null,
  categoria_id   uuid,
  ativa          boolean not null default true,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (conta_id, id),
  foreign key (conta_id, categoria_id) references tickets.categorias (conta_id, id)
);

do $$
declare
  t text;
begin
  foreach t in array array[
    'configuracoes_conta', 'calendarios', 'calendario_turnos', 'feriados', 'filas',
    'fila_membros', 'politicas_sla', 'categorias', 'respostas_padrao'
  ] loop
    execute format(
      'create trigger %1$s_atualizado_em before update on tickets.%1$s
         for each row execute function tickets.definir_atualizado_em()', t);
  end loop;
end
$$;
