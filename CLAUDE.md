# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# ClivDesk (Sistema de Tickets) – Grupo Silva

**ClivDesk** é o nome deste sistema de chamados, da linha **GS** do Grupo Silva (decisão 0016, de 13/12/2026). O prompt de design que veio junto descrevia um monitor de grupos de WhatsApp: só o design system vale; essas funções não entram. Design system: `docs/designs/clivdesk-design-system.md`, aplicado a todas as telas: públicas em `web/src/publico/publico.css` e internas em `web/src/clivdesk.css` (carregado depois de `estilos.css` e `sistema.css`, que ficam como base). Nada de emoji nas telas: ícones só do `lucide-react`. A cor da marca de cada conta (`marca_cor`) vale só no `<MenuSuporte>`; o widget de chat usa a cor da configuração do chat. Cadastro com CNPJ: desenho em `docs/designs/cadastro-cnpj.md`; a Etapa 1 está construída e a migration `20261214000100_cnpj.sql` foi aplicada na homologação em 13/12/2026; a Etapa 2 não foi construída. Verificar se a pessoa é dona do CNPJ fica para quando houver cobrança: o pagamento no CNPJ serve de verificação (conversa com o usuário em 13/12/2026). **Não há cadastro público** (decisão 0018, de 13/12/2026): o gestor do produto cadastra cada empresa assinante num painel à parte e o Dono recebe convite por e-mail; equipe e clientes finais também entram só por convite. O código de acesso do cliente foi retirado. Hierarquia (conversa de 13/12/2026): **gestor do produto** (painel da plataforma; o primeiro é `ferramentas@ogruposilva.com.br`) cadastra as empresas assinantes; o **Operador** de cada empresa (papel `Dono` no banco e na API, "Operador" nas telas) usa as métricas, convida a equipe e os clientes finais. Não há papel Administrador. Um login do próprio Grupo Silva como empresa virá depois.

Sistema de chamados de suporte (help desk) **100% autônomo e multiempresa**: qualquer empresa se cadastra e usa sozinha, sem depender do Silva Connect. O Grupo Silva é a primeira empresa e valida o sistema na operação antes de ele ser vendido. Especificação original: `docs/ESCOPO_Sistema_de_Tickets.md`. Decisão do login autônomo: `docs/memos/login-autonomo.md`. Pendências: `docs/CHANGELOG.md`.

## Regra de manutenção deste arquivo

Atualize este `CLAUDE.md` por conta própria sempre que mudar stack, comandos, estrutura de pastas, regras ou arquitetura, no mesmo trabalho da mudança (pedido do usuário em 12/12/2026). Ao fim de cada entrega, mande ao usuário um relatório do que foi feito.

## Princípios (não quebrar)

1. **API primeiro:** as telas só chamam a API de tickets (Express). Nada acessa as tabelas diretamente, e o navegador nunca fala direto com o Supabase (nem para login).
2. **Produto autônomo:** login, telas e deploy próprios. Nenhuma dependência do Silva Connect; o SSO por JWT (`POST /auth/sso`) continua só como caminho opcional de integração.
3. **Multiempresa:** toda tabela tem `conta_id`, e toda consulta é filtrada por ele. Exceções aprovadas (13/12/2026), sem `conta_id` e acessadas só por funções `security definer`: o cache global de consultas de CNPJ `tickets.cnpj_consultas` e a tabela de operadores do painel da plataforma `tickets.gestores_produto`.
4. **Identidade e vínculo:** a pessoa tem uma identidade (Supabase Auth: e-mail e senha) e um vínculo por empresa (`tickets.usuarios`), criado só por convite. Cliente pode ter vários vínculos e escolhe a empresa ao entrar. Equipe (Operador, Gestor, Supervisor, Colaborador) tem no máximo 1 vínculo ativo; só o Operador da empresa atual desvincula.
5. **Configuração por conta:** SLA, horário comercial, feriados, categorias, filas e marca.
6. **Integração por eventos:** outras plataformas recebem mudanças por webhooks (ainda não implementado).

