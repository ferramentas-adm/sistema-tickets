-- Lembrete e encerramento automático avisam o cliente do chamado, e não quem o abriu.
-- Antes, no chamado que a equipe abre em nome da empresa, "aguardando a sua resposta" e "encerrado automaticamente"
-- iam para a pessoa da equipe, e os clientes não ficavam sabendo.

-- O mesmo que notificarCliente (servidor/eventos.js): quem abriu ou, se foi a equipe, todos os clientes ativos da
-- empresa (os que enxergam o chamado). Chamado criado pela API sem pessoa não avisa ninguém.
create function tickets.notificar_cliente(p_ticket uuid, p_tipo text)
returns void
language sql
as $$
  insert into tickets.notificacoes (conta_id, usuario_id, ticket_id, tipo)
  select t.conta_id, u.id, t.id, p_tipo
  from tickets.tickets t
  join tickets.usuarios quem on quem.id = t.aberto_por_id
  join tickets.usuarios u on u.conta_id = t.conta_id
    and (u.id = quem.id or (quem.perfil <> 'cliente' and u.empresa_cliente_id = t.empresa_cliente_id and u.ativo))
    and u.perfil = 'cliente'
  where t.id = p_ticket
$$;
-- Só a rotina de prazos usa.
revoke execute on function tickets.notificar_cliente(uuid, text) from tickets_api, public;

-- Igual à de 20261225000100_politicas_de_chamados.sql, trocando os três avisos ao cliente.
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
    select t.id, t.conta_id, t.sla_pausado_em, t.lembrete_enviado,
           p.calendario_id, coalesce(c.dias_encerramento_auto, 5) as dias
    from tickets.tickets t
    join tickets.politicas_sla p on p.id = t.sla_politica_id
    left join tickets.configuracoes_conta c on c.conta_id = t.conta_id
    where t.status = 'aguardando_cliente' and t.sla_pausado_em is not null
      and coalesce((c.politicas->>'inativos.ativo')::boolean, true)
    for update of t skip locked
  loop
    if p_agora >= tickets.somar_dias_uteis(v_t.sla_pausado_em, v_t.dias, v_t.calendario_id) then
      update tickets.tickets set status = 'fechado', fechado_em = p_agora,
        motivo_fechamento = 'sem_resposta_cliente'
      where id = v_t.id;
      insert into tickets.ticket_mensagens (conta_id, ticket_id, tipo, corpo)
      values (v_t.conta_id, v_t.id, 'sistema',
              'Chamado encerrado automaticamente porque não recebemos sua resposta. Se precisar, abra um novo contato.');
      insert into tickets.ticket_eventos (conta_id, ticket_id, tipo, de, para, dados)
      values (v_t.conta_id, v_t.id, 'status', 'aguardando_cliente', 'fechado',
              jsonb_build_object('motivo', 'sem_resposta_cliente'));
      perform tickets.notificar_cliente(v_t.id, 'fechado_automaticamente');
      v_fechados_aguardando := v_fechados_aguardando + 1;
    elsif not v_t.lembrete_enviado
      and p_agora >= tickets.somar_dias_uteis(v_t.sla_pausado_em, greatest(v_t.dias / 2, 1), v_t.calendario_id) then
      update tickets.tickets set lembrete_enviado = true where id = v_t.id;
      perform tickets.notificar_cliente(v_t.id, 'lembrete_resposta');
      v_lembretes := v_lembretes + 1;
    end if;
  end loop;

  -- 4. Resolvidos sem confirmação no prazo
  for v_t in
    update tickets.tickets t set status = 'fechado', fechado_em = p_agora,
      motivo_fechamento = 'prazo_reabertura_expirado'
    from (select tt.id, coalesce(c.dias_reabertura, 7) as dias
          from tickets.tickets tt
          left join tickets.configuracoes_conta c on c.conta_id = tt.conta_id
          where tt.status = 'resolvido' and coalesce((c.politicas->>'inativos.ativo')::boolean, true)) r
    where t.id = r.id and t.resolvido_em + make_interval(days => r.dias) <= p_agora
    returning t.id, t.conta_id
  loop
    insert into tickets.ticket_eventos (conta_id, ticket_id, tipo, de, para, dados)
    values (v_t.conta_id, v_t.id, 'status', 'resolvido', 'fechado',
            jsonb_build_object('motivo', 'prazo_reabertura_expirado'));
    perform tickets.notificar_cliente(v_t.id, 'fechado_automaticamente');
    v_fechados_resolvidos := v_fechados_resolvidos + 1;
  end loop;

  return jsonb_build_object(
    'alertas', v_alertas, 'vencidos', v_vencidos, 'lembretes', v_lembretes,
    'fechados_aguardando', v_fechados_aguardando, 'fechados_resolvidos', v_fechados_resolvidos);
end
$$;
