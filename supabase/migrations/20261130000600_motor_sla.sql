-- Etapa 3 · Motor de SLA (escopo 7.4 e 7.5)
-- Tudo em horas úteis: minutos dentro dos turnos do calendário, excluindo feriados.
-- Os cálculos usam o fuso do calendário; o banco grava em UTC (timestamptz).
-- As funções recebem p_agora para que os testes sejam determinísticos.

-- Feriado no calendário (data exata ou recorrente no mesmo dia/mês).
create or replace function tickets.eh_feriado(p_calendario uuid, p_data date)
returns boolean
language sql
stable
as $$
  select exists (
    select 1 from tickets.feriados f
    where f.calendario_id = p_calendario
      and (f.data = p_data
           or (f.recorrente_anual
               and extract(month from f.data) = extract(month from p_data)
               and extract(day from f.data) = extract(day from p_data)))
  )
$$;

-- Vencimento: a partir de p_inicio, soma p_minutos úteis.
-- Se p_inicio está fora do turno, a contagem começa no início do próximo turno.
-- Com p_minutos = 0, retorna o próximo instante útil.
create or replace function tickets.calcular_vencimento(
  p_inicio timestamptz, p_minutos integer, p_calendario uuid)
returns timestamptz
language plpgsql
stable
as $$
declare
  v_fuso      text;
  v_local     timestamp;
  v_dia       date;
  v_restante  numeric := greatest(p_minutos, 0);
  v_turno     record;
  v_ini       timestamp;
  v_fim       timestamp;
  v_disp      numeric;
begin
  select fuso into v_fuso from tickets.calendarios where id = p_calendario;
  if v_fuso is null then
    raise exception 'calendário % não encontrado', p_calendario;
  end if;

  v_local := p_inicio at time zone v_fuso;
  v_dia := v_local::date;

  -- Limite de segurança: 10 anos de dias.
  for i in 0 .. 3660 loop
    if not tickets.eh_feriado(p_calendario, v_dia) then
      for v_turno in
        select t.inicio, t.fim from tickets.calendario_turnos t
        where t.calendario_id = p_calendario
          and t.dia_semana = extract(dow from v_dia)
        order by t.inicio
      loop
        v_ini := v_dia + v_turno.inicio;
        v_fim := v_dia + v_turno.fim;
        continue when v_fim <= v_local;
        v_ini := greatest(v_ini, v_local);
        v_disp := extract(epoch from (v_fim - v_ini)) / 60;
        if v_disp >= v_restante then
          return (v_ini + v_restante * interval '1 minute') at time zone v_fuso;
        end if;
        v_restante := v_restante - v_disp;
      end loop;
    end if;
    v_dia := v_dia + 1;
  end loop;

  raise exception 'calendário % não tem turnos suficientes para calcular o prazo', p_calendario;
end
$$;

-- Minutos úteis entre dois instantes (usado ao pausar o SLA).
create or replace function tickets.minutos_uteis_entre(
  p_de timestamptz, p_ate timestamptz, p_calendario uuid)
returns integer
language plpgsql
stable
as $$
declare
  v_fuso   text;
  v_de     timestamp;
  v_ate    timestamp;
  v_dia    date;
  v_total  numeric := 0;
  v_turno  record;
  v_ini    timestamp;
  v_fim    timestamp;
begin
  if p_ate <= p_de then
    return 0;
  end if;
  select fuso into v_fuso from tickets.calendarios where id = p_calendario;
  v_de := p_de at time zone v_fuso;
  v_ate := p_ate at time zone v_fuso;
  v_dia := v_de::date;

  while v_dia <= v_ate::date loop
    if not tickets.eh_feriado(p_calendario, v_dia) then
      for v_turno in
        select t.inicio, t.fim from tickets.calendario_turnos t
        where t.calendario_id = p_calendario and t.dia_semana = extract(dow from v_dia)
      loop
        v_ini := greatest(v_dia + v_turno.inicio, v_de);
        v_fim := least(v_dia + v_turno.fim, v_ate);
        if v_fim > v_ini then
          v_total := v_total + extract(epoch from (v_fim - v_ini)) / 60;
        end if;
      end loop;
    end if;
    v_dia := v_dia + 1;
  end loop;

  return floor(v_total)::integer;
end
$$;

-- Dia útil: tem turno e não é feriado.
create or replace function tickets.eh_dia_util(p_calendario uuid, p_data date)
returns boolean
language sql
stable
as $$
  select not tickets.eh_feriado(p_calendario, p_data)
     and exists (select 1 from tickets.calendario_turnos t
                 where t.calendario_id = p_calendario and t.dia_semana = extract(dow from p_data))
