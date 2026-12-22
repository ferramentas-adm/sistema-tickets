-- Cadastro com CNPJ, Etapa 1 (desenho: docs/designs/cadastro-cnpj.md).
--
-- - Lista fixa de campos da Receita em tickets.contas e tickets.empresas_clientes (nada além disso
--   é guardado; o quadro de sócios nunca). MEI e empresário individual: a API grava o CPF mascarado
--   e sem telefone, e-mail e endereço da pessoa (compartilhado/cnpj.js › camposDaReceita).
-- - CNPJ do cliente final (usuarios.cnpj_informado) e origem do CNPJ da empresa cliente.
-- - Bloqueio opcional de CNPJ irregular por conta (padrão: só avisa).
-- - Cache GLOBAL de consultas (tickets.cnpj_consultas), sem conta_id: exceção ao princípio
--   multiempresa aprovada pelo dono do produto em 13/12/2026. Guarda só dado público da Receita,
--   não guarda quem consultou, e a API só chega nele por funções security definer.
-- - Limpeza do cache (LGPD): CNPJ sem conta nem empresa cliente sai depois de 30 dias.
-- - Funções da rotina de preenchimento (linhas com CNPJ e sem dados da Receita).
--
-- O CNPJ pode ser alfanumérico (IN RFB 2.229/2024): 12 caracteres [0-9A-Z] e 2 dígitos.

-- ---------------------------------------------------------------- colunas da Receita

