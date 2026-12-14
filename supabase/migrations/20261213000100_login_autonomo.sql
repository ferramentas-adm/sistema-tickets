-- Login autônomo (docs/memos/login-autonomo.md): o sistema passa a ter login próprio, sem depender
-- da plataforma de origem. O SSO (POST /auth/sso) continua como segundo caminho, sem mudança.
--
-- Identidade: Supabase Auth (e-mail e senha, e-mail confirmado). Nenhuma senha fica no schema tickets.
-- Vínculo: cada empresa em que a pessoa entra é uma linha em tickets.usuarios, apontando para a
-- identidade (auth_id). A API troca o login do Supabase Auth pela mesma sessão de sempre
-- (conta, usuário e perfil), então comConta, RLS e permissões não mudam.
--
-- Regras garantidas aqui:
-- - papel Dono (quem cadastrou a empresa) em todas as contas;
-- - no máximo 1 vínculo de EQUIPE ativo por identidade no sistema todo (índice único parcial);
-- - convites de equipe e códigos de cliente guardados só como hash;
-- - funções security definer para o que acontece antes de saber a conta (login, convite, código).

-- ---------------------------------------------------------------- contas e usuários

alter table tickets.contas
  add column criada_por_auth_id uuid unique;
comment on column tickets.contas.criada_por_auth_id is
  'Identidade (auth.users.id) que cadastrou a empresa pelo login autônomo. Evita criar a conta duas vezes.';

alter table tickets.usuarios
  add column auth_id uuid,
  add column termos_aceitos_em timestamptz;
comment on column tickets.usuarios.auth_id is
  'Identidade no Supabase Auth (auth.users.id). Nulo para quem entra só pelo SSO. '
  'Para estes usuários, id_externo = ''auth:<auth_id>'' (equipe) ou ''auth:<auth_id>:<empresa_cliente_id>'' (cliente).';
comment on column tickets.usuarios.termos_aceitos_em is
  'Quando a pessoa aceitou os termos de uso e a política de privacidade (LGPD).';

create index usuarios_auth_idx on tickets.usuarios (auth_id) where auth_id is not null;

-- Um vínculo de equipe ativo por pessoa no sistema todo (Dono, Administrador, Colaborador e demais papéis).
-- Para entrar na equipe de outra empresa, a pessoa precisa ser desvinculada (ativo = false) da atual.
-- Vínculos de cliente não entram na regra: o cliente pode estar em várias empresas.
create unique index usuarios_um_vinculo_equipe on tickets.usuarios (auth_id)
  where auth_id is not null and ativo and perfil <> 'cliente';

-- ---------------------------------------------------------------- papel Dono

