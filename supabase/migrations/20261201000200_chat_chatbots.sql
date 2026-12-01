-- Sistema completo · fase 2: chat ao vivo com fila de espera e chatbot.
-- Conversas (chats) e mensagens, chatbots por conta, numeração por conta,
-- avaliação do chat e chamados abertos a partir do chat (origem 'chat').

-- Chamado aberto pelo chat (pelo atendente ou pelo chatbot).
alter type tickets.origem_ticket add value if not exists 'chat';

-- ---------------------------------------------------------------- chatbots
create table tickets.chatbots (
  id             uuid primary key default gen_random_uuid(),
  conta_id       uuid not null references tickets.contas (id),
  nome           text not null check (length(nome) between 1 and 80),
  ativo          boolean not null default false,
  inicio         text not null,
  blocos         jsonb not null check (jsonb_typeof(blocos) = 'array'),
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (conta_id, id)
);
create trigger chatbots_atualizado_em before update on tickets.chatbots for each row execute function tickets.definir_atualizado_em();

-- ---------------------------------------------------------------- conversas
create table tickets.chat_contadores (
  conta_id       uuid primary key references tickets.contas (id),
  ultimo_numero  integer not null default 0
);

create table tickets.chats (
  id                   uuid primary key default gen_random_uuid(),
  conta_id             uuid not null references tickets.contas (id),
  numero               integer not null,
  cliente_id           uuid not null,
  fila_id              uuid,
  atendente_id         uuid,
  -- bot: falando com o chatbot · espera: na fila · em_atendimento · encerrado · abandonado (saiu da fila)
  status               text not null default 'bot' check (status in ('bot', 'espera', 'em_atendimento', 'encerrado', 'abandonado')),
  entrou_fila_em       timestamptz,
  atendido_em          timestamptz,
  encerrado_em         timestamptz,
  ticket_id            uuid,
  chatbot_id           uuid,
  bot_passo            text,
  bot_respostas        jsonb not null default '{}'::jsonb check (jsonb_typeof(bot_respostas) = 'object'),
  lida_atendente_ate   timestamptz,
  resolvido_pelo_bot   boolean not null default false,
  criado_em            timestamptz not null default now(),
  atualizado_em        timestamptz not null default now(),
  unique (conta_id, numero),
  unique (conta_id, id),
  foreign key (conta_id, cliente_id) references tickets.usuarios (conta_id, id),
  foreign key (conta_id, fila_id) references tickets.filas (conta_id, id),
  foreign key (conta_id, atendente_id) references tickets.usuarios (conta_id, id),
  foreign key (conta_id, ticket_id) references tickets.tickets (conta_id, id),
  foreign key (conta_id, chatbot_id) references tickets.chatbots (conta_id, id) on delete set null (chatbot_id),
  check (status <> 'espera' or entrou_fila_em is not null),
  check (status <> 'em_atendimento' or atendente_id is not null)
);
create trigger chats_atualizado_em before update on tickets.chats for each row execute function tickets.definir_atualizado_em();
-- Fila de espera em ordem de chegada e conversas de cada atendente.
create index chats_fila_idx on tickets.chats (conta_id, entrou_fila_em) where status = 'espera';
create index chats_atendente_idx on tickets.chats (conta_id, atendente_id) where status = 'em_atendimento';
create index chats_cliente_idx on tickets.chats (conta_id, cliente_id, criado_em desc);
create index chats_encerrados_idx on tickets.chats (conta_id, encerrado_em desc) where status in ('encerrado', 'abandonado');
-- Um cliente tem no máximo uma conversa aberta por vez.
create unique index chats_um_aberto_por_cliente on tickets.chats (conta_id, cliente_id) where status in ('bot', 'espera', 'em_atendimento');

create or replace function tickets.atribuir_numero_chat() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into tickets.chat_contadores as c (conta_id, ultimo_numero) values (new.conta_id, 1)
  on conflict (conta_id) do update set ultimo_numero = c.ultimo_numero + 1
  returning c.ultimo_numero into new.numero;
  return new;
end $$;
create trigger chats_numero before insert on tickets.chats for each row execute function tickets.atribuir_numero_chat();

create table tickets.chat_mensagens (
  id          uuid primary key default gen_random_uuid(),
  conta_id    uuid not null,
  chat_id     uuid not null,
  autor       text not null check (autor in ('cliente', 'atendente', 'bot', 'sistema')),
  autor_id    uuid,
  autor_nome  text,
  texto       text not null check (length(texto) <= 5000),
  opcoes      jsonb check (opcoes is null or jsonb_typeof(opcoes) = 'array'),
  -- clock_timestamp: várias mensagens na mesma transação (bot + sistema) mantêm a ordem.
  criado_em   timestamptz not null default clock_timestamp(),
  foreign key (conta_id, chat_id) references tickets.chats (conta_id, id),
  foreign key (conta_id, autor_id) references tickets.usuarios (conta_id, id)
);
create index chat_mensagens_chat_idx on tickets.chat_mensagens (conta_id, chat_id, criado_em);

-- Avaliação do chat: uma por conversa, ligada à conversa.
alter table tickets.avaliacoes add foreign key (conta_id, chat_id) references tickets.chats (conta_id, id);
create unique index avaliacoes_um_por_chat on tickets.avaliacoes (conta_id, chat_id) where origem = 'chat';
alter table tickets.avaliacoes add check ((origem = 'chat') = (chat_id is not null));

-- ---------------------------------------------------------------- RLS e permissões
do $$
declare t text;
begin
  foreach t in array array['chatbots', 'chat_contadores', 'chats', 'chat_mensagens'] loop
    execute format('alter table tickets.%I enable row level security', t);
    execute format('create policy isolamento_conta on tickets.%I for all to tickets_api using (conta_id = tickets.conta_atual()) with check (conta_id = tickets.conta_atual())', t);
  end loop;
end
$$;
grant select, insert, update, delete on tickets.chatbots to tickets_api;
grant select, insert, update on tickets.chats to tickets_api;
grant select, insert on tickets.chat_mensagens to tickets_api;
grant select on tickets.chat_contadores to tickets_api;
