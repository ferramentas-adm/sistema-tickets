-- Login autônomo e cadastro interno (decisão 0018): conta criada pelo painel da plataforma, Dono,
-- um vínculo de equipe por pessoa, convites de equipe e de cliente, funções de login e isolamento.
-- Rodar: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(26);

-- Identidades fictícias (no Supabase seriam auth.users.id).
-- o = gestor do produto; a = dona da Empresa A; b = dona da Empresa B.
insert into tickets.gestores_produto (id, auth_id, email, nome) values
  ('00000000-0000-4000-8000-0000000000aa', 'eeeeeeee-0000-4000-8000-00000000000e', 'gestor@exemplo.com', 'Gestor'),
  ('00000000-0000-4000-8000-0000000000bb', 'ffffffff-0000-4000-8000-00000000000f', 'inativo@exemplo.com', 'Inativo');
update tickets.gestores_produto set ativo = false where email = 'inativo@exemplo.com';

select ok(tickets.plataforma_criar_conta('00000000-0000-4000-8000-0000000000aa', 'Empresa A', 'empresa-a-t1', '11222333000181') is not null,
  'o painel cria a conta');
select throws_ok(
  $$ select tickets.plataforma_criar_conta('00000000-0000-4000-8000-0000000000aa', 'Outra', 'outra-t1', '11222333000181') $$,
  'P0001', 'cnpj_ja_cadastrado', 'CNPJ repetido entre empresas assinantes é recusado');
select throws_ok(
  $$ select tickets.plataforma_criar_conta('00000000-0000-4000-8000-0000000000bb', 'Outra', 'outra-t2', null) $$,
  '42501', null, 'gestor inativo não cria conta');
select is((select criada_por_gestor_id from tickets.contas where slug = 'empresa-a-t1'), '00000000-0000-4000-8000-0000000000aa'::uuid,
  'a conta guarda quem a cadastrou');

select is(
  (select array_agg(f.nome order by f.nivel)::text[] from tickets.filas f join tickets.contas c on c.id = f.conta_id where c.slug = 'empresa-a-t1'),
  array['Básico', 'Intermediário', 'Avançado'], 'filas padrão');
select is(
  (select array_agg(p.prazo_resolucao_min order by p.nivel) from tickets.politicas_sla p join tickets.contas c on c.id = p.conta_id where c.slug = 'empresa-a-t1'),
  array[1440, 2880, 4320], 'SLA 24/48/72 horas úteis');
select ok(
  (select count(*) = 5 from tickets.calendario_turnos t join tickets.contas c on c.id = t.conta_id where c.slug = 'empresa-a-t1')
  and (select count(*) >= 9 from tickets.feriados f join tickets.contas c on c.id = f.conta_id where c.slug = 'empresa-a-t1')
  and (select count(*) = 2 from tickets.categorias k join tickets.contas c on c.id = k.conta_id where c.slug = 'empresa-a-t1'),
  'horário seg–sex, feriados nacionais e duas categorias');
select ok(exists (select 1 from tickets.papeis p join tickets.contas c on c.id = p.conta_id where c.slug = 'empresa-a-t1' and p.nome = 'Dono'),
  'a conta nova tem o papel Dono');

-- Convite do Dono (o painel grava; a pessoa aceita e vira Dono).
insert into tickets.convites_equipe (conta_id, email, nome, papel_id, token_hash, expira_em)
select c.id, 'ana@exemplo.com', 'Ana Dona', p.id, 'hash-dono', now() + interval '7 days'
from tickets.contas c join tickets.papeis p on p.conta_id = c.id and p.nome = 'Dono' where c.slug = 'empresa-a-t1';
select is((select papel from tickets.convite_por_hash('hash-dono')), 'Dono', 'convite do Dono devolve o papel');

select is((select convite_email from tickets.plataforma_contas('00000000-0000-4000-8000-0000000000aa') where slug = 'empresa-a-t1'),
  'ana@exemplo.com', 'o painel mostra o convite pendente do Dono');
select is((select count(*)::int from tickets.plataforma_contas('00000000-0000-4000-8000-0000000000bb')), 0,
  'gestor inativo não lista empresas');
select is((select email from tickets.gestor_produto('eeeeeeee-0000-4000-8000-00000000000e', null)), 'gestor@exemplo.com',
  'gestor encontrado pela identidade');
select is((select count(*)::int from tickets.gestor_produto('ffffffff-0000-4000-8000-00000000000f', null)), 0,
  'gestor inativo não entra');

insert into tickets.usuarios (conta_id, id_externo, auth_id, nome, email, perfil, papel_id)
select c.id, 'auth:aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Ana Dona', 'ana@exemplo.com', 'gestor', p.id
from tickets.contas c join tickets.papeis p on p.conta_id = c.id and p.nome = 'Dono' where c.slug = 'empresa-a-t1';
select is((select dono_email from tickets.plataforma_contas('00000000-0000-4000-8000-0000000000aa') where slug = 'empresa-a-t1'),
  'ana@exemplo.com', 'o painel mostra o Dono depois do aceite');

