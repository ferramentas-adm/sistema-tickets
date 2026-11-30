-- Etapa 5 · Notificações por e-mail (escopo, seção 10).
-- Fluxo: toda notificação gravada em tickets.notificacoes cujo tipo pede e-mail gera uma linha
-- em tickets.email_envios (fila). Um job do pg_cron chama a API (POST /api/v1/interno/emails)
-- a cada minuto, e a API envia pelo provedor configurado (EMAIL_PROVEDOR), com reenvio.
-- O e-mail nunca leva conteúdo de nota interna: só o aviso, dados do chamado e o link.

create extension if not exists pg_net;

-- Link direto para o chamado na plataforma de origem, ex.: https://app.exemplo.com/suporte/chamados/{id}
alter table tickets.configuracoes_conta
  add column url_chamado_modelo text check (url_chamado_modelo is null or url_chamado_modelo like '%{id}%');

create table tickets.email_envios (
  id                   uuid primary key default gen_random_uuid(),
  conta_id             uuid not null references tickets.contas (id),
  notificacao_id       uuid references tickets.notificacoes (id),
  usuario_id           uuid not null,
  ticket_id            uuid,
  para                 text not null,
  remetente_nome       text not null,
  assunto              text not null,
  corpo                text not null,
  -- pendente → enviando → enviado | (pendente de novo, com espera) → falhou
  status               text not null default 'pendente'
                       check (status in ('pendente', 'enviando', 'enviado', 'falhou')),
  tentativas           integer not null default 0,
  proxima_tentativa_em timestamptz not null default now(),
  ultimo_erro          text,
  enviado_em           timestamptz,
  criado_em            timestamptz not null default now(),
  atualizado_em        timestamptz not null default now(),
  foreign key (conta_id, usuario_id) references tickets.usuarios (conta_id, id),
  foreign key (conta_id, ticket_id)  references tickets.tickets (conta_id, id)
);
create index email_envios_fila_idx on tickets.email_envios (status, proxima_tentativa_em);
create trigger email_envios_atualizado_em before update on tickets.email_envios
  for each row execute function tickets.definir_atualizado_em();

alter table tickets.email_envios enable row level security;
create policy isolamento_conta on tickets.email_envios for all to tickets_api
  using (conta_id = tickets.conta_atual()) with check (conta_id = tickets.conta_atual());
grant select, insert on tickets.email_envios to tickets_api;

-- Texto do e-mail por tipo de notificação. Retorna nulo para tipos que não vão por e-mail
-- (mensagem do cliente para o time [A DEFINIR], escalado, atribuído, reaberto, confirmado).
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
    when 'fechado_automaticamente' then
      v_titulo := format('Chamado #%s encerrado', v_t.numero);
      v_texto := 'O chamado foi encerrado automaticamente. Se precisar, abra um novo chamado.';
    else
      return;
  end case;

  assunto := format('%s: %s', v_titulo, v_t.assunto);
  corpo := v_texto || E'\n\nAssunto: ' || v_t.assunto
    || coalesce(E'\nAcesse: ' || v_link, '')
    || E'\n\n' || v_t.conta_nome || ' · Suporte';
  return next;
end
$$;

-- Ao gravar uma notificação, enfileira o e-mail (se o tipo pedir e o usuário estiver ativo).
create or replace function tickets.enfileirar_email()
returns trigger
language plpgsql
as $$
declare
  v_email record;
  v_para  text;
  v_conta text;
begin
  if new.ticket_id is null then return new; end if;
  select u.email into v_para from tickets.usuarios u where u.id = new.usuario_id and u.ativo;
  if v_para is null then return new; end if;
  select * into v_email from tickets.montar_email(new.tipo, new.usuario_id, new.ticket_id);
  if v_email.assunto is null then return new; end if;
  select nome into v_conta from tickets.contas where id = new.conta_id;

  insert into tickets.email_envios (conta_id, notificacao_id, usuario_id, ticket_id, para, remetente_nome, assunto, corpo)
  values (new.conta_id, new.id, new.usuario_id, new.ticket_id, v_para, v_conta, v_email.assunto, v_email.corpo);
  return new;
end
$$;

create trigger notificacoes_enfileirar_email after insert on tickets.notificacoes
  for each row execute function tickets.enfileirar_email();

-- Reserva até p_limite e-mails para envio (de todas as contas). Usada só pela rota interna da API.
-- E-mails presos em "enviando" há mais de 10 minutos voltam para a fila.
create or replace function tickets.reservar_emails(p_limite integer default 50)
returns setof tickets.email_envios
language sql
security definer
set search_path = ''
as $$
  update tickets.email_envios e set status = 'enviando', tentativas = e.tentativas + 1
  where e.id in (
    select x.id from tickets.email_envios x
    where (x.status = 'pendente' and x.proxima_tentativa_em <= now())
       or (x.status = 'enviando' and x.atualizado_em < now() - interval '10 minutes')
    order by x.criado_em
    limit p_limite
    for update skip locked)
  returning e.*
$$;

-- Registra o resultado. Falha: espera 1, 5, 30 e 120 minutos; na 5ª tentativa, "falhou".
create or replace function tickets.registrar_envio_email(p_id uuid, p_ok boolean, p_erro text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  update tickets.email_envios set
    status = case when p_ok then 'enviado' when tentativas >= 5 then 'falhou' else 'pendente' end,
    enviado_em = case when p_ok then now() end,
    ultimo_erro = case when p_ok then null else left(p_erro, 500) end,
    proxima_tentativa_em = case when p_ok then proxima_tentativa_em
      else now() + make_interval(mins => (array[1, 5, 30, 120, 120])[least(tentativas, 5)]) end
  where id = p_id
$$;

revoke execute on function tickets.reservar_emails(integer) from public;
revoke execute on function tickets.registrar_envio_email(uuid, boolean, text) from public;
grant execute on function tickets.reservar_emails(integer) to tickets_api;
grant execute on function tickets.registrar_envio_email(uuid, boolean, text) to tickets_api;
grant execute on function tickets.montar_email(text, uuid, uuid) to tickets_api;
grant execute on function tickets.enfileirar_email() to tickets_api;

-- Disparo pelo pg_cron: chama a rota interna da API se houver e-mail na fila.
-- A URL da API e o segredo do cron ficam no Vault (nomes tickets_api_url e tickets_cron_segredo).
-- Sem esses segredos, o job não faz nada.
create or replace function tickets.disparar_envio_emails()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url     text;
  v_segredo text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'tickets_api_url';
  select decrypted_secret into v_segredo from vault.decrypted_secrets where name = 'tickets_cron_segredo';
  if v_url is null or v_segredo is null then return null; end if;
  if not exists (select 1 from tickets.email_envios
                 where (status = 'pendente' and proxima_tentativa_em <= now())
                    or (status = 'enviando' and atualizado_em < now() - interval '10 minutes')) then
    return null;
  end if;
  return net.http_post(
    url := v_url || '/v1/interno/emails',
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Tickets-Cron', v_segredo),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000);
end
$$;
revoke execute on function tickets.disparar_envio_emails() from public, tickets_api;

select cron.schedule('tickets-enviar-emails', '* * * * *', $$ select tickets.disparar_envio_emails() $$);
