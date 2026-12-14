-- Sistema completo · fase 1: papéis padrão, papel do usuário novo e isolamento das tabelas novas.
-- Rodar: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(10);

insert into tickets.contas (id, nome, slug) values
  ('a1000000-0000-4000-8000-000000000000', 'Conta P1', 'conta-p1'),
  ('b1000000-0000-4000-8000-000000000000', 'Conta P2', 'conta-p2');

-- Conta nova já nasce com os quatro papéis padrão (sem Administrador desde a decisão 0018) (trigger contas_papeis_padrao).
select is(
  (select array_agg(nome order by nome) from tickets.papeis where conta_id = 'a1000000-0000-4000-8000-000000000000'),
  array['Atendente', 'Dono', 'Gestor', 'Supervisor'],
  'conta nova recebe os papéis padrão');

select ok(
  (select 'admin.equipe' = any(permissoes) and sistema from tickets.papeis
   where conta_id = 'a1000000-0000-4000-8000-000000000000' and nome = 'Gestor'),
  'Gestor é papel do sistema e gerencia a equipe');

select ok(
  (select not ('admin.equipe' = any(permissoes)) and 'chamados.atender' = any(permissoes) from tickets.papeis
   where conta_id = 'a1000000-0000-4000-8000-000000000000' and nome = 'Atendente'),
  'Atendente atende, mas não gerencia a equipe');

-- Rodar de novo não duplica.
do $$ begin perform tickets.criar_papeis_padrao('a1000000-0000-4000-8000-000000000000'); end $$;
select is((select count(*)::int from tickets.papeis where conta_id = 'a1000000-0000-4000-8000-000000000000'), 4,
  'criar_papeis_padrao é idempotente');

-- Usuário novo sem papel recebe o papel do perfil (trigger usuarios_papel_padrao).
insert into tickets.usuarios (id, conta_id, id_externo, nome, email, perfil) values
  ('a1000000-0000-4000-8000-0000000000a1', 'a1000000-0000-4000-8000-000000000000', 'ges', 'Gestora', 'g@exemplo.com', 'gestor'),
  ('a1000000-0000-4000-8000-0000000000a2', 'a1000000-0000-4000-8000-000000000000', 'ate', 'Atendente', 'a@exemplo.com', 'atendente'),
  ('b1000000-0000-4000-8000-0000000000a1', 'b1000000-0000-4000-8000-000000000000', 'ges', 'Gestor B', 'gb@exemplo.com', 'gestor');

select is(
  (select p.nome from tickets.usuarios u join tickets.papeis p on p.id = u.papel_id where u.id = 'a1000000-0000-4000-8000-0000000000a1'),
  'Gestor', 'gestor novo vira Gestor');
select is(
  (select p.nome from tickets.usuarios u join tickets.papeis p on p.id = u.papel_id where u.id = 'a1000000-0000-4000-8000-0000000000a2'),
  'Atendente', 'atendente novo vira Atendente');

-- Papel de outra conta é recusado (chave estrangeira composta).
select throws_ok(
  $$ update tickets.usuarios set papel_id = (select id from tickets.papeis where conta_id = 'b1000000-0000-4000-8000-000000000000' and nome = 'Gestor')
     where id = 'a1000000-0000-4000-8000-0000000000a2' $$,
  '23503', null, 'papel de outra conta é recusado');

insert into tickets.log_acessos (conta_id, usuario_id, usuario_nome, acao, sucesso) values
  ('b1000000-0000-4000-8000-000000000000', 'b1000000-0000-4000-8000-0000000000a1', 'Gestor B', 'Login (SSO)', true);

-- Como a API: papel tickets_api com a conta P1 ativa.
grant usage on schema extensions to tickets_api;
set local role tickets_api;
select set_config('app.conta_id', 'a1000000-0000-4000-8000-000000000000', true);

select is((select count(*)::int from tickets.papeis), 4, 'conta P1 vê só os próprios papéis');
select is((select count(*)::int from tickets.log_acessos), 0, 'conta P1 não vê o log de acessos da P2');
select throws_ok(
  $$ insert into tickets.papeis (conta_id, nome) values ('b1000000-0000-4000-8000-000000000000', 'Invasor') $$,
  '42501', null, 'não cria papel em outra conta');

select * from finish();
rollback;
