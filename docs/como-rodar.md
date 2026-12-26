# Como rodar

## Requisitos

- Node.js LTS (inclui o npm), versão 20.12 ou mais nova. O servidor usa `process.loadEnvFile` e o `--watch`.
- Um projeto Supabase (banco, login, anexos e jobs). O de homologação existe desde 13/12/2026; o de produção, desde 22/12/2026. Sem um projeto na nuvem ou o Supabase local, só rodam os testes unitários e a demonstração (veja "O que roda sem Supabase").
- Docker Desktop, só se for usar o Supabase local (`supabase start`). No Windows, o Docker precisa do WSL2 (`wsl --install`, como administrador, e reiniciar o computador).
- Git.

Sistema operacional de referência: Windows. O Supabase CLI não precisa de instalação global.

## Instalação

```
git clone <endereço do repositório>
cd sistema-tickets
npm install
npm run web:install
```

O `npm install` instala a API (`express`, `jose` e `postgres`) e o Supabase CLI 3.4.0 (`devDependencies`). Use sempre `npx supabase ...` ou os scripts `npm run`. O `npm run web:install` instala as telas (`web/`).

### Skills do Claude Code (opcional)

O projeto traz as skills de [mattpocock/skills](https://github.com/mattpocock/skills) em `.agents/skills/`, com as versões travadas em `skills-lock.json`. O Claude Code lê as skills em `.claude/skills/`, que são atalhos para `.agents/skills/` e não vão para o Git. Depois de clonar, recrie os atalhos:

```
npx skills install
```

Para atualizar as skills: `npx skills update -p`.

## Variáveis de ambiente

Há dois modelos. Copie cada um e preencha. Os arquivos `.env` nunca vão para o Git (o `.gitignore` ignora `.env` e `.env.*`, menos `.env.example`).

1. `.env` na raiz, com as três últimas linhas de `.env.example`, sem o `#` (o resto do modelo é da hospedagem). Lido pelo CLI e por `scripts/homolog.mjs`:
   - `SUPABASE_PROJECT_REF_HOMOLOG`: Reference ID do projeto de homologação.
   - `SUPABASE_ACCESS_TOKEN`: token pessoal de acesso. Opcional, se você rodar `npx supabase login`.
   - `SUPABASE_DB_PASSWORD`: senha do banco de homologação, usada pelo `link`.
2. `servidor/.env.example` para `servidor/.env`. Lido pelo servidor (`servidor/main.js` carrega o arquivo ao subir). A tabela completa está em `docs/arquitetura.md` (seção "Variáveis de ambiente do servidor"). O mínimo para subir e usar o login:
   - `SUPABASE_DB_URL`: connection string do banco (Project Settings, Database, Connection string, URI). Use a do "Session pooler" se a rede não tiver IPv6.
   - `SUPABASE_URL` e as chaves do projeto (Project Settings, API Keys). Use o par novo, `SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_...`) e `SUPABASE_SECRET_KEY` (`sb_secret_...`), **ou** o par antigo da aba "Legacy API Keys", `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY`. O servidor aceita os dois: se as duas existirem, a chave antiga vale primeiro. As chaves `sb_` não são JWT, então o servidor as manda só no cabeçalho `apikey` (sem `Authorization: Bearer`). A chave secreta (ou de serviço) fica só no servidor.
   - `TICKETS_SESSAO_SEGREDO`: obrigatória, mínimo 32 caracteres. Gere com `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Ela assina os tokens de sessão e de convite; trocar o valor derruba as sessões abertas e invalida os links de convite já enviados.
   - `TICKETS_URL_TELAS`: endereço das telas, usado nos links dos e-mails (padrão `http://localhost:5173`).
   - `TICKETS_CRON_SEGREDO`: segredo das rotas internas (`/interno/emails` e `/interno/cnpj/revalidar`), igual ao `tickets_cron_segredo` do Vault.
   - `EMAIL_PROVEDOR` (`desligado`, `mailpit` ou `resend`), `EMAIL_REMETENTE` e, só para `resend`, `EMAIL_API_KEY`.
   - `EMAIL_ENVIO_NODE_SEGUNDOS`: use `60` quando o servidor roda no seu computador e o `pg_cron` do Supabase não o alcança.
   - `EMAIL_ENTRADA_PROVEDOR`, `EMAIL_ENTRADA_DOMINIO` e `EMAIL_WEBHOOK_SEGREDO` (opcionais): ligam a resposta do cliente por e-mail (desde 17/12/2026). Vazios, a rota `POST /webhooks/email` responde `404` e os e-mails saem sem endereço de resposta. Passo a passo em "Resposta por e-mail (opcional)", mais abaixo. Ligadas, também abrem chamado por e-mail (decisão 0028): veja "Abertura de chamado por e-mail" na mesma seção.
   - `HELUM_API_URL` e `HELUM_API_CHAVE` (opcionais, desde 20/12/2026): ligam a consulta de cliente top no Helum. `HELUM_API_URL` é o endereço da API do Helum sem a barra final (`https://<projeto>.supabase.co/functions/v1/api-v1/v1`); `HELUM_API_CHAVE` é a key da API de clientes do Helum, com o escopo `clientes:read_top` e as três carteiras (`padrao`, `terceirizacao`, `terceirizacao_marketing`), criada na tela de keys do Helum. Vazias, nada é consultado e o chamado abre com a prioridade padrão da categoria. Nunca grave a chave em código, log ou documento.
   - `HELUM_SINCRONIZAR_NODE_MINUTOS`: o próprio Node consulta o Helum a cada N minutos (rotina `POST /interno/helum/sincronizar`). 0 (padrão) desliga. Use `15` quando o `pg_cron` não alcança o servidor (ex.: rodando no computador). Sem `HELUM_API_URL`, não faz nada.
   - `CNPJ_PROVEDOR`: quem responde à consulta de CNPJ. `brasilapi` (padrão, internet; sem chave), `falso` (dados fictícios, sem rede; para testes e desenvolvimento; desde 18/12/2026, CNPJ com raiz `97` responde como Receita fora do ar) ou `desligado` (toda consulta responde `502 servico_cnpj`, bom para testar a Receita fora do ar). Com `falso`, um CNPJ cuja raiz (8 primeiros caracteres) começa com `99` volta BAIXADA (irregular) e com `98` volta MEI. Atenção: o cache global (`tickets.cnpj_consultas`) vale com qualquer provedor, mas `consultar()` só usa o dado do cache se a `fonte` gravada for igual ao provedor atual: dado do provedor falso não sai como se fosse da BrasilAPI. Mesmo assim, evite rodar `falso` num banco que vai receber dados reais.
   - `CNPJ_BRASILAPI_URL`: opcional. Endereço da BrasilAPI (padrão `https://brasilapi.com.br/api/cnpj/v1`). Útil para apontar para um servidor de teste.
   - `CNPJ_REVALIDAR_NODE_HORAS`: o próprio Node completa, a cada N horas, os dados da Receita que ficaram faltando (CNPJ sem `dados_receita_em`). A primeira rodada sai 1 minuto depois de o servidor subir. 0 (padrão) desliga. Use `24` enquanto a API não tem endereço público para o `pg_cron` chamar `POST /interno/cnpj/revalidar`.
   - `TICKETS_PROXY_CONFIAVEL`: só atrás de um proxy reverso. Para os testes de API do CNPJ, suba o servidor local com `TICKETS_PROXY_CONFIAVEL=1` (veja "Testes da API"); nunca use isso exposto sem proxy, porque o cabeçalho `X-Forwarded-For` passa a valer e qualquer um consegue forjar o IP.
   - `PORT`: padrão 3000.

No painel do Supabase (Authentication), deixe **"Confirm email" ligado**, **desligue "Allow new users to sign up"** (ninguém se cadastra sozinho: as identidades nascem no aceite de um convite e no `scripts/criar-gestor.mjs`, sempre pela chave de serviço) e inclua o valor de `TICKETS_URL_TELAS` em "Redirect URLs": o link do e-mail de nova senha volta para esse endereço. O e-mail padrão do Supabase Auth serve para teste, mas tem limite baixo de envios.

