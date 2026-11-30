-- Seeds do ambiente LOCAL (rodam no `supabase db reset`). Não rodam em homologação/produção.
-- Valores [A DEFINIR] usam o padrão sugerido no escopo (seção 18).
-- Ids fixos para facilitar testes locais.

-- Conta Grupo Silva
-- Token e segredo de SSO abaixo são valores de TESTE, só para o ambiente local.
insert into tickets.contas (id, nome, slug, token_api_hash, sso_segredo_id)
values (
  '00000000-0000-4000-8000-000000000001',
  'Grupo Silva',
  'grupo-silva',
  encode(sha256(convert_to('tk_local_teste_grupo_silva', 'UTF8')), 'hex'),
  vault.create_secret('sso_local_teste_grupo_silva_0123456789abcdef', 'sso_grupo_silva_local',
                      'Segredo de SSO local (teste) da conta Grupo Silva')
);

insert into tickets.configuracoes_conta (conta_id)
values ('00000000-0000-4000-8000-000000000001');

-- Link do chamado nos e-mails (local: exemplo fictício).
update tickets.configuracoes_conta
set url_chamado_modelo = 'http://localhost:3000/suporte/chamados/{id}'
where conta_id = '00000000-0000-4000-8000-000000000001';

-- Disparo dos e-mails pelo pg_cron (só local): URL da API vista de dentro do Docker e
-- segredo de TESTE, que precisa ser igual a TICKETS_CRON_SEGREDO em supabase/functions/.env.
select vault.create_secret('http://kong:8000/functions/v1/api', 'tickets_api_url', 'URL da API (local)');
select vault.create_secret('cron_local_teste_0123456789abcdef0123', 'tickets_cron_segredo', 'Segredo do cron (local, teste)');

-- Segunda conta (só local), para os testes de isolamento entre contas da API.
select tickets.criar_conta('Conta de Teste', 'conta-teste',
                           'tk_local_teste_outra_conta_0123456789abcdef',
                           'sso_local_teste_outra_conta_0123456789abcdef');

-- Calendário padrão: seg–sex 9h–18h (decisão pendente 3)
insert into tickets.calendarios (id, conta_id, nome, fuso, padrao)
values ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-000000000001',
        'Horário comercial', 'America/Sao_Paulo', true);

insert into tickets.calendario_turnos (conta_id, calendario_id, dia_semana, inicio, fim)
select '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000c1', d, '09:00', '18:00'
from generate_series(1, 5) as d;

-- Feriados nacionais. Fixos: recorrentes. Sexta-feira Santa muda de data a cada ano.
-- Carnaval e Corpus Christi são ponto facultativo: não cadastrados ([A DEFINIR]).
insert into tickets.feriados (conta_id, calendario_id, data, descricao, recorrente_anual)
select '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000c1', d::date, n, r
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
  ('2026-04-03', 'Sexta-feira Santa', false),
  ('2027-03-26', 'Sexta-feira Santa', false)
) as f (d, n, r);

-- Filas: uma por nível no MVP. Nomes nas telas: Básico (N1), Intermediário (N2), Avançado (N3).
insert into tickets.filas (id, conta_id, nome, nivel) values
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-000000000001', 'Básico', 'N1'),
  ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-4000-8000-000000000001', 'Intermediário', 'N2'),
  ('00000000-0000-4000-8000-0000000000f3', '00000000-0000-4000-8000-000000000001', 'Avançado', 'N3');

-- Políticas de SLA: 24/48/72 horas úteis, alerta em 80% (decisões pendentes 1 e 4)
insert into tickets.politicas_sla (conta_id, nivel, prazo_resolucao_min, alerta_percentual, calendario_id)
select '00000000-0000-4000-8000-000000000001', n::tickets.nivel_suporte, m, 80, '00000000-0000-4000-8000-0000000000c1'
from (values ('N1', 24 * 60), ('N2', 48 * 60), ('N3', 72 * 60)) as p (n, m);

-- Categorias iniciais (seção 14, decisão pendente 11). Campos extras não obrigatórios até definir.
insert into tickets.categorias (conta_id, nome, nivel_padrao, fila_padrao_id, campos_extras_schema, ordem)
select '00000000-0000-4000-8000-000000000001', nome, nivel::tickets.nivel_suporte,
       case nivel when 'N1' then '00000000-0000-4000-8000-0000000000f1'::uuid
                  when 'N2' then '00000000-0000-4000-8000-0000000000f2'::uuid
                  else '00000000-0000-4000-8000-0000000000f3'::uuid end,
       campos::jsonb, ordem
from (values
  (1, 'Acesso ao Silva Connect', 'N1',
      '[{"chave":"email_usado","rotulo":"E-mail usado","tipo":"texto","obrigatorio":false}]'),
  (2, 'Dúvida de uso da plataforma', 'N1', '[]'),
  (3, 'Relatórios e acompanhamento', 'N1',
      '[{"chave":"periodo","rotulo":"Período","tipo":"texto","obrigatorio":false}]'),
  (4, 'WhatsApp comercial', 'N2',
      '[{"chave":"numero_whatsapp","rotulo":"Número (mascarado)","tipo":"texto","obrigatorio":false}]'),
  (5, 'Integração de agenda/CRM', 'N2',
      '[{"chave":"sistema","rotulo":"Sistema","tipo":"texto","obrigatorio":false}]'),
  (6, 'IA de SDR', 'N2',
      '[{"chave":"numero_conectado","rotulo":"Número conectado","tipo":"texto","obrigatorio":false}]'),
  (7, 'Erro ou instabilidade da plataforma', 'N3',
      '[{"chave":"tela","rotulo":"Tela","tipo":"texto","obrigatorio":false},{"chave":"horario","rotulo":"Horário","tipo":"texto","obrigatorio":false}]'),
  (8, 'Outros', 'N1', '[]')
) as c (ordem, nome, nivel, campos);
