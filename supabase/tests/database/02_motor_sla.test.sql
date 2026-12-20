-- Etapa 3 · Motor de SLA: casos 1–9, 15 e 16 da seção 15 do escopo.
-- Datas: 04/12/2026 é sexta-feira. Fuso America/Sao_Paulo (-03).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = extensions, public;

select plan(24);

-- Conta de teste com três calendários:
--   c1: seg–sex 9h–18h; c2: igual, com feriado em 08/12; c3: 9h–12h e 13h–18h (almoço).
insert into tickets.contas (id, nome, slug) values ('50000000-0000-4000-8000-000000000000', 'Conta SLA', 'conta-sla');
insert into tickets.configuracoes_conta (conta_id) values ('50000000-0000-4000-8000-000000000000');

insert into tickets.calendarios (id, conta_id, nome, padrao) values
  ('50000000-0000-4000-8000-0000000000c1', '50000000-0000-4000-8000-000000000000', 'c1', true),
  ('50000000-0000-4000-8000-0000000000c2', '50000000-0000-4000-8000-000000000000', 'c2', false),
  ('50000000-0000-4000-8000-0000000000c3', '50000000-0000-4000-8000-000000000000', 'c3', false);

insert into tickets.calendario_turnos (conta_id, calendario_id, dia_semana, inicio, fim)
select '50000000-0000-4000-8000-000000000000', c::uuid, d, '09:00', '18:00'
from generate_series(1, 5) d,
     unnest(array['50000000-0000-4000-8000-0000000000c1', '50000000-0000-4000-8000-0000000000c2']) c;
insert into tickets.calendario_turnos (conta_id, calendario_id, dia_semana, inicio, fim)
select '50000000-0000-4000-8000-000000000000', '50000000-0000-4000-8000-0000000000c3', d, i::time, f::time
from generate_series(1, 5) d, (values ('09:00', '12:00'), ('13:00', '18:00')) t (i, f);

insert into tickets.feriados (conta_id, calendario_id, data, descricao)
values ('50000000-0000-4000-8000-000000000000', '50000000-0000-4000-8000-0000000000c2', '2026-12-08', 'Feriado de teste');

-- Caso 1: N1 (24h úteis) aberto sexta 16h → quarta 13h
select is(tickets.calcular_vencimento('2026-12-04 16:00-03', 1440, '50000000-0000-4000-8000-0000000000c1'),
          '2026-12-09 13:00-03'::timestamptz, 'caso 1: aberto sexta 16h vence quarta 13h');

-- Caso 2: aberto sábado 10h → relógio começa segunda 9h
select is(tickets.calcular_vencimento('2026-12-05 10:00-03', 0, '50000000-0000-4000-8000-0000000000c1'),
          '2026-12-07 09:00-03'::timestamptz, 'caso 2: sábado 10h começa a contar segunda 9h');
select is(tickets.calcular_vencimento('2026-12-05 10:00-03', 60, '50000000-0000-4000-8000-0000000000c1'),
          '2026-12-07 10:00-03'::timestamptz, 'caso 2: 1h útil a partir de sábado vence segunda 10h');

-- Caso 3: feriado na terça não conta
select is(tickets.calcular_vencimento('2026-12-04 16:00-03', 1440, '50000000-0000-4000-8000-0000000000c2'),
          '2026-12-10 13:00-03'::timestamptz, 'caso 3: com feriado na terça, vence quinta 13h');

-- Caso 4: pausa de almoço não conta
select is(tickets.calcular_vencimento('2026-12-07 11:00-03', 120, '50000000-0000-4000-8000-0000000000c3'),
          '2026-12-07 14:00-03'::timestamptz, 'caso 4: 2h úteis a partir de 11h vencem 14h (almoço não conta)');
select is(tickets.minutos_uteis_entre('2026-12-07 11:00-03', '2026-12-07 14:00-03', '50000000-0000-4000-8000-0000000000c3'),
          120, 'caso 4: entre 11h e 14h há 120 minutos úteis');

-- Estrutura para chamados: filas, políticas 24/48/72 (alerta 80%), categoria, empresa, cliente e Operador.
insert into tickets.filas (id, conta_id, nome, nivel) values
  ('50000000-0000-4000-8000-0000000000f1', '50000000-0000-4000-8000-000000000000', 'N1', 'N1'),
  ('50000000-0000-4000-8000-0000000000f2', '50000000-0000-4000-8000-000000000000', 'N2', 'N2');
insert into tickets.politicas_sla (conta_id, nivel, prazo_resolucao_min, alerta_percentual, calendario_id)
select '50000000-0000-4000-8000-000000000000', n::tickets.nivel_suporte, m, 80, '50000000-0000-4000-8000-0000000000c1'
from (values ('N1', 1440), ('N2', 2880), ('N3', 4320)) p (n, m);
insert into tickets.categorias (id, conta_id, nome, nivel_padrao, fila_padrao_id) values
  ('50000000-0000-4000-8000-0000000000ca', '50000000-0000-4000-8000-000000000000', 'Cat', 'N1', '50000000-0000-4000-8000-0000000000f1');
