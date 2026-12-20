-- Data esperada pelo cliente, prorrogação do prazo e resposta por e-mail: o que o banco garante.
-- Rodar: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(37);

insert into tickets.contas (id, nome, slug, fuso_padrao) values
  ('db000000-0000-4000-8000-000000000001', 'Conta Prazo 1', 'conta-prazo-1', 'America/Sao_Paulo'),
  ('db000000-0000-4000-8000-000000000002', 'Conta Prazo 2', 'conta-prazo-2', 'America/Sao_Paulo');
insert into tickets.calendarios (id, conta_id, nome, fuso, padrao) values
  ('db000000-0000-4000-8000-0000000000c1', 'db000000-0000-4000-8000-000000000001', 'Comercial', 'America/Sao_Paulo', true);
insert into tickets.calendario_turnos (conta_id, calendario_id, dia_semana, inicio, fim)
select 'db000000-0000-4000-8000-000000000001', 'db000000-0000-4000-8000-0000000000c1', d, '09:00', '18:00' from generate_series(1, 5) d;
-- 18 horas úteis (2 dias), alerta em 80%.
insert into tickets.politicas_sla (conta_id, nivel, prazo_resolucao_min, alerta_percentual, calendario_id, ativa) values
  ('db000000-0000-4000-8000-000000000001', 'N1', 1080, 80, 'db000000-0000-4000-8000-0000000000c1', true);
insert into tickets.filas (id, conta_id, nome, nivel) values
  ('db000000-0000-4000-8000-0000000000f1', 'db000000-0000-4000-8000-000000000001', 'Básico', 'N1');
insert into tickets.empresas_clientes (id, conta_id, id_externo, nome) values
  ('db000000-0000-4000-8000-0000000000e1', 'db000000-0000-4000-8000-000000000001', 'e1', 'Empresa 1');
insert into tickets.usuarios (id, conta_id, id_externo, nome, email, perfil, empresa_cliente_id) values
  ('db000000-0000-4000-8000-0000000000a1', 'db000000-0000-4000-8000-000000000001', 'a1', 'Ana', 'ana@exemplo.com', 'atendente', null),
  ('db000000-0000-4000-8000-0000000000b1', 'db000000-0000-4000-8000-000000000001', 'b1', 'Cliente', 'cli@exemplo.com', 'cliente', 'db000000-0000-4000-8000-0000000000e1');

insert into tickets.usuario_cargos (conta_id, usuario_id, cargo_id)
select conta_id, 'db000000-0000-4000-8000-0000000000a1', id from tickets.cargos
where conta_id = 'db000000-0000-4000-8000-000000000001' and nome = 'Encarregado';

-- ---------------------------------------------------------------- data esperada pelo cliente
create function pg_temp.abrir(p_id uuid, p_data date) returns void language sql as $$
  insert into tickets.tickets (id, conta_id, assunto, descricao, nivel, fila_id, empresa_cliente_id, aberto_por_id, responsavel_id, expectativa_cliente_em)
  values (p_id, 'db000000-0000-4000-8000-000000000001', 'Agenda não abre', 'A tela de agenda não abre.', 'N1', 'db000000-0000-4000-8000-0000000000f1',
          'db000000-0000-4000-8000-0000000000e1', 'db000000-0000-4000-8000-0000000000b1', 'db000000-0000-4000-8000-0000000000a1', p_data) $$;
create function pg_temp.hoje() returns date language sql as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
select throws_ok($$ select pg_temp.abrir(gen_random_uuid(), pg_temp.hoje() - 1) $$, '23514', null, 'data passada é recusada na abertura');
select throws_ok($$ select pg_temp.abrir(gen_random_uuid(), (pg_temp.hoje() + interval '1 year')::date + 1) $$, '23514', null, 'mais de um ano à frente também');
select lives_ok($$ select pg_temp.abrir('db000000-0000-4000-8000-000000000101', pg_temp.hoje()) $$, 'hoje vale');
select lives_ok($$ select pg_temp.abrir('db000000-0000-4000-8000-000000000102', null) $$, 'a data é opcional');
select lives_ok($$ select pg_temp.abrir('db000000-0000-4000-8000-000000000103', null) $$, 'terceiro chamado');

