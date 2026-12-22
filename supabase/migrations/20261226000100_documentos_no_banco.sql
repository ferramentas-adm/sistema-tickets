-- Meus documentos: o conteúdo do arquivo passa a ficar no banco, comprimido.
-- tickets.documentos continua com os dados (nome, pasta, quem enviou); esta tabela guarda só o arquivo,
-- à parte, para que listar pastas nunca leia o conteúdo. Uma linha por documento.

create table tickets.documentos_arquivos (
  conta_id           uuid not null references tickets.contas (id),
  documento_id       uuid not null,
  -- Arquivo comprimido sem perda (brotli) ou como veio, quando comprimir não diminui.
  conteudo           bytea not null,
  compressao         text not null check (compressao in ('brotli', 'nenhuma')),
  tamanho_original   bigint not null check (tamanho_original >= 0),
  tamanho_guardado   bigint generated always as (octet_length(conteudo)) stored,
  -- SHA-256 do arquivo original: conferido a cada download.
  sha256             bytea not null check (octet_length(sha256) = 32),
  criado_em          timestamptz not null default now(),
  primary key (conta_id, documento_id),
  -- Apagar o documento de vez apaga o arquivo junto.
  foreign key (conta_id, documento_id) references tickets.documentos (conta_id, id) on delete cascade,
  check (compressao = 'brotli' or octet_length(conteudo) = tamanho_original)
);
comment on table tickets.documentos_arquivos is 'Conteúdo dos documentos das empresas clientes, comprimido sem perda. Um por linha de tickets.documentos.';
-- Já vem comprimido: o Postgres não tenta comprimir de novo.
alter table tickets.documentos_arquivos alter column conteudo set storage external;

-- Documento novo nasce no banco, sem caminho no Storage. Os antigos mantêm o caminho até o script
-- scripts/comprimir-documentos.mjs trazer o arquivo e, por ordem, apagar o original do Storage.
alter table tickets.documentos alter column chave_storage drop not null;
comment on column tickets.documentos.chave_storage is 'Caminho no bucket documentos-clientes. Nulo = o arquivo está só em tickets.documentos_arquivos.';
comment on table tickets.documentos is 'Documentos das empresas clientes (Meus documentos). O conteúdo fica em tickets.documentos_arquivos.';

alter table tickets.documentos_arquivos enable row level security;
create policy isolamento_conta on tickets.documentos_arquivos for all to tickets_api
  using (conta_id = tickets.conta_atual()) with check (conta_id = tickets.conta_atual());
-- Sem update: o arquivo de um documento não muda. Sem delete: sai só junto com o documento.
grant select, insert on tickets.documentos_arquivos to tickets_api;
