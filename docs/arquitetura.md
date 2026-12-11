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

## Nomes dos níveis

Para quem usa o sistema (telas, e-mails e documentação) os níveis têm nome. Por dentro (código, banco e API) continuam N1, N2 e N3. Decisão em `docs/decisoes/0008-nomes-dos-niveis.md`.

| Código (banco e API) | Nome para o usuário |
| --- | --- |
| N1 | Básico |
| N2 | Intermediário |
| N3 | Avançado |

Os outros documentos usam o nome e mostram o código entre parênteses quando precisam. `docs/ESCOPO_Sistema_de_Tickets.md` é o escopo original aprovado e continua com N1/N2/N3.

## Stack

Decisão registrada em `docs/decisoes/0002-stack-supabase.md`.

- Banco: PostgreSQL (Supabase), versão 17 no ambiente local.
- API: Supabase Edge Functions (Deno 2, TypeScript).
- Armazenamento de anexos: Supabase Storage (bucket privado `ticket-anexos`).
- Bibliotecas da API (`deno.json`): `postgres` (postgres.js 3.4.5, conexão direta) e `jose` (JWT, 5.9.6).
- Jobs agendados (SLA, alertas): `pg_cron`. Veja "Jobs agendados" abaixo.
- Ferramenta de linha de comando: Supabase CLI 3.4.0, instalada como dependência do projeto (`devDependencies`) e chamada com `npx supabase`.
- Front-end: React 19, TypeScript e Vite, na pasta `web/` (decisão em `docs/decisoes/0007-telas-react-embutiveis.md`).

## Estrutura do projeto

```
supabase/
  config.jsonc            Configuração do Supabase (JSONC, não config.toml)
  migrations/             Schema tickets: base, contas e pessoas, configuração, chamados, RLS, motor de SLA e job do pg_cron
  seed.sql                Dados de teste locais (conta Grupo Silva, "Conta de Teste" e configuração)
  tests/database/         Testes pgTAP (npm run test:db)
  functions/
    .env.example          Modelo dos segredos das functions
    _shared/http.ts       Respostas JSON, erro padrão, CORS e tradução de erros do banco
    _shared/mascarar.ts   Mascara senhas e chaves em textos (sem dependências)
    _shared/chatbot.ts    Motor do chatbot (funções puras), usado pela API e pela demonstração
    _shared/metricas.ts   KPIs, gráficos, 30 relatórios, personalizados e CSV (funções puras), usado pela API e pela demonstração
    _shared/email.ts      Validação e normalização de e-mail (função pura), usada pela API e pela demonstração
    _shared/arquivos.ts   Conferência do conteúdo dos anexos pela assinatura dos primeiros bytes (função pura)
    _shared/conhecimento.ts Regras do FAQ por produto (visibilidade, busca e validação; funções puras), usado pela API e pela demonstração
    _shared/distribuicao.ts Regra da distribuição automática (validação, quem pode receber e quem é o próximo; funções puras), usada pela API e pela demonstração
    api/
      index.ts            Função única da API: roteador e lista de rotas
      auth.ts             Token da conta, SSO e sessão
      db.ts               Conexão com o Postgres e transações por conta
      permissoes.ts       Perfis e visibilidade de chamados
      eventos.ts          Eventos de auditoria e notificações
      util.ts             Leitura e validação de entrada, paginação
      rotas/tickets.ts    Chamados, mensagens, resolver, confirmar, reabrir
      rotas/anexos.ts     Envio e URL assinada de anexos
      rotas/gerais.ts     /me, categorias, notificações, configurações, sincronização
      rotas/admin.ts      Configurações do gestor (filas, SLA, calendários, etc.)
      rotas/fase1.ts      Papéis, equipe, status, pausas, políticas e avaliações
      rotas/chat.ts       Chat ao vivo (cliente e time) e chatbots
      distribuicao.ts     Distribuição automática: lê a configuração, carrega os candidatos, grava a atribuição e as rotas `/admin/distribuicao`
      rotas/indicadores.ts Início, painel, relatórios, personalizados e exportação
      rotas/conhecimento.ts Base de conhecimento (FAQ): produtos, produtos da empresa e artigos
      rotas/emails.ts     Rota interna que envia os e-mails da fila (chamada pelo pg_cron)
      deno.json           Importações da função
web/                      Telas (React): componente embutível SuporteTickets
  src/SuporteTickets.tsx  Componente raiz (exporta também TelasCliente)
  src/MenuSuporte.tsx     Menu flutuante do cliente (Abrir chamado, Meus chamados, Chat ao vivo), exportado pela biblioteca
  src/index.ts            Ponto de entrada da biblioteca (SuporteTickets, MenuSuporte, ApiTickets, tipos)
  plataforma.html         Só ambiente local: página de exemplo da plataforma com o MenuSuporte
  src/plataforma.tsx      Só ambiente local: código da página de exemplo (lista o que chega em aoCriarChamado)
  src/contexto.tsx        API, usuário logado e navegação por estado
  src/api/                Cliente HTTP e tipos da API
  src/telas/              cliente/, time/ e gestor/
  src/componentes/        Conversa, sininho e peças comuns
  src/demo/               Demonstração sem servidor (API em memória, veja docs/telas.md)
scripts/sso-local.mjs     Link de acesso local às telas (só ambiente local)
scripts/silva-connect-local.mjs  Simulador local do Silva Connect (só ambiente local; veja docs/como-rodar.md)
scripts/importar-faq.mjs  Importa o FAQ (dados/faq-grupo-silva.json) pela API
dados/                    Dados de conteúdo (FAQ do Grupo Silva), usados pela importação e pela demonstração
tests/
  unit/                   Testes unitários (npm run test:unit)
  api/                    Testes de integração da API (npm run test:api)
scripts/homolog.mjs       Liga e publica no projeto de homologação
.env.example              Modelo das variáveis do CLI
```