$$;

-- Soma p_dias dias úteis a p_inicio, mantendo o horário local.
create or replace function tickets.somar_dias_uteis(
  p_inicio timestamptz, p_dias integer, p_calendario uuid)
returns timestamptz
language plpgsql
stable
as $$
declare
  v_fuso   text;
  v_local  timestamp;
  v_dia    date;
  v_conta  integer := 0;
begin
  select fuso into v_fuso from tickets.calendarios where id = p_calendario;
  v_local := p_inicio at time zone v_fuso;
  v_dia := v_local::date;
  while v_conta < p_dias loop
    v_dia := v_dia + 1;
    if tickets.eh_dia_util(p_calendario, v_dia) then
      v_conta := v_conta + 1;
    end if;
    if v_dia > v_local::date + 3660 then
      raise exception 'calendário % sem dias úteis', p_calendario;
    end if;
  end loop;
  return (v_dia + v_local::time) at time zone v_fuso;
end
$$;

-- Política vigente: a da prioridade exata, senão a que vale para todas (prioridade nula).
create or replace function tickets.politica_vigente(
  p_conta uuid, p_nivel tickets.nivel_suporte, p_prioridade tickets.prioridade_ticket)
returns tickets.politicas_sla
language sql
stable
as $$
  select p.* from tickets.politicas_sla p
  where p.conta_id = p_conta and p.nivel = p_nivel and p.ativa
    and (p.prioridade = p_prioridade or p.prioridade is null)
  order by p.prioridade nulls last
  limit 1
$$;

-- Minuto (desde o início da contagem) em que o alerta dispara.
create or replace function tickets.minutos_alerta(p_politica tickets.politicas_sla)
returns integer
language sql
immutable
as $$
  select ceil(p_politica.prazo_resolucao_min * p_politica.alerta_percentual / 100.0)::integer
$$;

-- Inicia (ou reinicia) o SLA com o prazo integral do nível atual, contado de p_agora.
-- Usado na abertura, na escalação (7.4 regra 4) e na reabertura (regra 5).
create or replace function tickets.sla_iniciar(
  p_ticket uuid, p_agora timestamptz default now(), p_motivo text default 'abertura',
  p_autor uuid default null)
returns timestamptz
language plpgsql
as $$
declare
  v_t    tickets.tickets;
  v_pol  tickets.politicas_sla;
  v_vence timestamptz;
begin
  select * into v_t from tickets.tickets where id = p_ticket for update;
  if not found then
    raise exception 'chamado % não encontrado', p_ticket;
  end if;

  v_pol := tickets.politica_vigente(v_t.conta_id, v_t.nivel, v_t.prioridade);
  if v_pol.id is null then
    raise exception 'sem política de SLA ativa para o nível %', v_t.nivel
      using errcode = 'P0002';
  end if;

  v_vence := tickets.calcular_vencimento(p_agora, v_pol.prazo_resolucao_min, v_pol.calendario_id);

  update tickets.tickets set
    sla_politica_id = v_pol.id,
    sla_inicio_em = p_agora,
    sla_minutos_consumidos = 0,
    sla_vence_em = v_vence,
    sla_alerta_em = tickets.calcular_vencimento(p_agora, tickets.minutos_alerta(v_pol), v_pol.calendario_id),
    sla_pausado_em = null,
    sla_alerta_enviado = false,
    sla_vencido = false,
    lembrete_enviado = false
  where id = p_ticket;

  if v_t.sla_vence_em is not null then
    insert into tickets.ticket_eventos (conta_id, ticket_id, autor_id, tipo, de, para, dados)
    values (v_t.conta_id, p_ticket, p_autor, 'sla_recalculado',
            v_t.sla_vence_em::text, v_vence::text, jsonb_build_object('motivo', p_motivo));
  end if;

  return v_vence;
end
$$;

-- Pausa ("Aguardando cliente"): guarda os minutos úteis já consumidos.
create or replace function tickets.sla_pausar(p_ticket uuid, p_agora timestamptz default now())
returns void
language plpgsql
as $$
declare
  v_t    tickets.tickets;
  v_cal  uuid;
begin
  select * into v_t from tickets.tickets where id = p_ticket for update;
  if v_t.sla_pausado_em is not null or v_t.sla_inicio_em is null then
    return;
  end if;
  select calendario_id into v_cal from tickets.politicas_sla where id = v_t.sla_politica_id;

  update tickets.tickets set
    sla_minutos_consumidos = sla_minutos_consumidos
      + tickets.minutos_uteis_entre(v_t.sla_inicio_em, p_agora, v_cal),
    sla_pausado_em = p_agora,
    lembrete_enviado = false
  where id = p_ticket;
