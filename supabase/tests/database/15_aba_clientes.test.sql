-- Aba Clientes: informações do time na empresa cliente, histórico e checklist, com isolamento entre contas.
-- Rodar: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(17);

insert into tickets.contas (id, nome, slug) values
  ('c1500000-0000-4000-8000-000000000001', 'Conta A (clientes)', 'clientes-a-t15'),
  ('c1500000-0000-4000-8000-000000000002', 'Conta B (clientes)', 'clientes-b-t15');
insert into tickets.empresas_clientes (id, conta_id, id_externo, nome) values
  ('c1500000-0000-4000-8000-0000000000e1', 'c1500000-0000-4000-8000-000000000001', 'local:t15-1', 'Empresa A'),
  ('c1500000-0000-4000-8000-0000000000e2', 'c1500000-0000-4000-8000-000000000002', 'local:t15-2', 'Empresa B');
insert into tickets.usuarios (id, conta_id, id_externo, nome, email, perfil, papel_id)
  select 'c1500000-0000-4000-8000-0000000000a1', conta_id, 't15-pm', 'Paula PM', 'pm-t15@exemplo.com', 'atendente', id
  from tickets.papeis where conta_id = 'c1500000-0000-4000-8000-000000000001' and nome = 'Atendente';
insert into tickets.usuarios (id, conta_id, id_externo, nome, email, perfil, papel_id)
  select 'c1500000-0000-4000-8000-0000000000b1', conta_id, 't15-pm-b', 'Pedro PM', 'pm-b-t15@exemplo.com', 'atendente', id
  from tickets.papeis where conta_id = 'c1500000-0000-4000-8000-000000000002' and nome = 'Atendente';

-- Informações do time.
select is((select cadencia_contato_dias from tickets.empresas_clientes where id = 'c1500000-0000-4000-8000-0000000000e1'), 7, 'a cadência padrão é de 7 dias');
select throws_ok($$ update tickets.empresas_clientes set produto = 'outro' where id = 'c1500000-0000-4000-8000-0000000000e1' $$, '23514', null, 'produto fora da lista é recusado');
select throws_ok($$ update tickets.empresas_clientes set funcao_contratada = 'gerente' where id = 'c1500000-0000-4000-8000-0000000000e1' $$, '23514', null, 'função fora da lista é recusada');
select throws_ok($$ update tickets.empresas_clientes set canal_preferido = 'fax' where id = 'c1500000-0000-4000-8000-0000000000e1' $$, '23514', null, 'canal fora da lista é recusado');
select throws_ok($$ update tickets.empresas_clientes set cadencia_contato_dias = 0 where id = 'c1500000-0000-4000-8000-0000000000e1' $$, '23514', null, 'cadência de zero dias é recusada');
select throws_ok($$ update tickets.empresas_clientes set contrato_inicio_em = '2026-12-01', contrato_renovacao_em = '2026-11-01' where id = 'c1500000-0000-4000-8000-0000000000e1' $$,
  '23514', null, 'a renovação não vem antes do início');
select lives_ok($$ update tickets.empresas_clientes set produto = 'terceirizacao_marketing', funcao_contratada = 'sdr', canal_preferido = 'whatsapp', cadencia_contato_dias = 15,
  contrato_inicio_em = '2026-12-01', contrato_renovacao_em = '2027-12-01', anotacoes_internas = 'Prefere falar cedo' where id = 'c1500000-0000-4000-8000-0000000000e1' $$,
  'os valores da lista são aceitos');

-- Como a API, na conta A.
grant usage on schema extensions to tickets_api;
set local role tickets_api;
select set_config('app.conta_id', 'c1500000-0000-4000-8000-000000000001', true);

select lives_ok($$ insert into tickets.empresas_eventos (conta_id, empresa_cliente_id, tipo, autor_id, para_id) values
  ('c1500000-0000-4000-8000-000000000001', 'c1500000-0000-4000-8000-0000000000e1', 'pm', 'c1500000-0000-4000-8000-0000000000a1', 'c1500000-0000-4000-8000-0000000000a1') $$,
  'a API registra a troca de PM');
select throws_ok($$ insert into tickets.empresas_eventos (conta_id, empresa_cliente_id, tipo) values
  ('c1500000-0000-4000-8000-000000000001', 'c1500000-0000-4000-8000-0000000000e1', 'checklist') $$, '23514', null, 'evento de checklist precisa do item');
select throws_ok($$ update tickets.empresas_eventos set de_id = null $$, '42501', null, 'o histórico não se altera');
select throws_ok($$ delete from tickets.empresas_eventos $$, '42501', null, 'nem se apaga');

select lives_ok($$ insert into tickets.empresas_checklist (conta_id, empresa_cliente_id, item, feito_por_id) values
  ('c1500000-0000-4000-8000-000000000001', 'c1500000-0000-4000-8000-0000000000e1', 'reuniao_boas_vindas', 'c1500000-0000-4000-8000-0000000000a1') $$,
  'a API marca um item do checklist');
select throws_ok($$ insert into tickets.empresas_checklist (conta_id, empresa_cliente_id, item) values
  ('c1500000-0000-4000-8000-000000000001', 'c1500000-0000-4000-8000-0000000000e1', 'pm_definida') $$, '23514', null, 'item que o sistema marca sozinho não se grava');

-- Isolamento.
select throws_ok($$ insert into tickets.empresas_checklist (conta_id, empresa_cliente_id, item) values
  ('c1500000-0000-4000-8000-000000000001', 'c1500000-0000-4000-8000-0000000000e2', 'primeiro_relatorio') $$, '23503', null, 'empresa de outra conta é recusada');
select throws_ok($$ insert into tickets.empresas_eventos (conta_id, empresa_cliente_id, tipo, para_id) values
  ('c1500000-0000-4000-8000-000000000002', 'c1500000-0000-4000-8000-0000000000e2', 'pm', 'c1500000-0000-4000-8000-0000000000b1') $$, '42501', null, 'não grava na outra conta');
select set_config('app.conta_id', 'c1500000-0000-4000-8000-000000000002', true);
select is((select count(*)::int from tickets.empresas_eventos), 0, 'a outra conta não vê o histórico');
select is((select count(*)::int from tickets.empresas_checklist), 0, 'nem o checklist');

select * from finish();
rollback;
