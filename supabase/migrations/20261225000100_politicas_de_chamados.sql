-- Políticas de chamados que passam a valer no banco. Só funções; nenhuma tabela muda.
--  1. montar_email: "resolvido" e "encerrado" não oferecem mais reabrir (chamado e contato encerrados não reabrem);
--     e-mails novos para o chamado encerrado à mão e para quem recebe um chamado ("atribuido"); sem a previsão quando a conta a esconde do cliente.
--  2. enfileirar_email: as chaves "Notificações por e-mail" decidem o que o cliente recebe, e
--     "Enviar e-mail ao colaborador quando um chamado for atribuído a ele", o que o colaborador recebe.
--  3. processar_sla: "Encerrar chamados parados automaticamente" desligado não lembra nem fecha.
-- Chave que a conta nunca salvou vale como ligada. configuracoes_conta.dias_reabertura continua sendo o prazo para
-- fechar sozinho o chamado resolvido sem confirmação.

-- Igual à de 20261218000100, fora o que está acima.
create or replace function tickets.montar_email(p_tipo text, p_usuario uuid, p_ticket uuid)
returns table (assunto text, corpo text)
language plpgsql
stable
as $$
declare
  v_t       record;
  v_cliente boolean;
  v_prazo   text;
  v_link    text;
  v_titulo  text;
  v_texto   text;
begin
  select t.id, t.numero, t.assunto, t.sla_vence_em, t.status, c.nome as conta_nome, c.fuso_padrao,
         cfg.url_chamado_modelo, coalesce(cfg.dias_reabertura, 7) as dias_reabertura,
         coalesce(cfg.dias_encerramento_auto, 5) as dias_encerramento,
         coalesce((cfg.politicas->>'cliente.ver_prazo')::boolean, true) as ver_prazo,
         coalesce((cfg.politicas->>'inativos.ativo')::boolean, true) as fecha_sozinho,
         t.aberto_por_id is not distinct from p_usuario as abriu
  into v_t
  from tickets.tickets t
  join tickets.contas c on c.id = t.conta_id
  left join tickets.configuracoes_conta cfg on cfg.conta_id = t.conta_id
  where t.id = p_ticket;
  if not found then return; end if;

  select u.perfil = 'cliente' into v_cliente from tickets.usuarios u where u.id = p_usuario;
  v_prazo := to_char(v_t.sla_vence_em at time zone v_t.fuso_padrao, 'DD/MM/YYYY "às" HH24:MI');
  v_link := replace(v_t.url_chamado_modelo, '{id}', v_t.id::text);

  case p_tipo
    when 'chamado_aberto' then
      v_titulo := format('Chamado #%s aberto', v_t.numero);
      v_texto := case when v_cliente
        then format(case when v_t.abriu then 'Recebemos o seu chamado #%s.' else 'O nosso time abriu o chamado #%s para a sua empresa.' end, v_t.numero)
          || case when v_t.ver_prazo then format(' Previsão de retorno até %s.', v_prazo) else '' end
        else format('Novo chamado #%s na fila. Prazo: %s.', v_t.numero, v_prazo) end;
    when 'mensagem_publica' then
      v_titulo := format('Nova resposta no chamado #%s', v_t.numero);
      v_texto := 'O nosso time respondeu ao seu chamado. Acesse para ver a mensagem.';
    when 'aguardando_cliente' then
      v_titulo := format('Chamado #%s aguardando a sua resposta', v_t.numero);
      v_texto := 'Precisamos de uma informação sua para continuar. Acesse o chamado e responda.';
    when 'lembrete_resposta' then
      v_titulo := format('Lembrete: chamado #%s aguardando a sua resposta', v_t.numero);
      v_texto := format('Ainda aguardamos a sua resposta. Sem resposta em %s dias úteis desde o pedido, o chamado será encerrado automaticamente.',
                        v_t.dias_encerramento);
    when 'atribuido' then
      v_titulo := format('Chamado #%s com você', v_t.numero);
      v_texto := format('Você é a pessoa responsável por este chamado. Prazo: %s.', v_prazo);
    when 'sla_alerta' then
      v_titulo := format('Chamado #%s perto de vencer o prazo', v_t.numero);
      v_texto := format('O prazo do chamado #%s vence em %s.', v_t.numero, v_prazo);
    when 'sla_vencido' then
      v_titulo := format('Chamado #%s com prazo vencido', v_t.numero);
      v_texto := format('O prazo do chamado #%s venceu em %s.', v_t.numero, v_prazo);
    when 'resolvido' then
      v_titulo := format('Chamado #%s resolvido', v_t.numero);
      v_texto := 'Enviamos a solução do seu chamado. Acesse para confirmar. Se o problema continuar, abra um novo contato.'
        || case when v_t.fecha_sozinho then format(' Sem confirmação em %s dias, o chamado será encerrado automaticamente.', v_t.dias_reabertura) else '' end;
    when 'prazo_prorrogado' then
      v_titulo := format('Prazo do chamado #%s alterado', v_t.numero);
      select format('Prazo de entrega alterado para %s. Motivo: %s', v_prazo, p.justificativa) into v_texto
      from tickets.prazo_prorrogacoes p where p.ticket_id = p_ticket order by p.criado_em desc, p.vence_depois_em desc limit 1;
    when 'fechado' then
      v_titulo := format('Chamado #%s encerrado', v_t.numero);
      v_texto := 'O nosso time encerrou este chamado. Se precisar, abra um novo contato.';
    when 'fechado_automaticamente' then
      v_titulo := format('Chamado #%s encerrado', v_t.numero);
      v_texto := 'O chamado foi encerrado automaticamente. Se precisar, abra um novo contato.';
    else
      return;
  end case;

  -- O assunto é sempre o mesmo: é por ele (e pelo References) que o programa de e-mail junta a conversa.
  assunto := format('Chamado #%s: %s', v_t.numero, v_t.assunto);
  corpo := v_titulo || E'\n\n' || v_texto || E'\n\nAssunto: ' || v_t.assunto
    || coalesce(E'\nAcesse: ' || v_link, '')
    || E'\n\n' || v_t.conta_nome || ' · Suporte';
  return next;
