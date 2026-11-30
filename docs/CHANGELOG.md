# Changelog

## [Não publicado]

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