## Regras de negócio principais

- Níveis: N1 (uso), N2 (integração e automação), N3 (engenharia). Nas telas, e-mails e documentação para o usuário, os nomes são **Básico** (N1), **Intermediário** (N2) e **Avançado** (N3); no código, banco e API continuam N1/N2/N3.
- SLA de resolução: Básico 24h, Intermediário 48h, Avançado 72h, contando só horas do horário comercial e pulando feriados.
- Em "Aguardando cliente" o relógio do SLA pausa.
- Status: Novo → Em atendimento ⇄ Aguardando cliente → Resolvido → Fechado. Resolvido pode ser reaberto. Transição fora da tabela do escopo (seção 7.2) → `409`.
- Nota interna nunca aparece para o cliente, nem na tela nem na API.
- Papéis: o gestor do produto cadastra a empresa (CNPJ, nome e e-mail do responsável) e o convidado vira **Operador** ao aceitar (papel `Dono` no banco e na API; `rotuloPapel` mostra "Operador"). Só o Operador convida a equipe (Colaborador = papel `Atendente`, Gestor, Supervisor, papéis da conta), desvincula, transfere o papel (o antigo vira Gestor), cadastra as empresas clientes pelo CNPJ, convida por e-mail as pessoas de cada empresa cliente e cuida da ficha da conta. Não há papel Administrador (saiu na migration `20261214000200`: quem era Administrador virou Gestor, e o Gestor tem todas as permissões por chave, mas não convida). SSO com perfil `gestor` cai no papel Gestor. Convite (equipe ou cliente): link `/?convite=<token>`, 7 dias, só o hash SHA-256 no banco; quem não tem login cria nome e senha ao aceitar.
- Senha: 8 a 72 caracteres, com letra, número e caractere especial (`validarSenha` em `compartilhado/acesso.js`).
- CNPJ: a empresa assinante e cada empresa cliente cadastrada à mão exigem CNPJ (aceita o formato alfanumérico); a Receita preenche a razão social. Situação irregular na Receita só avisa; bloquear é opcional por conta (`bloquear_cnpj_irregular`: não cadastra nem convida para empresa cliente irregular) e nunca vale para o cadastro do assinante. Sócios (QSA) nunca são gravados; MEI e empresário individual sem telefone, e-mail ou endereço completo.
- Onde o escopo marca **[A DEFINIR]**, não invente regra: vira configuração por conta com o padrão sugerido.

## Comandos

Requisitos: Node 20.12+. Todo o código é JavaScript (ESM); não reintroduza TypeScript. O banco é o Supabase na nuvem: projeto de homologação `tacijmnykceoseapwojb` (São Paulo), com as migrations aplicadas em 13/12/2026. Também há o Supabase local no Docker (WSL2 instalado em 13/12/2026; o Docker Desktop precisa estar aberto): `npm run db:start` sobe só os serviços usados, aplica as migrations e o `supabase/seed.sql`; Studio em http://127.0.0.1:44323 e Mailpit (e-mails) em http://127.0.0.1:44324. O `supabase/config.jsonc` local tem o cadastro público desligado (`enable_signup` falso) e redireciona para http://localhost:5173. A migration `20261214000200_cadastro_interno.sql` (decisão 0018) foi aplicada na homologação em 13/12/2026, e o gestor do produto `ferramentas@ogruposilva.com.br` foi criado lá. A migration `20261215000100_documentos.sql` (Meus documentos) foi aplicada na homologação em 14/12/2026, por ordem do usuário.

