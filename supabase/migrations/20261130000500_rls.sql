-- Etapa 2 · Row Level Security e permissões do papel tickets_api.
-- Toda tabela tem RLS ativa. Para o papel tickets_api, cada linha só é visível e gravável
-- se conta_id = tickets.conta_atual(). O dono das tabelas (postgres: migrations, seeds e
-- jobs do pg_cron) não é afetado, pois o RLS não é forçado para o dono.

do $$
declare
  t text;
begin
  foreach t in array array[
    'empresas_clientes', 'usuarios', 'configuracoes_conta', 'calendarios', 'calendario_turnos',
    'feriados', 'filas', 'fila_membros', 'politicas_sla', 'categorias', 'respostas_padrao',
    'ticket_contadores', 'tickets', 'ticket_mensagens', 'ticket_anexos', 'ticket_eventos',
    'notificacoes'
  ] loop
    execute format('alter table tickets.%I enable row level security', t);
    execute format(
      'create policy isolamento_conta on tickets.%I for all to tickets_api
         using (conta_id = tickets.conta_atual())
         with check (conta_id = tickets.conta_atual())', t);
  end loop;
end
$$;

alter table tickets.contas enable row level security;
create policy isolamento_conta on tickets.contas for all to tickets_api
  using (id = tickets.conta_atual())
  with check (id = tickets.conta_atual());

-- Permissões
grant select, insert, update, delete on
  tickets.empresas_clientes, tickets.usuarios, tickets.calendarios, tickets.calendario_turnos,
  tickets.feriados, tickets.filas, tickets.fila_membros, tickets.politicas_sla,
  tickets.categorias, tickets.respostas_padrao, tickets.notificacoes
to tickets_api;

grant select, insert, update on tickets.configuracoes_conta, tickets.ticket_contadores to tickets_api;

-- Chamados nunca são apagados.
grant select, insert, update on tickets.tickets, tickets.ticket_mensagens, tickets.ticket_anexos to tickets_api;

-- Auditoria: só leitura e inclusão.
grant select, insert on tickets.ticket_eventos to tickets_api;

-- A API lê e atualiza a própria conta (marca, fuso); criar conta é tarefa administrativa.
grant select, update (nome, marca_logo_url, marca_cor, fuso_padrao) on tickets.contas to tickets_api;
