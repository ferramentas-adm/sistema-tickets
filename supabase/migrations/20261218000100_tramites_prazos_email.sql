-- Chamado em trâmites: data esperada, prorrogação do prazo e resposta por e-mail
-- (decisão: docs/decisoes/0020-tramites-prazos-e-resposta-por-email.md, 17/12/2026).
-- 1. Data esperada pelo cliente (tickets.expectativa_cliente_em): opcional, só na abertura, e não mexe no SLA.
-- 2. Prorrogação do prazo com justificativa (sla_prorrogar): guarda o prazo original, refaz o alerta e registra
--    cada mudança em prazo_prorrogacoes, que só aceita inserção.
-- 3. Resposta por e-mail: token do chamado no endereço de resposta, conversa única por pessoa e chamado,
--    origem de cada mensagem e registro dos e-mails recebidos (emails_recebidos), sem guardar o conteúdo bruto.

-- ---------------------------------------------------------------- data esperada pelo cliente

alter table tickets.tickets add column expectativa_cliente_em date;
comment on column tickets.tickets.expectativa_cliente_em is
  'Para quando o cliente disse que precisa. É o desejo dele, não um prazo: não muda o SLA.';

create or replace function tickets.validar_expectativa_cliente() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_hoje date;
begin
  select (now() at time zone c.fuso_padrao)::date into v_hoje from tickets.contas c where c.id = new.conta_id;
  if new.expectativa_cliente_em < v_hoje or new.expectativa_cliente_em > (v_hoje + interval '1 year')::date then
    raise exception 'data esperada fora do intervalo (de hoje a 1 ano)' using errcode = '23514';
  end if;
  return new;
end
$$;
create trigger tickets_validar_expectativa before insert on tickets.tickets
  for each row when (new.expectativa_cliente_em is not null) execute function tickets.validar_expectativa_cliente();

-- ---------------------------------------------------------------- prorrogação do prazo

alter type tickets.tipo_evento add value if not exists 'prazo_prorrogado';

alter table tickets.tickets
  -- Prazo do nível antes da primeira prorrogação. Nulo = nunca prorrogado neste prazo.
  add column sla_vence_original_em timestamptz,
  add column prorrogacoes_qtd integer not null default 0 check (prorrogacoes_qtd >= 0),
  -- Depois de prorrogar: minutos úteis do início até o prazo novo e até o alerta, no lugar dos da política.
  -- É o que faz a pausa de "Aguardando cliente" continuar valendo sobre a data nova.
  add column sla_prazo_min integer check (sla_prazo_min >= 0),
  add column sla_alerta_min integer check (sla_alerta_min >= 0);

alter table tickets.configuracoes_conta
  add column prorrogacao_visivel_cliente boolean not null default true;
comment on column tickets.configuracoes_conta.prorrogacao_visivel_cliente is
  'O cliente vê a prorrogação com o motivo e recebe e-mail. Desligado, ele vê só a previsão nova.';

create table tickets.prazo_prorrogacoes (
  id               uuid primary key default gen_random_uuid(),
  conta_id         uuid not null,
  ticket_id        uuid not null,
  -- Nulo = token da conta.
  autor_id         uuid,
  vence_antes_em   timestamptz not null,
  vence_depois_em  timestamptz not null,
  justificativa    text not null check (char_length(justificativa) between 1 and 2000),
  criado_em        timestamptz not null default now(),
  check (vence_depois_em > vence_antes_em),
  foreign key (conta_id, ticket_id) references tickets.tickets (conta_id, id),
  foreign key (conta_id, autor_id)  references tickets.usuarios (conta_id, id)
);
create index prazo_prorrogacoes_ticket_idx on tickets.prazo_prorrogacoes (conta_id, ticket_id, criado_em);

-- Prorroga o prazo. Quem pode, e em que situação do chamado, é conferido pela API.
-- A janela nova (de p_agora até p_vence) refaz o alerta com o mesmo percentual da política.
-- Prorrogar depois do vencimento não apaga o atraso: o chamado continua vencido nas listas e nos relatórios.
create or replace function tickets.sla_prorrogar(
  p_ticket uuid, p_vence timestamptz, p_justificativa text, p_autor uuid default null, p_agora timestamptz default now())