```bash
npm install && npm run web:install
cp servidor/.env.example servidor/.env   # SUPABASE_DB_URL (Connect › Session pooler), SUPABASE_URL e as chaves novas SUPABASE_PUBLISHABLE_KEY/SUPABASE_SECRET_KEY (as antigas anon/service_role também valem). No painel: "Confirm email" ligado e TICKETS_URL_TELAS nas Redirect URLs
npm run dev                      # API Express em http://127.0.0.1:3000/api/v1 (node --watch), com o servidor/.env (nuvem)
npm run dev:local                # mesma API apontando para o Supabase local (lê `supabase status`; variáveis do ambiente vencem o .env)
npm run debug                    # mesmo servidor com --inspect; no VS Code: Run and Debug › "servidor"
curl http://127.0.0.1:3000/api/v1/saude

npm run test:unit                # node --test tests/unit/*.test.js, sem banco
node --test tests/unit/distribuicao.test.js              # um arquivo
node --test --test-name-pattern="rodízio" tests/unit/    # por nome
npm run test:api                 # integração: exige servidor + banco no ar; API_URL troca a base. Fluxos de login e CNPJ: TESTE_SUPABASE_URL, TESTE_SERVICE_ROLE_KEY e TESTE_DB_URL (tests/api/_plataforma.mjs). Com TESTE_DB_URL, cada arquivo cria e apaga as próprias contas "Teste automatizado" (tests/api/_ambiente.mjs), então roda também na homologação (API de teste na 3001, ver docs/como-rodar.md)
node --env-file=servidor/.env scripts/limpar-contas-teste.mjs [--dry-run]   # apaga contas/gestores/identidades "Teste automatizado" que uma rodada interrompida deixou
npm run test:db                  # pgTAP (supabase test db); exige Docker
npm run test:db:nuvem            # mesmos testes pgTAP direto no banco de SUPABASE_DB_URL, sem Docker (cada arquivo termina em rollback)
npx supabase db push --remote="$SUPABASE_DB_URL"   # aplica migrations pendentes sem access token (rode com --dry-run antes)
node --env-file=servidor/.env scripts/criar-gestor.mjs <email> [nome]   # cria ou reativa um gestor do produto (painel da plataforma); gera a senha e mostra uma vez (ou SENHA_GESTOR)

npm run web:dev                  # telas na porta 5173 (VITE_API_URL aponta para a API)
npm --prefix web run dev:demo    # demonstração em memória, sem API, porta 5175
npm --prefix web run build       # web/dist; o servidor Express serve essa pasta se existir
npm --prefix web run build:demo  # web/dist-demo/sistema-tickets-demonstracao.html (arquivo único)
npm --prefix web run build:lib   # biblioteca embutível em web/dist-lib/
```

Não há linter nem checagem de tipos: o build do Vite e os testes são a verificação. A máquina tem 8 GB de RAM.

## Arquitetura

Visão completa em `docs/arquitetura.md`; decisões em `docs/decisoes/`.

**Servidor (`servidor/`).** Express em Node. `main.js` carrega `servidor/.env`, sobe o app, serve `web/dist` se existir e, com `EMAIL_ENVIO_NODE_SEGUNDOS`, envia a fila de e-mails pelo próprio Node. `index.js` tem a lista de rotas (`rota(metodo, caminho, fn, publica)`) e `criarApp()` transforma cada uma em rota Express sob `/api/v1`. Os manipuladores (`rotas/*.js`) recebem um `Request` padrão da web (`lerJson(req)`, `req.headers.get`) e devolvem um objeto (JSON) ou `{ status, corpo }`. `:id` precisa ser UUID e `:chave` texto curto; parâmetro inválido cai no 404.

