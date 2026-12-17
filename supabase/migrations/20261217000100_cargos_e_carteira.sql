-- Cargos e carteira de clientes (decisão: docs/memos/cargos-e-carteira.md, 17/12/2026).
-- 1. Cargos fixos de cada conta (tickets.cargos): Project Manager, Auditoria, TI e Analista de CRM. O papel
--    de acesso diz o que a pessoa pode ver e fazer; o cargo diz o que ela atende. A API só lê.
-- 2. Cargos do convite de equipe (convite_cargos) e da pessoa (usuario_cargos).
-- 3. Carteira (carteira_clientes): quais colaboradores atendem cada empresa cliente.
-- 4. Chamado sem categoria: quem abre escreve o assunto. O chamado chega na PM da carteira do cliente, e ela
--    designa alguém da carteira quando não é da alçada dela (servidor/distribuicao.js).

-- ---------------------------------------------------------------- cargos

create table tickets.cargos (
  id             uuid primary key default gen_random_uuid(),
  conta_id       uuid not null references tickets.contas (id),
  nome           text not null check (length(btrim(nome)) between 1 and 60),
  descricao      text,
  ordem          integer not null default 0,
  ativo          boolean not null default true,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (conta_id, nome),
  unique (conta_id, id)
);
comment on table tickets.cargos is 'Cargos fixos da conta: o que a pessoa atende. Criados por tickets.criar_cargos_padrao; a API só lê.';
create trigger cargos_atualizado_em before update on tickets.cargos
  for each row execute function tickets.definir_atualizado_em();

create or replace function tickets.criar_cargos_padrao(p_conta uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into tickets.cargos (conta_id, nome, ordem) values
    (p_conta, 'Project Manager', 1),
    (p_conta, 'Auditoria', 2),
    (p_conta, 'TI', 3),
    (p_conta, 'Analista de CRM', 4)
  on conflict (conta_id, nome) do nothing
$$;
revoke execute on function tickets.criar_cargos_padrao(uuid) from public;

-- Conta nova nasce com os papéis e os cargos (gatilho contas_papeis_padrao).
create or replace function tickets.depois_criar_conta() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform tickets.criar_papeis_padrao(new.id);
  perform tickets.criar_cargos_padrao(new.id);
  return new;
end $$;

-- Contas que já existem.
select tickets.criar_cargos_padrao(id) from tickets.contas;

-- ---------------------------------------------------------------- cargos do convite

create table tickets.convite_cargos (
  conta_id    uuid not null references tickets.contas (id),
  convite_id  uuid not null,
  cargo_id    uuid not null,
  criado_em   timestamptz not null default now(),
  primary key (convite_id, cargo_id),
  foreign key (conta_id, convite_id) references tickets.convites_equipe (conta_id, id),
  foreign key (conta_id, cargo_id) references tickets.cargos (conta_id, id)
);
comment on table tickets.convite_cargos is 'Cargos que a pessoa recebe ao aceitar o convite de equipe (copiados para usuario_cargos).';
create index convite_cargos_cargo_idx on tickets.convite_cargos (conta_id, cargo_id);

create or replace function tickets.convite_cargo_so_equipe() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from tickets.convites_equipe v where v.id = new.convite_id and v.papel_id is null) then
    raise exception 'convite de cliente não tem cargo' using errcode = '23514';
  end if;
  return new;
end
$$;
create trigger convite_cargos_so_equipe before insert or update on tickets.convite_cargos
  for each row execute function tickets.convite_cargo_so_equipe();

-- ---------------------------------------------------------------- cargos da pessoa e carteira

create table tickets.usuario_cargos (
  conta_id          uuid not null references tickets.contas (id),
  usuario_id        uuid not null,
  cargo_id          uuid not null,
  -- Nulo = sistema (token da conta).
  atribuido_por_id  uuid,
  criado_em         timestamptz not null default now(),
  primary key (usuario_id, cargo_id),
  foreign key (conta_id, usuario_id) references tickets.usuarios (conta_id, id),
  foreign key (conta_id, cargo_id) references tickets.cargos (conta_id, id),
  foreign key (conta_id, atribuido_por_id) references tickets.usuarios (conta_id, id)
);
comment on table tickets.usuario_cargos is 'Cargos de cada pessoa da equipe (um ou mais). Só o Operador define.';
create index usuario_cargos_cargo_idx on tickets.usuario_cargos (conta_id, cargo_id);

