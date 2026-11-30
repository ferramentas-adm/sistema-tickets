`# 0005 – Autenticação da API
`
`- Data: 2026-11-30
`- Status: Aceita
`
`## Contexto
`
`A etapa 4 do plano (seção 16 do escopo) cria a API. O escopo manda login pela plataforma de origem (SSO via JWT) e token por conta, mas não diz como a API descobre qual conta assinou o JWT, nem como guardar o segredo. O schema `tickets` não é exposto pelo PostgREST, então a autenticação do Supabase (`auth.uid()`) não serve para o RLS.
`
`## Decisão
`
`- **Dois tipos de token.** Token da conta (servidor a servidor, perfil "sistema") e sessão de usuário. A API decide pelo formato: três partes separadas por ponto é sessão.
`- **Token da conta guardado como hash.** `contas.token_api_hash` (SHA-256). A função `tickets.autenticar_token_conta` devolve a conta.
`- **SSO com `iss` = slug da conta.** A plataforma assina um JWT HS256 com o segredo da conta. A API lê o `iss` sem confiar nele, busca o segredo em `tickets.sso_da_conta(slug)` e só então verifica a assinatura. Divergência do planejado: o escopo não tinha a claim `iss`.
`- **Segredo do SSO no Vault.** A tabela `contas` guarda só `sso_segredo_id`. A função `sso_da_conta` roda como dono (`security definer`) para ler o segredo.
`- **Sessão própria.** \`POST /auth/sso\` troca o JWT por um token de sessão HS256 de 60 minutos, assinado com \`TICKETS_SESSAO_SEGREDO\` (variável de ambiente da função), com a conta e o usuário. A cada chamada a API confere se usuário e conta estão ativos.
`- **Usuário criado no login.** O usuário é criado ou atualizado pelo `id_externo`. Cliente cuja empresa não foi sincronizada recebe `400 empresa_nao_sincronizada`.
`- **Conexão direta ao Postgres** com postgres.js. Cada operação roda numa transação com `set local role tickets_api` e `app.conta_id` vindo do token. O `verify_jwt` do Supabase fica desligado para a função.
`- **Criar conta fora da API.** `tickets.criar_conta` só roda como dono, no SQL Editor.
`
`## Consequências
`
`- A conta nunca vem do corpo da requisição; o RLS bloqueia dado de outra conta mesmo se houver erro na API.
`- O segredo do SSO não fica em tabela comum nem em variável de ambiente. Trocar o segredo exige novo registro no Vault.
`- Sessão curta: a plataforma precisa repetir o login (nova chamada a `/auth/sso`) a cada 60 minutos. Não há renovação nem revogação antes do prazo, só a desativação do usuário.
`- Cada plataforma de origem precisa incluir `iss` no JWT.
`- A API depende de `TICKETS_SESSAO_SEGREDO`. Sem ele, o login e as sessões respondem `500 configuracao_ausente`.
`- A conexão direta exige `TICKETS_DB_URL` no ambiente local (host `db`).
`- Pendência: não há limite de requisições por token.
