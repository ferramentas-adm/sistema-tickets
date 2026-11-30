# 0003 – Schema `tickets` fora do PostgREST e RLS por conta

- Data: 2026-11-30
- Status: Aceita

## Contexto

A etapa 2 do plano (seção 16 do escopo) cria o banco. Os princípios pedem "API primeiro", código e banco isolados e multiempresa com `conta_id` em tudo. O Supabase expõe por padrão o schema `public` pelo PostgREST, o que deixaria as tabelas acessíveis sem passar pela API.

## Decisão

- **Schema próprio `tickets`**, fora de `api.schemas` no `config.jsonc`. O PostgREST não o expõe (testado: responde `Invalid schema: tickets`). `anon` e `authenticated` não têm acesso.
- **Papel `tickets_api`** (sem login, sem herança), que não ignora o RLS. A API conecta direto no Postgres (`SUPABASE_DB_URL`) e, em cada transação, roda `set local role tickets_api` e `set_config('app.conta_id', <conta>, true)`. Isso será implementado na etapa 4.
- **RLS ativa em todas as tabelas**, com a política `isolamento_conta` para `tickets_api` (`conta_id = tickets.conta_atual()`; em `contas`, `id`). O dono (`postgres`: migrations, seeds e jobs) não é afetado, porque o RLS não é forçado.
- **Chaves estrangeiras compostas** `(conta_id, x_id)`, com `unique (conta_id, id)` em cada tabela, para impedir referência entre contas.
- **Eventos imutáveis:** gatilhos recusam `UPDATE`, `DELETE` e `TRUNCATE` em `ticket_eventos`.

Divergências do escopo (seção 8), detalhadas em `docs/modelo-de-dados.md`:

- `contas.sso_segredo_id`: o segredo do SSO fica no Supabase Vault.
- Tabela nova `ticket_contadores`: numeração por conta sem colisão.
- `tickets`: colunas novas `sla_alerta_em` (alerta pré-calculado) e `lembrete_enviado`.
- `ticket_anexos`: ganhou `ticket_id` e `enviado_por_id`. O `mensagem_id` ficou opcional.
- `ticket_eventos`: sem `atualizado_em`.
- `usuarios`: cliente se, e somente se, tem `empresa_cliente_id`.
- `tickets.aberto_por_id` nulo significa aberto pelo sistema.

## Consequências

- Nada acessa as tabelas sem passar pela API. Quem quiser usar o banco fora dela precisa de credenciais de dono.
- Esquecer o `app.conta_id` não vaza dados: sem ele, nenhuma linha aparece.
- Jobs do `pg_cron` rodam como dono e ignoram o RLS. Eles precisam filtrar por `conta_id` por conta própria.
- A API não usa o cliente `supabase-js` para o banco, e sim conexão direta ao Postgres.
- Os seeds só rodam localmente. Para homologação será preciso outro caminho (pendência).
- Os testes pgTAP (`npm run test:db`) cobrem o isolamento entre contas.
