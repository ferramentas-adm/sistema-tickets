-- CNPJ pedido ao cliente no aceite do convite (decisão 0025, que muda a 0018).
-- 1. O convite de cliente pode sair só com o e-mail: a empresa cliente nasce no aceite, com o CNPJ que a pessoa informa.
-- 2. A empresa guarda quando o primeiro convite dela foi aceito e quando o Operador abriu a ficha (etiqueta "Novo").
-- 3. A pessoa do cliente guarda o telefone e o cargo que informou no aceite.

-- ---------------------------------------------------------------- convite de cliente sem empresa

alter table tickets.convites_equipe add column tipo text;
update tickets.convites_equipe set tipo = case when papel_id is null then 'cliente' else 'equipe' end;

-- Quem grava sem dizer o tipo continua como antes: com empresa cliente é de cliente, senão é de equipe. O convite
-- de cliente sem empresa precisa dizer tipo = 'cliente', para um convite de equipe sem papel continuar recusado.
create function tickets.convite_definir_tipo() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.tipo := coalesce(new.tipo, case when new.empresa_cliente_id is not null and new.papel_id is null then 'cliente' else 'equipe' end);
  return new;
end
$$;
create trigger convites_equipe_tipo before insert on tickets.convites_equipe
  for each row execute function tickets.convite_definir_tipo();

alter table tickets.convites_equipe
  alter column tipo set not null,
  drop constraint convites_equipe_tipo,
  add constraint convites_equipe_tipo check (
    (tipo = 'equipe' and papel_id is not null and empresa_cliente_id is null)
    or (tipo = 'cliente' and papel_id is null));
comment on column tickets.convites_equipe.tipo is
  'equipe (tem papel) ou cliente. O convite de cliente sem empresa_cliente_id pede o CNPJ no aceite, e a empresa criada fica gravada aqui.';

-- Muda as colunas devolvidas: precisa recriar.
drop function tickets.convite_por_hash(text);
create function tickets.convite_por_hash(p_hash text)
returns table (convite_id uuid, conta_id uuid, conta_nome text, email text, nome text, papel text, tipo text,
               empresa_cliente_id uuid, empresa_nome text, expira_em timestamptz, aceito boolean, revogado boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select v.id, c.id, c.nome, v.email, v.nome, p.nome, v.tipo, e.id, e.nome, v.expira_em,
         v.aceito_em is not null, v.revogado_em is not null
  from tickets.convites_equipe v
  join tickets.contas c on c.id = v.conta_id and c.ativa
  left join tickets.papeis p on p.id = v.papel_id
  left join tickets.empresas_clientes e on e.id = v.empresa_cliente_id
  where v.token_hash = p_hash and (v.empresa_cliente_id is null or e.ativa)
$$;
revoke execute on function tickets.convite_por_hash(text) from public;
grant execute on function tickets.convite_por_hash(text) to tickets_api;

-- ---------------------------------------------------------------- empresa "Nova"

alter table tickets.empresas_clientes
  add column convite_aceito_em timestamptz,
  add column ficha_vista_em timestamptz;
comment on column tickets.empresas_clientes.convite_aceito_em is 'Quando a primeira pessoa da empresa aceitou o convite.';
comment on column tickets.empresas_clientes.ficha_vista_em is 'Quando o Operador abriu a ficha depois do aceite (tira a etiqueta "Novo").';

-- Quem já aceitou antes desta migration não é novo: entra como visto.
update tickets.empresas_clientes e set convite_aceito_em = x.em, ficha_vista_em = now()
from (select empresa_cliente_id, min(aceito_em) as em from tickets.convites_equipe
      where empresa_cliente_id is not null and aceito_em is not null group by 1) x
where x.empresa_cliente_id = e.id;

create function tickets.convite_marcar_empresa() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update tickets.empresas_clientes set convite_aceito_em = new.aceito_em
  where conta_id = new.conta_id and id = new.empresa_cliente_id and convite_aceito_em is null;
  return new;
end
$$;
create trigger convites_equipe_marcar_empresa after update on tickets.convites_equipe
  for each row when (new.empresa_cliente_id is not null and old.aceito_em is null and new.aceito_em is not null)
  execute function tickets.convite_marcar_empresa();

-- ---------------------------------------------------------------- o que a pessoa do cliente informou

alter table tickets.usuarios
  add column telefone text check (char_length(telefone) <= 40),
  add column cargo_na_empresa text check (char_length(cargo_na_empresa) <= 120);
comment on column tickets.usuarios.telefone is 'Telefone ou WhatsApp que o cliente informou ao aceitar o convite.';
comment on column tickets.usuarios.cargo_na_empresa is 'Cargo da pessoa na empresa cliente, em texto livre. Não é o cargo da equipe (tickets.cargos).';
