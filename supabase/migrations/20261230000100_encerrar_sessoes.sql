-- Sessão que termina de verdade: "Sair" e troca de senha passam a valer no servidor.
-- Antes, o token copiado de alguém seguia valendo (e se renovando) depois de a pessoa sair ou trocar a senha.
-- Só colunas e funções novas; nenhum dado muda. O servidor funciona com ou sem esta migration.

alter table tickets.usuarios
  add column sessoes_desde timestamptz,
  add column sessoes_encerradas uuid[] not null default '{}';
alter table tickets.gestores_produto
  add column sessoes_desde timestamptz,
  add column sessoes_encerradas uuid[] not null default '{}';
comment on column tickets.usuarios.sessoes_desde is 'Sessões emitidas antes disto não valem mais (troca de senha).';
comment on column tickets.usuarios.sessoes_encerradas is 'Ids das últimas 50 sessões encerradas pelo Sair. Cada sessão dura no máximo 13 horas.';

-- Sair: encerra uma sessão da pessoa, em todas as empresas dela (trocar de empresa mantém a mesma sessão).
create function tickets.encerrar_sessao(p_pessoa uuid, p_sessao uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update tickets.usuarios u
  set sessoes_encerradas = (array_prepend(p_sessao, u.sessoes_encerradas))[1:50]
  where (u.id = p_pessoa or u.auth_id = (select x.auth_id from tickets.usuarios x where x.id = p_pessoa))
    and p_sessao <> all (u.sessoes_encerradas);
  update tickets.gestores_produto g
  set sessoes_encerradas = (array_prepend(p_sessao, g.sessoes_encerradas))[1:50]
  where g.id = p_pessoa and p_sessao <> all (g.sessoes_encerradas);
$$;

-- Troca de senha: encerra todas as sessões abertas da pessoa.
create function tickets.encerrar_sessoes_da_identidade(p_auth uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update tickets.usuarios set sessoes_desde = now() where auth_id = p_auth;
  update tickets.gestores_produto set sessoes_desde = now() where auth_id = p_auth;
$$;

-- A API não lê gestores_produto direto (decisão 0018).
create function tickets.sessoes_do_gestor(p_id uuid)
returns table (sessoes_desde timestamptz, sessoes_encerradas uuid[])
language sql
stable
security definer
set search_path = ''
as $$
  select g.sessoes_desde, g.sessoes_encerradas from tickets.gestores_produto g where g.id = p_id
$$;

revoke execute on function tickets.encerrar_sessao(uuid, uuid) from public;
revoke execute on function tickets.encerrar_sessoes_da_identidade(uuid) from public;
revoke execute on function tickets.sessoes_do_gestor(uuid) from public;
grant execute on function tickets.encerrar_sessao(uuid, uuid) to tickets_api;
grant execute on function tickets.encerrar_sessoes_da_identidade(uuid) to tickets_api;
grant execute on function tickets.sessoes_do_gestor(uuid) to tickets_api;