`supabase/config.jsonc` é a configuração padrão do `supabase init`, mais o bloco `functions.api` (entrypoint, `import_map` e `verify_jwt: false`).

## API

Existe uma única Edge Function, chamada `api`. Ela tem um roteador interno, versionado em `/api/v1`.

- URL local: `http://127.0.0.1:44321/functions/v1/api/v1/<rota>`
- URL em nuvem: `https://<projeto>.supabase.co/functions/v1/api/v1/<rota>`

Todas as rotas implementadas estão em `docs/api.md`. Há rotas públicas (`GET /saude`, `POST /auth/sso`) e as demais exigem token.

Rotas que não existem, ou caminhos fora de `/v1`, respondem `404` com:

```json
{ "erro": { "codigo": "nao_encontrado", "mensagem": "Rota não encontrada." } }
```

Erro não tratado responde `500` com o código `erro_interno`. O log guarda só a mensagem do erro, nunca corpo nem cabeçalhos.

Requisições `OPTIONS` respondem `204` com os cabeçalhos de CORS. O CORS está aberto (`Access-Control-Allow-Origin: *`).

### Autenticação

O `verify_jwt` do Supabase está desligado de propósito: a autenticação é da própria API (`auth.ts`). Dois tipos de token: token da conta (guardado como hash SHA-256; função `tickets.autenticar_token_conta`) e sessão de usuário (JWT HS256 de 60 minutos, emitido em `POST /auth/sso`). O JWT do SSO é validado com o segredo da conta no Vault (`tickets.sso_da_conta`, chave `iss` = slug). Veja `docs/decisoes/0005-autenticacao-da-api.md`.

### Variáveis de ambiente da função

