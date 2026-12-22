-- Cadastro interno (decisão do usuário em 13/12/2026, decisão 0018).
-- 1. Sem cadastro público: as empresas assinantes são cadastradas pelo painel da plataforma, que só
--    os gestores do produto (Grupo Silva) acessam (tabela tickets.gestores_produto, sem conta_id).
--    O Dono da empresa nova recebe um convite por e-mail (convites_equipe com o papel Dono).
-- 2. Cliente final só entra por convite por e-mail: convites_equipe ganha empresa_cliente_id
--    (convite de cliente) e o papel fica nulo nesse caso. O código de acesso de cliente sai.
-- 3. A criação de conta no primeiro login (criar_conta_autonoma) e a busca de código deixam de existir.

-- ---------------------------------------------------------------- gestores do produto

-- Segunda exceção aprovada ao princípio multiempresa (a primeira é tickets.cnpj_consultas):
-- gestor do produto não pertence a nenhuma conta. RLS ligado sem política e sem grants:
-- só as funções security definer abaixo leem a tabela. Gestor novo entra por script
-- (scripts/criar-gestor.mjs), nunca pela API.
create table tickets.gestores_produto (
  id             uuid primary key default gen_random_uuid(),
  auth_id        uuid not null unique,
  email          text not null unique check (email = lower(email)),
  nome           text not null,
  ativo          boolean not null default true,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);
comment on table tickets.gestores_produto is 'Gestores do produto (Grupo Silva) que cadastram e administram as empresas assinantes. Sem conta_id (decisão 0018).';
alter table tickets.gestores_produto enable row level security;
revoke all on tickets.gestores_produto from public;
revoke all on tickets.gestores_produto from tickets_api;
create trigger gestores_produto_atualizado_em before update on tickets.gestores_produto
  for each row execute function tickets.definir_atualizado_em();

alter table tickets.contas add column criada_por_gestor_id uuid references tickets.gestores_produto (id);
comment on column tickets.contas.criada_por_gestor_id is 'Gestor do produto que cadastrou a empresa.';

