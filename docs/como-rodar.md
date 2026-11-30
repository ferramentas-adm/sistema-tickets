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
   O `db:start` já serve as Edge Functions e aplica as migrations.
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
| `npm run test:db` | Roda os testes do banco (pgTAP) com `supabase test db` |
| `npm run functions:serve` | Serve as Edge Functions em primeiro plano, com os logs no terminal (opcional: o `db:start` já as serve) |
| `npm run homolog:link` | Liga o repositório ao projeto de homologação |
| `npm run homolog:deploy` | Publica a função `api` em homologação |

## Banco e migrations

- As migrations ficam em `supabase/migrations/`, em ordem: `base`, `contas_e_pessoas`, `configuracao`, `tickets`, `rls`, `motor_sla` e `jobs_pg_cron`. A última agenda o job de SLA no `pg_cron` (a cada minuto), que passa a rodar assim que o banco local sobe.
- `npm run db:reset` recria o banco local, aplica as migrations e roda o `supabase/seed.sql`.
- Os seeds só rodam localmente. Em homologação e produção não rodam.

### Dados de seed locais

O `seed.sql` cria:

- Conta Grupo Silva (`slug` `grupo-silva`).
- Calendário "Horário comercial", segunda a sexta, 9h às 18h.
- 9 feriados nacionais recorrentes e a Sexta-feira Santa de 2026 e 2027. Carnaval e Corpus Christi não estão cadastrados (> A confirmar: [A DEFINIR]).
- Filas N1, N2 e N3.
- Políticas de SLA de 24, 48 e 72 horas, com alerta em 80%.
- As 8 categorias iniciais. Campos extras todos não obrigatórios. Artigos sugeridos vazios.
- Configurações padrão: 5 dias para encerramento automático, 7 para reabertura, anexo de até 20 MB.

O token da conta e o segredo do SSO do seed são valores de teste. Estão no `seed.sql` e servem só para o ambiente local. Nunca use esses valores fora dele.

O seed não cria empresas clientes nem usuários.

## Testes

Testes do banco, com pgTAP, em `supabase/tests/database/`. Com o Supabase local rodando:

```
npm run test:db
```

O script roda `supabase test db`. Hoje são 35 testes em 2 arquivos. Cada arquivo roda dentro de uma transação que é desfeita no fim.

`01_multiempresa.test.sql` (12 testes) confere:

- Referência entre contas é recusada (chave estrangeira composta).
- Usuário cliente sem empresa é recusado.
- Isolamento de leitura, gravação e alteração entre contas.
- Numeração dos chamados: 1 e 2 na conta A, 1 na conta B.
- Eventos imutáveis (nem a API nem o dono alteram ou apagam).

`02_motor_sla.test.sql` (23 testes) cobre os casos 1 a 9, 15 e 16 da seção 15 do escopo:

- Vencimento em horas úteis: fim de semana, feriado e pausa de almoço. Exemplo: N1 aberto na sexta 16h vence na quarta 13h.
- Pausa e retomada em "Aguardando cliente".
- Escalação e reabertura, com o evento `sla_recalculado`.
- Alerta e vencimento pelo job, sem duplicar ao rodar duas vezes.
- Lembrete e encerramento automático após 5 dias úteis, e fechamento de "Resolvido" após 7 dias corridos.

Os testes passam `p_agora` fixo (dezembro de 2026) para o resultado não depender do relógio.

Não há testes automatizados da API.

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

> A confirmar: o script `homolog:deploy` ainda não envia migrations para a nuvem. Já existem migrations (etapa 2), mas o caminho para publicá-las, e para criar a conta inicial sem o seed local, ainda não foi definido.

## Deploy em produção

[A DEFINIR]
