# Arquitetura

O sistema se chama **ClivDesk**, um produto da linha **GS** (Grupo Silva). Ele roda primeiro dentro do Silva Connect, mas é construído como produto separado e autônomo: tudo passa pela API, para que outras empresas usem o mesmo sistema como contas próprias, com login próprio ou pelo SSO da plataforma delas.

```
Telas do sistema (landing e login próprio) ──┐
Silva Connect (telas e SSO, opcional) ───────┼──► API de tickets (Node + Express) ──► Banco do módulo (conta_id em tudo)
Outras plataformas (futuro) ─────────────────┘         │
                                                       └──► Webhooks para a plataforma de origem
```

Desde 12/12/2026 a API é um servidor Express em JavaScript (decisão `docs/decisoes/0014-js-node-express-no-lugar-de-ts-edge-functions.md`) e o sistema tem login próprio (decisão `docs/decisoes/0015-login-autonomo.md`).

> Em 13/12/2026, as mudanças dessas duas decisões foram testadas contra banco real. A homologação na nuvem recebeu as migrations. O pgTAP passou 87/87 na nuvem e no local, e os testes de API passaram 82/82 no Supabase local.

> Ainda em 13/12/2026, o **cadastro interno** (decisão `docs/decisoes/0018-cadastro-interno-sem-administrador.md`) tirou o cadastro público e o código de cliente: o gestor do produto cadastra as empresas pelo painel da plataforma e cada pessoa entra por convite. Testado no Supabase local (pgTAP 111/111, `test:api` 88/88, `test:unit` 78/78); a migration `20261214000200_cadastro_interno.sql` foi aplicada na homologação em 13/12/2026.

## Princípios

1. API primeiro: telas só falam com o sistema pela API.
2. Código e banco isolados do Silva Connect.
3. Multiempresa: toda tabela e toda consulta filtrada por `conta_id`. Duas exceções aprovadas em 13/12/2026, ambas só acessíveis por funções `security definer`: o cache global de CNPJ (`cnpj_consultas`, decisão 0017) e os gestores do produto (`gestores_produto`, decisão 0018).
4. Usuários por referência (`id_externo` e `auth_id`). Dois caminhos de login: o próprio, com e-mail e senha no Supabase Auth (padrão do produto autônomo), e o da plataforma de origem, por SSO via JWT (opcional). Decisão em `docs/decisoes/0015-login-autonomo.md`.

> Divergência do planejado: o princípio 4 original dizia que o login vem só da plataforma de origem. O código tem os dois caminhos desde 12/12/2026. O `CLAUDE.md` ainda traz a redação antiga.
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
- API: Node 20.12 ou mais novo, Express 5, JavaScript (ESM). Decisão em `docs/decisoes/0014-js-node-express-no-lugar-de-ts-edge-functions.md` (substitui em parte a 0002: antes eram Supabase Edge Functions em Deno e TypeScript).
- Login: Supabase Auth (identidade) mais sessão emitida pela própria API.
- Armazenamento de anexos: Supabase Storage (bucket privado `ticket-anexos`). Os documentos das empresas clientes ficam no banco (decisão `docs/decisoes/0029-documentos-no-banco.md`).
- Bibliotecas da API (`package.json` da raiz): `express` (5.3), `postgres` (postgres.js 3.4.5, conexão direta) e `jose` (JWT, 5.9.6).
- Jobs agendados (SLA, alertas): `pg_cron`. Veja "Jobs agendados" abaixo.
- Ferramenta de linha de comando: Supabase CLI 3.4.0, instalada como dependência do projeto (`devDependencies`) e chamada com `npx supabase`.
- Front-end: React 19 e Vite, em JavaScript (`.jsx`, sem `tsconfig`), na pasta `web/` (decisão em `docs/decisoes/0007-telas-react-embutiveis.md`).
- Onde cada peça roda: o servidor Node roda no Cloudflare Containers (veja [deploy.md](deploy.md)). Banco, login, anexos e jobs ficam no projeto Supabase da nuvem. O de homologação existe desde 13/12/2026 (`tacijmnykceoseapwojb`, São Paulo); o de produção (`clivdesk-producao`, São Paulo), desde 22/12/2026. Também há o ambiente local do Supabase (Docker).

## Estrutura do projeto