| Variável | Uso |
| --- | --- |
| `TICKETS_SESSAO_SEGREDO` | Obrigatória. Assina os tokens de sessão (mínimo 32 caracteres) |
| `TICKETS_URL_PUBLICA` | Opcional. URL pública do projeto nos links assinados de anexos |
| `TICKETS_DB_URL` | Opcional. Troca a `SUPABASE_DB_URL`; necessária só no ambiente local (host `db`) |
| `TICKETS_CRON_SEGREDO` | Segredo da rota interna de e-mails (mínimo 32 caracteres). Igual ao `tickets_cron_segredo` do Vault |
| `EMAIL_PROVEDOR` | `desligado` (padrão), `mailpit` ou `resend` |
| `EMAIL_REMETENTE` | Endereço do remetente. O nome exibido é o da conta |
| `EMAIL_API_KEY` | Chave do provedor (só `resend`) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL` | Injetadas pelo Supabase. A chave de serviço só fala com o Storage |

### Segurança de entrada

- E-mail: toda entrada passa por `validarEmail` (`_shared/email.ts`) e é gravada sem espaços e em minúsculas. Detalhes em `docs/api.md`, seção "Validação de e-mail".
- Anexos: além do tipo e da extensão, a API confere a assinatura dos primeiros bytes (`_shared/arquivos.ts`). SVG, HTML e extensões de página são sempre recusados, e o link assinado força o download.
- Permissões: quem administra a equipe só concede o que o próprio papel tem, e ninguém troca o próprio papel (`docs/permissoes.md`). Decisão em `docs/decisoes/0011-permissoes-por-papel-nas-rotas-de-gestao.md`.
- Fuso da conta: `PUT /admin/conta` recusa fuso que o sistema não conhece.

### Anexos

Bucket privado `ticket-anexos` (limite de 50 MB no bucket; o limite por arquivo vem da conta, padrão 20 MB). Não há política de acesso: só a API grava, com a chave de serviço, no caminho `<conta_id>/<ticket_id>/<uuid>-<nome>`. O download é por URL assinada de 5 minutos.

### Respostas e registros

Erros do Postgres (`23505`, `23503`, `23514`, `22P02`, `P0002`...) viram erros da API sem expor detalhes. Nenhum token, segredo ou corpo de requisição vai para o log da função.

### Limite de requisições

Por conta, não por usuário. O `auth.ts` chama `tickets.consumir_requisicao` assim que sabe a conta (token da conta ou sessão). A contagem é por minuto corrido e fica em `tickets.limite_requisicoes`. O limite é `configuracoes_conta.limite_requisicoes_min` (padrão 600, editável em `PUT /configuracoes`). Ao passar, a API responde `429 limite_requisicoes` com `Retry-After`. O job `tickets-limpar-limites` limpa as janelas antigas a cada hora.

### LGPD

`GET /usuarios/{id}/exportacao` e `POST /usuarios/{id}/anonimizar`, só para gestor ou token da conta. A anonimização troca nome, e-mail e `id_externo`, desativa o usuário e troca o destinatário em `email_envios`. Chamados e mensagens ficam no histórico, com o texto original. O log da função registra conta, usuário e quem pediu, sem dados pessoais.

> A confirmar: não há registro de leitura ("quem acessou o quê"). Só as alterações ficam em `ticket_eventos`; as leituras não são registradas.

Os detalhes de cada endpoint ficam em `docs/api.md`.

## Telas

Detalhes em `docs/telas.md`.

- A pasta `web/` é um projeto próprio (React 19, TypeScript 7 e Vite 8), com o `package.json` dele. Só fala com a API: o princípio 1 vale para as telas.
- O produto são dois componentes que a plataforma de origem embute: `<SuporteTickets apiUrl obterTokenSso>` (página inteira de suporte) e `<MenuSuporte apiUrl obterTokenSso aoCriarChamado>` (botão flutuante do cliente). O `main.tsx` é só uma página de desenvolvimento. O `plataforma.html` e o `plataforma.tsx` são só do ambiente local.
- A navegação é por estado (pilha de telas no contexto), sem rotas de URL, para não brigar com o roteador do host.
- O JWT SSO é gerado no servidor da plataforma. O componente o troca por uma sessão em `POST /auth/sso` e renova sozinho.
- O CORS da API está aberto, então a plataforma pode chamar a API de qualquer origem.

O build como biblioteca existe (`npm --prefix web run build:lib`, gera `web/dist-lib/suporte-tickets.js` e o CSS). O formato de entrega ao Silva Connect (pacote npm privado, CDN interno etc.) ainda não foi definido.

## Sistema completo (protótipo): KPIs e chat

> Atenção: os KPIs e relatórios existem no back-end real desde a fase 3 (seção "Fase 3 do back-end"). O chat existe desde a fase 2. O resto é o que o protótipo mostra (`docs/telas.md`) e o que o back-end deve seguir (`docs/decisoes/0009-sistema-completo-prototipo.md`).

### KPIs

As definições estão em `supabase/functions/_shared/metricas.ts` (o mesmo código da API e da demonstração; `web/src/demo/metricas.ts` é só o adaptador). Cada KPI compara o período com o anterior.

| KPI | Definição |
| --- | --- |
| Chamados criados | Abertos no período (tela, API, e-mail e chat convertido) |
| Chamados resolvidos | Marcados como resolvidos no período |
| Backlog atual | Abertos agora: Novo, Em atendimento e Aguardando cliente |
| SLA cumprido | % dos resolvidos dentro do prazo do nível (horas úteis) |
| TMPR | Tempo médio entre a abertura e a primeira resposta pública do time |
| TMR | Tempo médio entre a abertura e a resolução (horas corridas) |
| Resolvido no 1º contato (FCR) | % resolvidos com uma única resposta do time e sem reabertura |
| Taxa de reabertura | % dos resolvidos que o cliente reabriu |
| Taxa de escalação | % dos criados que mudaram de nível |
| CSAT | % das avaliações com nota 4 ou 5 (chamados e chats) |
| Nota média | Média das notas de 1 a 5 |
| NPS | % de promotores (9–10) menos % de detratores (0–6), de −100 a 100 |
| TME | Espera média na fila do chat até ser atendido |
| TMA | Duração média da conversa, do atendimento ao encerramento |
| Abandono da fila | % dos clientes que saíram da fila do chat antes do atendimento |
| Autoatendimento (deflexão) | % das demandas resolvidas pelo chatbot ou artigos, sem humano |

> Divergência do planejado: o TMR é em horas corridas, enquanto o prazo do SLA é em horas úteis. Isso vem da definição do protótipo.

Os 30 relatórios e os gráficos do painel também estão em `_shared/metricas.ts`. Na API, o SQL só carrega as linhas e as contas são feitas no módulo compartilhado (decisão 0010).

### Como o chat funciona

A fase 2 implementou o chat com consulta periódica (polling), sem Supabase Realtime. Pontos definidos pelo protótipo e seguidos pelo back-end:

- o cliente entra na fila, vê a posição e um tempo estimado, e é atendido por um consultor (status online, pausa com motivo ou offline);
- cada atendente tem um limite de chats simultâneos e só atende dentro do horário configurado;
- o consultor pode transferir, converter a conversa em chamado e encerrar; o cliente dá uma nota de 1 a 5 no fim;
- o chatbot responde antes da fila, com blocos configuráveis.

### Pendências do back-end real

- tokens de API com escopos, webhooks e entregas, e-mails recebidos (papéis, avaliações, pausas e log de acessos: fase 1; chat e chatbots: fase 2; KPIs e relatórios: fase 3);
- provedor de e-mail com webhook de entrada, para abrir e responder chamados por e-mail (a definir);
- tempo real do chat (hoje é polling) e job que marque como abandonada a conversa esquecida na fila;
- aplicar as demais políticas da administração (hoje só 4 são aplicadas; as outras são salvas);
- cronômetros (a atribuição automática já existe: veja "Distribuição automática" abaixo);
- testes dos módulos que ainda faltam.

### Fase 1 do back-end (implementada)

Migration `20261201000100_papeis_politicas_avaliacoes.sql` e `supabase/functions/api/rotas/fase1.ts`. Papéis e permissões por conta (lista de 16 chaves em `supabase/functions/_shared/permissoes.ts`, usada pela API e pelas telas), status e pausas do atendente, políticas e dados da conta em colunas `jsonb` de `configuracoes_conta`, avaliação do chamado e log de acessos. A API carrega o papel a cada requisição (`auth.ts`) e confere com `tem`/`exigirPerm`. O `GET /me` informa `modulos`, e as telas escondem o que o back-end ainda não oferece. Tabelas: `docs/modelo-de-dados.md`. Rotas: `docs/api.md`.

### Fase 2 do back-end (implementada)

Migration `20261201000200_chat_chatbots.sql`, `supabase/functions/api/rotas/chat.ts` e `supabase/functions/_shared/chatbot.ts`. Tabelas: `chatbots`, `chats`, `chat_mensagens` e `chat_contadores` (`docs/modelo-de-dados.md`). Rotas: `docs/api.md`.

- **Fluxo do cliente.** `POST /chat/iniciar` cria a conversa (uma aberta por cliente; chamar de novo devolve a mesma). Com chatbot ativo em `chat_config.chatbot_id`, o bot roda primeiro. Sem chatbot, o sistema envia a saudação e coloca o cliente na fila Básico (N1). O bot pode transferir (entra na fila), abrir chamado ou encerrar.
- **Fila.** Status `espera` por ordem de `entrou_fila_em`. A posição vem de `row_number`. A espera estimada é `posição × 4 min ÷ atendentes online` (no mínimo 1 min; mínimo 1 atendente na conta). O atendente vê a fila só das filas de que é membro; quem tem `chat.supervisionar` vê tudo.
- **Atendimento.** Aceitar trava o atendente (`for update`) para dois aceites simultâneos não passarem do `limite_chats_por_atendente`. Aceitar também coloca o atendente online e fecha a pausa aberta.
- **Online.** `GET /chat/config` devolve `online` = dentro do horário (no fuso da conta, dias e `HH:MM` do `chat_config`) e pelo menos um membro do time com status online.
- **Chamado a partir do chat.** `abrirTicketDoChat` (`rotas/tickets.ts`) cria o chamado com origem `chat`, inicia o SLA, grava o evento `criado` e notifica o cliente. Com `responsavelId` (conversão pelo consultor), o chamado já nasce assumido e Em atendimento. O cliente da conversa precisa ter empresa cadastrada.
- **Segredos.** Mensagens do cliente e do atendente passam por `mascararSegredos`. Só o cliente recebe o aviso.
- **Motor do chatbot** (`_shared/chatbot.ts`: `executarBot`, `proximoBloco`, `rotuloDaOpcao`, `validarChatbot`). São funções puras, usadas pela API (Deno) e pela demonstração (web), que importa o mesmo arquivo. Tipos de bloco: `mensagem`, `menu`, `pergunta` (grava a resposta em `bot_respostas`), `artigo`, `transferir`, `abrir_chamado` e `encerrar`. Executa até 30 blocos por vez e aceita no máximo 200 blocos por chatbot.
- **Princípios.** As telas só falam com a API. Todas as tabelas novas têm `conta_id` e RLS.

O bloco `artigo` mostra a pergunta, a resposta e o link do FAQ. A API carrega os artigos citados no chatbot (`artigosParaBot`, em `rotas/conhecimento.ts`) e passa ao motor só os que o cliente da conversa pode ver (publicados e do produto da empresa dele, ou gerais). Na simulação, sem cliente, passa todos.

> Atenção: não há job que marque como `abandonado` uma conversa esquecida na fila. Só o cliente, ao sair, ou o time, ao encerrar, mudam o status. Conversa esquecida fica em `espera` e ocupa a posição da fila.

> Atenção: as telas usam polling (consulta periódica). Não há Realtime.

### Fase 3 do back-end (implementada)

Migration `20261201000300_relatorios.sql`, `supabase/functions/api/rotas/indicadores.ts` e `supabase/functions/_shared/metricas.ts`. Tabela nova: `relatorios_personalizados`, com índices por período (`docs/modelo-de-dados.md`). Rotas: `docs/api.md` (seção "Indicadores e relatórios"). Decisão: `docs/decisoes/0010-metricas-na-api-com-modulo-compartilhado.md`.

- **Como calcula.** `carregar` (em `indicadores.ts`) faz as consultas SQL dentro da conta (RLS) e traz as linhas do período, o dobro dele, para comparar com o período anterior. As contas (KPIs, gráficos, relatórios) são funções puras de `_shared/metricas.ts`. A demonstração monta os mesmos dados do estado em memória e chama o mesmo código.
- **Fuso.** `offsetDoFuso` aplica o fuso da conta (`contas.fuso_padrao`) para agrupar por dia e hora. A demonstração usa fuso fixo de -03:00.
- **Limites.** Período de 1 a 90 dias. O log de acessos entra com no máximo 5 mil linhas. A exportação tem limite de 50 mil linhas.
- **Início.** `GET /inicio` devolve os 16 KPIs dos últimos 7 dias, o gráfico de 14 dias e os contadores. Sem `chamados.ver_todos`, só os números do próprio usuário. `GET /inicio/contadores` é a consulta leve que o menu repete a cada 10 segundos.
- **CSV.** Separador `;`; valor que começa com `=`, `+`, `-` ou `@` ganha `'` na frente (evita fórmula no Excel).
- **Roteador.** O parâmetro `:chave` aceita texto (letras minúsculas, números e `-`, até 40 caracteres); `:id` continua exigindo UUID.
- **Desempenho.** Medido com 10 mil chamados: painel com cerca de 200 ms de mediana (`docs/como-rodar.md`).
- **Princípios.** As telas só falam com a API. A tabela nova tem `conta_id` e RLS; as consultas dos KPIs não passam `conta_id` na mão: dependem do RLS da transação.

