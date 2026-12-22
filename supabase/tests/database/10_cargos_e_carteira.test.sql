-- Cargos fixos e carteira de clientes: cargos da conta nova, quem pode ter cargo e carteira, limpeza de quem
-- sai da equipe, chamado sem categoria, permissões do tickets_api e isolamento por conta (RLS).
-- Rodar: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(25);

insert into tickets.contas (id, nome, slug) values
  ('da000000-0000-4000-8000-000000000001', 'Conta Cargo 1', 'conta-cargo-1'),
  ('da000000-0000-4000-8000-000000000002', 'Conta Cargo 2', 'conta-cargo-2');

-- ---------------------------------------------------------------- cargos fixos
select results_eq(
  $$ select nome from tickets.cargos where conta_id = 'da000000-0000-4000-8000-000000000001' and ativo order by ordem $$,
  $$ values ('Project Manager'::text), ('Auditoria'), ('TI'), ('Analista de CRM'), ('Encarregado') $$,
  'conta nova nasce com os 5 cargos, na ordem');
select lives_ok($$ select tickets.criar_cargos_padrao('da000000-0000-4000-8000-000000000001') $$, 'criar os cargos de novo não falha');
select is((select count(*)::int from tickets.cargos where conta_id = 'da000000-0000-4000-8000-000000000001'), 5, 'e não duplica');
select is((select count(*)::int from tickets.contas c where (select count(*) from tickets.cargos g where g.conta_id = c.id) <> 5), 0,
  'toda conta que já existia tem os 5 cargos');

-- Cargos com id fixo para os testes abaixo.
update tickets.cargos set id = 'da000000-0000-4000-8000-0000000000c1'
where conta_id = 'da000000-0000-4000-8000-000000000001' and nome = 'Project Manager';
update tickets.cargos set id = 'da000000-0000-4000-8000-0000000000c2'
where conta_id = 'da000000-0000-4000-8000-000000000002' and nome = 'Project Manager';

insert into tickets.empresas_clientes (id, conta_id, id_externo, nome) values
  ('da000000-0000-4000-8000-0000000000e1', 'da000000-0000-4000-8000-000000000001', 'e1', 'Empresa 1'),
  ('da000000-0000-4000-8000-0000000000e2', 'da000000-0000-4000-8000-000000000002', 'e2', 'Empresa Outra Conta');
insert into tickets.usuarios (id, conta_id, id_externo, nome, email, perfil, empresa_cliente_id) values
  ('da000000-0000-4000-8000-0000000000a1', 'da000000-0000-4000-8000-000000000001', 'a1', 'Ana', 'ana@exemplo.com', 'atendente', null),
  ('da000000-0000-4000-8000-0000000000a2', 'da000000-0000-4000-8000-000000000001', 'a2', 'Bia', 'bia@exemplo.com', 'atendente', null),
  ('da000000-0000-4000-8000-0000000000a3', 'da000000-0000-4000-8000-000000000001', 'a3', 'Saiu', 'saiu@exemplo.com', 'atendente', null),
  ('da000000-0000-4000-8000-0000000000d1', 'da000000-0000-4000-8000-000000000001', 'd1', 'Operadora', 'op@exemplo.com', 'gestor', null),
  ('da000000-0000-4000-8000-0000000000b1', 'da000000-0000-4000-8000-000000000001', 'b1', 'Cliente', 'cli@exemplo.com', 'cliente', 'da000000-0000-4000-8000-0000000000e1'),
  ('da000000-0000-4000-8000-0000000000a9', 'da000000-0000-4000-8000-000000000002', 'a9', 'De Fora', 'fora@exemplo.com', 'atendente', null),
  ('da000000-0000-4000-8000-0000000000b9', 'da000000-0000-4000-8000-000000000002', 'b9', 'Cliente Fora', 'clifora@exemplo.com', 'cliente', 'da000000-0000-4000-8000-0000000000e2');
update tickets.usuarios set ativo = false where id = 'da000000-0000-4000-8000-0000000000a3';
update tickets.usuarios set papel_id = (select id from tickets.papeis where conta_id = 'da000000-0000-4000-8000-000000000001' and nome = 'Dono')
where id = 'da000000-0000-4000-8000-0000000000d1';

