-- Cadastro com CNPJ (Etapa 1): formato, CNPJ único por conta nas empresas clientes, não único entre
-- contas, isolamento das colunas novas, cache global só por função e limpeza do cache (LGPD).
-- Rodar: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(14);

insert into tickets.contas (id, nome, slug, cnpj) values
  ('c1000000-0000-4000-8000-000000000001', 'Conta CNPJ 1', 'conta-cnpj-1', '11222333000181'),
  ('c1000000-0000-4000-8000-000000000002', 'Conta CNPJ 2', 'conta-cnpj-2', '11222333000181');
insert into tickets.empresas_clientes (id, conta_id, id_externo, nome, cnpj, cnpj_origem) values
  ('e1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001', 'x1', 'Cliente 1', '12ABC34501DE35', 'administrador'),
  ('e1000000-0000-4000-8000-000000000002', 'c1000000-0000-4000-8000-000000000002', 'x2', 'Cliente 2', '12ABC34501DE35', 'integracao');

select pass('CNPJ igual em duas contas é aceito (não é único entre contas)');

select throws_ok(
  $$ insert into tickets.empresas_clientes (conta_id, id_externo, nome, cnpj) values
     ('c1000000-0000-4000-8000-000000000001', 'x3', 'Duplicada', '12ABC34501DE35') $$,
  '23505', null, 'CNPJ repetido na mesma conta é recusado');

select throws_ok(
  $$ update tickets.empresas_clientes set cnpj = '12.ABC.345/01DE-35' where id_externo = 'x1' $$,
  '23514', null, 'CNPJ só normalizado (14 caracteres, sem pontuação)');

select throws_ok(
  $$ update tickets.empresas_clientes set cnpj_origem = 'outro' where id_externo = 'x1' $$,
  '23514', null, 'origem do CNPJ só administrador, integracao ou cliente');

select throws_ok(
  $$ update tickets.contas set cnpj = '1122233300018A' where slug = 'conta-cnpj-1' $$,
  '23514', null, 'dígitos verificadores precisam ser números');

-- Isolamento: a API (tickets_api) com a conta 1 só vê a empresa da conta 1.
-- (Só no teste: o papel precisa enxergar as funções do pgTAP. O rollback desfaz.)
grant usage on schema extensions to tickets_api;
set local role tickets_api;
select set_config('app.conta_id', 'c1000000-0000-4000-8000-000000000001', true);

select is((select count(*)::int from tickets.empresas_clientes where cnpj = '12ABC34501DE35'), 1,
  'tickets_api vê só a empresa cliente da própria conta');
select is((select cnpj from tickets.contas), '11222333000181', 'tickets_api lê o CNPJ da própria conta');
select lives_ok(
  $$ update tickets.contas set nicho = 'Software', responsavel_nome = 'Ana' $$,
  'tickets_api edita nicho e responsável da conta');
select is((select count(*)::int from tickets.contas where slug = 'conta-cnpj-2'), 0, 'outra conta continua invisível');

select throws_ok($$ select * from tickets.cnpj_consultas $$, '42501', null, 'tickets_api não lê o cache direto');
select lives_ok(
  $$ select tickets.cnpj_cache_gravar('11222333000181', '{"razao_social": "X"}'::jsonb, 'falso') $$,
  'tickets_api grava o cache pela função');
select is((select dados->>'razao_social' from tickets.cnpj_cache_ler('11222333000181')), 'X', 'e lê pela função');
select throws_ok($$ select tickets.cnpj_cache_limpar() $$, '42501', null, 'limpeza do cache só pelo pg_cron');

reset role;

-- Limpeza: consulta velha sem conta nem empresa sai; com conta ou empresa fica.
insert into tickets.cnpj_consultas (cnpj, dados, fonte, consultado_em) values
  ('99000000000191', '{}', 'falso', now() - interval '31 days');
update tickets.cnpj_consultas set consultado_em = now() - interval '31 days' where cnpj = '11222333000181';
select tickets.cnpj_cache_limpar();
select is(
  (select array_agg(cnpj order by cnpj) from tickets.cnpj_consultas where cnpj in ('99000000000191', '11222333000181'))::text[],
  array['11222333000181'], 'limpeza apaga só o CNPJ sem conta nem empresa cliente');

select * from finish();
rollback;
