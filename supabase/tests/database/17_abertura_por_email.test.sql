-- Abertura de chamado por e-mail, prioridade Crítica e cliente top no Helum (decisão 0028): o que o banco garante.
-- Rodar: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(25);

insert into tickets.contas (id, nome, slug) values
  ('c1700000-0000-4000-8000-000000000001', 'Conta Email 1', 'conta-email-1'),
  ('c1700000-0000-4000-8000-000000000002', 'Conta Email 2', 'conta-email-2');
insert into tickets.configuracoes_conta (conta_id) values ('c1700000-0000-4000-8000-000000000001'), ('c1700000-0000-4000-8000-000000000002');
insert into tickets.calendarios (id, conta_id, nome, fuso, padrao) values
  ('c1700000-0000-4000-8000-0000000000c1', 'c1700000-0000-4000-8000-000000000001', 'Comercial', 'America/Sao_Paulo', true);
insert into tickets.politicas_sla (conta_id, nivel, prazo_resolucao_min, calendario_id) values
  ('c1700000-0000-4000-8000-000000000001', 'N1', 1440, 'c1700000-0000-4000-8000-0000000000c1');
insert into tickets.filas (id, conta_id, nome, nivel) values
  ('c1700000-0000-4000-8000-0000000000f1', 'c1700000-0000-4000-8000-000000000001', 'Básico', 'N1'),
  ('c1700000-0000-4000-8000-0000000000f2', 'c1700000-0000-4000-8000-000000000002', 'Básico', 'N1');
insert into tickets.categorias (id, conta_id, nome, nivel_padrao, fila_padrao_id, prioridade_padrao, prioridade_cliente_top) values
  ('c1700000-0000-4000-8000-0000000000a1', 'c1700000-0000-4000-8000-000000000001', 'Cancelamento', 'N1', 'c1700000-0000-4000-8000-0000000000f1', 'urgente', 'critica'),
  ('c1700000-0000-4000-8000-0000000000a2', 'c1700000-0000-4000-8000-000000000002', 'Cancelamento', 'N1', 'c1700000-0000-4000-8000-0000000000f2', 'urgente', 'critica');
insert into tickets.empresas_clientes (id, conta_id, id_externo, nome, cnpj) values
  ('c1700000-0000-4000-8000-0000000000e1', 'c1700000-0000-4000-8000-000000000001', 'e1', 'Empresa 1', '11222333000181'),
  ('c1700000-0000-4000-8000-0000000000e2', 'c1700000-0000-4000-8000-000000000002', 'e2', 'Empresa 2', '11444777000161');
insert into tickets.usuarios (id, conta_id, id_externo, nome, email, perfil, empresa_cliente_id) values
  ('c1700000-0000-4000-8000-0000000000b1', 'c1700000-0000-4000-8000-000000000001', 'b1', 'Cliente', 'cli@exemplo.com', 'cliente', 'c1700000-0000-4000-8000-0000000000e1'),
  ('c1700000-0000-4000-8000-0000000000d1', 'c1700000-0000-4000-8000-000000000001', 'd1', 'Ana', 'ana@exemplo.com', 'atendente', null);
insert into tickets.usuario_cargos (conta_id, usuario_id, cargo_id)
select conta_id, 'c1700000-0000-4000-8000-0000000000d1', id from tickets.cargos
where conta_id = 'c1700000-0000-4000-8000-000000000001' and nome = 'Encarregado';
insert into tickets.enderecos_abertura (conta_id, endereco, categoria_id) values
  ('c1700000-0000-4000-8000-000000000001', 'cancelamento@entrada.exemplo.com', 'c1700000-0000-4000-8000-0000000000a1'),
  ('c1700000-0000-4000-8000-000000000002', 'outra@entrada.exemplo.com', 'c1700000-0000-4000-8000-0000000000a2');

-- ---------------------------------------------------------------- endereços de abertura
select throws_ok($$ insert into tickets.enderecos_abertura (conta_id, endereco, categoria_id) values
  ('c1700000-0000-4000-8000-000000000002', 'cancelamento@entrada.exemplo.com', 'c1700000-0000-4000-8000-0000000000a2') $$,
  '23505', null, 'um endereço abre chamados em uma conta só');
select throws_ok($$ insert into tickets.enderecos_abertura (conta_id, endereco, categoria_id) values
  ('c1700000-0000-4000-8000-000000000001', 'Maiuscula@entrada.exemplo.com', 'c1700000-0000-4000-8000-0000000000a1') $$,
  '23514', null, 'o endereço é gravado em minúsculas');