-- ---------------------------------------------------------------- cargos do convite
insert into tickets.convites_equipe (id, conta_id, email, papel_id, empresa_cliente_id, token_hash, expira_em)
select 'da000000-0000-4000-8000-0000000000f1', conta_id, 'novo@exemplo.com', id, null, 'hash-cargo-1', now() + interval '7 days'
from tickets.papeis where conta_id = 'da000000-0000-4000-8000-000000000001' and nome = 'Atendente';
insert into tickets.convites_equipe (id, conta_id, email, papel_id, empresa_cliente_id, token_hash, expira_em) values
  ('da000000-0000-4000-8000-0000000000f2', 'da000000-0000-4000-8000-000000000001', 'cli2@exemplo.com', null,
   'da000000-0000-4000-8000-0000000000e1', 'hash-cargo-2', now() + interval '7 days');
select lives_ok(
  $$ insert into tickets.convite_cargos (conta_id, convite_id, cargo_id) values
     ('da000000-0000-4000-8000-000000000001', 'da000000-0000-4000-8000-0000000000f1', 'da000000-0000-4000-8000-0000000000c1') $$,
  'convite de equipe aceita cargo');
select throws_ok(
  $$ insert into tickets.convite_cargos (conta_id, convite_id, cargo_id) values
     ('da000000-0000-4000-8000-000000000001', 'da000000-0000-4000-8000-0000000000f2', 'da000000-0000-4000-8000-0000000000c1') $$,
  '23514', null, 'convite de cliente com cargo é recusado');
select throws_ok(
  $$ insert into tickets.convite_cargos (conta_id, convite_id, cargo_id) values
     ('da000000-0000-4000-8000-000000000001', 'da000000-0000-4000-8000-0000000000f1', 'da000000-0000-4000-8000-0000000000c2') $$,
  '23503', null, 'convite não aceita cargo de outra conta');

-- ---------------------------------------------------------------- cargos e carteira da pessoa
select lives_ok(
  $$ insert into tickets.usuario_cargos (conta_id, usuario_id, cargo_id) values
     ('da000000-0000-4000-8000-000000000001', 'da000000-0000-4000-8000-0000000000a1', 'da000000-0000-4000-8000-0000000000c1'),
     ('da000000-0000-4000-8000-000000000001', 'da000000-0000-4000-8000-0000000000a2', 'da000000-0000-4000-8000-0000000000c1') $$,
  'colaborador recebe cargo');
select throws_ok(
  $$ insert into tickets.usuario_cargos (conta_id, usuario_id, cargo_id) values
     ('da000000-0000-4000-8000-000000000001', 'da000000-0000-4000-8000-0000000000b1', 'da000000-0000-4000-8000-0000000000c1') $$,
  '23514', null, 'cliente não pode ter cargo');
select throws_ok(
  $$ insert into tickets.usuario_cargos (conta_id, usuario_id, cargo_id) values
     ('da000000-0000-4000-8000-000000000001', 'da000000-0000-4000-8000-0000000000a1', 'da000000-0000-4000-8000-0000000000c2') $$,
  '23503', null, 'colaborador não recebe cargo de outra conta');
select lives_ok(
  $$ insert into tickets.carteira_clientes (conta_id, empresa_cliente_id, usuario_id) values
     ('da000000-0000-4000-8000-000000000001', 'da000000-0000-4000-8000-0000000000e1', 'da000000-0000-4000-8000-0000000000a1'),
     ('da000000-0000-4000-8000-000000000001', 'da000000-0000-4000-8000-0000000000e1', 'da000000-0000-4000-8000-0000000000a2') $$,
  'a empresa aceita mais de um colaborador na carteira');
select throws_ok(
  $$ insert into tickets.carteira_clientes (conta_id, empresa_cliente_id, usuario_id) values
     ('da000000-0000-4000-8000-000000000001', 'da000000-0000-4000-8000-0000000000e1', 'da000000-0000-4000-8000-0000000000b1') $$,
  '23514', null, 'cliente não pode estar em carteira');
select throws_ok(
  $$ insert into tickets.carteira_clientes (conta_id, empresa_cliente_id, usuario_id) values
     ('da000000-0000-4000-8000-000000000001', 'da000000-0000-4000-8000-0000000000e1', 'da000000-0000-4000-8000-0000000000a3') $$,
  '23514', null, 'colaborador desativado não pode estar em carteira');