**Autenticação (`servidor/auth.js`, `servidor/supabaseAuth.js`, `servidor/rotas/acesso.js`, `servidor/rotas/equipe-acesso.js`).** A API emite a própria sessão (`emitirSessao`: JWT HS256, emissor `tickets-api`, `sub` = `usuarios.id`, claim `conta`, 60 min). Fluxo do login autônomo:
1. `POST /auth/login` (com `tipo` = cliente ou empresa): o servidor confere a senha no Supabase Auth por REST. Não há `/signup` (cadastro público desligado: `enable_signup` falso no `supabase/config.jsonc`; na nuvem, desligar "Allow new users to sign up" no painel). Identidades nascem só pelo servidor, com a chave secreta, ao aceitar um convite (`criarIdentidadeConfirmada`) ou pelo `scripts/criar-gestor.mjs`.
2. Login `empresa` de um gestor do produto ativo em `tickets.gestores_produto` vira **sessão da plataforma** (`emitirSessaoPlataforma`: emissor `tickets-api:plataforma`, `plataforma: true`, sem conta). Ela só vale em `/plataforma/*` e em `/cnpj/consultar` (`autenticarPlataforma`); `autenticar` recusa. `POST /plataforma/contas` cria a conta (`tickets.plataforma_criar_conta`, configuração padrão) e o convite do Dono na mesma transação; `GET /plataforma/contas/:id` devolve a ficha da empresa (dados da Receita, Operador, convite e contagens), só das contas que `tickets.plataforma_contas` lista.
3. `tickets.vinculos_da_identidade` lista os vínculos da pessoa. Com 1, sai a sessão. Com 2 ou mais, a API devolve `escolher` com um token de identidade (outro emissor, 30 min, recusado por `autenticar`) para `POST /auth/escolher`. Sem vínculo do tipo: 403 `sem_vinculo` (pedir convite).
4. Convites ficam em `tickets.convites_equipe`: `papel_id` (equipe, inclusive o Dono) ou `empresa_cliente_id` (cliente final, `/convites-clientes`). `POST /auth/convite/consultar` diz o tipo e se a pessoa já tem login; `POST /auth/convite/aceitar` cria a identidade (ou confere a senha) e o vínculo.

Convites guardam só o hash SHA-256 do token. A tabela antiga `tickets.codigos_clientes` ficou no banco, sem acesso pela API. O índice único parcial `usuarios_um_vinculo_equipe` garante 1 vínculo de equipe ativo por identidade. O limite de tentativas por IP (`compartilhado/acesso.js`) conta só dentro de um processo. O SSO opcional (`POST /auth/sso`) e o token da conta (hash SHA-256, servidor a servidor) continuam. `autenticar` carrega o papel e aplica o limite de requisições. Permissões por chave (`compartilhado/permissoes.js`) via `tem`/`exigirPerm`; o que só o Dono faz é conferido pelo nome do papel (`compartilhado/acesso.js`, `servidor/rotas/equipe-acesso.js`, `cnpj.js`, `fase1.js`).

**Banco (`supabase/migrations`, Supabase nuvem).** Tudo no schema `tickets`, que o PostgREST não expõe. Cada tabela tem `conta_id`, RLS e a política `isolamento_conta` (compara com `tickets.conta_atual()`, que lê `app.conta_id`). FKs compostas `(conta_id, x_id)`. O servidor conecta direto (`SUPABASE_DB_URL`, postgres.js) e toda operação de negócio passa por `comConta(contaId, tx => …)` em `servidor/db.js` (`set local role tickets_api` + `app.conta_id` vindo do token). `semConta` só chama funções `security definer` de autenticação. O motor de SLA é PL/pgSQL, rodado pelo pg_cron a cada minuto (`tickets.processar_sla()`). Anexos ficam no Supabase Storage (bucket privado `ticket-anexos`, link assinado de 5 min).

**CNPJ (`servidor/cnpj.js`, `servidor/rotas/cnpj.js`, `compartilhado/cnpj.js`).** `consultar()` lê o cache global (30 dias, só do mesmo provedor), senão chama o provedor (a BrasilAPI recusa o User-Agent padrão do Node: o servidor manda `ClivDesk/1.0`) (`CNPJ_PROVEDOR`: `brasilapi` padrão, `falso` para testes sem internet, `desligado`) e grava o cache. Receita fora do ar → `502 servico_cnpj`, e o cadastro segue sem os dados; `POST /interno/cnpj/revalidar` (segredo do cron) e o timer `CNPJ_REVALIDAR_NODE_HORAS` preenchem depois. O pg_cron apaga do cache o CNPJ sem conta nem empresa cliente depois de 30 dias. `POST /cnpj/consultar` (sessão de conta ou da plataforma) devolve a ficha inteira da Receita (`fichaDaConsulta` em `compartilhado/cnpj.js`), que os formulários de "Nova empresa" mostram antes de cadastrar. "Nome de usuário" nas telas é `contas.nome` (assinante) ou `empresas_clientes.nome` (cliente): opcional, cai na razão social; nos perfis aparece grande, com a razão social embaixo (`GET /me` traz `conta.razao_social`, `conta.cnpj` e `empresa_cliente`). Testes de integração do CNPJ rodam com `CNPJ_PROVEDOR=falso` e `TICKETS_PROXY_CONFIAVEL=1` (o teste troca o IP por `X-Forwarded-For` para não estourar os limites por IP).

