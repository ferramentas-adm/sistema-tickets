-- Convite que voltou: o webhook marca só o convite pendente certo, e as contas continuam isoladas.
-- Rodar: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(11);

insert into tickets.contas (id, nome, slug) values
  ('c1800000-0000-4000-8000-000000000001', 'Conta Convite 1', 'conta-convite-1'),
  ('c1800000-0000-4000-8000-000000000002', 'Conta Convite 2', 'conta-convite-2');
insert into tickets.convites_equipe (id, conta_id, email, tipo, token_hash, expira_em, aceito_em, revogado_em) values
  ('c1800000-0000-4000-8000-0000000000a1', 'c1800000-0000-4000-8000-000000000001', 'errado@exemplo.com', 'cliente', 'h18-1', now() + interval '7 days', null, null),
  ('c1800000-0000-4000-8000-0000000000a2', 'c1800000-0000-4000-8000-000000000001', 'aceito@exemplo.com', 'cliente', 'h18-2', now() + interval '7 days', now(), null),
  ('c1800000-0000-4000-8000-0000000000a3', 'c1800000-0000-4000-8000-000000000001', 'revogado@exemplo.com', 'cliente', 'h18-3', now() + interval '7 days', null, now()),
  ('c1800000-0000-4000-8000-0000000000b1', 'c1800000-0000-4000-8000-000000000002', 'errado@exemplo.com', 'cliente', 'h18-4', now() + interval '7 days', null, null);

select throws_ok($$ update tickets.convites_equipe set email_devolvido_em = now() where token_hash = 'h18-1' $$, '23514', null, 'data sem motivo é recusada');
select throws_ok($$ update tickets.convites_equipe set email_devolvido_em = now(), email_devolvido_motivo = 'outro' where token_hash = 'h18-1' $$,
  '23514', null, 'motivo fora da lista é recusado');
select ok(not has_function_privilege('anon', 'tickets.registrar_convite_devolvido(uuid, text[], text)', 'execute'), 'anon não chama a função');

grant usage on schema extensions to tickets_api;
set local role tickets_api;
select is(tickets.registrar_convite_devolvido('c1800000-0000-4000-8000-0000000000a1', array['outra@exemplo.com'], 'recusado'), false,
  'destinatário diferente do convite não marca');
select is(tickets.registrar_convite_devolvido('c1800000-0000-4000-8000-0000000000a1', array['errado@exemplo.com'], 'recusado'), true, 'marca o convite pendente');
select is(tickets.registrar_convite_devolvido('c1800000-0000-4000-8000-0000000000a1', array['errado@exemplo.com'], 'bloqueado'), false, 'o aviso repetido não muda nada');
select is(tickets.registrar_convite_devolvido('c1800000-0000-4000-8000-0000000000a2', array['aceito@exemplo.com'], 'recusado'), false, 'convite aceito não é marcado');
select is(tickets.registrar_convite_devolvido('c1800000-0000-4000-8000-0000000000a3', array['revogado@exemplo.com'], 'recusado'), false, 'convite revogado não é marcado');
select is(tickets.registrar_convite_devolvido(gen_random_uuid(), array['errado@exemplo.com'], 'recusado'), false, 'convite de outro ambiente não dá erro');

select set_config('app.conta_id', 'c1800000-0000-4000-8000-000000000001', true);
select is((select email_devolvido_motivo from tickets.convites_equipe where token_hash = 'h18-1'), 'recusado', 'a conta vê o motivo');
select set_config('app.conta_id', 'c1800000-0000-4000-8000-000000000002', true);
select is((select count(*)::int from tickets.convites_equipe where email_devolvido_em is not null), 0, 'a outra conta, com o mesmo e-mail, não é afetada');
reset role;

select * from finish();
rollback;
