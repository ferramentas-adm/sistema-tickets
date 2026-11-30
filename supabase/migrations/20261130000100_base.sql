-- Etapa 2 · Base do módulo de tickets
-- Schema próprio, não exposto pelo PostgREST (não está em config.jsonc > api.schemas).
-- Só a API (Edge Function "api") acessa, conectando direto ao Postgres com o papel tickets_api.

create schema if not exists tickets;
comment on schema tickets is
  'Sistema de Tickets. Acesso só pela API (Edge Function api), nunca pelo PostgREST.';

revoke all on schema tickets from public;
revoke all on schema tickets from anon, authenticated;

-- Papel usado pela API. Não ignora RLS: toda consulta é filtrada por app.conta_id.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'tickets_api') then
    create role tickets_api nologin noinherit;
  end if;
end
$$;

-- O usuário de conexão (postgres) precisa poder fazer SET ROLE tickets_api.
grant tickets_api to postgres;
grant usage on schema tickets to tickets_api;

-- Conta da requisição atual. A API define com set_config('app.conta_id', ..., true)
-- no início de cada transação; o valor sempre vem do token, nunca do corpo da requisição.
create or replace function tickets.conta_atual()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('app.conta_id', true), '')::uuid
$$;

-- Gatilho padrão para manter atualizado_em.
create or replace function tickets.definir_atualizado_em()
returns trigger
language plpgsql
as $$
begin
  new.atualizado_em := now();
  return new;
end
$$;

-- Tipos
create type tickets.nivel_suporte as enum ('N1', 'N2', 'N3');
create type tickets.status_ticket as enum (
  'novo', 'em_atendimento', 'aguardando_cliente', 'resolvido', 'fechado'
);
create type tickets.prioridade_ticket as enum ('baixa', 'normal', 'alta', 'urgente');
create type tickets.perfil_usuario as enum ('cliente', 'atendente', 'gestor');
create type tickets.tipo_mensagem as enum ('publica', 'nota_interna', 'sistema');
create type tickets.origem_ticket as enum ('tela', 'api', 'email');
create type tickets.tipo_evento as enum (
  'criado', 'status', 'nivel', 'responsavel', 'prioridade',
  'sla_recalculado', 'sla_alerta', 'sla_vencido', 'reaberto', 'mensagem'
);

grant usage on type
  tickets.nivel_suporte, tickets.status_ticket, tickets.prioridade_ticket,
  tickets.perfil_usuario, tickets.tipo_mensagem, tickets.origem_ticket, tickets.tipo_evento
to tickets_api;

grant execute on function tickets.conta_atual() to tickets_api;