end
$$;

-- Retomada: recalcula o vencimento a partir de p_agora com os minutos restantes.
create or replace function tickets.sla_retomar(
  p_ticket uuid, p_agora timestamptz default now(), p_autor uuid default null)
returns timestamptz
language plpgsql
as $$
declare
  v_t      tickets.tickets;
  v_pol    tickets.politicas_sla;
  v_vence  timestamptz;
begin
  select * into v_t from tickets.tickets where id = p_ticket for update;
  if v_t.sla_pausado_em is null then
    return v_t.sla_vence_em;
  end if;
  select * into v_pol from tickets.politicas_sla where id = v_t.sla_politica_id;

  v_vence := tickets.calcular_vencimento(
    p_agora, greatest(v_pol.prazo_resolucao_min - v_t.sla_minutos_consumidos, 0), v_pol.calendario_id);

  update tickets.tickets set
    sla_inicio_em = p_agora,
    sla_vence_em = v_vence,
    sla_alerta_em = case when sla_alerta_enviado then sla_alerta_em else
      tickets.calcular_vencimento(
        p_agora, greatest(tickets.minutos_alerta(v_pol) - v_t.sla_minutos_consumidos, 0), v_pol.calendario_id)
      end,
    sla_pausado_em = null,
    lembrete_enviado = false
  where id = p_ticket;

  insert into tickets.ticket_eventos (conta_id, ticket_id, autor_id, tipo, de, para, dados)
  values (v_t.conta_id, p_ticket, p_autor, 'sla_recalculado', v_t.sla_vence_em::text, v_vence::text,
          jsonb_build_object('motivo', 'retomada', 'minutos_consumidos', v_t.sla_minutos_consumidos));

  return v_vence;
end
$$;

-- Notificação na plataforma (sininho).
create or replace function tickets.notificar(
  p_conta uuid, p_usuario uuid, p_ticket uuid, p_tipo text)
returns void
language sql
as $$
  insert into tickets.notificacoes (conta_id, usuario_id, ticket_id, tipo)
  select p_conta, p_usuario, p_ticket, p_tipo where p_usuario is not null
$$;

create or replace function tickets.notificar_gestores(p_conta uuid, p_ticket uuid, p_tipo text)
returns void
language sql
as $$
  insert into tickets.notificacoes (conta_id, usuario_id, ticket_id, tipo)
  select p_conta, u.id, p_ticket, p_tipo
  from tickets.usuarios u
  where u.conta_id = p_conta and u.perfil = 'gestor' and u.ativo
$$;

-- Job de SLA (a cada 1 minuto). Idempotente: rodar duas vezes não duplica alertas nem eventos.
--  1. Alerta ao atingir o percentual (responsável e gestores).
--  2. Vencimento: marca sla_vencido e avisa responsável e gestores.
--  3. Aguardando cliente: lembrete na metade e encerramento após X dias úteis.
--  4. Resolvido: fecha após Y dias corridos sem reabertura.
create or replace function tickets.processar_sla(p_agora timestamptz default now())
returns jsonb
language plpgsql
as $$
declare
  v_t          record;
  v_alertas    integer := 0;
  v_vencidos   integer := 0;
  v_lembretes  integer := 0;
  v_fechados_aguardando integer := 0;
  v_fechados_resolvidos integer := 0;
