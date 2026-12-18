-- Contatos: entrega na PM da carteira, quem pode responder e ser responsável, conversa que não se altera e
-- isolamento por conta. Desenho: docs/designs/contatos-atendimento.md.
-- Rodar: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(34);

insert into tickets.contas (id, nome, slug) values
  ('cc000000-0000-4000-8000-000000000001', 'Conta Contatos', 'conta-contatos'),
  ('cc000000-0000-4000-8000-000000000002', 'Outra Conta', 'outra-conta-contatos');

-- ---------------------------------------------------------------- assuntos padrão
select results_eq(
  $$ select nome, prioridade::text, pede_briefing from tickets.assuntos_contato where conta_id = 'cc000000-0000-4000-8000-000000000001' order by ordem $$,
  $$ values ('Alinhamento da operação'::text, 'alta'::text, true), ('Resultados e relatórios', 'alta', true), ('Reuniões', 'normal', false),
            ('Dúvida de uso', 'normal', false), ('Treinamento da equipe', 'baixa', true), ('Outros', 'normal', false) $$,
  'conta nova nasce com os 6 assuntos, na ordem');
select is((select count(*)::int from tickets.contas c where not exists (select 1 from tickets.assuntos_contato a where a.conta_id = c.id)), 0,
  'nenhuma conta ficou sem assunto');
select throws_ok(
  $$ insert into tickets.assuntos_contato (conta_id, nome, ordem) values ('cc000000-0000-4000-8000-000000000001', 'REUNIÕES', 9) $$,
  '23505', null, 'assunto repetido é recusado, sem diferenciar maiúsculas');

-- ---------------------------------------------------------------- pessoas e empresas
insert into tickets.empresas_clientes (id, conta_id, id_externo, nome) values
  ('cc000000-0000-4000-8000-0000000000e1', 'cc000000-0000-4000-8000-000000000001', 'e1', 'Empresa 1'),
  ('cc000000-0000-4000-8000-0000000000e2', 'cc000000-0000-4000-8000-000000000001', 'e2', 'Empresa sem PM'),
  ('cc000000-0000-4000-8000-0000000000e9', 'cc000000-0000-4000-8000-000000000002', 'e9', 'Empresa da outra conta');
insert into tickets.usuarios (id, conta_id, id_externo, nome, email, perfil, empresa_cliente_id) values
  ('cc000000-0000-4000-8000-0000000000a1', 'cc000000-0000-4000-8000-000000000001', 'pm1', 'Paula PM', 'pm1@exemplo.com', 'atendente', null),
  ('cc000000-0000-4000-8000-0000000000a2', 'cc000000-0000-4000-8000-000000000001', 'pm2', 'Priscila PM', 'pm2@exemplo.com', 'atendente', null),
  ('cc000000-0000-4000-8000-0000000000a3', 'cc000000-0000-4000-8000-000000000001', 'ti', 'Tiago TI', 'ti@exemplo.com', 'atendente', null),
  ('cc000000-0000-4000-8000-0000000000a4', 'cc000000-0000-4000-8000-000000000001', 'enc', 'Rui Encarregado', 'enc@exemplo.com', 'atendente', null),
  ('cc000000-0000-4000-8000-0000000000a5', 'cc000000-0000-4000-8000-000000000001', 'op', 'Olga Operadora', 'op@exemplo.com', 'gestor', null),
  ('cc000000-0000-4000-8000-0000000000b1', 'cc000000-0000-4000-8000-000000000001', 'cli1', 'Carla Cliente', 'cli1@exemplo.com', 'cliente', 'cc000000-0000-4000-8000-0000000000e1'),
  ('cc000000-0000-4000-8000-0000000000b2', 'cc000000-0000-4000-8000-000000000001', 'cli2', 'Caio Cliente', 'cli2@exemplo.com', 'cliente', 'cc000000-0000-4000-8000-0000000000e2'),
  ('cc000000-0000-4000-8000-0000000000b9', 'cc000000-0000-4000-8000-000000000002', 'cli9', 'Cliente de fora', 'cli9@exemplo.com', 'cliente', 'cc000000-0000-4000-8000-0000000000e9');
update tickets.usuarios set papel_id = (select id from tickets.papeis where conta_id = 'cc000000-0000-4000-8000-000000000001' and nome = 'Dono')
where id = 'cc000000-0000-4000-8000-0000000000a5';

create function pg_temp.cargo(p_fim text, p_cargo text) returns void language sql as $$
  insert into tickets.usuario_cargos (conta_id, usuario_id, cargo_id)
  select conta_id, ('cc000000-0000-4000-8000-0000000000' || p_fim)::uuid, id from tickets.cargos
  where conta_id = 'cc000000-0000-4000-8000-000000000001' and nome = p_cargo $$;
