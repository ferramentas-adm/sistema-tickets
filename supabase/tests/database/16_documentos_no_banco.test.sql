-- Conteúdo dos documentos no banco (tickets.documentos_arquivos): um por documento, sai junto com ele,
-- não muda depois de gravado e isolamento por conta (RLS).
-- Rodar: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(13);

insert into tickets.contas (id, nome, slug) values
  ('da000000-0000-4000-8000-000000000001', 'Conta Arq 1', 'conta-arq-1'),
  ('da000000-0000-4000-8000-000000000002', 'Conta Arq 2', 'conta-arq-2');
insert into tickets.empresas_clientes (id, conta_id, id_externo, nome) values
  ('da000000-0000-4000-8000-0000000000e1', 'da000000-0000-4000-8000-000000000001', 'e1', 'Empresa 1'),
  ('da000000-0000-4000-8000-0000000000e2', 'da000000-0000-4000-8000-000000000002', 'e2', 'Empresa 2');
insert into tickets.pastas_documentos (id, conta_id, empresa_cliente_id, nome) values
  ('da000000-0000-4000-8000-0000000000b1', 'da000000-0000-4000-8000-000000000001', 'da000000-0000-4000-8000-0000000000e1', 'Pasta 1'),
  ('da000000-0000-4000-8000-0000000000b2', 'da000000-0000-4000-8000-000000000002', 'da000000-0000-4000-8000-0000000000e2', 'Pasta 2');

select lives_ok(
  $$ insert into tickets.documentos (id, conta_id, empresa_cliente_id, pasta_id, nome, tamanho_bytes, tipo_mime) values
     ('da000000-0000-4000-8000-0000000000d1', 'da000000-0000-4000-8000-000000000001', 'da000000-0000-4000-8000-0000000000e1', 'da000000-0000-4000-8000-0000000000b1', 'a.txt', 3, 'text/plain'),
     ('da000000-0000-4000-8000-0000000000d2', 'da000000-0000-4000-8000-000000000002', 'da000000-0000-4000-8000-0000000000e2', 'da000000-0000-4000-8000-0000000000b2', 'b.txt', 3, 'text/plain') $$,
  'documento novo não precisa de caminho no Storage');
insert into tickets.documentos_arquivos (conta_id, documento_id, conteudo, compressao, tamanho_original, sha256)
select d.conta_id, d.id, 'abc'::bytea, 'nenhuma', 3, sha256('abc'::bytea) from tickets.documentos d
where d.id in ('da000000-0000-4000-8000-0000000000d1', 'da000000-0000-4000-8000-0000000000d2');

select is((select tamanho_guardado from tickets.documentos_arquivos where documento_id = 'da000000-0000-4000-8000-0000000000d1'), 3::bigint,
  'o tamanho guardado sai do próprio conteúdo');
select throws_ok(
  $$ insert into tickets.documentos_arquivos (conta_id, documento_id, conteudo, compressao, tamanho_original, sha256)
     values ('da000000-0000-4000-8000-000000000001', 'da000000-0000-4000-8000-0000000000d1', 'abc', 'nenhuma', 3, sha256('abc')) $$,
  '23505', null, 'um arquivo por documento');
select throws_ok(
  $$ insert into tickets.documentos_arquivos (conta_id, documento_id, conteudo, compressao, tamanho_original, sha256)
     values ('da000000-0000-4000-8000-000000000001', 'da000000-0000-4000-8000-0000000000d2', 'abc', 'nenhuma', 3, sha256('abc')) $$,
  '23503', null, 'o arquivo não aponta para documento de outra conta');
select throws_ok(
  $$ insert into tickets.documentos_arquivos (conta_id, documento_id, conteudo, compressao, tamanho_original, sha256)
     values ('da000000-0000-4000-8000-000000000001', gen_random_uuid(), 'abc', 'nenhuma', 4, sha256('abc')) $$,
  '23514', null, 'sem compressão, o tamanho tem de bater');
select ok((select relrowsecurity from pg_class where oid = 'tickets.documentos_arquivos'::regclass), 'RLS ligado');
select is((select attstorage::text from pg_attribute where attrelid = 'tickets.documentos_arquivos'::regclass and attname = 'conteudo'), 'e',
  'o Postgres não comprime de novo');

grant usage on schema extensions to tickets_api;
set local role tickets_api;
select set_config('app.conta_id', 'da000000-0000-4000-8000-000000000001', true);

select is((select count(*)::int from tickets.documentos_arquivos), 1, 'a API só vê os arquivos da própria conta');
select throws_ok(
  $$ insert into tickets.documentos_arquivos (conta_id, documento_id, conteudo, compressao, tamanho_original, sha256)
     values ('da000000-0000-4000-8000-000000000002', 'da000000-0000-4000-8000-0000000000d2', 'abc', 'nenhuma', 3, sha256('abc')) $$,
  '42501', null, 'não grava arquivo em outra conta');
select throws_ok($$ update tickets.documentos_arquivos set conteudo = 'xyz' $$, '42501', null, 'a API não troca o conteúdo');
select throws_ok($$ delete from tickets.documentos_arquivos $$, '42501', null, 'a API não apaga só o arquivo');
delete from tickets.documentos where id = 'da000000-0000-4000-8000-0000000000d1';
select is((select count(*)::int from tickets.documentos_arquivos), 0, 'apagar o documento de vez leva o arquivo junto');

reset role;
select is((select count(*)::int from tickets.documentos_arquivos where conta_id = 'da000000-0000-4000-8000-000000000002'), 1, 'o arquivo da outra conta continua lá');

select * from finish();
rollback;