**Cargos, carteira e PM (`servidor/rotas/cargos.js`, `servidor/distribuicao.js`, `compartilhado/distribuicao.js`, migration `20261217000100_cargos_e_carteira.sql`, decisão 0019).** O papel diz o que a pessoa pode fazer; o **cargo** (4 fixos por conta: Project Manager, Auditoria, TI, Analista de CRM; a API só lê) diz o que ela atende. A **carteira** (`carteira_clientes`) diz quem atende cada empresa cliente. Só o Operador grava (`PUT /equipe/:id/cargos`, `PUT /empresas-clientes/:id/atendentes`, `cargo_ids` obrigatório em `POST /equipe/convites`). O chamado novo chega na PM da carteira (`dados.regra` = `pm_da_carteira`); sem ela, em outra PM da conta (`pm`); sem PM nenhuma, na distribuição da fila (`fila`). Vale mesmo com a distribuição desligada. A PM designa só gente da carteira do cliente e continua vendo o chamado. O cliente escreve o assunto: `categoria_id` é opcional (sem ela, nível Básico), então toda consulta usa `left join tickets.categorias` e toda tela trata `categoria` nula. A migration **não** foi aplicada na homologação (espera ordem do usuário). O back-end antigo de Contatos está guardado na branch `guardado/contatos-pm`.

**Trâmites, prazos e resposta por e-mail (`servidor/rotas/tickets.js`, `servidor/rotas/email-entrada.js`, `servidor/emailEntrada.js`, `compartilhado/emailEntrada.js`, `compartilhado/prazos.js`, migration `20261218000100_tramites_prazos_email.sql`, decisão 0020).** `expectativa_cliente_em` é a data que o cliente espera (opcional, de hoje a 1 ano no fuso da conta): não muda o SLA e ninguém edita depois. `POST /tickets/:id/prorrogar` (só o responsável ou o Operador) muda o prazo com justificativa, guarda o original em `sla_vence_original_em` e cada mudança em `prazo_prorrogacoes`; o cliente vê o motivo se `prorrogacao_visivel_cliente` estiver ligado (padrão). `situacaoPrazo` separa "original", "prorrogado" e "vencido" nos relatórios. A resposta do cliente por e-mail entra por `POST /webhooks/email` (assinatura Svix; 404 sem `EMAIL_ENTRADA_PROVEDOR` e `EMAIL_ENTRADA_DOMINIO`): o token do endereço `chamado+<token>@<domínio>` diz a conta e o chamado, e o remetente precisa ser cliente ativo da mesma empresa. Cada e-mail é processado uma vez (`emails_recebidos`); recusados e ignorados ficam em `GET /emails-recebidos` (Operador ou token da conta). Responder um Resolvido dentro do prazo reabre; um Fechado não reabre e a pessoa recebe o link para abrir outro (no máximo um aviso a cada 24 h por pessoa e chamado). O assunto dos e-mails do chamado é fixo (`Chamado #N: <assunto>`), para a conversa ficar junta no programa de e-mail. A migration **não** foi aplicada na homologação (espera ordem do usuário).

