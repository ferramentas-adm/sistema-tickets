-- Contatos: a conversa do dia a dia entre o cliente e o time (desenho: docs/designs/contatos-atendimento.md,
-- decisões 0021 e 0023, back-end aprovado pelo usuário em 18/12/2026).
-- 1. Assuntos por empresa assinante (prioridade pela ordem), com 6 padrão.
-- 2. Contatos, com numeração própria, e a conversa em trâmites. Nada se apaga: encerrar só muda a situação.
-- 3. Anexos leves no bucket privado contatos-anexos.
-- 4. Entrega na PM da carteira do cliente (tickets.entregar_contatos), num lugar só.
-- 5. O banco confere de novo quem pode ser responsável e quem pode responder.

-- ---------------------------------------------------------------- assuntos

create table tickets.assuntos_contato (
  id             uuid primary key default gen_random_uuid(),
  conta_id       uuid not null references tickets.contas (id),
  nome           text not null check (length(btrim(nome)) between 3 and 60),
  prioridade     tickets.prioridade_ticket not null default 'normal',
  -- O cliente escreve um resumo antes de a conversa abrir.
  pede_briefing  boolean not null default false,
  ordem          integer not null default 0,
  ativo          boolean not null default true,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (conta_id, id)
);
comment on table tickets.assuntos_contato is 'Assuntos dos contatos, na ordem de prioridade. Só o Operador edita; assunto é desativado, nunca apagado.';
create unique index assuntos_contato_nome_unico on tickets.assuntos_contato (conta_id, lower(btrim(nome)));
create trigger assuntos_contato_atualizado_em before update on tickets.assuntos_contato
  for each row execute function tickets.definir_atualizado_em();

-- ---------------------------------------------------------------- contatos

create table tickets.contato_contadores (
  conta_id       uuid primary key references tickets.contas (id),
  ultimo_numero  integer not null default 0
);

create table tickets.contatos (
  id                  uuid primary key default gen_random_uuid(),
  conta_id            uuid not null references tickets.contas (id),
  numero              integer not null,
  -- Quem pediu.
  origem              text not null check (origem in ('cliente', 'time')),
  empresa_cliente_id  uuid not null,
  cliente_id          uuid not null,
  criado_por_id       uuid,
  assunto_id          uuid not null,
  responsavel_id      uuid,
  status              text not null default 'novo' check (status in ('novo', 'aguardando_time', 'aguardando_cliente', 'resolvido')),
  avisar_email        boolean not null default true,
  resolvido_em        timestamptz,
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  unique (conta_id, numero),
  unique (conta_id, id),
  foreign key (conta_id, empresa_cliente_id) references tickets.empresas_clientes (conta_id, id),
  foreign key (conta_id, cliente_id) references tickets.usuarios (conta_id, id),
  foreign key (conta_id, criado_por_id) references tickets.usuarios (conta_id, id),
  foreign key (conta_id, assunto_id) references tickets.assuntos_contato (conta_id, id),
  foreign key (conta_id, responsavel_id) references tickets.usuarios (conta_id, id),
  check ((status = 'resolvido') = (resolvido_em is not null))
);
comment on table tickets.contatos is 'Conversas do dia a dia entre o cliente e o time. O encerrado continua aqui, com a conversa inteira.';
create index contatos_abertos_idx on tickets.contatos (conta_id, criado_em desc) where status <> 'resolvido';
create index contatos_resolvidos_idx on tickets.contatos (conta_id, resolvido_em) where status = 'resolvido';
create index contatos_responsavel_idx on tickets.contatos (conta_id, responsavel_id, status);
create index contatos_empresa_idx on tickets.contatos (conta_id, empresa_cliente_id);
create index contatos_cliente_idx on tickets.contatos (conta_id, cliente_id);
create index contatos_assunto_idx on tickets.contatos (conta_id, assunto_id);
create trigger contatos_atualizado_em before update on tickets.contatos
  for each row execute function tickets.definir_atualizado_em();

create function tickets.atribuir_numero_contato() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into tickets.contato_contadores as c (conta_id, ultimo_numero) values (new.conta_id, 1)
  on conflict (conta_id) do update set ultimo_numero = c.ultimo_numero + 1
  returning c.ultimo_numero into new.numero;
  return new;
end
$$;
create trigger contatos_numero before insert on tickets.contatos
  for each row execute function tickets.atribuir_numero_contato();