No `supabase/config.jsonc` do Supabase local, `enable_signup` é `false` (cadastro público desligado, como deve ficar na nuvem), `enable_confirmations` é `true`, `site_url` é `http://localhost:5173` e `additional_redirect_urls` aceita `http://localhost:5173/**` e `http://127.0.0.1:5173/**`. O e-mail de nova senha chega ao Mailpit (http://127.0.0.1:44324). O e-mail de convite sai pelo provedor do sistema (veja "Ver os e-mails locais").


> Divergência do planejado: até 12/12/2026 o `config.jsonc` tinha `enable_confirmations: false` e `site_url` `http://127.0.0.1:3000`. Mudou em 13/12/2026 para o Supabase local se comportar como a nuvem.

## O que roda sem Supabase

- `npm run test:unit` (92 testes, `node --test`).
- `npm --prefix web run build`, `build:lib` e `build:demo`.
- A demonstração em HTML (veja "Demonstração sem servidor"). Ela usa uma API em memória e **não** tem o login próprio.

Tudo o mais (`npm run dev` com as rotas de verdade, `npm run test:api` e `npm run test:db`) precisa de um banco com as migrations aplicadas e, para o login próprio, do Supabase Auth.

## Rodando localmente

1. Tenha um banco com as migrations aplicadas e o `servidor/.env` preenchido. Duas opções:
   - **Projeto Supabase na nuvem** (homologação). Aplique as migrations com `npm run homolog:link` e `npm run homolog:migrations` (seção "Deploy em homologação").
   - **Supabase local em Docker.** Abra o Docker Desktop e rode `npm run db:start` (na primeira vez baixa as imagens e demora alguns minutos). Ele aplica as migrations. Para recriar do zero, `npm run db:reset`. Os valores de `SUPABASE_DB_URL`, `SUPABASE_URL` e das chaves aparecem em `npm run db:status`. O `db:start` sobe só os serviços que o sistema usa (sem realtime, imgproxy, edge-runtime, logflare, vector e supavisor) e aplica as migrations e o `supabase/seed.sql`. Studio em http://127.0.0.1:44323 e Mailpit em http://127.0.0.1:44324.
2. Suba a API:
   ```
   npm run dev          # usa o servidor/.env (em geral, o Supabase da nuvem)
   npm run dev:local    # mesma API, apontando para o Supabase local do Docker
   ```
   O `dev` usa `node --watch` e reinicia ao salvar. O `dev:local` (`scripts/dev-local.mjs`) lê `npx supabase status -o env` e sobe a API com `SUPABASE_DB_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e `SUPABASE_SECRET_KEY` do banco local, sem mexer no `servidor/.env`. As variáveis do ambiente valem mais que o `.env`, então as chaves antigas (`SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY`) e `TICKETS_URL_PUBLICA` ficam vazias, e `TICKETS_CRON_SEGREDO` usa o valor de teste do `seed.sql`. Os e-mails do sistema vão para o Mailpit (`EMAIL_PROVEDOR=mailpit`) e o próprio Node envia a fila a cada 60 segundos (`EMAIL_ENVIO_NODE_SEGUNDOS`, se você não definir outro valor). Pré-requisito: o Docker Desktop aberto e `npm run db:start` rodado. Se o Supabase local estiver fora do ar, o script avisa e sai. Para produção, `npm start`. Para depurar, `npm run debug` (`node --inspect`) ou, no VS Code, "Run and Debug", configuração **servidor** (`.vscode/launch.json`). A configuração **testes unitários** roda `node --test tests/unit/`.
3. Teste a saúde da API:
   ```
   curl http://127.0.0.1:3000/api/v1/saude
   ```
   Resposta esperada: `{"status":"ok","versao":"v1", ...}`. Dá `503 degradado` se o banco não responde ou se o job de SLA não roda (sem `pg_cron` rodando, por exemplo).

### Telas locais

Com a API no ar:

1. Instale as dependências das telas (uma vez): `npm run web:install`.
2. Suba as telas: `npm run web:dev`. Abre em http://localhost:5173. A página usa a API em `http://127.0.0.1:3000/api/v1` (troque com `VITE_API_URL`).
3. A página abre na landing, com "Entrar como cliente", "Entrar como colaborador" e "Entrar como empresa". Não há cadastro público. Os caminhos `/entrar`, `/entrar/colaborador`, `/entrar/empresa` e `/termos` (o convite abre por `?convite=<token>`) abrem a tela direto (o Vite em `web:dev` e o Express com `web/dist` devolvem a mesma página para qualquer caminho fora de `/api`). A landing carrega o kit da Taste Skill de `web/public/taste/` só enquanto está na tela; a demonstração (`build:demo`) e a biblioteca (`build:lib`) não levam esse kit, porque usam `publicDir: false`. Para testar o login próprio, crie antes um gestor do produto (seção "Criar o gestor do produto", mais abaixo): entre com ele em "Entrar como empresa", e o painel da plataforma abre. Cadastre uma empresa assinante com o CNPJ e o e-mail do Operador. O convite chega ao Mailpit (e a tela mostra o link para copiar). O Operador aceita o convite, define a senha e entra. Ele convida a equipe em Acessos, Equipe, e os clientes em Acessos, Acessos de clientes (veja `docs/telas.md`).
4. Para usar o SSO no lugar do login próprio (segundo caminho, só local): na página, no rodapé, "Ambiente local: entrar com JWT SSO", ou gere um link com `npm run web:sso -- cliente` (ou `atendente`; o Operador não entra por SSO: vem de convite ou de transferência, e o script recusa `gestor` desde 18/12/2026). O script cria a empresa e o usuário de demonstração pela API (o atendente entra em todas as filas ativas) e imprime um link válido por 8 horas.

> Verificação (13/12/2026): o cadastro interno (gestor do produto, empresa assinante, convites de equipe e de cliente) passou na integração contra o Supabase local: `npm run test:unit` 78/78, `npm run test:api` 88/88 e pgTAP 111/111. A migration `20261214000200_cadastro_interno.sql` foi aplicada na homologação em 13/12/2026.

O `web:sso` usa o token da conta e o segredo SSO de TESTE do `seed.sql`, por isso só vale com o Supabase local (`db:reset`). Em produção, o servidor do Silva Connect gera o JWT SSO (veja `docs/telas.md`).

### Testar de verdade com várias pessoas: simulador do Silva Connect

`npm run local:connect` abre em http://localhost:5180 uma página que faz o papel do Silva Connect (a plataforma de origem). Nela você:

- cria empresas clientes e marca os produtos contratados (eles definem o FAQ que o cliente vê);
- cria pessoas: cliente (de uma empresa) ou atendente (escolhendo as filas). A opção de gestor saiu em 18/12/2026 (decisão 0022): o SSO só cria Colaborador. A lista mostra o perfil `gestor` como "Operador";
- clica em **Entrar** ao lado de qualquer pessoa da conta, e o sistema real abre logado como ela (pelo SSO);
- clica em **Plataforma** ao lado de um cliente: abre `web/plataforma.html` (em `WEB_URL`, padrão http://localhost:5173), uma página de exemplo do Silva Connect logada como esse cliente, só com o botão flutuante `<MenuSuporte>` e uma lista dos chamados recebidos por `aoCriarChamado` (id, número e assunto). Rota do simulador: `/plataforma?id=`. Serve para ver o menu do cliente e o aviso de chamado criado;
- usa a seção **Localizar chamado** (rota `/localizar`): busca por número, id do cliente (`cliente_id_externo`) ou id da empresa (`empresa_id_externo`). O simulador chama `GET /tickets` com o token da conta (que fica só no servidor do simulador) e mostra a consulta usada e os chamados achados, com o link "Abrir" (`/?chamado=<id>`).

Cada aba do navegador guarda o próprio login, então dá para ter o cliente numa aba e o atendente em outra ao mesmo tempo. Quem o Operador cadastra na tela Equipe também aparece na lista e entra pelo mesmo botão. O simulador usa os valores de TESTE do `seed.sql`, só aceita conexões da própria máquina e não existe em produção. Para começar do zero: `npm run db:reset` e depois importe o FAQ de novo (`scripts/importar-faq.mjs`).

Variáveis (opcionais): `VITE_API_URL` troca a API que a página das telas usa (padrão `http://127.0.0.1:3000/api/v1`). No `web:sso` e no simulador, `API_URL` e `WEB_URL` mudam a API e o endereço das telas.

### Demonstração sem servidor

Para mostrar as telas a alguém sem subir nada:

1. `npm run web:install` (uma vez).
2. `npm --prefix web run build:demo`.
3. Abra `web/dist-demo/sistema-tickets-demonstracao.html` no navegador (dois cliques). Funciona sem servidor e sem internet. O arquivo único tem cerca de 550 KB e pode ser enviado por e-mail.

A demonstração mostra também o protótipo do sistema completo (chat, relatórios, quadro de chamados, administração e mais; veja `docs/telas.md`), com 60 dias de histórico fictício.

Use a barra do topo para trocar de perfil (Carla, Bruno, André e Gabriela), "Como testar" para o roteiro e "Recomeçar" para limpar os dados. Os dados ficam no navegador.

Para desenvolver a demonstração, `npm --prefix web run dev:demo` (abre o navegador). `npm --prefix web run build:demo` gera o arquivo único de cerca de 550 KB.

> Atenção: a demonstração não substitui a homologação. Ela imita as regras principais com dados fictícios. O job de SLA real (encerramento automático, lembrete, alertas) e os e-mails não são simulados. O login próprio, o painel da plataforma e os convites também não: nas telas da demonstração, "Acessos de clientes" avisa que só funciona com a API real. Detalhes em `docs/telas.md`.

Portas: telas 5173 e API 3000. Portas do Supabase local (padrão do `config.jsonc`, só se usar o Docker): API 44321, banco 44322, Studio 44323, e-mail de teste (Mailpit) 44324.

> Por que 443xx e não 543xx: no Windows, o Hyper-V (usado pelo Docker Desktop e pelo WSL) reserva faixas de portas que podem pegar as portas 543xx do padrão do Supabase, e o `db:start` falha. As portas 443xx ficam fora dessas faixas. Se o `db:start` reclamar de porta em uso ou sem permissão, veja as faixas reservadas com `netsh int ipv4 show excludedportrange protocol=tcp` e escolha outras portas no `supabase/config.jsonc`. Se mudar, atualize também `SUPABASE_DB_URL`, `SUPABASE_URL` e `TICKETS_URL_PUBLICA` no `servidor/.env`.

### Ver os e-mails locais

Com `EMAIL_PROVEDOR=mailpit` e o servidor rodando, os e-mails das notificações aparecem no Mailpit, em http://127.0.0.1:44324. O `EMAIL_MAILPIT_URL` aponta para o Mailpit (padrão `http://inbucket:8025`, o nome dentro do Docker; rodando o Node fora do Docker, use `http://127.0.0.1:44324`). O link do chamado vem de `url_chamado_modelo` (no seed: um endereço local fictício). Se nada chegar, consulte `select status, ultimo_erro from tickets.email_envios`.

Quem envia a fila:

- O `pg_cron` (a cada minuto) chama `POST /api/v1/interno/emails` com o segredo `TICKETS_CRON_SEGREDO`. A URL vem do segredo `tickets_api_url` do Vault. Ela precisa ser alcançável pelo banco, e o servidor no seu computador não é.
- Por isso há o envio pelo próprio Node: defina `EMAIL_ENVIO_NODE_SEGUNDOS=60` e o servidor envia um lote da fila a cada 60 segundos.

> Atenção: o `supabase/seed.sql` ainda grava `tickets_api_url` como `http://kong:8000/functions/v1/api`, o endereço da Edge Function antiga. Com o servidor Express, o `pg_cron` local não chega à API. Use `EMAIL_ENVIO_NODE_SEGUNDOS` ou troque o segredo no Vault. O e-mail de convite (`POST /equipe/convites`) não passa pela fila: sai na hora pelo provedor, e a resposta traz o link.

O e-mail de nova senha **não** sai pelo provedor do sistema: quem manda é o Supabase Auth, com o modelo e o limite dele. Os convites (Operador, equipe e cliente) saem pelo provedor do sistema (`EMAIL_PROVEDOR`); sem provedor, a tela mostra o link do convite para copiar.

Scripts disponíveis:

| Script | O que faz |
| --- | --- |
| `npm start` | Sobe o servidor da API (`node servidor/main.js`) |
| `npm run dev` | Igual ao `start`, com `node --watch` (reinicia ao salvar) |
| `npm run dev:local` | Igual ao `dev`, mas apontando para o Supabase local do Docker (`scripts/dev-local.mjs`; exige `db:start`) |
| `npm run debug` | Sobe o servidor com `node --inspect`, para depurar |
| `npm run db:start` | Sobe o Supabase local (`supabase start`) |
| `npm run db:stop` | Para o Supabase local |
| `npm run db:status` | Mostra o estado e as URLs locais |
| `npm run db:reset` | Recria o banco local, aplica as migrations e o `seed.sql` |
| `npm run test:db` | Roda os testes do banco (pgTAP) com `supabase test db` (exige Docker) |
| `npm run test:db:local` | Roda os testes pgTAP num Postgres temporário na memória (PGlite), em cerca de 10 segundos, sem Docker e sem nuvem (`scripts/pgtap-local.mjs`). `-- 19_` roda só os arquivos com esse nome |
| `npm run test:e2e` | Compila as telas e roda os testes de tela e de e-mail no Playwright (veja "Testes de tela") |
| `npm run test:db:nuvem` | Roda os mesmos testes pgTAP direto no banco de `SUPABASE_DB_URL` (`servidor/.env`), sem Docker (`scripts/pgtap-nuvem.mjs`). Cada arquivo termina em rollback |
| `npm run test:unit` | Testes unitários (`tests/unit/*.test.js`, Node). Não precisam de Supabase |
| `npm run test:api` | Testes de integração da API (`tests/api`). Exigem o servidor no ar e um banco com as migrations |
| `npm run web:install` | Instala as dependências das telas (`web/`) |
| `npm run web:dev` | Sobe as telas em http://localhost:5173 |
| `npm run test:desempenho` | Mede `GET /tickets` com 10 mil chamados na "Conta de Teste" local (veja Testes) |
| `npm --prefix web run build:lib` | Gera a biblioteca das telas em `web/dist-lib/` (veja `docs/telas.md`) |
| `npm --prefix web run build:demo` | Gera a demonstração sem servidor em `web/dist-demo/sistema-tickets-demonstracao.html` (veja abaixo) |
| `npm --prefix web run dev:demo` | Sobe a demonstração em modo de desenvolvimento |
| `npm run web:build` | Gera o build das telas em `web/dist/`. O servidor Express entrega essa pasta se ela existir. Leva junto `web/public/` (kit da landing, `landing.css`, `share.jpg` e `favicon.svg`, cerca de 920 KB). Não confere tipos (não há TypeScript) |
| `npm run web:sso -- <perfil>` | Imprime o link de acesso local pelo SSO (`cliente` ou `atendente`) |
| `npm run local:connect` | Simulador local do Silva Connect em http://localhost:5180: cria empresas e pessoas, entra como cada uma, abre a página de exemplo com o `<MenuSuporte>` (Plataforma) e localiza chamados (Localizar chamado) |
| `npm run build` | Instala as dependências das telas e gera `web/dist/` (usado na publicação) |
| `npm run docs:comprimir` | Traz os documentos do Storage para o banco, comprimidos. `-- --simular` só conta; `-- --apagar-originais` apaga do Storage de forma permanente. Usa o `servidor/.env` |
| `npm run homolog:link` | Liga o repositório ao projeto de homologação |
| `npm run homolog:migrations` | Envia as migrations pendentes ao projeto de homologação (`supabase db push --remote`) |

Saíram em 12/12/2026: `npm run functions:serve` (a API não é mais Edge Function) e `npm run homolog:deploy`.

## Banco e migrations

- As migrations ficam em `supabase/migrations/`, em ordem: `base`, `contas_e_pessoas`, `configuracao`, `tickets`, `rls`, `motor_sla`, `jobs_pg_cron`, `api_autenticacao_e_anexos`, `emails`, `lgpd_limite_saude` e `nomes_dos_niveis`. A `jobs_pg_cron` agenda o job de SLA no `pg_cron` (a cada minuto), que passa a rodar assim que o banco local sobe. A `api_autenticacao_e_anexos` cria as funções de autenticação da API, a `criar_conta` e o bucket `ticket-anexos`. Depois vêm `papeis_politicas_avaliacoes`, `chat_chatbots`, `relatorios`, `base_conhecimento` `20261213000100_login_autonomo.sql` (login próprio: `auth_id`, Dono, convites e as funções de login), `20261214000100_cnpj.sql` (CNPJ) e, a mais nova, `20261214000200_cadastro_interno.sql` (gestor do produto, convites de cliente, papel Administrador removido; veja `docs/modelo-de-dados.md`).
- A migration `20261225000100_politicas_de_chamados.sql` (políticas de chamados, decisão 0027; só funções) foi aplicada na homologação em 18/12/2026, por ordem do usuário. As migrations do login autônomo e do CNPJ estão na homologação e no Supabase local. A `20261214000200_cadastro_interno.sql` também (homologação em 13/12/2026; pgTAP 111/111 no local). A `20261223000100_cnpj_no_aceite.sql` (CNPJ no aceite do convite, decisão 0025) e a `20261224000100_aba_clientes.sql` (aba Clientes, decisão 0026) foram aplicadas na homologação em 18/12/2026, por ordem do usuário; depois delas, `npm run test:db:nuvem` passou os 15 arquivos (283 testes).
- `npm run db:reset` recria o banco local, aplica as migrations e roda o `supabase/seed.sql`.
- Os seeds só rodam localmente. Em homologação e produção não rodam.

### Dados de seed locais

O `seed.sql` cria:

- Conta Grupo Silva (`slug` `grupo-silva`).
- "Conta de Teste" (`slug` `conta-teste`), criada com `tickets.criar_conta`. Serve para os testes de isolamento entre contas da API.
- Calendário "Horário comercial", segunda a sexta, 9h às 18h.
- 9 feriados nacionais recorrentes e a Sexta-feira Santa de 2026 e 2027. Carnaval e Corpus Christi não estão cadastrados (> A confirmar: [A DEFINIR]).
- Filas Básico (N1), Intermediário (N2) e Avançado (N3).
- Políticas de SLA de 24, 48 e 72 horas, com alerta em 80%.
- As 8 categorias iniciais. Campos extras todos não obrigatórios. Artigos sugeridos vazios.
- Configurações padrão: 5 dias para encerramento automático, 7 para reabertura, anexo de até 20 MB.

O token e o segredo do SSO das duas contas do seed são valores de teste. Estão no `seed.sql` e servem só para o ambiente local. Nunca use esses valores fora dele.

O seed não cria empresas clientes nem usuários.

## Testes

Testes do banco, com pgTAP, em `supabase/tests/database/`. Com o Supabase local rodando:

```
npm run test:db
```

O script roda `supabase test db`. Sem Docker, use `npm run test:db:nuvem`: ele lê `servidor/.env`, roda cada arquivo de `supabase/tests/database/` em ordem, dentro de uma transação que termina em `rollback` (nada fica gravado), e imprime quantos testes passaram por arquivo. Sai com código 1 se algum falhar. Cuidado: ele roda no banco que `SUPABASE_DB_URL` indicar. Até 11/12/2026 eram 71 testes em 6 arquivos. Agora há 7 arquivos: o `04_papeis.test.sql` foi ajustado (conta nova nasce com 5 papéis, com o Dono) e o `07_login_autonomo.test.sql` (16 testes planejados) é novo. **Nenhum dos dois foi executado** depois da mudança, porque não há banco. Cada arquivo roda dentro de uma transação que é desfeita no fim.

`01_multiempresa.test.sql` (12 testes) confere:

- Referência entre contas é recusada (chave estrangeira composta).
- Usuário cliente sem empresa é recusado.
- Isolamento de leitura, gravação e alteração entre contas.
- Numeração dos chamados: 1 e 2 na conta A, 1 na conta B.
- Eventos imutáveis (nem a API nem o dono alteram ou apagam).

`03_emails.test.sql` (16 testes planejados desde 18/12/2026) cobre a fila de e-mails: quais tipos enfileiram, as chaves de `email.notificar_*` e `atendente.email_ao_ser_atribuido`, o e-mail do chamado que o time abriu, usuário inativo, texto (previsão no fuso da conta, link e remetente), reenvio com espera, status `falhou` na 5ª tentativa e `enviado`.

`02_motor_sla.test.sql` (24 testes planejados desde 18/12/2026, com o caso de "Encerrar chamados parados" desligado) cobre os casos 1 a 9, 15 e 16 da seção 15 do escopo:

- Vencimento em horas úteis: fim de semana, feriado e pausa de almoço. Exemplo: Básico (N1) aberto na sexta 16h vence na quarta 13h.
- Pausa e retomada em "Aguardando cliente".
- Escalação e reabertura, com o evento `sla_recalculado`.
- Alerta e vencimento pelo job, sem duplicar ao rodar duas vezes.
- Lembrete e encerramento automático após 5 dias úteis, e fechamento de "Resolvido" após 7 dias corridos.

`04_papeis.test.sql` (17 testes desde 18/12/2026; eram 10) cobre a fase 1 do sistema completo e a decisão 0022: conta nova recebe só os 2 papéis (Dono e Atendente), nenhuma conta ficou com outro papel, toda a equipe tem papel e só o Operador tem o perfil `gestor`, `criar_papeis_padrao` idempotente, o banco recusa outro papel (`23514`) e recusa permissão `admin.*` no Colaborador, o Operador pode dar as outras permissões, perfil `gestor` vindo de fora vira Colaborador, o perfil acompanha o papel (vira Dono, administra; deixa de ser, não administra), papel de outra conta recusado (`23503`), e isolamento por conta (papéis, log de acessos e criação de papel em outra conta).

`06_base_conhecimento.test.sql` (8 testes) cobre a base de conhecimento: as quatro tabelas, o isolamento por conta e as referências entre contas.

`07_login_autonomo.test.sql` (26 testes) cobre o cadastro interno e o login: `gestores_produto` sem acesso para `tickets_api`, `plataforma_criar_conta` (conta, papéis, filas, SLA de 24/48/72 horas, horário e feriados padrão, `criada_por_gestor_id`, CNPJ repetido com a dica `cnpj_ja_cadastrado`), convites de equipe e de cliente (`papel_id` ou `empresa_cliente_id`, nunca os dois, um pendente por e-mail e empresa cliente), `convite_por_hash`, `identidade_existe`, e-mail em minúsculas, um vínculo de equipe ativo por pessoa (`23505`), `equipe_em_outra_conta`, cliente em outra empresa, `vinculos_da_identidade`, Administrador convertido em Gestor, funções antigas removidas (`criar_conta_autonoma`, `codigo_cliente_por_hash`) e isolamento (a Empresa B não vê convites da A).

`14_cnpj_no_aceite.test.sql` (14 testes, 18/12/2026) cobre a migration `20261223000100` (decisão 0025): `convite_por_hash` devolve o `tipo` e o convite de cliente sem empresa, o índice recusa dois pendentes iguais (`23505`), o check recusa convite de equipe sem papel e de cliente com papel (`23514`), o gatilho `convite_definir_tipo` classifica o convite gravado como antes, o aceite marca `convite_aceito_em` da empresa uma só vez, a outra conta não vê os convites (RLS), a API grava `telefone` e `cargo_na_empresa` e o convite passa a apontar para a empresa criada.

`08_cnpj.test.sql` (14 testes) cobre o cadastro com CNPJ: o mesmo CNPJ em duas contas é aceito, repetido na mesma conta dá `23505`, o CNPJ só aceita o formato normalizado e a origem só os três valores, a API (`tickets_api`) vê só as empresas da própria conta e edita nicho e responsável da conta, não lê o cache `cnpj_consultas` direto (`42501`), grava e lê o cache pelas funções, não executa `cnpj_cache_limpar` (`42501`), e a limpeza apaga só o CNPJ com mais de 30 dias sem conta nem empresa cliente. Passa no Supabase local; a migration `20261214000100_cnpj.sql` foi aplicada na homologação em 13/12/2026.

`05_chat.test.sql` (8 testes) cobre a fase 2: numeração das conversas por conta, um chat aberto por cliente, "em atendimento" exige atendente, ordem das mensagens na mesma transação, isolamento por conta e mensagens que a API não pode apagar.

`09_documentos.test.sql` (25 testes desde 18/12/2026; eram 27) cobre Meus documentos (14/12/2026): os papéis padrão têm as chaves `documentos.*` (Dono as duas, Atendente nenhuma; os testes do Gestor e do Supervisor saíram em 18/12/2026), a materialização do modelo (empresa existente e empresa nova pelo gatilho), a adoção de pasta extra com o mesmo nome, as chaves estrangeiras compostas (pasta e documento só da própria empresa), nomes únicos entre irmãs, arquivar no modelo, o colaborador responsável que sai quando a pessoa é desativada e o isolamento por conta (RLS) das quatro tabelas novas. Passou na homologação (138/138 no total, rodando a migration dentro de uma transação desfeita, antes da aplicação definitiva). Não foi rodado no Supabase local.

`11_tramites_prazos_email.test.sql` (37 testes planejados desde 18/12/2026) cobre a migration `20261218000100` (17/12/2026): a data esperada (passada e além de 1 ano recusadas, hoje aceito, opcional), a prorrogação (prazo original guardado e mantido na segunda prorrogação, alerta refeito e sem repetir, histórico e evento, recusa de prazo menor), a pausa depois de prorrogar e prorrogando durante a pausa, o prazo nunca antes da data prometida, escalar ou reabrir limpando o original e mantendo a contagem, o e-mail do prazo alterado, a conversa única por pessoa, `emails_recebidos` sem duplicar (mesmo aviso e mesmo `Message-ID`), o token do chamado, o isolamento por conta e que a prorrogação não se altera nem se apaga. > A confirmar: o resultado da execução; este documento não registra nenhuma rodada.

`12_quem_responde.test.sql` (14 testes planejados) cobre a migration `20261219000100` (17/12/2026, decisão 0021): os cinco cargos padrão com `atende_contatos` e `atende_chamados`, a função `responde_chamados`, e os gatilhos que recusam responsável e resposta pública de quem não tem cargo de chamados. Nenhuma rodada está registrada aqui. > A confirmar: o resultado. A migration foi aplicada na homologação em 17/12/2026, mas este teste não rodou lá. Desde a migration `20261220000100` o teste confere o cargo Encarregado no lugar do Responsável e que a Auditoria não é mais responsável por chamado nem responde ao cliente (a troca é recusada com o código `23514`).

Os testes passam `p_agora` fixo (dezembro de 2026) para o resultado não depender do relógio.

### Testes de tela (Playwright)

`npm run test:e2e` compila as telas e roda os testes da pasta `e2e/` no Edge do Windows. O sistema sobe sozinho e some no fim: banco temporário na memória com as migrations e o seed, o servidor Express de verdade, uma caixa de entrada e um Supabase Auth de mentira. Nada toca a homologação nem a produção, e nenhum e-mail sai do computador.

- `emails-dos-chamados.spec.js`: cada acontecimento do chamado que manda (ou não pode mandar) e-mail: quem recebe, assunto, texto, link e aparência.
- `chamados.spec.js`, `contatos.spec.js`, `gestao.spec.js` e `acesso.spec.js`: as funcionalidades, pelas telas e pela API.
- `seguranca.spec.js`: tentativas de invasão. Cada teste é um ataque, e passar quer dizer que o sistema barrou. Só no sistema de teste.
- `telas.spec.js`: cada papel abre todas as telas do menu, no computador e no celular. Nenhuma pode dar erro nem passar da largura.

Um arquivo só: `npx playwright test gestao` (antes, `npm run web:build` se as telas mudaram). Relatório com as fotos dos e-mails: `npx playwright show-report`. `E2E_FOTOS=<pasta>` guarda uma foto de cada tela. Com mais de 3 GB de memória livre rodam dois sistemas ao mesmo tempo; `E2E_SISTEMAS=1` força um só.

### Testes unitários

`npm run test:unit` roda 149 testes, sem Supabase (149/149 em 18/12/2026; eram 92 em 14/12/2026 e 78 em 13/12/2026). A lista abaixo é a de 14/12/2026, com a contagem de `acesso.test.js` atualizada: 14 de `tests/unit/documentos.test.js` (Meus documentos: quem pode o quê, nomes, árvore com contagem recursiva e ordem, ciclo ao mover), 12 de `tests/unit/cnpj.test.js` (CNPJ numérico e alfanumérico, dígitos verificadores, situação, LGPD e consulta falsa), 20 de `tests/unit/acesso.test.js` (hierarquia Operador (Dono) > Colaborador, convidar só Colaborador, desvincular e gerir clientes, perfil pelo papel, prazos dos convites, validação da empresa nova, limitador por IP e leitura dos erros do Supabase Auth), 1 de `tests/unit/codigos-erro.test.js` (todo código de erro da API está na tabela do guia), 7 de `tests/unit/email.test.js` (validação de e-mail: normalização, formato, limites de tamanho e caracteres de cabeçalho), 5 de `tests/unit/arquivos.test.js` (conferência do conteúdo dos anexos pela assinatura, SVG e HTML recusados), 4 de `tests/unit/mascarar.test.js` (mascaramento de chaves e senhas em textos), 9 de `tests/unit/metricas.test.js` (KPIs de chamados, de satisfação e do chat, período anterior, série diária no fuso da conta, os 30 relatórios, personalizados e CSV), 11 de `tests/unit/conhecimento.test.js` (visibilidade por produto, busca e validação do artigo), 3 de `tests/unit/chatbot.test.js` (bloco `artigo` do chatbot) e 8 de `tests/unit/distribuicao.test.js` (rodízio, menos ocupado, só online, limite por atendente, desativada, sem candidatos e validação da configuração).

### Testes do CNPJ

Cadastro com CNPJ, Etapa 1 (13/12/2026).

- **Unitários:** `tests/unit/cnpj.test.js` (12 testes, sem banco): CNPJ numérico e alfanumérico (dígitos com ASCII − 48), máscara e raiz, situação regular e irregular, conversão da BrasilAPI para a lista fixa (sem o quadro de sócios), MEI e empresário individual (CPF mascarado, sem contato), resumo público e consulta falsa. A conferência do CNPJ do cliente final (`conferirCnpjCliente`) saiu com o cadastro interno. `tests/unit/acesso.test.js` cobre `validarEmpresaNova` e a senha com caractere especial.
- **Banco:** `08_cnpj.test.sql` (14 testes, veja acima).
- **Integração:** `tests/api/cnpj.test.mjs`. Rodar com `node --test tests/api/cnpj.test.mjs`, **com o servidor local no ar com estas variáveis**: `CNPJ_PROVEDOR=falso` (dados fictícios, sem rede) e `TICKETS_PROXY_CONFIAVEL=1` (cada cliente do teste manda um `X-Forwarded-For` próprio, para não estourar o limite de tentativas de login por IP). No ambiente local do Docker: `CNPJ_PROVEDOR=falso TICKETS_PROXY_CONFIAVEL=1 npm run dev:local`.
  - Roda sem Supabase Auth: CNPJ inválido e vazio, o erro de lote (`dados[1].cnpj`), a rota interna recusando segredo errado e `POST /cnpj/consultar` recusando quem não tem sessão. Esses precisam do banco com o `seed.sql` (token da conta de teste).
  - O fluxo completo (gestor cadastra a empresa com CNPJ, empresa cliente, matriz e filial, conta sem CNPJ, CNPJ irregular e bloqueio) exige `TESTE_SUPABASE_URL` e `TESTE_SERVICE_ROLE_KEY` (a URL do projeto e a chave de serviço do Supabase que a API usa; o teste cria as identidades já confirmadas) e `TESTE_DB_URL` (a conexão do banco, onde o teste grava o gestor do produto em `tickets.gestores_produto`). Sem elas, o teste é pulado.
  - O teste "CNPJ vindo da sincronização" (a rotina completa os dados da Receita) exige também `TESTE_CRON_SEGREDO`, igual ao `TICKETS_CRON_SEGREDO` do servidor. Sem ele, é pulado.
  - `npm run test:api` (que roda `tests/api/*.test.mjs`) inclui este arquivo. Com o servidor sem `CNPJ_PROVEDOR=falso`, as consultas vão à BrasilAPI de verdade e os testes, que esperam dados fictícios, falham.
  - Não use essas variáveis nem `CNPJ_PROVEDOR=falso` contra um banco com dados reais (veja a nota sobre o cache em "Variáveis de ambiente").

#### Testes da aba Clientes

Desde 18/12/2026 (migration `20261224000100_aba_clientes.sql`, decisão 0026). A migration foi aplicada na homologação em 18/12/2026. Rodada do mesmo dia na homologação: pgTAP 17 de 17 e API 7 de 7.

- **pgTAP:** `supabase/tests/database/15_aba_clientes.test.sql` (17 testes planejados): cadência padrão de 7 dias, checks de produto, função, canal, cadência e datas do contrato, histórico só com inserção e leitura, checklist com itens válidos, e a outra conta sem ver nada (RLS).
- **Integração:** `tests/api/clientes.test.mjs` (7 testes).
- **Unitários:** `tests/unit/clientes.test.js` (12 testes: linhas, filtros, ordem, checklist e textos) e `tests/unit/saude-cliente.test.js` (6 testes).
- **Chamados do Encarregado (18/12/2026):** `tests/api/cargos.test.mjs` (teste novo "todo Encarregado vê, assume, responde e resolve qualquer chamado, sem carteira e sem fila") e `tests/api/distribuicao.test.mjs` (teste ajustado). Não precisam de migration nova.

#### Testes do CNPJ no aceite do convite

Desde 18/12/2026 (migration `20261223000100_cnpj_no_aceite.sql`, decisão 0025). A migration foi aplicada na homologação em 18/12/2026. Rodada do mesmo dia na homologação: pgTAP 14 de 14 e API 6 de 6.

- **Integração:** `tests/api/cnpj-aceite.test.mjs` (6 testes): convite só com e-mail e aceite que cria a empresa com a razão social; CNPJ que a conta já tem (`409 cnpj_ja_cadastrado`, um aviso só, e nenhum login criado); Receita fora do ar (`502 servico_cnpj`, depois aceite com `empresa_nome`); bloqueio de CNPJ irregular ligado e desligado; convite pela empresa, que ignora o CNPJ do corpo; convite sem empresa revogado ao convidar de novo. Rodar com as variáveis dos testes de login (`TESTE_SUPABASE_URL`, `TESTE_SERVICE_ROLE_KEY` e `TESTE_DB_URL`, em `tests/api/_plataforma.mjs`) e a API com `CNPJ_PROVEDOR=falso` e `TICKETS_PROXY_CONFIAVEL=1`. No provedor falso, a raiz de CNPJ `97` imita a Receita fora do ar e a `99` volta BAIXADA.
- **Unitário:** `tests/unit/email-convite.test.js` ganhou um teste: o convite de cliente sem empresa pede para ter o CNPJ em mãos e não cita "Sua empresa".
- **Conferido em 18/12/2026**, numa transação desfeita no fim (nada gravado): pgTAP 14/14, API 16/16 somando `cnpj-aceite`, `login` e `cnpj`, e unitários 165/165.

### Testes de trâmites, prazos e resposta por e-mail

Desde 17/12/2026 (decisão 0020). Nenhuma rodada está registrada aqui. > A confirmar: o resultado de cada item abaixo.

- **Unitários:** `tests/unit/prazos.test.js` (data esperada: de hoje a 1 ano, ano bissexto, hoje no fuso da conta), `tests/unit/email-entrada.test.js` (texto novo sem citação e assinatura, resposta automática, endereço e token no destinatário, token do chamado e assinatura do webhook) e o teste de prazo em `tests/unit/metricas.test.js` (`situacaoPrazo` e o relatório `sla-atendentes`). Sem banco: `node --test tests/unit/prazos.test.js tests/unit/email-entrada.test.js tests/unit/metricas.test.js`.
- **Banco:** `11_tramites_prazos_email.test.sql`, veja acima. O `03_emails.test.sql` foi ajustado ao assunto novo. Em 17/12/2026 o teste de prorrogação passou a esperar que `sla_vencido` continue verdadeiro depois de prorrogar um chamado já vencido.
- **Integração:** `tests/api/tramites.test.mjs`. Rodar com `node --test tests/api/tramites.test.mjs`, com o servidor no ar (`TICKETS_PROXY_CONFIAVEL=1`, como nos outros). Os testes de data esperada e de prorrogação rodam com o ambiente normal de teste. Os de **resposta por e-mail** só rodam, senão são pulados, se o servidor foi iniciado com `EMAIL_ENTRADA_PROVEDOR=falso`, um `EMAIL_ENTRADA_DOMINIO` (o teste usa o mesmo valor, ou `entrada.exemplo.com`) e um `EMAIL_WEBHOOK_SEGREDO`, e se o teste recebe o **mesmo** `EMAIL_WEBHOOK_SEGREDO` e `TESTE_DB_URL` (para ler o token do chamado). Ele esvazia a fila de e-mails por `POST /interno/emails` (é no envio que o chamado ganha o token), então o servidor precisa estar com `TICKETS_CRON_SEGREDO` igual a `TESTE_CRON_SEGREDO` (padrão do `seed.sql`). O teste dos cabeçalhos da conversa só confere o que o `MAILPIT_URL` devolver.
  - Use `EMAIL_ENTRADA_PROVEDOR=falso` só em banco de teste: o conteúdo do e-mail vem no próprio webhook.

### Testes de Meus documentos

Meus documentos, fase 1 (14/12/2026).

- **Unitários:** `tests/unit/documentos.test.js` (14 testes, sem banco).
- **Banco:** `09_documentos.test.sql` (27 testes, veja acima).
- **Integração:** `tests/api/documentos.test.mjs`. Rodar com `node --test tests/api/documentos.test.mjs`, com o servidor no ar (`CNPJ_PROVEDOR=falso` e `TICKETS_PROXY_CONFIAVEL=1`, como nos testes do CNPJ). O teste principal (modelo de pastas, envio, isolamento entre empresas, lixeira, apagar de vez e eventos) exige `TESTE_SUPABASE_URL`, `TESTE_SERVICE_ROLE_KEY` e `TESTE_DB_URL`; sem elas, é pulado. O teste "token da conta é recusado nas rotas de documentos" usa o token da conta de teste (o do `seed.sql` no local, ou o da conta criada por `tests/api/_ambiente.mjs` com `TESTE_DB_URL`).
- **Conferido em 14/12/2026:** `tests/api/documentos.test.mjs` contra a homologação: o teste principal passou. O teste da recusa do token da conta deu `401` (o token do `seed.sql` não existe na homologação), então a recusa `403` **não foi provada** lá. O resto da suíte de API (`npm run test:api`) e os testes no Docker local não rodaram nesta mudança (falta de memória na máquina de 8 GB).
- Builds `npm --prefix web run build` e `build:demo` passaram.

### Testes de quem responde chamados e de Contatos

Desde 17/12/2026 (decisão 0021). Nenhuma rodada completa está registrada aqui. > A confirmar: o resultado de cada item.

- **Unitários:** `tests/unit/distribuicao.test.js` (só quem responde chamados recebe; `escolherDaCarteira`) e `tests/unit/contatos.test.js` (regras de Contatos em `web/src/demo/rotasContatos.js`: briefing, avisos de transferência, ordem dos assuntos, filtros e quem responde). Sem banco. Os dois passaram em 17/12/2026 na máquina do documentador (25 testes, em conjunto).
- **Banco:** `12_quem_responde.test.sql`, veja acima.
- **Integração:** `tests/api/cargos.test.mjs` (os cinco cargos, `GET /me` com `responde`, quem responde, assume e resolve, distribuição pela carteira e pela fila) e ajustes em `tests/api/api.test.mjs`. Rodar com o servidor no ar, como os outros.

#### Testes do back-end de Contatos

Desde 18/12/2026 (migration `20261222000100_contatos.sql`, **aplicada na homologação em 18/12/2026**). Rodada de 18/12/2026 na homologação: 15 de 15 em `tests/api/contatos.test.mjs` e 34 de 34 em `13_contatos.test.sql`.

- **Banco:** `supabase/tests/database/13_contatos.test.sql` (34 testes planejados: assuntos padrão, entrega na PM, quem pode ser responsável e quem pode responder, conversa que não se altera e isolamento por conta). `npm run test:db` (Docker) ou `npm run test:db:nuvem`.
- **Integração:** `tests/api/contatos.test.mjs` (15 testes: conversa gravada na hora, resposta liberada só com a transferência, cliente sem PM, quem abre contato, visão do cliente, lista com filtros, arquivos, briefing, sino, assuntos, exportação LGPD e o módulo em `GET /me`). Rodar com `node --test tests/api/contatos.test.mjs`, com o servidor no ar. As pessoas entram por SSO e o token da conta vale como Operador. Os testes de arquivo precisam do Storage configurado (`SUPABASE_URL` e a chave secreta no `servidor/.env`); o aviso por e-mail só sai com `EMAIL_PROVEDOR` ligado (com `desligado`, nada é enviado).
- **Unitário:** `tests/unit/contatos.test.js` continua testando as rotas em memória da demonstração (`web/src/demo/rotasContatos.js`), que precisam seguir as do servidor.

### Testes das políticas de chamados e da saída da equipe

Desde 18/12/2026 (decisão 0027; migration `20261225000100_politicas_de_chamados.sql`, **aplicada na homologação em 18/12/2026**, por ordem do usuário; só troca as funções `montar_email`, `enfileirar_email` e `processar_sla`). Nenhuma rodada completa está registrada aqui. > A confirmar: o resultado da suíte inteira, que ainda rodava quando este texto foi escrito.

- **Banco:** `02_motor_sla.test.sql` (24 testes planejados), `03_emails.test.sql` (16) e `11_tramites_prazos_email.test.sql` (37), ajustados à migration nova.
- **Integração:** `tests/api/politicas-chamados.test.mjs` (9 testes: previsão escondida do cliente, histórico de situação, nota e NPS, aviso aos clientes da empresa quando o time abre o chamado, mensagem ao resolver, encerrar pelo cliente, salvar uma chave sem mexer nas outras, justificativa com o prazo vencido) e `tests/api/saida-da-equipe.test.mjs` (10 testes: contatos e chamados devolvidos ao trocar a PM, perder o cargo, sair da equipe ou transferir o papel de Operador; cada cliente vendo só os chamados dele; convites do mesmo e-mail; log de acessos por pessoa). Mais um caso em `tests/api/clientes.test.mjs` ("Ver pastas": `ve_documentos` na tabela) e ajustes em `api.test.mjs`, `contatos.test.mjs`, `fase1.test.mjs` e `tramites.test.mjs` para "nada reabre". Rodar com `node --test <arquivo>`, com o servidor no ar.
- **Unitários:** `tests/unit/avaliacao.test.js` (1 teste: a nota só depois de resolver, dentro dos dias e com a pesquisa ligada) e um caso novo em `tests/unit/prazos.test.js` (`prazoPassou`).

### Testes da API

`npm run test:api` roda 88 testes de integração, em `tests/api/email.test.mjs` (2 testes: `POST /usuarios` recusa e-mail inválido e grava o normalizado), `tests/api/seguranca.test.mjs` (14 testes: limites de `admin.equipe`, perfil do SSO e de `POST /usuarios`, saída das filas, rotas por permissão do papel, anexo SVG e HTML disfarçado recusados, download forçado e fuso inválido em `PUT /admin/conta`), `tests/api/api.test.mjs`, `tests/api/limite.test.mjs`, `tests/api/fase1.test.mjs` (papéis, equipe, status, políticas, avaliações e log de acessos; 8 testes) e `tests/api/fase2.test.mjs` (chat: fila e visibilidade, aceitar, limite, encerrar e avaliar, transferir e converter em chamado, chatbot e configuração; 5 testes) `tests/api/fase3.test.mjs` (permissões, painel com filtros, catálogo dos 30 relatórios, personalizados e exportação sem fórmulas nem segredos; 5 testes) e `tests/api/conhecimento.test.mjs` (base de conhecimento: visibilidade do cliente por produto e rascunho, busca, visualização e votos, permissão para editar, importação sem duplicar e troca de produtos da empresa; 9 testes). `tests/api/distribuicao.test.mjs` (12 testes: configuração e permissão, os três modos, só online, limite, painel por fila, evento sem autor, visibilidade do atendente, filtro `atribuicao` e a aba Cliente do chamado, com fila e categoria próprias para não mexer nos outros chamados). Em `fase1.test.mjs` há também o teste de `GET /equipe/{id}/atividade` (agora 9 testes) e `tests/api/integracao.test.mjs` (6 testes: abertura devolve id e número, `GET /tickets?numero=` com e sem `#`, `id_externo` do cliente e da empresa no chamado, filtros `cliente_id_externo` e `empresa_id_externo`, número inválido recusado com `400` no campo `numero`, e cliente que só acha os chamados da própria empresa), com ajudantes em `tests/api/_comum.mjs`, um arquivo de cada vez (`--test-concurrency=1`). Antes, deixe rodando o banco com as migrations e o servidor (`npm run dev`, com o `servidor/.env` preenchido). Eles usam os tokens de teste do `seed.sql` (só local) e, se preciso, `API_URL` para apontar para outra base (padrão `http://127.0.0.1:3000/api/v1`). Ou seja, precisam de um banco com o `seed.sql` aplicado, que hoje só o Supabase local (`db:reset`) oferece. Cobrem os casos 10, 11, 12, 13, 14, 17 e 18 da seção 15 do escopo, mais o fluxo completo do chamado, permissões e ordenação da fila. O teste de e-mails exige o Mailpit local (`MAILPIT_URL` muda o endereço): ele confere que a rota interna recusa segredo errado, esvazia a fila de envios em lotes de 50 (até 40 chamadas) e só então confere que o e-mail chegou. Sem isso, a fila acumulada no banco local podia deixar o e-mail do teste para um lote seguinte.

#### Contra a homologação (ou outro banco sem o seed)

Com `TESTE_DB_URL` definida, os testes não dependem do `seed.sql`. Cada arquivo de `tests/api` (o `node --test` roda cada um num processo) cria, por conexão direta ao banco, duas contas novas "Teste automatizado <data> principal" e "... outra conta" (slug `teste-automatizado-<aleatório>`), com token da conta e segredo do SSO aleatórios gerados na hora, e o mesmo conteúdo que o seed dá a cada uma (`tickets.criar_conta`; a principal também ganha os feriados, as 8 categorias e o link do chamado). Quem faz isso é `tests/api/_ambiente.mjs`, que o `_comum.mjs` reexporta (`TOKEN_CONTA`, `TOKEN_OUTRA_CONTA`, `SEGREDO_SSO`, `SLUG_CONTA`, `CONTA_ID` etc.). No fim de cada arquivo, ele apaga essas contas e tudo delas, mais as contas, os gestores do produto ("Teste automatizado gestor ...") e as identidades do Auth que os testes do painel criaram, os arquivos do Storage sob `<conta_id>/` e o cache de CNPJ do provedor `falso` sem uso. Sem `TESTE_DB_URL`, valem as contas fixas do seed local, como antes. `TESTE_MANTER_CONTAS=1` deixa as contas no fim (para investigar uma falha).

1. Suba uma API de teste com o `servidor/.env` da homologação, sem mexer na porta 3000: `PORT=3001 CNPJ_PROVEDOR=falso TICKETS_PROXY_CONFIAVEL=1 node servidor/main.js`. Não ligue `CNPJ_REVALIDAR_NODE_HORAS` nela: com o provedor falso, a rotina gravaria dados fictícios nas contas de verdade.
2. Em outro terminal, defina `API_URL=http://127.0.0.1:3001/api/v1`, `TESTE_DB_URL` (= `SUPABASE_DB_URL`), `TESTE_SUPABASE_URL` (= `SUPABASE_URL`) e `TESTE_SERVICE_ROLE_KEY` (= `SUPABASE_SECRET_KEY`) e rode `npm run test:api`.
3. Se a rodada cair no meio, limpe o que sobrou: `node --env-file=servidor/.env scripts/limpar-contas-teste.mjs --dry-run` lista e, sem `--dry-run`, apaga. O script só apaga conta com nome "Teste automatizado " e slug `teste-automatizado-`, ou cadastrada por um gestor de teste (nome "Teste automatizado ", e-mail `@exemplo.com`), e identidade `@exemplo.com` sem vínculo restante. Não rode durante a suíte.

Na homologação ficam pulados dois testes: "e-mails: o job entrega no Mailpit" (o servidor da homologação não usa o segredo do cron do seed nem envia pelo Mailpit; com `TESTE_CRON_SEGREDO` igual ao `TICKETS_CRON_SEGREDO` do servidor e `EMAIL_PROVEDOR=mailpit` ele roda) e "CNPJ vindo da sincronização" (sem `TESTE_CRON_SEGREDO`; e, mesmo com ele, pulado quando `TESTE_DB_URL` não é `127.0.0.1`/`localhost`, porque `/interno/cnpj/revalidar` preenche os CNPJs pendentes de todas as contas).

> Conferido em 14/12/2026 contra a homologação (API na porta 3001 com `CNPJ_PROVEDOR=falso` e `TICKETS_PROXY_CONFIAVEL=1`): `npm run test:api` com 91 testes, 89 passando, 0 falhas e 2 pulados (os dois acima). Depois da rodada, nenhuma conta "Teste automatizado" nem identidade, gestor ou arquivo de teste sobrou.

> Conferido em 10/12/2026: 47 testes unitários e 71 de API passando no ambiente local.
> Atualização de 13/12/2026, depois do cadastro interno: pgTAP 111/111 no Supabase local (8 arquivos: 12, 23, 10, 10, 8, 8, 26 e 14 testes); testes de API 88/88 no local. Na nuvem, falta aplicar a migration `20261214000200_cadastro_interno.sql`. Os parágrafos abaixo descrevem estados anteriores.

> Conferido em 13/12/2026: `npm run test:unit` 78/78; `npm run test:api` 88/88 contra a API local (Supabase local, `CNPJ_PROVEDOR=falso`, `TICKETS_PROXY_CONFIAVEL=1`, `EMAIL_PROVEDOR=mailpit` com `EMAIL_MAILPIT_URL=http://127.0.0.1:44324`, e `TESTE_SUPABASE_URL`, `TESTE_SERVICE_ROLE_KEY`, `TESTE_DB_URL` e `TESTE_CRON_SEGREDO` preenchidos); pgTAP 111/111 no local; build e `build:demo` ok. `tests/api/login.test.mjs` tem testes de validação, que respondem sem tocar no Supabase, e o fluxo completo (gestor do produto cadastra a empresa; Dono, equipe e cliente entram por convite; um vínculo de equipe por vez), que exige `TESTE_SUPABASE_URL`, `TESTE_SERVICE_ROLE_KEY` e `TESTE_DB_URL` e é pulado sem eles. Os ajudantes ficam em `tests/api/_plataforma.mjs`.
> Conferido em 11/12/2026 (antes da troca de stack): 48 unitários (inclui `tests/unit/codigos-erro.test.js`, que garante que todo código de erro da API está na tabela do guia) e 77 de API passando, com os 6 novos de `tests/api/integracao.test.mjs`.

O teste `limite.test.mjs` coloca o limite de 10 requisições por minuto na "Conta de Teste", confere o `429` com `Retry-After`, espera a janela virar e devolve o limite para 600. Pode levar até 1 minuto. `api.test.mjs` também cobre a LGPD (exportar e anonimizar) e o `GET /saude`.

Total hoje (13/12/2026): 78 unitários passando; `npm run test:api` 88/88 contra a API local; pgTAP 111/111 no Supabase local (8 arquivos). Os números antigos (integração 77 e banco 71 em 11/12/2026) ficaram para trás.


### Teste de desempenho

`npm run test:desempenho` (só local, com `db:start` e o servidor no ar) cria 10 mil chamados na "Conta de Teste" (só na primeira vez, direto pelo contêiner do banco, com o `docker exec`) e mede `GET /tickets`, o painel (`GET /painel`, 30 e 90 dias) e um relatório (`GET /relatorios/op-atendentes`, 90 dias). O escopo (seção 12) pede menos de 1 segundo. Medianas da última medição: fila padrão 64 ms (máximo 106), filtro por status 65 ms, SLA vencido 52 ms, busca 43 ms e página de 100 itens 86 ms. A medição usou o token da conta; a visibilidade do atendente (subconsulta de filas) não foi medida. O nome do contêiner pode ser trocado com `DB_CONTAINER`.

Indicadores (fase 3), com 10 mil chamados: o painel tem cerca de 200 ms de mediana. O script também mede o painel de 90 dias e o relatório por atendente de 90 dias; confira os números na saída do comando (informado pelo desenvolvedor; não reexecutei).

> A confirmar: o desempenho da fila vista por um atendente (com as subconsultas das filas de que ele é membro, da carteira e dos cargos de chamados, estas desde 17/12/2026) não foi medido.

### Memória do Docker local

O Supabase local roda vários contêineres e consome muita memória. Em uma verificação final, o computador ficou sem memória e o edge runtime local não subiu de novo. Se acontecer: `npm run db:stop`, feche programas pesados e suba de novo. No Windows, limite a memória do WSL no arquivo `%UserProfile%\.wslconfig`, por exemplo:

```
[wsl2]
memory=6GB
```

Depois rode `wsl --shutdown` e abra o Docker Desktop de novo.

## Importar o FAQ (base de conhecimento)

O FAQ do Grupo Silva está em `dados/faq-grupo-silva.json` (146 perguntas e 2 produtos: Terceirização Comercial e Terceirização + Marketing). O script `scripts/importar-faq.mjs` envia o arquivo para `POST /artigos/importar`. Ele usa duas variáveis de ambiente, nunca arquivos do Git:

- `TICKETS_API_URL`: base da API (ex.: local `http://127.0.0.1:3000/api/v1`).
- `TICKETS_TOKEN_CONTA`: token da conta que vai receber o FAQ.

Localmente (com o banco e o servidor no ar), no PowerShell:

```
$env:TICKETS_API_URL = "http://127.0.0.1:3000/api/v1"
$env:TICKETS_TOKEN_CONTA = "<token da conta do seed local>"
node scripts/importar-faq.mjs
```

O token local está no `supabase/seed.sql` (valor de teste, só para o ambiente local). Para outro arquivo, passe o caminho como argumento: `node scripts/importar-faq.mjs caminho/do-arquivo.json`.

Em homologação, o servidor já precisa estar no ar com a migration `20261203000100` aplicada (`npm run homolog:migrations`). Troque a URL por `https://<seu-servidor>/api/v1` e use o token da conta de homologação (o mesmo usado em "Criar uma conta em homologação"). Peça o token a quem criou a conta e não o grave em documento, no `.env` versionado nem no Git.

O script mostra, no fim, quantos artigos e produtos foram importados e quantos entraram como rascunho.

- **Reimportar é seguro.** O script atualiza pelo código da pergunta (`C-01`, `M-01`...), sem duplicar.
- **Reimportar sobrescreve** título, resposta, seção, produtos, `publicado` e `a_validar` com o que está no arquivo. Uma pergunta que você publicou ou editou pela tela volta ao estado do arquivo.
- As 32 perguntas marcadas "a validar" entram como rascunho (`publicado` falso e `a_validar` verdadeiro). O cliente não as vê até alguém publicar.
- Depois de importar, ligue cada empresa aos produtos dela (`PUT /empresas-clientes/{id}/produtos` ou o campo `produtos` de `POST /empresas-clientes`; a tela Empresas saiu em 18/12/2026, decisão 0026). Empresa sem produto só vê perguntas gerais (sem produto).

## Deploy em homologação

O projeto de homologação no Supabase existe desde 13/12/2026 e já recebe migrations. O servidor Node de homologação ainda não está publicado. Quem publica usa as próprias credenciais:

1. No painel do Supabase, abra o projeto de homologação. Copie o Reference ID (Project Settings > General).
2. Crie um token pessoal (Account > Access Tokens), ou rode `npx supabase login`.
3. Preencha o `.env` com `SUPABASE_PROJECT_REF_HOMOLOG`, `SUPABASE_ACCESS_TOKEN` (se usar token) e `SUPABASE_DB_PASSWORD`.
4. Ligue o projeto:
   ```
   npm run homolog:link
   ```
5. Envie as migrations (uma vez e a cada migration nova):
   ```
   npm run homolog:migrations
   ```
   O script roda `supabase db push --remote` no projeto ligado, usando a senha de `SUPABASE_DB_PASSWORD`. Rode antes de criar a conta e de publicar a API.
6. Suba o servidor Node onde ele vai rodar (o `homolog:deploy` foi removido). Preencha o `servidor/.env` com os dados do projeto (`SUPABASE_DB_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) e rode `npm start`. > A confirmar: a hospedagem do servidor ainda não foi definida.
7. Teste: `https://<seu-servidor>/api/v1/saude`. Responde `200` com `"status": "ok"` quando o banco e o job de SLA estão bem. Ligue um monitor externo (UptimeRobot ou parecido) nessa URL: ela responde `503` se o job de SLA parar.

Nunca coloque token, senha ou Reference ID real em documentos ou no Git.

> A confirmar: o script `homolog:migrations` com `--remote` sem endereço, como está em `scripts/homolog.mjs`, não foi conferido nesta documentação. Em [deploy.md](deploy.md), o comando passa o endereço do banco (`--remote="<SUPABASE_DB_URL>"`). Não há cadastro público: as empresas assinantes são criadas pelo gestor do produto, no painel da plataforma. A conta inicial com token e SSO (como a do Grupo Silva) é criada com `tickets.criar_conta` (seção abaixo).

> Atenção: o `scripts/homolog.mjs` ainda aceita o argumento `deploy` (`supabase functions deploy api`), que não tem mais função para publicar. O script `homolog:deploy` já saiu do `package.json`.

> CNPJ (13/12/2026): a migration `20261214000100_cnpj.sql` já está aplicada na homologação na nuvem (`tacijmnykceoseapwojb`), por ordem do usuário. O `--dry-run` mostrou só ela pendente; depois do `db push`, o `--dry-run` deu `upToDate`, e `npm run test:db:nuvem` passou os 8 arquivos (`08_cnpj.test.sql`: 14 ok). Para aplicar uma migration nova sem access token: `npx supabase db push --remote="$SUPABASE_DB_URL" --dry-run` e, se a lista estiver certa, o mesmo comando sem `--dry-run`. Se for usar o preenchimento pelo Node, defina `CNPJ_REVALIDAR_NODE_HORAS` no servidor.

## Criar uma conta em homologação

O seed não roda na nuvem. Para criar a conta, abra o SQL Editor do projeto de homologação e rode:

```sql
select tickets.criar_conta('Nome da empresa', 'slug-da-empresa', '<token da conta, 32+ caracteres>', '<segredo do SSO, 32+ caracteres>');
```

A função cria a conta, as configurações padrão, o calendário seg–sex 9h–18h, as filas Básico, Intermediário e Avançado e as políticas de 24/48/72 horas. O token é guardado só como hash e o segredo do SSO vai para o Vault. Gere valores aleatórios e guarde-os em um cofre de senhas, nunca em documentos ou no Git. A API não executa essa função. Também é preciso definir `TICKETS_SESSAO_SEGREDO` no `servidor/.env` do servidor que vai rodar.

A empresa assinante criada pelo painel da plataforma **não** usa essa função: ela nasce de `tickets.plataforma_criar_conta`, chamada por `POST /plataforma/contas` (sem token da conta e sem segredo SSO), e o Operador entra por convite. A API grava o CNPJ e os dados da Receita logo depois.

A conta criada por `criar_conta` (como a do Grupo Silva) nasce **sem CNPJ**. O Dono informa o CNPJ depois, em Configurações › Sua empresa › Conta (`PATCH /conta`), ou o token da conta chama a mesma rota.

> Conta fictícia na homologação (17/12/2026): existe a conta "Empresa Fictícia ClivDesk" (slug `empresa-ficticia-clivdesk`, e-mails `@clivdesk.example`, domínio reservado), criada para teste manual. Tem só dados inventados: 4 pessoas da equipe, 3 empresas clientes, 3 clientes e 7 chamados. O `scripts/limpar-contas-teste.mjs` **não** a apaga, porque o nome dela não começa com "Teste automatizado". Para removê-la, é preciso apagar à mão. Esta documentação não guarda as senhas dela.

> Cargos nas contas antigas (17/12/2026): as migrations de cargos foram aplicadas na homologação e todas as contas ficaram com os 5 cargos, mas as pessoas das contas que já existiam não têm cargo atribuído. O Operador de cada uma dá os cargos em Acessos › Equipe antes de alguém responder chamados.

### Criar o gestor do produto

O gestor do produto é quem usa o painel da plataforma e cadastra as empresas assinantes. Não há rota nem tela para criá-lo: só o script `scripts/criar-gestor.mjs` (decisão 0018). Ele cria (ou reativa) a linha em `tickets.gestores_produto` e a identidade no Supabase Auth, já com o e-mail confirmado.

```bash
node --env-file=servidor/.env scripts/criar-gestor.mjs ferramentas@ogruposilva.com.br "Ferramentas Grupo Silva"
```

- Variáveis lidas: `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (ou `SUPABASE_SERVICE_ROLE_KEY`) e `SUPABASE_DB_URL`. No Supabase local, exporte os valores de `npm run db:status` antes de rodar.
- Senha: se `SENHA_GESTOR` estiver no ambiente, o script usa esse valor. Sem ela, o script gera uma senha forte e a mostra **uma única vez** na tela. Ela não é gravada em lugar nenhum. Se o e-mail já tem login e `SENHA_GESTOR` não veio, a senha atual continua.
- O gestor entra por "Entrar como empresa". Como não tem vínculo com nenhuma empresa, a API devolve a sessão da plataforma e a tela abre o painel.

Roteiro para a homologação (passos 1 e 2 feitos em 13/12/2026, com ordem do usuário; falta o 3):

1. Aplicar a migration: `npx supabase db push --remote="$SUPABASE_DB_URL" --dry-run` e, se só a `20261214000200_cadastro_interno.sql` estiver pendente, o mesmo comando sem `--dry-run`. Depois, `npm run test:db:nuvem`.
2. Criar o gestor com o comando acima.
3. No painel do Supabase (Authentication), desligar "Allow new users to sign up".

### E-mails em homologação

O seed não roda na nuvem, então os dois segredos do disparo precisam ser criados à mão. No SQL Editor do projeto:

```sql
select vault.create_secret('https://<seu-servidor>/api', 'tickets_api_url');
select vault.create_secret('<segredo do cron, 32+ caracteres>', 'tickets_cron_segredo');
```

Depois:

1. Defina o mesmo segredo no `servidor/.env`: `TICKETS_CRON_SEGREDO=<segredo>`. O `pg_cron` chama `<tickets_api_url>/v1/interno/emails`, ou seja, `https://<seu-servidor>/api/v1/interno/emails`.
2. Configure o provedor no `servidor/.env`: `EMAIL_PROVEDOR`, `EMAIL_REMETENTE` e, para `resend`, `EMAIL_API_KEY`. Sem `EMAIL_PROVEDOR`, nada é enviado e a fila acumula. Os convites saem por esse provedor. O e-mail de nova senha do login próprio sai pelo Supabase Auth (configure o SMTP dele em Authentication).
3. Preencha `configuracoes_conta.url_chamado_modelo` da conta (com `{id}`) para o e-mail levar o link. O gestor também pode fazer isso na tela Configurações, aba Geral, ou por `PUT /configuracoes`.

Gere o segredo com valores aleatórios e guarde-o em um cofre de senhas. Nunca coloque segredo ou chave de API em documentos ou no Git.

> A confirmar: o serviço de e-mail de homologação e produção ainda é [A DEFINIR].

### Resposta por e-mail (opcional)

Desde 17/12/2026 (decisão `docs/decisoes/0020-tramites-prazos-e-resposta-por-email.md`). O cliente responde o e-mail de aviso e a resposta vira mensagem do chamado. Vem **desligada**: nada disto é necessário para o resto do sistema funcionar. Só o Resend está previsto como provedor de entrada. A migration `20261218000100_tramites_prazos_email.sql` precisa estar aplicada no banco.

1. **Escolha um domínio só para receber respostas** (por exemplo `entrada.<seu-domínio>`, não o domínio do e-mail das pessoas) e acrescente-o no painel do Resend, na parte de e-mail recebido (receiving).
2. **Aponte o MX** desse domínio para o endereço que o Resend mostrar. O painel mostra o valor exato e a prioridade: copie de lá. Sem o MX, nenhum e-mail chega ao Resend.
3. **Cadastre o webhook** no Resend, para os eventos `email.received`, `email.bounced` e `email.suppressed` (os dois últimos marcam o convite que não chegou; pedem a migration `20261228000100_convite_devolvido.sql`), com a URL `https://<seu-servidor>/api/v1/webhooks/email`. O servidor precisa estar acessível pela internet: no computador local, a URL pública precisa de um túnel, e o `pg_cron` não participa. Para testar, com a API no ar, rode `node scripts/tunel-email.mjs` (usa o `cloudflared`): ele mostra o endereço do webhook e só publica essa rota. O endereço muda a cada vez que o túnel abre; atualize-o no Resend.
4. **Copie o segredo de assinatura** do webhook (começa com `whsec_`) que o Resend mostra.
5. **Preencha o `servidor/.env`** (nada disto vai para o Git):
   ```
   EMAIL_PROVEDOR=resend
   EMAIL_REMETENTE=<endereço que envia os avisos>
   EMAIL_API_KEY=<chave do Resend, com permissão de enviar e de ler e-mail recebido>
   EMAIL_ENTRADA_PROVEDOR=resend
   EMAIL_ENTRADA_DOMINIO=<o domínio do passo 1, sem http e sem @>
   EMAIL_WEBHOOK_SEGREDO=<whsec_... do passo 4>
   ```
   `TICKETS_SESSAO_SEGREDO` também precisa estar definida (mínimo 32 caracteres): é com ela que o servidor faz o token do endereço de resposta. **Trocar esse segredo invalida os endereços dos e-mails já enviados**: as respostas a eles caem em `token_invalido` (só no log do servidor).
6. **Reinicie o servidor.** Com `EMAIL_ENTRADA_PROVEDOR` e `EMAIL_ENTRADA_DOMINIO` preenchidos, o e-mail ao cliente passa a sair com `Reply-To: chamado+<token>@<domínio>`, e a rota do webhook passa a responder.
7. **Teste:** abra um chamado como cliente, espere o e-mail de confirmação, responda a ele, e confira a mensagem no chamado (marcada como vinda de e-mail). Um e-mail recusado ou ignorado aparece para o Operador em `GET /emails-recebidos`. Sem `EMAIL_WEBHOOK_SEGREDO` correto o webhook responde `401`.

Notas:

- O assunto de todos os e-mails do chamado mudou para `Chamado #<número>: <assunto>` (mesmo sem a entrada ligada).
- Só o cliente recebe o endereço de resposta. E-mail para o time sai sem ele.
- A URL do webhook tem de ser a do servidor Node, a mesma da API. Atrás de proxy, passe o corpo sem alterações: a assinatura é calculada sobre o corpo exato.
- Em desenvolvimento, `EMAIL_ENTRADA_PROVEDOR=falso` aceita o conteúdo no próprio webhook (a assinatura continua exigida). É o modo dos testes: não use em ambiente com dados reais.
- Registros de e-mail recebido saem do banco em 90 dias.

#### Abertura de chamado por e-mail

Desde 20/12/2026 (decisão `docs/decisoes/0028-abertura-de-chamado-por-email-e-helum.md`). Usa a mesma entrada de e-mail acima, com estas diferenças e mais estes passos. As migrations `20261227000100_prioridade_critica.sql` e `20261227000200_abertura_por_email_e_helum.sql` precisam estar aplicadas (na homologação, estão desde 21/12/2026).

1. **Domínio.** O domínio da empresa fica no Resend só para **envio**, e o MX dele continua no Gmail. Para receber, use o domínio de recebimento que o Resend dá (`<id>.resend.app`) em `EMAIL_ENTRADA_DOMINIO`. Cadastre o webhook `email.received` como no passo 3 acima.
2. **Encaminhamento no Gmail.** A caixa da empresa encaminha para o endereço no domínio de recebimento do Resend. No e-mail encaminhado, o Para continua o endereço original e o endereço do Resend vem em `received_for`: o servidor procura o endereço de abertura nos dois. A caixa de teste é pessoal: crie um filtro no encaminhamento, senão todo e-mail que chega a ela, de qualquer pessoa, recebe o aviso "não cadastrado".
3. **Cadastre o endereço de abertura e a categoria** com o script. Sem `--aplicar`, só mostra o que faria. O banco vem de `DB_URL` ou `SUPABASE_DB_URL`:
   ```
   node --env-file=servidor/.env scripts/configurar-abertura-email.mjs --conta <slug-da-conta> \
     --endereco <endereco-de-abertura> --categoria Cancelamento [--prioridade urgente] [--prioridade-top critica] [--helum sim|nao] [--aplicar]
   node --env-file=servidor/.env scripts/configurar-abertura-email.mjs --conta <slug-da-conta> --endereco <endereco-de-abertura> --desativar --aplicar
   ```
   O script cria a categoria, se não existir (nível Básico, na primeira fila ativa do nível; prioridade Urgente e Crítica para cliente top por padrão), reativa a que estiver desativada, dá a prioridade só à categoria que ainda não tem nenhuma, liga ou desliga `helum_ativo` da conta com `--helum` e cadastra o endereço. Roda numa transação e nada é apagado: `--desativar` só desliga o endereço. O endereço é único no sistema todo.
4. **Cliente top.** Para a prioridade de cliente top valer, preencha `HELUM_API_URL` e `HELUM_API_CHAVE` e ligue o Helum na conta (`--helum sim`). Veja `docs/api/chamados.md`, seção "Cliente top no Helum".
5. **Teste.** Escreva de um e-mail de cliente cadastrado para o endereço de abertura e confira o chamado e a confirmação "Chamado #N aberto". De um e-mail não cadastrado, confira o aviso "Não conseguimos abrir seu chamado". As recusas aparecem em `GET /emails-recebidos`.

> A confirmar: a política de reenvio do webhook do Resend e se ele mantém o `Message-ID` próprio dos e-mails enviados não foram confirmados pela documentação. Veja a decisão 0020.

> A confirmar: as permissões exatas da chave de API do Resend para ler e-mail recebido e o nome exato dos itens no painel (receiving, domínio de entrada) não foram conferidos. Siga o que o painel do Resend mostrar.

## Deploy em produção

Veja [deploy.md](deploy.md): requisitos da hospedagem, publicação (Docker ou Node), variáveis, rotinas automáticas, migrations e conferências. A produção está no ar no Cloudflare desde 22/12/2026.
