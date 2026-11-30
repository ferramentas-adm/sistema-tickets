# Arquitetura

O sistema roda primeiro dentro do Silva Connect, mas é construído como produto separado: tudo passa pela API, para que outras empresas possam usar o mesmo sistema como contas próprias.

```
Silva Connect (telas e login) ──┐
                                ├──► API de tickets ──► Banco do módulo (conta_id em tudo)
Outras plataformas (futuro) ────┘         │
                                          └──► Webhooks para a plataforma de origem
```

## Princípios

1. API primeiro: telas só falam com o sistema pela API.
2. Código e banco isolados do Silva Connect.
3. Multiempresa: toda tabela e toda consulta filtrada por `conta_id`.
4. Usuários por referência (`id_externo`); login pela plataforma de origem (SSO via JWT).
5. Configuração por conta: SLA, horário comercial, feriados, categorias, filas e marca.
6. Integração por eventos (webhooks).
7. Telas de central de ajuda e abertura de chamado reaproveitáveis em outras plataformas.

## Stack

Decisão registrada em `docs/decisoes/0002-stack-supabase.md`.

- Banco: PostgreSQL (Supabase), versão 17 no ambiente local.
- API: Supabase Edge Functions (Deno 2, TypeScript).
- Armazenamento de anexos: Supabase Storage.
- Jobs agendados (SLA, alertas): `pg_cron`. Veja "Jobs agendados" abaixo.
- Ferramenta de linha de comando: Supabase CLI 3.4.0, instalada como dependência do projeto (`devDependencies`) e chamada com `npx supabase`.
- Front-end: [A DEFINIR]

## Estrutura do projeto

```
supabase/
  config.jsonc            Configuração do Supabase (JSONC, não config.toml)
  migrations/             Schema tickets: base, contas e pessoas, configuração, chamados, RLS, motor de SLA e job do pg_cron
  seed.sql                Dados de teste locais (conta Grupo Silva e configuração)
  tests/database/         Testes pgTAP (npm run test:db)
  functions/
    .env.example          Modelo dos segredos das functions
    _shared/http.ts       Respostas JSON, erro padrão e CORS
    api/
      index.ts            Função única da API, com roteador interno
      deno.json           Importações da função
scripts/homolog.mjs       Liga e publica no projeto de homologação
.env.example              Modelo das variáveis do CLI
```

`supabase/config.jsonc` é a configuração padrão do `supabase init`, mais o bloco `functions.api` (entrypoint, `import_map` e `verify_jwt: false`).

## API

Existe uma única Edge Function, chamada `api`. Ela tem um roteador interno, versionado em `/api/v1`.

- URL local: `http://127.0.0.1:54321/functions/v1/api/v1/<rota>`
- URL em nuvem: `https://<projeto>.supabase.co/functions/v1/api/v1/<rota>`

Rotas existentes hoje:

| Método e rota | Resposta |
| --- | --- |
| `GET /api/v1/saude` | `200` com `{"status":"ok","versao":"v1"}` |

Outras rotas, ou caminhos fora de `/v1`, respondem `404` com:

```json
{ "erro": { "codigo": "nao_encontrado", "mensagem": "Rota não encontrada." } }
```

Erro não tratado responde `500` com o código `erro_interno`. O log guarda só a mensagem do erro, nunca corpo nem cabeçalhos.

Requisições `OPTIONS` respondem `204` com os cabeçalhos de CORS. O CORS está aberto (`Access-Control-Allow-Origin: *`).

> Divergência do planejado: a autenticação ainda não existe. O `verify_jwt` do Supabase está desligado de propósito, porque a autenticação será da própria API (token da conta e SSO), na etapa 4. Hoje a rota `/saude` é pública e não há filtro por `conta_id`, pois ainda não há dados.

Os detalhes de cada endpoint ficam em `docs/api.md`.

## Banco e isolamento por conta

Decisão em `docs/decisoes/0003-schema-tickets-e-rls.md`. Tabelas em `docs/modelo-de-dados.md`.

- **Schema próprio `tickets`.** Não está em `api.schemas` do `config.jsonc`, então o PostgREST não o expõe. Testado: o PostgREST responde `Invalid schema: tickets`. Os papéis `anon` e `authenticated` não têm acesso ao schema.
- **Papel `tickets_api`.** Papel sem login e sem herança, usado só pela API. Não ignora o RLS. O usuário `postgres` recebe esse papel para poder trocar para ele.
- **Conexão da API.** A API conecta direto no Postgres (`SUPABASE_DB_URL`). Em cada transação ela roda `set local role tickets_api` e `set_config('app.conta_id', <conta>, true)`. O valor vem do token, nunca do corpo da requisição.
- **Como o RLS funciona.** Toda tabela tem RLS ativa e a política `isolamento_conta` para `tickets_api`. A função `tickets.conta_atual()` lê `app.conta_id`. A linha só é visível e gravável se `conta_id = tickets.conta_atual()`. Em `contas` a comparação é com `id`. Sem `app.conta_id`, a função devolve nulo e nenhuma linha aparece.
- **Dono das tabelas.** O `postgres` (migrations, seeds e jobs do `pg_cron`) não é afetado, porque o RLS não é forçado (`FORCE ROW LEVEL SECURITY` não é usado). Jobs precisam filtrar por `conta_id` por conta própria.
- **Chaves estrangeiras compostas.** As referências são `(conta_id, x_id)`, apoiadas em `unique (conta_id, id)`. O banco recusa referência entre contas.
- **Permissões mínimas.** `tickets_api` não apaga chamados, mensagens e anexos. Em `ticket_eventos` só lê e insere. Em `contas` só lê e altera nome, marca e fuso.

> Divergência do planejado: a autenticação e o `set local role` ainda não estão no código da API. Estão previstos para a etapa 4. Hoje só o banco e os testes usam o papel `tickets_api`.

## Jobs agendados

Decisão em `docs/decisoes/0004-motor-sla-no-postgres.md`. Regras em `docs/sla.md`.

- A migration `20261130000700_jobs_pg_cron.sql` liga a extensão `pg_cron` e agenda o job `tickets-processar-sla`.
- Agenda: `* * * * *` (a cada 1 minuto). Comando: `select tickets.processar_sla()`.
- Roda como dono (`postgres`), então ignora o RLS. A função usa o `conta_id` de cada chamado. A API (`tickets_api`) não pode executá-la.
- Não roda em paralelo (trava consultiva) e é idempotente.
- Rodar a migration de novo substitui o agendamento do mesmo nome.
- Verificado localmente: `cron.job_run_details` mostra execuções com status `succeeded`.

> Divergência do planejado: não há alerta se o job parar de rodar (escopo, seção 12). Hoje só dá para conferir em `cron.job_run_details`.

## Serviços externos

- Envio de e-mail das notificações: [A DEFINIR]
- Armazenamento de anexos: Supabase Storage (ainda não configurado no código).

## Ambientes

- Local: Supabase em Docker (`npm run db:start`). Veja `docs/como-rodar.md`.
- Homologação: projeto Supabase de homologação. Ainda não foi ligado ao repositório.
- Produção: [A DEFINIR]

## Pendências de arquitetura

- Seeds só rodam localmente. Para homologação será preciso outro caminho para criar a conta e a configuração inicial.
- O `homolog:deploy` ainda não envia migrations para a nuvem.