insert into tickets.empresas_clientes (id, conta_id, id_externo, nome) values
  ('50000000-0000-4000-8000-0000000000e1', '50000000-0000-4000-8000-000000000000', 'emp', 'Empresa');
insert into tickets.usuarios (id, conta_id, id_externo, empresa_cliente_id, nome, email, perfil) values
  ('50000000-0000-4000-8000-0000000000a1', '50000000-0000-4000-8000-000000000000', 'cli', '50000000-0000-4000-8000-0000000000e1', 'Cliente', 'cliente@exemplo.com', 'cliente'),
  ('50000000-0000-4000-8000-0000000000a2', '50000000-0000-4000-8000-000000000000', 'op', null, 'Operador', 'operador@exemplo.com', 'gestor');
-- Usuário novo nasce Colaborador; o papel de Operador é dado depois (decisão 0022).
update tickets.usuarios set papel_id = (select id from tickets.papeis where conta_id = '50000000-0000-4000-8000-000000000000' and nome = 'Dono')
where id = '50000000-0000-4000-8000-0000000000a2';

-- Chamados de teste (t5 pausa, t6 escalação, t7 reabertura, t8 alerta/vencimento, t15 aguardando, t16 resolvido)
insert into tickets.tickets (id, conta_id, empresa_cliente_id, aberto_por_id, assunto, descricao, categoria_id, nivel, fila_id)
select ('50000000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid,
       '50000000-0000-4000-8000-000000000000', '50000000-0000-4000-8000-0000000000e1',
       '50000000-0000-4000-8000-0000000000a1', 'Chamado ' || n, 'Descrição de teste longa',
       '50000000-0000-4000-8000-0000000000ca', 'N1', '50000000-0000-4000-8000-0000000000f1'
from unnest(array[5, 6, 7, 8, 15, 16]) n;

select tickets.sla_iniciar(id, '2026-12-07 09:00-03')
from tickets.tickets where conta_id = '50000000-0000-4000-8000-000000000000';

select is((select sla_vence_em from tickets.tickets where id = '50000000-0000-4000-8000-000000000105'),
          '2026-12-09 15:00-03'::timestamptz, 'abertura segunda 9h (N1) vence quarta 15h');

-- Caso 5: aguardando cliente por 2 dias → prazo não anda
select tickets.sla_pausar('50000000-0000-4000-8000-000000000105', '2026-12-07 10:00-03');
select is((select sla_minutos_consumidos from tickets.tickets where id = '50000000-0000-4000-8000-000000000105'),
          60, 'caso 5: ao pausar, guarda 60 minutos consumidos');
select tickets.sla_retomar('50000000-0000-4000-8000-000000000105', '2026-12-09 10:00-03');
select is((select sla_vence_em from tickets.tickets where id = '50000000-0000-4000-8000-000000000105'),
          '2026-12-11 15:00-03'::timestamptz, 'caso 5: retomada quarta 10h com 1380 min restantes vence sexta 15h');

-- Caso 6: escalado de N1 para N2 → novo prazo de 48h úteis contado da escalação
update tickets.tickets set nivel = 'N2', fila_id = '50000000-0000-4000-8000-0000000000f2'
where id = '50000000-0000-4000-8000-000000000106';
select tickets.sla_iniciar('50000000-0000-4000-8000-000000000106', '2026-12-07 10:00-03', 'escalacao');
select is((select sla_vence_em from tickets.tickets where id = '50000000-0000-4000-8000-000000000106'),
          '2026-12-14 13:00-03'::timestamptz, 'caso 6: escalado segunda 10h para N2 vence na segunda seguinte 13h');
select ok(exists (select 1 from tickets.ticket_eventos
                  where ticket_id = '50000000-0000-4000-8000-000000000106' and tipo = 'sla_recalculado'
                    and dados ->> 'motivo' = 'escalacao' and de::timestamptz = '2026-12-09 15:00-03'),
          'caso 6: evento registra o vencimento anterior');

-- Caso 7: reaberto → prazo integral do nível atual
update tickets.tickets set status = 'resolvido', resolvido_em = '2026-12-08 10:00-03'
where id = '50000000-0000-4000-8000-000000000107';
update tickets.tickets set status = 'em_atendimento', resolvido_em = null, reaberto_qtd = reaberto_qtd + 1
where id = '50000000-0000-4000-8000-000000000107';
select tickets.sla_iniciar('50000000-0000-4000-8000-000000000107', '2026-12-10 09:00-03', 'reabertura');
select is((select sla_vence_em from tickets.tickets where id = '50000000-0000-4000-8000-000000000107'),
          '2026-12-14 15:00-03'::timestamptz, 'caso 7: reaberto quinta 9h vence segunda 15h (24h úteis integrais)');

-- Caso 8: 80% do prazo → um único alerta (1152 min úteis desde segunda 9h = quarta 10h12)
select is((select sla_alerta_em from tickets.tickets where id = '50000000-0000-4000-8000-000000000108'),
          '2026-12-09 10:12-03'::timestamptz, 'caso 8: alerta previsto para quarta 10h12');
-- Deixa só o t8 correndo para isolar a contagem.
update tickets.tickets set status = 'aguardando_cliente'
where id in ('50000000-0000-4000-8000-000000000106', '50000000-0000-4000-8000-000000000107');
select tickets.processar_sla('2026-12-09 10:30-03');
select tickets.processar_sla('2026-12-09 10:31-03');
select is((select count(*)::int from tickets.ticket_eventos
           where ticket_id = '50000000-0000-4000-8000-000000000108' and tipo = 'sla_alerta'),
          1, 'caso 8: job rodando duas vezes gera um único alerta');
select is((select count(*)::int from tickets.notificacoes
           where ticket_id = '50000000-0000-4000-8000-000000000108' and tipo = 'sla_alerta'
             and usuario_id = '50000000-0000-4000-8000-0000000000a2'),
          1, 'caso 8: Operador recebe uma notificação de alerta');

-- Caso 9: prazo vencido → alerta e sla_vencido = true
select tickets.processar_sla('2026-12-09 15:01-03');
select ok((select sla_vencido from tickets.tickets where id = '50000000-0000-4000-8000-000000000108'),
          'caso 9: sla_vencido = true');
select is((select count(*)::int from tickets.ticket_eventos
           where ticket_id = '50000000-0000-4000-8000-000000000108' and tipo = 'sla_vencido'),
          1, 'caso 9: evento de vencimento registrado');

-- Caso 15: aguardando cliente sem resposta por 5 dias úteis → fecha sozinho e avisa
update tickets.tickets set status = 'aguardando_cliente' where id = '50000000-0000-4000-8000-000000000115';
select tickets.sla_pausar('50000000-0000-4000-8000-000000000115', '2026-12-07 10:00-03');
select tickets.processar_sla('2026-12-09 10:01-03');
select ok((select lembrete_enviado and status = 'aguardando_cliente' from tickets.tickets
           where id = '50000000-0000-4000-8000-000000000115'),
          'caso 15: lembrete enviado na metade do prazo (2 dias úteis)');
select tickets.processar_sla('2026-12-14 09:59-03');
select is((select status::text from tickets.tickets where id = '50000000-0000-4000-8000-000000000115'),
          'aguardando_cliente', 'caso 15: ainda aberto um minuto antes de 5 dias úteis');
select tickets.processar_sla('2026-12-14 10:00-03');
select is((select status::text || '/' || motivo_fechamento from tickets.tickets
           where id = '50000000-0000-4000-8000-000000000115'),
          'fechado/sem_resposta_cliente', 'caso 15: fechado após 5 dias úteis');
select ok(exists (select 1 from tickets.notificacoes
                  where ticket_id = '50000000-0000-4000-8000-000000000115'
                    and usuario_id = '50000000-0000-4000-8000-0000000000a1' and tipo = 'fechado_automaticamente'),
          'caso 15: cliente avisado do encerramento');

-- Caso 16: resolvido sem ação por 7 dias corridos → fecha sozinho
update tickets.tickets set status = 'resolvido', resolvido_em = '2026-12-01 10:00-03'
where id = '50000000-0000-4000-8000-000000000116';
-- "Encerrar chamados parados automaticamente" desligado: o prazo passa e ele continua resolvido.
insert into tickets.configuracoes_conta (conta_id, politicas)
select conta_id, '{"inativos.ativo": false}' from tickets.tickets where id = '50000000-0000-4000-8000-000000000116'
on conflict (conta_id) do update set politicas = excluded.politicas;
select tickets.processar_sla('2026-12-20 10:00-03');
select is((select status::text from tickets.tickets where id = '50000000-0000-4000-8000-000000000116'),
          'resolvido', 'caso 16: com a chave desligada, não fecha sozinho');
update tickets.configuracoes_conta set politicas = '{}' where conta_id = (select conta_id from tickets.tickets where id = '50000000-0000-4000-8000-000000000116');
select tickets.processar_sla('2026-12-08 09:59-03');
select is((select status::text from tickets.tickets where id = '50000000-0000-4000-8000-000000000116'),
          'resolvido', 'caso 16: ainda resolvido antes de 7 dias');
select tickets.processar_sla('2026-12-08 10:00-03');
select is((select status::text || '/' || motivo_fechamento from tickets.tickets
           where id = '50000000-0000-4000-8000-000000000116'),
          'fechado/prazo_reabertura_expirado', 'caso 16: fechado após 7 dias corridos');

select * from finish();
rollback;