> Atenção: o relatório `can-emails` vem vazio até a fase 5 (entrada de e-mail). Como a exportação do backup lê tudo em memória, ela recusa contas com 50 mil chamados ou mais (`413`).

> Atenção: a carga traz todas as linhas do período a cada chamada (sem cache). Contas muito maiores que 10 mil chamados em 90 dias podem precisar de agregação no SQL.

## Banco e isolamento por conta

Decisão em `docs/decisoes/0003-schema-tickets-e-rls.md`. Tabelas em `docs/modelo-de-dados.md`.

- **Schema próprio `tickets`.** Não está em `api.schemas` do `config.jsonc`, então o PostgREST não o expõe. Testado: o PostgREST responde `Invalid schema: tickets`. Os papéis `anon` e `authenticated` não têm acesso ao schema.
- **Papel `tickets_api`.** Papel sem login e sem herança, usado só pela API. Não ignora o RLS. O usuário `postgres` recebe esse papel para poder trocar para ele.
- **Conexão da API.** A API conecta direto no Postgres (`SUPABASE_DB_URL`, com postgres.js; no local, `TICKETS_DB_URL`). Em cada transação ela roda `set local role tickets_api` e `set_config('app.conta_id', <conta>, true)`. O valor vem do token, nunca do corpo da requisição.
- **Como o RLS funciona.** Toda tabela tem RLS ativa e a política `isolamento_conta` para `tickets_api`. A função `tickets.conta_atual()` lê `app.conta_id`. A linha só é visível e gravável se `conta_id = tickets.conta_atual()`. Em `contas` a comparação é com `id`. Sem `app.conta_id`, a função devolve nulo e nenhuma linha aparece.
- **Dono das tabelas.** O `postgres` (migrations, seeds e jobs do `pg_cron`) não é afetado, porque o RLS não é forçado (`FORCE ROW LEVEL SECURITY` não é usado). Jobs precisam filtrar por `conta_id` por conta própria.
- **Chaves estrangeiras compostas.** As referências são `(conta_id, x_id)`, apoiadas em `unique (conta_id, id)`. O banco recusa referência entre contas.
- **Permissões mínimas.** `tickets_api` não apaga chamados, mensagens e anexos. Em `ticket_eventos` só lê e insere. Em `contas` só lê e altera nome, marca e fuso.

