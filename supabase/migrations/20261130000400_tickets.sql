-- Etapa 2 · Chamados, mensagens, anexos, eventos (auditoria) e notificações.

-- Número visível (#123) sequencial por conta. A linha do contador é travada no UPDATE,
-- então duas aberturas simultâneas na mesma conta nunca recebem o mesmo número.
create table tickets.ticket_contadores (
  conta_id       uuid primary key references tickets.contas (id),
  ultimo_numero  integer not null default 0,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);

create table tickets.tickets (
  id                      uuid primary key default gen_random_uuid(),
  conta_id                uuid not null references tickets.contas (id),
  numero                  integer not null,
  empresa_cliente_id      uuid not null,
  -- Nulo = aberto pelo sistema (token da conta).
  aberto_por_id           uuid,
  assunto                 text not null check (char_length(assunto) between 5 and 150),
  descricao               text not null check (char_length(descricao) >= 10),
  categoria_id            uuid not null,
  nivel                   tickets.nivel_suporte not null,
  fila_id                 uuid not null,
  status                  tickets.status_ticket not null default 'novo',
  prioridade              tickets.prioridade_ticket not null default 'normal',
  responsavel_id          uuid,
  campos_extras           jsonb not null default '{}'::jsonb check (jsonb_typeof(campos_extras) = 'object'),
  -- SLA (motor na etapa 3)
  sla_politica_id         uuid,
  -- Início do trecho de contagem atual (abertura, retomada após pausa, escalação ou reabertura).
  sla_inicio_em           timestamptz,
  sla_vence_em            timestamptz,
  -- Instante em que o alerta deve disparar (pré-calculado para o job não recalcular a cada minuto).
  sla_alerta_em           timestamptz,
  sla_pausado_em          timestamptz,
  -- Minutos úteis consumidos antes do trecho atual.
  sla_minutos_consumidos  integer not null default 0 check (sla_minutos_consumidos >= 0),
  sla_alerta_enviado      boolean not null default false,
  sla_vencido             boolean not null default false,
  -- Lembrete ao cliente na metade do prazo de encerramento automático.
  lembrete_enviado        boolean not null default false,
  primeira_resposta_em    timestamptz,
  resolvido_em            timestamptz,
  fechado_em              timestamptz,
  motivo_fechamento       text,
  reaberto_qtd            integer not null default 0 check (reaberto_qtd >= 0),
  origem                  tickets.origem_ticket not null default 'tela',
  -- Fase 3: mesclar chamados.
  ticket_principal_id     uuid,
  criado_em               timestamptz not null default now(),
  atualizado_em           timestamptz not null default now(),
  unique (conta_id, numero),
  unique (conta_id, id),
  foreign key (conta_id, empresa_cliente_id) references tickets.empresas_clientes (conta_id, id),
  foreign key (conta_id, aberto_por_id)      references tickets.usuarios (conta_id, id),
  foreign key (conta_id, categoria_id)       references tickets.categorias (conta_id, id),
  foreign key (conta_id, fila_id)            references tickets.filas (conta_id, id),
  foreign key (conta_id, responsavel_id)     references tickets.usuarios (conta_id, id),
  foreign key (conta_id, sla_politica_id)    references tickets.politicas_sla (conta_id, id),
  foreign key (conta_id, ticket_principal_id) references tickets.tickets (conta_id, id)
);
create index tickets_fila_sla_idx        on tickets.tickets (conta_id, status, sla_vence_em);
create index tickets_fila_status_idx     on tickets.tickets (conta_id, fila_id, status);
create index tickets_empresa_idx         on tickets.tickets (conta_id, empresa_cliente_id);
create index tickets_responsavel_idx     on tickets.tickets (conta_id, responsavel_id, status);

create or replace function tickets.atribuir_numero_ticket()
returns trigger
language plpgsql
as $$
begin
  insert into tickets.ticket_contadores as c (conta_id, ultimo_numero)
  values (new.conta_id, 1)
  on conflict (conta_id) do update set ultimo_numero = c.ultimo_numero + 1
  returning c.ultimo_numero into new.numero;
  return new;
end
$$;

create trigger tickets_numero before insert on tickets.tickets
  for each row execute function tickets.atribuir_numero_ticket();

create table tickets.ticket_mensagens (
  id               uuid primary key default gen_random_uuid(),
  conta_id         uuid not null,
  ticket_id        uuid not null,
  -- Nulo = mensagem do sistema.
  autor_id         uuid,
  tipo             tickets.tipo_mensagem not null,
  corpo            text not null check (char_length(corpo) >= 1),
  -- Verdadeiro se algum segredo foi mascarado antes de gravar (proteção de credenciais).
  corpo_mascarado  boolean not null default false,
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  unique (conta_id, id),
  foreign key (conta_id, ticket_id) references tickets.tickets (conta_id, id),
  foreign key (conta_id, autor_id)  references tickets.usuarios (conta_id, id)
);
create index ticket_mensagens_ticket_idx on tickets.ticket_mensagens (conta_id, ticket_id, criado_em);

create table tickets.ticket_anexos (
  id             uuid primary key default gen_random_uuid(),
  conta_id       uuid not null,
  ticket_id      uuid not null,
  -- Nulo enquanto o anexo foi enviado mas ainda não ligado a uma mensagem.
  mensagem_id    uuid,
  nome_arquivo   text not null,
  chave_storage  text not null unique,
  tamanho_bytes  bigint not null check (tamanho_bytes >= 0),
  tipo_mime      text not null,
  enviado_por_id uuid,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (conta_id, id),
  foreign key (conta_id, ticket_id)      references tickets.tickets (conta_id, id),
  foreign key (conta_id, mensagem_id)    references tickets.ticket_mensagens (conta_id, id),
  foreign key (conta_id, enviado_por_id) references tickets.usuarios (conta_id, id)
);
create index ticket_anexos_ticket_idx on tickets.ticket_anexos (conta_id, ticket_id);

-- Auditoria imutável: sem atualizado_em; UPDATE e DELETE são recusados.
create table tickets.ticket_eventos (
  id         uuid primary key default gen_random_uuid(),
  conta_id   uuid not null,
  ticket_id  uuid not null,
  -- Nulo = sistema.
  autor_id   uuid,
  tipo       tickets.tipo_evento not null,
  de         text,
  para       text,
  dados      jsonb not null default '{}'::jsonb,
  criado_em  timestamptz not null default now(),
  foreign key (conta_id, ticket_id) references tickets.tickets (conta_id, id),
  foreign key (conta_id, autor_id)  references tickets.usuarios (conta_id, id)
);
create index ticket_eventos_ticket_idx on tickets.ticket_eventos (conta_id, ticket_id, criado_em);

create or replace function tickets.impedir_alteracao_evento()
returns trigger
language plpgsql
as $$
begin
  raise exception 'ticket_eventos é imutável: % não é permitido', tg_op
    using errcode = 'P0001';
end
$$;

create trigger ticket_eventos_imutavel before update or delete on tickets.ticket_eventos
  for each row execute function tickets.impedir_alteracao_evento();
create trigger ticket_eventos_sem_truncate before truncate on tickets.ticket_eventos
  for each statement execute function tickets.impedir_alteracao_evento();

create table tickets.notificacoes (
  id             uuid primary key default gen_random_uuid(),
  conta_id       uuid not null,
  usuario_id     uuid not null,
  ticket_id      uuid,
  tipo           text not null,
  lida           boolean not null default false,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  foreign key (conta_id, usuario_id) references tickets.usuarios (conta_id, id),
  foreign key (conta_id, ticket_id)  references tickets.tickets (conta_id, id)
);
create index notificacoes_usuario_idx on tickets.notificacoes (conta_id, usuario_id, lida, criado_em desc);

do $$
declare
  t text;
begin
  foreach t in array array['ticket_contadores', 'tickets', 'ticket_mensagens', 'ticket_anexos', 'notificacoes'] loop
    execute format(
      'create trigger %1$s_atualizado_em before update on tickets.%1$s
         for each row execute function tickets.definir_atualizado_em()', t);
  end loop;
end
$$;
