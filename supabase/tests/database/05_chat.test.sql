-- Sistema completo · fase 2: numeração de conversas por conta, uma conversa aberta por cliente,
-- ordem das mensagens e isolamento das tabelas do chat.
-- Rodar: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(8);

insert into tickets.contas (id, nome, slug) values
  ('a2000000-0000-4000-8000-000000000000', 'Conta C1', 'conta-c1'),
  ('b2000000-0000-4000-8000-000000000000', 'Conta C2', 'conta-c2');
insert into tickets.empresas_clientes (id, conta_id, id_externo, nome) values
  ('a2000000-0000-4000-8000-0000000000e1', 'a2000000-0000-4000-8000-000000000000', 'e', 'Empresa C1'),
  ('b2000000-0000-4000-8000-0000000000e1', 'b2000000-0000-4000-8000-000000000000', 'e', 'Empresa C2');
insert into tickets.usuarios (id, conta_id, id_externo, nome, email, perfil, empresa_cliente_id) values
  ('a2000000-0000-4000-8000-0000000000c1', 'a2000000-0000-4000-8000-000000000000', 'c1', 'Cliente 1', 'c1@exemplo.com', 'cliente', 'a2000000-0000-4000-8000-0000000000e1'),
  ('a2000000-0000-4000-8000-0000000000c2', 'a2000000-0000-4000-8000-000000000000', 'c2', 'Cliente 2', 'c2@exemplo.com', 'cliente', 'a2000000-0000-4000-8000-0000000000e1'),
  ('b2000000-0000-4000-8000-0000000000c1', 'b2000000-0000-4000-8000-000000000000', 'c1', 'Cliente B', 'cb@exemplo.com', 'cliente', 'b2000000-0000-4000-8000-0000000000e1');

insert into tickets.chats (id, conta_id, cliente_id) values
  ('a2000000-0000-4000-8000-0000000000d1', 'a2000000-0000-4000-8000-000000000000', 'a2000000-0000-4000-8000-0000000000c1'),
  ('a2000000-0000-4000-8000-0000000000d2', 'a2000000-0000-4000-8000-000000000000', 'a2000000-0000-4000-8000-0000000000c2'),
  ('b2000000-0000-4000-8000-0000000000d1', 'b2000000-0000-4000-8000-000000000000', 'b2000000-0000-4000-8000-0000000000c1');

select is(
  (select array_agg(numero order by numero) from tickets.chats where conta_id = 'a2000000-0000-4000-8000-000000000000'),
  array[1, 2], 'conversas numeradas em sequência na conta C1');
select is((select numero from tickets.chats where id = 'b2000000-0000-4000-8000-0000000000d1'), 1,
  'a conta C2 tem a própria numeração');

select throws_ok(
  $$ insert into tickets.chats (conta_id, cliente_id) values ('a2000000-0000-4000-8000-000000000000', 'a2000000-0000-4000-8000-0000000000c1') $$,
  '23505', null, 'cliente com conversa aberta não abre outra');

select throws_ok(
  $$ update tickets.chats set status = 'em_atendimento' where id = 'a2000000-0000-4000-8000-0000000000d1' $$,
  '23514', null, 'em atendimento exige atendente');

-- Várias mensagens na mesma transação ficam na ordem em que foram gravadas.
insert into tickets.chat_mensagens (conta_id, chat_id, autor, texto) values ('a2000000-0000-4000-8000-000000000000', 'a2000000-0000-4000-8000-0000000000d1', 'bot', 'primeira');
insert into tickets.chat_mensagens (conta_id, chat_id, autor, texto) values ('a2000000-0000-4000-8000-000000000000', 'a2000000-0000-4000-8000-0000000000d1', 'sistema', 'segunda');
select is(
  (select array_agg(texto order by criado_em) from tickets.chat_mensagens where chat_id = 'a2000000-0000-4000-8000-0000000000d1'),
  array['primeira', 'segunda'], 'mensagens da mesma transação mantêm a ordem');

-- Como a API: papel tickets_api com a conta C1 ativa.
grant usage on schema extensions to tickets_api;
set local role tickets_api;
select set_config('app.conta_id', 'a2000000-0000-4000-8000-000000000000', true);

select is((select count(*)::int from tickets.chats), 2, 'conta C1 vê só as próprias conversas');
select throws_ok(
  $$ insert into tickets.chat_mensagens (conta_id, chat_id, autor, texto)
     values ('b2000000-0000-4000-8000-000000000000', 'b2000000-0000-4000-8000-0000000000d1', 'cliente', 'invasão') $$,
  '42501', null, 'não grava mensagem em conversa de outra conta');
select throws_ok(
  $$ delete from tickets.chat_mensagens $$,
  '42501', null, 'mensagens do chat não podem ser apagadas pela API');

select * from finish();
rollback;