A API usa esse papel em todas as consultas de negócio (`db.ts`: `comConta` e `semConta`). `semConta` só chama as funções de autenticação, que rodam como dono (`security definer`).

## Jobs agendados

Decisão em `docs/decisoes/0004-motor-sla-no-postgres.md`. Regras em `docs/sla.md`.

- A migration `20261130000700_jobs_pg_cron.sql` liga a extensão `pg_cron` e agenda o job `tickets-processar-sla`.
- Agenda: `* * * * *` (a cada 1 minuto). Comando: `select tickets.processar_sla()`.
- Roda como dono (`postgres`), então ignora o RLS. A função usa o `conta_id` de cada chamado. A API (`tickets_api`) não pode executá-la.
- Não roda em paralelo (trava consultiva) e é idempotente.
- Rodar a migration de novo substitui o agendamento do mesmo nome.
- Verificado localmente: `cron.job_run_details` mostra execuções com status `succeeded`.

### Monitoramento

`GET /saude` (público) responde `503 degradado` se o banco não responde ou se o job `tickets-processar-sla` não roda há mais de 3 minutos (ou a última execução falhou). Traz também `emails.atrasados` e `emails.falhas_24h`. Foi feito para um monitor externo (UptimeRobot ou parecido) avisar o time. Veja `docs/api.md`.

