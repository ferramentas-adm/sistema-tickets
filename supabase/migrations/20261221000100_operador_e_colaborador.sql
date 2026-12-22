-- Só dois papéis na equipe (decisão 0022, pedido do usuário em 18/12/2026): o Operador (papel "Dono"),
-- que faz a gestão, e o Colaborador (papel "Atendente"), com os cargos que dizem o que ele responde.
-- Saem os papéis Gestor e Supervisor e os papéis criados pela conta: quem tinha um deles vira Colaborador.
-- O gestor do produto (tickets.gestores_produto, painel da plataforma) é outra coisa e não muda.
--
-- O perfil "gestor" do enum tickets.perfil_usuario continua existindo como valor técnico: é o perfil de
-- quem administra a conta, e agora só o Operador o tem. O perfil passa a ser calculado pelo papel.

-- ---------------------------------------------------------------- papéis padrão e papel de quem chega

create or replace function tickets.criar_papeis_padrao(p_conta uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into tickets.papeis (conta_id, nome, descricao, sistema, permissoes) values
    (p_conta, 'Dono', 'Operador da empresa: faz a gestão. Tudo, inclusive convidar a equipe e os clientes e transferir o papel.', true,
      array['chamados.ver_todos', 'chamados.atender', 'chamados.encerrar', 'chat.atender', 'chat.supervisionar',
        'clientes.ver', 'clientes.editar', 'satisfacao.ver', 'chatbot.editar', 'relatorios.ver', 'relatorios.exportar',
        'artigos.editar', 'admin.equipe', 'admin.estrutura', 'admin.conta', 'admin.logs', 'documentos.ver', 'documentos.gerenciar']),
    (p_conta, 'Atendente', 'Colaborador: o cargo diz se responde contatos, chamados ou os dois.', true,
      array['chamados.atender', 'chat.atender', 'clientes.ver'])
  on conflict (conta_id, nome) do nothing;
  update tickets.usuarios set papel_id = (select id from tickets.papeis where conta_id = p_conta and nome = 'Atendente')
  where conta_id = p_conta and perfil <> 'cliente' and papel_id is null;
end
$$;
revoke execute on function tickets.criar_papeis_padrao(uuid) from public;

-- Quem entra na equipe sem papel (SSO, sincronização) é sempre Colaborador, mesmo que a origem diga "gestor":
-- o papel de Operador só vem do convite do painel da plataforma ou da transferência.
create or replace function tickets.papel_padrao_usuario() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_papel text;
begin
  if new.perfil = 'cliente' then
    return new;
  end if;
  if new.papel_id is null then
    select id into new.papel_id from tickets.papeis where conta_id = new.conta_id and nome = 'Atendente';
  end if;
  select nome into v_papel from tickets.papeis where conta_id = new.conta_id and id = new.papel_id;
  new.perfil := case when v_papel = 'Dono' then 'gestor' else 'atendente' end;
  return new;
end $$;
drop trigger usuarios_papel_padrao on tickets.usuarios;
create trigger usuarios_papel_padrao before insert or update of papel_id, perfil on tickets.usuarios
  for each row execute function tickets.papel_padrao_usuario();

-- ---------------------------------------------------------------- contas que já existem

select tickets.criar_papeis_padrao(id) from tickets.contas;

update tickets.papeis p set descricao = d.descricao
from (values
  ('Dono', 'Operador da empresa: faz a gestão. Tudo, inclusive convidar a equipe e os clientes e transferir o papel.'),
  ('Atendente', 'Colaborador: o cargo diz se responde contatos, chamados ou os dois.')) d (nome, descricao)
where p.nome = d.nome;

-- Administração é só do Operador.
update tickets.papeis
set permissoes = array(select x from unnest(permissoes) x where x not like 'admin.%')
where nome = 'Atendente' and permissoes && array['admin.equipe', 'admin.estrutura', 'admin.conta', 'admin.logs'];

-- Quem tinha outro papel vira Colaborador, com os cargos que já tem (o gatilho acerta o perfil).
update tickets.usuarios u set papel_id = a.id
from tickets.papeis p join tickets.papeis a on a.conta_id = p.conta_id and a.nome = 'Atendente'
where u.papel_id = p.id and p.nome not in ('Dono', 'Atendente');

-- Perfil de acordo com o papel em todas as linhas da equipe.
update tickets.usuarios u set perfil = u.perfil
from tickets.papeis p
where p.id = u.papel_id and u.perfil <> 'cliente' and (u.perfil = 'gestor') <> (p.nome = 'Dono');

-- Convite pendente para um papel que sai é revogado (o Operador convida de novo). Os encerrados passam a
-- apontar para o Colaborador: a chave estrangeira não deixa apagar o papel com referências.
update tickets.convites_equipe v set revogado_em = now()
from tickets.papeis p
where v.papel_id = p.id and p.nome not in ('Dono', 'Atendente') and v.aceito_em is null and v.revogado_em is null;
update tickets.convites_equipe v set papel_id = a.id
from tickets.papeis p join tickets.papeis a on a.conta_id = p.conta_id and a.nome = 'Atendente'
where v.papel_id = p.id and p.nome not in ('Dono', 'Atendente');

delete from tickets.papeis where nome not in ('Dono', 'Atendente');

-- ---------------------------------------------------------------- o banco garante

alter table tickets.papeis
  add constraint papeis_operador_ou_colaborador check (nome in ('Dono', 'Atendente')),
  add constraint papeis_gestao_so_do_operador check (
    nome = 'Dono' or not (permissoes && array['admin.equipe', 'admin.estrutura', 'admin.conta', 'admin.logs']));

-- A API não cria nem apaga papel: só muda as permissões do Colaborador.
revoke insert, delete on tickets.papeis from tickets_api;