returns uuid
language plpgsql
as $$
declare
  v_t          tickets.tickets;
  v_pol        tickets.politicas_sla;
  v_consumidos integer;
  v_restantes  integer;
  v_alerta     integer;
  v_id         uuid;
begin
  select * into v_t from tickets.tickets where id = p_ticket for update;
  if v_t.sla_vence_em is null or p_vence <= v_t.sla_vence_em or p_vence <= p_agora then
    raise exception 'o prazo novo precisa ser depois do atual' using errcode = '23514';
  end if;
  select * into v_pol from tickets.politicas_sla where id = v_t.sla_politica_id;

  v_consumidos := v_t.sla_minutos_consumidos + case when v_t.sla_pausado_em is null
    then tickets.minutos_uteis_entre(v_t.sla_inicio_em, p_agora, v_pol.calendario_id) else 0 end;
  v_restantes := tickets.minutos_uteis_entre(p_agora, p_vence, v_pol.calendario_id);
  v_alerta := ceil(v_restantes * v_pol.alerta_percentual / 100.0)::integer;

  update tickets.tickets set
    sla_vence_original_em = coalesce(sla_vence_original_em, sla_vence_em),
    sla_vence_em = p_vence,
    sla_prazo_min = v_consumidos + v_restantes,
    sla_alerta_min = v_consumidos + v_alerta,
    sla_alerta_em = least(tickets.calcular_vencimento(p_agora, v_alerta, v_pol.calendario_id), p_vence),
    sla_alerta_enviado = false,
    sla_vencido = v_t.sla_vencido or (v_t.sla_pausado_em is null and v_t.sla_vence_em <= p_agora),
    prorrogacoes_qtd = prorrogacoes_qtd + 1
  where id = p_ticket;

  insert into tickets.prazo_prorrogacoes (conta_id, ticket_id, autor_id, vence_antes_em, vence_depois_em, justificativa)
  values (v_t.conta_id, p_ticket, p_autor, v_t.sla_vence_em, p_vence, p_justificativa)
  returning id into v_id;
  insert into tickets.ticket_eventos (conta_id, ticket_id, autor_id, tipo, de, para, dados)
  values (v_t.conta_id, p_ticket, p_autor, 'prazo_prorrogado', v_t.sla_vence_em::text, p_vence::text,
          jsonb_build_object('justificativa', p_justificativa, 'prorrogacao_id', v_id));
  return v_id;
end
$$;

-- Igual ao motor (20261130000600), limpando a prorrogação: escalar e reabrir dão o prazo integral de novo.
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
    lembrete_enviado = false,
    -- Prazo novo: a prorrogação do prazo anterior não vale mais (a contagem prorrogacoes_qtd fica).
    sla_prazo_min = null,
    sla_alerta_min = null,
    sla_vence_original_em = null
  where id = p_ticket;

  if v_t.sla_vence_em is not null then
    insert into tickets.ticket_eventos (conta_id, ticket_id, autor_id, tipo, de, para, dados)
    values (v_t.conta_id, p_ticket, p_autor, 'sla_recalculado',
            v_t.sla_vence_em::text, v_vence::text, jsonb_build_object('motivo', p_motivo));
  end if;

  return v_vence;
end
$$;

-- Igual ao motor, com o prazo prorrogado no lugar do prazo da política quando houver.
create or replace function tickets.sla_retomar(
  p_ticket uuid, p_agora timestamptz default now(), p_autor uuid default null)
returns timestamptz
language plpgsql
as $$
declare
  v_t      tickets.tickets;
  v_pol    tickets.politicas_sla;
  v_vence  timestamptz;
  v_original timestamptz;
