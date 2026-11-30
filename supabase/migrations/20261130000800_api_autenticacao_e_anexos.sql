-- Etapa 4 · Apoio à API: autenticação, criação de conta e bucket de anexos.

-- Antes de saber a conta, a API não enxerga nada (RLS). Estas duas funções rodam como dono
-- (security definer) e devolvem só o mínimo para autenticar.

-- Token da conta (servidor a servidor): recebe o hash SHA-256 (hex) e devolve a conta ativa.
create or replace function tickets.autenticar_token_conta(p_hash text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id from tickets.contas c where c.token_api_hash = p_hash and c.ativa
$$;

-- SSO: devolve a conta e o segredo HS256 (guardado no Vault) a partir do slug (claim iss do JWT).
create or replace function tickets.sso_da_conta(p_slug text)
returns table (conta_id uuid, segredo text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, s.decrypted_secret
  from tickets.contas c
  join vault.decrypted_secrets s on s.id = c.sso_segredo_id
  where c.slug = p_slug and c.ativa
$$;

revoke execute on function tickets.autenticar_token_conta(text) from public;
revoke execute on function tickets.sso_da_conta(text) from public;
grant execute on function tickets.autenticar_token_conta(text) to tickets_api;
grant execute on function tickets.sso_da_conta(text) to tickets_api;

-- Criação de conta (tarefa administrativa; NÃO é executável pela API).
-- Uso (SQL Editor do projeto, como postgres):
--   select tickets.criar_conta('Grupo Silva', 'grupo-silva', '<token>', '<segredo-sso>');
-- O token é guardado só como hash; o segredo do SSO vai para o Vault.
-- Cria também configurações padrão, calendário seg–sex 9h–18h, filas N1/N2/N3 e políticas 24/48/72h.
create or replace function tickets.criar_conta(
  p_nome text, p_slug text, p_token text, p_segredo_sso text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta uuid;
  v_cal   uuid;
begin
  if char_length(p_token) < 32 or char_length(p_segredo_sso) < 32 then
    raise exception 'token e segredo do SSO precisam ter pelo menos 32 caracteres';
  end if;

  insert into tickets.contas (nome, slug, token_api_hash, sso_segredo_id)
  values (p_nome, p_slug,
          encode(sha256(convert_to(p_token, 'UTF8')), 'hex'),
          vault.create_secret(p_segredo_sso, 'sso_' || p_slug, 'Segredo de SSO da conta ' || p_nome))
  returning id into v_conta;

  insert into tickets.configuracoes_conta (conta_id) values (v_conta);

  insert into tickets.calendarios (conta_id, nome, padrao)
  values (v_conta, 'Horário comercial', true) returning id into v_cal;
  insert into tickets.calendario_turnos (conta_id, calendario_id, dia_semana, inicio, fim)
  select v_conta, v_cal, d, '09:00', '18:00' from generate_series(1, 5) d;

  insert into tickets.filas (conta_id, nome, nivel) values
    (v_conta, 'N1 – Uso', 'N1'), (v_conta, 'N2 – Integrações', 'N2'), (v_conta, 'N3 – Engenharia', 'N3');

  insert into tickets.politicas_sla (conta_id, nivel, prazo_resolucao_min, alerta_percentual, calendario_id)
  values (v_conta, 'N1', 1440, 80, v_cal), (v_conta, 'N2', 2880, 80, v_cal), (v_conta, 'N3', 4320, 80, v_cal);

  return v_conta;
end
$$;
revoke execute on function tickets.criar_conta(text, text, text, text) from public, tickets_api;

-- Bucket privado de anexos. Sem políticas de acesso: só o servidor (chave de serviço) grava,
-- e o cliente baixa por URL assinada e expirável gerada pela API.
insert into storage.buckets (id, name, public, file_size_limit)
values ('ticket-anexos', 'ticket-anexos', false, 52428800)
on conflict (id) do nothing;
