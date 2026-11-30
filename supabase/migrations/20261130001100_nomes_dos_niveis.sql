-- Nomenclatura dos níveis (pedido do Felipe em 30/11/2026): nas telas, e-mails e documentação
-- N1 = Básico, N2 = Intermediário, N3 = Avançado. Por dentro (enum nivel_suporte e API) continua N1/N2/N3.

-- Filas criadas com os nomes padrão antigos passam a usar os novos.
update tickets.filas set nome = 'Básico'        where nivel = 'N1' and nome = 'N1 – Uso';
update tickets.filas set nome = 'Intermediário' where nivel = 'N2' and nome = 'N2 – Integrações';
update tickets.filas set nome = 'Avançado'      where nivel = 'N3' and nome = 'N3 – Engenharia';

-- Nome do nível para textos gerados pelo banco.
create or replace function tickets.nome_nivel(p_nivel tickets.nivel_suporte)
returns text
language sql
immutable
as $$
  select case p_nivel when 'N1' then 'Básico' when 'N2' then 'Intermediário' else 'Avançado' end
$$;
grant execute on function tickets.nome_nivel(tickets.nivel_suporte) to tickets_api;

-- Contas novas já nascem com as filas Básico, Intermediário e Avançado.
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
    (v_conta, 'Básico', 'N1'), (v_conta, 'Intermediário', 'N2'), (v_conta, 'Avançado', 'N3');

  insert into tickets.politicas_sla (conta_id, nivel, prazo_resolucao_min, alerta_percentual, calendario_id)
  values (v_conta, 'N1', 1440, 80, v_cal), (v_conta, 'N2', 2880, 80, v_cal), (v_conta, 'N3', 4320, 80, v_cal);

  return v_conta;
end
$$;
revoke execute on function tickets.criar_conta(text, text, text, text) from public, tickets_api;