-- ---------------------------------------------------------------- prorrogação
create function pg_temp.t(p_fim text) returns tickets.tickets language sql as $$
  select * from tickets.tickets where id = ('db000000-0000-4000-8000-000000000' || p_fim)::uuid $$;
-- Segunda, 07/12/2026, 9h: vence terça, 08/12, 18h.
select tickets.sla_iniciar('db000000-0000-4000-8000-000000000101', '2026-12-07 09:00-03');
select is((pg_temp.t('101')).sla_vence_em, '2026-12-08 18:00-03'::timestamptz, 'prazo original');
select is((pg_temp.t('101')).sla_vence_original_em, null, 'sem prorrogação não há prazo original guardado');
-- Passa do alerta e do prazo; depois prorroga na quarta, 9h, para sexta, 18h (27 horas úteis).
select tickets.processar_sla('2026-12-08 19:00-03');
select ok((pg_temp.t('101')).sla_vencido and (pg_temp.t('101')).sla_alerta_enviado, 'alertou e venceu');
select lives_ok($$ select tickets.sla_prorrogar('db000000-0000-4000-8000-000000000101', '2026-12-11 18:00-03', 'Aguardando o fornecedor liberar o acesso.',
  'db000000-0000-4000-8000-0000000000a1', '2026-12-09 09:00-03') $$, 'prorroga');
select is((pg_temp.t('101')).sla_vence_em, '2026-12-11 18:00-03'::timestamptz, 'o prazo passa a ser a data nova');
select is((pg_temp.t('101')).sla_vence_original_em, '2026-12-08 18:00-03'::timestamptz, 'guarda o prazo original');
select ok((pg_temp.t('101')).sla_vencido and not (pg_temp.t('101')).sla_alerta_enviado, 'prorrogar não apaga o atraso, e o alerta do prazo novo volta a valer');
-- 80% de 1620 minutos = 1296 minutos depois de quarta, 9h = sexta, 12h36.
select is((pg_temp.t('101')).sla_alerta_em, '2026-12-11 12:36-03'::timestamptz, 'alerta recalculado na janela nova');
select tickets.processar_sla('2026-12-10 10:00-03');
select is((select count(*)::int from tickets.ticket_eventos where ticket_id = 'db000000-0000-4000-8000-000000000101' and tipo = 'sla_alerta'), 1,
  'o alerta antigo não se repete');
select tickets.processar_sla('2026-12-11 13:00-03');
select tickets.processar_sla('2026-12-11 13:01-03');
select is((select count(*)::int from tickets.ticket_eventos where ticket_id = 'db000000-0000-4000-8000-000000000101' and tipo = 'sla_alerta'), 2,
  'o novo sai uma vez só');
select tickets.sla_prorrogar('db000000-0000-4000-8000-000000000101', '2026-12-14 12:00-03', 'O fornecedor pediu mais um dia.',
  'db000000-0000-4000-8000-0000000000a1', '2026-12-11 14:00-03');
select ok((pg_temp.t('101')).sla_vence_original_em = '2026-12-08 18:00-03' and (pg_temp.t('101')).prorrogacoes_qtd = 2,
  'a segunda prorrogação não troca o prazo original');
select results_eq(
  $$ select vence_antes_em, vence_depois_em from tickets.prazo_prorrogacoes
     where ticket_id = 'db000000-0000-4000-8000-000000000101' order by vence_depois_em $$,
  $$ values ('2026-12-08 18:00-03'::timestamptz, '2026-12-11 18:00-03'::timestamptz), ('2026-12-11 18:00-03', '2026-12-14 12:00-03') $$,
  'cada prorrogação fica registrada');
