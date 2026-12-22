-- Cargo Encarregado e Auditoria só nos contatos (pedido do usuário em 17/12/2026;
-- desenho: docs/superpowers/specs/2026-12-17-tramites-pm-encarregado-design.md).
-- Contato e chamado são lugares diferentes:
--   contatos: Project Manager, Auditoria, TI e Analista de CRM;
--   chamados: só o Encarregado (o cargo que se chamava "Responsável").
-- "Responsável" continua sendo só quem cuida de um chamado específico (tickets.responsavel_id).
-- Os gatilhos de quem_responde (20261219000100) seguem iguais: conferem o cargo só na troca do responsável e
-- na resposta ao cliente. Chamado que já está com alguém da Auditoria continua com essa pessoa até alguém
-- transferir; ela só não responde mais ao cliente.

update tickets.cargos set nome = 'Encarregado' where nome = 'Responsável';
update tickets.cargos set atende_chamados = false where nome = 'Auditoria';

create or replace function tickets.criar_cargos_padrao(p_conta uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into tickets.cargos (conta_id, nome, ordem, atende_contatos, atende_chamados) values
    (p_conta, 'Project Manager', 1, true, false),
    (p_conta, 'Auditoria', 2, true, false),
    (p_conta, 'TI', 3, true, false),
    (p_conta, 'Analista de CRM', 4, true, false),
    (p_conta, 'Encarregado', 5, false, true)
  on conflict (conta_id, nome) do update
    set atende_contatos = excluded.atende_contatos, atende_chamados = excluded.atende_chamados
$$;
revoke execute on function tickets.criar_cargos_padrao(uuid) from public;

comment on table tickets.cargos is 'Cargos fixos da conta: o que a pessoa responde. Contatos: Project Manager, Auditoria, TI e Analista de CRM. Chamados: Encarregado. Criados por tickets.criar_cargos_padrao; a API só lê.';