> Divergência do planejado: o alerta depende de um monitor externo chamar `/saude`. O monitor ainda não está configurado (pendência).

## E-mails

Decisão em `docs/decisoes/0006-emails-por-fila.md`. Tabela em `docs/modelo-de-dados.md`.

Fluxo:

```
notificação gravada (tickets.notificacoes)
  └─► gatilho enfileirar_email ─► tickets.email_envios (status pendente)
         pg_cron "tickets-enviar-emails" (a cada 1 minuto)
           └─► disparar_envio_emails ─► pg_net (URL e segredo lidos do Vault)
                 └─► POST /api/v1/interno/emails (cabeçalho X-Tickets-Cron)
                       └─► reservar_emails ─► provedor ─► registrar_envio_email
```

- O gatilho `notificacoes_enfileirar_email` roda a cada notificação com chamado. `montar_email` devolve o texto por tipo. Para tipo sem e-mail ou usuário inativo, não enfileira nada.
- Vão por e-mail: `chamado_aberto`, `mensagem_publica`, `aguardando_cliente`, `lembrete_resposta`, `sla_alerta`, `sla_vencido`, `resolvido` e `fechado_automaticamente`. Não vão (só na plataforma): `mensagem_cliente` (escopo: [A DEFINIR]), `escalado`, `atribuido`, `reaberto`, `confirmado` e `fechado` (manual).
- O e-mail nunca leva o conteúdo de mensagem nem de nota interna. Leva o aviso, o assunto do chamado, a previsão do SLA no fuso da conta e o link montado a partir de `configuracoes_conta.url_chamado_modelo`. O texto é puro, sem marca nem logo. O nome do remetente é o nome da conta.
- O job só chama a API se houver e-mail pendente. A URL da API (`tickets_api_url`) e o segredo do cron (`tickets_cron_segredo`) ficam no Vault. Sem eles, o job não faz nada.
- A rota interna confere o cabeçalho com `TICKETS_CRON_SEGREDO` em tempo constante. Sem o segredo correto, responde `401`.
- Reenvio: cada falha espera 1, 5, 30 e 120 minutos. Na 5ª tentativa o status vira `falhou`. E-mail preso em `enviando` há mais de 10 minutos volta para a fila na próxima reserva.
- Provedor (`EMAIL_PROVEDOR`): `desligado` (padrão: nada é enviado e a fila acumula), `mailpit` (local) e `resend` (sugestão do escopo).
- Verificado localmente: chamado aberto, e-mail enfileirado, o `pg_cron` disparou sozinho em cerca de 30 segundos (HTTP 200) e o e-mail apareceu como enviado no Mailpit.