select is((select count(*)::int from tickets.ticket_eventos where ticket_id = 'db000000-0000-4000-8000-000000000101' and tipo = 'prazo_prorrogado'), 2,
  'e entra no histórico');
select throws_ok(
  $$ select tickets.sla_prorrogar('db000000-0000-4000-8000-000000000101', '2026-12-14 11:00-03', 'Data anterior ao prazo.', null, '2026-12-11 14:00-03') $$,
  '23514', null, 'não encurta o prazo');

-- Pausa depois da prorrogação: pausa na segunda, 9h (restam 180 minutos), volta na terça, 10h.
select tickets.sla_pausar('db000000-0000-4000-8000-000000000101', '2026-12-14 09:00-03');
select tickets.sla_retomar('db000000-0000-4000-8000-000000000101', '2026-12-15 10:00-03');
select is((pg_temp.t('101')).sla_vence_em, '2026-12-15 13:00-03'::timestamptz, 'a pausa conta sobre o prazo novo');
select is((pg_temp.t('101')).sla_vence_original_em, '2026-12-08 18:00-03'::timestamptz, 'prazo original já vencido não anda com a pausa');

-- Prorrogado durante a pausa: pausa na segunda, 12h (3h gastas); prorroga na quarta, 9h, para quinta, 18h
-- (18 horas úteis); volta na quinta, 9h: vence na sexta, 18h. O original ainda tinha 15 horas: sexta, 15h.
select tickets.sla_iniciar('db000000-0000-4000-8000-000000000102', '2026-12-07 09:00-03');
select tickets.sla_pausar('db000000-0000-4000-8000-000000000102', '2026-12-07 12:00-03');
select tickets.sla_prorrogar('db000000-0000-4000-8000-000000000102', '2026-12-10 18:00-03', 'Cliente vai enviar os dados depois.', null, '2026-12-09 09:00-03');
select tickets.sla_retomar('db000000-0000-4000-8000-000000000102', '2026-12-10 09:00-03');
select is((pg_temp.t('102')).sla_vence_em, '2026-12-11 18:00-03'::timestamptz, 'prorrogado na pausa, o relógio anda a partir da volta');
select ok(not (pg_temp.t('102')).sla_vencido, 'pausado antes do prazo, não venceu');
select is((pg_temp.t('102')).sla_vence_original_em, '2026-12-11 15:00-03'::timestamptz, 'o prazo original também desconta a pausa');

-- Prazo prometido fora do expediente: a volta não pode vencer antes do prometido.
select tickets.sla_iniciar('db000000-0000-4000-8000-000000000103', '2026-12-07 09:00-03');
select tickets.sla_prorrogar('db000000-0000-4000-8000-000000000103', '2026-12-10 22:00-03', 'Entrega combinada para a noite.', null, '2026-12-07 10:00-03');
select tickets.sla_pausar('db000000-0000-4000-8000-000000000103', '2026-12-08 10:00-03');
select tickets.sla_retomar('db000000-0000-4000-8000-000000000103', '2026-12-08 10:00-03');
select is((pg_temp.t('103')).sla_vence_em, '2026-12-10 22:00-03'::timestamptz, 'nunca volta antes da data prometida');
select tickets.sla_iniciar('db000000-0000-4000-8000-000000000103', '2026-12-14 09:00-03', 'escalacao');
select ok((pg_temp.t('103')).sla_vence_em = '2026-12-15 18:00-03' and (pg_temp.t('103')).sla_vence_original_em is null
  and (pg_temp.t('103')).prorrogacoes_qtd = 1, 'escalar ou reabrir começa um prazo novo, e a contagem de prorrogações fica');

-- ---------------------------------------------------------------- e-mails
select tickets.notificar('db000000-0000-4000-8000-000000000001', 'db000000-0000-4000-8000-0000000000b1',
                         'db000000-0000-4000-8000-000000000101', 'prazo_prorrogado');