select throws_ok($$ insert into tickets.enderecos_abertura (conta_id, endereco, categoria_id) values
  ('c1700000-0000-4000-8000-000000000001', 'x@entrada.exemplo.com', 'c1700000-0000-4000-8000-0000000000a2') $$,
  '23503', null, 'a categoria precisa ser da mesma conta');
select is((select conta_id from tickets.endereco_de_abertura(array['joaquim@empresa.com', 'cancelamento@entrada.exemplo.com'])),
  'c1700000-0000-4000-8000-000000000001'::uuid, 'acha a conta pelo endereço, em qualquer posição da lista');
update tickets.enderecos_abertura set ativo = false where endereco = 'outra@entrada.exemplo.com';
select is((select count(*)::int from tickets.endereco_de_abertura(array['outra@entrada.exemplo.com'])), 0, 'endereço desligado não abre');

-- ---------------------------------------------------------------- prioridade Crítica
select ok('critica'::tickets.prioridade_ticket > 'urgente'::tickets.prioridade_ticket, 'Crítica vem acima de Urgente na ordem da fila');

-- ---------------------------------------------------------------- chamado aberto por e-mail e a fila de e-mails
insert into tickets.tickets (id, conta_id, assunto, descricao, nivel, fila_id, empresa_cliente_id, aberto_por_id, categoria_id, prioridade, origem, email_origem, email_message_id)
values ('c1700000-0000-4000-8000-000000000101', 'c1700000-0000-4000-8000-000000000001', 'Cancelamento do plano', 'Quero cancelar o plano.', 'N1',
        'c1700000-0000-4000-8000-0000000000f1', 'c1700000-0000-4000-8000-0000000000e1', 'c1700000-0000-4000-8000-0000000000b1',
        'c1700000-0000-4000-8000-0000000000a1', 'urgente', 'email', 'cli@exemplo.com', '<orig-1@mail.gmail.com>');
insert into tickets.ticket_mensagens (conta_id, ticket_id, autor_id, tipo, corpo) values
  ('c1700000-0000-4000-8000-000000000001', 'c1700000-0000-4000-8000-000000000101', 'c1700000-0000-4000-8000-0000000000d1', 'publica', 'Recebemos o seu pedido de cancelamento.'),
  ('c1700000-0000-4000-8000-000000000001', 'c1700000-0000-4000-8000-000000000101', 'c1700000-0000-4000-8000-0000000000d1', 'nota_interna', 'NOTA-SECRETA');
-- A resposta sai mesmo com "Quando o time responder" desligado: quem abriu por e-mail conversa por e-mail.
update tickets.configuracoes_conta set politicas = '{"email.notificar_resposta": false}' where conta_id = 'c1700000-0000-4000-8000-000000000001';
select tickets.notificar('c1700000-0000-4000-8000-000000000001', 'c1700000-0000-4000-8000-0000000000b1', 'c1700000-0000-4000-8000-000000000101', 'mensagem_publica');
select is((select count(*)::int from tickets.email_envios where ticket_id = 'c1700000-0000-4000-8000-000000000101'), 1, 'a resposta ao chamado aberto por e-mail sai');
select is((select assunto from tickets.email_envios where ticket_id = 'c1700000-0000-4000-8000-000000000101'), '[#1] Cancelamento do plano', 'assunto com [#N]');
select ok((select corpo like '%Recebemos o seu pedido de cancelamento.%' and corpo not like '%NOTA-SECRETA%'
           from tickets.email_envios where ticket_id = 'c1700000-0000-4000-8000-000000000101'), 'o texto da resposta vai no e-mail, a nota interna nunca');
select is((select m.corpo from tickets.email_envios e join tickets.ticket_mensagens m on m.id = e.mensagem_id
           where e.ticket_id = 'c1700000-0000-4000-8000-000000000101'), 'Recebemos o seu pedido de cancelamento.', 'o e-mail sabe qual mensagem leva');
select is((select em_resposta_a from tickets.email_envios where ticket_id = 'c1700000-0000-4000-8000-000000000101'), '<orig-1@mail.gmail.com>',
          'responde ao e-mail que abriu o chamado (mesma conversa)');
select is((select conta_id from tickets.chamado_do_email_enviado(array[(select id from tickets.email_envios where ticket_id = 'c1700000-0000-4000-8000-000000000101')])),
          'c1700000-0000-4000-8000-000000000001'::uuid, 'acha o chamado pelo id do e-mail enviado');