> A confirmar: o serviço de e-mail em produção continua [A DEFINIR].

> Divergência do planejado: não há alerta se e-mails ficarem como `falhou`. Hoje só dá para ver na tabela.

O job dispara quando há e-mail `pendente` vencido ou preso em `enviando` há mais de 10 minutos.

## Serviços externos

- Envio de e-mail das notificações: provedor [A DEFINIR] (código pronto para `resend`; `mailpit` no ambiente local).
- Armazenamento de anexos: Supabase Storage (bucket `ticket-anexos`).

## Ambientes

- Local: Supabase em Docker (`npm run db:start`). Veja `docs/como-rodar.md`.
- Homologação: projeto Supabase de homologação. Ainda não foi ligado ao repositório.
- Produção: [A DEFINIR]

## Base de conhecimento (FAQ) por produto

Migration `20261203000100_base_conhecimento.sql`, `supabase/functions/api/rotas/conhecimento.ts` e `supabase/functions/_shared/conhecimento.ts`. Tabelas: `produtos`, `empresa_produtos`, `artigos` e `artigo_produtos` (`docs/modelo-de-dados.md`). Rotas: `docs/api.md`.

- **Visibilidade.** A regra fica na API, em `visivelParaCliente`: o cliente só vê artigo publicado dos produtos da empresa dele, ou artigo sem produto. O banco só isola por conta (RLS).
- **Busca.** `buscarArtigos` roda em memória (a API carrega os artigos da conta e filtra), pensada para algumas centenas de artigos. A demonstração e as telas usam a mesma função.
- **Produtos da empresa.** Chegam na sincronização (`POST /empresas-clientes`, campo `produtos`) ou pela tela de Empresas.
- **Importação.** `scripts/importar-faq.mjs` envia `dados/faq-grupo-silva.json` para `POST /artigos/importar`. Veja `docs/como-rodar.md`.
- **Princípios.** As telas só falam com a API. Todas as tabelas novas têm `conta_id` e RLS.