select tickets.notificar('db000000-0000-4000-8000-000000000001', 'db000000-0000-4000-8000-0000000000b1',
                         'db000000-0000-4000-8000-000000000101', 'mensagem_publica');
select ok((select bool_or(corpo like '%Prazo de entrega alterado para 15/12/2026 às 13:00. Motivo: O fornecedor pediu mais um dia.%')
  from tickets.email_envios where ticket_id = 'db000000-0000-4000-8000-000000000101'), 'o cliente recebe a data nova e o motivo');
select ok((select count(*) = 2 and count(distinct conversa_id) = 1 and bool_or(conversa_id = id) and bool_and(para_cliente) and count(distinct assunto) = 1
  from tickets.email_envios where usuario_id = 'db000000-0000-4000-8000-0000000000b1'), 'os e-mails do chamado formam uma conversa só');

select lives_ok(
  $$ insert into tickets.emails_recebidos (conta_id, ticket_id, provedor_id, message_id, de, assunto) values
     ('db000000-0000-4000-8000-000000000001', 'db000000-0000-4000-8000-000000000101', 'prov-1', '<m1@exemplo.com>', 'cli@exemplo.com', 'Re: Chamado') $$,
  'registra o e-mail recebido');
select throws_ok(
  $$ insert into tickets.emails_recebidos (conta_id, ticket_id, provedor_id, message_id, de) values
     ('db000000-0000-4000-8000-000000000001', 'db000000-0000-4000-8000-000000000101', 'prov-1', '<m2@exemplo.com>', 'cli@exemplo.com') $$,
  '23505', null, 'o mesmo aviso do provedor não entra duas vezes');
select throws_ok(
  $$ insert into tickets.emails_recebidos (conta_id, ticket_id, provedor_id, message_id, de) values
     ('db000000-0000-4000-8000-000000000001', 'db000000-0000-4000-8000-000000000101', 'prov-2', '<m1@exemplo.com>', 'cli@exemplo.com') $$,
  '23505', null, 'nem o mesmo e-mail com outro aviso');

select ok((select corpo from tickets.montar_email('resolvido', (select id from tickets.usuarios where conta_id = 'db000000-0000-4000-8000-000000000001' and perfil = 'cliente' limit 1),
  'db000000-0000-4000-8000-000000000101')) ~ 'abra um novo contato', 'o e-mail de resolvido não oferece reabrir');

-- ---------------------------------------------------------------- API (tickets_api)
grant usage on schema extensions to tickets_api;
set local role tickets_api;
select tickets.definir_email_token('db000000-0000-4000-8000-000000000101', 'abcdefghijklmnopqrstuvwxyz');
select is((select conta_id from tickets.chamado_do_email_token('abcdefghijklmnopqrstuvwxyz')), 'db000000-0000-4000-8000-000000000001'::uuid,
  'o token acha a conta e o chamado');
select set_config('app.conta_id', 'db000000-0000-4000-8000-000000000002', true);
select is((select count(*)::int from tickets.prazo_prorrogacoes) + (select count(*)::int from tickets.emails_recebidos), 0,
  'prorrogações e e-mails de outra conta são invisíveis');
select throws_ok(
  $$ insert into tickets.emails_recebidos (conta_id, provedor_id, de) values ('db000000-0000-4000-8000-000000000001', 'prov-9', 'x@exemplo.com') $$,
  '42501', null, 'não grava e-mail em outra conta');
select set_config('app.conta_id', 'db000000-0000-4000-8000-000000000001', true);
select throws_ok($$ update tickets.prazo_prorrogacoes set justificativa = 'Outra justificativa' $$, '42501', null, 'prorrogação não se altera');
select throws_ok($$ delete from tickets.prazo_prorrogacoes $$, '42501', null, 'nem se apaga');
reset role;

select * from finish();
rollback;
