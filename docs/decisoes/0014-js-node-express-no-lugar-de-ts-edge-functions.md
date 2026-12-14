# 0014 – JavaScript, Node e Express no lugar de TypeScript e Edge Functions

- Data: 2026-12-12
- Status: Aceita. Substitui, em parte, a decisão `0002-stack-supabase.md` (a API como Edge Function única, em Deno e TypeScript).

## Contexto

A API rodava como uma única Supabase Edge Function (Deno 2, TypeScript), e as telas e os testes eram em TypeScript. Em 12/12/2026 o dono do produto pediu para trocar a stack e facilitar a depuração local: rodar a API como um programa comum do Node, com ponto de parada no VS Code, sem `supabase functions serve` e sem o contêiner de Edge Runtime.

## Decisão

- **Linguagem.** Todo o código passa a ser JavaScript (módulos ESM). Saem os arquivos `.ts` e `.tsx`, o `deno.json` e o `tsconfig`. As telas viram `.jsx`.
- **API.** Um servidor Node 20.12 ou mais novo com Express 5, em `servidor/`.
  - `servidor/main.js` carrega `servidor/.env`, sobe o servidor (porta 3000 por padrão) e serve `web/dist` se a pasta existir.
  - `servidor/index.js` tem a lista de rotas e `criarApp()`. Os manipuladores continuam em `servidor/rotas/`.
  - A API continua versionada: `/api/v1`. URL local `http://127.0.0.1:3000/api/v1`. Em produção, `https://<seu-servidor>/api/v1`.
  - Os manipuladores seguem recebendo um `Request` padrão da web. Por isso as regras de negócio não mudaram.
- **Módulos compartilhados.** `supabase/functions/_shared` foi para `compartilhado/` (chatbot, métricas, distribuição, conhecimento, e-mail, anexos, mascaramento, permissões e `acesso.js`). A API, as telas e a demonstração continuam importando os mesmos arquivos.
- **Testes unitários.** Passam a ser `.js` (`tests/unit/*.test.js`, `npm run test:unit`).
- **Variáveis de ambiente.** Ficam em `servidor/.env` (modelo `servidor/.env.example`). Entraram `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `TICKETS_URL_TELAS`, `TICKETS_PROXY_CONFIAVEL` e `EMAIL_ENVIO_NODE_SEGUNDOS`, entre outras (lista em `docs/arquitetura.md`).
- **Scripts.** Entram `npm start`, `npm run dev` (`node --watch`) e `npm run debug` (`node --inspect`). O `.vscode/launch.json` tem as configurações "servidor" e "testes unitários". Saem `npm run functions:serve` e `npm run homolog:deploy`. Saiu também o bloco `functions.api` do `supabase/config.jsonc`.
- **O que continua no Supabase (nuvem).** Banco (PostgreSQL com o schema `tickets`, RLS e `tickets_api`), login (Supabase Auth, veja a decisão 0015), anexos (Storage, bucket `ticket-anexos`) e jobs (`pg_cron` e `pg_net`).

## Consequências

- Depurar a API fica simples: `npm run debug` ou o "Run and Debug" do VS Code, com ponto de parada em qualquer rota.
- O servidor precisa de uma hospedagem própria (Render, Railway, VPS ou parecido). Antes, o deploy era `supabase functions deploy`. Hoje o deploy é do servidor Node, e **ainda não foi definido onde ele roda**.
- O servidor guarda estado em memória (limite de tentativas por IP do login, veja a decisão 0015). Com mais de uma instância, cada uma conta sozinha.
- O `pg_cron` do Supabase precisa alcançar o servidor para chamar `POST /api/v1/interno/emails`. Quem roda o servidor no próprio computador não é alcançado: use `EMAIL_ENVIO_NODE_SEGUNDOS` para o próprio Node enviar a fila de e-mails.
- Sem TypeScript, o `npm --prefix web run typecheck` e a conferência de tipos do `web:build` deixaram de existir. Não há linter configurado. Erros de tipo agora aparecem só ao rodar.
- Os testes de API (`npm run test:api`) apontam para `http://127.0.0.1:3000/api/v1` e precisam do servidor no ar e de um banco com as migrations.
- O ambiente local do Supabase (`npm run db:start`, Docker) continua existindo para o banco. O projeto de homologação na nuvem foi criado depois, em 13/12/2026.
- > A confirmar: o formato de deploy do servidor e o provedor de hospedagem.
- > A confirmar: o resolvedor do Deno recusava o host local do banco com `_`, e por isso existia `TICKETS_DB_URL`. O Node não tem esse problema, mas `servidor/db.js` ainda lê `TICKETS_DB_URL` antes de `SUPABASE_DB_URL`. A variável não está no `.env.example`.
- As decisões anteriores e o CHANGELOG citam os caminhos antigos (`supabase/functions/api/rotas/X.ts`, `supabase/functions/_shared/X.ts`, telas `.tsx`). Leia como `servidor/rotas/X.js`, `compartilhado/X.js` e `.jsx`.
- **Estado de verificação:** os 71 testes unitários e os builds das telas passavam na época. Depois, em 13/12/2026, os testes rodaram contra banco real: pgTAP 87/87 (homologação e local) e testes de API 82/82 no local. Atualização de 13/12/2026, após o cadastro com CNPJ: `npm run test:unit` 86/86, `npm run test:api` 91/91 na API local e pgTAP passando no local e na nuvem.
- Princípios: nenhum quebrado. A API continua sendo o único caminho das telas (1), o código e o banco seguem isolados do Silva Connect (2) e `comConta` continua filtrando tudo por `conta_id` (3).
