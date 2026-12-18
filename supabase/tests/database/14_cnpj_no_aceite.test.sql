-- CNPJ no aceite do convite (decisão 0025): convite de cliente sem empresa, etiqueta "Novo" e isolamento.
-- Rodar: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(14);

insert into tickets.contas (id, nome, slug) values
  ('c1400000-0000-4000-8000-000000000001', 'Conta A (aceite)', 'aceite-a-t14'),
  ('c1400000-0000-4000-8000-000000000002', 'Conta B (aceite)', 'aceite-b-t14');
insert into tickets.papeis (id, conta_id, nome) values
  ('c1400000-0000-4000-8000-0000000000a1', 'c1400000-0000-4000-8000-000000000001', 'Atendente')
  on conflict do nothing;
insert into tickets.empresas_clientes (id, conta_id, id_externo, nome) values
  ('c1400000-0000-4000-8000-0000000000e1', 'c1400000-0000-4000-8000-000000000001', 'local:t14-1', 'Empresa com convite');

-- Convite só com o e-mail.
select lives_ok(
  $$ insert into tickets.convites_equipe (id, conta_id, email, tipo, token_hash, expira_em) values
     ('c1400000-0000-4000-8000-0000000000f1', 'c1400000-0000-4000-8000-000000000001', 'so-email@exemplo.com', 'cliente', 'hash-t14-1', now() + interval '7 days') $$,
  'convite de cliente sem empresa é aceito');
select is((select tipo from tickets.convite_por_hash('hash-t14-1')), 'cliente', 'convite_por_hash devolve o tipo');
select is((select empresa_cliente_id from tickets.convite_por_hash('hash-t14-1')), null, 'e vem sem empresa cliente');
select throws_ok(
  $$ insert into tickets.convites_equipe (conta_id, email, tipo, token_hash, expira_em) values
     ('c1400000-0000-4000-8000-000000000001', 'so-email@exemplo.com', 'cliente', 'hash-t14-2', now() + interval '7 days') $$,
  '23505', null, 'um convite sem empresa pendente por e-mail');

-- O tipo protege os dois lados.
select throws_ok(
  $$ insert into tickets.convites_equipe (conta_id, email, tipo, token_hash, expira_em) values
     ('c1400000-0000-4000-8000-000000000001', 'equipe@exemplo.com', 'equipe', 'hash-t14-3', now()) $$,
  '23514', null, 'convite de equipe sem papel é recusado');
select throws_ok(
  $$ insert into tickets.convites_equipe (conta_id, email, tipo, papel_id, token_hash, expira_em)
     select conta_id, 'misto@exemplo.com', 'cliente', id, 'hash-t14-4', now() from tickets.papeis
     where conta_id = 'c1400000-0000-4000-8000-000000000001' limit 1 $$,
  '23514', null, 'convite de cliente com papel é recusado');
insert into tickets.convites_equipe (id, conta_id, email, empresa_cliente_id, token_hash, expira_em) values
  ('c1400000-0000-4000-8000-0000000000f2', 'c1400000-0000-4000-8000-000000000001', 'com-empresa@exemplo.com',
   'c1400000-0000-4000-8000-0000000000e1', 'hash-t14-5', now() + interval '7 days');
select is((select tipo from tickets.convites_equipe where token_hash = 'hash-t14-5'), 'cliente',
  'o convite pela empresa, gravado como antes, vira de cliente sozinho');

-- Etiqueta "Novo": a data do primeiro aceite.
select is((select convite_aceito_em from tickets.empresas_clientes where id = 'c1400000-0000-4000-8000-0000000000e1'), null,
  'antes do aceite a empresa não tem data');
update tickets.convites_equipe set aceito_em = '2026-12-20 12:00+00' where token_hash = 'hash-t14-5';
select is((select convite_aceito_em from tickets.empresas_clientes where id = 'c1400000-0000-4000-8000-0000000000e1'), '2026-12-20 12:00+00'::timestamptz,
  'o aceite marca a empresa');
insert into tickets.convites_equipe (conta_id, email, empresa_cliente_id, token_hash, expira_em) values
  ('c1400000-0000-4000-8000-000000000001', 'segunda@exemplo.com', 'c1400000-0000-4000-8000-0000000000e1', 'hash-t14-6', now() + interval '7 days');
update tickets.convites_equipe set aceito_em = '2026-12-22 12:00+00' where token_hash = 'hash-t14-6';
select is((select convite_aceito_em from tickets.empresas_clientes where id = 'c1400000-0000-4000-8000-0000000000e1'), '2026-12-20 12:00+00'::timestamptz,
  'a segunda pessoa não muda a data');

-- Como a API: grava na própria conta e não alcança a outra.
grant usage on schema extensions to tickets_api;
set local role tickets_api;
select set_config('app.conta_id', 'c1400000-0000-4000-8000-000000000002', true);
select is((select count(*)::int from tickets.convites_equipe where token_hash like 'hash-t14-%'), 0, 'a outra conta não vê os convites');
select throws_ok(
  $$ insert into tickets.convites_equipe (conta_id, email, tipo, token_hash, expira_em) values
     ('c1400000-0000-4000-8000-000000000001', 'invasor@exemplo.com', 'cliente', 'hash-t14-7', now()) $$,
  '42501', null, 'nem grava convite na conta alheia');
select set_config('app.conta_id', 'c1400000-0000-4000-8000-000000000001', true);
select lives_ok(
  $$ insert into tickets.usuarios (conta_id, id_externo, empresa_cliente_id, nome, email, perfil, telefone, cargo_na_empresa) values
     ('c1400000-0000-4000-8000-000000000001', 'auth:t14', 'c1400000-0000-4000-8000-0000000000e1', 'Caio', 'caio-t14@exemplo.com', 'cliente', '(11) 99999-0000', 'Sócio') $$,
  'a API grava o telefone e o cargo do cliente');
select lives_ok(
  $$ update tickets.convites_equipe set empresa_cliente_id = 'c1400000-0000-4000-8000-0000000000e1', aceito_em = now() where token_hash = 'hash-t14-1' $$,
  'o aceite grava no convite a empresa criada');

select * from finish();
rollback;
