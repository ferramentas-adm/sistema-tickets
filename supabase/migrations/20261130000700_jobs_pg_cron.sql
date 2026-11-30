-- Etapa 3 · Agendamento do job de SLA no pg_cron (a cada 1 minuto).
create extension if not exists pg_cron;

-- cron.schedule com nome substitui o agendamento existente (idempotente).
select cron.schedule(
  'tickets-processar-sla',
  '* * * * *',
  $$ select tickets.processar_sla() $$
);