create function pg_temp.carteira(p_empresa text, p_fim text) returns void language sql as $$
  insert into tickets.carteira_clientes (conta_id, empresa_cliente_id, usuario_id)
  values ('cc000000-0000-4000-8000-000000000001', ('cc000000-0000-4000-8000-0000000000' || p_empresa)::uuid, ('cc000000-0000-4000-8000-0000000000' || p_fim)::uuid) $$;
-- Abre um contato do cliente e entrega, como a API faz. Devolve o final do id do responsável.
create function pg_temp.abrir(p_id text, p_empresa text, p_cliente text) returns text language plpgsql as $$
begin
  insert into tickets.contatos (id, conta_id, origem, empresa_cliente_id, cliente_id, assunto_id)
  values (('cc000000-0000-4000-8000-000000000' || p_id)::uuid, 'cc000000-0000-4000-8000-000000000001', 'cliente',
          ('cc000000-0000-4000-8000-0000000000' || p_empresa)::uuid, ('cc000000-0000-4000-8000-0000000000' || p_cliente)::uuid,
          (select id from tickets.assuntos_contato where conta_id = 'cc000000-0000-4000-8000-000000000001' and nome = 'Outros'));
  perform tickets.entregar_contatos('cc000000-0000-4000-8000-000000000001', ('cc000000-0000-4000-8000-0000000000' || p_empresa)::uuid);
  return pg_temp.com(p_id);
end $$;
create function pg_temp.com(p_id text) returns text language sql as $$
  select right(responsavel_id::text, 2) from tickets.contatos where id = ('cc000000-0000-4000-8000-000000000' || p_id)::uuid $$;
create function pg_temp.escrever(p_id text, p_fim text, p_lado text default 'time') returns void language sql as $$
  insert into tickets.contato_tramites (conta_id, contato_id, tipo, lado, autor_id, corpo)
  values ('cc000000-0000-4000-8000-000000000001', ('cc000000-0000-4000-8000-000000000' || p_id)::uuid, 'mensagem', p_lado,
          ('cc000000-0000-4000-8000-0000000000' || p_fim)::uuid, 'texto') $$;
create function pg_temp.passar(p_id text, p_fim text) returns void language sql as $$
  update tickets.contatos set responsavel_id = ('cc000000-0000-4000-8000-0000000000' || p_fim)::uuid where id = ('cc000000-0000-4000-8000-000000000' || p_id)::uuid $$;

select pg_temp.cargo('a1', 'Project Manager');
select pg_temp.cargo('a2', 'Project Manager');
select pg_temp.cargo('a3', 'TI');
select pg_temp.cargo('a4', 'Encarregado');
select pg_temp.carteira('e1', 'a1');
select pg_temp.carteira('e1', 'a3');

-- ---------------------------------------------------------------- entrega
select is(pg_temp.abrir('101', 'e1', 'b1'), 'a1', 'chega na PM da carteira, não em quem é de outro setor');
select is((select numero from tickets.contatos where id = 'cc000000-0000-4000-8000-000000000101'), 1, 'a numeração começa em 1 na conta');
select is((select evento || ' ' || right(para_id::text, 2) from tickets.contato_tramites where contato_id = 'cc000000-0000-4000-8000-000000000101'), 'entrou a1', 'a entrega vira aviso na conversa');
select is((select count(*)::int from tickets.notificacoes where contato_id = 'cc000000-0000-4000-8000-000000000101' and tipo = 'contato_atribuido' and usuario_id = 'cc000000-0000-4000-8000-0000000000a1'), 1, 'e aviso no sino da PM');
select pg_temp.carteira('e1', 'a2');
select is(pg_temp.abrir('102', 'e1', 'b1'), 'a2', 'com duas PMs, vai para a que tem menos contatos abertos');
select is(pg_temp.abrir('103', 'e1', 'b1'), 'a1', 'empate: a ordem da carteira decide');
select is(pg_temp.abrir('104', 'e2', 'b2'), null, 'cliente sem PM: fica sem responsável');
select pg_temp.carteira('e2', 'a3');
select is(pg_temp.com('104'), null, 'pôr alguém de outro setor na carteira não entrega');
select pg_temp.cargo('a3', 'Project Manager');
select is(pg_temp.com('104'), 'a3', 'quem já estava na carteira e vira PM recebe o contato parado');
delete from tickets.usuario_cargos uc using tickets.cargos g where g.id = uc.cargo_id and g.nome = 'Project Manager' and uc.usuario_id = 'cc000000-0000-4000-8000-0000000000a3';