begin
  select * into v_t from tickets.tickets where id = p_ticket for update;
  if v_t.sla_pausado_em is null then
    return v_t.sla_vence_em;
  end if;
  select * into v_pol from tickets.politicas_sla where id = v_t.sla_politica_id;

  v_original := tickets.calcular_vencimento(
    p_agora, greatest(v_pol.prazo_resolucao_min - v_t.sla_minutos_consumidos, 0), v_pol.calendario_id);
  -- Prorrogado: vale o tempo da prorrogação, e nunca uma data antes da prometida ao cliente.
  v_vence := case when v_t.sla_prazo_min is null then v_original else greatest(v_t.sla_vence_em,
    tickets.calcular_vencimento(p_agora, greatest(v_t.sla_prazo_min - v_t.sla_minutos_consumidos, 0), v_pol.calendario_id)) end;

  update tickets.tickets set
    sla_inicio_em = p_agora,
    sla_vence_em = v_vence,
    -- O prazo original também desconta a pausa, a não ser que já tivesse vencido antes dela.
    sla_vence_original_em = case when sla_vence_original_em > v_t.sla_pausado_em then v_original else sla_vence_original_em end,
    sla_alerta_em = case when sla_alerta_enviado then sla_alerta_em else
      tickets.calcular_vencimento(
        p_agora, greatest(coalesce(v_t.sla_alerta_min, tickets.minutos_alerta(v_pol)) - v_t.sla_minutos_consumidos, 0), v_pol.calendario_id)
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

-- ---------------------------------------------------------------- mensagens e e-mails

-- De onde veio cada mensagem do chamado (a tela mostra "Respondeu por e-mail").
alter table tickets.ticket_mensagens add column origem tickets.origem_ticket not null default 'tela';

-- Token do endereço de resposta (chamado+<token>@...): HMAC feito pelo servidor, gravado no primeiro envio.
alter table tickets.tickets add column email_token text;
create unique index tickets_email_token_unico on tickets.tickets (email_token) where email_token is not null;

alter table tickets.email_envios
  -- Primeiro e-mail desta conversa (mesmo chamado e mesma pessoa): vira o In-Reply-To e o References.
  add column conversa_id uuid,
  add column para_cliente boolean not null default false;
create index email_envios_conversa_idx on tickets.email_envios (ticket_id, usuario_id, criado_em);

create or replace function tickets.conversa_do_email(p_ticket uuid, p_usuario uuid) returns uuid
language sql
stable
set search_path = ''
as $$
  select coalesce(e.conversa_id, e.id) from tickets.email_envios e
  where e.ticket_id = p_ticket and e.usuario_id = p_usuario
  order by e.criado_em, (e.conversa_id = e.id) desc nulls last limit 1
$$;

-- Novo: prazo prorrogado. O assunto passou a ser o mesmo em todos os e-mails do chamado, e o título de cada
-- aviso foi para a primeira linha do corpo.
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
         coalesce(cfg.dias_encerramento_auto, 5) as dias_encerramento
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
        then format('Recebemos o seu chamado #%s. Previsão de retorno até %s.', v_t.numero, v_prazo)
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
    when 'sla_alerta' then
      v_titulo := format('Chamado #%s perto de vencer o prazo', v_t.numero);
      v_texto := format('O prazo do chamado #%s vence em %s.', v_t.numero, v_prazo);
    when 'sla_vencido' then
      v_titulo := format('Chamado #%s com prazo vencido', v_t.numero);
      v_texto := format('O prazo do chamado #%s venceu em %s.', v_t.numero, v_prazo);
    when 'resolvido' then
      v_titulo := format('Chamado #%s resolvido', v_t.numero);
      v_texto := format('Enviamos a solução do seu chamado. Confirme a solução ou reabra o chamado em até %s dias se o problema continuar.',
                        v_t.dias_reabertura);
    when 'prazo_prorrogado' then
      v_titulo := format('Prazo do chamado #%s alterado', v_t.numero);
      select format('Prazo de entrega alterado para %s. Motivo: %s', v_prazo, p.justificativa) into v_texto
      from tickets.prazo_prorrogacoes p where p.ticket_id = p_ticket order by p.criado_em desc, p.vence_depois_em desc limit 1;
    when 'fechado_automaticamente' then
      v_titulo := format('Chamado #%s encerrado', v_t.numero);
      v_texto := 'O chamado foi encerrado automaticamente. Se precisar, abra um novo chamado.';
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
begin
  if new.ticket_id is null then return new; end if;
  select u.email, u.perfil = 'cliente' into v_para, v_cliente from tickets.usuarios u where u.id = new.usuario_id and u.ativo;
  if v_para is null then return new; end if;
  select * into v_email from tickets.montar_email(new.tipo, new.usuario_id, new.ticket_id);
  if v_email.assunto is null then return new; end if;
  select nome into v_conta from tickets.contas where id = new.conta_id;

  insert into tickets.email_envios (id, conta_id, notificacao_id, usuario_id, ticket_id, para, remetente_nome, assunto, corpo, para_cliente, conversa_id)
  values (v_id, new.conta_id, new.id, new.usuario_id, new.ticket_id, v_para, v_conta, v_email.assunto, v_email.corpo, v_cliente,
          coalesce(tickets.conversa_do_email(new.ticket_id, new.usuario_id), v_id));
  return new;