-- Mensagens e avisos da conversa, na ordem de "seq". O aviso guarda quem fez (autor), de quem e para quem; o
-- texto é montado na leitura (compartilhado/contatos.js).
create table tickets.contato_tramites (
  id             uuid primary key default gen_random_uuid(),
  seq            bigint generated always as identity,
  conta_id       uuid not null references tickets.contas (id),
  contato_id     uuid not null,
  tipo           text not null default 'mensagem' check (tipo in ('mensagem', 'sistema')),
  evento         text check (evento in ('entrou', 'transferiu', 'resolvido', 'reaberto')),
  lado           text check (lado in ('cliente', 'time')),
  -- Nulo = sistema (entrega automática ou token da conta).
  autor_id       uuid,
  de_id          uuid,
  para_id        uuid,
  -- Vazio só na mensagem que leva apenas arquivos (a API confere).
  corpo          text not null default '' check (length(corpo) <= 20000),
  avisado_email  boolean not null default false,
  criado_em      timestamptz not null default clock_timestamp(),
  unique (conta_id, contato_id, id),
  foreign key (conta_id, contato_id) references tickets.contatos (conta_id, id),
  foreign key (conta_id, autor_id) references tickets.usuarios (conta_id, id),
  foreign key (conta_id, de_id) references tickets.usuarios (conta_id, id),
  foreign key (conta_id, para_id) references tickets.usuarios (conta_id, id),
  check ((tipo = 'mensagem') = (lado is not null)),
  check ((tipo = 'sistema') = (evento is not null))
);
comment on table tickets.contato_tramites is 'Mensagens e avisos de cada contato. A API só insere: nada é alterado nem apagado.';
create index contato_tramites_contato_idx on tickets.contato_tramites (conta_id, contato_id, seq);
create index contato_tramites_autor_idx on tickets.contato_tramites (conta_id, autor_id);

create table tickets.contato_anexos (
  id              uuid primary key default gen_random_uuid(),
  conta_id        uuid not null references tickets.contas (id),
  contato_id      uuid not null,
  tramite_id      uuid not null,
  nome_arquivo    text not null check (length(nome_arquivo) between 1 and 255),
  -- Caminho no bucket contatos-anexos: <conta>/<contato>/<aleatório>-<nome>.
  chave_storage   text not null unique,
  tamanho_bytes   bigint not null check (tamanho_bytes > 0),
  tipo_mime       text not null,
  enviado_por_id  uuid,
  criado_em       timestamptz not null default now(),
  foreign key (conta_id, contato_id, tramite_id) references tickets.contato_tramites (conta_id, contato_id, id),
  foreign key (conta_id, enviado_por_id) references tickets.usuarios (conta_id, id)
);
comment on table tickets.contato_anexos is 'Arquivos das mensagens de Contatos. O conteúdo fica no bucket privado contatos-anexos.';
create index contato_anexos_tramite_idx on tickets.contato_anexos (conta_id, contato_id, tramite_id);
create index contato_anexos_enviado_por_idx on tickets.contato_anexos (conta_id, enviado_por_id);

-- Aviso no sino ligado a um contato.
alter table tickets.notificacoes
  add column contato_id uuid,
  add constraint notificacoes_contato_fk foreign key (conta_id, contato_id) references tickets.contatos (conta_id, id);
create index notificacoes_contato_idx on tickets.notificacoes (conta_id, contato_id, usuario_id) where contato_id is not null;

-- ---------------------------------------------------------------- quem cuida do cliente e quem responde

create function tickets.eh_operador(p_usuario uuid) returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from tickets.usuarios u join tickets.papeis p on p.id = u.papel_id
    where u.id = p_usuario and u.ativo and u.perfil <> 'cliente' and p.nome = 'Dono')
$$;

-- Alguém ativo da equipe com um cargo de contatos.
create function tickets.responde_contatos(p_usuario uuid) returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from tickets.usuarios u
    join tickets.usuario_cargos uc on uc.usuario_id = u.id
    join tickets.cargos g on g.id = uc.cargo_id
    where u.id = p_usuario and u.ativo and u.perfil <> 'cliente' and g.ativo and g.atende_contatos)
$$;

-- PMs da carteira do cliente, na ordem em que entraram nela.
create function tickets.pms_da_empresa(p_empresa uuid) returns table (id uuid, nome text, ordem bigint)
language sql
stable
set search_path = ''
as $$
  select u.id, u.nome, row_number() over (order by cc.criado_em, u.nome, u.id)
  from tickets.carteira_clientes cc
  join tickets.usuarios u on u.id = cc.usuario_id
  where cc.empresa_cliente_id = p_empresa and u.ativo and u.perfil <> 'cliente'
    and exists (select 1 from tickets.usuario_cargos uc join tickets.cargos g on g.id = uc.cargo_id
                where uc.usuario_id = u.id and g.ativo and g.nome = 'Project Manager')