do $$
declare v uuid;
begin
  v := tickets.plataforma_criar_conta('00000000-0000-4000-8000-0000000000aa', 'Empresa B', 'empresa-b-t1', null);
  insert into tickets.usuarios (conta_id, id_externo, auth_id, nome, email, perfil, papel_id)
  select v, 'auth:bbbbbbbb-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', 'Bia Dona', 'bia@exemplo.com', 'gestor', p.id
  from tickets.papeis p where p.conta_id = v and p.nome = 'Dono';
end $$;

-- A dona da Empresa A não pode ser equipe ativa da Empresa B ao mesmo tempo.
select throws_ok(
  $$ insert into tickets.usuarios (conta_id, id_externo, auth_id, nome, email, perfil)
     select id, 'auth:aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Ana', 'ana@exemplo.com', 'atendente'
     from tickets.contas where slug = 'empresa-b-t1' $$,
  '23505', null, 'um vínculo de equipe ativo por pessoa');
select ok(tickets.equipe_em_outra_conta('ANA@exemplo.com', null, (select id from tickets.contas where slug = 'empresa-b-t1')),
  'equipe_em_outra_conta encontra pelo e-mail');

-- Mas pode ser cliente de outra empresa (vínculos de tipos diferentes).
insert into tickets.empresas_clientes (conta_id, id_externo, nome)
select id, 'local:padaria', 'Padaria X' from tickets.contas where slug = 'empresa-b-t1';
insert into tickets.usuarios (conta_id, id_externo, auth_id, empresa_cliente_id, nome, email, perfil)
select c.id, 'auth:aaaaaaaa-0000-4000-8000-000000000001:' || e.id, 'aaaaaaaa-0000-4000-8000-000000000001', e.id, 'Ana', 'ana@exemplo.com', 'cliente'
from tickets.contas c join tickets.empresas_clientes e on e.conta_id = c.id where c.slug = 'empresa-b-t1';
select is((select count(*)::int from tickets.vinculos_da_identidade('aaaaaaaa-0000-4000-8000-000000000001')), 2,
  'vínculos_da_identidade lista equipe e cliente em contas diferentes');

-- Convite de cliente: tem a empresa cliente e não tem papel.
insert into tickets.convites_equipe (conta_id, email, nome, empresa_cliente_id, token_hash, expira_em)
select e.conta_id, 'cliente@exemplo.com', 'Caio', e.id, 'hash-cliente', now() + interval '7 days'
from tickets.empresas_clientes e where e.id_externo = 'local:padaria';
select is((select empresa_nome from tickets.convite_por_hash('hash-cliente')), 'Padaria X', 'convite de cliente devolve a empresa cliente');
select is((select papel from tickets.convite_por_hash('hash-cliente')), null, 'convite de cliente não tem papel');
select throws_ok(
  $$ insert into tickets.convites_equipe (conta_id, email, empresa_cliente_id, token_hash, expira_em)
     select e.conta_id, 'cliente@exemplo.com', e.id, 'hash-cliente-2', now() + interval '7 days'
     from tickets.empresas_clientes e where e.id_externo = 'local:padaria' $$,
  '23505', null, 'um convite pendente por e-mail e empresa cliente');
select throws_ok(
  $$ insert into tickets.convites_equipe (conta_id, email, token_hash, expira_em)
     select id, 'nada@exemplo.com', 'hash-nada', now() from tickets.contas where slug = 'empresa-b-t1' $$,
  '23514', null, 'convite sem papel e sem empresa cliente é recusado');
update tickets.empresas_clientes set ativa = false where id_externo = 'local:padaria';
select is((select count(*)::int from tickets.convite_por_hash('hash-cliente')), 0, 'empresa cliente inativa invalida o convite');

select hasnt_function('tickets', 'criar_conta_autonoma', 'sem cadastro público: a conta não nasce mais no primeiro login');

-- Como a API, na Empresa B: não vê convites da A, não lê gestores do produto nem os códigos antigos.
grant usage on schema extensions to tickets_api;
set local role tickets_api;
select set_config('app.conta_id', (select conta_id::text from tickets.vinculos_da_identidade('bbbbbbbb-0000-4000-8000-000000000002') limit 1), true);

select is((select count(*)::int from tickets.convites_equipe where token_hash = 'hash-dono'), 0, 'Empresa B não vê convites da Empresa A');
select throws_ok($$ select count(*) from tickets.gestores_produto $$, '42501', null, 'a API não lê a tabela de gestores do produto');
select throws_ok($$ select count(*) from tickets.codigos_clientes $$, '42501', null, 'o código de cliente saiu da API');

select * from finish();
rollback;
