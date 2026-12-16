-- Meus documentos (fase 1): materialização do modelo, FKs compostas (pasta e documento só da
-- própria empresa), nomes únicos entre irmãs, arquivar no modelo, responsável que sai, permissões
-- dos papéis e isolamento por conta (RLS) das tabelas novas.
-- Rodar: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(27);

insert into tickets.contas (id, nome, slug) values
  ('d9000000-0000-4000-8000-000000000001', 'Conta Doc 1', 'conta-doc-1'),
  ('d9000000-0000-4000-8000-000000000002', 'Conta Doc 2', 'conta-doc-2');
insert into tickets.empresas_clientes (id, conta_id, id_externo, nome) values
  ('d9000000-0000-4000-8000-0000000000e1', 'd9000000-0000-4000-8000-000000000001', 'e1', 'Empresa Antiga'),
  ('d9000000-0000-4000-8000-0000000000e2', 'd9000000-0000-4000-8000-000000000001', 'e2', 'Empresa Vizinha'),
  ('d9000000-0000-4000-8000-0000000000f1', 'd9000000-0000-4000-8000-000000000002', 'f1', 'Empresa Outra Conta');
insert into tickets.usuarios (id, conta_id, id_externo, nome, email, perfil) values
  ('d9000000-0000-4000-8000-0000000000a1', 'd9000000-0000-4000-8000-000000000001', 'a1', 'Colab', 'colab@exemplo.com', 'atendente');

-- Papéis padrão (gatilho da conta nova) já trazem as chaves de documentos.
select ok((select 'documentos.gerenciar' = any (permissoes) and 'documentos.ver' = any (permissoes) from tickets.papeis
  where conta_id = 'd9000000-0000-4000-8000-000000000001' and nome = 'Dono'), 'Dono tem documentos.ver e documentos.gerenciar');
select ok((select 'documentos.gerenciar' = any (permissoes) from tickets.papeis
  where conta_id = 'd9000000-0000-4000-8000-000000000001' and nome = 'Gestor'), 'Gestor tem documentos.gerenciar');
select ok((select 'documentos.ver' = any (permissoes) and not ('documentos.gerenciar' = any (permissoes)) from tickets.papeis
  where conta_id = 'd9000000-0000-4000-8000-000000000001' and nome = 'Supervisor'), 'Supervisor só vê');
select ok((select not ('documentos.ver' = any (permissoes)) from tickets.papeis
  where conta_id = 'd9000000-0000-4000-8000-000000000001' and nome = 'Atendente'), 'Colaborador não tem chave de documentos');

-- Pasta extra que será adotada pelo modelo (mesmo nome, mesmo lugar, outra caixa).
insert into tickets.pastas_documentos (id, conta_id, empresa_cliente_id, nome) values
  ('d9000000-0000-4000-8000-0000000000b0', 'd9000000-0000-4000-8000-000000000001', 'd9000000-0000-4000-8000-0000000000e2', 'contratos');

-- Modelo: Contratos > Assinados.
insert into tickets.pastas_modelo (id, conta_id, pai_id, nome, ordem) values
  ('d9000000-0000-4000-8000-0000000000c1', 'd9000000-0000-4000-8000-000000000001', null, 'Contratos', 1),
  ('d9000000-0000-4000-8000-0000000000c2', 'd9000000-0000-4000-8000-000000000001', 'd9000000-0000-4000-8000-0000000000c1', 'Assinados', 1);

select is(tickets.materializar_modelo('d9000000-0000-4000-8000-000000000001', null, null), 3,
  'materializa nas empresas que já existem (2 na antiga, 1 na que adotou)');
select is((select modelo_id from tickets.pastas_documentos where id = 'd9000000-0000-4000-8000-0000000000b0'),
  'd9000000-0000-4000-8000-0000000000c1'::uuid, 'pasta extra com o mesmo nome é adotada');
select is(tickets.materializar_modelo('d9000000-0000-4000-8000-000000000001', null, null), 0, 'materializar de novo não duplica');
select is((select count(*)::int from tickets.documentos_eventos
  where conta_id = 'd9000000-0000-4000-8000-000000000001' and tipo = 'pasta_criada'), 3, 'um evento por pasta criada');

insert into tickets.empresas_clientes (id, conta_id, id_externo, nome) values
  ('d9000000-0000-4000-8000-0000000000e3', 'd9000000-0000-4000-8000-000000000001', 'e3', 'Empresa Nova');
select is((select count(*)::int from tickets.pastas_documentos where empresa_cliente_id = 'd9000000-0000-4000-8000-0000000000e3'), 2,
  'empresa nova recebe a árvore do modelo (gatilho)');
select is((select count(*)::int from tickets.pastas_documentos where empresa_cliente_id = 'd9000000-0000-4000-8000-0000000000f1'), 0,
  'modelo de uma conta não chega na outra');

-- FKs compostas e nomes.
select throws_ok(
  $$ insert into tickets.pastas_documentos (conta_id, empresa_cliente_id, pai_id, nome)
     select 'd9000000-0000-4000-8000-000000000001', 'd9000000-0000-4000-8000-0000000000e1', p.id, 'Invasora'
     from tickets.pastas_documentos p where p.empresa_cliente_id = 'd9000000-0000-4000-8000-0000000000e2' limit 1 $$,
  '23503', null, 'pasta não fica dentro de pasta de outra empresa');