-- Papéis padrão, agora com o Dono (todas as permissões). O que só o Dono faz (transferir o papel,
-- convidar e desvincular Administradores) a API confere pelo nome do papel (compartilhado/acesso.js).
create or replace function tickets.criar_papeis_padrao(p_conta uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  todas text[] := array['chamados.ver_todos', 'chamados.atender', 'chamados.encerrar', 'chat.atender', 'chat.supervisionar',
    'clientes.ver', 'clientes.editar', 'satisfacao.ver', 'chatbot.editar', 'relatorios.ver', 'relatorios.exportar',
    'artigos.editar', 'admin.equipe', 'admin.estrutura', 'admin.conta', 'admin.logs'];
  v_admin uuid;
  v_atendente uuid;
begin
  insert into tickets.papeis (conta_id, nome, descricao, sistema, permissoes) values
    (p_conta, 'Dono', 'Quem cadastrou a empresa. Tudo, inclusive transferir o papel de Dono e gerir Administradores.', true, todas),
    (p_conta, 'Administrador', 'Acesso total, inclusive conta, papéis e logs.', true, todas),
    (p_conta, 'Gestor', 'Gerencia equipe, estrutura, relatórios e satisfação.', true, array_remove(todas, 'admin.conta')),
    (p_conta, 'Supervisor', 'Acompanha a operação, a fila do chat e os relatórios.', true,
      array['chamados.ver_todos', 'chamados.atender', 'chat.atender', 'chat.supervisionar', 'clientes.ver', 'satisfacao.ver', 'relatorios.ver', 'admin.logs']),
    (p_conta, 'Atendente', 'Atende chamados e chats das próprias filas (Colaborador).', true, array['chamados.atender', 'chat.atender', 'clientes.ver'])
  on conflict (conta_id, nome) do nothing;
  select id into v_admin from tickets.papeis where conta_id = p_conta and nome = 'Administrador';
  select id into v_atendente from tickets.papeis where conta_id = p_conta and nome = 'Atendente';
  update tickets.usuarios set papel_id = v_admin where conta_id = p_conta and perfil = 'gestor' and papel_id is null;
  update tickets.usuarios set papel_id = v_atendente where conta_id = p_conta and perfil = 'atendente' and papel_id is null;
end
$$;
revoke execute on function tickets.criar_papeis_padrao(uuid) from public;

-- Contas que já existem ganham o papel Dono (sem ninguém nele; o token da conta pode nomear um
-- Dono por POST /equipe/transferir-dono).
select tickets.criar_papeis_padrao(id) from tickets.contas;

-- ---------------------------------------------------------------- convites de equipe

create table tickets.convites_equipe (
  id                uuid primary key default gen_random_uuid(),
  conta_id          uuid not null references tickets.contas (id),
  email             text not null check (email = lower(email)),
  nome              text,
  papel_id          uuid not null,
  -- Token do link: guardado só como hash SHA-256 (hex). O link expira em 7 dias.
  token_hash        text not null unique,
  convidado_por_id  uuid,
  expira_em         timestamptz not null,
  aceito_em         timestamptz,
  aceito_por_id     uuid,
  revogado_em       timestamptz,
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now(),
  unique (conta_id, id),
  foreign key (conta_id, papel_id) references tickets.papeis (conta_id, id),
  foreign key (conta_id, convidado_por_id) references tickets.usuarios (conta_id, id),
  foreign key (conta_id, aceito_por_id) references tickets.usuarios (conta_id, id)
);
comment on table tickets.convites_equipe is 'Convites por e-mail para a equipe. Dono convida Administradores; Administrador convida Colaboradores.';
create index convites_equipe_conta_idx on tickets.convites_equipe (conta_id, criado_em desc);
-- Um convite pendente por e-mail em cada conta (a API revoga o anterior ao convidar de novo).
create unique index convites_equipe_um_pendente on tickets.convites_equipe (conta_id, email)
  where aceito_em is null and revogado_em is null;
create trigger convites_equipe_atualizado_em before update on tickets.convites_equipe
  for each row execute function tickets.definir_atualizado_em();

-- ---------------------------------------------------------------- códigos de cliente

create table tickets.codigos_clientes (
  id                  uuid primary key default gen_random_uuid(),
  conta_id            uuid not null references tickets.contas (id),
  empresa_cliente_id  uuid not null,
  -- Código: guardado só como HMAC-SHA256 (hex) com o segredo do servidor. A tela mostra a "dica" (4 últimos símbolos).
  codigo_hash         text not null unique,
  dica                text not null check (char_length(dica) = 4),
  criado_por_id       uuid,
  expira_em           timestamptz not null,
  revogado_em         timestamptz,
  usos                integer not null default 0 check (usos >= 0),
  ultimo_uso_em       timestamptz,
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  unique (conta_id, id),
  foreign key (conta_id, empresa_cliente_id) references tickets.empresas_clientes (conta_id, id),
  foreign key (conta_id, criado_por_id) references tickets.usuarios (conta_id, id)
);
comment on table tickets.codigos_clientes is
  'Código que liga um cliente a UMA empresa cliente. Gerado, trocado e revogado por Dono ou Administrador; expira (padrão 30 dias).';
-- Um código valendo por empresa cliente: gerar um novo revoga o anterior.
create unique index codigos_clientes_um_ativo on tickets.codigos_clientes (conta_id, empresa_cliente_id)
  where revogado_em is null;
create trigger codigos_clientes_atualizado_em before update on tickets.codigos_clientes
  for each row execute function tickets.definir_atualizado_em();

-- ---------------------------------------------------------------- RLS e permissões

do $$
declare t text;
begin
  foreach t in array array['convites_equipe', 'codigos_clientes'] loop
    execute format('alter table tickets.%I enable row level security', t);
    execute format('create policy isolamento_conta on tickets.%I for all to tickets_api using (conta_id = tickets.conta_atual()) with check (conta_id = tickets.conta_atual())', t);
  end loop;
end
$$;
-- Convites e códigos nunca são apagados: revogar = preencher revogado_em (fica o histórico).
grant select, insert, update on tickets.convites_equipe, tickets.codigos_clientes to tickets_api;

-- ---------------------------------------------------------------- funções antes de saber a conta
-- Antes de escolher a empresa, a API não enxerga nada (RLS por conta). Estas funções rodam como
-- dono (security definer), como autenticar_token_conta e sso_da_conta, e devolvem só o mínimo.

-- Vínculos ativos de uma identidade em contas ativas (tela "Escolha a empresa" e troca de empresa).
create or replace function tickets.vinculos_da_identidade(p_auth uuid)
returns table (usuario_id uuid, conta_id uuid, conta_nome text, conta_slug text, marca_cor text,
               perfil text, papel text, empresa_cliente_id uuid, empresa_nome text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, c.id, c.nome, c.slug, c.marca_cor, u.perfil::text, p.nome, e.id, e.nome
  from tickets.usuarios u
  join tickets.contas c on c.id = u.conta_id and c.ativa
  left join tickets.papeis p on p.id = u.papel_id
  left join tickets.empresas_clientes e on e.id = u.empresa_cliente_id
  where p_auth is not null and u.auth_id = p_auth and u.ativo
    and (u.perfil <> 'cliente' or e.ativa)
  order by c.nome, e.nome nulls first
$$;

-- A pessoa (por identidade ou por e-mail) já é equipe ativa em OUTRA conta? Usado ao convidar,
-- para recusar com a mensagem certa antes de mandar o e-mail. O índice único parcial é a garantia final.
create or replace function tickets.equipe_em_outra_conta(p_email text, p_auth uuid, p_conta uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from tickets.usuarios u
    join tickets.contas c on c.id = u.conta_id and c.ativa
    where u.auth_id is not null and u.ativo and u.perfil <> 'cliente' and u.conta_id <> p_conta
      and (u.auth_id = p_auth or lower(u.email) = lower(p_email)))
$$;

-- Convite pelo hash do token do link. Devolve também os vencidos, aceitos e revogados,
-- para a tela explicar o motivo; quem decide se ainda vale é a API.
create or replace function tickets.convite_por_hash(p_hash text)
returns table (convite_id uuid, conta_id uuid, conta_nome text, email text, nome text, papel text,
               expira_em timestamptz, aceito boolean, revogado boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select v.id, c.id, c.nome, v.email, v.nome, p.nome, v.expira_em, v.aceito_em is not null, v.revogado_em is not null
  from tickets.convites_equipe v
  join tickets.contas c on c.id = v.conta_id and c.ativa
  join tickets.papeis p on p.id = v.papel_id
  where v.token_hash = p_hash
$$;

-- Código de cliente pelo hash. Só devolve código valendo (não revogado, não vencido) de empresa
-- cliente ativa em conta ativa.
create or replace function tickets.codigo_cliente_por_hash(p_hash text)
returns table (codigo_id uuid, conta_id uuid, empresa_cliente_id uuid, empresa_nome text)
language sql
stable
security definer
set search_path = ''
as $$
  select k.id, c.id, e.id, e.nome
  from tickets.codigos_clientes k
  join tickets.contas c on c.id = k.conta_id and c.ativa
  join tickets.empresas_clientes e on e.id = k.empresa_cliente_id and e.ativa
  where k.codigo_hash = p_hash and k.revogado_em is null and k.expira_em > now()
$$;

-- Cadastro de empresa pelo login autônomo. A API chama no primeiro login de uma identidade com
-- e-mail confirmado cujo cadastro foi de empresa; assim cadastro não confirmado não cria conta.
-- Idempotente: se a identidade já criou uma conta, devolve a mesma (criada = false).
-- Configuração padrão (a mesma da conta Grupo Silva no seed): filas Básico/Intermediário/Avançado,
-- SLA de 24/48/72 horas úteis com alerta em 80%, horário seg–sex 9h–18h e feriados nacionais.
-- Quem cadastrou vira o Dono.
create or replace function tickets.criar_conta_autonoma(
  p_auth uuid, p_nome_empresa text, p_slug text, p_nome text, p_email text, p_termos timestamptz)
returns table (conta uuid, usuario uuid, criada boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta   uuid;
  v_cal     uuid;
  v_fila_n1 uuid;
  v_dono    uuid;
  v_usuario uuid;
begin
  if p_auth is null or coalesce(trim(p_nome_empresa), '') = '' or coalesce(trim(p_nome), '') = ''
     or coalesce(trim(p_email), '') = '' then
    raise exception 'identidade, nome da empresa, nome e e-mail são obrigatórios' using errcode = '23502';
  end if;

  -- Dois logins ao mesmo tempo não criam duas contas.
  perform pg_advisory_xact_lock(hashtextextended('criar_conta_autonoma:' || p_auth::text, 0));

  select c.id into v_conta from tickets.contas c where c.criada_por_auth_id = p_auth;
  if v_conta is not null then
    select u.id into v_usuario from tickets.usuarios u
    where u.conta_id = v_conta and u.auth_id = p_auth and u.perfil <> 'cliente';
    return query select v_conta, v_usuario, false;
    return;
  end if;

  -- O gatilho contas_papeis_padrao cria os papéis (inclusive o Dono).
  insert into tickets.contas (nome, slug, criada_por_auth_id)
  values (trim(p_nome_empresa), p_slug, p_auth)
  returning id into v_conta;

  insert into tickets.configuracoes_conta (conta_id) values (v_conta);

  insert into tickets.calendarios (conta_id, nome, fuso, padrao)
  values (v_conta, 'Horário comercial', 'America/Sao_Paulo', true) returning id into v_cal;
  insert into tickets.calendario_turnos (conta_id, calendario_id, dia_semana, inicio, fim)
  select v_conta, v_cal, d, '09:00', '18:00' from generate_series(1, 5) d;

  -- Feriados nacionais. Fixos: recorrentes. Sexta-feira Santa muda de data a cada ano.
  -- Carnaval e Corpus Christi são ponto facultativo: não cadastrados ([A DEFINIR]); a conta edita depois.
  insert into tickets.feriados (conta_id, calendario_id, data, descricao, recorrente_anual)
  select v_conta, v_cal, f.d::date, f.n, f.r
  from (values
    ('2026-01-01', 'Confraternização Universal', true),
    ('2026-04-21', 'Tiradentes', true),
    ('2026-05-01', 'Dia do Trabalho', true),
    ('2026-09-07', 'Independência do Brasil', true),
    ('2026-10-12', 'Nossa Senhora Aparecida', true),
    ('2026-11-02', 'Finados', true),
    ('2026-11-15', 'Proclamação da República', true),
    ('2026-11-20', 'Dia Nacional de Zumbi e da Consciência Negra', true),
    ('2026-12-25', 'Natal', true),
    ('2027-03-26', 'Sexta-feira Santa', false),
    ('2028-04-14', 'Sexta-feira Santa', false)
  ) as f (d, n, r);

  insert into tickets.filas (conta_id, nome, nivel) values
    (v_conta, 'Básico', 'N1'), (v_conta, 'Intermediário', 'N2'), (v_conta, 'Avançado', 'N3');
  select f.id into v_fila_n1 from tickets.filas f where f.conta_id = v_conta and f.nivel = 'N1';

  insert into tickets.politicas_sla (conta_id, nivel, prazo_resolucao_min, alerta_percentual, calendario_id)
  values (v_conta, 'N1', 24 * 60, 80, v_cal), (v_conta, 'N2', 48 * 60, 80, v_cal), (v_conta, 'N3', 72 * 60, 80, v_cal);

  -- Abrir chamado exige categoria: duas genéricas para a conta começar a usar (editáveis depois).
  insert into tickets.categorias (conta_id, nome, nivel_padrao, fila_padrao_id, ordem) values
    (v_conta, 'Dúvida de uso', 'N1', v_fila_n1, 1),
    (v_conta, 'Outros', 'N1', v_fila_n1, 2);

  select p.id into v_dono from tickets.papeis p where p.conta_id = v_conta and p.nome = 'Dono';
  -- Se a pessoa já é equipe ativa em outra empresa, o índice usuarios_um_vinculo_equipe recusa
  -- e nada desta função fica gravado.
  insert into tickets.usuarios (conta_id, id_externo, auth_id, nome, email, perfil, papel_id, termos_aceitos_em, ultimo_acesso_em)
  values (v_conta, 'auth:' || p_auth::text, p_auth, trim(p_nome), lower(trim(p_email)), 'gestor', v_dono, p_termos, now())
  returning id into v_usuario;

  return query select v_conta, v_usuario, true;
end
$$;

revoke execute on function tickets.vinculos_da_identidade(uuid) from public;
revoke execute on function tickets.equipe_em_outra_conta(text, uuid, uuid) from public;
revoke execute on function tickets.convite_por_hash(text) from public;
revoke execute on function tickets.codigo_cliente_por_hash(text) from public;
revoke execute on function tickets.criar_conta_autonoma(uuid, text, text, text, text, timestamptz) from public;
grant execute on function tickets.vinculos_da_identidade(uuid) to tickets_api;
grant execute on function tickets.equipe_em_outra_conta(text, uuid, uuid) to tickets_api;
grant execute on function tickets.convite_por_hash(text) to tickets_api;
grant execute on function tickets.codigo_cliente_por_hash(text) to tickets_api;
-- A API só chama depois de conferir a identidade no Supabase Auth (e-mail confirmado).
grant execute on function tickets.criar_conta_autonoma(uuid, text, text, text, text, timestamptz) to tickets_api;
