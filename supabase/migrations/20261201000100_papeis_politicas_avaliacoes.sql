-- Sistema completo · Fase 1: papéis e permissões, status do atendente e pausas, políticas e
-- configurações da conta, avaliações, log de acessos (decisão 0009).

-- ---------------------------------------------------------------- papéis
create table tickets.papeis (
  id             uuid primary key default gen_random_uuid(),
  conta_id       uuid not null references tickets.contas (id),
  nome           text not null,
  descricao      text not null default '',
  -- Papéis padrão (Administrador, Gestor, Supervisor, Atendente) não podem ser apagados.
  sistema        boolean not null default false,
  permissoes     text[] not null default '{}',
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (conta_id, nome),
  unique (conta_id, id)
);
create trigger papeis_atualizado_em before update on tickets.papeis for each row execute function tickets.definir_atualizado_em();

alter table tickets.usuarios
  add column papel_id uuid,
  add column status_atendimento text not null default 'offline' check (status_atendimento in ('online', 'pausa', 'offline')),
  add column pausa_motivo text,
  add foreign key (conta_id, papel_id) references tickets.papeis (conta_id, id);

create table tickets.pausas (
  id          uuid primary key default gen_random_uuid(),
  conta_id    uuid not null,
  usuario_id  uuid not null,
  motivo      text not null,
  inicio      timestamptz not null default now(),
  fim         timestamptz,
  foreign key (conta_id, usuario_id) references tickets.usuarios (conta_id, id)
);
create index pausas_usuario_idx on tickets.pausas (conta_id, usuario_id, inicio desc);