end
$$;

-- Igual à de 20261218000100, com a conferência das chaves.
create or replace function tickets.enfileirar_email()
returns trigger
language plpgsql
as $$
declare
  v_email record;
  v_para  text;
  v_cliente boolean;
  v_id    uuid := gen_random_uuid();
  v_conta text;
  v_chave text;
begin
  if new.ticket_id is null then return new; end if;
  select u.email, u.perfil = 'cliente' into v_para, v_cliente from tickets.usuarios u where u.id = new.usuario_id and u.ativo;
  if v_para is null then return new; end if;
  -- Políticas de chamados: o que a conta desligou não vira e-mail (o aviso no sino continua).
  if v_cliente then
    v_chave := case
      when new.tipo = 'mensagem_publica' then 'email.notificar_resposta'
      when new.tipo = 'resolvido' then 'email.notificar_resolvido'
      when new.tipo in ('aguardando_cliente', 'lembrete_resposta', 'prazo_prorrogado', 'fechado', 'fechado_automaticamente') then 'email.notificar_status'
      -- A confirmação de quem abriu sai sempre; a chave vale para o chamado que o time abriu.
      when new.tipo = 'chamado_aberto' and not exists (
        select 1 from tickets.tickets t where t.id = new.ticket_id and t.aberto_por_id = new.usuario_id) then 'email.notificar_criacao'
    end;
  elsif new.tipo = 'atribuido' then
    v_chave := 'atendente.email_ao_ser_atribuido';
  end if;
  if v_chave is not null and exists (
    select 1 from tickets.configuracoes_conta c where c.conta_id = new.conta_id and (c.politicas->>v_chave)::boolean is false) then
    return new;
  end if;
  select * into v_email from tickets.montar_email(new.tipo, new.usuario_id, new.ticket_id);
  if v_email.assunto is null then return new; end if;
  select nome into v_conta from tickets.contas where id = new.conta_id;

  insert into tickets.email_envios (id, conta_id, notificacao_id, usuario_id, ticket_id, para, remetente_nome, assunto, corpo, para_cliente, conversa_id)
  values (v_id, new.conta_id, new.id, new.usuario_id, new.ticket_id, v_para, v_conta, v_email.assunto, v_email.corpo, v_cliente,
          coalesce(tickets.conversa_do_email(new.ticket_id, new.usuario_id), v_id));
  return new;
end
$$;

-- Igual à de 20261130000600, com a chave de Chamados inativos.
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
      perform tickets.notificar(v_t.conta_id, v_t.aberto_por_id, v_t.id, 'fechado_automaticamente');
      v_fechados_aguardando := v_fechados_aguardando + 1;
    elsif not v_t.lembrete_enviado
      and p_agora >= tickets.somar_dias_uteis(v_t.sla_pausado_em, greatest(v_t.dias / 2, 1), v_t.calendario_id) then
      update tickets.tickets set lembrete_enviado = true where id = v_t.id;
      perform tickets.notificar(v_t.conta_id, v_t.aberto_por_id, v_t.id, 'lembrete_resposta');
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
