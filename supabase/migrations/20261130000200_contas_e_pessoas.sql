-- Etapa 2 · Contas, empresas clientes e usuários
-- Regras gerais: PK uuid, conta_id em todas as tabelas (exceto contas, que é a própria conta),
-- criado_em/atualizado_em, índices únicos sempre com conta_id, datas em UTC (timestamptz).
-- unique (conta_id, id) existe para servir de alvo às chaves estrangeiras compostas:
-- assim o banco recusa uma referência a registro de outra conta.

create table tickets.contas (
  id              uuid primary key default gen_random_uuid(),
  nome            text not null,
  slug            text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  plano           text not null default 'padrao',
  ativa           boolean not null default true,
  marca_logo_url  text,
  marca_cor       text check (marca_cor is null or marca_cor ~ '^#[0-9a-fA-F]{6}$'),
  fuso_padrao     text not null default 'America/Sao_Paulo',
  -- Token da conta: guardado só como hash SHA-256 (hex).
  token_api_hash  text unique,
  -- Segredo do SSO (HS256): guardado no Supabase Vault; aqui fica só o id do segredo.
  sso_segredo_id  uuid,
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now()
);
comment on table tickets.contas is 'Empresa que usa o sistema. Isola todos os dados. Única tabela sem conta_id.';
comment on column tickets.contas.sso_segredo_id is 'Id do segredo em vault.secrets usado para validar o JWT do SSO.';

create table tickets.empresas_clientes (
  id             uuid primary key default gen_random_uuid(),
  conta_id       uuid not null references tickets.contas (id),
  id_externo     text not null,
  nome           text not null,
  ativa          boolean not null default true,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (conta_id, id_externo),
  unique (conta_id, id)
);

create table tickets.usuarios (
  id                  uuid primary key default gen_random_uuid(),
  conta_id            uuid not null references tickets.contas (id),
  id_externo          text not null,
  empresa_cliente_id  uuid,
  nome                text not null,
  email               text not null,
  perfil              tickets.perfil_usuario not null,
  ativo               boolean not null default true,
  ultimo_acesso_em    timestamptz,
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  unique (conta_id, id_externo),
  unique (conta_id, id),
  foreign key (conta_id, empresa_cliente_id)
    references tickets.empresas_clientes (conta_id, id),
  -- Cliente sempre pertence a uma empresa cliente; time interno (atendente/gestor) não.
  constraint usuarios_empresa_por_perfil
    check ((perfil = 'cliente') = (empresa_cliente_id is not null))
);
create index usuarios_empresa_idx on tickets.usuarios (conta_id, empresa_cliente_id);

create trigger contas_atualizado_em before update on tickets.contas
  for each row execute function tickets.definir_atualizado_em();
create trigger empresas_clientes_atualizado_em before update on tickets.empresas_clientes
  for each row execute function tickets.definir_atualizado_em();
create trigger usuarios_atualizado_em before update on tickets.usuarios
  for each row execute function tickets.definir_atualizado_em();
