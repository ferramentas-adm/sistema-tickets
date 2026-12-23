-- Convite que voltou: o provedor avisa (email.bounced ou email.suppressed) e o convite guarda quando e por quê.
-- As telas do Operador mostram "E-mail voltou" no convite pendente.

alter table tickets.convites_equipe
  add column email_devolvido_em timestamptz,
  add column email_devolvido_motivo text,
  add constraint convites_equipe_devolvido check (
    (email_devolvido_em is null) = (email_devolvido_motivo is null)
    and (email_devolvido_motivo is null or email_devolvido_motivo in ('recusado', 'caixa_cheia', 'bloqueado')));
comment on column tickets.convites_equipe.email_devolvido_em is 'Quando o provedor avisou que o e-mail deste convite não foi entregue.';

-- O webhook não tem conta na sessão: esta função é a única passagem (como chamado_do_email_token). Só marca o convite
-- pendente, e só se o destinatário do aviso é o do convite. O primeiro aviso vale; o repetido não muda nada.
create function tickets.registrar_convite_devolvido(p_convite uuid, p_emails text[], p_motivo text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update tickets.convites_equipe
  set email_devolvido_em = now(), email_devolvido_motivo = p_motivo
  where id = p_convite and email = any (p_emails)
    and aceito_em is null and revogado_em is null and email_devolvido_em is null;
  return found;
end
$$;
revoke execute on function tickets.registrar_convite_devolvido(uuid, text[], text) from public;
grant execute on function tickets.registrar_convite_devolvido(uuid, text[], text) to tickets_api;
