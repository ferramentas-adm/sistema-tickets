-- Quem responde contatos e quem responde chamados (decisão: docs/decisoes/0021-quem-responde-contatos-e-chamados.md,
-- 17/12/2026). O cargo diz em qual dos dois a pessoa responde ao cliente:
--   Project Manager, TI e Analista de CRM: só contatos;
--   Auditoria: contatos e chamados;
--   Responsável (cargo novo): só chamados.
-- O banco também confere: só quem tem cargo de chamados vira responsável ou responde ao cliente num chamado.
-- A API confere antes e devolve a mensagem certa; os gatilhos são a última barreira.

alter table tickets.cargos
  add column atende_contatos boolean not null default false,
  add column atende_chamados boolean not null default false;
comment on column tickets.cargos.atende_contatos is 'Quem tem este cargo responde aos contatos.';
comment on column tickets.cargos.atende_chamados is 'Quem tem este cargo responde aos chamados e pode ser o responsável por eles.';

create or replace function tickets.criar_cargos_padrao(p_conta uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into tickets.cargos (conta_id, nome, ordem, atende_contatos, atende_chamados) values
    (p_conta, 'Project Manager', 1, true, false),
    (p_conta, 'Auditoria', 2, true, true),
    (p_conta, 'TI', 3, true, false),
    (p_conta, 'Analista de CRM', 4, true, false),
    (p_conta, 'Responsável', 5, false, true)
  on conflict (conta_id, nome) do update
    set atende_contatos = excluded.atende_contatos, atende_chamados = excluded.atende_chamados
$$;
select tickets.criar_cargos_padrao(id) from tickets.contas;

-- A pessoa responde chamados? Alguém ativo da equipe com um cargo de chamados.
create function tickets.responde_chamados(p_usuario uuid) returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from tickets.usuarios u
    join tickets.usuario_cargos uc on uc.usuario_id = u.id
    join tickets.cargos g on g.id = uc.cargo_id
    where u.id = p_usuario and u.ativo and u.perfil <> 'cliente' and g.ativo and g.atende_chamados)
$$;
grant execute on function tickets.responde_chamados(uuid) to tickets_api;

-- Só na troca: o chamado que já tinha responsável sem o cargo continua com ele até o Operador passar adiante.
create function tickets.exigir_responsavel_de_chamado() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not tickets.responde_chamados(new.responsavel_id) then
    raise exception 'o responsável precisa ter um cargo que responde chamados' using errcode = '23514';
  end if;
  return new;
end
$$;
create trigger tickets_responsavel_com_cargo_novo before insert on tickets.tickets
  for each row when (new.responsavel_id is not null) execute function tickets.exigir_responsavel_de_chamado();
create trigger tickets_responsavel_com_cargo before update of responsavel_id on tickets.tickets
  for each row when (new.responsavel_id is not null and new.responsavel_id is distinct from old.responsavel_id)
  execute function tickets.exigir_responsavel_de_chamado();

-- Resposta ao cliente. Nota interna, mensagem do cliente e mensagem do sistema (sem autor) ficam de fora.
create function tickets.exigir_cargo_na_resposta() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from tickets.usuarios u where u.id = new.autor_id and u.perfil <> 'cliente')
     and not tickets.responde_chamados(new.autor_id) then
    raise exception 'só quem tem cargo de chamados responde ao cliente' using errcode = '23514';
  end if;
  return new;
end
$$;
create trigger ticket_mensagens_cargo before insert on tickets.ticket_mensagens
  for each row when (new.tipo = 'publica' and new.autor_id is not null) execute function tickets.exigir_cargo_na_resposta();
