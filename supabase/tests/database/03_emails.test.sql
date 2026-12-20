-- Etapa 5 · Fila de e-mails: quais notificações geram e-mail, conteúdo e reenvio.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(16);

insert into tickets.contas (id, nome, slug) values ('e0000000-0000-4000-8000-000000000000', 'Conta E-mail', 'conta-email');
insert into tickets.configuracoes_conta (conta_id, url_chamado_modelo)
values ('e0000000-0000-4000-8000-000000000000', 'https://app.exemplo.com/chamados/{id}');
insert into tickets.calendarios (id, conta_id, nome, padrao) values
  ('e0000000-0000-4000-8000-0000000000c1', 'e0000000-0000-4000-8000-000000000000', 'c', true);
insert into tickets.calendario_turnos (conta_id, calendario_id, dia_semana, inicio, fim)
select 'e0000000-0000-4000-8000-000000000000', 'e0000000-0000-4000-8000-0000000000c1', d, '09:00', '18:00'
from generate_series(1, 5) d;
insert into tickets.filas (id, conta_id, nome, nivel) values
  ('e0000000-0000-4000-8000-0000000000f1', 'e0000000-0000-4000-8000-000000000000', 'N1', 'N1');
insert into tickets.politicas_sla (conta_id, nivel, prazo_resolucao_min, calendario_id)
values ('e0000000-0000-4000-8000-000000000000', 'N1', 1440, 'e0000000-0000-4000-8000-0000000000c1');
insert into tickets.categorias (id, conta_id, nome, nivel_padrao, fila_padrao_id) values
  ('e0000000-0000-4000-8000-0000000000ca', 'e0000000-0000-4000-8000-000000000000', 'Cat', 'N1', 'e0000000-0000-4000-8000-0000000000f1');
insert into tickets.empresas_clientes (id, conta_id, id_externo, nome) values
  ('e0000000-0000-4000-8000-0000000000e1', 'e0000000-0000-4000-8000-000000000000', 'emp', 'Empresa');
insert into tickets.usuarios (id, conta_id, id_externo, empresa_cliente_id, nome, email, perfil, ativo) values
  ('e0000000-0000-4000-8000-0000000000a1', 'e0000000-0000-4000-8000-000000000000', 'cli', 'e0000000-0000-4000-8000-0000000000e1', 'Cliente', 'cliente@exemplo.com', 'cliente', true),
  ('e0000000-0000-4000-8000-0000000000a2', 'e0000000-0000-4000-8000-000000000000', 'ate', null, 'Atendente', 'atendente@exemplo.com', 'atendente', true),
  ('e0000000-0000-4000-8000-0000000000a3', 'e0000000-0000-4000-8000-000000000000', 'ina', null, 'Inativo', 'inativo@exemplo.com', 'atendente', false);
insert into tickets.tickets (id, conta_id, empresa_cliente_id, aberto_por_id, assunto, descricao, categoria_id, nivel, fila_id)
values ('e0000000-0000-4000-8000-000000000101', 'e0000000-0000-4000-8000-000000000000', 'e0000000-0000-4000-8000-0000000000e1',
        'e0000000-0000-4000-8000-0000000000a1', 'WhatsApp desconectou', 'Desde hoje cedo está desconectado.',
        'e0000000-0000-4000-8000-0000000000ca', 'N1', 'e0000000-0000-4000-8000-0000000000f1');
select tickets.sla_iniciar('e0000000-0000-4000-8000-000000000101', '2026-12-07 09:00-03');

-- Notificações: duas que vão por e-mail, uma que não vai (escalado) e uma para usuário inativo.
select tickets.notificar('e0000000-0000-4000-8000-000000000000', 'e0000000-0000-4000-8000-0000000000a1',
                         'e0000000-0000-4000-8000-000000000101', 'chamado_aberto');
select tickets.notificar('e0000000-0000-4000-8000-000000000000', 'e0000000-0000-4000-8000-0000000000a2',
                         'e0000000-0000-4000-8000-000000000101', 'sla_alerta');
select tickets.notificar('e0000000-0000-4000-8000-000000000000', 'e0000000-0000-4000-8000-0000000000a2',
                         'e0000000-0000-4000-8000-000000000101', 'escalado');
select tickets.notificar('e0000000-0000-4000-8000-000000000000', 'e0000000-0000-4000-8000-0000000000a3',
                         'e0000000-0000-4000-8000-000000000101', 'sla_alerta');

select is((select count(*)::int from tickets.email_envios where conta_id = 'e0000000-0000-4000-8000-000000000000'),
          2, 'só chamado_aberto e sla_alerta para usuários ativos viram e-mail');

select ok((select assunto = 'Chamado #1: WhatsApp desconectou' and corpo like 'Chamado #1 aberto%' from tickets.email_envios
           where usuario_id = 'e0000000-0000-4000-8000-0000000000a1'), 'assunto com número e assunto do chamado');
select ok((select corpo like '%Previsão de retorno até 09/12/2026 às 15:00%' from tickets.email_envios
           where usuario_id = 'e0000000-0000-4000-8000-0000000000a1'), 'cliente recebe a previsão no fuso da conta');