$$;

-- Responde, transfere e abre contato com este cliente: a PM dele e o Operador.
create function tickets.cuida_do_cliente(p_usuario uuid, p_empresa uuid) returns boolean
language sql
stable
set search_path = ''
as $$
  select tickets.eh_operador(p_usuario) or exists (select 1 from tickets.pms_da_empresa(p_empresa) p where p.id = p_usuario)
$$;

-- ---------------------------------------------------------------- entrega na PM

-- Dá um responsável aos contatos abertos que estão sem: a PM do cliente com menos contatos abertos (empate: a
-- ordem da carteira). Sem PM, o contato continua esperando. A trava evita dois contatos na mesma vez.
create function tickets.entregar_contatos(p_conta uuid, p_empresa uuid default null) returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_c     record;
  v_pm    uuid;
  v_total integer := 0;
begin
  if not exists (select 1 from tickets.contatos k where k.conta_id = p_conta and k.responsavel_id is null
                 and k.status <> 'resolvido' and (p_empresa is null or k.empresa_cliente_id = p_empresa)) then
    return 0;
  end if;
  perform pg_advisory_xact_lock(hashtext('contatos:' || p_conta));
  for v_c in
    select k.id, k.empresa_cliente_id from tickets.contatos k
    where k.conta_id = p_conta and k.responsavel_id is null and k.status <> 'resolvido'
      and (p_empresa is null or k.empresa_cliente_id = p_empresa)
    order by k.numero for update
  loop
    select p.id into v_pm from tickets.pms_da_empresa(v_c.empresa_cliente_id) p
    order by (select count(*) from tickets.contatos a where a.conta_id = p_conta and a.responsavel_id = p.id and a.status <> 'resolvido'), p.ordem
    limit 1;
    continue when v_pm is null;
    update tickets.contatos set responsavel_id = v_pm where id = v_c.id;
    insert into tickets.contato_tramites (conta_id, contato_id, tipo, evento, para_id) values (p_conta, v_c.id, 'sistema', 'entrou', v_pm);
    insert into tickets.notificacoes (conta_id, usuario_id, contato_id, tipo) values (p_conta, v_pm, v_c.id, 'contato_atribuido');
    v_total := v_total + 1;
  end loop;
  return v_total;
end
$$;

create function tickets.entregar_contatos_da_carteira() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform tickets.entregar_contatos(new.conta_id, new.empresa_cliente_id);
  return null;
end
$$;
create trigger carteira_clientes_entregar_contatos after insert on tickets.carteira_clientes
  for each row execute function tickets.entregar_contatos_da_carteira();

create function tickets.entregar_contatos_do_cargo() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from tickets.cargos g where g.id = new.cargo_id and g.nome = 'Project Manager') then
    perform tickets.entregar_contatos(new.conta_id);
  end if;
  return null;
end
$$;
create trigger usuario_cargos_entregar_contatos after insert on tickets.usuario_cargos
  for each row execute function tickets.entregar_contatos_do_cargo();

-- Quem sai da equipe perde cargos e carteira (como antes) e os contatos abertos, que voltam para uma PM do
-- cliente. Os encerrados guardam quem atendeu.
create or replace function tickets.limpar_cargos_e_carteira() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (not new.ativo and old.ativo) or (new.perfil = 'cliente' and old.perfil <> 'cliente') then
    delete from tickets.usuario_cargos where conta_id = new.conta_id and usuario_id = new.id;
    delete from tickets.carteira_clientes where conta_id = new.conta_id and usuario_id = new.id;
    update tickets.contatos set responsavel_id = null
    where conta_id = new.conta_id and responsavel_id = new.id and status <> 'resolvido';
    if found then
      perform tickets.entregar_contatos(new.conta_id);
    end if;
  end if;
  return new;
end
$$;

-- ---------------------------------------------------------------- o banco confere

create function tickets.exigir_responsavel_de_contato() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not (tickets.responde_contatos(new.responsavel_id) or tickets.eh_operador(new.responsavel_id)) then
    raise exception 'o responsável precisa ter um cargo que responde contatos' using errcode = '23514';
  end if;
  return new;
end
$$;
create trigger contatos_responsavel_com_cargo_novo before insert on tickets.contatos
  for each row when (new.responsavel_id is not null) execute function tickets.exigir_responsavel_de_contato();
