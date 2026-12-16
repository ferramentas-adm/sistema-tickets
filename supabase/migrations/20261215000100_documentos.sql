-- Meus documentos, fase 1 (desenho: docs/designs/meus-documentos.md, aprovado em 14/12/2026).
-- 1. Modelo de pastas por conta (tickets.pastas_modelo), feito pelo Operador (papel Dono).
-- 2. Pastas reais de cada empresa cliente (tickets.pastas_documentos), materializadas a partir do
--    modelo, mais as pastas extras de cada empresa. drive_id fica nulo até a fase 2 (Google Drive).
-- 3. Documentos (tickets.documentos) no bucket privado documentos-clientes, com lixeira.
-- 4. Registro de tudo que muda (tickets.documentos_eventos), fila de saída para o robô da fase 2.
-- 5. Colaborador responsável por empresa cliente (empresas_clientes.colaborador_responsavel_id).
-- 6. Permissões documentos.ver e documentos.gerenciar nos papéis do sistema.

-- ---------------------------------------------------------------- modelo de pastas

create table tickets.pastas_modelo (
  id            uuid primary key default gen_random_uuid(),
  conta_id      uuid not null references tickets.contas (id),
  pai_id        uuid,
  nome          text not null check (length(btrim(nome)) between 1 and 120),
  ordem         integer not null default 0,
  criado_em     timestamptz not null default now(),
  -- Arquivar tira a pasta (e as subpastas) do modelo; não há desarquivar na fase 1.
  arquivada_em  timestamptz,
  unique (conta_id, id),
  foreign key (conta_id, pai_id) references tickets.pastas_modelo (conta_id, id)
);
comment on table tickets.pastas_modelo is 'Modelo de pastas da conta: vale para todas as empresas clientes (materializado em pastas_documentos).';
-- Nome único entre irmãs ativas, sem diferenciar maiúsculas.
create unique index pastas_modelo_nome_unico on tickets.pastas_modelo
  (conta_id, coalesce(pai_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(nome))
  where arquivada_em is null;
create index pastas_modelo_pai_idx on tickets.pastas_modelo (conta_id, pai_id);

-- ---------------------------------------------------------------- pastas reais por empresa cliente

create table tickets.pastas_documentos (
  id                  uuid primary key default gen_random_uuid(),
  conta_id            uuid not null references tickets.contas (id),
  empresa_cliente_id  uuid not null,
  pai_id              uuid,
  nome                text not null check (length(btrim(nome)) between 1 and 120),
  -- Nulo = pasta extra, só desta empresa. Pasta do modelo não é editada na empresa.
  modelo_id           uuid,
  criado_em           timestamptz not null default now(),
  lixeira_em          timestamptz,
  lixeira_lote        uuid,
  drive_id            text,
  unique (conta_id, id),
  unique (conta_id, empresa_cliente_id, id),
  foreign key (conta_id, empresa_cliente_id) references tickets.empresas_clientes (conta_id, id),
  -- A pasta só fica dentro de outra pasta da mesma empresa.
  foreign key (conta_id, empresa_cliente_id, pai_id) references tickets.pastas_documentos (conta_id, empresa_cliente_id, id),
  foreign key (conta_id, modelo_id) references tickets.pastas_modelo (conta_id, id),
  constraint pastas_documentos_lixeira check ((lixeira_em is null) = (lixeira_lote is null)),
  -- Pasta do modelo nunca vai para a lixeira (ao arquivar no modelo, ela perde o modelo_id antes).
  constraint pastas_documentos_modelo_fora_da_lixeira check (modelo_id is null or lixeira_em is null)
);
comment on table tickets.pastas_documentos is 'Pastas de documentos de cada empresa cliente: as do modelo (modelo_id) e as extras.';
create unique index pastas_documentos_nome_unico on tickets.pastas_documentos
  (conta_id, empresa_cliente_id, coalesce(pai_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(nome))
  where lixeira_em is null;
-- Uma pasta real por pasta do modelo em cada empresa.
create unique index pastas_documentos_modelo_unico on tickets.pastas_documentos (conta_id, empresa_cliente_id, modelo_id)
  where modelo_id is not null;
create unique index pastas_documentos_drive_unico on tickets.pastas_documentos (conta_id, drive_id)
  where drive_id is not null;
create index pastas_documentos_pai_idx on tickets.pastas_documentos (conta_id, empresa_cliente_id, pai_id);
create index pastas_documentos_modelo_idx on tickets.pastas_documentos (conta_id, modelo_id);
create index pastas_documentos_lote_idx on tickets.pastas_documentos (conta_id, lixeira_lote) where lixeira_lote is not null;

-- ---------------------------------------------------------------- documentos

create table tickets.documentos (
  id                  uuid primary key default gen_random_uuid(),
  conta_id            uuid not null references tickets.contas (id),
  empresa_cliente_id  uuid not null,
  pasta_id            uuid not null,
  nome                text not null check (length(btrim(nome)) between 1 and 255),
  -- Caminho no bucket documentos-clientes: <conta>/<empresa_cliente>/<documento>.
  chave_storage       text not null,
  tamanho_bytes       bigint not null check (tamanho_bytes >= 0),
  tipo_mime           text not null,
  enviado_por_id      uuid,
  origem              text not null default 'sistema' check (origem in ('sistema', 'drive')),
  criado_em           timestamptz not null default now(),
  lixeira_em          timestamptz,
  lixeira_por_id      uuid,
  lixeira_lote        uuid,
  drive_id            text,
  unique (conta_id, id),
  foreign key (conta_id, empresa_cliente_id) references tickets.empresas_clientes (conta_id, id),
  -- O documento só fica numa pasta da própria empresa.
  foreign key (conta_id, empresa_cliente_id, pasta_id) references tickets.pastas_documentos (conta_id, empresa_cliente_id, id),
  foreign key (conta_id, enviado_por_id) references tickets.usuarios (conta_id, id),
  foreign key (conta_id, lixeira_por_id) references tickets.usuarios (conta_id, id),
  constraint documentos_lixeira check ((lixeira_em is null) = (lixeira_lote is null))
);
comment on table tickets.documentos is 'Documentos das empresas clientes (Meus documentos). O arquivo fica no bucket privado documentos-clientes.';
create unique index documentos_drive_unico on tickets.documentos (conta_id, drive_id) where drive_id is not null;
create index documentos_pasta_idx on tickets.documentos (conta_id, pasta_id);
create index documentos_empresa_idx on tickets.documentos (conta_id, empresa_cliente_id);
create index documentos_enviado_por_idx on tickets.documentos (conta_id, enviado_por_id);
create index documentos_lote_idx on tickets.documentos (conta_id, lixeira_lote) where lixeira_lote is not null;

-- ---------------------------------------------------------------- registro de eventos

create table tickets.documentos_eventos (
  id                  bigint generated always as identity primary key,
  conta_id            uuid not null references tickets.contas (id),
  empresa_cliente_id  uuid not null,
  tipo                text not null check (tipo in (
    'pasta_criada', 'pasta_renomeada', 'pasta_movida', 'pasta_lixeira', 'pasta_restaurada', 'pasta_apagada',
    'documento_criado', 'documento_renomeado', 'documento_movido', 'documento_lixeira', 'documento_restaurado', 'documento_apagado')),
  -- Pasta ou documento (sem FK: o item pode ter sido apagado de vez).
  alvo_id             uuid not null,
  -- Nulo = sistema (ex.: materialização do modelo em empresa nova pela integração).
  autor_id            uuid,
  dados               jsonb not null default '{}'::jsonb,
  criado_em           timestamptz not null default now(),
  -- Nulo até o robô da fase 2 confirmar que aplicou no Drive.
  aplicado_em         timestamptz,
  foreign key (conta_id, empresa_cliente_id) references tickets.empresas_clientes (conta_id, id),
  foreign key (conta_id, autor_id) references tickets.usuarios (conta_id, id)
);
comment on table tickets.documentos_eventos is 'Tudo que muda em pastas e documentos das empresas clientes. Fila de saída para o robô do Drive (fase 2).';
create index documentos_eventos_empresa_idx on tickets.documentos_eventos (conta_id, empresa_cliente_id, id);
create index documentos_eventos_alvo_idx on tickets.documentos_eventos (conta_id, alvo_id);

-- ---------------------------------------------------------------- colaborador responsável

-- Nome diferente de propósito: responsavel_nome/email/telefone são o contato do lado do cliente.
alter table tickets.empresas_clientes
  add column colaborador_responsavel_id uuid,
  add constraint empresas_clientes_colaborador_responsavel_fk foreign key (conta_id, colaborador_responsavel_id)
    references tickets.usuarios (conta_id, id) on delete set null (colaborador_responsavel_id);
comment on column tickets.empresas_clientes.colaborador_responsavel_id is 'Usuário da equipe responsável pela empresa cliente: sobe e organiza os documentos dela.';
create index empresas_clientes_colaborador_idx on tickets.empresas_clientes (conta_id, colaborador_responsavel_id)
  where colaborador_responsavel_id is not null;

-- Desvinculado, desativado ou virou cliente: deixa de ser responsável na mesma transação.
create or replace function tickets.limpar_colaborador_responsavel() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (not new.ativo and old.ativo) or (new.perfil = 'cliente' and old.perfil <> 'cliente') then
    update tickets.empresas_clientes set colaborador_responsavel_id = null
    where conta_id = new.conta_id and colaborador_responsavel_id = new.id;
  end if;
  return new;
end
$$;
create trigger usuarios_limpar_colaborador_responsavel after update of ativo, perfil on tickets.usuarios
  for each row execute function tickets.limpar_colaborador_responsavel();

-- ---------------------------------------------------------------- materialização do modelo

-- Único ponto que transforma o modelo em pastas reais: cria em cada empresa cliente da conta (ou só
-- em p_empresa) as pastas do modelo que faltam, de cima para baixo. Pasta extra com o mesmo nome no
-- mesmo lugar é adotada (ganha o modelo_id) em vez de criar outra. Cada pasta criada grava um evento.
-- Roda com os direitos de quem chama (RLS vale). Chamada pela API e pelo gatilho de empresa nova.
create or replace function tickets.materializar_modelo(p_conta uuid, p_empresa uuid, p_autor uuid)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  r        record;
  v_total  integer := 0;
  v_n      integer;
begin
  for r in
    with recursive arvore as (
      select m.id, m.pai_id, m.nome, 0 as nivel
      from tickets.pastas_modelo m
      where m.conta_id = p_conta and m.pai_id is null and m.arquivada_em is null
      union all
      select m.id, m.pai_id, m.nome, a.nivel + 1
      from tickets.pastas_modelo m join arvore a on m.pai_id = a.id
      where m.conta_id = p_conta and m.arquivada_em is null
    )
    select a.id, a.pai_id, a.nome from arvore a order by a.nivel, a.id
  loop
    -- Adota a pasta extra com o mesmo nome no mesmo lugar (fora da lixeira).
    update tickets.pastas_documentos p set modelo_id = r.id
    where p.conta_id = p_conta
      and (p_empresa is null or p.empresa_cliente_id = p_empresa)
      and p.modelo_id is null and p.lixeira_em is null
      and lower(p.nome) = lower(r.nome)
      and p.pai_id is not distinct from (
        select x.id from tickets.pastas_documentos x
        where x.conta_id = p_conta and x.empresa_cliente_id = p.empresa_cliente_id and x.modelo_id = r.pai_id)
      and not exists (
        select 1 from tickets.pastas_documentos y
        where y.conta_id = p_conta and y.empresa_cliente_id = p.empresa_cliente_id and y.modelo_id = r.id);

    -- Cria onde falta (o pai do modelo já foi materializado: a ordem é de cima para baixo).
    with novas as (
      insert into tickets.pastas_documentos (conta_id, empresa_cliente_id, pai_id, nome, modelo_id)
      select p_conta, e.id, pai.id, r.nome, r.id
      from tickets.empresas_clientes e
      left join tickets.pastas_documentos pai
        on pai.conta_id = p_conta and pai.empresa_cliente_id = e.id and pai.modelo_id = r.pai_id
      where e.conta_id = p_conta
        and (p_empresa is null or e.id = p_empresa)
        and (r.pai_id is null or pai.id is not null)
        and not exists (
          select 1 from tickets.pastas_documentos y
          where y.conta_id = p_conta and y.empresa_cliente_id = e.id and y.modelo_id = r.id)
      returning id, empresa_cliente_id, pai_id, nome, modelo_id
    )
    insert into tickets.documentos_eventos (conta_id, empresa_cliente_id, tipo, alvo_id, autor_id, dados)
    select p_conta, n.empresa_cliente_id, 'pasta_criada', n.id, p_autor,
           jsonb_build_object('nome', n.nome, 'pai_id', n.pai_id, 'modelo_id', n.modelo_id)
    from novas n;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;
  return v_total;
end
$$;
revoke execute on function tickets.materializar_modelo(uuid, uuid, uuid) from public;
grant execute on function tickets.materializar_modelo(uuid, uuid, uuid) to tickets_api;

-- Empresa cliente nova (cadastro pela equipe, sincronização pela integração ou SQL) recebe a árvore
-- inteira do modelo. Um gatilho cobre todos os caminhos de criação.
create or replace function tickets.empresa_recebe_modelo() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform tickets.materializar_modelo(new.conta_id, new.id, null);
  return null;
end
$$;
create trigger empresas_clientes_modelo_documentos after insert on tickets.empresas_clientes
  for each row execute function tickets.empresa_recebe_modelo();

-- Arquivar uma pasta do modelo (e as subpastas do modelo). Em cada empresa, de baixo para cima:
-- pasta sem documento fora da lixeira e sem subpasta fora da lixeira vai para a lixeira e perde o
-- modelo_id (vira extra); as demais ficam e viram extras. Um único lixeira_lote por operação.
-- Devolve { pastas_modelo, para_lixeira, viraram_extras } ou null se a pasta não existe ou já saiu.
create or replace function tickets.arquivar_pasta_modelo(p_conta uuid, p_modelo uuid, p_autor uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_lote     uuid := gen_random_uuid();
  v_ids      uuid[];
  r          record;
  v_lixeira  integer := 0;
  v_extras   integer := 0;
begin
  with recursive sub as (
    select m.id, 0 as nivel from tickets.pastas_modelo m
    where m.conta_id = p_conta and m.id = p_modelo and m.arquivada_em is null
    union all
    select m.id, s.nivel + 1 from tickets.pastas_modelo m join sub s on m.pai_id = s.id
    where m.conta_id = p_conta and m.arquivada_em is null
  )
  select array_agg(id) into v_ids from sub;
  if v_ids is null then
    return null;
  end if;

  for r in
    with recursive sub as (
      select m.id, 0 as nivel from tickets.pastas_modelo m where m.conta_id = p_conta and m.id = p_modelo
      union all
      select m.id, s.nivel + 1 from tickets.pastas_modelo m join sub s on m.pai_id = s.id
      where m.conta_id = p_conta and m.arquivada_em is null
    )
    select p.id, p.empresa_cliente_id, p.nome
    from tickets.pastas_documentos p join sub s on s.id = p.modelo_id
    where p.conta_id = p_conta
    order by s.nivel desc
  loop
    if not exists (select 1 from tickets.pastas_documentos f
                   where f.conta_id = p_conta and f.empresa_cliente_id = r.empresa_cliente_id
                     and f.pai_id = r.id and f.lixeira_em is null)
       and not exists (select 1 from tickets.documentos d
                       where d.conta_id = p_conta and d.pasta_id = r.id and d.lixeira_em is null) then
      update tickets.pastas_documentos set modelo_id = null, lixeira_em = now(), lixeira_lote = v_lote where id = r.id;
      insert into tickets.documentos_eventos (conta_id, empresa_cliente_id, tipo, alvo_id, autor_id, dados)
      values (p_conta, r.empresa_cliente_id, 'pasta_lixeira', r.id, p_autor,
              jsonb_build_object('nome', r.nome, 'lote', v_lote, 'motivo', 'modelo_arquivado'));
      v_lixeira := v_lixeira + 1;
    else
      update tickets.pastas_documentos set modelo_id = null where id = r.id;
      v_extras := v_extras + 1;
    end if;
  end loop;

  update tickets.pastas_modelo set arquivada_em = now() where conta_id = p_conta and id = any (v_ids);
  return jsonb_build_object('pastas_modelo', cardinality(v_ids), 'para_lixeira', v_lixeira, 'viraram_extras', v_extras);
end
$$;
revoke execute on function tickets.arquivar_pasta_modelo(uuid, uuid, uuid) from public;
grant execute on function tickets.arquivar_pasta_modelo(uuid, uuid, uuid) to tickets_api;

-- ---------------------------------------------------------------- RLS e permissões do banco

alter table tickets.pastas_modelo enable row level security;
alter table tickets.pastas_documentos enable row level security;
alter table tickets.documentos enable row level security;
alter table tickets.documentos_eventos enable row level security;

create policy isolamento_conta on tickets.pastas_modelo for all to tickets_api
  using (conta_id = tickets.conta_atual()) with check (conta_id = tickets.conta_atual());
create policy isolamento_conta on tickets.pastas_documentos for all to tickets_api
  using (conta_id = tickets.conta_atual()) with check (conta_id = tickets.conta_atual());
create policy isolamento_conta on tickets.documentos for all to tickets_api
  using (conta_id = tickets.conta_atual()) with check (conta_id = tickets.conta_atual());
create policy isolamento_conta on tickets.documentos_eventos for all to tickets_api
  using (conta_id = tickets.conta_atual()) with check (conta_id = tickets.conta_atual());

-- Modelo: pasta é arquivada, nunca apagada. Pastas e documentos: apagar de vez só da lixeira (API).
grant select, insert, update on tickets.pastas_modelo to tickets_api;
grant select, insert, update, delete on tickets.pastas_documentos, tickets.documentos to tickets_api;
-- Registro: só leitura e inclusão na fase 1 (a confirmação do robô vem na fase 2).
grant select, insert on tickets.documentos_eventos to tickets_api;
grant usage on sequence tickets.documentos_eventos_id_seq to tickets_api;

-- ---------------------------------------------------------------- armazenamento

-- Bucket privado, sem políticas: só o servidor (chave secreta) grava; download por link assinado de 5 min.
insert into storage.buckets (id, name, public, file_size_limit)
values ('documentos-clientes', 'documentos-clientes', false, 52428800)
on conflict (id) do nothing;

-- ---------------------------------------------------------------- permissões dos papéis

-- Dono e Gestor: ver e gerenciar; Supervisor: ver; Atendente (Colaborador): nenhuma.
create or replace function tickets.criar_papeis_padrao(p_conta uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  todas text[] := array['chamados.ver_todos', 'chamados.atender', 'chamados.encerrar', 'chat.atender', 'chat.supervisionar',
    'clientes.ver', 'clientes.editar', 'satisfacao.ver', 'chatbot.editar', 'relatorios.ver', 'relatorios.exportar',
    'artigos.editar', 'admin.equipe', 'admin.estrutura', 'admin.conta', 'admin.logs', 'documentos.ver', 'documentos.gerenciar'];
  v_gestor uuid;
  v_atendente uuid;
begin
  insert into tickets.papeis (conta_id, nome, descricao, sistema, permissoes) values
    (p_conta, 'Dono', 'Operador da empresa. Tudo, inclusive convidar a equipe e os clientes e transferir o papel.', true, todas),
    (p_conta, 'Gestor', 'Gerencia a operação: equipe, estrutura, conta, relatórios e satisfação. Convites ficam com o Operador.', true, todas),
    (p_conta, 'Supervisor', 'Acompanha a operação, a fila do chat e os relatórios.', true,
      array['chamados.ver_todos', 'chamados.atender', 'chat.atender', 'chat.supervisionar', 'clientes.ver', 'satisfacao.ver', 'relatorios.ver', 'admin.logs', 'documentos.ver']),
    (p_conta, 'Atendente', 'Atende chamados e chats das próprias filas (Colaborador).', true, array['chamados.atender', 'chat.atender', 'clientes.ver'])
  on conflict (conta_id, nome) do nothing;
  select id into v_gestor from tickets.papeis where conta_id = p_conta and nome = 'Gestor';
  select id into v_atendente from tickets.papeis where conta_id = p_conta and nome = 'Atendente';
  update tickets.usuarios set papel_id = v_gestor where conta_id = p_conta and perfil = 'gestor' and papel_id is null;
  update tickets.usuarios set papel_id = v_atendente where conta_id = p_conta and perfil = 'atendente' and papel_id is null;
end
$$;
revoke execute on function tickets.criar_papeis_padrao(uuid) from public;

-- Papéis do sistema que já existem.
update tickets.papeis
set permissoes = permissoes
  || (case when 'documentos.ver' = any (permissoes) then '{}'::text[] else array['documentos.ver'] end)
  || (case when 'documentos.gerenciar' = any (permissoes) then '{}'::text[] else array['documentos.gerenciar'] end)
where sistema and nome in ('Dono', 'Gestor');
update tickets.papeis
set permissoes = permissoes || array['documentos.ver']
where sistema and nome = 'Supervisor' and not ('documentos.ver' = any (permissoes));