begin
  -- Evita duas execuções simultâneas.
  if not pg_try_advisory_xact_lock(hashtext('tickets.processar_sla')) then
    return jsonb_build_object('ignorado', 'execução já em andamento');
  end if;

  -- 1. Alertas
  for v_t in
    update tickets.tickets set sla_alerta_enviado = true
    where status in ('novo', 'em_atendimento')
      and not sla_alerta_enviado and sla_alerta_em is not null and sla_alerta_em <= p_agora
    returning id, conta_id, responsavel_id, sla_vence_em
  loop
    insert into tickets.ticket_eventos (conta_id, ticket_id, tipo, dados)
    values (v_t.conta_id, v_t.id, 'sla_alerta', jsonb_build_object('sla_vence_em', v_t.sla_vence_em));
    perform tickets.notificar(v_t.conta_id, v_t.responsavel_id, v_t.id, 'sla_alerta');
    perform tickets.notificar_gestores(v_t.conta_id, v_t.id, 'sla_alerta');
    v_alertas := v_alertas + 1;
  end loop;

  -- 2. Vencidos (vencido sem responsável também chega ao gestor)
  for v_t in
    update tickets.tickets set sla_vencido = true
    where status in ('novo', 'em_atendimento')
      and not sla_vencido and sla_vence_em is not null and sla_vence_em <= p_agora
    returning id, conta_id, responsavel_id, sla_vence_em
  loop
    insert into tickets.ticket_eventos (conta_id, ticket_id, tipo, dados)
    values (v_t.conta_id, v_t.id, 'sla_vencido',
            jsonb_build_object('sla_vence_em', v_t.sla_vence_em, 'sem_responsavel', v_t.responsavel_id is null));
    perform tickets.notificar(v_t.conta_id, v_t.responsavel_id, v_t.id, 'sla_vencido');
    perform tickets.notificar_gestores(v_t.conta_id, v_t.id, 'sla_vencido');
    v_vencidos := v_vencidos + 1;
  end loop;

  -- 3. Aguardando cliente
  for v_t in
    select t.id, t.conta_id, t.aberto_por_id, t.sla_pausado_em, t.lembrete_enviado,
           p.calendario_id, coalesce(c.dias_encerramento_auto, 5) as dias
    from tickets.tickets t
    join tickets.politicas_sla p on p.id = t.sla_politica_id
    left join tickets.configuracoes_conta c on c.conta_id = t.conta_id
    where t.status = 'aguardando_cliente' and t.sla_pausado_em is not null
    for update of t skip locked
  loop
    if p_agora >= tickets.somar_dias_uteis(v_t.sla_pausado_em, v_t.dias, v_t.calendario_id) then
      update tickets.tickets set status = 'fechado', fechado_em = p_agora,
        motivo_fechamento = 'sem_resposta_cliente'
      where id = v_t.id;
      insert into tickets.ticket_mensagens (conta_id, ticket_id, tipo, corpo)
      values (v_t.conta_id, v_t.id, 'sistema',
              'Chamado encerrado automaticamente porque não recebemos sua resposta. Se precisar, abra um novo chamado.');
      insert into tickets.ticket_eventos (conta_id, ticket_id, tipo, de, para, dados)
      values (v_t.conta_id, v_t.id, 'status', 'aguardando_cliente', 'fechado',
              jsonb_build_object('motivo', 'sem_resposta_cliente'));
      perform tickets.notificar(v_t.conta_id, v_t.aberto_por_id, v_t.id, 'fechado_automaticamente');
      v_fechados_aguardando := v_fechados_aguardando + 1;
    elsif not v_t.lembrete_enviado
      and p_agora >= tickets.somar_dias_uteis(v_t.sla_pausado_em, greatest(v_t.dias / 2, 1), v_t.calendario_id) then
      update tickets.tickets set lembrete_enviado = true where id = v_t.id;
      perform tickets.notificar(v_t.conta_id, v_t.aberto_por_id, v_t.id, 'lembrete_resposta');
      v_lembretes := v_lembretes + 1;
    end if;
  end loop;

  -- 4. Resolvidos sem reabertura no prazo
  for v_t in
    update tickets.tickets t set status = 'fechado', fechado_em = p_agora,
      motivo_fechamento = 'prazo_reabertura_expirado'
    from (select tt.id, coalesce(c.dias_reabertura, 7) as dias
          from tickets.tickets tt
          left join tickets.configuracoes_conta c on c.conta_id = tt.conta_id
          where tt.status = 'resolvido') r
    where t.id = r.id and t.resolvido_em + make_interval(days => r.dias) <= p_agora
    returning t.id, t.conta_id, t.aberto_por_id
  loop
    insert into tickets.ticket_eventos (conta_id, ticket_id, tipo, de, para, dados)
    values (v_t.conta_id, v_t.id, 'status', 'resolvido', 'fechado',
            jsonb_build_object('motivo', 'prazo_reabertura_expirado'));
    perform tickets.notificar(v_t.conta_id, v_t.aberto_por_id, v_t.id, 'fechado_automaticamente');
    v_fechados_resolvidos := v_fechados_resolvidos + 1;
  end loop;

  return jsonb_build_object(
    'alertas', v_alertas, 'vencidos', v_vencidos, 'lembretes', v_lembretes,
    'fechados_aguardando', v_fechados_aguardando, 'fechados_resolvidos', v_fechados_resolvidos);
end
$$;

-- Permissões: a API usa as funções de SLA dentro das próprias transações (sujeitas ao RLS).
grant execute on all functions in schema tickets to tickets_api;
-- O job roda só pelo pg_cron (dono), nunca pela API.
revoke execute on function tickets.processar_sla(timestamptz) from tickets_api, public;