-- Gestor do produto ativo pela identidade do Supabase Auth (login) ou pelo id (sessão da plataforma).
create or replace function tickets.gestor_produto(p_auth uuid, p_id uuid)
returns table (id uuid, auth_id uuid, email text, nome text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, o.auth_id, o.email, o.nome
  from tickets.gestores_produto o
  where o.ativo and ((p_auth is not null and o.auth_id = p_auth) or (p_id is not null and o.id = p_id))
  limit 1
$$;

-- Lista das empresas assinantes para o painel. Confere de novo que o gestor está ativo.
create or replace function tickets.plataforma_contas(p_gestor uuid)
returns table (id uuid, nome text, slug text, ativa boolean, criado_em timestamptz, cnpj text, razao_social text,
               situacao_cadastral text, nicho text, dono_nome text, dono_email text, convite_email text,
               convite_expira_em timestamptz, equipe integer, clientes integer)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.nome, c.slug, c.ativa, c.criado_em, c.cnpj, c.razao_social, c.situacao_cadastral, c.nicho,
    d.nome, d.email, v.email, v.expira_em,
    (select count(*)::int from tickets.usuarios u where u.conta_id = c.id and u.ativo and u.perfil <> 'cliente'),
    (select count(*)::int from tickets.usuarios u where u.conta_id = c.id and u.ativo and u.perfil = 'cliente')
  from tickets.contas c
  left join lateral (
    select u.nome, u.email from tickets.usuarios u join tickets.papeis p on p.id = u.papel_id
    where u.conta_id = c.id and u.ativo and p.nome = 'Dono' order by u.criado_em limit 1) d on true
  left join lateral (
    select x.email, x.expira_em from tickets.convites_equipe x join tickets.papeis p on p.id = x.papel_id
    where x.conta_id = c.id and p.nome = 'Dono' and x.aceito_em is null and x.revogado_em is null
    order by x.criado_em desc limit 1) v on true
  where exists (select 1 from tickets.gestores_produto o where o.id = p_gestor and o.ativo)
  order by c.criado_em desc
$$;

-- Configuração padrão de uma conta nova (a mesma que o login autônomo usava): filas Básico,
-- Intermediário e Avançado, SLA de 24/48/72 horas úteis com alerta em 80%, horário seg–sex 9h–18h,
-- feriados nacionais e duas categorias. Os papéis (inclusive o Dono) vêm do gatilho contas_papeis_padrao.
create or replace function tickets.plataforma_criar_conta(p_gestor uuid, p_nome text, p_slug text, p_cnpj text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta   uuid;
  v_cal     uuid;
  v_fila_n1 uuid;
begin
  if not exists (select 1 from tickets.gestores_produto o where o.id = p_gestor and o.ativo) then
    raise exception 'gestor do produto inativo ou inexistente' using errcode = '42501';
  end if;
  if coalesce(trim(p_nome), '') = '' or coalesce(trim(p_slug), '') = '' then
    raise exception 'nome e slug são obrigatórios' using errcode = '23502';
  end if;
  if p_cnpj is not null then
    -- Duas criações ao mesmo tempo com o mesmo CNPJ não passam as duas.
    perform pg_advisory_xact_lock(hashtextextended('plataforma_criar_conta:' || p_cnpj, 0));
    if exists (select 1 from tickets.contas c where c.cnpj = p_cnpj) then
      raise exception 'cnpj_ja_cadastrado' using errcode = 'P0001', hint = 'cnpj_ja_cadastrado';
    end if;
  end if;

  insert into tickets.contas (nome, slug, cnpj, criada_por_gestor_id)
  values (trim(p_nome), p_slug, p_cnpj, p_gestor)
  returning id into v_conta;

  insert into tickets.configuracoes_conta (conta_id) values (v_conta);

  insert into tickets.calendarios (conta_id, nome, fuso, padrao)
  values (v_conta, 'Horário comercial', 'America/Sao_Paulo', true) returning id into v_cal;
  insert into tickets.calendario_turnos (conta_id, calendario_id, dia_semana, inicio, fim)
  select v_conta, v_cal, d, '09:00', '18:00' from generate_series(1, 5) d;

  -- Sexta-feira Santa muda de data a cada ano. Carnaval e Corpus Christi: ponto facultativo, não
  -- cadastrados ([A DEFINIR]); a conta edita depois.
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

  insert into tickets.categorias (conta_id, nome, nivel_padrao, fila_padrao_id, ordem) values
    (v_conta, 'Dúvida de uso', 'N1', v_fila_n1, 1),
    (v_conta, 'Outros', 'N1', v_fila_n1, 2);

  return v_conta;
end
$$;

revoke execute on function tickets.gestor_produto(uuid, uuid) from public;
revoke execute on function tickets.plataforma_contas(uuid) from public;
revoke execute on function tickets.plataforma_criar_conta(uuid, text, text, text) from public;
grant execute on function tickets.gestor_produto(uuid, uuid) to tickets_api;
grant execute on function tickets.plataforma_contas(uuid) to tickets_api;
grant execute on function tickets.plataforma_criar_conta(uuid, text, text, text) to tickets_api;

-- ---------------------------------------------------------------- convite de cliente

alter table tickets.convites_equipe
  alter column papel_id drop not null,
  add column empresa_cliente_id uuid,
  add constraint convites_equipe_empresa_fk foreign key (conta_id, empresa_cliente_id)
    references tickets.empresas_clientes (conta_id, id),
  -- Convite de equipe tem papel; convite de cliente tem a empresa cliente. Nunca os dois.
  add constraint convites_equipe_tipo check ((papel_id is null) <> (empresa_cliente_id is null));
comment on table tickets.convites_equipe is 'Convites por e-mail: equipe (papel_id) ou cliente final de uma empresa cliente (empresa_cliente_id). O Dono de empresa nova também chega por aqui.';

-- Um convite pendente por e-mail e destino em cada conta (a API revoga o anterior ao convidar de novo).
drop index tickets.convites_equipe_um_pendente;
create unique index convites_equipe_um_pendente on tickets.convites_equipe (conta_id, email, empresa_cliente_id)
  nulls not distinct where aceito_em is null and revogado_em is null;

-- Muda as colunas devolvidas: precisa recriar.
drop function tickets.convite_por_hash(text);
create function tickets.convite_por_hash(p_hash text)
returns table (convite_id uuid, conta_id uuid, conta_nome text, email text, nome text, papel text,
               empresa_cliente_id uuid, empresa_nome text, expira_em timestamptz, aceito boolean, revogado boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select v.id, c.id, c.nome, v.email, v.nome, p.nome, e.id, e.nome, v.expira_em,
         v.aceito_em is not null, v.revogado_em is not null
  from tickets.convites_equipe v
  join tickets.contas c on c.id = v.conta_id and c.ativa
  left join tickets.papeis p on p.id = v.papel_id
  left join tickets.empresas_clientes e on e.id = v.empresa_cliente_id
  where v.token_hash = p_hash and (v.empresa_cliente_id is null or e.ativa)
$$;
revoke execute on function tickets.convite_por_hash(text) from public;
grant execute on function tickets.convite_por_hash(text) to tickets_api;

-- A identidade já tem login próprio? A tela de convite decide entre "criar senha" e "entrar".
-- Lê auth.users: só devolve verdadeiro ou falso, nunca dados da pessoa.
create or replace function tickets.identidade_existe(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from auth.users u where lower(u.email) = lower(p_email))
$$;
revoke execute on function tickets.identidade_existe(text) from public;
grant execute on function tickets.identidade_existe(text) to tickets_api;

-- ---------------------------------------------------------------- o que sai

-- Conta nascendo no primeiro login de quem se cadastrou: não existe mais (sem cadastro público).
drop function tickets.criar_conta_autonoma(uuid, text, text, text, text, timestamptz);
-- Código de acesso de cliente: substituído pelo convite. A tabela fica (histórico), sem acesso da API.
drop function tickets.codigo_cliente_por_hash(text);
revoke all on tickets.codigos_clientes from tickets_api;

-- ---------------------------------------------------------------- sem papel Administrador
-- Conversa de 13/12/2026: a hierarquia é gestor do produto (painel) > Operador da empresa (papel
-- Dono no banco) > equipe e clientes. O papel Administrador sai: quem era Administrador vira Gestor,
-- e o Gestor passa a ter todas as permissões (as que o Administrador tinha). Convidar e desvincular
-- pessoas, os acessos de clientes e a ficha da conta ficam só com o Dono (a API confere pelo nome
-- do papel, compartilhado/acesso.js).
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
  v_gestor uuid;
  v_atendente uuid;
begin
  insert into tickets.papeis (conta_id, nome, descricao, sistema, permissoes) values
    (p_conta, 'Dono', 'Operador da empresa. Tudo, inclusive convidar a equipe e os clientes e transferir o papel.', true, todas),
    (p_conta, 'Gestor', 'Gerencia a operação: equipe, estrutura, conta, relatórios e satisfação. Convites ficam com o Operador.', true, todas),
    (p_conta, 'Supervisor', 'Acompanha a operação, a fila do chat e os relatórios.', true,
      array['chamados.ver_todos', 'chamados.atender', 'chat.atender', 'chat.supervisionar', 'clientes.ver', 'satisfacao.ver', 'relatorios.ver', 'admin.logs']),
    (p_conta, 'Atendente', 'Atende chamados e chats das próprias filas (Colaborador).', true, array['chamados.atender', 'chat.atender', 'clientes.ver'])
  on conflict (conta_id, nome) do nothing;
  select id into v_gestor from tickets.papeis where conta_id = p_conta and nome = 'Gestor';
  select id into v_atendente from tickets.papeis where conta_id = p_conta and nome = 'Atendente';
  update tickets.usuarios set papel_id = v_gestor where conta_id = p_conta and perfil = 'gestor' and papel_id is null;
  update tickets.usuarios set papel_id = v_atendente where conta_id = p_conta and perfil = 'atendente' and papel_id is null;
end
$$;
revoke execute on function tickets.criar_papeis_padrao(uuid) from public;

-- Usuário novo sem papel (SSO): perfil gestor vira Gestor; atendente, Atendente.
create or replace function tickets.papel_padrao_usuario() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.papel_id is null and new.perfil <> 'cliente' then
    select id into new.papel_id from tickets.papeis
    where conta_id = new.conta_id and nome = case when new.perfil = 'gestor' then 'Gestor' else 'Atendente' end;
  end if;
  return new;
end $$;

-- Contas que já existem: o Gestor do sistema ganha todas as permissões.
update tickets.papeis
set permissoes = array['chamados.ver_todos', 'chamados.atender', 'chamados.encerrar', 'chat.atender', 'chat.supervisionar',
    'clientes.ver', 'clientes.editar', 'satisfacao.ver', 'chatbot.editar', 'relatorios.ver', 'relatorios.exportar',
    'artigos.editar', 'admin.equipe', 'admin.estrutura', 'admin.conta', 'admin.logs'],
    descricao = 'Gerencia a operação: equipe, estrutura, conta, relatórios e satisfação. Convites ficam com o Operador.'
where nome = 'Gestor' and sistema;
update tickets.papeis
set descricao = 'Operador da empresa. Tudo, inclusive convidar a equipe e os clientes e transferir o papel.'
where nome = 'Dono' and sistema;

-- Quem era Administrador vira Gestor; convites pendentes para Administrador são revogados e os
-- antigos passam a apontar para o Gestor (a FK não deixa apagar o papel com referências).
update tickets.usuarios u set papel_id = g.id
from tickets.papeis a join tickets.papeis g on g.conta_id = a.conta_id and g.nome = 'Gestor'
where a.nome = 'Administrador' and u.papel_id = a.id;
update tickets.convites_equipe v set revogado_em = now()
from tickets.papeis a
where a.nome = 'Administrador' and v.papel_id = a.id and v.aceito_em is null and v.revogado_em is null;
update tickets.convites_equipe v set papel_id = g.id
from tickets.papeis a join tickets.papeis g on g.conta_id = a.conta_id and g.nome = 'Gestor'
where a.nome = 'Administrador' and v.papel_id = a.id;
delete from tickets.papeis where nome = 'Administrador';
