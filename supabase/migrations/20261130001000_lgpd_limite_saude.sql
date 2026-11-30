-- Fechamento do MVP · LGPD, limite de requisições e saúde dos jobs (escopo, seções 9.2 e 12).

-- ---------------------------------------------------------------- LGPD
-- Anonimizar um usuário também troca o destinatário dos e-mails já registrados.
grant update (para) on tickets.email_envios to tickets_api;

-- ---------------------------------------------------------------- limite de requisições
-- Decisão pendente 16: limite por conta (padrão sugerido 600 por minuto).
alter table tickets.configuracoes_conta
  add column limite_requisicoes_min integer not null default 600 check (limite_requisicoes_min > 0);

-- Contador por conta e por minuto. Sem RLS de leitura para a API: só a função abaixo mexe.
create table tickets.limite_requisicoes (
  conta_id   uuid not null references tickets.contas (id),
  janela     timestamptz not null,
  contagem   integer not null default 0,
  primary key (conta_id, janela)
);
alter table tickets.limite_requisicoes enable row level security;

-- Soma uma requisição na janela do minuto atual e diz se a conta passou do limite.
-- Retorna os segundos até a próxima janela quando passou (para o cabeçalho Retry-After), ou null.
create or replace function tickets.consumir_requisicao(p_conta uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_janela   timestamptz := date_trunc('minute', now());
  v_contagem integer;
  v_limite   integer;
begin
  insert into tickets.limite_requisicoes as l (conta_id, janela, contagem)
  values (p_conta, v_janela, 1)
  on conflict (conta_id, janela) do update set contagem = l.contagem + 1
  returning contagem into v_contagem;

  select coalesce(c.limite_requisicoes_min, 600) into v_limite
  from (select 1) x left join tickets.configuracoes_conta c on c.conta_id = p_conta;

  if v_contagem > v_limite then
    return greatest(1, 60 - extract(second from now())::integer);
  end if;
  return null;
end
$$;
revoke execute on function tickets.consumir_requisicao(uuid) from public;
grant execute on function tickets.consumir_requisicao(uuid) to tickets_api;

-- Limpeza das janelas antigas, uma vez por hora.
select cron.schedule('tickets-limpar-limites', '7 * * * *',
  $$ delete from tickets.limite_requisicoes where janela < now() - interval '1 hour' $$);

-- ---------------------------------------------------------------- saúde dos jobs
-- Resumo para GET /saude (público): só estados e números agregados, nada de dados de conta.
create or replace function tickets.saude_jobs()
returns table (job text, ultima_execucao timestamptz, ultimo_status text)
language sql
stable
security definer
set search_path = ''
as $$
  select j.jobname::text, d.start_time, d.status::text
  from cron.job j
  left join lateral (
    select r.start_time, r.status from cron.job_run_details r
    where r.jobid = j.jobid order by r.start_time desc limit 1
  ) d on true
  where j.jobname in ('tickets-processar-sla', 'tickets-enviar-emails')
$$;

create or replace function tickets.saude_emails()
returns table (atrasados integer, falhas_24h integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*)::integer from tickets.email_envios
      where status = 'pendente' and proxima_tentativa_em < now() - interval '15 minutes'),
    (select count(*)::integer from tickets.email_envios
      where status = 'falhou' and atualizado_em > now() - interval '24 hours')
$$;

revoke execute on function tickets.saude_jobs() from public;
revoke execute on function tickets.saude_emails() from public;
grant execute on function tickets.saude_jobs() to tickets_api;
grant execute on function tickets.saude_emails() to tickets_api;
