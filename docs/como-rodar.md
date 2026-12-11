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

### Skills do Claude Code (opcional)

O projeto traz as skills de [mattpocock/skills](https://github.com/mattpocock/skills) em `.agents/skills/`, com as versões travadas em `skills-lock.json`. O Claude Code lê as skills em `.claude/skills/`, que são atalhos para `.agents/skills/` e não vão para o Git. Depois de clonar, recrie os atalhos:

```
npx skills install
```

Para atualizar as skills: `npx skills update -p`.

## Variáveis de ambiente

Há dois modelos. Copie cada um e preencha. Os arquivos `.env` nunca vão para o Git (o `.gitignore` ignora `.env` e `.env.*`, menos `.env.example`).

1. `.env.example` para `.env` na raiz. Lido pelo CLI e por `scripts/homolog.mjs`:
   - `SUPABASE_PROJECT_REF_HOMOLOG`: Reference ID do projeto de homologação.
   - `SUPABASE_ACCESS_TOKEN`: token pessoal de acesso. Opcional, se você rodar `npx supabase login`.
   - `SUPABASE_DB_PASSWORD`: senha do banco de homologação, usada pelo `link`.
2. `supabase/functions/.env.example` para `supabase/functions/.env`. Segredos das functions, lidos por `npm run functions:serve`. As variáveis `SUPABASE_*` são injetadas pelo Supabase. Preencha:
   - `TICKETS_SESSAO_SEGREDO`: obrigatória. Assina os tokens de sessão (mínimo 32 caracteres). Gere com `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
   - `TICKETS_URL_PUBLICA`: opcional. Local: `http://127.0.0.1:44321` (para os links assinados de anexos abrirem no navegador).
   - `TICKETS_DB_URL`: só local. O host injetado tem "_" e o Deno não resolve. Use `postgresql://postgres:postgres@db:5432/postgres`.
   - `TICKETS_CRON_SEGREDO`: segredo da rota interna de e-mails (mínimo 32 caracteres). Precisa ser igual ao segredo `tickets_cron_segredo` do Vault. Local: copie o valor de teste que está no `supabase/seed.sql`.
   - `EMAIL_PROVEDOR`: `desligado` (padrão: nada é enviado e os e-mails ficam na fila), `mailpit` (local) ou `resend`. Local: `mailpit`.
   - `EMAIL_REMETENTE`: endereço do remetente (ex.: `suporte@seudominio.com.br`). O nome exibido é o nome da conta.
   - `EMAIL_API_KEY`: chave do provedor, só para `resend`.

Em homologação, os segredos das functions são enviados com `npx supabase secrets set NOME=valor --project-ref <ref>`.

## Rodando localmente

1. Abra o Docker Desktop. Não é preciso entrar na conta do Docker: as imagens do Supabase são públicas.
2. Suba o Supabase local (na primeira vez ele baixa as imagens e demora alguns minutos):
   ```
   npm run db:start
   ```
   O `db:start` aplica as migrations, mas **não carrega** o `supabase/functions/.env`. Para usar a API localmente, serve as functions com o `.env` (deixe este terminal aberto):
   ```
   npm run functions:serve
   ```
3. Teste a saúde da API:
   ```
   curl http://127.0.0.1:44321/functions/v1/api/v1/saude
   ```
   Resposta esperada: `{"status":"ok","versao":"v1"}`.

### Telas locais

Com a API no ar (`db:start` e `functions:serve`):

1. Instale as dependências das telas (uma vez): `npm run web:install`.
2. Suba as telas: `npm run web:dev`. Abre em http://localhost:5173.
3. Gere um link de acesso para um usuário de teste, em outro terminal: `npm run web:sso -- cliente` (ou `atendente`, `gestor`). O script cria a empresa e o usuário de demonstração pela API (o atendente entra em todas as filas ativas) e imprime um link válido por 8 horas. Abra o link no navegador.
4. Para trocar de usuário, use "trocar usuário" no rodapé e gere outro link.

O `web:sso` usa o token da conta e o segredo SSO de TESTE do `seed.sql`. Só vale no ambiente local. Em produção, o servidor do Silva Connect gera o JWT SSO (veja `docs/telas.md`).

### Testar de verdade com várias pessoas: simulador do Silva Connect

`npm run local:connect` abre em http://localhost:5180 uma página que faz o papel do Silva Connect (a plataforma de origem). Nela você:

- cria empresas clientes e marca os produtos contratados (eles definem o FAQ que o cliente vê);
- cria pessoas: cliente (de uma empresa), atendente (escolhendo as filas) ou gestor;
- clica em **Entrar** ao lado de qualquer pessoa da conta, e o sistema real abre logado como ela;
- clica em **Plataforma** ao lado de um cliente: abre `web/plataforma.html` (em `WEB_URL`, padrão http://localhost:5173), uma página de exemplo do Silva Connect logada como esse cliente, só com o botão flutuante `<MenuSuporte>` e uma lista dos chamados recebidos por `aoCriarChamado` (id, número e assunto). Rota do simulador: `/plataforma?id=`. Serve para ver o menu do cliente e o aviso de chamado criado;
- usa a seção **Localizar chamado** (rota `/localizar`): busca por número, id do cliente (`cliente_id_externo`) ou id da empresa (`empresa_id_externo`). O simulador chama `GET /tickets` com o token da conta (que fica só no servidor do simulador) e mostra a consulta usada e os chamados achados, com o link "Abrir" (`/?chamado=<id>`).

Cada aba do navegador guarda o próprio login, então dá para ter o cliente numa aba e o atendente em outra ao mesmo tempo. Quem o gestor cadastra na tela Equipe também aparece na lista e entra pelo mesmo botão. O simulador usa os valores de TESTE do `seed.sql`, só aceita conexões da própria máquina e não existe em produção. Para começar do zero: `npm run db:reset` e depois importe o FAQ de novo (`scripts/importar-faq.mjs`).

Variáveis (opcionais): `VITE_API_URL` troca a API que a página de desenvolvimento usa (padrão `http://127.0.0.1:44321/functions/v1/api/v1`). No `web:sso`, `API_URL` e `WEB_URL` mudam a API e o endereço das telas.

### Demonstração sem servidor

Para mostrar as telas a alguém sem subir nada:

1. `npm run web:install` (uma vez).
2. `npm --prefix web run build:demo`.
3. Abra `web/dist-demo/sistema-tickets-demonstracao.html` no navegador (dois cliques). Funciona sem servidor e sem internet. O arquivo único tem cerca de 550 KB e pode ser enviado por e-mail.

A demonstração mostra também o protótipo do sistema completo (chat, relatórios, quadro de chamados, administração e mais; veja `docs/telas.md`), com 60 dias de histórico fictício.

Use a barra do topo para trocar de perfil (Carla, Bruno, André e Gabriela), "Como testar" para o roteiro e "Recomeçar" para limpar os dados. Os dados ficam no navegador.

Para desenvolver a demonstração, `npm --prefix web run dev:demo` (abre o navegador). `npm --prefix web run build:demo` gera o arquivo único de cerca de 550 KB.

> Atenção: a demonstração não substitui a homologação. Ela imita as regras principais com dados fictícios. O job de SLA real (encerramento automático, lembrete, alertas) e os e-mails não são simulados. Detalhes em `docs/telas.md`.

Porta das telas: 5173. Portas locais (padrão do `config.jsonc`): API 44321, banco 44322, Studio 44323, e-mail de teste (Mailpit) 44324.

> Por que 443xx e não 543xx: no Windows, o Hyper-V (usado pelo Docker Desktop e pelo WSL) reserva faixas de portas que podem pegar as portas 543xx do padrão do Supabase, e o `db:start` falha. As portas 443xx ficam fora dessas faixas. Se o `db:start` reclamar de porta em uso ou sem permissão, veja as faixas reservadas com `netsh int ipv4 show excludedportrange protocol=tcp` e escolha outras portas no `supabase/config.jsonc`. Se mudar, atualize também `TICKETS_URL_PUBLICA` e `API_URL`/`VITE_API_URL`.

### Ver os e-mails locais

Com `EMAIL_PROVEDOR=mailpit` e o `functions:serve` rodando, os e-mails das notificações aparecem no Mailpit, em http://127.0.0.1:44324. O `pg_cron` dispara o envio a cada minuto (em testes, cerca de 30 segundos depois do chamado aberto). O link do chamado vem de `url_chamado_modelo` (no seed: um endereço local fictício). Se nada chegar, confira se `TICKETS_CRON_SEGREDO` é igual ao do seed e consulte `select status, ultimo_erro from tickets.email_envios`.

Scripts disponíveis:

| Script | O que faz |
| --- | --- |
| `npm run db:start` | Sobe o Supabase local (`supabase start`) |
| `npm run db:stop` | Para o Supabase local |
| `npm run db:status` | Mostra o estado e as URLs locais |
| `npm run db:reset` | Recria o banco local, aplica as migrations e o `seed.sql` |
| `npm run test:db` | Roda os testes do banco (pgTAP) com `supabase test db` |
| `npm run functions:serve` | Serve as Edge Functions com o `supabase/functions/.env`, com os logs no terminal. Necessário para usar a API |
| `npm run test:unit` | Testes unitários (`tests/unit`, Node) |
| `npm run test:api` | Testes de integração da API (`tests/api`). Exige `db:start` e `functions:serve` rodando |
| `npm run web:install` | Instala as dependências das telas (`web/`) |
| `npm run web:dev` | Sobe as telas em http://localhost:5173 |
| `npm run test:desempenho` | Mede `GET /tickets` com 10 mil chamados na "Conta de Teste" local (veja Testes) |
| `npm --prefix web run build:lib` | Gera a biblioteca das telas em `web/dist-lib/` (veja `docs/telas.md`) |
| `npm --prefix web run build:demo` | Gera a demonstração sem servidor em `web/dist-demo/sistema-tickets-demonstracao.html` (veja abaixo) |
| `npm --prefix web run dev:demo` | Sobe a demonstração em modo de desenvolvimento |
| `npm run web:build` | Confere os tipos e gera o build das telas em `web/dist/` |
| `npm run web:sso -- <perfil>` | Imprime o link de acesso local (`cliente`, `atendente` ou `gestor`) |
| `npm run local:connect` | Simulador local do Silva Connect em http://localhost:5180: cria empresas e pessoas, entra como cada uma, abre a página de exemplo com o `<MenuSuporte>` (Plataforma) e localiza chamados (Localizar chamado) |
| `npm run homolog:link` | Liga o repositório ao projeto de homologação |
| `npm run homolog:migrations` | Envia as migrations pendentes ao projeto de homologação (`supabase db push --linked`) |
| `npm run homolog:deploy` | Publica a função `api` em homologação |

## Banco e migrations

- As migrations ficam em `supabase/migrations/`, em ordem: `base`, `contas_e_pessoas`, `configuracao`, `tickets`, `rls`, `motor_sla`, `jobs_pg_cron`, `api_autenticacao_e_anexos`, `emails`, `lgpd_limite_saude` e `nomes_dos_niveis`. A `jobs_pg_cron` agenda o job de SLA no `pg_cron` (a cada minuto), que passa a rodar assim que o banco local sobe. A última cria as funções de autenticação da API, a `criar_conta` e o bucket `ticket-anexos`.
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

O script roda `supabase test db`. Hoje são 71 testes em 6 arquivos. Cada arquivo roda dentro de uma transação que é desfeita no fim.

`01_multiempresa.test.sql` (12 testes) confere:

- Referência entre contas é recusada (chave estrangeira composta).
- Usuário cliente sem empresa é recusado.
- Isolamento de leitura, gravação e alteração entre contas.
- Numeração dos chamados: 1 e 2 na conta A, 1 na conta B.
- Eventos imutáveis (nem a API nem o dono alteram ou apagam).

`03_emails.test.sql` (10 testes) cobre a fila de e-mails: quais tipos enfileiram, usuário inativo, texto (previsão no fuso da conta, link e remetente), reenvio com espera, status `falhou` na 5ª tentativa e `enviado`.

`02_motor_sla.test.sql` (23 testes) cobre os casos 1 a 9, 15 e 16 da seção 15 do escopo:

- Vencimento em horas úteis: fim de semana, feriado e pausa de almoço. Exemplo: Básico (N1) aberto na sexta 16h vence na quarta 13h.
- Pausa e retomada em "Aguardando cliente".
- Escalação e reabertura, com o evento `sla_recalculado`.
- Alerta e vencimento pelo job, sem duplicar ao rodar duas vezes.
- Lembrete e encerramento automático após 5 dias úteis, e fechamento de "Resolvido" após 7 dias corridos.

`04_papeis.test.sql` (10 testes) cobre a fase 1 do sistema completo: conta nova recebe os 4 papéis padrão, permissões do Administrador e do Atendente, `criar_papeis_padrao` idempotente, papel automático para gestor e atendente novos, papel de outra conta recusado (`23503`), e isolamento por conta (papéis, log de acessos e criação de papel em outra conta).

`06_base_conhecimento.test.sql` (8 testes) cobre a base de conhecimento: as quatro tabelas, o isolamento por conta e as referências entre contas.

`05_chat.test.sql` (8 testes) cobre a fase 2: numeração das conversas por conta, um chat aberto por cliente, "em atendimento" exige atendente, ordem das mensagens na mesma transação, isolamento por conta e mensagens que a API não pode apagar.

Os testes passam `p_agora` fixo (dezembro de 2026) para o resultado não depender do relógio.

### Testes unitários

`npm run test:unit` roda 47 testes, sem Supabase: 7 de `tests/unit/email.test.ts` (validação de e-mail: normalização, formato, limites de tamanho e caracteres de cabeçalho), 5 de `tests/unit/arquivos.test.ts` (conferência do conteúdo dos anexos pela assinatura, SVG e HTML recusados), 4 de `tests/unit/mascarar.test.ts` (mascaramento de chaves e senhas em textos), 9 de `tests/unit/metricas.test.ts` (KPIs de chamados, de satisfação e do chat, período anterior, série diária no fuso da conta, os 30 relatórios, personalizados e CSV), 11 de `tests/unit/conhecimento.test.ts` (visibilidade por produto, busca e validação do artigo) 3 de `tests/unit/chatbot.test.ts` (bloco `artigo` do chatbot) e 8 de `tests/unit/distribuicao.test.ts` (rodízio, menos ocupado, só online, limite por atendente, desativada, sem candidatos e validação da configuração).

### Testes da API

`npm run test:api` roda 77 testes de integração, em `tests/api/email.test.mjs` (2 testes: `POST /usuarios` recusa e-mail inválido e grava o normalizado), `tests/api/seguranca.test.mjs` (14 testes: limites de `admin.equipe`, perfil do SSO e de `POST /usuarios`, saída das filas, rotas por permissão do papel, anexo SVG e HTML disfarçado recusados, download forçado e fuso inválido em `PUT /admin/conta`), `tests/api/api.test.mjs`, `tests/api/limite.test.mjs`, `tests/api/fase1.test.mjs` (papéis, equipe, status, políticas, avaliações e log de acessos; 8 testes) e `tests/api/fase2.test.mjs` (chat: fila e visibilidade, aceitar, limite, encerrar e avaliar, transferir e converter em chamado, chatbot e configuração; 5 testes) `tests/api/fase3.test.mjs` (permissões, painel com filtros, catálogo dos 30 relatórios, personalizados e exportação sem fórmulas nem segredos; 5 testes) e `tests/api/conhecimento.test.mjs` (base de conhecimento: visibilidade do cliente por produto e rascunho, busca, visualização e votos, permissão para editar, importação sem duplicar e troca de produtos da empresa; 9 testes). `tests/api/distribuicao.test.mjs` (12 testes: configuração e permissão, os três modos, só online, limite, painel por fila, evento sem autor, visibilidade do atendente, filtro `atribuicao` e a aba Cliente do chamado, com fila e categoria próprias para não mexer nos outros chamados). Em `fase1.test.mjs` há também o teste de `GET /equipe/{id}/atividade` (agora 9 testes) e `tests/api/integracao.test.mjs` (6 testes: abertura devolve id e número, `GET /tickets?numero=` com e sem `#`, `id_externo` do cliente e da empresa no chamado, filtros `cliente_id_externo` e `empresa_id_externo`, número inválido recusado com `400` no campo `numero`, e cliente que só acha os chamados da própria empresa), com ajudantes em `tests/api/_comum.mjs`, um arquivo de cada vez (`--test-concurrency=1`). Antes, deixe rodando `npm run db:start` e `npm run functions:serve` (com o `.env` preenchido). Eles usam os tokens de teste do `seed.sql` (só local) e, se preciso, `API_URL` para apontar para outra base. Cobrem os casos 10, 11, 12, 13, 14, 17 e 18 da seção 15 do escopo, mais o fluxo completo do chamado, permissões e ordenação da fila. O teste de e-mails exige o Mailpit local (`MAILPIT_URL` muda o endereço): ele confere que a rota interna recusa segredo errado, esvazia a fila de envios em lotes de 50 (até 40 chamadas) e só então confere que o e-mail chegou. Sem isso, a fila acumulada no banco local podia deixar o e-mail do teste para um lote seguinte.

> Conferido em 10/12/2026: 47 testes unitários e 71 de API passando no ambiente local.
> Conferido em 11/12/2026: 48 unitários (inclui `tests/unit/codigos-erro.test.ts`, que garante que todo código de erro da API está na tabela do guia) e 77 de API passando, com os 6 novos de `tests/api/integracao.test.mjs`.

O teste `limite.test.mjs` coloca o limite de 10 requisições por minuto na "Conta de Teste", confere o `429` com `Retry-After`, espera a janela virar e devolve o limite para 600. Pode levar até 1 minuto. `api.test.mjs` também cobre a LGPD (exportar e anonimizar) e o `GET /saude`.

Total hoje: 39 unitários, 59 de integração e 71 do banco (pgTAP), todos passando em 09/12/2026.


### Teste de desempenho

`npm run test:desempenho` (só local, com `db:start` e `functions:serve` no ar) cria 10 mil chamados na "Conta de Teste" (só na primeira vez, direto pelo contêiner do banco, com o `docker exec`) e mede `GET /tickets`, o painel (`GET /painel`, 30 e 90 dias) e um relatório (`GET /relatorios/op-atendentes`, 90 dias). O escopo (seção 12) pede menos de 1 segundo. Medianas da última medição: fila padrão 64 ms (máximo 106), filtro por status 65 ms, SLA vencido 52 ms, busca 43 ms e página de 100 itens 86 ms. A medição usou o token da conta; a visibilidade do atendente (subconsulta de filas) não foi medida. O nome do contêiner pode ser trocado com `DB_CONTAINER`.

Indicadores (fase 3), com 10 mil chamados: o painel tem cerca de 200 ms de mediana. O script também mede o painel de 90 dias e o relatório por atendente de 90 dias; confira os números na saída do comando (informado pelo desenvolvedor; não reexecutei).

> A confirmar: o desempenho da fila vista por um atendente (com a subconsulta das filas de que ele é membro) não foi medido.

### Memória do Docker local

O Supabase local roda vários contêineres e consome muita memória. Em uma verificação final, o computador ficou sem memória e o edge runtime local não subiu de novo. Se acontecer: `npm run db:stop`, feche programas pesados e suba de novo. No Windows, limite a memória do WSL no arquivo `%UserProfile%\.wslconfig`, por exemplo:

```
[wsl2]
memory=6GB
```

Depois rode `wsl --shutdown` e abra o Docker Desktop de novo.

## Importar o FAQ (base de conhecimento)

O FAQ do Grupo Silva está em `dados/faq-grupo-silva.json` (146 perguntas e 2 produtos: Terceirização Comercial e Terceirização + Marketing). O script `scripts/importar-faq.mjs` envia o arquivo para `POST /artigos/importar`. Ele usa duas variáveis de ambiente, nunca arquivos do Git:

- `TICKETS_API_URL`: base da API (ex.: local `http://127.0.0.1:44321/functions/v1/api/v1`).
- `TICKETS_TOKEN_CONTA`: token da conta que vai receber o FAQ.

Localmente (com `db:start` e `functions:serve` no ar), no PowerShell:

```
$env:TICKETS_API_URL = "http://127.0.0.1:44321/functions/v1/api/v1"
$env:TICKETS_TOKEN_CONTA = "<token da conta do seed local>"
node scripts/importar-faq.mjs
```

O token local está no `supabase/seed.sql` (valor de teste, só para o ambiente local). Para outro arquivo, passe o caminho como argumento: `node scripts/importar-faq.mjs caminho/do-arquivo.json`.

Em homologação, a API já precisa estar publicada com a migration `20261203000100` aplicada (`npm run homolog:migrations` e `npm run homolog:deploy`). Troque a URL por `https://<ref>.supabase.co/functions/v1/api/v1` e use o token da conta de homologação (o mesmo usado em "Criar uma conta em homologação"). Peça o token a quem criou a conta e não o grave em documento, no `.env` versionado nem no Git.

O script mostra, no fim, quantos artigos e produtos foram importados e quantos entraram como rascunho.

- **Reimportar é seguro.** O script atualiza pelo código da pergunta (`C-01`, `M-01`...), sem duplicar.
- **Reimportar sobrescreve** título, resposta, seção, produtos, `publicado` e `a_validar` com o que está no arquivo. Uma pergunta que você publicou ou editou pela tela volta ao estado do arquivo.
- As 32 perguntas marcadas "a validar" entram como rascunho (`publicado` falso e `a_validar` verdadeiro). O cliente não as vê até alguém publicar.
- Depois de importar, ligue cada empresa aos produtos dela (tela Empresas, `PUT /empresas-clientes/{id}/produtos` ou o campo `produtos` de `POST /empresas-clientes`). Empresa sem produto só vê perguntas gerais (sem produto).

## Deploy em homologação

O projeto de homologação no Supabase ainda não foi ligado a este repositório. A ligação é feita por quem for publicar, com as próprias credenciais:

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
   O script roda `supabase db push --linked` no projeto ligado, usando a senha de `SUPABASE_DB_PASSWORD`. Rode antes de criar a conta e de publicar a API.
6. Publique a API:
   ```
   npm run homolog:deploy
   ```
   O script roda `supabase functions deploy api --project-ref <ref>`. Ele para com erro se `SUPABASE_PROJECT_REF_HOMOLOG` faltar.
7. Teste: `https://<ref>.supabase.co/functions/v1/api/v1/saude`. Responde `200` com `"status": "ok"` quando o banco e o job de SLA estão bem. Ligue um monitor externo (UptimeRobot ou parecido) nessa URL: ela responde `503` se o job de SLA parar.

Nunca coloque token, senha ou Reference ID real em documentos ou no Git.

> A confirmar: a ação `homolog:migrations` ainda não foi executada. Ela é para homologação, com as credenciais de quem publica. A conta inicial sem o seed local é criada com `tickets.criar_conta` (seção abaixo).

## Criar uma conta em homologação

O seed não roda na nuvem. Para criar a conta, abra o SQL Editor do projeto de homologação e rode:

```sql
select tickets.criar_conta('Nome da empresa', 'slug-da-empresa', '<token da conta, 32+ caracteres>', '<segredo do SSO, 32+ caracteres>');
```

A função cria a conta, as configurações padrão, o calendário seg–sex 9h–18h, as filas Básico, Intermediário e Avançado e as políticas de 24/48/72 horas. O token é guardado só como hash e o segredo do SSO vai para o Vault. Gere valores aleatórios e guarde-os em um cofre de senhas, nunca em documentos ou no Git. A API não executa essa função. Também é preciso definir `TICKETS_SESSAO_SEGREDO` com `npx supabase secrets set TICKETS_SESSAO_SEGREDO=<valor> --project-ref <ref>`.

### E-mails em homologação

O seed não roda na nuvem, então os dois segredos do disparo precisam ser criados à mão. No SQL Editor do projeto:

```sql
select vault.create_secret('https://<ref>.supabase.co/functions/v1/api', 'tickets_api_url');
select vault.create_secret('<segredo do cron, 32+ caracteres>', 'tickets_cron_segredo');
```

Depois:

1. Defina o mesmo segredo na function: `npx supabase secrets set TICKETS_CRON_SEGREDO=<segredo> --project-ref <ref>`.
2. Configure o provedor: `EMAIL_PROVEDOR`, `EMAIL_REMETENTE` e, para `resend`, `EMAIL_API_KEY`, também com `secrets set`. Sem `EMAIL_PROVEDOR`, nada é enviado e a fila acumula.
3. Preencha `configuracoes_conta.url_chamado_modelo` da conta (com `{id}`) para o e-mail levar o link. O gestor também pode fazer isso na tela Configurações, aba Geral, ou por `PUT /configuracoes`.

Gere o segredo com valores aleatórios e guarde-o em um cofre de senhas. Nunca coloque segredo ou chave de API em documentos ou no Git.

> A confirmar: o serviço de e-mail de homologação e produção ainda é [A DEFINIR].

## Deploy em produção

[A DEFINIR]