select throws_ok(
  $$ insert into tickets.carteira_clientes (conta_id, empresa_cliente_id, usuario_id) values
     ('da000000-0000-4000-8000-000000000001', 'da000000-0000-4000-8000-0000000000e1', 'da000000-0000-4000-8000-0000000000a9') $$,
  '23503', null, 'colaborador de outra conta não entra na carteira');

-- ---------------------------------------------------------------- chamado sem categoria
insert into tickets.filas (id, conta_id, nome, nivel) values
  ('da000000-0000-4000-8000-0000000000f9', 'da000000-0000-4000-8000-000000000001', 'Fila Básico', 'N1');
select lives_ok(
  $$ insert into tickets.tickets (conta_id, assunto, descricao, nivel, fila_id, empresa_cliente_id, aberto_por_id)
     values ('da000000-0000-4000-8000-000000000001', 'Assunto livre', 'Sem escolher categoria.', 'N1',
             'da000000-0000-4000-8000-0000000000f9', 'da000000-0000-4000-8000-0000000000e1', 'da000000-0000-4000-8000-0000000000b1') $$,
  'chamado nasce só com o assunto escrito, sem categoria');

-- ---------------------------------------------------------------- quem sai da equipe
update tickets.usuarios set ativo = false where id = 'da000000-0000-4000-8000-0000000000a1';
select is((select count(*)::int from tickets.usuario_cargos where usuario_id = 'da000000-0000-4000-8000-0000000000a1'), 0, 'quem sai perde os cargos');
select is((select count(*)::int from tickets.carteira_clientes where usuario_id = 'da000000-0000-4000-8000-0000000000a1'), 0, 'e sai das carteiras');
update tickets.usuarios set perfil = 'cliente', empresa_cliente_id = 'da000000-0000-4000-8000-0000000000e1'
where id = 'da000000-0000-4000-8000-0000000000a2';
select is((select count(*)::int from tickets.usuario_cargos where usuario_id = 'da000000-0000-4000-8000-0000000000a2')
  + (select count(*)::int from tickets.carteira_clientes where usuario_id = 'da000000-0000-4000-8000-0000000000a2'), 0,
  'quem vira cliente também perde cargos e carteira');

-- ---------------------------------------------------------------- API (tickets_api) com a conta 1
insert into tickets.usuario_cargos (conta_id, usuario_id, cargo_id) values
  ('da000000-0000-4000-8000-000000000002', 'da000000-0000-4000-8000-0000000000a9', 'da000000-0000-4000-8000-0000000000c2');
insert into tickets.carteira_clientes (conta_id, empresa_cliente_id, usuario_id) values
  ('da000000-0000-4000-8000-000000000002', 'da000000-0000-4000-8000-0000000000e2', 'da000000-0000-4000-8000-0000000000a9');
grant usage on schema extensions to tickets_api;
set local role tickets_api;
select set_config('app.conta_id', 'da000000-0000-4000-8000-000000000001', true);

select throws_ok($$ insert into tickets.cargos (conta_id, nome) values ('da000000-0000-4000-8000-000000000001', 'Novo') $$, '42501', null, 'a API não cria cargo');
select throws_ok($$ update tickets.cargos set nome = 'Outro' $$, '42501', null, 'a API não renomeia cargo');
select throws_ok($$ delete from tickets.cargos $$, '42501', null, 'a API não apaga cargo');
select is((select count(*)::int from tickets.cargos), 5, 'cargos: só os da própria conta');
select is((select count(*)::int from tickets.usuario_cargos) + (select count(*)::int from tickets.carteira_clientes), 0,
  'cargos das pessoas e carteira da outra conta são invisíveis');
select ok((select count(*) = 1 and bool_and(conta_id = 'da000000-0000-4000-8000-000000000001') from tickets.convite_cargos),
  'cargos dos convites: só os da própria conta');
select throws_ok(
  $$ insert into tickets.carteira_clientes (conta_id, empresa_cliente_id, usuario_id) values
     ('da000000-0000-4000-8000-000000000002', 'da000000-0000-4000-8000-0000000000e2', 'da000000-0000-4000-8000-0000000000a9') $$,
  '42501', null, 'não grava carteira em outra conta');
reset role;

select * from finish();
rollback;