```
servidor/                 API: servidor Node + Express (JavaScript, ESM)
  main.js                 Carrega servidor/.env, sobe o servidor (porta 3000), serve web/dist se existir e liga o envio de e-mails pelo Node
  index.js                Lista de rotas (`rota(metodo, caminho, fn)`) e criarApp(): CORS, /api/v1 e 404 padrão
  .env.example            Modelo das variáveis do servidor (veja "Variáveis de ambiente do servidor")
  auth.js                 Token da conta, SSO, sessão (emitirSessao), token de identidade do login próprio e sessão da plataforma (emitirSessaoPlataforma, autenticarPlataforma)
  supabaseAuth.js         Cliente do Supabase Auth (login, nova senha, identidade já confirmada no aceite de convite; sem cadastro público)
  db.js                   Conexão com o Postgres e transações por conta (comConta e semConta)
  permissoes.js           Perfis, permissões por chave, visibilidade de chamados e a regra de quem responde chamados (`respondeChamados`, `exigirRespondeChamados`: pelo cargo, desde 17/12/2026)
  distribuicao.js         Distribuição automática: lê a configuração, carrega os candidatos (quem tem cargo de chamados na carteira do cliente primeiro, depois a fila), grava a atribuição e as rotas /admin/distribuicao
  eventos.js              Eventos de auditoria e notificações
  util.js                 Leitura e validação de entrada, paginação
  rotas/tickets.js        Chamados, mensagens, resolver, confirmar e encerrar pelo cliente. `/reabrir` só responde 409 (nada reabre). Aplica as políticas de chamados (previsão, histórico de situação, nota, justificativa)
  redistribuir.js         Quem sai da equipe, perde o cargo ou deixa de ser PM devolve o que estava aberto: contatos para a PM do cliente, chamados para a distribuição (`tirarDaEquipe`, `devolverChamados`, `devolverContatos`). Chamado na mesma transação da mudança
  rotas/anexos.js         Envio e URL assinada de anexos; também exporta os ajudantes de Storage que Meus documentos reutiliza (lerArquivos, validarArquivos, subirObjeto, linkAssinado, apagarObjetos, limiteDaConta, storage)
  rotas/cargos.js         Cargos fixos da conta (com o que cada um responde: contatos, chamados ou os dois), cargos de cada pessoa da equipe, carteira de clientes (só o Operador grava) e `quemRespondeChamados` (lista `designaveis` do chamado)
  rotas/contatos.js       Contatos (18/12/2026): assuntos (só o Operador edita), lista, resumo, conversa gravada na hora, anexos no bucket `contatos-anexos`, transferir e encerrar (reabrir só responde 409), avisos no sino e e-mail ao cliente fora da fila. Regras em `compartilhado/contatos.js`; entrega na PM e conferência de quem responde também no banco
  rotas/documentos.js     Meus documentos (fase 1): modelo de pastas (só o Dono), árvore e lixeira por empresa cliente, pastas extras, envio, link, renomear, mover, lixeira, restaurar e apagar de vez
  rotas/clientes.js       Aba Clientes (18/12/2026, decisão 0026): tabela (`/empresas-clientes/painel`), ficha, informações do time, checklist de entrada e PM da empresa. O SQL só carrega; filtros, ordem, cadastro e situação são contas puras de `compartilhado/clientes.js`
  pmDaEmpresa.js          Uma PM por empresa: compara as PMs de antes e de depois (`409 pm_unica`), grava a troca em `empresas_eventos` e manda as boas-vindas "Sua PM é ..." (sino e e-mail) uma vez por empresa. Usado por `rotas/clientes.js`, `rotas/cargos.js` e pelo aceite de convite em `rotas/acesso.js`
  rotas/gerais.js         /me, categorias, notificações, configurações, sincronização
  rotas/admin.js          Configurações do Operador (filas, SLA, calendários, etc.)
  rotas/fase1.js          Permissões dos dois papéis, equipe, status, pausas, políticas e avaliações
  rotas/chat.js           Chat ao vivo (cliente e time) e chatbots
  rotas/indicadores.js    Início, painel, relatórios, personalizados e exportação
  rotas/conhecimento.js   Base de conhecimento (FAQ): produtos, produtos da empresa e artigos
  rotas/acesso.js         Login autônomo, parte pública e de sessão: /auth/login, /auth/escolher, convite (consultar e aceitar), senha, vínculos, renovar e sair
  rotas/equipe-acesso.js  Login autônomo, lado da empresa: convites de equipe, desvincular, transferir Dono, empresa cliente nova e convites de clientes
  rotas/plataforma.js     Painel da plataforma (gestor do produto): sessão, renovar, sair, lista de empresas assinantes, cadastro de empresa e convite do Operador
  rotas/cnpj.js           CNPJ: consulta do resumo (exige sessão), fichas e edição da empresa cliente e da conta, "Atualizar da Receita", avisos de CNPJ e rotina de preenchimento (POST /interno/cnpj/revalidar)
  compactar.js            Compressão sem perda (brotli) e SHA-256 dos documentos; usada pela API e por scripts/comprimir-documentos.mjs
  cabecalhos.js           Cabeçalhos de segurança das telas publicadas (CSP, X-Frame-Options, HSTS em HTTPS)
  cnpj.js                 Consulta do CNPJ: cache global de 30 dias, BrasilAPI (limite de 3 segundos) e o provedor falso para testes
  rotas/lgpd.js           Exportar e anonimizar usuário
  rotas/saude.js          GET /saude
  rotas/emails.js         Rota interna e fila de envio de e-mails (chamada pelo pg_cron ou pelo agendador do Node). Monta os cabeçalhos da conversa (`cabecalhosDoEmail`: Message-ID, In-Reply-To, References, Auto-Submitted) e o `Reply-To` com o token do chamado
  dominioEmail.js         Antes de mandar um convite, confere pelo DNS se o domínio existe e recebe e-mail (`exigirDominioDeEmail`); falha aberta
  rotas/email-entrada.js  E-mail recebido: resposta do cliente e abertura de chamado (decisão 0028): `POST /webhooks/email` (webhook do provedor, conferido pela assinatura) e `GET /emails-recebidos` (só o Operador) O mesmo webhook marca o convite devolvido (`email.bounced` e `email.suppressed`)
  helum.js                Cliente top no Helum (decisão 0028): consulta por CNPJ, só leitura, limite de 3 segundos, grava só o sim ou não; `helumAntesDeAbrir` (chamado), `sincronizarHelum` (rotina) e `POST /interno/helum/sincronizar`
  cron.js                 Conferência do segredo `X-Tickets-Cron` das rotas internas chamadas pelo pg_cron (`segredoDoCronConfere`)
  emailEntrada.js         Entrada de e-mail: configuração (`entradaDeEmail`), token do chamado (HMAC), assinatura Svix do webhook e leitura do e-mail e dos anexos no provedor (resend ou falso)
compartilhado/            Funções puras, usadas pela API, pelas telas e pela demonstração
  http.js                 Respostas JSON, erro padrão, CORS e tradução de erros do banco
  mascarar.js             Mascara senhas e chaves em textos (sem dependências)
  anexosContato.js        Anexos da conversa de Contatos: até 5 por mensagem, 10 MB, lista de extensões (`recusaDoAnexo`), tipo por extensão; a mesma regra no servidor, na tela e na demonstração
  contatos.js             Regras e textos de Contatos: prioridades, tamanho mínimo do briefing, mensagens de quem não pode transferir ou responder (`motivoDoBloqueio`) e o texto dos avisos da conversa (`textoDoAviso`); usado pelo servidor, pelas telas e pela demonstração
  clientes.js             Aba Clientes: opções dos campos, percentual do cadastro, linhas da tabela, filtros, ordem, checklist de entrada e textos da linha do tempo e das boas-vindas; usado pelo servidor, pelas telas e pela demonstração
  saudeCliente.js         Situação do cliente (Em dia, Atenção ou Em risco) com o motivo escrito, pela cadência de contato, prazo vencido, PM e cadastro
  chatbot.js              Motor do chatbot
  metricas.js             KPIs, gráficos, 29 relatórios, personalizados e CSV
  emailDevolvido.js       Erros de digitação de domínio (`sugestaoDeEmail`), motivos de devolução em palavras e a leitura do aviso do provedor (`motivoDaDevolucao`); usado pela API, pelas telas e pela demonstração
  email.js                Validação e normalização de e-mail
  emailEntrada.js         Resposta por e-mail: texto novo sem a citação e a assinatura (`textoDaResposta`), resposta automática (`motivoAutomatico`), endereço, token no destinatário e os motivos de recusa em palavras. Abertura por e-mail: `textoInteiro`, `remetenteAutomatico` (robô, devolução e lista), `numeroNoAssunto` (`[#N]`), `idsDosNossosEmails`, `messageIdSeguro` e `motivoDoEmail` (assunto sem `Re:`/`Fwd:`)
  avaliacao.js            Regra da nota do chamado (`regraDaAvaliacao`: dias para responder, pesquisa ligada, NPS); a mesma na API e na demonstração
  prazos.js               Data esperada pelo cliente: dia de hoje no fuso da conta e a regra de 0 a 1 ano (a mesma na API, na tela e na demonstração)
  tramites.js             Linha do tempo dos trâmites do chamado: abertura, mensagens e, só para o time, eventos de responsável, nível, status e reabertura (eventos antigos). O cliente vê só as mudanças de situação (`historico_status`), se a conta deixa. A nota interna nunca entra na visão do cliente. A tela (`web/src/componentes/conversa.jsx`) só desenha o que sai daqui; teste em `tests/unit/tramites.test.js`
  arquivos.js             Conferência do conteúdo dos anexos pela assinatura dos primeiros bytes
  conhecimento.js         Regras do FAQ por produto (visibilidade, busca e validação)
  distribuicao.js         Regra da distribuição automática (validação, quem pode receber e quem é o próximo) e a regra da carteira do cliente (`escolherDaCarteira`; `elegiveis` só aceita quem responde chamados)
  permissoes.js           As 18 chaves de permissão e as permissões por perfil
  emailConvite.js         E-mails de convite (colaborador, Operador e cliente): assunto, texto puro e HTML no design do ClivDesk, funções puras
  emailAviso.js           HTML dos avisos de chamado (a partir do texto da fila) e de contato, no mesmo design, funções puras
  documentos.js           Meus documentos: quem pode o quê (acessoDocumentos), nomes, árvore com contagem recursiva e ordem, ciclo ao mover
  acesso.js               Login autônomo: hierarquia Dono (Operador) > Colaborador (só dois papéis, decisão 0022), convites, validação da empresa nova do painel (CNPJ primeiro; senha com letra, número e caractere especial), limitador por IP e leitura dos erros do Supabase Auth
  cnpj.js                 CNPJ: formato numérico e alfanumérico (IN RFB 2.229/2024), dígitos verificadores, máscara, raiz, situação regular ou irregular, conversão da BrasilAPI para a lista fixa de campos, LGPD (MEI e empresário individual), resumo público e consulta falsa
supabase/
  config.jsonc            Configuração do Supabase local (JSONC, não config.toml)
  migrations/             Schema tickets: base, contas e pessoas, configuração, chamados, RLS, motor de SLA, jobs do pg_cron, login autônomo, CNPJ, cadastro interno e Meus documentos
  seed.sql                Dados de teste locais (conta Grupo Silva, "Conta de Teste" e configuração)
  tests/database/         Testes pgTAP (npm run test:db, npm run test:db:local ou npm run test:db:nuvem; os dois últimos sem Docker)
web/                      Telas (React, JavaScript): componente embutível SuporteTickets
  src/SuporteTickets.jsx  Componente raiz (exporta também TelasCliente)
  src/MenuSuporte.jsx     Menu flutuante do cliente (Abrir chamado e Meus chamados; o item Chat ao vivo saiu em 18/12/2026), exportado pela biblioteca
  src/index.js            Ponto de entrada da biblioteca (SuporteTickets, MenuSuporte, ApiTickets, ErroApi)
  src/main.jsx            Página das telas: parte pública (login próprio) e, com sessão, o SuporteTickets
  src/publico/            Parte pública do login autônomo (marca ClivDesk, estilo em publico.css): landing, entrar como cliente, como colaborador e como empresa, escolha de empresa, convite e senha (sem cadastro público)
  src/painel/PainelPlataforma.jsx  Painel da plataforma: empresas assinantes, nova empresa e convite do Operador (sessão do gestor do produto)
  src/publico/Landing.jsx Landing page (Taste Skill 2.5.1); exporta Logo, Landing e Termos; o hook useKitTaste carrega o kit só com a landing montada
  public/taste/           Kit da Taste Skill, copiado sem mudanças (cerca de 811 KB); só o build normal o leva
  public/landing/         landing.css (estilo da landing) e share.jpg (og:image)
  public/favicon.svg      Ícone da aba
  src/clivdesk.css        Design system do ClivDesk nas telas internas (tokens sob .suporte, importado depois de sistema/sistema.css)
  src/componentes/marca.jsx  Logo e Etiqueta do ClivDesk
  src/componentes/cnpj.jsx   CNPJ nas telas: máscara, consulta do resumo, etiqueta de situação e dados da Receita
  src/componentes/MenuPopover.jsx  Menu suspenso na camada do topo do navegador (atributo `popover`): Transferir e "Mais opções de envio" do atendimento de contato
  src/componentes/conversa.jsx  Trâmites do chamado (`Tramites`, lista em estilo troca de e-mails) e a caixa `EscreverTramite`, usados no detalhe do time e do cliente; `itensDoChamado` dá a contagem da aba. Substituiu `Conversa` e `CaixaResposta` em 17/12/2026
  src/sistema/Contatos.jsx, ContatoConversa.jsx, ContatoFicha.jsx, ContatoAnexos.jsx e AssuntosContato.jsx  Aba Contatos do time, atendimento em tela cheia com conversa em balões (também usado pelo cliente), ficha ao lado, anexos e Configurações › Contatos › Assuntos de contato. Falam com a API real (veja `docs/telas.md`); a lista atualiza a cada 20 s e a conversa a cada 5 s
  src/componentes/Paginas.jsx  Botões Anterior e Próxima de uma lista em páginas (Contatos usa 50 por página)
  src/demo/rotasContatos.js  Regras de Contatos na demonstração (em memória). É a segunda implementação das rotas de `servidor/rotas/contatos.js`: ao mudar uma, confira a outra (`tests/unit/contatos.test.js` testa esta)
  src/sistema/Acessos.jsx  Aba Acessos do time (só o Operador): Equipe, Acessos de clientes e Papéis e permissões
  src/sistema/Clientes.jsx, ClienteFicha.jsx e AcessosClientes.jsx  Aba Clientes (tabela e ficha em gaveta) e o convite de cliente, que também é usado em Acessos › Acessos de clientes. Falam com a API real
  src/demo/rotasClientes.js  Regras da aba Clientes e de uma PM por empresa na demonstração (em memória). É a segunda implementação de `servidor/rotas/clientes.js` e `servidor/pmDaEmpresa.js`: ao mudar uma, confira a outra
  src/componentes/documentos.jsx  NavegadorDocumentos (explorador em tabela: pastas e arquivos da pasta aberta, caminho clicável, envio com arrastar e soltar, lixeira) e documentosApi, usados pelo cliente e pela equipe
  src/telas/cliente/      Área do cliente final: ShellCliente.jsx (menu lateral), InicioCliente, TelasGenericas (Solicitar serviço), MeusDocumentos, ContatosCliente (módulo `contatos`), chamados e Central de ajuda
  src/sistema/ModeloPastas.jsx  Configurações › Documentos › Modelo de pastas (só o Operador)
  src/sistema/FichaEmpresa.jsx  Ficha da empresa cliente, "Nova empresa cliente" e ficha da conta (Configurações › Conta)
  plataforma.html         Só ambiente local: página de exemplo da plataforma com o MenuSuporte
  src/plataforma.jsx      Só ambiente local: código da página de exemplo (lista o que chega em aoCriarChamado)
  src/contexto.jsx        API, usuário logado e navegação por estado
  src/api/                Cliente HTTP e tipos da API
  src/telas/              cliente/, time/ e operador/ (a pasta gestor/ foi renomeada em 18/12/2026)
  src/componentes/        Conversa, sininho, troca de empresa e peças comuns
  src/demo/               Demonstração sem servidor (API em memória, veja docs/telas.md)
scripts/dev-local.mjs     Sobe a API apontando para o Supabase local do Docker (npm run dev:local)
scripts/pgtap-nuvem.mjs   Roda os testes pgTAP direto no banco de SUPABASE_DB_URL, sem Docker (npm run test:db:nuvem)
scripts/pgtap-local.mjs   Roda os testes pgTAP num Postgres temporário na memória (PGlite), sem Docker e sem nuvem (npm run test:db:local)
e2e/                      Testes de tela e de e-mail no Playwright (npm run test:e2e, configuração em playwright.config.js)
scripts/criar-gestor.mjs  Cria (ou reativa) um gestor do produto: identidade no Supabase Auth e linha em tickets.gestores_produto (único jeito de criar um)
scripts/sso-local.mjs     Link de acesso local às telas pelo SSO (só ambiente local)
scripts/silva-connect-local.mjs  Simulador local do Silva Connect (só ambiente local; veja docs/como-rodar.md)
scripts/importar-faq.mjs  Importa o FAQ (dados/faq-grupo-silva.json) pela API
scripts/homolog.mjs       Liga o repositório ao projeto Supabase de homologação e envia as migrations
dados/                    Dados de conteúdo (FAQ do Grupo Silva), usados pela importação e pela demonstração
tests/
  unit/                   Testes unitários (npm run test:unit; 92 testes em .js)
  api/                    Testes de integração da API (npm run test:api)
.vscode/launch.json       Depuração no VS Code: "servidor" e "testes unitários"
.env.example              Modelo das variáveis da hospedagem; no fim, comentadas, as do CLI (homologação)
```

`supabase/config.jsonc` é a configuração padrão do `supabase init`. O bloco `functions.api` foi removido: a API não é mais uma Edge Function.

## API

A API é um servidor Express (`servidor/index.js`, `criarApp()`), versionado em `/api/v1`. Quem sobe o servidor é `servidor/main.js` (`npm start`, `npm run dev` ou `npm run debug`).

- URL local: `http://127.0.0.1:3000/api/v1/<rota>`
- URL em produção: `https://<seu-servidor>/api/v1/<rota>`

Todas as rotas implementadas estão em `docs/api.md`. Há rotas públicas (`GET /saude`, `POST /auth/sso`, o grupo `/auth/*` do login próprio e `POST /interno/emails`, que tem segredo próprio, e `GET /documentos/:id/arquivo`, que exige o token do link de download) e as demais exigem token.

Cada rota da lista de `index.js` vira uma rota do Express. O servidor converte o pedido do Express num `Request` padrão da web, e os manipuladores de `servidor/rotas/` seguem recebendo esse formato. O IP de quem chama é gravado no cabeçalho interno `x-ip-cliente` (sobrescreve o que vier do navegador).

Rotas que não existem, ou caminhos fora de `/api/v1` sob `/api`, respondem `404` com:

```json
{ "erro": { "codigo": "nao_encontrado", "mensagem": "Rota não encontrada." } }
```

Erro não tratado responde `500` com o código `erro_interno`. O log guarda só a mensagem do erro, nunca corpo nem cabeçalhos.

Requisições `OPTIONS` respondem `204` com os cabeçalhos de CORS. O CORS está aberto (`Access-Control-Allow-Origin: *`).

Se existir `web/dist` (`npm run web:build`), o mesmo servidor entrega as telas compiladas: arquivos estáticos e `index.html` para qualquer caminho que não comece com `/api/`. No build publicado, as telas chamam `/api/v1` no mesmo endereço (`web/src/api/endereco.js`; em desenvolvimento, `http://127.0.0.1:3000/api/v1`; `VITE_API_URL` vale mais que os dois).

As telas saem com `Content-Security-Policy`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` e `Permissions-Policy` (`servidor/cabecalhos.js`), e com `Strict-Transport-Security` só em HTTPS. Toda resposta leva `X-Content-Type-Options: nosniff`. Ao receber `SIGTERM`, o servidor termina os pedidos em andamento, fecha o banco e sai (no máximo 10 segundos). Para publicar (Dockerfile, `npm run build`, variáveis), veja [deploy.md](deploy.md).

### Autenticação

Não há `verify_jwt` do Supabase: a autenticação é da própria API (`servidor/auth.js`). Há três formas de entrar:

- **Token da conta** (guardado como hash SHA-256; função `tickets.autenticar_token_conta`).
- **SSO** da plataforma de origem: `POST /auth/sso` troca o JWT SSO (validado com o segredo da conta no Vault, `tickets.sso_da_conta`, chave `iss` = slug) por uma sessão. Veja `docs/decisoes/0005-autenticacao-da-api.md`.
- **Login próprio** (decisão 0015): identidade no Supabase Auth, trocada por uma sessão em `POST /auth/login` e rotas vizinhas (seção "Login autônomo" abaixo).

A sessão de usuário é a mesma nos dois últimos casos: JWT HS256 de 60 minutos assinado com `TICKETS_SESSAO_SEGREDO`, com a conta e o usuário. `autenticar` não distingue a origem.

O token leva `sid` (id da sessão) e `inicio` (hora do login). Vale para as sessões de usuário e da plataforma. O Sair encerra o `sid`; a troca de senha encerra tudo o que foi emitido antes. A renovação e a troca de empresa param 12 horas depois do `inicio` (decisão 0031). Sem a migration `20261230000100`, o servidor funciona, mas não encerra sessões (log `migration_pendente`).

Há ainda a **sessão da plataforma** (decisão 0018): JWT HS256 de 60 minutos, emissor `tickets-api:plataforma`, sem conta, para o gestor do produto. `autenticar` a recusa (emissor diferente) e `autenticarPlataforma` só aceita ela e confere de novo que o gestor está ativo (`tickets.gestor_produto`). As rotas `/plataforma/*` e `POST /cnpj/consultar` ficam como "públicas" na lista de rotas e conferem a sessão dentro de cada rota.

### Variáveis de ambiente do servidor

Ficam em `servidor/.env` (modelo `servidor/.env.example`; o `.env` nunca vai para o Git). `main.js` carrega o arquivo antes de importar o resto.

| Variável | Uso |
| --- | --- |
| `PORT` | Porta do servidor. Padrão 3000 |
| `SUPABASE_DB_URL` | Connection string do banco (Supabase, Project Settings, Database). Use a do "Session pooler" se a rede não tiver IPv6 |
| `TICKETS_DB_URL` | Opcional. Se definida, vale no lugar da `SUPABASE_DB_URL`. Não está no `.env.example` |
| `SUPABASE_URL` | URL do projeto Supabase: login, Storage e links assinados de anexos |
| `SUPABASE_ANON_KEY` | Chave pública: login e "esqueci a senha" no Supabase Auth. No formato novo, use `SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_...`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave de serviço, só no servidor: Storage e criação da identidade de quem aceita convite (e do gestor do produto, em `scripts/criar-gestor.mjs`). No formato novo, use `SUPABASE_SECRET_KEY` (`sb_secret_...`). As chaves `sb_` vão só no cabeçalho `apikey`, porque não são JWT |
| `TICKETS_URL_TELAS` | URL pública das telas, usada nos links dos e-mails (nova senha e convite `/?convite=`, de equipe, de cliente e do Operador). Padrão `http://localhost:5173`. Precisa estar em "Redirect URLs" do Supabase Auth |
| `TICKETS_SESSAO_SEGREDO` | Obrigatória. Assina as sessões e o token de identidade (mínimo 32 caracteres). Desde 17/12/2026 também é a chave do HMAC do token do endereço de resposta por e-mail: trocar o valor invalida os endereços já enviados. Era também a chave do HMAC dos códigos de cliente, que saíram em 13/12/2026 (decisão 0018) |
| `TICKETS_URL_PUBLICA` | Opcional. URL pública do projeto nos links assinados de anexos (padrão `SUPABASE_URL`) |
| `TICKETS_CRON_SEGREDO` | Segredo das rotas internas, `/interno/emails`, `/interno/cnpj/revalidar` e `/interno/helum/sincronizar` (mínimo 32 caracteres; a conferência das rotas de e-mail e do Helum está em `servidor/cron.js`). Igual ao `tickets_cron_segredo` do Vault |
| `CNPJ_PROVEDOR` | Quem responde à consulta de CNPJ: `brasilapi` (padrão), `falso` (dados fictícios, sem rede, para testes) ou `desligado` (toda consulta responde `502 servico_cnpj`) |
| `CNPJ_BRASILAPI_URL` | Opcional. Endereço da BrasilAPI. Padrão `https://brasilapi.com.br/api/cnpj/v1` |
| `CNPJ_REVALIDAR_NODE_HORAS` | O próprio Node preenche, a cada N horas, os dados da Receita que faltam. 0 (padrão) desliga. Use enquanto a API não tem endereço público para o `pg_cron` chamar `POST /interno/cnpj/revalidar` |
| `EMAIL_ENVIO_NODE_SEGUNDOS` | O próprio Node envia a fila de e-mails a cada N segundos. 0 (padrão) desliga. Use quando o `pg_cron` não alcança o servidor (ex.: rodando no computador) |
| `EMAIL_PROVEDOR` | `desligado` (padrão), `mailpit` ou `resend` |
| `EMAIL_REMETENTE` | Endereço do remetente. O nome exibido é o da conta |
| `EMAIL_API_KEY` | Chave do provedor (só `resend`) |
| `EMAIL_ENTRADA_PROVEDOR` | Resposta do cliente por e-mail (decisão 0020): `resend` ou `falso` (só testes, com o conteúdo no próprio webhook). Vazio ou `desligado` (padrão): `POST /webhooks/email` responde `404` e os e-mails saem sem `Reply-To` |
| `EMAIL_ENTRADA_DOMINIO` | Domínio que recebe as respostas, com o MX apontado para o provedor (`chamado+<token>@<domínio>`). Sem ele, a entrada fica desligada |
| `HELUM_API_URL` | Endereço da API do Helum, sem a barra final, para saber se a empresa é cliente top (decisão 0028). Vazio = desligado |
| `HELUM_API_CHAVE` | Key da API de clientes do Helum (escopo `clientes:read_top`). Vai só no cabeçalho `Authorization`; nunca em log |
| `HELUM_SINCRONIZAR_NODE_MINUTOS` | O próprio Node consulta o Helum a cada N minutos. 0 (padrão) desliga. Use quando o `pg_cron` não alcança o servidor |
| `EMAIL_WEBHOOK_SEGREDO` | Segredo de assinatura do webhook (`whsec_...`), mostrado pelo provedor. Sem ele toda chamada ao webhook responde `401` |
| `EMAIL_MAILPIT_URL` | Endereço do Mailpit (só `mailpit`). Padrão `http://inbucket:8025`. Não está no `.env.example` |
| `TICKETS_PROXY_CONFIAVEL` | Proxy reverso na frente do servidor: número de saltos (ex.: `1`) ou `loopback`. Vazio = nenhum: o IP do cliente é o da conexão. Sem isso atrás de um proxy, todos aparecem com o IP dele e o limite de tentativas do login pega todos juntos |
| `TICKETS_MEMORIA_ENVIOS_MB` | Opcional. Memória máxima, em MB, de todos os envios de arquivos em andamento. Padrão 250. O `cloudflare/worker.js` não a repassa hoje: em produção vale o padrão |

### Login autônomo

Decisão em `docs/decisoes/0015-login-autonomo.md`; desenho aprovado em `docs/memos/login-autonomo.md`. Rotas em `docs/api.md` (seção "Login autônomo e equipe"). Tabelas em `docs/modelo-de-dados.md`.

> Testado contra banco real em 13/12/2026. A migration `20261213000100_login_autonomo.sql` e o teste pgTAP `07_login_autonomo.test.sql` passaram na homologação e no local. O cadastro interno (decisão 0018) foi reescrito no mesmo dia e testado só no Supabase local: pgTAP 111/111 e `tests/api/login.test.mjs`. A migration `20261214000200_cadastro_interno.sql` foi aplicada na homologação em 13/12/2026.

```
telas ──► API (servidor/rotas/acesso.js) ──► Supabase Auth (só o servidor fala com ele)
                 │
                 └──► funções security definer do banco ──► sessão da API (a mesma do SSO)
```

- **Identidade.** Uma por pessoa no Supabase Auth, com e-mail confirmado. O sistema não guarda senha. As telas nunca chamam o Supabase Auth: o servidor chama (`supabaseAuth.js`), por causa do princípio 1.
- **Vínculo.** Cada empresa em que a pessoa entra é uma linha em `usuarios` com `auth_id`. Equipe: no máximo um vínculo ativo no sistema todo (índice `usuarios_um_vinculo_equipe`). Cliente: vários.
- **Sem cadastro público.** Quem cadastra as empresas é o **gestor do produto** (Grupo Silva), no painel da plataforma. Hierarquia: gestor do produto > Operador da empresa (papel `Dono`) > equipe e clientes. O gestor do produto vive em `tickets.gestores_produto` (sem `conta_id`) e é criado só por `scripts/criar-gestor.mjs`; entra por "Entrar como empresa" e recebe a sessão da plataforma. O cadastro aberto do Supabase Auth fica desligado (`enable_signup = false` em `supabase/config.jsonc`; na nuvem, desligue "Allow new users to sign up").
- **Cadastro de empresa.** `POST /plataforma/contas` (sessão da plataforma) cria a empresa com `tickets.plataforma_criar_conta`, numa transação com o convite do Operador: filas Básico, Intermediário e Avançado, SLA de 24, 48 e 72 horas úteis (alerta em 80%), horário seg–sex 9h–18h, feriados nacionais e duas categorias iniciais (Dúvida de uso e Outros), mais os dois papéis (Dono e Atendente) pelo gatilho. A Receita é consultada na hora (com cache); fora do ar, a empresa nasce só com o CNPJ e o nome. O e-mail do convite sai pelo provedor do sistema. O Operador aceita o convite, cria a senha e vira o Dono.
- **Login.** `POST /auth/login` com `tipo` `empresa` ou `cliente`. Com `tipo: "empresa"`, confere antes se o e-mail é de um gestor do produto ativo e, se for, devolve a sessão da plataforma. Senão: com um vínculo do tipo, devolve a sessão; com dois ou mais, devolve `escolher` e um token de identidade de 30 minutos; sem nenhum, `403 sem_vinculo` (pedir um convite). Não há mais `precisa_codigo`.
- **Convite.** O mesmo mecanismo (`tickets.convites_equipe`, token de 43 caracteres guardado como hash SHA-256, validade de 7 dias) serve para o **Operador** (criado pelo painel), a **equipe** (criado pelo Operador em `POST /equipe/convites`) e o **cliente final** (criado pelo Operador em `POST /convites-clientes`, sempre para uma empresa cliente). `POST /auth/convite/consultar` diz o tipo e se o e-mail já tem login (`tickets.identidade_existe`); `POST /auth/convite/aceitar` cria a identidade já confirmada (o link chegou no e-mail) ou confere a senha, e cria o vínculo. O link volta na resposta de quem convidou e, se o provedor de e-mail estiver ligado, vai também por e-mail, em HTML e texto puro (`compartilhado/emailConvite.js`, desde 18/12/2026; o servidor manda `html` ao Resend e ao Mailpit). Não há confirmação de e-mail por link nem código de cliente (removidos em 13/12/2026).
- **Troca de empresa.** `GET /auth/vinculos` e `POST /auth/trocar-empresa`. Só para sessões do login próprio.
- **Hierarquia.** Só dois papéis na equipe (decisão 0022, 18/12/2026): Dono, o Operador (nível 2), e o Colaborador, que é o papel `Atendente` (nível 1). O token da conta fica acima de todos (3). Os papéis Administrador (decisão 0018), Gestor, Supervisor e os criados pela conta foram removidos; só o Dono convida (sempre Colaborador), desvincula, cuida dos acessos de clientes e da ficha da conta. O banco só aceita esses dois nomes (`papeis_operador_ou_colaborador`) e não deixa o Colaborador ter chave `admin.*` (`papeis_gestao_so_do_operador`). Regras em `compartilhado/acesso.js`. Detalhes em `docs/permissoes.md`.
- **Limite de tentativas por IP** (`criarLimitador`, janela fixa, na memória do processo): login 20 em 5 minutos, "esqueci a senha" 5 por hora e convite 20 em 15 minutos. A consulta de CNPJ tem limite próprio (30 em 15 minutos por gestor ou por conta). Passou do limite: `429 limite_tentativas` com `Retry-After`. Com mais de uma instância do servidor, cada uma conta separado.
- **Limite por e-mail.** 20 senhas erradas em 15 minutos para o mesmo e-mail, de qualquer IP; senha certa zera. Também fica na memória do processo.
- **Log.** Cada entrada em uma empresa, com sucesso ou recusada por usuário desativado, entra em `log_acessos` (`tickets.registrar_acesso`) com IP e dispositivo. A entrada do gestor do produto não tem conta e não entra nesse log.
- **Funções que rodam antes de saber a conta** (`security definer`, só para `tickets_api`): `vinculos_da_identidade`, `equipe_em_outra_conta`, `convite_por_hash`, `identidade_existe`, `gestor_produto`, `plataforma_contas` e `plataforma_criar_conta`. (`criar_conta_autonoma` e `codigo_cliente_por_hash` foram apagadas.) São exceção deliberada à regra de filtrar por `conta_id`.

> Atenção: o limite de tentativas na memória não vale entre instâncias nem sobrevive a reinício. Para escalar, trocar por contador no banco ou no Redis.

> A confirmar: o SSO (`POST /auth/sso`) grava no log de acessos o IP do cabeçalho `X-Forwarded-For`, e o login próprio grava o `x-ip-cliente` (IP da conexão, ou do cabeçalho só com `TICKETS_PROXY_CONFIAVEL`). Os dois podem divergir atrás de um proxy.

### CNPJ no cadastro e nas empresas

Desenho em `docs/designs/cadastro-cnpj.md` (etapa 1 construída em 13/12/2026). Decisão em `docs/decisoes/0017-cache-global-de-cnpj-sem-conta-id.md`. Rotas em `docs/api.md` (seções "POST /cnpj/consultar", "Painel da plataforma" e "Dados da empresa e CNPJ"). Tabelas em `docs/modelo-de-dados.md`.

```
telas ──► API (servidor/rotas/cnpj.js) ──► servidor/cnpj.js ──► cache global (tickets.cnpj_consultas, 30 dias)
                                                   │                       │ não achou
                                                   │                       ▼
                                                   └──────────────► BrasilAPI (3 segundos)
```

- **Consulta.** `consultar(cnpj, { forcar })` em `servidor/cnpj.js`. Primeiro olha o cache global. Se não achar (ou se vier `forcar`), pergunta à BrasilAPI e grava no cache. CNPJ que a BrasilAPI não conhece vira `400 cnpj_invalido`. Falha de rede, tempo esgotado ou erro dela vira `502 servico_cnpj`. A consulta aceita o CNPJ numérico e o alfanumérico (IN RFB 2.229/2024); os dígitos verificadores são conferidos antes, em `compartilhado/cnpj.js`.
- **Provedor.** `CNPJ_PROVEDOR`: `brasilapi` (padrão), `falso` (testes e demo: raiz 99 = baixada, 98 = MEI, o resto = ativa) ou `desligado`.
- **Consulta da ficha.** `POST /cnpj/consultar` devolve a ficha da Receita (`fichaDaConsulta`): CNPJ, razão social, nome fantasia, situação, data da situação, atividade principal, porte, capital social, natureza jurídica, endereço, telefone e e-mail da Receita (MEI e empresário individual sem telefone, e-mail e endereço completo) e a classificação `situacao`. Desde 13/12/2026 exige sessão: a do painel da plataforma ou a da equipe com `clientes.editar`. Limite de 30 consultas em 15 minutos por gestor ou por conta, na memória do processo. O risco de a rota ser um proxy gratuito da BrasilAPI (decisão 0017) deixou de existir para quem não tem login.
- **LGPD.** Os sócios nunca são gravados. Em MEI e empresário individual, o CPF vem mascarado e não se grava telefone, e-mail nem endereço além de município, UF e CEP.
- **Quando cada conta e empresa recebe o CNPJ.** Cadastro da empresa assinante no painel da plataforma (CNPJ obrigatório; a Receita é consultada na hora do cadastro), "Nova empresa cliente" (`POST /empresas-clientes/nova`), sincronização por integração (opcional) e `PATCH` da ficha. Em `empresas_clientes` o CNPJ é único por conta (`empresas_clientes_cnpj_unico`); entre contas diferentes pode repetir.
- **Sem conferência do cliente final.** A conferência do CNPJ do cliente ao entrar com o código (`conferirCnpjCliente`, `409 cnpj_diferente`) saiu junto com o código de cliente. O cliente final não informa mais CNPJ; a empresa cliente tem o CNPJ cadastrado pelo Operador. A notificação `cnpj_informado_cliente` não é mais gerada (as antigas continuam). Notificação de CNPJ não gera e-mail.
- **Situação irregular.** BAIXADA, INAPTA, SUSPENSA e NULA são irregulares. A conta pode ligar `bloquear_cnpj_irregular` (Configurações): então a criação e a edição de empresa cliente e o convite de clientes dessa empresa respondem `409 cnpj_irregular`. O cadastro da empresa assinante no painel nunca é bloqueado. Desligado (padrão), só avisa.
- **Atualizar da Receita.** Só o Dono (Operador) e o token da conta chamam `POST /empresas-clientes/:id/cnpj/atualizar` e `POST /conta/cnpj/atualizar`. Limite de 5 por hora por conta, a mesma contagem para os dois (chave `atualizar:<conta>`).
- **Rotina de preenchimento.** `POST /interno/cnpj/revalidar` (cabeçalho `X-Tickets-Cron` = `TICKETS_CRON_SEGREDO`) preenche até 50 registros por rodada que têm CNPJ e ainda não têm dados da Receita (`cnpj_pendentes`, `cnpj_aplicar`). Quem chama hoje é o timer do Node (`CNPJ_REVALIDAR_NODE_HORAS`, `servidor/main.js`).
- **Princípios.** API primeiro (as telas só chamam a API). Multiempresa: toda tabela nova tem `conta_id`, menos `cnpj_consultas` (exceção aprovada; a outra do projeto é `gestores_produto`, decisão 0018). As funções `cnpj_pendentes` e `cnpj_aplicar` leem e gravam em todas as contas, porque a rotina roda sem conta; só o `tickets_api` executa e só a rota interna, protegida por segredo, as chama.

> Atenção: o limite de consultas fica na memória do processo, como os demais limites de entrada.

> Atenção: `consultar()` só usa o dado do cache se a `fonte` gravada for igual ao provedor atual. Dado do provedor falso não sai como se fosse da BrasilAPI. Mesmo assim, o provedor falso grava no mesmo cache global; evite usá-lo em banco de homologação ou produção.

> Divergência do planejado: o desenho previa um job diário do `pg_cron` chamando `POST /interno/cnpj/revalidar` e a revalidação de dados com mais de 30 dias. A migration só agenda a limpeza do cache; a rotina de preenchimento só roda pelo timer do Node e só pega registros sem dados da Receita.

### Segurança de entrada

- E-mail: toda entrada passa por `validarEmail` (`compartilhado/email.js`) e é gravada sem espaços e em minúsculas. Detalhes em `docs/api.md`, seção "Validação de e-mail".
- Anexos: além do tipo e da extensão, a API confere a assinatura dos primeiros bytes (`compartilhado/arquivos.js`). SVG, HTML e extensões de página são sempre recusados, e o link assinado força o download.
- Permissões: só o Operador mexe nas permissões, e só nas do Colaborador (as de administração são só dele); ninguém troca o próprio papel (`docs/permissoes.md`). Decisão em `docs/decisoes/0011-permissoes-por-papel-nas-rotas-de-gestao.md`, substituída em parte pela 0022.
- Fuso da conta: `PUT /admin/conta` recusa fuso que o sistema não conhece.

### Aba Clientes e uma PM por empresa

Decisão `docs/decisoes/0026-aba-clientes-e-uma-pm-por-empresa.md` (18/12/2026); rotas em `docs/api/clientes-e-cnpj.md`; tabelas em `docs/modelo-de-dados/contas-e-configuracao.md`. A PM de uma empresa vem da carteira (`carteira_clientes`) mais o cargo Project Manager, pela função `tickets.pms_da_empresa`. A regra de **uma PM por empresa** roda na API (`servidor/pmDaEmpresa.js`, `409 pm_unica`), não no banco: toda troca de carteira, de cargo ou de PM passa por `aposMudarPms`, que grava o histórico e prepara as boas-vindas na mesma transação. O e-mail sai depois da transação, por `enviarAgora` (fora da fila): se falhar, a troca vale. A tabela e a ficha carregam as empresas com uma consulta só e calculam situação, filtros e ordem em `compartilhado/clientes.js` e `compartilhado/saudeCliente.js`, as mesmas contas da demonstração. A migration `20261224000100_aba_clientes.sql` foi aplicada na homologação em 18/12/2026.

### Anexos

Bucket privado `ticket-anexos` (limite de 50 MB no bucket; o limite por arquivo vem da conta, padrão 20 MB). Não há política de acesso: só a API grava, com a chave de serviço, no caminho `<conta_id>/<ticket_id>/<uuid>-<nome>`. O download é por URL assinada de 5 minutos. O anexo de uma resposta por e-mail segue as mesmas regras e usa o caminho `<conta_id>/<ticket_id>/email-<id em emails_recebidos>-<posição>-<nome>`: repetir o processamento do mesmo e-mail sobrescreve o objeto (`x-upsert`) em vez de duplicar. `subirObjeto` só sobrescreve quando quem chama pede.

### Anexos de Contatos

Bucket privado `contatos-anexos` (migration `20261222000100_contatos.sql`; limite de 10 MB no bucket e na API, que usa o menor entre 10 MB e o limite da conta). Sem política de acesso: só a API grava, com a chave de serviço, no caminho `<conta_id>/<contato_id>/<uuid>-<nome>`, e o download é por URL assinada de 5 minutos. Os arquivos sobem **antes** da transação que grava a mensagem (o envio é lento e não pode segurar o contato travado); se a gravação falhar, o servidor os apaga. A conferência é a de `compartilhado/anexosContato.js` mais a do conteúdo (`conteudoConfere`). Os ajudantes de Storage são os de `servidor/rotas/anexos.js`.

### Meus documentos

Fase 1 (14/12/2026; desenho em `docs/designs/meus-documentos.md`; rotas em `docs/api.md`; tabelas em `docs/modelo-de-dados.md`). O modelo de pastas (`pastas_modelo`) é materializado em pastas reais por empresa cliente (`pastas_documentos`) pela função `tickets.materializar_modelo`, o único ponto que faz isso: a API a chama ao criar pasta no modelo, e o gatilho `after insert` de `empresas_clientes` a chama para empresa nova, o que cobre tela, sincronização e SQL. Desde 22/12/2026 o arquivo fica no banco (`documentos_arquivos`), comprimido sem perda por `servidor/compactar.js`, na mesma transação do documento (limite por arquivo da conta, padrão 20 MB). O download passa pela API com um token de 5 minutos (`servidor/auth.js`). Os antigos podem estar só no bucket privado `documentos-clientes` até `npm run docs:comprimir`. A conferência de tipo, extensão e assinatura do arquivo é a de `servidor/rotas/anexos.js`. Toda escrita grava um evento em `documentos_eventos` na mesma transação: é a fila de saída da fase 2 (robô do Google Drive), que **não foi construída**. O token da conta é recusado (`403`); a pessoa da empresa cliente só alcança a própria empresa (outra: `404`). Regras de quem pode o quê em `compartilhado/documentos.js` (`acessoDocumentos`) e em `docs/permissoes.md`.

Pendências de engenharia: `documentos_eventos` não tem retenção; "documentos" não está em `modulos` de `GET /me` (a confirmar).

### Respostas e registros

Erros do Postgres (`23505`, `23503`, `23514`, `22P02`, `P0002`...) viram erros da API sem expor detalhes. Nenhum token, segredo ou corpo de requisição vai para o log da função.

### Limite de requisições

Por conta, não por usuário. O `auth.js` chama `tickets.consumir_requisicao` assim que sabe a conta (token da conta ou sessão). A contagem é por minuto corrido e fica em `tickets.limite_requisicoes`. O limite é `configuracoes_conta.limite_requisicoes_min` (padrão 600, editável em `PUT /configuracoes`). Ao passar, a API responde `429 limite_requisicoes` com `Retry-After`. O job `tickets-limpar-limites` limpa as janelas antigas a cada hora.

### LGPD

`GET /usuarios/{id}/exportacao` e `POST /usuarios/{id}/anonimizar`, só para o Operador (perfil `gestor`) ou o token da conta. A anonimização troca nome, e-mail e `id_externo`, desativa o usuário e troca o destinatário em `email_envios` e o remetente em `emails_recebidos`. A exportação inclui `emails_recebidos`. Chamados e mensagens ficam no histórico, com o texto original. O log da função registra conta, usuário e quem pediu, sem dados pessoais. A exportação lista também os documentos que a pessoa enviou (`documentos_enviados`: só os dados do arquivo, sem o conteúdo) e os contatos da pessoa (`contatos_abertos`, `contato_mensagens` e `contato_anexos`, desde 18/12/2026). O documento pertence à empresa cliente: anonimizar a pessoa não apaga documentos, e o pedido de exclusão de um documento é atendido pelo Operador com "apagar de vez".

> A confirmar: não há registro de leitura ("quem acessou o quê"). Só as alterações ficam em `ticket_eventos`; as leituras não são registradas.

Os detalhes de cada endpoint ficam em `docs/api.md`.

## Telas

Detalhes em `docs/telas.md`.

- A pasta `web/` é um projeto próprio (React 19, JavaScript e Vite 8, sem `tsconfig`), com o `package.json` dele. Só fala com a API: o princípio 1 vale para as telas. Dependências: `react`, `react-dom` e `lucide-react` (ícones, desde 13/12/2026). Todas as telas seguem o design system do ClivDesk (`docs/designs/clivdesk-design-system.md`): `publico.css` e `Landing.jsx` nas públicas e `web/src/clivdesk.css` nas internas (importado em `SuporteTickets.jsx` depois de `sistema/sistema.css`; `estilos.css` e `sistema.css` continuam como base). As fontes Manrope e Open Sans vêm do Google Fonts, pelo `web/index.html` e pelo `web/demo.html` (o `index.html` também carrega JetBrains Mono, para os trechos de interface da landing). A landing (`Landing.jsx`) usa o kit da Taste Skill 2.5.1, copiado sem mudanças em `web/public/taste/`, com o CSS próprio em `web/public/landing/landing.css`. O hook `useKitTaste()` carrega o kit só enquanto a landing está montada e retira tudo ao sair, então as outras telas não o recebem. `web/vite.demo.config.js` e `web/vite.lib.config.js` usam `publicDir: false`: o kit não entra na demonstração nem na biblioteca embutível; só o build normal (`web/dist/`) leva `web/public/`. Detalhes em `docs/telas.md` ("Landing page"). A cor da marca de cada conta (`marca_cor`) não pinta mais as telas internas: vale só no `<MenuSuporte>` e no widget de chat do cliente. Decisão em `docs/decisoes/0016-nome-clivdesk-e-design-system.md`.
- O produto são dois componentes que a plataforma de origem embute: `<SuporteTickets apiUrl obterTokenSso>` (página inteira de suporte) e `<MenuSuporte apiUrl obterTokenSso aoCriarChamado>` (botão flutuante do cliente). O `main.jsx` é a página das telas do produto autônomo: sem sessão mostra a parte pública (`src/publico/`: landing, entrar, cadastro, código, convite e senha) e, com a sessão emitida pela API, mostra o `SuporteTickets`. O `plataforma.html` e o `plataforma.jsx` são só do ambiente local.
- A navegação é por estado (pilha de telas no contexto), sem rotas de URL, para não brigar com o roteador do host.
- A área do cliente final tem menu lateral desde 14/12/2026 (`web/src/telas/cliente/ShellCliente.jsx`: Início, Solicitar serviço, Solicitar chamado, Contatos (com o módulo `contatos` ligado), Meus documentos e FAQ), no lugar da barra superior. O `<MenuSuporte>` embutível continua usando `TelasCliente`. Detalhes em `docs/telas.md`.
- Dois caminhos de sessão. SSO: o JWT é gerado no servidor da plataforma, e o componente o troca por uma sessão em `POST /auth/sso` e renova sozinho. Login próprio: a parte pública recebe a sessão pronta de `POST /auth/login` (ou de convite e código) e a passa ao `SuporteTickets` na prop `sessao`; o cliente HTTP renova com `POST /auth/renovar` quando faltam menos de 10 minutos.
- O CORS da API está aberto, então a plataforma pode chamar a API de qualquer origem.

O build como biblioteca existe (`npm --prefix web run build:lib`, gera `web/dist-lib/suporte-tickets.js` e o CSS). O formato de entrega ao Silva Connect (pacote npm privado, CDN interno etc.) ainda não foi definido.

## Sistema completo (protótipo): KPIs e chat

> Atenção: os KPIs e relatórios existem no back-end real desde a fase 3 (seção "Fase 3 do back-end"). O chat existe desde a fase 2. O resto é o que o protótipo mostra (`docs/telas.md`) e o que o back-end deve seguir (`docs/decisoes/0009-sistema-completo-prototipo.md`).

### KPIs

As definições estão em `compartilhado/metricas.js` (o mesmo código da API e da demonstração; `web/src/demo/metricas.js` é só o adaptador). Cada KPI compara o período com o anterior.

| KPI | Definição |
| --- | --- |
| Chamados criados | Abertos no período (tela, API, e-mail e chat convertido) |
| Chamados resolvidos | Marcados como resolvidos no período |
| Backlog atual | Abertos agora: Novo, Em atendimento e Aguardando cliente |
| SLA cumprido | % dos resolvidos dentro do prazo do nível (horas úteis) |
| TMPR | Tempo médio entre a abertura e a primeira resposta pública do time |
| TMR | Tempo médio entre a abertura e a resolução (horas corridas) |
| Resolvido no 1º contato (FCR) | % resolvidos com uma única resposta do time e sem reabertura |
| Taxa de reabertura | % dos resolvidos que o cliente reabriu. Continua calculada em `compartilhado/metricas.js`, mas as telas de Relatórios a tiraram em 18/12/2026 (nada reabre mais) |
| Taxa de escalação | % dos criados que mudaram de nível |
| CSAT | % das avaliações com nota 4 ou 5 (chamados e chats) |
| Nota média | Média das notas de 1 a 5 |
| NPS | % de promotores (9–10) menos % de detratores (0–6), de −100 a 100 |
| TME | Espera média na fila do chat até ser atendido |
| TMA | Duração média da conversa, do atendimento ao encerramento |
| Abandono da fila | % dos clientes que saíram da fila do chat antes do atendimento |
| Autoatendimento (deflexão) | % das demandas resolvidas pelo chatbot ou artigos, sem humano |

> Divergência do planejado: o TMR é em horas corridas, enquanto o prazo do SLA é em horas úteis. Isso vem da definição do protótipo.

Os 29 relatórios e os gráficos do painel também estão em `compartilhado/metricas.js`. Na API, o SQL só carrega as linhas e as contas são feitas no módulo compartilhado (decisão 0010).

### Como o chat funciona

A fase 2 implementou o chat com consulta periódica (polling), sem Supabase Realtime. Pontos definidos pelo protótipo e seguidos pelo back-end:

- o cliente entra na fila, vê a posição e um tempo estimado, e é atendido por um consultor (status online, pausa com motivo ou offline);
- cada atendente tem um limite de chats simultâneos e só atende dentro do horário configurado;
- o consultor pode transferir, converter a conversa em chamado e encerrar; o cliente dá uma nota de 1 a 5 no fim;
- o chatbot responde antes da fila, com blocos configuráveis.

### Pendências do back-end real

- tokens de API com escopos, webhooks e entregas, e-mails recebidos (papéis, avaliações, pausas e log de acessos: fase 1; chat e chatbots: fase 2; KPIs e relatórios: fase 3);
- provedor de e-mail com webhook de entrada: **responder** chamados por e-mail já tem back-end (desde 17/12/2026, seção "Resposta por e-mail"); **abrir** chamado por e-mail continua pendente;
- tempo real do chat (hoje é polling) e job que marque como abandonada a conversa esquecida na fila;
- aplicar as demais políticas da administração (hoje só 4 são aplicadas; as outras são salvas);
- cronômetros (a atribuição automática já existe: veja "Distribuição automática" abaixo);
- testes dos módulos que ainda faltam.

### Fase 1 do back-end (implementada)

Migration `20261201000100_papeis_politicas_avaliacoes.sql` e `servidor/rotas/fase1.js`. Papéis e permissões por conta (lista de 16 chaves na época, 18 desde 14/12/2026, em `compartilhado/permissoes.js`, usada pela API e pelas telas; desde 18/12/2026 a conta tem só os papéis Dono e Atendente, decisão 0022), status e pausas do atendente, políticas e dados da conta em colunas `jsonb` de `configuracoes_conta`, avaliação do chamado e log de acessos. A API carrega o papel a cada requisição (`auth.js`) e confere com `tem`/`exigirPerm`. O `GET /me` informa `modulos`, e as telas escondem o que o back-end ainda não oferece. Tabelas: `docs/modelo-de-dados.md`. Rotas: `docs/api.md`.

### Fase 2 do back-end (implementada)

Migration `20261201000200_chat_chatbots.sql`, `servidor/rotas/chat.js` e `compartilhado/chatbot.js`. Tabelas: `chatbots`, `chats`, `chat_mensagens` e `chat_contadores` (`docs/modelo-de-dados.md`). Rotas: `docs/api.md`.

- **Fluxo do cliente.** `POST /chat/iniciar` cria a conversa (uma aberta por cliente; chamar de novo devolve a mesma). Com chatbot ativo em `chat_config.chatbot_id`, o bot roda primeiro. Sem chatbot, o sistema envia a saudação e coloca o cliente na fila Básico (N1). O bot pode transferir (entra na fila), abrir chamado ou encerrar.
- **Fila.** Status `espera` por ordem de `entrou_fila_em`. A posição vem de `row_number`. A espera estimada é `posição × 4 min ÷ atendentes online` (no mínimo 1 min; mínimo 1 atendente na conta). O atendente vê a fila só das filas de que é membro; quem tem `chat.supervisionar` vê tudo.
- **Atendimento.** Aceitar trava o atendente (`for update`) para dois aceites simultâneos não passarem do `limite_chats_por_atendente`. Aceitar também coloca o atendente online e fecha a pausa aberta.
- **Online.** `GET /chat/config` devolve `online` = dentro do horário (no fuso da conta, dias e `HH:MM` do `chat_config`) e pelo menos um membro do time com status online.
- **Chamado a partir do chat.** `abrirTicketDoChat` (`rotas/tickets.js`) cria o chamado com origem `chat`, inicia o SLA, grava o evento `criado` e notifica o cliente. Com `responsavelId` (conversão pelo consultor), o chamado já nasce assumido e Em atendimento. O cliente da conversa precisa ter empresa cadastrada.
- **Segredos.** Mensagens do cliente e do atendente passam por `mascararSegredos`. Só o cliente recebe o aviso.
- **Motor do chatbot** (`compartilhado/chatbot.js`: `executarBot`, `proximoBloco`, `rotuloDaOpcao`, `validarChatbot`). São funções puras, usadas pela API e pela demonstração (web), que importa o mesmo arquivo. Tipos de bloco: `mensagem`, `menu`, `pergunta` (grava a resposta em `bot_respostas`), `artigo`, `transferir`, `abrir_chamado` e `encerrar`. Executa até 30 blocos por vez e aceita no máximo 200 blocos por chatbot.
- **Princípios.** As telas só falam com a API. Todas as tabelas novas têm `conta_id` e RLS.

O bloco `artigo` mostra a pergunta, a resposta e o link do FAQ. A API carrega os artigos citados no chatbot (`artigosParaBot`, em `rotas/conhecimento.js`) e passa ao motor só os que o cliente da conversa pode ver (publicados e do produto da empresa dele, ou gerais). Na simulação, sem cliente, passa todos.

> Atenção: não há job que marque como `abandonado` uma conversa esquecida na fila. Só o cliente, ao sair, ou o time, ao encerrar, mudam o status. Conversa esquecida fica em `espera` e ocupa a posição da fila.

> Atenção: as telas usam polling (consulta periódica). Não há Realtime.

### Fase 3 do back-end (implementada)

Migration `20261201000300_relatorios.sql`, `servidor/rotas/indicadores.js` e `compartilhado/metricas.js`. Tabela nova: `relatorios_personalizados`, com índices por período (`docs/modelo-de-dados.md`). Rotas: `docs/api.md` (seção "Indicadores e relatórios"). Decisão: `docs/decisoes/0010-metricas-na-api-com-modulo-compartilhado.md`.

- **Como calcula.** `carregar` (em `indicadores.js`) faz as consultas SQL dentro da conta (RLS) e traz as linhas do período, o dobro dele, para comparar com o período anterior. As contas (KPIs, gráficos, relatórios) são funções puras de `compartilhado/metricas.js`. A demonstração monta os mesmos dados do estado em memória e chama o mesmo código.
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
- **Permissões mínimas.** `tickets_api` não apaga chamados, mensagens e anexos. Em `ticket_eventos` só lê e insere. Em `contas` só lê e altera, coluna por coluna, nome, marca, fuso e os dados do CNPJ (cnpj, dados da Receita, responsável e nicho).
- **Exceção: cache global do CNPJ.** A tabela `tickets.cnpj_consultas` não tem `conta_id`: guarda dado público da Receita, igual para qualquer conta. Tem RLS ligada, sem política e sem grant. O `tickets_api` só chega nela pelas funções `cnpj_cache_ler` e `cnpj_cache_gravar`. Decisão em `docs/decisoes/0017-cache-global-de-cnpj-sem-conta-id.md`.

A API usa esse papel em todas as consultas de negócio (`db.js`: `comConta` e `semConta`). `semConta` só chama as funções de autenticação e as funções do CNPJ (`cnpj_cache_ler`, `cnpj_cache_gravar`, `cnpj_pendentes`, `cnpj_aplicar`), que rodam como dono (`security definer`).

## Jobs agendados

Decisão em `docs/decisoes/0004-motor-sla-no-postgres.md`. Regras em `docs/sla.md`.

- A migration `20261130000700_jobs_pg_cron.sql` liga a extensão `pg_cron` e agenda o job `tickets-processar-sla`.
- Agenda: `* * * * *` (a cada 1 minuto). Comando: `select tickets.processar_sla()`.
- Roda como dono (`postgres`), então ignora o RLS. A função usa o `conta_id` de cada chamado. A API (`tickets_api`) não pode executá-la.
- Não roda em paralelo (trava consultiva) e é idempotente.
- Rodar a migration de novo substitui o agendamento do mesmo nome.
- Verificado localmente: `cron.job_run_details` mostra execuções com status `succeeded`.
- A migration `20261214000100_cnpj.sql` agenda o job `tickets-limpar-cache-cnpj` (`17 4 * * *`, todo dia às 04h17 UTC). Comando: `select tickets.cnpj_cache_limpar()`. Apaga do cache a consulta com mais de 30 dias cujo CNPJ não está em nenhuma conta nem empresa cliente. Consulta de CNPJ que já virou cadastro fica.
- A migration `20261227000200_abertura_por_email_e_helum.sql` agenda dois jobs: `tickets-sincronizar-helum` (`*/15 * * * *`; `select tickets.disparar_helum()`, que chama `POST /interno/helum/sincronizar` por `pg_net` só quando há empresa para consultar) e `tickets-limpar-avisos-email` (`32 4 * * *`; apaga de `email_envios` o aviso a remetente não cadastrado com mais de 90 dias).
- A migration `20261218000100_tramites_prazos_email.sql` agenda o job `tickets-limpar-emails-recebidos` (`27 4 * * *`, todo dia às 04h27 UTC). Apaga de `tickets.emails_recebidos` o que tem mais de 90 dias (o registro guarda o e-mail de quem escreveu).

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
- Vão por e-mail: `chamado_aberto`, `mensagem_publica`, `aguardando_cliente`, `lembrete_resposta`, `sla_alerta`, `sla_vencido`, `resolvido`, `fechado_automaticamente` e, desde 17/12/2026, `prazo_prorrogado`. Não vão (só na plataforma): `mensagem_cliente` (escopo: [A DEFINIR]), `escalado`, `atribuido`, `reaberto`, `confirmado`, `fechado` (manual) e `email_recusado`.
- Desde 17/12/2026 o **assunto é sempre** `Chamado #<número>: <assunto do chamado>`, em todos os tipos. O título do aviso (ex.: "Chamado #12 resolvido") passou para a primeira linha do corpo. Quem filtra e-mail do sistema pelo assunto antigo precisa trocar a regra.
- Cada e-mail leva `Message-ID: <id do envio@domínio>` e `Auto-Submitted: auto-generated`. Os e-mails do mesmo chamado para a mesma pessoa formam uma conversa: o primeiro dá o `conversa_id`, e os seguintes apontam para ele em `In-Reply-To` e `References`. O domínio é o da entrada de e-mail (`EMAIL_ENTRADA_DOMINIO`) ou, sem ela, o do remetente.
- O e-mail nunca leva o conteúdo de mensagem nem de nota interna. Leva o aviso, o assunto do chamado, a previsão do SLA no fuso da conta e o link montado a partir de `configuracoes_conta.url_chamado_modelo`. O banco monta só o texto (`tickets.montar_email`); na hora do envio, `compartilhado/emailAviso.js` monta o HTML no design do ClivDesk (verde-limão para o cliente, preto para a equipe) e os dois vão juntos (desde 21/12/2026). Pelo Resend, endereço de teste (`exemplo.com`, `example.*`, `.invalid`, `.test`) não é enviado (`emailDeTeste`, em `compartilhado/email.js`). O nome do remetente é o nome da conta. Isso vale para os e-mails da fila (chamados). Os e-mails de convite não passam pela fila: saem na hora (`enviarAgora`), em HTML e texto puro, no design do ClivDesk (`compartilhado/emailConvite.js`).
- O job só chama a API se houver e-mail pendente. A URL da API (`tickets_api_url`) e o segredo do cron (`tickets_cron_segredo`) ficam no Vault. Sem eles, o job não faz nada.
- A rota interna confere o cabeçalho com `TICKETS_CRON_SEGREDO` em tempo constante. Sem o segredo correto, responde `401`.
- Contatos (18/12/2026) **não** usa esta fila: o aviso ao cliente vai na hora, por `enviarAgora` (`servidor/rotas/emails.js`), só quando o time escreve e o contato pede o e-mail. Com o envio desligado nada é enviado e nada se acumula. Os avisos do sino de Contatos não têm chamado, então o gatilho `enfileirar_email` os ignora.
- Reenvio: cada falha espera 1, 5, 30 e 120 minutos. Na 5ª tentativa o status vira `falhou`. E-mail preso em `enviando` há mais de 10 minutos volta para a fila na próxima reserva.
- Provedor (`EMAIL_PROVEDOR`): `desligado` (padrão: nada é enviado e a fila acumula), `mailpit` (local) e `resend` (sugestão do escopo).
- Verificado localmente: chamado aberto, e-mail enfileirado, o `pg_cron` disparou sozinho em cerca de 30 segundos (HTTP 200) e o e-mail apareceu como enviado no Mailpit.

> A confirmar: o serviço de e-mail em produção continua [A DEFINIR].

> Divergência do planejado: não há alerta se e-mails ficarem como `falhou`. Hoje só dá para ver na tabela.

O job dispara quando há e-mail `pendente` vencido ou preso em `enviando` há mais de 10 minutos.

### Resposta por e-mail

Decisão em `docs/decisoes/0020-tramites-prazos-e-resposta-por-email.md`. Rotas e motivos em `docs/api.md` ("Resposta por e-mail"). Como ligar: `docs/como-rodar.md`. Vem desligada.

```
e-mail ao cliente ─► Reply-To: chamado+<token>@<domínio de entrada>
cliente responde ─► provedor (Resend, MX do domínio) ─► POST /api/v1/webhooks/email
                       assinatura ─► token ─► registro único ─► remetente ─► conteúdo ─► trâmite
```

- **Token.** HMAC-SHA256 de `email-chamado:<conta>:<chamado>` com `TICKETS_SESSAO_SEGREDO`, em base32 minúsculo (26 caracteres, 130 bits). O servidor o grava em `tickets.email_token` no primeiro envio (`tickets.definir_email_token`) e, ao receber, acha o chamado por `tickets.chamado_do_email_token` e **refaz o HMAC** para conferir. Duas funções `security definer` são a única passagem, porque o envio e a chegada não têm conta na sessão.
- **Assinatura.** Padrão Svix: HMAC-SHA256 de `<svix-id>.<svix-timestamp>.<corpo>` com `EMAIL_WEBHOOK_SEGREDO`, tolerância de 5 minutos, comparação em tempo constante.
- **Quem pode.** Cliente ativo com acesso ao chamado: quem o abriu ou, se o time ou a API o abriu em nome da empresa, qualquer cliente ativo dela. O e-mail do próprio sistema e dos endereços do domínio de entrada são ignorados. Se o provedor informar DMARC com falha, é recusado.
- **O que vira trâmite.** Só o texto novo (sem citação e sem assinatura), mascarado como na tela, mais os anexos que passam nas regras de anexo. Passa pelas mesmas regras da resposta pela tela (`responderPorEmail` em `servidor/rotas/tickets.js`): tira de Aguardando cliente e retoma o SLA. Chamado Resolvido ou Fechado não recebe a resposta (nada reabre; desde 18/12/2026).
- **Uma vez só.** `emails_recebidos` tem `provedor_id` único e `message_id` único por conta. O processamento é por etapas e retomável: uma falha no meio devolve erro ao provedor e o reenvio recomeça da linha em `recebido`.
- **Token inválido.** Só vai para o log do servidor (`email_recusado`): a tabela exige `conta_id`, e esse e-mail não tem conta. O mesmo vale para `destino_desconhecido` e `sem_remetente`.
- **Abertura de chamado (decisão 0028, 20/12/2026).** Sem o token, o servidor acha o endereço de abertura (`tickets.endereco_de_abertura`, no Para, no Cc ou em `received_for`) e o chamado citado (`tickets.chamado_do_email_enviado`, por `In-Reply-To`/`References`, ou `[#N]` no assunto). Chamado citado que serve recebe a resposta; senão o e-mail abre um chamado novo (`processarAbertura`, que usa `abrirPorEmail` e `inserirChamado` de `servidor/rotas/tickets.js`). Não abre nem responde: DMARC falho, robô, devolução e lista de e-mails. E-mail não cadastrado recebe um aviso (no máximo um por endereço em 24 horas, sem usuário em `email_envios`); o mesmo e-mail em mais de uma empresa avisa os Operadores. A confirmação sai na hora, sem esperar a rotina. Como ligar: `docs/como-rodar.md`. Rotas e motivos: `docs/api/chamados.md`.
- **Limites.** 20 e-mails por remetente em 10 minutos. O aviso automático de chamado encerrado sai uma vez a cada 24 horas por pessoa e chamado. Retenção de 90 dias (`tickets-limpar-emails-recebidos`).
- **Provedor.** `resend`: o webhook traz só os metadados; o texto, os cabeçalhos e os anexos são lidos pela API do Resend (`EMAIL_API_KEY`). `falso`: só para testes, com tudo no próprio webhook. A assinatura continua exigida.

> A confirmar: a política de reenvio do webhook do Resend (tentativas e intervalos) e se ele mantém o `Message-ID` próprio dos e-mails enviados não foram confirmados pela documentação do provedor. O formato de `authentication.dmarc` na API de e-mail recebido também não.

`POST /webhooks/email` é a primeira rota de webhook de **entrada**. Os webhooks de saída (princípio 6) continuam não implementados.

## Serviços externos

- Envio de e-mail das notificações: provedor [A DEFINIR] (código pronto para `resend`; `mailpit` no ambiente local).
- Recebimento de respostas por e-mail (opcional, desligado por padrão): Resend (webhook `email.received` e API de e-mail recebido), com um domínio de entrada de MX apontado para ele. Chamado só pelo servidor.
- Domínio do e-mail do convite: DNS sobre HTTPS do Cloudflare (`https://cloudflare-dns.com/dns-query`), chamado só pelo servidor, só com `EMAIL_PROVEDOR=resend`, com limite de 3 segundos. Só o domínio é enviado. Sem resposta, o convite segue (decisão 0030).
- Devolução de convite: o mesmo webhook do Resend, eventos `email.bounced` e `email.suppressed`.
- Cliente top: API de clientes do Helum (função `api-v1`, só leitura, por CNPJ), chamada só pelo servidor, com limite de 3 segundos e só para a conta com `helum_ativo` (decisão 0028). Nenhuma tabela do Helum foi criada ou alterada.
- Armazenamento de anexos: Supabase Storage (bucket `ticket-anexos`).
- Dados do CNPJ: BrasilAPI (`https://brasilapi.com.br/api/cnpj/v1`), chamada só pelo servidor, com limite de 3 segundos. Serviço público e gratuito, sem contrato. A BrasilAPI responde `429` ao `User-Agent` padrão do Node, por isso o servidor manda `user-agent: ClivDesk/1.0`. Testado em 13/12/2026: `POST /cnpj/consultar` com `00000000000191`, pela API ligada à homologação na nuvem, devolveu BANCO DO BRASIL SA, ATIVA. Provedor de reserva: não há (etapa 2).

## Ambientes

- Local: servidor Node na máquina (`npm run dev`) e, se quiser banco local, Supabase em Docker (`npm run db:start`). Veja `docs/como-rodar.md`.
- Homologação: projeto Supabase de homologação (banco, login, anexos e jobs), criado em 13/12/2026 (`tacijmnykceoseapwojb`, São Paulo), com todas as migrations aplicadas, inclusive a do CNPJ. O endereço público passou para a produção. Para testar na homologação, a API roda na máquina e aponta para esse projeto.
- Produção: no ar desde 22/12/2026 em `https://clivdesk.silvaconnect.com` (Cloudflare Containers e projeto Supabase `clivdesk-producao`). Cada envio para a `main` publica. Pendências em [deploy.md](deploy.md).

## Base de conhecimento (FAQ) por produto

Migration `20261203000100_base_conhecimento.sql`, `servidor/rotas/conhecimento.js` e `compartilhado/conhecimento.js`. Tabelas: `produtos`, `empresa_produtos`, `artigos` e `artigo_produtos` (`docs/modelo-de-dados.md`). Rotas: `docs/api.md`.

- **Visibilidade.** A regra fica na API, em `visivelParaCliente`: o cliente só vê artigo publicado dos produtos da empresa dele, ou artigo sem produto. O banco só isola por conta (RLS).
- **Busca.** `buscarArtigos` roda em memória (a API carrega os artigos da conta e filtra), pensada para algumas centenas de artigos. A demonstração e as telas usam a mesma função.
- **Produtos da empresa.** Chegam na sincronização (`POST /empresas-clientes`, campo `produtos`) ou por `PUT /empresas-clientes/{id}/produtos` (a tela Empresas saiu em 18/12/2026, decisão 0026; hoje só a API edita os produtos da empresa).
- **Importação.** `scripts/importar-faq.mjs` envia `dados/faq-grupo-silva.json` para `POST /artigos/importar`. Veja `docs/como-rodar.md`.
- **Princípios.** As telas só falam com a API. Todas as tabelas novas têm `conta_id` e RLS.

> Atenção: a busca em memória pode ficar lenta com milhares de artigos por conta. Nesse caso, trocar por busca de texto do Postgres.

## Distribuição automática de chamados

`servidor/distribuicao.js` e `compartilhado/distribuicao.js`. A configuração fica em `configuracoes_conta.politicas` (JSON). Os cargos e a carteira que a regra da carteira usa ficam em tabelas próprias (migration `20261217000100`; veja `docs/modelo-de-dados.md`). Rotas: `docs/api.md`. Decisão: `docs/decisoes/0013-distribuicao-automatica-e-visibilidade-do-atendente.md`.

- **Regra pura.** `compartilhado/distribuicao.js` (`validarDistribuicao`, `elegiveis`, `escolherResponsavel`, `escolherDaCarteira`) não acessa banco. A API carrega os membros da fila e quem tem cargo de chamados na carteira da empresa (status, chamados abertos, último chamado recebido e `atende_chamados`, vindo de `tickets.responde_chamados`). A demonstração monta os candidatos da fila com o cargo, mas não tem carteira de clientes.
- **Quem cuida do cliente antes da fila (17/12/2026, decisões 0019 e 0021).** Só recebe chamado quem tem cargo de chamados (Encarregado). Ao abrir, `distribuirTicket` tenta quem tem esse cargo na carteira da empresa (regra `carteira`) e só então a fila (`fila`), também só entre quem tem o cargo. A carteira recebe mesmo com a distribuição desligada. Na escalação a ordem se inverte: fila do novo nível, depois a carteira. As regras `pm_da_carteira` e `pm` da decisão 0019 deixaram de existir. Desenho em `docs/designs/cargos-e-carteira.md`.
- **O cargo diz em qual canal a pessoa responde (decisão 0021).** `tickets.cargos` tem `atende_contatos` e `atende_chamados`; a função `tickets.responde_chamados` diz se a pessoa tem um cargo de chamados. `autenticar` (`servidor/auth.js`) carrega `cargos`, `atendeContatos` e `atendeChamados` em cada requisição, e `GET /me` os devolve (`cargos`, `responde`). Nenhum papel dispensa o cargo: responder ao cliente, assumir, resolver, mudar status e ser o responsável exigem o cargo (`403`/`400`), e os gatilhos do banco repetem a regra. O que o cargo de contatos libera (responder, ser o responsável e receber o contato na carteira) existe desde 18/12/2026 em `servidor/rotas/contatos.js`, e o banco repete a regra. Desde a migration `20261220000100` (17/12/2026): contatos respondem Project Manager, Auditoria, TI e Analista de CRM; chamados, só o Encarregado (o cargo que se chamava Responsável). **Desde 18/12/2026** todo Encarregado vê, assume, responde, repassa e resolve qualquer chamado da conta, sem depender de carteira ou fila (`filtroVisibilidade` em `servidor/permissoes.js`; saíram `exigirMeuOuDaFila`, `naCarteira` e `ehMembroDaFila`). A carteira e a fila só decidem para quem vai o chamado novo e quem recebe o aviso.
- **Gatilhos.** `distribuirTicket` é chamada em `criarTicket`, `abrirTicketDoChat` (sem atendente definido) e `escalar`, e pelo botão "Distribuir agora" (que responde `409` só com a distribuição desligada e sem ninguém com cargo de chamados em nenhuma carteira). Se ninguém é escolhido, o aviso vai aos membros da fila que respondem chamados (`notificarFila`) ou, se nenhum responde, a todas as pessoas da conta com cargo de chamados.
- **Concorrência.** Cada conta tem um `pg_advisory_xact_lock` dentro da transação (por fila até 16/12/2026), para dois chamados abertos ao mesmo tempo não pegarem a mesma vez do rodízio.
- **Registro.** Evento `responsavel` sem autor, com `dados.automatico = true` e `dados.regra` (`carteira` ou `fila`; eventos de antes de 17/12/2026 podem ter `pm_da_carteira` ou `pm`). O "último recebido" do rodízio é lido desses eventos, e por isso o evento grava a hora real da atribuição (`clock_timestamp()`, desde 18/12/2026) e não a hora em que a transação começou (`now()`): com chamados abertos ao mesmo tempo, a vez saía trocada e dois chamados seguidos caíam na mesma pessoa.
- **Princípios.** Tudo roda dentro da conta (RLS e `conta_id`). A configuração é por conta (princípio 5). A tela só usa a API.

> Atenção: o "último recebido" e os chamados abertos são calculados por subconsulta a cada distribuição. Em filas com muitos membros e muitos eventos, isso pode pesar. Não medi.

## Pendências de arquitetura

- Seeds só rodam localmente. Para homologação será preciso outro caminho para criar a conta e a configuração inicial.
- O `homolog:deploy` foi removido do `package.json`. `npm run homolog:migrations` envia só as migrations. A publicação do servidor Node está preparada (`Dockerfile` e [deploy.md](deploy.md)), mas sem hospedagem definida.
- O `scripts/homolog.mjs` ainda aceita o argumento `deploy` (`supabase functions deploy api`), que não faz mais sentido.
- O envio de e-mails depende de o `pg_cron` do Supabase alcançar o servidor (`tickets_api_url` no Vault). Sem isso, use `EMAIL_ENVIO_NODE_SEGUNDOS`.
- O preenchimento dos dados da Receita só roda pelo agendador do Node (`CNPJ_REVALIDAR_NODE_HORAS`). O `pg_cron` não chama `POST /interno/cnpj/revalidar`: só limpa o cache. A etapa 2 (revalidação de dados com mais de 30 dias, aviso quando o CNPJ vira irregular, provedor de reserva) não foi construída.
