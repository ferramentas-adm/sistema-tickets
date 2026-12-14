# 0002 – Stack com Supabase e função única de API

- Data: 2026-11-27
- Status: Aceita. Em parte substituída por `0014-js-node-express-no-lugar-de-ts-edge-functions.md` (a API deixou de ser Edge Function em Deno e TypeScript e virou servidor Express em JavaScript). Banco, Storage e `pg_cron` no Supabase continuam valendo.

## Contexto

A etapa 1 do plano (seção 16 do escopo) pede a definição da stack, do banco e do armazenamento. A decisão pendente nº 8 do escopo (stack, banco, storage, serviço de e-mail) estava aberta.

## Decisão

- Stack: Supabase, com PostgreSQL, Edge Functions (Deno e TypeScript), Storage e `pg_cron`.
- Uma única Edge Function `api`, com roteador interno em `/api/v1`, em vez de uma função por endpoint. Isso dá um ponto de entrada único e versionado, e um middleware único de autenticação e `conta_id`.
- A função `api` roda com `verify_jwt: false`. A autenticação será da própria API (token da conta e SSO), na etapa 4.
- O Supabase CLI é dependência npm (`devDependencies`), com a versão fixada no repositório (3.4.0). Todos usam `npx supabase`.
- A configuração do CLI 3 fica em `supabase/config.jsonc` (JSONC, não `config.toml`).

A decisão nº 8 fica parcialmente fechada. Continuam [A DEFINIR]: o serviço de e-mail transacional e o framework do front-end.

## Pendente (não decidido)

- Schema próprio (`tickets`): decidido na etapa 2. Veja `docs/decisoes/0003-schema-tickets-e-rls.md`.

## Consequências

- Um só deploy publica toda a API, e a autenticação e o filtro por `conta_id` ficam num lugar só.
- Toda a API depende do mesmo processo: um erro grave no roteador afeta todas as rotas.
- Até a etapa 4 a API não tem autenticação. Só a rota pública `/saude` existe.
- Quem desenvolve precisa de Docker Desktop para rodar o Supabase local.
- A versão do CLI não muda sem alteração no `package.json`.
