-- Etapa 2 · Isolamento entre contas, numeração e auditoria imutável.
-- Rodar: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(12);

-- Duas contas de teste (A e B), cada uma com fila, categoria, empresa e usuário.
insert into tickets.contas (id, nome, slug) values
  ('a0000000-0000-4000-8000-000000000000', 'Conta A', 'conta-a'),
  ('b0000000-0000-4000-8000-000000000000', 'Conta B', 'conta-b');

insert into tickets.filas (id, conta_id, nome, nivel) values
  ('a0000000-0000-4000-8000-0000000000f1', 'a0000000-0000-4000-8000-000000000000', 'N1', 'N1'),
  ('b0000000-0000-4000-8000-0000000000f1', 'b0000000-0000-4000-8000-000000000000', 'N1', 'N1');

insert into tickets.categorias (id, conta_id, nome, nivel_padrao, fila_padrao_id) values
  ('a0000000-0000-4000-8000-0000000000ca', 'a0000000-0000-4000-8000-000000000000', 'Cat', 'N1', 'a0000000-0000-4000-8000-0000000000f1'),
  ('b0000000-0000-4000-8000-0000000000ca', 'b0000000-0000-4000-8000-000000000000', 'Cat', 'N1', 'b0000000-0000-4000-8000-0000000000f1');

insert into tickets.empresas_clientes (id, conta_id, id_externo, nome) values
  ('a0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-000000000000', 'emp-1', 'Empresa A1'),
  ('b0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-000000000000', 'emp-1', 'Empresa B1');

-- Chave estrangeira composta: chamado da conta A apontando para categoria da conta B.
select throws_ok(
  $$ insert into tickets.tickets (conta_id, empresa_cliente_id, assunto, descricao, categoria_id, nivel, fila_id)
     values ('a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000e1',
             'Assunto de teste', 'Descrição de teste longa',
             'b0000000-0000-4000-8000-0000000000ca', 'N1', 'a0000000-0000-4000-8000-0000000000f1') $$,
  '23503', null, 'referência a categoria de outra conta é recusada');

select throws_ok(
  $$ insert into tickets.usuarios (conta_id, id_externo, nome, email, perfil)
     values ('a0000000-0000-4000-8000-000000000000', 'u-x', 'Cliente', 'c@exemplo.com', 'cliente') $$,
  '23514', null, 'cliente sem empresa é recusado');

-- A partir daqui, como a API: papel tickets_api com a conta A ativa.
-- (Só no teste: o papel precisa enxergar as funções do pgTAP. O rollback desfaz.)
grant usage on schema extensions to tickets_api;
set local role tickets_api;
select set_config('app.conta_id', 'a0000000-0000-4000-8000-000000000000', true);

select is((select count(*)::int from tickets.filas), 1, 'conta A vê só as próprias filas');
select is((select count(*)::int from tickets.contas), 1, 'conta A vê só a própria conta');
select is((select count(*)::int from tickets.filas where conta_id = 'b0000000-0000-4000-8000-000000000000'),
          0, 'filtrar pela conta B não revela nada');

select throws_ok(
  $$ insert into tickets.filas (conta_id, nome, nivel)
     values ('b0000000-0000-4000-8000-000000000000', 'Invasora', 'N2') $$,
  '42501', null, 'não grava linha em outra conta');

select is_empty(
  $$ update tickets.filas set nome = 'x' where conta_id = 'b0000000-0000-4000-8000-000000000000' returning id $$,
  'não altera linha de outra conta');

-- Numeração sequencial por conta
insert into tickets.tickets (conta_id, empresa_cliente_id, assunto, descricao, categoria_id, nivel, fila_id)
select 'a0000000-0000-4000-8000-000000000000', 'a0000000-0000-4000-8000-0000000000e1',
       'Chamado ' || g, 'Descrição de teste longa',
       'a0000000-0000-4000-8000-0000000000ca', 'N1', 'a0000000-0000-4000-8000-0000000000f1'
from generate_series(1, 2) g;

select results_eq(
  $$ select numero from tickets.tickets order by numero $$,
  array[1, 2], 'conta A numera 1, 2');

select set_config('app.conta_id', 'b0000000-0000-4000-8000-000000000000', true);
insert into tickets.tickets (conta_id, empresa_cliente_id, assunto, descricao, categoria_id, nivel, fila_id)
values ('b0000000-0000-4000-8000-000000000000', 'b0000000-0000-4000-8000-0000000000e1',
        'Chamado B', 'Descrição de teste longa',
        'b0000000-0000-4000-8000-0000000000ca', 'N1', 'b0000000-0000-4000-8000-0000000000f1');
select results_eq($$ select numero from tickets.tickets $$, array[1], 'conta B começa em 1');

-- Auditoria imutável
insert into tickets.ticket_eventos (conta_id, ticket_id, tipo)
select conta_id, id, 'criado' from tickets.tickets;

select throws_ok($$ update tickets.ticket_eventos set para = 'x' $$, '42501', null,
                 'API não tem permissão de alterar eventos');
reset role;
select throws_ok($$ update tickets.ticket_eventos set para = 'x' $$, 'P0001', null,
                 'nem o dono altera eventos');
select throws_ok($$ delete from tickets.ticket_eventos $$, 'P0001', null,
                 'nem o dono apaga eventos');

select * from finish();
rollback;
