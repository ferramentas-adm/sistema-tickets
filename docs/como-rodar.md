# Como rodar

## Requisitos

- Node.js LTS (inclui o npm), versão 20.12 ou mais nova (o script `homolog.mjs` usa `process.loadEnvFile`).
- Docker Desktop, necessário para `supabase start`. No Windows, o Docker precisa do WSL2 (`wsl --install`, como administrador, e reiniciar o computador).
- Git.

Sistema operacional de referência: Windows. O Supabase CLI não precisa de instalação global.

## Instalação

```
git clone <endereço do repositório>
cd sistema-tickets
npm install
```

O `npm install` instala o Supabase CLI 3.4.0 (`devDependencies`). Use sempre `npx supabase ...` ou os scripts `npm run`.

## Variáveis de ambiente

Há dois modelos. Copie cada um e preencha. Os arquivos `.env` nunca vão para o Git (o `.gitignore` ignora `.env` e `.env.*`, menos `.env.example`).

1. `.env.example` para `.env` na raiz. Lido pelo CLI e por `scripts/homolog.mjs`:
   - `SUPABASE_PROJECT_REF_HOMOLOG`: Reference ID do projeto de homologação.
   - `SUPABASE_ACCESS_TOKEN`: token pessoal de acesso. Opcional, se você rodar `npx supabase login`.
   - `SUPABASE_DB_PASSWORD`: senha do banco de homologação, usada pelo `link`.
2. `supabase/functions/.env.example` para `supabase/functions/.env`. Segredos das functions, lidos por `supabase functions serve`. Hoje a API não usa nenhum segredo. As variáveis `SUPABASE_*` são injetadas pelo Supabase.

Em homologação, os segredos das functions são enviados com `npx supabase secrets set NOME=valor --project-ref <ref>`.

## Rodando localmente

1. Abra o Docker Desktop. Não é preciso entrar na conta do Docker: as imagens do Supabase são públicas.
2. Suba o Supabase local (na primeira vez ele baixa as imagens e demora alguns minutos):
   ```
   npm run db:start
   ```
   O `db:start` já serve as Edge Functions. O aviso "Skipping migration .gitkeep" é esperado.
3. Teste a saúde da API:
   ```
   curl http://127.0.0.1:54321/functions/v1/api/v1/saude
   ```
   Resposta esperada: `{"status":"ok","versao":"v1"}`.

Portas locais (padrão do `config.jsonc`): API 54321, banco 54322, Studio 54323, e-mail de teste 54324.

Scripts disponíveis:

| Script | O que faz |
| --- | --- |
| `npm run db:start` | Sobe o Supabase local (`supabase start`) |
| `npm run db:stop` | Para o Supabase local |
| `npm run db:status` | Mostra o estado e as URLs locais |
| `npm run db:reset` | Recria o banco local, aplica as migrations e o `seed.sql` |
| `npm run functions:serve` | Serve as Edge Functions em primeiro plano, com os logs no terminal (opcional: o `db:start` já as serve) |
| `npm run homolog:link` | Liga o repositório ao projeto de homologação |
| `npm run homolog:deploy` | Publica a função `api` em homologação |

## Banco e migrations

- As migrations ficam em `supabase/migrations/`. A pasta está vazia: as tabelas entram na etapa 2.
- `supabase/seed.sql` só tem um comentário.
- `npm run db:reset` aplica as migrations e o seed no banco local.

## Testes

Ainda não há testes automatizados.

## Deploy em homologação

O projeto de homologação no Supabase ainda não foi ligado a este repositório. A ligação é feita por quem for publicar, com as próprias credenciais:

1. No painel do Supabase, abra o projeto de homologação. Copie o Reference ID (Project Settings > General).
2. Crie um token pessoal (Account > Access Tokens), ou rode `npx supabase login`.
3. Preencha o `.env` com `SUPABASE_PROJECT_REF_HOMOLOG`, `SUPABASE_ACCESS_TOKEN` (se usar token) e `SUPABASE_DB_PASSWORD`.
4. Ligue o projeto:
   ```
   npm run homolog:link
   ```
5. Publique a API:
   ```
   npm run homolog:deploy
   ```
   O script roda `supabase functions deploy api --project-ref <ref>`. Ele para com erro se `SUPABASE_PROJECT_REF_HOMOLOG` faltar.
6. Teste: `https://<ref>.supabase.co/functions/v1/api/v1/saude`.

Nunca coloque token, senha ou Reference ID real em documentos ou no Git.

> A confirmar: o script `homolog:deploy` ainda não envia migrations para a nuvem. Hoje não há migrations. Como elas serão publicadas fica para a etapa 2.

## Deploy em produção

[A DEFINIR]