**Meus documentos (`servidor/rotas/documentos.js`, `compartilhado/documentos.js`, migration `20261215000100_documentos.sql`).** Fase 1 do desenho `docs/designs/meus-documentos.md`, com API, telas e demo prontas; a fase 2 (Google Drive por Apps Script) foi retirada do desenho em 14/12/2026 e nada depende dela; uma integração com o Drive, se vier, começa por desenho novo (espelho de mão única por OAuth `drive.file`). A migration foi aplicada na homologação em 14/12/2026. O Operador mantém o modelo de pastas (`tickets.pastas_modelo`, rotas `/documentos/modelo*`, conferido pelo papel `Dono`); cada empresa cliente tem as pastas reais (`tickets.pastas_documentos`, `modelo_id` nulo = pasta extra) e os documentos (`tickets.documentos`, bucket privado `documentos-clientes`, caminho `<conta>/<empresa>/<documento>`). A materialização mora num só lugar: a função `tickets.materializar_modelo` (chamada pela API e pelo gatilho `after insert` de `empresas_clientes`, que cobre todos os caminhos de criação); arquivar no modelo é `tickets.arquivar_pasta_modelo`. Pasta do modelo não se edita na empresa (`409 pasta_do_modelo`). Lixeira em cascata com `lixeira_lote`; apagar de vez só o Dono e só da lixeira (`409 fora_da_lixeira`). Chaves `documentos.ver` e `documentos.gerenciar`; o colaborador responsável (`empresas_clientes.colaborador_responsavel_id`, volta a nulo por gatilho quando a pessoa é desativada) gerencia a empresa dele. Cliente final só a própria empresa (item de outra empresa = 404); token da conta recusado (403). Toda escrita grava em `tickets.documentos_eventos` (sem leitor desde que a fase 2 saiu; as colunas `drive_id` e `origem` também ficam sem uso). Os ajudantes de Storage (`lerArquivos`, `validarArquivos`, `subirObjeto`, `linkAssinado`, `apagarObjetos`) ficam em `servidor/rotas/anexos.js`. Pendências de engenharia: objeto órfão no Storage se a transação falhar após o envio, sem retenção de `documentos_eventos` e `documentos` fora de `modulos` de `GET /me` (`servidor/rotas/fase1.js`; a confirmar). Rotas em `docs/api.md`, tabelas em `docs/modelo-de-dados.md`.

**Erros.** Lance `ErroApi(status, "codigo", "mensagem", campo?)` (`compartilhado/http.js`). Todo código novo precisa entrar na tabela da seção 23 de `docs/guia-integracao.html`, senão `tests/unit/codigos-erro.test.js` falha.

**Módulos compartilhados (`compartilhado/`).** Funções puras sem acesso a banco (chatbot, métricas e 30 relatórios, distribuição, base de conhecimento, e-mail, anexos, mascaramento, permissões). São usados pelo servidor, pelas telas e pela demonstração, e testados em `tests/unit`. Padrão: o SQL só carrega linhas; o cálculo fica no módulo compartilhado.