select throws_ok(
  $$ insert into tickets.documentos (conta_id, empresa_cliente_id, pasta_id, nome, chave_storage, tamanho_bytes, tipo_mime)
     values ('d9000000-0000-4000-8000-000000000001', 'd9000000-0000-4000-8000-0000000000e1',
             'd9000000-0000-4000-8000-0000000000b0', 'x.pdf', 'k', 1, 'application/pdf') $$,
  '23503', null, 'documento não fica em pasta de outra empresa');
select throws_ok(
  $$ insert into tickets.pastas_documentos (conta_id, empresa_cliente_id, nome)
     values ('d9000000-0000-4000-8000-000000000001', 'd9000000-0000-4000-8000-0000000000e1', 'CONTRATOS') $$,
  '23505', null, 'nome único entre irmãs, sem diferenciar maiúsculas');
select throws_ok(
  $$ insert into tickets.pastas_modelo (conta_id, nome) values ('d9000000-0000-4000-8000-000000000001', 'contratos') $$,
  '23505', null, 'nome único entre irmãs ativas do modelo');
select throws_ok(
  $$ update tickets.pastas_documentos set lixeira_em = now(), lixeira_lote = gen_random_uuid()
     where id = 'd9000000-0000-4000-8000-0000000000b0' $$,
  '23514', null, 'pasta do modelo não vai para a lixeira');

-- Arquivar no modelo: pasta com documento vira extra; vazia vai para a lixeira (mesmo lote).
insert into tickets.documentos (conta_id, empresa_cliente_id, pasta_id, nome, chave_storage, tamanho_bytes, tipo_mime)
select p.conta_id, p.empresa_cliente_id, p.id, 'contrato.pdf', 'k1', 10, 'application/pdf'
from tickets.pastas_documentos p
where p.empresa_cliente_id = 'd9000000-0000-4000-8000-0000000000e1' and p.modelo_id = 'd9000000-0000-4000-8000-0000000000c2';
select is(tickets.arquivar_pasta_modelo('d9000000-0000-4000-8000-000000000001', 'd9000000-0000-4000-8000-0000000000c1', null),
  '{"pastas_modelo": 2, "para_lixeira": 4, "viraram_extras": 2}'::jsonb, 'arquivar trata as pastas de baixo para cima');
select is((select count(*)::int from tickets.pastas_documentos where empresa_cliente_id = 'd9000000-0000-4000-8000-0000000000e1' and lixeira_em is null), 2,
  'na empresa com documento, as pastas ficam (viram extras)');
select is((select count(distinct lixeira_lote)::int from tickets.pastas_documentos where conta_id = 'd9000000-0000-4000-8000-000000000001' and lixeira_em is not null), 1,
  'um único lote por arquivamento');
select is((select count(*)::int from tickets.pastas_documentos where conta_id = 'd9000000-0000-4000-8000-000000000001' and modelo_id is not null), 0,
  'nenhuma pasta aponta para o modelo arquivado');
select lives_ok(
  $$ insert into tickets.pastas_modelo (conta_id, nome) values ('d9000000-0000-4000-8000-000000000001', 'Contratos') $$,
  'nome volta a ficar livre no modelo depois de arquivar');

-- Responsável sai quando a pessoa é desativada.
update tickets.empresas_clientes set colaborador_responsavel_id = 'd9000000-0000-4000-8000-0000000000a1'
where id = 'd9000000-0000-4000-8000-0000000000e1';
update tickets.usuarios set ativo = false where id = 'd9000000-0000-4000-8000-0000000000a1';
select is((select colaborador_responsavel_id from tickets.empresas_clientes where id = 'd9000000-0000-4000-8000-0000000000e1'), null,
  'responsável volta a nulo quando a pessoa é desativada');

-- Isolamento: a API (tickets_api) com a conta 1.
insert into tickets.pastas_modelo (conta_id, nome) values ('d9000000-0000-4000-8000-000000000002', 'Da outra conta');
grant usage on schema extensions to tickets_api;
set local role tickets_api;
select set_config('app.conta_id', 'd9000000-0000-4000-8000-000000000001', true);

select is((select count(*)::int from tickets.pastas_modelo where nome = 'Da outra conta'), 0, 'modelo da outra conta é invisível');
select is((select count(*)::int from tickets.pastas_documentos where empresa_cliente_id = 'd9000000-0000-4000-8000-0000000000f1'), 0,
  'pastas da outra conta são invisíveis');
select ok((select count(*) > 0 from tickets.documentos) and (select bool_and(conta_id = 'd9000000-0000-4000-8000-000000000001') from tickets.documentos),
  'documentos: só os da própria conta');
select ok((select bool_and(conta_id = 'd9000000-0000-4000-8000-000000000001') from tickets.documentos_eventos), 'eventos: só os da própria conta');
select throws_ok(
  $$ insert into tickets.pastas_modelo (conta_id, nome) values ('d9000000-0000-4000-8000-000000000002', 'Invasão') $$,
  '42501', null, 'não grava modelo em outra conta');
select throws_ok(
  $$ insert into tickets.documentos_eventos (conta_id, empresa_cliente_id, tipo, alvo_id)
     values ('d9000000-0000-4000-8000-000000000002', 'd9000000-0000-4000-8000-0000000000f1', 'pasta_criada', gen_random_uuid()) $$,
  '42501', null, 'não grava evento em outra conta');

reset role;

select * from finish();
rollback;
