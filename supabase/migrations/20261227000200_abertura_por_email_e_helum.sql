-- Abertura de chamado por e-mail, prioridade por assunto e cliente top do Helum (decisão 0028).
--  1. enderecos_abertura: cada endereço de e-mail que abre chamado e a categoria (o assunto) que ele usa.
--  2. categorias: prioridade de quem abre chamado nela, com valor próprio para cliente top. Vale também para a tela.
--  3. empresas_clientes: se a empresa é cliente top no Helum e quando isso foi consultado. Nenhum número do Helum fica aqui.
--  4. tickets e email_envios: de qual e-mail o chamado veio, a conversa de origem e qual mensagem cada e-mail leva.
--  5. Aviso para quem escreve de um e-mail não cadastrado: o único e-mail sem usuário.
-- Os endereços e a categoria de cada conta entram por scripts/configurar-abertura-email.mjs, não por aqui.

-- ---------------------------------------------------------------- endereços e categorias

create table tickets.enderecos_abertura (
  id             uuid primary key default gen_random_uuid(),
  conta_id       uuid not null references tickets.contas (id),
  -- Único no sistema todo: é pelo endereço que se descobre a conta.
  endereco       text not null unique check (endereco = lower(endereco) and endereco ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  categoria_id   uuid not null,
  ativo          boolean not null default true,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  foreign key (conta_id, categoria_id) references tickets.categorias (conta_id, id)
);
create trigger enderecos_abertura_atualizado_em before update on tickets.enderecos_abertura
  for each row execute function tickets.definir_atualizado_em();
alter table tickets.enderecos_abertura enable row level security;
create policy isolamento_conta on tickets.enderecos_abertura for all to tickets_api
  using (conta_id = tickets.conta_atual()) with check (conta_id = tickets.conta_atual());
grant select on tickets.enderecos_abertura to tickets_api;

alter table tickets.categorias
  add column prioridade_padrao tickets.prioridade_ticket,
  add column prioridade_cliente_top tickets.prioridade_ticket;
comment on column tickets.categorias.prioridade_padrao is 'Prioridade do chamado aberto nesta categoria. Nulo = normal.';
comment on column tickets.categorias.prioridade_cliente_top is 'Prioridade quando a empresa é cliente top no Helum. Nulo = a padrão.';

-- ---------------------------------------------------------------- cliente top (Helum)

-- Desligado por padrão: só a conta dona do Helum consulta. Sem isto, o CNPJ dos clientes de outra conta iria para o Helum.
alter table tickets.configuracoes_conta add column helum_ativo boolean not null default false;

alter table tickets.empresas_clientes
  add column helum_top boolean,
  add column helum_consultado_em timestamptz;
comment on column tickets.empresas_clientes.helum_top is 'Cliente top no Helum. Nulo = nunca consultado.';

-- O resultado é do CNPJ: se ele muda, a empresa volta a "nunca consultada".
create or replace function tickets.limpar_helum_do_cnpj() returns trigger
language plpgsql
as $$
begin
  if new.cnpj is distinct from old.cnpj then
    new.helum_top := null;
    new.helum_consultado_em := null;
  end if;
  return new;
end
$$;
create trigger empresas_clientes_helum_cnpj before update of cnpj on tickets.empresas_clientes
  for each row execute function tickets.limpar_helum_do_cnpj();

-- Empresas com chamado aberto e sem consulta nas últimas 24 horas, das contas com o Helum ligado.
create or replace function tickets.helum_pendentes(p_limite integer)
returns table (conta_id uuid, empresa_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select e.conta_id, e.id
  from tickets.empresas_clientes e
  join tickets.contas c on c.id = e.conta_id and c.ativa
  join tickets.configuracoes_conta cfg on cfg.conta_id = e.conta_id and cfg.helum_ativo
  where e.ativa and e.cnpj is not null
    and (e.helum_consultado_em is null or e.helum_consultado_em < now() - interval '24 hours')
    and exists (select 1 from tickets.tickets t
                where t.empresa_cliente_id = e.id and t.status in ('novo', 'em_atendimento', 'aguardando_cliente'))
  order by e.helum_consultado_em nulls first, e.id
  limit greatest(1, least(coalesce(p_limite, 50), 500))
$$;

-- Chama a rota interna só quando há o que consultar. Nunca consultada (Helum fora do ar na abertura) é tentada de novo
-- a cada 15 minutos; a já consultada, uma vez por dia.
create or replace function tickets.disparar_helum()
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
  if not exists (select 1 from tickets.helum_pendentes(1)) then return null; end if;
  return net.http_post(
    url := v_url || '/v1/interno/helum/sincronizar',
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Tickets-Cron', v_segredo),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000);
end
$$;
revoke execute on function tickets.disparar_helum() from public;
select cron.schedule('tickets-sincronizar-helum', '*/15 * * * *', $$ select tickets.disparar_helum() $$);

-- ---------------------------------------------------------------- chamado aberto por e-mail

alter table tickets.tickets
  add column email_origem text,
  add column email_message_id text;
comment on column tickets.tickets.email_origem is 'E-mail de quem abriu o chamado por e-mail. Nulo nos outros.';
comment on column tickets.tickets.email_message_id is 'Message-ID do e-mail que abriu o chamado: os e-mails do sistema respondem a ele e caem na mesma conversa.';

-- O webhook não tem conta na sessão: estas duas funções são a única passagem (como chamado_do_email_token).
create or replace function tickets.endereco_de_abertura(p_enderecos text[])
returns table (conta_id uuid, endereco text, categoria_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select e.conta_id, e.endereco, e.categoria_id
  from tickets.enderecos_abertura e
  join tickets.contas c on c.id = e.conta_id and c.ativa
  join tickets.categorias cat on cat.id = e.categoria_id and cat.ativa
  where e.ativo and e.endereco = any (p_enderecos)
  order by array_position(p_enderecos, e.endereco)
  limit 1
$$;
create or replace function tickets.chamado_do_email_enviado(p_ids uuid[])
returns table (conta_id uuid, ticket_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select e.conta_id, e.ticket_id from tickets.email_envios e
  where e.id = any (p_ids) and e.ticket_id is not null and e.para_cliente
  order by e.criado_em desc
  limit 1
$$;

-- ---------------------------------------------------------------- fila de e-mails

alter table tickets.email_envios
  -- Mensagem do chamado que este e-mail leva ao cliente (a tela mostra se ela foi entregue).
  add column mensagem_id uuid,
  -- Message-ID do e-mail do cliente que começou a conversa.
  add column em_resposta_a text,
  add column aviso text check (aviso in ('remetente_nao_cadastrado')),
  alter column usuario_id drop not null,
  add foreign key (conta_id, mensagem_id) references tickets.ticket_mensagens (conta_id, id),
  -- E-mail sem usuário só existe como aviso a quem não está cadastrado, e nunca fala de um chamado.
  add constraint email_envios_aviso_sem_usuario check (
    case when aviso is null then usuario_id is not null
         else usuario_id is null and ticket_id is null and notificacao_id is null and not para_cliente end);
create index email_envios_mensagem_idx on tickets.email_envios (mensagem_id) where mensagem_id is not null;
create index email_envios_aviso_idx on tickets.email_envios (conta_id, para, criado_em) where aviso is not null;

-- O aviso tem o e-mail de alguém de fora: sai junto com o registro do e-mail recebido, depois de 90 dias.
select cron.schedule('tickets-limpar-avisos-email', '32 4 * * *',
  $$ delete from tickets.email_envios where aviso is not null and criado_em < now() - interval '90 days' $$);

-- Última mensagem pública da equipe. Nota interna nunca entra.
create or replace function tickets.ultima_resposta_do_time(p_ticket uuid)
returns table (id uuid, corpo text)
language sql
stable
set search_path = ''
as $$
  select m.id, m.corpo
  from tickets.ticket_mensagens m left join tickets.usuarios u on u.id = m.autor_id
  where m.ticket_id = p_ticket and m.tipo = 'publica' and u.perfil is distinct from 'cliente'
  order by m.criado_em desc, m.id desc
  limit 1
$$;

-- Igual à de 20261225000100, fora o chamado aberto por e-mail: assunto com [#N] e o texto da resposta no corpo.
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
  select t.id, t.numero, t.assunto, t.sla_vence_em, t.status, t.origem = 'email' as por_email, c.nome as conta_nome, c.fuso_padrao,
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
      -- No chamado aberto por e-mail a conversa é por e-mail: o texto da resposta vai no corpo.
      v_texto := coalesce(case when v_t.por_email and v_cliente then (select r.corpo from tickets.ultima_resposta_do_time(p_ticket) r) end,
                          'O nosso time respondeu ao seu chamado. Acesse para ver a mensagem.');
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
      v_texto := coalesce(case when v_t.por_email and v_cliente then (select r.corpo || E'\n\n' from tickets.ultima_resposta_do_time(p_ticket) r) end, '')
        || 'Enviamos a solução do seu chamado. Acesse para confirmar. Se o problema continuar, abra um novo contato.'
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
  -- No chamado aberto por e-mail, o número vai entre colchetes: se a pessoa escrever sem usar "Responder", é por ele
  -- que o servidor acha o chamado (servidor/rotas/email-entrada.js).
  assunto := format(case when v_t.por_email then '[#%s] %s' else 'Chamado #%s: %s' end, v_t.numero, v_t.assunto);
  corpo := v_titulo || E'\n\n' || v_texto || E'\n\nAssunto: ' || v_t.assunto
    || coalesce(E'\nAcesse: ' || v_link, '')
    || E'\n\n' || v_t.conta_nome || ' · Suporte';
  return next;
end
$$;

-- Igual à de 20261225000100, mais a mensagem que o e-mail leva, a conversa de origem e a resposta que sai sempre.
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
  v_por_email boolean;
  v_mensagem uuid;
  v_recebido text;
begin
  if new.ticket_id is null then return new; end if;
  select u.email, u.perfil = 'cliente' into v_para, v_cliente from tickets.usuarios u where u.id = new.usuario_id and u.ativo;
  if v_para is null then return new; end if;
  select t.origem = 'email', t.email_message_id into v_por_email, v_recebido from tickets.tickets t where t.id = new.ticket_id;
  -- Políticas de chamados: o que a conta desligou não vira e-mail (o aviso no sino continua).
  if v_cliente then
    v_chave := case
      -- Quem abriu por e-mail conversa por e-mail: a resposta e a solução saem sempre.
      when v_por_email and new.tipo in ('mensagem_publica', 'resolvido') then null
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

  if v_cliente and new.tipo in ('mensagem_publica', 'resolvido') then
    select r.id into v_mensagem from tickets.ultima_resposta_do_time(new.ticket_id) r;
  end if;

  insert into tickets.email_envios (id, conta_id, notificacao_id, usuario_id, ticket_id, para, remetente_nome, assunto, corpo, para_cliente, conversa_id,
                                    mensagem_id, em_resposta_a)
  values (v_id, new.conta_id, new.id, new.usuario_id, new.ticket_id, v_para, v_conta, v_email.assunto, v_email.corpo, v_cliente,
          coalesce(tickets.conversa_do_email(new.ticket_id, new.usuario_id), v_id),
          v_mensagem, case when v_cliente then v_recebido end);
  return new;
end
$$;

-- ---------------------------------------------------------------- permissões

revoke execute on function tickets.helum_pendentes(integer), tickets.endereco_de_abertura(text[]),
  tickets.chamado_do_email_enviado(uuid[]), tickets.ultima_resposta_do_time(uuid) from public;
grant execute on function tickets.helum_pendentes(integer), tickets.endereco_de_abertura(text[]),
  tickets.chamado_do_email_enviado(uuid[]), tickets.ultima_resposta_do_time(uuid) to tickets_api;