**Telas (`web/`).** React 19 + Vite em JSX. Sem sessão, `main.jsx` mostra as páginas públicas (`web/src/publico/`: landing page com "Entrar como cliente", "Entrar como colaborador" (equipe; mesmo login `tipo: "empresa"`) e "Entrar como empresa" (Operador), sem cadastro; escolha de empresa, aceite de convite (`?convite=`) e senha esquecida; caminhos `/entrar`, `/entrar/colaborador`, `/entrar/empresa`, `/termos`). Sessão com `plataforma: true` abre o painel do gestor do produto (`web/src/painel/PainelPlataforma.jsx`: empresas assinantes, "Nova empresa" com consulta do CNPJ e convite do Operador; renova por `/plataforma/renovar`). `web/src/plataforma.jsx` é outra coisa: a página de exemplo do Silva Connect. A landing (`Landing.jsx`) usa o kit da Taste Skill copiado em `web/public/taste/` mais `web/public/landing/landing.css`, carregados só enquanto ela está montada (`useKitTaste()`); demo e biblioteca não levam `web/public` (`publicDir: false`). As telas de entrada usam `CartaoEntrada` (`publico/comum.jsx`): painel preto da marca à esquerda e formulário à direita; com sessão de conta, mostra `<SuporteTickets>`. A sessão fica no `sessionStorage`. Na tela Clientes, "Acessos de clientes" (só o Operador) cadastra empresa cliente, convida e revoga convites. A área do cliente final tem menu lateral (`telas/cliente/ShellCliente.jsx`: Início, Solicitar serviço (genérica), Solicitar chamado (os chamados existentes), Meus documentos e FAQ (Central de ajuda)); a antiga barra superior (`BarraTopo`) saiu de `SuporteTickets.jsx`, e o `<MenuSuporte>` continua usando `TelasCliente`. Meus documentos usa `componentes/documentos.jsx` (`NavegadorDocumentos`, também na aba Documentos da ficha da empresa cliente, em `sistema/FichaEmpresa.jsx`, junto do bloco "Colaborador responsável" e do "Contato do cliente"); o modelo de pastas fica em Administração › Documentos (`sistema/ModeloPastas.jsx`, só o Operador). A aba Contatos do time (`sistema/Contatos.jsx`) é **só front**, com dados de exemplo no navegador (`sistema/contatosExemplo.js`): sem rota, tabela ou e-mail até o usuário pedir o back-end. Ícones: `lucide-react`. `<SuporteTickets>` e `<MenuSuporte>` continuam embutíveis (`web/src/index.js`). Navegação por estado (`contexto.jsx`), sem rotas de URL. As telas só usam `web/src/api/cliente.js`. `web/src/demo/apiDemo.js` é uma **segunda implementação em memória** das regras: ao mudar comportamento da API, confira se a demo precisa mudar.

## Documentação é obrigatória

- A documentação fica em `/docs` e precisa refletir o código de hoje.
- **Ao terminar qualquer funcionalidade, endpoint, migration, regra de SLA ou tela, chame o subagente `documentador` antes do commit.**
- Para documentar manualmente: `/documentar`.
- No GitHub, o workflow `docs.yml` confere cada pull request e completa a documentação que faltar.

## Convenções

- Idioma dos nomes no código: português (tabelas, campos e variáveis). Textos de interface em português do Brasil.
- Stack: JavaScript em todo o projeto.
  - Servidor: Node + Express 5 (`servidor/`), dependências `express`, `postgres` e `jose`.
  - Banco: Supabase (PostgreSQL 17). Migrations em `supabase/migrations` (nome `AAAAMMDDhhmmss_descricao.sql`). Tabela nova: `conta_id`, RLS, política `isolamento_conta`, grants mínimos para `tickets_api` e teste pgTAP de isolamento.
  - Login: Supabase Auth, chamado só pelo servidor. Senha nunca passa pelo nosso banco.
  - Anexos: Supabase Storage, bucket privado, URLs assinadas e expiráveis.
  - Jobs de SLA: pg_cron no Supabase, a cada 1 minuto.
  - Front-end: React + JSX em `web/`.
  - E-mail transacional: código pronto para `mailpit` e `resend`; provedor de produção [A DEFINIR].
- Ambientes: projeto Supabase separado para homologação e para produção (homologação criada; produção não). O servidor Node precisa de hospedagem própria (ex.: Render, Railway ou VPS) [A DEFINIR].
- Fuso padrão: America/Sao_Paulo. Datas gravadas em UTC.
- Segredos só em `servidor/.env` (fora do Git) ou nas variáveis do servidor de produção. Nunca commitar tokens, senhas ou chaves.

## Regras de trabalho do usuário

- Tudo é para o usuário testar: nada vai para homologação, produção ou clientes sem ordem explícita.
- Commit só quando o usuário pedir ou ao fechar uma fase combinada. Mensagem de commit via heredoc no bash.
- No Windows, não edite arquivos com `Get-Content`/`Set-Content` do PowerShell (corrompe acentos); use as ferramentas de edição.
- Quando o usuário pedir HTML, gere o `build:demo` e entregue o arquivo.