end
$$;

-- O envio e a chegada de e-mail não têm conta na sessão: estas duas funções são a única passagem.
create or replace function tickets.definir_email_token(p_ticket uuid, p_token text) returns void
language sql
security definer
set search_path = ''
as $$
  update tickets.tickets set email_token = p_token where id = p_ticket and email_token is distinct from p_token
$$;
create or replace function tickets.chamado_do_email_token(p_token text)
returns table (conta_id uuid, ticket_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select t.conta_id, t.id from tickets.tickets t where t.email_token = p_token
$$;
revoke execute on function tickets.definir_email_token(uuid, text), tickets.chamado_do_email_token(text) from public;

-- Um registro por e-mail que chegou com um token válido. O conteúdo não fica aqui: o texto aceito vira mensagem
-- do chamado, e o recusado se perde de propósito. Token desconhecido não tem conta e só vai para o log.
create table tickets.emails_recebidos (
  id             uuid primary key default gen_random_uuid(),
  conta_id       uuid not null references tickets.contas (id),
  ticket_id      uuid,
  -- Id do e-mail no provedor: o mesmo aviso entregue duas vezes vira uma linha só.
  provedor_id    text not null unique,
  message_id     text,
  de             text not null,
  assunto        text,
  status         text not null default 'recebido' check (status in ('recebido', 'processado', 'ignorado', 'recusado')),
  motivo         text,
  mensagem_id    uuid,
  recebido_em    timestamptz not null default now(),
  processado_em  timestamptz,
  unique (conta_id, message_id),
  foreign key (conta_id, ticket_id)   references tickets.tickets (conta_id, id),
  foreign key (conta_id, mensagem_id) references tickets.ticket_mensagens (conta_id, id)
);
create index emails_recebidos_lista_idx on tickets.emails_recebidos (conta_id, recebido_em desc);
create index emails_recebidos_remetente_idx on tickets.emails_recebidos (conta_id, de, recebido_em);

-- O painel mostra 30 dias; depois de 90 o registro sai (tem o e-mail de quem escreveu).
select cron.schedule('tickets-limpar-emails-recebidos', '27 4 * * *',
  $$ delete from tickets.emails_recebidos where recebido_em < now() - interval '90 days' $$);

-- ---------------------------------------------------------------- RLS e permissões

do $$
declare
  t text;
begin
  foreach t in array array['prazo_prorrogacoes', 'emails_recebidos'] loop
    execute format('alter table tickets.%I enable row level security', t);
    execute format(
      'create policy isolamento_conta on tickets.%I for all to tickets_api
         using (conta_id = tickets.conta_atual())
         with check (conta_id = tickets.conta_atual())', t);
  end loop;
end
$$;

grant select, insert on tickets.prazo_prorrogacoes to tickets_api;
grant select, insert, update on tickets.emails_recebidos to tickets_api;
grant execute on function tickets.sla_prorrogar(uuid, timestamptz, text, uuid, timestamptz) to tickets_api;
grant execute on function tickets.conversa_do_email(uuid, uuid) to tickets_api;
grant execute on function tickets.definir_email_token(uuid, text) to tickets_api;
grant execute on function tickets.chamado_do_email_token(text) to tickets_api;
