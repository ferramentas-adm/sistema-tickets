-- Sistema completo · fase 1: papéis padrão, papel do usuário novo e isolamento das tabelas novas.
-- Rodar: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(17);

insert into tickets.contas (id, nome, slug) values
  ('a1000000-0000-4000-8000-000000000000', 'Conta P1', 'conta-p1'),
  ('b1000000-0000-4000-8000-000000000000', 'Conta P2', 'conta-p2');

-- Conta nova nasce só com os dois papéis: Dono (Operador) e Atendente (Colaborador), decisão 0022 (trigger contas_papeis_padrao).
select is(
  (select array_agg(nome order by nome) from tickets.papeis where conta_id = 'a1000000-0000-4000-8000-000000000000'),
  array['Atendente', 'Dono'],
  'conta nova recebe só Operador e Colaborador');
select is((select count(*)::int from tickets.papeis where nome not in ('Dono', 'Atendente')), 0, 'nenhuma conta ficou com outro papel');
select is((select count(*)::int from tickets.usuarios u left join tickets.papeis p on p.id = u.papel_id
  where u.perfil <> 'cliente' and (p.id is null or (u.perfil = 'gestor') <> (p.nome = 'Dono'))), 0,
  'toda a equipe tem papel, e só o Operador tem o perfil que administra');

select ok(
  (select 'admin.equipe' = any(permissoes) and sistema from tickets.papeis
   where conta_id = 'a1000000-0000-4000-8000-000000000000' and nome = 'Dono'),
  'Dono é papel do sistema e gerencia a equipe');

select ok(
  (select not ('admin.equipe' = any(permissoes)) and 'chamados.atender' = any(permissoes) from tickets.papeis
   where conta_id = 'a1000000-0000-4000-8000-000000000000' and nome = 'Atendente'),
  'Atendente atende, mas não gerencia a equipe');

-- O banco recusa outro papel e recusa administração fora do Operador.
select throws_ok($$ insert into tickets.papeis (conta_id, nome) values ('a1000000-0000-4000-8000-000000000000', 'Gestor') $$,
  '23514', null, 'não dá para criar outro papel');
select throws_ok($$ update tickets.papeis set permissoes = permissoes || array['admin.conta']
  where conta_id = 'a1000000-0000-4000-8000-000000000000' and nome = 'Atendente' $$,
  '23514', null, 'Colaborador não recebe permissão de administração');
select lives_ok($$ update tickets.papeis set permissoes = permissoes || array['relatorios.ver']
  where conta_id = 'a1000000-0000-4000-8000-000000000000' and nome = 'Atendente' $$, 'as outras permissões o Operador pode dar');

-- Rodar de novo não duplica.
do $$ begin perform tickets.criar_papeis_padrao('a1000000-0000-4000-8000-000000000000'); end $$;
select is((select count(*)::int from tickets.papeis where conta_id = 'a1000000-0000-4000-8000-000000000000'), 2,
  'criar_papeis_padrao é idempotente');

-- Usuário novo sem papel é sempre Colaborador, mesmo que a origem (SSO) diga "gestor" (trigger usuarios_papel_padrao).
insert into tickets.usuarios (id, conta_id, id_externo, nome, email, perfil) values
  ('a1000000-0000-4000-8000-0000000000a1', 'a1000000-0000-4000-8000-000000000000', 'ges', 'Veio do SSO', 'g@exemplo.com', 'gestor'),
  ('a1000000-0000-4000-8000-0000000000a2', 'a1000000-0000-4000-8000-000000000000', 'ate', 'Atendente', 'a@exemplo.com', 'atendente'),
  ('b1000000-0000-4000-8000-0000000000a1', 'b1000000-0000-4000-8000-000000000000', 'ges', 'Pessoa B', 'gb@exemplo.com', 'gestor');

select is(
  (select p.nome || ' ' || u.perfil from tickets.usuarios u join tickets.papeis p on p.id = u.papel_id where u.id = 'a1000000-0000-4000-8000-0000000000a1'),
  'Atendente atendente', 'perfil gestor vindo de fora não vira Operador');
select is(
  (select p.nome from tickets.usuarios u join tickets.papeis p on p.id = u.papel_id where u.id = 'a1000000-0000-4000-8000-0000000000a2'),
  'Atendente', 'atendente novo vira Atendente');

-- O perfil acompanha o papel: vira Dono, administra; deixa de ser, não administra.
update tickets.usuarios set papel_id = (select id from tickets.papeis where conta_id = 'a1000000-0000-4000-8000-000000000000' and nome = 'Dono')
where id = 'a1000000-0000-4000-8000-0000000000a2';
select is((select perfil::text from tickets.usuarios where id = 'a1000000-0000-4000-8000-0000000000a2'), 'gestor', 'quem vira Operador passa a administrar');
update tickets.usuarios set papel_id = (select id from tickets.papeis where conta_id = 'a1000000-0000-4000-8000-000000000000' and nome = 'Atendente')
where id = 'a1000000-0000-4000-8000-0000000000a2';
select is((select perfil::text from tickets.usuarios where id = 'a1000000-0000-4000-8000-0000000000a2'), 'atendente', 'quem deixa de ser Operador deixa de administrar');

-- Papel de outra conta é recusado (chave estrangeira composta).
select throws_ok(
  $$ update tickets.usuarios set papel_id = (select id from tickets.papeis where conta_id = 'b1000000-0000-4000-8000-000000000000' and nome = 'Atendente')
     where id = 'a1000000-0000-4000-8000-0000000000a2' $$,
  '23503', null, 'papel de outra conta é recusado');

insert into tickets.log_acessos (conta_id, usuario_id, usuario_nome, acao, sucesso) values
  ('b1000000-0000-4000-8000-000000000000', 'b1000000-0000-4000-8000-0000000000a1', 'Pessoa B', 'Login (SSO)', true);

-- Como a API: papel tickets_api com a conta P1 ativa.
grant usage on schema extensions to tickets_api;
set local role tickets_api;
select set_config('app.conta_id', 'a1000000-0000-4000-8000-000000000000', true);

select is((select count(*)::int from tickets.papeis), 2, 'conta P1 vê só os próprios papéis');
select is((select count(*)::int from tickets.log_acessos), 0, 'conta P1 não vê o log de acessos da P2');
select throws_ok(
  $$ insert into tickets.papeis (conta_id, nome) values ('b1000000-0000-4000-8000-000000000000', 'Dono') $$,
  '42501', null, 'não cria papel em outra conta');

select * from finish();
rollback;