select ok((select corpo like '%https://app.exemplo.com/chamados/e0000000-0000-4000-8000-000000000101%' from tickets.email_envios
           where usuario_id = 'e0000000-0000-4000-8000-0000000000a1'), 'e-mail traz o link direto para o chamado');
select ok((select remetente_nome = 'Conta E-mail' and para = 'cliente@exemplo.com' from tickets.email_envios
           where usuario_id = 'e0000000-0000-4000-8000-0000000000a1'), 'remetente com o nome da conta e destinatário certo');

-- Reenvio: reservar, falhar (espera) e enviar.
select ok(exists (select 1 from tickets.reservar_emails(1000) r
                  where r.usuario_id = 'e0000000-0000-4000-8000-0000000000a1' and r.status = 'enviando' and r.tentativas = 1),
          'reservar_emails marca como enviando e conta a tentativa');
select tickets.registrar_envio_email(id, false, 'provedor respondeu 500')
from tickets.email_envios where usuario_id = 'e0000000-0000-4000-8000-0000000000a1';
select ok((select status = 'pendente' and proxima_tentativa_em > now() and ultimo_erro is not null
           from tickets.email_envios where usuario_id = 'e0000000-0000-4000-8000-0000000000a1'),
          'falha volta para a fila com espera');
select is((select count(*)::int from tickets.reservar_emails(1000) r
           where r.usuario_id = 'e0000000-0000-4000-8000-0000000000a1'),
          0, 'não é reservado de novo antes da espera');

update tickets.email_envios set status = 'enviando', tentativas = 5
where usuario_id = 'e0000000-0000-4000-8000-0000000000a1';
select tickets.registrar_envio_email(id, false, 'erro')
from tickets.email_envios where usuario_id = 'e0000000-0000-4000-8000-0000000000a1';
select is((select status from tickets.email_envios where usuario_id = 'e0000000-0000-4000-8000-0000000000a1'),
          'falhou', 'na 5ª tentativa o e-mail fica como falhou');

select tickets.registrar_envio_email(id, true)
from tickets.email_envios where usuario_id = 'e0000000-0000-4000-8000-0000000000a2';
select ok((select status = 'enviado' and enviado_em is not null from tickets.email_envios
           where usuario_id = 'e0000000-0000-4000-8000-0000000000a2'), 'envio com sucesso fica como enviado');

-- Políticas "Notificações por e-mail": chave desligada não gera e-mail para o cliente.
create function pg_temp.novos(p_tipo text, p_politicas jsonb, p_para uuid default 'e0000000-0000-4000-8000-0000000000a1') returns integer language plpgsql as $$
declare v_antes integer;
begin
  update tickets.configuracoes_conta set politicas = p_politicas where conta_id = 'e0000000-0000-4000-8000-000000000000';
  select count(*) into v_antes from tickets.email_envios where conta_id = 'e0000000-0000-4000-8000-000000000000';
  perform tickets.notificar('e0000000-0000-4000-8000-000000000000', p_para, 'e0000000-0000-4000-8000-000000000101', p_tipo);
  return (select count(*) from tickets.email_envios where conta_id = 'e0000000-0000-4000-8000-000000000000') - v_antes;
end $$;
select is((select array_agg(pg_temp.novos(t, '{"email.notificar_resposta": false, "email.notificar_status": false, "email.notificar_resolvido": false}'))
           from unnest(array['mensagem_publica', 'aguardando_cliente', 'lembrete_resposta', 'fechado', 'resolvido']) t), array[0, 0, 0, 0, 0], 'desligado não sai');
select is((select array_agg(pg_temp.novos(t, '{}')) from unnest(array['mensagem_publica', 'aguardando_cliente', 'lembrete_resposta', 'fechado', 'resolvido']) t),
          array[1, 1, 1, 1, 1], 'sem nada salvo, tudo sai');
select is(pg_temp.novos('chamado_aberto', '{"email.notificar_criacao": false}'), 1, 'a confirmação de quem abriu sai sempre');
select pg_temp.novos('chamado_aberto', '{"cliente.ver_prazo": false}');
select ok(not exists (select 1 from tickets.montar_email('chamado_aberto', 'e0000000-0000-4000-8000-0000000000a1', 'e0000000-0000-4000-8000-000000000101') m
                      where m.corpo like '%Previsão%'), 'sem a previsão, quando a conta a esconde');

select is(array[pg_temp.novos('atribuido', '{}', 'e0000000-0000-4000-8000-0000000000a2'),
                pg_temp.novos('atribuido', '{"atendente.email_ao_ser_atribuido": false}', 'e0000000-0000-4000-8000-0000000000a2')],
          array[1, 0], 'quem recebe o chamado recebe e-mail, só com a chave ligada');
select ok((select m.corpo like 'Chamado #1 com você%Prazo: 09/12/2026 às 15:00%' from tickets.montar_email('atribuido', 'e0000000-0000-4000-8000-0000000000a2', 'e0000000-0000-4000-8000-000000000101') m),
          'o e-mail de atribuição traz o prazo');

select * from finish();
rollback;