select tickets.notificar('c1700000-0000-4000-8000-000000000001', 'c1700000-0000-4000-8000-0000000000d1', 'c1700000-0000-4000-8000-000000000101', 'atribuido');
select ok((select mensagem_id is null and em_resposta_a is null from tickets.email_envios
           where ticket_id = 'c1700000-0000-4000-8000-000000000101' and usuario_id = 'c1700000-0000-4000-8000-0000000000d1'), 'o e-mail da equipe não entra na conversa do cliente');

-- Chamado aberto pela tela continua como antes.
update tickets.tickets set origem = 'tela' where id = 'c1700000-0000-4000-8000-000000000101';
select is((select assunto from tickets.montar_email('mensagem_publica', 'c1700000-0000-4000-8000-0000000000b1', 'c1700000-0000-4000-8000-000000000101')),
          'Chamado #1: Cancelamento do plano', 'pela tela, o assunto não muda');
select ok((select corpo not like '%Recebemos o seu pedido%' from tickets.montar_email('mensagem_publica', 'c1700000-0000-4000-8000-0000000000b1', 'c1700000-0000-4000-8000-000000000101')),
          'pela tela, o e-mail só avisa da resposta');
select is((select count(*)::int from (select tickets.notificar('c1700000-0000-4000-8000-000000000001', 'c1700000-0000-4000-8000-0000000000b1',
          'c1700000-0000-4000-8000-000000000101', 'mensagem_publica')) x, tickets.email_envios e where e.ticket_id = 'c1700000-0000-4000-8000-000000000101'), 2,
          'pela tela, a chave desligada segura o e-mail');

-- ---------------------------------------------------------------- aviso a quem não está cadastrado
select throws_ok($$ insert into tickets.email_envios (conta_id, para, remetente_nome, assunto, corpo) values
  ('c1700000-0000-4000-8000-000000000001', 'x@y.com', 'C', 'A', 'B') $$, '23514', null, 'e-mail sem usuário só como aviso');
select throws_ok($$ insert into tickets.email_envios (conta_id, ticket_id, para, remetente_nome, assunto, corpo, aviso) values
  ('c1700000-0000-4000-8000-000000000001', 'c1700000-0000-4000-8000-000000000101', 'x@y.com', 'C', 'A', 'B', 'remetente_nao_cadastrado') $$,
  '23514', null, 'o aviso nunca fala de um chamado');
select lives_ok($$ insert into tickets.email_envios (conta_id, para, remetente_nome, assunto, corpo, aviso) values
  ('c1700000-0000-4000-8000-000000000001', 'x@y.com', 'C', 'A', 'B', 'remetente_nao_cadastrado') $$, 'aviso sem usuário');

-- ---------------------------------------------------------------- cliente top no Helum
select is((select count(*)::int from tickets.helum_pendentes(10)), 0, 'conta sem o Helum ligado não manda CNPJ nenhum');
update tickets.configuracoes_conta set helum_ativo = true where conta_id = 'c1700000-0000-4000-8000-000000000001';
select is((select empresa_id from tickets.helum_pendentes(10)), 'c1700000-0000-4000-8000-0000000000e1'::uuid, 'empresa com chamado aberto e nunca consultada');
update tickets.empresas_clientes set helum_top = true, helum_consultado_em = now() where id = 'c1700000-0000-4000-8000-0000000000e1';
select is((select count(*)::int from tickets.helum_pendentes(10)), 0, 'consultada há menos de 24 horas fica de fora');
update tickets.empresas_clientes set cnpj = '11222333000262' where id = 'c1700000-0000-4000-8000-0000000000e1';
select ok((select helum_top is null and helum_consultado_em is null from tickets.empresas_clientes where id = 'c1700000-0000-4000-8000-0000000000e1'),
          'CNPJ trocado volta a "nunca consultado"');

-- ---------------------------------------------------------------- RLS
grant usage on schema extensions to tickets_api;
set local role tickets_api;
select set_config('app.conta_id', 'c1700000-0000-4000-8000-000000000002', true);
select is((select array_agg(endereco) from tickets.enderecos_abertura), array['outra@entrada.exemplo.com'], 'cada conta vê só os próprios endereços');
select throws_ok($$ insert into tickets.enderecos_abertura (conta_id, endereco, categoria_id) values
  ('c1700000-0000-4000-8000-000000000002', 'nova@entrada.exemplo.com', 'c1700000-0000-4000-8000-0000000000a2') $$,
  '42501', null, 'a API não cadastra endereço: só o script de configuração');

select * from finish();
rollback;
