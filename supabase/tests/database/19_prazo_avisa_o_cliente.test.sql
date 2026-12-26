-- Lembrete e encerramento automático: quem recebe é o cliente, mesmo quando foi a equipe que abriu o chamado.
-- Rodar: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(6);

insert into tickets.contas (id, nome, slug, fuso_padrao) values ('dc000000-0000-4000-8000-000000000001', 'Conta Aviso', 'conta-aviso', 'America/Sao_Paulo');
insert into tickets.calendarios (id, conta_id, nome, fuso, padrao) values
  ('dc000000-0000-4000-8000-0000000000c1', 'dc000000-0000-4000-8000-000000000001', 'Comercial', 'America/Sao_Paulo', true);
insert into tickets.calendario_turnos (conta_id, calendario_id, dia_semana, inicio, fim)
select 'dc000000-0000-4000-8000-000000000001', 'dc000000-0000-4000-8000-0000000000c1', d, '09:00', '18:00' from generate_series(1, 5) d;
insert into tickets.politicas_sla (id, conta_id, nivel, prazo_resolucao_min, alerta_percentual, calendario_id, ativa) values
  ('dc000000-0000-4000-8000-0000000000d1', 'dc000000-0000-4000-8000-000000000001', 'N1', 1080, 80, 'dc000000-0000-4000-8000-0000000000c1', true);
insert into tickets.filas (id, conta_id, nome, nivel) values ('dc000000-0000-4000-8000-0000000000f1', 'dc000000-0000-4000-8000-000000000001', 'Básico', 'N1');
insert into tickets.empresas_clientes (id, conta_id, id_externo, nome) values
  ('dc000000-0000-4000-8000-0000000000e1', 'dc000000-0000-4000-8000-000000000001', 'e1', 'Empresa 1'),
  ('dc000000-0000-4000-8000-0000000000e2', 'dc000000-0000-4000-8000-000000000001', 'e2', 'Empresa 2');
insert into tickets.usuarios (id, conta_id, id_externo, nome, email, perfil, empresa_cliente_id, ativo) values
  ('dc000000-0000-4000-8000-0000000000a1', 'dc000000-0000-4000-8000-000000000001', 'a1', 'Atendente', 'ate@exemplo.com', 'atendente', null, true),
  ('dc000000-0000-4000-8000-0000000000b1', 'dc000000-0000-4000-8000-000000000001', 'b1', 'Cliente 1', 'c1@exemplo.com', 'cliente', 'dc000000-0000-4000-8000-0000000000e1', true),
  ('dc000000-0000-4000-8000-0000000000b2', 'dc000000-0000-4000-8000-000000000001', 'b2', 'Cliente 2', 'c2@exemplo.com', 'cliente', 'dc000000-0000-4000-8000-0000000000e1', true),
  ('dc000000-0000-4000-8000-0000000000b3', 'dc000000-0000-4000-8000-000000000001', 'b3', 'Cliente que saiu', 'c3@exemplo.com', 'cliente', 'dc000000-0000-4000-8000-0000000000e1', false),
  ('dc000000-0000-4000-8000-0000000000b4', 'dc000000-0000-4000-8000-000000000001', 'b4', 'De outra empresa', 'c4@exemplo.com', 'cliente', 'dc000000-0000-4000-8000-0000000000e2', true);
-- 1 e 4: abertos pela equipe. 2: aberto pelo cliente. 3: aberto pela API, sem pessoa.
insert into tickets.tickets (id, conta_id, assunto, descricao, nivel, fila_id, empresa_cliente_id, aberto_por_id)
select ('dc000000-0000-4000-8000-00000000010' || n)::uuid, 'dc000000-0000-4000-8000-000000000001', 'Agenda não abre', 'A tela de agenda não abre.', 'N1',
  'dc000000-0000-4000-8000-0000000000f1', 'dc000000-0000-4000-8000-0000000000e1', quem
from (values (1, 'dc000000-0000-4000-8000-0000000000a1'::uuid), (2, 'dc000000-0000-4000-8000-0000000000b1'), (3, null), (4, 'dc000000-0000-4000-8000-0000000000a1')) x (n, quem);

create function pg_temp.avisados(p_ticket integer, p_tipo text) returns text language sql as $$
  select coalesce(string_agg(u.id_externo, ',' order by u.id_externo), '') from tickets.notificacoes n join tickets.usuarios u on u.id = n.usuario_id
  where n.ticket_id = ('dc000000-0000-4000-8000-00000000010' || p_ticket)::uuid and n.tipo = p_tipo $$;

-- Parados desde segunda, 07/12/2026: na quinta sai o lembrete; na outra semana, o encerramento.
update tickets.tickets set status = 'aguardando_cliente', sla_politica_id = 'dc000000-0000-4000-8000-0000000000d1', sla_pausado_em = '2026-12-07 09:00-03'
where conta_id = 'dc000000-0000-4000-8000-000000000001' and id <> 'dc000000-0000-4000-8000-000000000104';
select tickets.processar_sla('2026-12-10 10:00-03');
select is(pg_temp.avisados(1, 'lembrete_resposta'), 'b1,b2', 'aberto pela equipe: o lembrete vai para os clientes ativos da empresa');
select is(pg_temp.avisados(2, 'lembrete_resposta'), 'b1', 'aberto pelo cliente: só quem abriu');
select is(pg_temp.avisados(3, 'lembrete_resposta'), '', 'aberto pela API, sem pessoa: ninguém');
select tickets.processar_sla('2026-12-18 10:00-03');
select is(pg_temp.avisados(1, 'fechado_automaticamente'), 'b1,b2', 'o encerramento por falta de resposta também');
select is(pg_temp.avisados(2, 'fechado_automaticamente'), 'b1', 'e o de quem abriu continua só com ele');

-- Resolvido sem confirmação.
update tickets.tickets set status = 'resolvido', resolvido_em = '2026-12-01 10:00-03' where id = 'dc000000-0000-4000-8000-000000000104';
select tickets.processar_sla('2026-12-18 11:00-03');
select is(pg_temp.avisados(4, 'fechado_automaticamente'), 'b1,b2', 'resolvido sem confirmação: os clientes ficam sabendo do encerramento');

select * from finish();
rollback;