create table tickets.carteira_clientes (
  conta_id            uuid not null references tickets.contas (id),
  empresa_cliente_id  uuid not null,
  usuario_id          uuid not null,
  atribuido_por_id    uuid,
  criado_em           timestamptz not null default now(),
  primary key (empresa_cliente_id, usuario_id),
  foreign key (conta_id, empresa_cliente_id) references tickets.empresas_clientes (conta_id, id),
  foreign key (conta_id, usuario_id) references tickets.usuarios (conta_id, id),
  foreign key (conta_id, atribuido_por_id) references tickets.usuarios (conta_id, id)
);
comment on table tickets.carteira_clientes is 'Colaboradores que atendem cada empresa cliente (um ou mais). Só o Operador define.';
create index carteira_clientes_usuario_idx on tickets.carteira_clientes (conta_id, usuario_id);

-- Cargo e carteira são da equipe ativa. "for share" segura a pessoa: desativar ao mesmo tempo espera esta
-- transação terminar, e a limpeza abaixo enxerga a linha nova.
create or replace function tickets.exigir_equipe_ativa() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_ok boolean;
begin
  select u.ativo and u.perfil <> 'cliente' into v_ok from tickets.usuarios u
  where u.conta_id = new.conta_id and u.id = new.usuario_id for share;
  -- Pessoa de outra conta (nulo) fica para a FK composta recusar.
  if v_ok is false then
    raise exception 'só colaborador ativo tem cargo ou carteira' using errcode = '23514';
  end if;
  return new;
end
$$;
create trigger usuario_cargos_equipe_ativa before insert or update on tickets.usuario_cargos
  for each row execute function tickets.exigir_equipe_ativa();
create trigger carteira_clientes_equipe_ativa before insert or update on tickets.carteira_clientes
  for each row execute function tickets.exigir_equipe_ativa();

-- ---------------------------------------------------------------- quem sai da equipe

-- Desvinculado, desativado ou virou cliente: perde cargos e carteira na mesma transação (como
-- limpar_colaborador_responsavel faz com os documentos).
create or replace function tickets.limpar_cargos_e_carteira() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (not new.ativo and old.ativo) or (new.perfil = 'cliente' and old.perfil <> 'cliente') then
    delete from tickets.usuario_cargos where conta_id = new.conta_id and usuario_id = new.id;
    delete from tickets.carteira_clientes where conta_id = new.conta_id and usuario_id = new.id;
  end if;
  return new;
end
$$;
create trigger usuarios_limpar_cargos_e_carteira after update of ativo, perfil on tickets.usuarios
  for each row execute function tickets.limpar_cargos_e_carteira();

-- Quem já era o colaborador responsável de uma empresa (Documentos) entra na carteira dela. A coluna
-- continua existindo e, daqui para a frente, as duas coisas são independentes.
insert into tickets.carteira_clientes (conta_id, empresa_cliente_id, usuario_id)
select e.conta_id, e.id, e.colaborador_responsavel_id
from tickets.empresas_clientes e
join tickets.usuarios u on u.conta_id = e.conta_id and u.id = e.colaborador_responsavel_id
where u.ativo and u.perfil <> 'cliente'
on conflict do nothing;

-- ---------------------------------------------------------------- chamado sem categoria

-- Quem abre escreve o assunto, sem escolher de uma lista. A categoria continua valendo para quem a envia
-- (integrações, chat e chamados antigos).
alter table tickets.tickets alter column categoria_id drop not null;

-- ---------------------------------------------------------------- RLS e permissões

do $$
declare
  t text;
begin
  foreach t in array array['cargos', 'convite_cargos', 'usuario_cargos', 'carteira_clientes'] loop
    execute format('alter table tickets.%I enable row level security', t);
    execute format(
      'create policy isolamento_conta on tickets.%I for all to tickets_api
         using (conta_id = tickets.conta_atual())
         with check (conta_id = tickets.conta_atual())', t);
  end loop;
end
$$;

grant select on tickets.cargos to tickets_api;
grant select, insert, delete on tickets.convite_cargos, tickets.usuario_cargos, tickets.carteira_clientes to tickets_api;