-- Papéis padrão de uma conta. Gestores existentes viram Administrador (mantêm o acesso de antes);
-- atendentes viram Atendente.
create or replace function tickets.criar_papeis_padrao(p_conta uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  todas text[] := array['chamados.ver_todos', 'chamados.atender', 'chamados.encerrar', 'chat.atender', 'chat.supervisionar',
    'clientes.ver', 'clientes.editar', 'satisfacao.ver', 'chatbot.editar', 'relatorios.ver', 'relatorios.exportar',
    'artigos.editar', 'admin.equipe', 'admin.estrutura', 'admin.conta', 'admin.logs'];
  v_admin uuid;
  v_atendente uuid;
begin
  insert into tickets.papeis (conta_id, nome, descricao, sistema, permissoes) values
    (p_conta, 'Administrador', 'Acesso total, inclusive conta, papéis e logs.', true, todas),
    (p_conta, 'Gestor', 'Gerencia equipe, estrutura, relatórios e satisfação.', true, array_remove(todas, 'admin.conta')),
    (p_conta, 'Supervisor', 'Acompanha a operação, a fila do chat e os relatórios.', true,
      array['chamados.ver_todos', 'chamados.atender', 'chat.atender', 'chat.supervisionar', 'clientes.ver', 'satisfacao.ver', 'relatorios.ver', 'admin.logs']),
    (p_conta, 'Atendente', 'Atende chamados e chats das próprias filas.', true, array['chamados.atender', 'chat.atender', 'clientes.ver'])
  on conflict (conta_id, nome) do nothing;
  select id into v_admin from tickets.papeis where conta_id = p_conta and nome = 'Administrador';
  select id into v_atendente from tickets.papeis where conta_id = p_conta and nome = 'Atendente';
  update tickets.usuarios set papel_id = v_admin where conta_id = p_conta and perfil = 'gestor' and papel_id is null;
  update tickets.usuarios set papel_id = v_atendente where conta_id = p_conta and perfil = 'atendente' and papel_id is null;
end
$$;
-- Só o dono chama (migrations e o trigger de conta nova): roda como definer e aceita qualquer conta.
revoke execute on function tickets.criar_papeis_padrao(uuid) from public;

select tickets.criar_papeis_padrao(id) from tickets.contas;

-- ---------------------------------------------------------------- políticas e configurações
alter table tickets.configuracoes_conta
  add column politicas jsonb not null default '{}'::jsonb check (jsonb_typeof(politicas) = 'object'),
  add column dados_conta jsonb not null default '{}'::jsonb check (jsonb_typeof(dados_conta) = 'object'),
  add column chat_config jsonb not null default '{}'::jsonb check (jsonb_typeof(chat_config) = 'object'),
  add column seguranca jsonb not null default '{}'::jsonb check (jsonb_typeof(seguranca) = 'object');

-- ---------------------------------------------------------------- avaliações
create table tickets.avaliacoes (
  id            uuid primary key default gen_random_uuid(),
  conta_id      uuid not null,
  origem        text not null check (origem in ('chamado', 'chat')),
  ticket_id     uuid,
  chat_id       uuid,
  usuario_id    uuid,
  atendente_id  uuid,
  nota          smallint not null check (nota between 1 and 5),
  nps           smallint check (nps between 0 and 10),
  comentario    text,
  criado_em     timestamptz not null default now(),
  foreign key (conta_id, ticket_id) references tickets.tickets (conta_id, id),
  foreign key (conta_id, usuario_id) references tickets.usuarios (conta_id, id),
  foreign key (conta_id, atendente_id) references tickets.usuarios (conta_id, id),
  check ((origem = 'chamado') = (ticket_id is not null))
);
create unique index avaliacoes_um_por_chamado on tickets.avaliacoes (conta_id, ticket_id) where origem = 'chamado';
create index avaliacoes_periodo_idx on tickets.avaliacoes (conta_id, criado_em desc);

-- ---------------------------------------------------------------- log de acessos
create table tickets.log_acessos (
  id           uuid primary key default gen_random_uuid(),
  conta_id     uuid not null references tickets.contas (id),
  usuario_id   uuid,
  usuario_nome text,
  perfil       text,
  acao         text not null,
  ip           text,
  dispositivo  text,
  sucesso      boolean not null,
  criado_em    timestamptz not null default now(),
  foreign key (conta_id, usuario_id) references tickets.usuarios (conta_id, id)
);
create index log_acessos_idx on tickets.log_acessos (conta_id, criado_em desc);

-- Registro de acesso antes de saber se o token é válido (ex.: SSO recusado): roda como dono.
create or replace function tickets.registrar_acesso(
  p_conta uuid, p_usuario uuid, p_nome text, p_perfil text, p_acao text, p_ip text, p_dispositivo text, p_sucesso boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into tickets.log_acessos (conta_id, usuario_id, usuario_nome, perfil, acao, ip, dispositivo, sucesso)
  values (p_conta, p_usuario, p_nome, p_perfil, p_acao, left(p_ip, 64), left(p_dispositivo, 200), p_sucesso)
$$;
revoke execute on function tickets.registrar_acesso(uuid, uuid, text, text, text, text, text, boolean) from public;
grant execute on function tickets.registrar_acesso(uuid, uuid, text, text, text, text, text, boolean) to tickets_api;

-- ---------------------------------------------------------------- RLS e permissões
do $$
declare t text;
begin
  foreach t in array array['papeis', 'pausas', 'avaliacoes', 'log_acessos'] loop
    execute format('alter table tickets.%I enable row level security', t);
    execute format('create policy isolamento_conta on tickets.%I for all to tickets_api using (conta_id = tickets.conta_atual()) with check (conta_id = tickets.conta_atual())', t);
  end loop;
end
$$;
grant select, insert, update, delete on tickets.papeis, tickets.avaliacoes to tickets_api;
grant select, insert, update on tickets.pausas to tickets_api;
grant select on tickets.log_acessos to tickets_api;

-- Contas novas já nascem com os papéis padrão.
create or replace function tickets.depois_criar_conta() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform tickets.criar_papeis_padrao(new.id);
  return new;
end $$;
create trigger contas_papeis_padrao after insert on tickets.contas for each row execute function tickets.depois_criar_conta();

-- Usuário novo sem papel recebe o papel padrão do perfil.
create or replace function tickets.papel_padrao_usuario() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.papel_id is null and new.perfil <> 'cliente' then
    select id into new.papel_id from tickets.papeis
    where conta_id = new.conta_id and nome = case when new.perfil = 'gestor' then 'Administrador' else 'Atendente' end;
  end if;
  return new;
end $$;
create trigger usuarios_papel_padrao before insert on tickets.usuarios for each row execute function tickets.papel_padrao_usuario();
