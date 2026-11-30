# Changelog

## [Não publicado]

- Etapa 3: motor de SLA e jobs.
  - Migration `20261130000600_motor_sla.sql`: funções `eh_feriado`, `eh_dia_util`, `calcular_vencimento`, `minutos_uteis_entre`, `somar_dias_uteis`, `politica_vigente`, `minutos_alerta`, `sla_iniciar`, `sla_pausar`, `sla_retomar`, `notificar`, `notificar_gestores` e `processar_sla`. `processar_sla` não é executável pela API; as outras são.
  - Migration `20261130000700_jobs_pg_cron.sql`: liga o `pg_cron` e agenda `tickets-processar-sla` a cada 1 minuto, como dono.
  - Job: alerta no percentual da política, marcação de vencido, lembrete e encerramento automático em "Aguardando cliente" (dias úteis), fechamento de "Resolvido" após `dias_reabertura` dias corridos. Notificações `sla_alerta`, `sla_vencido`, `lembrete_resposta` e `fechado_automaticamente` (só na plataforma; e-mail na etapa 5).
  - Testes pgTAP em `supabase/tests/database/02_motor_sla.test.sql` (23 testes, casos 1–9, 15 e 16 do escopo). Total: 35 testes em 2 arquivos.
  - Documentados `docs/sla.md`, `docs/ciclo-de-vida.md`, `docs/arquitetura.md` e `docs/como-rodar.md`. Decisão em `docs/decisoes/0004-motor-sla-no-postgres.md`.
  - > Divergência do planejado: `sla_inicio_em` é o início do trecho de contagem atual e `sla_minutos_consumidos` são os minutos úteis antes desse trecho. O escopo não define isso.
  - > A confirmar: "metade" do prazo de encerramento automático arredonda para baixo (mínimo 1 dia útil; 5 dias dão lembrete em 2). Deve arredondar para cima?
  - > A confirmar: não há alerta se o job `tickets-processar-sla` parar de rodar (escopo, seção 12).
  - > A confirmar: as transições manuais de status e o uso do SLA pela API ainda não estão implementados (etapa 4).

- Etapa 2: banco de dados e configuração.
  - Migrations `20261130000100` a `20261130000500` (base, contas e pessoas, configuração, chamados e RLS) no schema `tickets`. Removido `supabase/migrations/.gitkeep`.
  - 7 enums: `nivel_suporte`, `status_ticket`, `prioridade_ticket`, `perfil_usuario`, `tipo_mensagem`, `origem_ticket`, `tipo_evento`. `dia_semana`: 0 = domingo.
  - Schema `tickets` fora do PostgREST e papel `tickets_api`. RLS com a política `isolamento_conta` em todas as tabelas, via `app.conta_id`. Chaves estrangeiras compostas `(conta_id, x_id)`.
  - `ticket_eventos` imutável (gatilhos recusam `UPDATE`, `DELETE` e `TRUNCATE`).
  - `supabase/seed.sql` com dados locais: conta Grupo Silva, calendário seg–sex 9h–18h, feriados, filas N1/N2/N3, políticas de 24/48/72h com alerta em 80%, 8 categorias e configurações padrão. Só roda localmente.
  - Testes pgTAP em `supabase/tests/database/01_multiempresa.test.sql` (12 testes) e script `npm run test:db`.
  - Documentados `docs/modelo-de-dados.md`, `docs/arquitetura.md`, `docs/como-rodar.md` e `docs/permissoes.md`.
  - Decisão registrada em `docs/decisoes/0003-schema-tickets-e-rls.md`.
  - > Divergência do planejado: `contas.sso_segredo_id`, tabela `ticket_contadores`, colunas `sla_alerta_em` e `lembrete_enviado` em `tickets`, `ticket_id` e `enviado_por_id` em `ticket_anexos` (com `mensagem_id` opcional), `ticket_eventos` sem `atualizado_em`. Detalhes em `docs/modelo-de-dados.md`.
  - > A confirmar: Carnaval e Corpus Christi não estão cadastrados como feriado ([A DEFINIR]). Os seeds só rodam localmente, e o caminho para homologação está pendente.
  - > A confirmar: o `set local role tickets_api` e o `app.conta_id` ainda não estão no código da API (etapa 4).

- Etapa 1: estrutura do projeto com Supabase.
  - Supabase CLI 3.4.0 como devDependency; configuração em `supabase/config.jsonc` (função `api` com `verify_jwt: false`).
  - Edge Function única `api`, com roteador em `/api/v1`. Primeira rota: `GET /api/v1/saude`. Rota inexistente responde 404 no formato `{erro:{codigo,mensagem}}`. Helpers em `supabase/functions/_shared/http.ts`.
  - `supabase/migrations/` vazia e `supabase/seed.sql` só com comentário. Tabelas ficam para a etapa 2.
  - Scripts npm: `db:start`, `db:stop`, `db:status`, `db:reset`, `functions:serve`, `homolog:link`, `homolog:deploy` (os dois últimos via `scripts/homolog.mjs`).
  - Modelos de variáveis: `.env.example` e `supabase/functions/.env.example`. `.gitignore` ignora `.env` e `.env.*`, menos `.env.example`.
  - Documentados `docs/arquitetura.md` e `docs/como-rodar.md`.
  - Decisão registrada em `docs/decisoes/0002-stack-supabase.md`.
  - > Divergência do planejado: a API ainda não tem autenticação (prevista para a etapa 4) nem filtro por `conta_id`. Só existe a rota pública `/saude`.
  - Verificado localmente: `GET /api/v1/saude` responde 200, rotas inexistentes respondem 404 no formato padrão e `OPTIONS` responde 204.
  - > A confirmar: o projeto de homologação ainda não foi ligado.
- Estrutura inicial da documentação, com base na especificação de 27/11/2026.
