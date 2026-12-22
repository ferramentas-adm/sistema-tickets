-- Quem responde contatos e quem responde chamados: o que cada cargo libera e o que o banco recusa.
-- Desde a migration 20261220000100: Auditoria só contatos; o cargo de chamados se chama Encarregado.
-- Rodar: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(14);

insert into tickets.contas (id, nome, slug) values ('dc000000-0000-4000-8000-000000000001', 'Conta Responde', 'conta-responde');
select results_eq(
  $$ select nome, atende_contatos, atende_chamados from tickets.cargos where conta_id = 'dc000000-0000-4000-8000-000000000001' order by ordem $$,
  $$ values ('Project Manager'::text, true, false), ('Auditoria', true, false), ('TI', true, false), ('Analista de CRM', true, false), ('Encarregado', false, true) $$,
  'contatos: PM, Auditoria, TI e CRM; chamados: só o Encarregado');
select is((select count(*)::int from tickets.cargos where nome = 'Responsável' or (nome = 'Auditoria' and atende_chamados)), 0, 'nenhuma conta ficou com o cargo Responsável nem com Auditoria nos chamados');

insert into tickets.filas (id, conta_id, nome, nivel) values
  ('dc000000-0000-4000-8000-0000000000f1', 'dc000000-0000-4000-8000-000000000001', 'Básico', 'N1');
insert into tickets.empresas_clientes (id, conta_id, id_externo, nome) values
  ('dc000000-0000-4000-8000-0000000000e1', 'dc000000-0000-4000-8000-000000000001', 'e1', 'Empresa 1');
insert into tickets.usuarios (id, conta_id, id_externo, nome, email, perfil, empresa_cliente_id) values
  ('dc000000-0000-4000-8000-0000000000a1', 'dc000000-0000-4000-8000-000000000001', 'pm', 'Paula PM', 'pm@exemplo.com', 'atendente', null),
  ('dc000000-0000-4000-8000-0000000000a2', 'dc000000-0000-4000-8000-000000000001', 'aud', 'Alice Auditoria', 'aud@exemplo.com', 'atendente', null),
  ('dc000000-0000-4000-8000-0000000000a3', 'dc000000-0000-4000-8000-000000000001', 'resp', 'Rui Encarregado', 'resp@exemplo.com', 'atendente', null),
  ('dc000000-0000-4000-8000-0000000000a4', 'dc000000-0000-4000-8000-000000000001', 'op', 'Gil Operador', 'op@exemplo.com', 'gestor', null),
  ('dc000000-0000-4000-8000-0000000000b1', 'dc000000-0000-4000-8000-000000000001', 'cli', 'Cliente', 'cli@exemplo.com', 'cliente', 'dc000000-0000-4000-8000-0000000000e1');
update tickets.usuarios set papel_id = (select id from tickets.papeis where conta_id = 'dc000000-0000-4000-8000-000000000001' and nome = 'Dono')
where id = 'dc000000-0000-4000-8000-0000000000a4';
insert into tickets.usuario_cargos (conta_id, usuario_id, cargo_id)
select g.conta_id, x.u::uuid, g.id from (values
  ('dc000000-0000-4000-8000-0000000000a1', 'Project Manager'),
  ('dc000000-0000-4000-8000-0000000000a2', 'Auditoria'),
  ('dc000000-0000-4000-8000-0000000000a3', 'Encarregado')) x(u, cargo)
join tickets.cargos g on g.conta_id = 'dc000000-0000-4000-8000-000000000001' and g.nome = x.cargo;
insert into tickets.tickets (id, conta_id, assunto, descricao, nivel, fila_id, empresa_cliente_id, aberto_por_id) values
  ('dc000000-0000-4000-8000-000000000101', 'dc000000-0000-4000-8000-000000000001', 'Cancelamento', 'Quero cancelar o serviço.', 'N1',
   'dc000000-0000-4000-8000-0000000000f1', 'dc000000-0000-4000-8000-0000000000e1', 'dc000000-0000-4000-8000-0000000000b1');

create function pg_temp.passar(p_fim text) returns void language sql as $$
  update tickets.tickets set responsavel_id = ('dc000000-0000-4000-8000-0000000000' || p_fim)::uuid where id = 'dc000000-0000-4000-8000-000000000101' $$;
create function pg_temp.escrever(p_fim text, p_tipo text) returns void language sql as $$
  insert into tickets.ticket_mensagens (conta_id, ticket_id, autor_id, tipo, corpo)
  values ('dc000000-0000-4000-8000-000000000001', 'dc000000-0000-4000-8000-000000000101',
          ('dc000000-0000-4000-8000-0000000000' || p_fim)::uuid, p_tipo::tickets.tipo_mensagem, 'texto') $$;

-- ---------------------------------------------------------------- responsável
select throws_ok($$ select pg_temp.passar('a1') $$, '23514', null, 'PM não fica responsável por chamado');
select throws_ok($$ select pg_temp.passar('a4') $$, '23514', null, 'Operador sem cargo também não');
select throws_ok($$ select pg_temp.passar('a2') $$, '23514', null, 'Auditoria não fica responsável por chamado');
select lives_ok($$ select pg_temp.passar('a3') $$, 'Encarregado fica');

-- ---------------------------------------------------------------- resposta ao cliente
select throws_ok($$ select pg_temp.escrever('a1', 'publica') $$, '23514', null, 'PM não responde ao cliente no chamado');
select throws_ok($$ select pg_temp.escrever('a4', 'publica') $$, '23514', null, 'Operador sem cargo também não');
select throws_ok($$ select pg_temp.escrever('a2', 'publica') $$, '23514', null, 'Auditoria não responde ao cliente no chamado');
select lives_ok($$ select pg_temp.escrever('a3', 'publica') $$, 'Encarregado responde');
select lives_ok($$ select pg_temp.escrever('b1', 'publica') $$, 'o cliente escreve no próprio chamado');
select lives_ok($$ select pg_temp.escrever('a1', 'nota_interna') $$, 'nota interna não é resposta: qualquer pessoa da equipe escreve');

-- ---------------------------------------------------------------- quem perde o cargo
delete from tickets.usuario_cargos where usuario_id = 'dc000000-0000-4000-8000-0000000000a3';
select throws_ok($$ select pg_temp.escrever('a3', 'publica') $$, '23514', null, 'sem o cargo, deixa de responder na hora');
select lives_ok(
  $$ update tickets.tickets set prioridade = 'alta' where id = 'dc000000-0000-4000-8000-000000000101' $$,
  'o chamado que já era dele continua editável');

select * from finish();
rollback;