create trigger contatos_responsavel_com_cargo before update of responsavel_id on tickets.contatos
  for each row when (new.responsavel_id is not null and new.responsavel_id is distinct from old.responsavel_id)
  execute function tickets.exigir_responsavel_de_contato();

-- Mensagem sem autor é do sistema (token da conta) e passa; contato de outra conta fica para a FK recusar.
create function tickets.exigir_quem_responde_contato() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_c record;
begin
  select k.status, k.cliente_id, k.empresa_cliente_id, k.responsavel_id into v_c from tickets.contatos k
  where k.conta_id = new.conta_id and k.id = new.contato_id;
  if not found then
    return new;
  end if;
  if v_c.status = 'resolvido' then
    raise exception 'atendimento encerrado' using errcode = '23514';
  end if;
  if new.autor_id is null then
    return new;
  end if;
  if new.lado = 'cliente' then
    if new.autor_id <> v_c.cliente_id then
      raise exception 'só o cliente do contato escreve por ele' using errcode = '23514';
    end if;
  elsif not (tickets.cuida_do_cliente(new.autor_id, v_c.empresa_cliente_id)
             or (v_c.responsavel_id is not distinct from new.autor_id and tickets.responde_contatos(new.autor_id))) then
    raise exception 'a resposta é liberada pela PM do cliente ou pelo Operador' using errcode = '23514';
  end if;
  return new;
end
$$;
create trigger contato_tramites_quem_responde before insert on tickets.contato_tramites
  for each row when (new.tipo = 'mensagem') execute function tickets.exigir_quem_responde_contato();

-- ---------------------------------------------------------------- assuntos padrão

-- Só para conta sem nenhum assunto: não mexe na lista que o Operador já editou.
create function tickets.criar_assuntos_padrao(p_conta uuid) returns void
language sql
security definer
set search_path = ''
as $$
  insert into tickets.assuntos_contato (conta_id, nome, prioridade, pede_briefing, ordem)
  select p_conta, a.nome, a.prioridade::tickets.prioridade_ticket, a.briefing, a.ordem
  from (values
    ('Alinhamento da operação', 'alta', true, 1),
    ('Resultados e relatórios', 'alta', true, 2),
    ('Reuniões', 'normal', false, 3),
    ('Dúvida de uso', 'normal', false, 4),
    ('Treinamento da equipe', 'baixa', true, 5),
    ('Outros', 'normal', false, 6)) a (nome, prioridade, briefing, ordem)
  where not exists (select 1 from tickets.assuntos_contato x where x.conta_id = p_conta)
$$;
revoke execute on function tickets.criar_assuntos_padrao(uuid) from public;

create or replace function tickets.depois_criar_conta() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform tickets.criar_papeis_padrao(new.id);
  perform tickets.criar_cargos_padrao(new.id);
  perform tickets.criar_assuntos_padrao(new.id);
  return new;
end $$;

-- Contas que já existem.
select tickets.criar_assuntos_padrao(id) from tickets.contas;

-- ---------------------------------------------------------------- RLS e permissões

do $$
declare
  t text;
begin
  foreach t in array array['assuntos_contato', 'contato_contadores', 'contatos', 'contato_tramites', 'contato_anexos'] loop
    execute format('alter table tickets.%I enable row level security', t);
    execute format(
      'create policy isolamento_conta on tickets.%I for all to tickets_api
         using (conta_id = tickets.conta_atual())
         with check (conta_id = tickets.conta_atual())', t);
  end loop;
end
$$;

-- Assunto é desativado, contato é encerrado e mensagem é definitiva: a API não apaga nada. A única coluna da
-- mensagem que muda é a marca de "avisado por e-mail", gravada depois do envio.
grant select, insert, update on tickets.assuntos_contato, tickets.contatos to tickets_api;
grant select, insert on tickets.contato_tramites, tickets.contato_anexos to tickets_api;
grant update (avisado_email) on tickets.contato_tramites to tickets_api;
grant execute on function tickets.eh_operador(uuid), tickets.responde_contatos(uuid), tickets.pms_da_empresa(uuid),
  tickets.cuida_do_cliente(uuid, uuid), tickets.entregar_contatos(uuid, uuid) to tickets_api;

-- ---------------------------------------------------------------- armazenamento

-- Bucket privado, sem políticas: só o servidor (chave secreta) grava; download por link assinado de 5 min.
insert into storage.buckets (id, name, public, file_size_limit)
values ('contatos-anexos', 'contatos-anexos', false, 10485760)
on conflict (id) do nothing;