do $$
declare t text;
begin
  foreach t in array array['contas', 'empresas_clientes'] loop
    execute format($f$
      alter table tickets.%I
        add column cnpj                 text check (cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$'),
        add column razao_social         text,
        add column nome_fantasia        text,
        add column situacao_cadastral   text,
        add column situacao_em          date,
        add column cnae_principal       jsonb,
        add column porte                text,
        add column capital_social       numeric(18, 2),
        add column natureza_juridica    text,
        add column endereco             jsonb,
        add column telefone_receita     text,
        add column email_receita        text,
        add column dados_receita_em     timestamptz,
        add column responsavel_nome     text check (responsavel_nome is null or char_length(responsavel_nome) <= 200),
        add column responsavel_email    text check (responsavel_email is null or char_length(responsavel_email) <= 200),
        add column responsavel_telefone text check (responsavel_telefone is null or char_length(responsavel_telefone) <= 40)
    $f$, t);
    execute format('comment on column tickets.%I.dados_receita_em is %L', t,
      'Data da consulta à Receita que gerou os dados. Nulo com CNPJ preenchido: a rotina de preenchimento completa.');
  end loop;
end
$$;

alter table tickets.contas add column nicho text check (nicho is null or char_length(nicho) <= 200);
comment on column tickets.contas.nicho is 'Ramo da empresa. Nasce com a descrição do CNAE principal e pode ser editado.';
comment on column tickets.contas.cnpj is 'CNPJ da empresa assinante. Não é único entre contas (é público e não é conferido contra quem cadastra).';

alter table tickets.empresas_clientes
  add column cnpj_origem text check (cnpj_origem in ('administrador', 'integracao', 'cliente'));
comment on column tickets.empresas_clientes.cnpj_origem is
  'Quem informou o CNPJ: administrador (tela), integracao (sincronização) ou cliente (primeiro cliente que entrou com o código).';
create unique index empresas_clientes_cnpj_unico on tickets.empresas_clientes (conta_id, cnpj) where cnpj is not null;

alter table tickets.usuarios
  add column cnpj_informado text check (cnpj_informado is null or cnpj_informado ~ '^[0-9A-Z]{12}[0-9]{2}$');
comment on column tickets.usuarios.cnpj_informado is
  'CNPJ que o cliente final informou ao entrar com o código. Pode ser de uma filial da empresa cliente.';

alter table tickets.configuracoes_conta
  add column bloquear_cnpj_irregular boolean not null default false;
comment on column tickets.configuracoes_conta.bloquear_cnpj_irregular is
  'Ligado: recusa criar ou editar empresa cliente com CNPJ irregular e gerar código para ela. Nunca bloqueia o cliente final.';

-- Notificação ligada a uma empresa cliente (avisos de CNPJ para o Dono e os Administradores).
alter table tickets.notificacoes add column empresa_cliente_id uuid;
alter table tickets.notificacoes
  add constraint notificacoes_empresa_fk foreign key (conta_id, empresa_cliente_id) references tickets.empresas_clientes (conta_id, id);

-- A API edita os dados da conta assinante (PATCH /conta e o primeiro login).
grant update (cnpj, razao_social, nome_fantasia, situacao_cadastral, situacao_em, cnae_principal, porte, capital_social,
  natureza_juridica, endereco, telefone_receita, email_receita, dados_receita_em, responsavel_nome, responsavel_email,
  responsavel_telefone, nicho) on tickets.contas to tickets_api;

-- ---------------------------------------------------------------- cache global de consultas

create table tickets.cnpj_consultas (
  cnpj           text primary key check (cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$'),
  -- Só os campos da lista fixa (compartilhado/cnpj.js › camposDaReceita).
  dados          jsonb not null,
  fonte          text not null,
  consultado_em  timestamptz not null default now()
);
comment on table tickets.cnpj_consultas is
  'Cache global de consultas de CNPJ (dado público da Receita), sem conta_id de propósito e sem registro de quem consultou. '
  'Acesso só pelas funções cnpj_cache_*. Sem conta nem empresa cliente ligada, sai em 30 dias.';
alter table tickets.cnpj_consultas enable row level security;
-- Nenhuma política e nenhum grant: tickets_api não lê nem grava direto.
revoke all on tickets.cnpj_consultas from public;

create or replace function tickets.cnpj_cache_ler(p_cnpj text)
returns table (dados jsonb, fonte text, consultado_em timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select c.dados, c.fonte, c.consultado_em from tickets.cnpj_consultas c where c.cnpj = p_cnpj
$$;

create or replace function tickets.cnpj_cache_gravar(p_cnpj text, p_dados jsonb, p_fonte text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into tickets.cnpj_consultas (cnpj, dados, fonte, consultado_em)
  values (p_cnpj, p_dados, p_fonte, now())
  on conflict (cnpj) do update set dados = excluded.dados, fonte = excluded.fonte, consultado_em = excluded.consultado_em
$$;

-- LGPD: apaga a consulta com mais de 30 dias cujo CNPJ não está em nenhuma conta nem empresa cliente.
create or replace function tickets.cnpj_cache_limpar()
returns integer
language sql
security definer
set search_path = ''
as $$
  with apagados as (
    delete from tickets.cnpj_consultas c
    where c.consultado_em < now() - interval '30 days'
      and not exists (select 1 from tickets.contas x where x.cnpj = c.cnpj)
      and not exists (select 1 from tickets.empresas_clientes e where e.cnpj = c.cnpj)
    returning 1)
  select count(*)::int from apagados
$$;

revoke execute on function tickets.cnpj_cache_ler(text) from public;
revoke execute on function tickets.cnpj_cache_gravar(text, jsonb, text) from public;
revoke execute on function tickets.cnpj_cache_limpar() from public;
grant execute on function tickets.cnpj_cache_ler(text) to tickets_api;
grant execute on function tickets.cnpj_cache_gravar(text, jsonb, text) to tickets_api;

select cron.schedule('tickets-limpar-cache-cnpj', '17 4 * * *', $$ select tickets.cnpj_cache_limpar() $$);

-- ---------------------------------------------------------------- rotina de preenchimento
-- Completa os dados da Receita das contas e empresas clientes ATIVAS com CNPJ e sem dados
-- (sincronização em lote, CNPJ informado pelo cliente, cadastro com o provedor fora do ar).
-- Corre por todas as contas, então é security definer (como as funções do login).

create or replace function tickets.cnpj_pendentes(p_limite integer)
returns table (tipo text, conta_id uuid, id uuid, cnpj text, cnpj_origem text)
language sql
stable
security definer
set search_path = ''
as $$
  (select 'conta', c.id, c.id, c.cnpj, null::text from tickets.contas c
   where c.ativa and c.cnpj is not null and c.dados_receita_em is null)
  union all
  (select 'empresa', e.conta_id, e.id, e.cnpj, e.cnpj_origem from tickets.empresas_clientes e
   join tickets.contas c on c.id = e.conta_id and c.ativa
   where e.ativa and e.cnpj is not null and e.dados_receita_em is null)
  limit greatest(1, least(coalesce(p_limite, 50), 500))
$$;

-- Grava os campos da Receita numa linha (p_tipo: conta ou empresa). Só se o CNPJ não mudou no meio.
create or replace function tickets.cnpj_aplicar(p_tipo text, p_id uuid, p_cnpj text, p_dados jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  if p_tipo = 'conta' then
    update tickets.contas set
      razao_social = p_dados->>'razao_social', nome_fantasia = p_dados->>'nome_fantasia',
      situacao_cadastral = p_dados->>'situacao_cadastral', situacao_em = (p_dados->>'situacao_em')::date,
      cnae_principal = p_dados->'cnae_principal', porte = p_dados->>'porte',
      capital_social = (p_dados->>'capital_social')::numeric, natureza_juridica = p_dados->>'natureza_juridica',
      endereco = p_dados->'endereco', telefone_receita = p_dados->>'telefone_receita', email_receita = p_dados->>'email_receita',
      nicho = coalesce(nicho, p_dados->'cnae_principal'->>'descricao'),
      dados_receita_em = now()
    where id = p_id and cnpj = p_cnpj;
  elsif p_tipo = 'empresa' then
    update tickets.empresas_clientes set
      razao_social = p_dados->>'razao_social', nome_fantasia = p_dados->>'nome_fantasia',
      situacao_cadastral = p_dados->>'situacao_cadastral', situacao_em = (p_dados->>'situacao_em')::date,
      cnae_principal = p_dados->'cnae_principal', porte = p_dados->>'porte',
      capital_social = (p_dados->>'capital_social')::numeric, natureza_juridica = p_dados->>'natureza_juridica',
      endereco = p_dados->'endereco', telefone_receita = p_dados->>'telefone_receita', email_receita = p_dados->>'email_receita',
      dados_receita_em = now()
    where id = p_id and cnpj = p_cnpj;
  else
    raise exception 'tipo inválido: %', p_tipo using errcode = '22023';
  end if;
  get diagnostics n = row_count;
  return n > 0;
end
$$;

revoke execute on function tickets.cnpj_pendentes(integer) from public;
revoke execute on function tickets.cnpj_aplicar(text, uuid, text, jsonb) from public;
grant execute on function tickets.cnpj_pendentes(integer) to tickets_api;
grant execute on function tickets.cnpj_aplicar(text, uuid, text, jsonb) to tickets_api;
