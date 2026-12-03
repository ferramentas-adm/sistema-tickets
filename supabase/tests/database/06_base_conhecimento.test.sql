-- Base de conhecimento por produto: códigos únicos por conta, produtos da empresa e do artigo
-- só da mesma conta, e isolamento por conta (RLS).
-- Rodar: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(8);

insert into tickets.contas (id, nome, slug) values
  ('a3000000-0000-4000-8000-000000000000', 'Conta K1', 'conta-k1'),
  ('b3000000-0000-4000-8000-000000000000', 'Conta K2', 'conta-k2');
insert into tickets.empresas_clientes (id, conta_id, id_externo, nome) values
  ('a3000000-0000-4000-8000-0000000000e1', 'a3000000-0000-4000-8000-000000000000', 'e', 'Empresa K1'),
  ('b3000000-0000-4000-8000-0000000000e1', 'b3000000-0000-4000-8000-000000000000', 'e', 'Empresa K2');
insert into tickets.produtos (id, conta_id, id_externo, nome) values
  ('a3000000-0000-4000-8000-0000000000f1', 'a3000000-0000-4000-8000-000000000000', 'terceirizacao', 'Terceirização'),
  ('b3000000-0000-4000-8000-0000000000f1', 'b3000000-0000-4000-8000-000000000000', 'terceirizacao', 'Terceirização');
insert into tickets.artigos (id, conta_id, codigo, titulo, resposta, publicado) values
  ('a3000000-0000-4000-8000-0000000000a1', 'a3000000-0000-4000-8000-000000000000', 'C-01', 'Pergunta K1', 'Resposta K1', true),
  ('b3000000-0000-4000-8000-0000000000a1', 'b3000000-0000-4000-8000-000000000000', 'C-01', 'Pergunta K2', 'Resposta K2', true);

select lives_ok(
  $$ insert into tickets.empresa_produtos (conta_id, empresa_cliente_id, produto_id)
     values ('a3000000-0000-4000-8000-000000000000', 'a3000000-0000-4000-8000-0000000000e1', 'a3000000-0000-4000-8000-0000000000f1') $$,
  'empresa recebe produto da mesma conta');
select throws_ok(
  $$ insert into tickets.empresa_produtos (conta_id, empresa_cliente_id, produto_id)
     values ('a3000000-0000-4000-8000-000000000000', 'a3000000-0000-4000-8000-0000000000e1', 'b3000000-0000-4000-8000-0000000000f1') $$,
  '23503', null, 'empresa não recebe produto de outra conta');
select throws_ok(
  $$ insert into tickets.artigo_produtos (conta_id, artigo_id, produto_id)
     values ('a3000000-0000-4000-8000-000000000000', 'a3000000-0000-4000-8000-0000000000a1', 'b3000000-0000-4000-8000-0000000000f1') $$,
  '23503', null, 'artigo não se liga a produto de outra conta');
select throws_ok(
  $$ insert into tickets.artigos (conta_id, codigo, titulo, resposta)
     values ('a3000000-0000-4000-8000-000000000000', 'C-01', 'Outra', 'Outra') $$,
  '23505', null, 'código do artigo é único na conta');

-- Como a API: papel tickets_api com a conta K1 ativa.
grant usage on schema extensions to tickets_api;
set local role tickets_api;
select set_config('app.conta_id', 'a3000000-0000-4000-8000-000000000000', true);

select is((select count(*)::int from tickets.artigos), 1, 'conta K1 vê só os próprios artigos');
select is((select count(*)::int from tickets.produtos), 1, 'conta K1 vê só os próprios produtos');
select throws_ok(
  $$ insert into tickets.artigos (conta_id, codigo, titulo, resposta)
     values ('b3000000-0000-4000-8000-000000000000', 'X-01', 'Invasão', 'Invasão') $$,
  '42501', null, 'não grava artigo em outra conta');
select is(
  (select count(*)::int from tickets.artigos where id = 'b3000000-0000-4000-8000-0000000000a1'), 0,
  'artigo de outra conta não aparece nem pelo id');

select * from finish();
rollback;
