-- Base de conhecimento (FAQ) por produto.
-- Cada conta cadastra os seus produtos (ex.: Terceirização Comercial; Terceirização + Marketing).
-- A empresa cliente tem um ou mais produtos. O artigo vale para os produtos ligados a ele;
-- sem produto ligado, vale para todos os clientes. O cliente vê só artigos publicados do(s)
-- produto(s) da empresa dele (regra aplicada pela API, em _shared/conhecimento.ts).

create table tickets.produtos (
  id             uuid primary key default gen_random_uuid(),
  conta_id       uuid not null references tickets.contas (id),
  -- Código do produto na plataforma de origem (ex.: "terceirizacao").
  id_externo     text not null check (length(id_externo) between 1 and 100),
  nome           text not null check (length(nome) between 1 and 100),
  descricao      text check (length(descricao) <= 500),
  ativo          boolean not null default true,
  ordem          integer not null default 0,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (conta_id, id_externo),
  unique (conta_id, id)
);

create table tickets.empresa_produtos (
  conta_id            uuid not null references tickets.contas (id),
  empresa_cliente_id  uuid not null,
  produto_id          uuid not null,
  criado_em           timestamptz not null default now(),
  primary key (empresa_cliente_id, produto_id),
  foreign key (conta_id, empresa_cliente_id) references tickets.empresas_clientes (conta_id, id) on delete cascade,
  foreign key (conta_id, produto_id) references tickets.produtos (conta_id, id) on delete cascade
);
create index empresa_produtos_produto_idx on tickets.empresa_produtos (conta_id, produto_id);

create table tickets.artigos (
  id              uuid primary key default gen_random_uuid(),
  conta_id        uuid not null references tickets.contas (id),
  -- Código do FAQ (ex.: "C-01"), usado para reimportar sem duplicar.
  codigo          text check (length(codigo) between 1 and 40),
  titulo          text not null check (length(titulo) between 1 and 300),
  resposta        text not null check (length(resposta) between 1 and 10000),
  -- Seção do FAQ (ex.: "Contratação e Onboarding"). Diferente da categoria de chamado.
  secao           text check (length(secao) <= 100),
  url             text check (length(url) <= 1000),
  -- Categoria de chamado opcional: o artigo é sugerido ao abrir chamado nela.
  categoria_id    uuid,
  palavras_chave  text[] not null default '{}',
  publicado       boolean not null default false,
  -- Resposta ainda precisa de validação interna antes de publicar.
  a_validar       boolean not null default false,
  ordem           integer not null default 0,
  visualizacoes   integer not null default 0,
  votos_util      integer not null default 0,
  votos_nao_util  integer not null default 0,
  atualizado_por  uuid,
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now(),
  unique (conta_id, codigo),
  unique (conta_id, id),
  foreign key (conta_id, categoria_id) references tickets.categorias (conta_id, id) on delete set null (categoria_id),
  foreign key (conta_id, atualizado_por) references tickets.usuarios (conta_id, id) on delete set null (atualizado_por)
);
create index artigos_conta_idx on tickets.artigos (conta_id, secao, ordem);

create table tickets.artigo_produtos (
  conta_id    uuid not null references tickets.contas (id),
  artigo_id   uuid not null,
  produto_id  uuid not null,
  primary key (artigo_id, produto_id),
  foreign key (conta_id, artigo_id) references tickets.artigos (conta_id, id) on delete cascade,
  foreign key (conta_id, produto_id) references tickets.produtos (conta_id, id) on delete cascade
);
create index artigo_produtos_produto_idx on tickets.artigo_produtos (conta_id, produto_id);

create trigger produtos_atualizado_em before update on tickets.produtos
  for each row execute function tickets.definir_atualizado_em();
create trigger artigos_atualizado_em before update on tickets.artigos
  for each row execute function tickets.definir_atualizado_em();

alter table tickets.produtos enable row level security;
alter table tickets.empresa_produtos enable row level security;
alter table tickets.artigos enable row level security;
alter table tickets.artigo_produtos enable row level security;

create policy isolamento_conta on tickets.produtos for all to tickets_api
  using (conta_id = tickets.conta_atual()) with check (conta_id = tickets.conta_atual());
create policy isolamento_conta on tickets.empresa_produtos for all to tickets_api
  using (conta_id = tickets.conta_atual()) with check (conta_id = tickets.conta_atual());
create policy isolamento_conta on tickets.artigos for all to tickets_api
  using (conta_id = tickets.conta_atual()) with check (conta_id = tickets.conta_atual());
create policy isolamento_conta on tickets.artigo_produtos for all to tickets_api
  using (conta_id = tickets.conta_atual()) with check (conta_id = tickets.conta_atual());

grant select, insert, update on tickets.produtos to tickets_api;
grant select, insert, delete on tickets.empresa_produtos to tickets_api;
grant select, insert, update, delete on tickets.artigos to tickets_api;
grant select, insert, delete on tickets.artigo_produtos to tickets_api;