> Atenção: a busca em memória pode ficar lenta com milhares de artigos por conta. Nesse caso, trocar por busca de texto do Postgres.

## Distribuição automática de chamados

`supabase/functions/api/distribuicao.ts` e `supabase/functions/_shared/distribuicao.ts`. Sem migration: a configuração fica em `configuracoes_conta.politicas` (JSON). Rotas: `docs/api.md`. Decisão: `docs/decisoes/0013-distribuicao-automatica-e-visibilidade-do-atendente.md`.

- **Regra pura.** `_shared/distribuicao.ts` (`validarDistribuicao`, `elegiveis`, `escolherResponsavel`) não acessa banco. A API carrega os membros da fila (status, chamados abertos, último chamado recebido) e a demonstração monta os mesmos dados em memória.
- **Gatilhos.** `distribuirTicket` é chamada em `criarTicket`, `abrirTicketDoChat` (sem atendente definido) e `escalar` (se `ao_escalar`), e pelo botão "Distribuir agora". Se ninguém é escolhido, a notificação à fila inteira segue como antes.
- **Concorrência.** Cada fila tem um `pg_advisory_xact_lock` dentro da transação, para dois chamados abertos ao mesmo tempo não pegarem a mesma vez do rodízio.
- **Registro.** Evento `responsavel` sem autor, com `dados.automatico = true`. O "último recebido" do rodízio é lido desses eventos.
- **Princípios.** Tudo roda dentro da conta (RLS e `conta_id`). A configuração é por conta (princípio 5). A tela só usa a API.

> Atenção: o "último recebido" e os chamados abertos são calculados por subconsulta a cada distribuição. Em filas com muitos membros e muitos eventos, isso pode pesar. Não medi.

## Pendências de arquitetura

- Seeds só rodam localmente. Para homologação será preciso outro caminho para criar a conta e a configuração inicial.
- O `homolog:deploy` ainda não envia migrations para a nuvem.
