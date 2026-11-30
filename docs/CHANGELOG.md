# Changelog

## [Não publicado]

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