-- ---------------------------------------------------------------- responsável
select throws_ok($$ select pg_temp.passar('101', 'a4') $$, '23514', null, 'Encarregado não recebe contato');
select throws_ok($$ select pg_temp.passar('101', 'b1') $$, '23514', null, 'cliente não vira responsável');
select lives_ok($$ select pg_temp.passar('101', 'a5') $$, 'o Operador recebe mesmo sem cargo');

-- ---------------------------------------------------------------- quem responde
select pg_temp.passar('101', 'a1');
select throws_ok($$ select pg_temp.escrever('101', 'a3') $$, '23514', null, 'TI não responde antes da transferência');
select lives_ok($$ select pg_temp.escrever('101', 'a2') $$, 'a outra PM da carteira responde');
select lives_ok($$ select pg_temp.escrever('101', 'a5') $$, 'o Operador responde');
select pg_temp.passar('101', 'a3');
select lives_ok($$ select pg_temp.escrever('101', 'a3') $$, 'transferido para TI, TI responde');
select lives_ok($$ select pg_temp.escrever('101', 'a1') $$, 'a PM do cliente continua respondendo depois de transferir');
select throws_ok($$ select pg_temp.escrever('101', 'a4') $$, '23514', null, 'Encarregado não responde contato');
select lives_ok($$ select pg_temp.escrever('101', 'b1', 'cliente') $$, 'o cliente escreve no próprio contato');
select throws_ok($$ select pg_temp.escrever('101', 'b2', 'cliente') $$, '23514', null, 'outro cliente não escreve');

-- ---------------------------------------------------------------- encerrado
update tickets.contatos set status = 'resolvido', resolvido_em = now() where id = 'cc000000-0000-4000-8000-000000000101';
select throws_ok($$ select pg_temp.escrever('101', 'a1') $$, '23514', null, 'atendimento encerrado não recebe mensagem');
select is((select count(*)::int from tickets.contato_tramites where contato_id = 'cc000000-0000-4000-8000-000000000101' and tipo = 'mensagem'), 5, 'a conversa inteira continua no banco depois de encerrar');

-- ---------------------------------------------------------------- quem sai da equipe
update tickets.usuarios set ativo = false where id = 'cc000000-0000-4000-8000-0000000000a2';
select is(pg_temp.com('102'), 'a1', 'a PM saiu: o contato aberto passa para a outra PM do cliente');
update tickets.usuarios set ativo = false where id = 'cc000000-0000-4000-8000-0000000000a3';
select is(pg_temp.com('101'), 'a3', 'o encerrado guarda quem atendeu');

-- ---------------------------------------------------------------- isolamento e o que a API não faz
insert into tickets.contatos (id, conta_id, origem, empresa_cliente_id, cliente_id, assunto_id)
select 'cc000000-0000-4000-8000-000000000901', conta_id, 'cliente', 'cc000000-0000-4000-8000-0000000000e9', 'cc000000-0000-4000-8000-0000000000b9', id
from tickets.assuntos_contato where conta_id = 'cc000000-0000-4000-8000-000000000002' and nome = 'Outros';
select is((select numero from tickets.contatos where id = 'cc000000-0000-4000-8000-000000000901'), 1, 'cada conta tem a própria numeração');
select throws_ok(
  $$ insert into tickets.contatos (conta_id, origem, empresa_cliente_id, cliente_id, assunto_id)
     select conta_id, 'cliente', 'cc000000-0000-4000-8000-0000000000e1', 'cc000000-0000-4000-8000-0000000000b1', id
     from tickets.assuntos_contato where conta_id = 'cc000000-0000-4000-8000-000000000002' limit 1 $$,
  '23503', null, 'contato não mistura contas');

grant usage on schema extensions to tickets_api;
set local role tickets_api;
select set_config('app.conta_id', 'cc000000-0000-4000-8000-000000000001', true);
select is(
  (select count(*) from tickets.contatos where conta_id <> tickets.conta_atual()) + (select count(*) from tickets.assuntos_contato where conta_id <> tickets.conta_atual())
  + (select count(*) from tickets.contato_tramites where conta_id <> tickets.conta_atual()) + (select count(*) from tickets.contato_anexos where conta_id <> tickets.conta_atual()),
  0::bigint, 'a API só enxerga a própria conta');
select is((select count(*)::int from tickets.contatos), 4, 'e enxerga todos os contatos dela');
select throws_ok($$ update tickets.contato_tramites set corpo = 'outro texto' $$, '42501', null, 'mensagem não se altera');
select throws_ok($$ delete from tickets.contato_tramites $$, '42501', null, 'mensagem não se apaga');
select throws_ok($$ delete from tickets.contatos $$, '42501', null, 'contato não se apaga');

reset role;

select * from finish();
rollback;
