-- Sair e troca de senha: quais sessões param de valer.
-- Rodar: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(10);

insert into tickets.contas (id, nome, slug, fuso_padrao) values
  ('dd000000-0000-4000-8000-000000000001', 'Conta Sessão 1', 'conta-sessao-1', 'America/Sao_Paulo'),
  ('dd000000-0000-4000-8000-000000000002', 'Conta Sessão 2', 'conta-sessao-2', 'America/Sao_Paulo');
insert into tickets.empresas_clientes (id, conta_id, id_externo, nome) values
  ('dd000000-0000-4000-8000-0000000000e1', 'dd000000-0000-4000-8000-000000000001', 'e1', 'Empresa 1'),
  ('dd000000-0000-4000-8000-0000000000e2', 'dd000000-0000-4000-8000-000000000002', 'e2', 'Empresa 2');
-- a e b: a mesma pessoa em duas contas. c: outra pessoa. d: sem login próprio (SSO).
insert into tickets.usuarios (id, conta_id, id_externo, auth_id, nome, email, perfil, empresa_cliente_id) values
  ('dd000000-0000-4000-8000-0000000000a1', 'dd000000-0000-4000-8000-000000000001', 'a', 'dd000000-0000-4000-8000-00000000aaaa', 'A', 'a@exemplo.com', 'cliente', 'dd000000-0000-4000-8000-0000000000e1'),
  ('dd000000-0000-4000-8000-0000000000b1', 'dd000000-0000-4000-8000-000000000002', 'b', 'dd000000-0000-4000-8000-00000000aaaa', 'A', 'a@exemplo.com', 'cliente', 'dd000000-0000-4000-8000-0000000000e2'),
  ('dd000000-0000-4000-8000-0000000000c1', 'dd000000-0000-4000-8000-000000000001', 'c', 'dd000000-0000-4000-8000-00000000cccc', 'C', 'c@exemplo.com', 'cliente', 'dd000000-0000-4000-8000-0000000000e1'),
  ('dd000000-0000-4000-8000-0000000000d1', 'dd000000-0000-4000-8000-000000000001', 'd', null, 'D', 'd@exemplo.com', 'cliente', 'dd000000-0000-4000-8000-0000000000e1');
insert into tickets.gestores_produto (id, auth_id, email, nome) values
  ('dd000000-0000-4000-8000-0000000000f1', 'dd000000-0000-4000-8000-00000000ffff', 'gestor-sessao@exemplo.com', 'Gestor');

create function pg_temp.quem(p_sessao uuid) returns text language sql as $$
  select coalesce(string_agg(id_externo, ',' order by id_externo), '') from tickets.usuarios where p_sessao = any (sessoes_encerradas) $$;

set local role tickets_api;
select tickets.encerrar_sessao('dd000000-0000-4000-8000-0000000000a1', 'dd000000-0000-4000-8000-000000000011');
select tickets.encerrar_sessao('dd000000-0000-4000-8000-0000000000a1', 'dd000000-0000-4000-8000-000000000011');
select tickets.encerrar_sessao('dd000000-0000-4000-8000-0000000000d1', 'dd000000-0000-4000-8000-000000000012');
select tickets.encerrar_sessao('dd000000-0000-4000-8000-0000000000f1', 'dd000000-0000-4000-8000-000000000013');
select tickets.encerrar_sessoes_da_identidade('dd000000-0000-4000-8000-00000000cccc');
reset role;

select is(pg_temp.quem('dd000000-0000-4000-8000-000000000011'), 'a,b', 'Sair vale em todas as empresas da pessoa, e só nela');
select is((select cardinality(sessoes_encerradas) from tickets.usuarios where id_externo = 'a' and conta_id = 'dd000000-0000-4000-8000-000000000001'), 1, 'sair duas vezes não repete');
select is(pg_temp.quem('dd000000-0000-4000-8000-000000000012'), 'd', 'quem entra pelo SSO: só o próprio acesso');
select is((select sessoes_encerradas from tickets.sessoes_do_gestor('dd000000-0000-4000-8000-0000000000f1')), array['dd000000-0000-4000-8000-000000000013'::uuid], 'gestor do produto também sai');
select is((select string_agg(id_externo, ',') from tickets.usuarios where conta_id::text like 'dd000000%' and sessoes_desde is not null), 'c', 'trocar a senha marca só a pessoa');
select tickets.encerrar_sessoes_da_identidade('dd000000-0000-4000-8000-00000000ffff');
select isnt((select sessoes_desde from tickets.sessoes_do_gestor('dd000000-0000-4000-8000-0000000000f1')), null, 'trocar a senha vale para o gestor do produto');
select tickets.encerrar_sessao('dd000000-0000-4000-8000-0000000000c1', gen_random_uuid()) from generate_series(1, 60);
select is((select cardinality(sessoes_encerradas) from tickets.usuarios where id = 'dd000000-0000-4000-8000-0000000000c1'), 50, 'guarda só as últimas 50');

select ok(not has_function_privilege('public', 'tickets.encerrar_sessao(uuid, uuid)', 'execute'), 'encerrar_sessao: só a API');
select ok(not has_function_privilege('public', 'tickets.encerrar_sessoes_da_identidade(uuid)', 'execute'), 'encerrar_sessoes_da_identidade: só a API');
select ok(not has_function_privilege('public', 'tickets.sessoes_do_gestor(uuid)', 'execute'), 'sessoes_do_gestor: só a API');

select * from finish();
rollback;
