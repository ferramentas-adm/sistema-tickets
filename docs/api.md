# API

A API é um servidor Node + Express, em `servidor/` (`servidor/index.js` tem a lista de rotas). Desde 12/12/2026 não é mais uma Supabase Edge Function (decisão `docs/decisoes/0014-js-node-express-no-lugar-de-ts-edge-functions.md`). Webhooks de saída (a API avisando a sua plataforma) ainda não existem (fase 2). A única rota de webhook que existe é de entrada: `POST /webhooks/email`, chamada pelo provedor de e-mail (veja "Resposta por e-mail").

Base: `https://<seu-servidor>/api/v1`. Local: `http://127.0.0.1:3000/api/v1`. Todos os exemplos abaixo usam dados fictícios e `$BASE` para a base.

> Verificação (13/12/2026, cadastro interno): contra o Supabase local, `npm run test:unit` 78/78, `npm run test:api` 88/88 (com `CNPJ_PROVEDOR=falso`, `TICKETS_PROXY_CONFIAVEL=1`, Mailpit e as variáveis `TESTE_*` de `docs/como-rodar.md`) e pgTAP 111/111. A migration `20261214000200_cadastro_interno.sql` foi aplicada na homologação na nuvem em 13/12/2026, e o gestor do produto foi criado lá. A migration `20261215000100_documentos.sql` (Meus documentos) foi aplicada na homologação em 14/12/2026 (veja "Meus documentos").

## Autenticação

Toda rota exige o cabeçalho `Authorization: Bearer <token>`, menos `GET /saude`, `POST /auth/sso`, `POST /interno/emails` e `POST /interno/cnpj/revalidar` (as duas rotas internas têm segredo próprio), as rotas públicas do login próprio (`POST /auth/login`, `escolher`, `esqueci-senha`, `redefinir-senha` e `convite/*`) e as rotas do painel da plataforma e `POST /cnpj/consultar`, que conferem a própria sessão dentro da rota (seção "Painel da plataforma"). Não há cadastro público: nenhuma rota cria empresa ou pessoa sem convite ou sem a sessão do painel. Há três tipos de token. A API decide pelo formato: três partes separadas por ponto é sessão (de usuário ou da plataforma); qualquer outro valor é token da conta.

1. **Token da conta (perfil "sistema").** Servidor a servidor. A conta guarda só o hash SHA-256 do token. Cria e atualiza empresas e usuários, e tem acesso de Operador (perfil `gestor`). Não tem usuário: não recebe notificações e, ao abrir chamado, o autor fica vazio e a origem é `api`.
2. **Sessão de usuário.** Há dois caminhos para obtê-la. **SSO:** o usuário faz login na plataforma de origem, a plataforma gera um JWT SSO e a tela troca por um token de sessão em `POST /auth/sso`. **Login próprio** (desde 12/12/2026): o usuário entra com e-mail e senha no Supabase Auth, pelas rotas `/auth/login` e vizinhas (seção "Login autônomo e equipe"), e a API devolve a mesma sessão. A sessão dura 60 minutos (o login próprio pode renová-la em `POST /auth/renovar`), é assinada com `TICKETS_SESSAO_SEGREDO` e traz a conta e o usuário. A cada chamada a API confere se o usuário e a conta continuam ativos.
3. **Sessão da plataforma** (desde 13/12/2026). Do gestor do produto, no painel da plataforma. JWT HS256 de 60 minutos com emissor `tickets-api:plataforma` e `plataforma: true`, **sem conta**. Só abre as rotas `/plataforma/*` e `POST /cnpj/consultar`. As demais rotas a recusam (`401`), e a sessão de usuário não abre as rotas da plataforma. A cada chamada a API confere se o gestor continua ativo.

A conta (`conta_id`) vem sempre do token, nunca do corpo. Dado de outra conta não aparece: responde 404. A sessão da plataforma é a única que não tem conta.

### JWT do SSO

Algoritmo HS256, assinado com o segredo SSO da conta (guardado no Vault). Claims:

| Claim | Obrigatória | Descrição |
| --- | --- | --- |
| `iss` | Sim | Slug da conta (ex.: `grupo-silva`). Identifica a conta e o segredo |
| `sub` | Sim | `id_externo` do usuário na plataforma de origem |
| `nome` | Sim | Nome do usuário |
| `email` | Sim | E-mail do usuário |
| `perfil` | Sim | `cliente`, `atendente` ou `gestor`. Desde 18/12/2026 (decisão 0022) o `gestor` continua aceito, mas cria um **Colaborador** (papel `Atendente`), e a resposta traz perfil `atendente`: o Operador não nasce por sincronização, só por convite do painel da plataforma ou por transferência |
| `empresa_id_externo` | Só cliente | `id_externo` da empresa cliente (já sincronizada) |
| `exp` | Sim | Expiração (segundos Unix) |

No login o usuário é criado ou atualizado pelo `id_externo` (nome, e-mail, perfil e empresa seguem o token).

> Divergência do planejado: o escopo não dizia como identificar a conta no SSO. Foi adicionada a claim `iss` com o slug da conta. Veja `docs/decisoes/0005-autenticacao-da-api.md`.

## Convenções

- Corpo e resposta em JSON (UTF-8), exceto o envio de anexo (`multipart/form-data`). Datas em ISO 8601, UTC.
- Ids são UUID. Id malformado na URL responde `404 nao_encontrado`, como um id que não existe.
- `OPTIONS` responde `204` com CORS aberto.
- Rota ou método inexistente responde `404 nao_encontrado`.

### Paginação

Vale para `GET /tickets`, `GET /notificacoes` e `GET /usuarios`. Parâmetros: `pagina` (padrão 1) e `por_pagina` (padrão 25, máximo 100). Valor inválido volta ao padrão. Resposta:

```json
{ "dados": [], "pagina": 1, "por_pagina": 25, "total": 0 }
```

As demais listas (filas, categorias, etc.) respondem `{ "dados": [...] }` sem paginação.

### Nomes dos níveis

Os valores da API continuam `N1`, `N2` e `N3` (filtro `nivel`, campo `nivel`, `nivel_padrao`, `POST .../escalar`). Para o usuário final: N1 = Básico, N2 = Intermediário, N3 = Avançado. Quem monta telas ou e-mails deve mostrar o nome. O contrato da API não mudou. Dois textos gerados pela API já usam o nome: a nota interna de escalação ("Escalado de Básico para Intermediário. Motivo: ...") e o erro `409 configuracao_incompleta` sem fila ativa ("Não há fila ativa para o nível Intermediário."). Veja `docs/arquitetura.md`.

### Ordenação

Só `GET /tickets`: parâmetro `ordenar`. Valores: `sla_vence_em` (padrão), `criado_em`, `atualizado_em`, `numero`, `prioridade`, `cliente` (nome de quem abriu o chamado), `assunto`, `responsavel` (nome do responsável) e `expectativa_cliente_em` (data que o cliente espera; chamado sem data vai por último). Os três textuais (`cliente`, `assunto` e `responsavel`) ordenam sem diferenciar maiúsculas de minúsculas. Prefixo `-` inverte (ex.: `-criado_em`). Nulos vão por último. Empate: prioridade maior primeiro, depois número. Outro valor responde `400 validacao`.

### Formato de erro

```json
{ "erro": { "codigo": "validacao", "mensagem": "O campo assunto é obrigatório.", "campo": "assunto" } }
```

`campo` só aparece quando o erro é de um campo.

### Validação de e-mail

Todo e-mail recebido pela API passa por `validarEmail` (`compartilhado/email.js`, helper `email()` em `servidor/util.js`). Vale em `POST /usuarios`, no SSO (`POST /auth/sso`), em `POST /admin/equipe` e no login próprio (cadastro, login, convite e "esqueci a senha"). A importação CSV de clientes da demonstração usa a mesma regra.

- O e-mail é gravado sem espaços nas pontas e em minúsculas.
- Recusa (`400 validacao`, `campo: "email"`): vazio, sem `@`, mais de um `@`, espaço no meio, domínio sem ponto, ponto no começo, no fim ou repetido na parte local, rótulo de domínio inválido, final do domínio com menos de 2 letras, e caracteres como `<`, `>`, vírgula, ponto e vírgula e aspas.
- Limites: parte local até 64 caracteres e total até 254.
- Só confere o formato. Não consulta DNS nem confirma que a caixa existe.

### Códigos HTTP

| Status | Código | Quando |
| --- | --- | --- |
| 200 | | Sucesso |
| 201 | | Criado |
| 204 | | Apagado, sem corpo |
| 400 | `validacao` | Campo ausente ou inválido, ou valor recusado pelo banco |
| 400 | `json_invalido` | Corpo não é um objeto JSON |
| 400 | `referencia_invalida` | Referência a registro que não existe |
| 400 | `empresa_nao_sincronizada` | Empresa do usuário ainda não foi enviada em `POST /empresas-clientes` |
| 400 | `cnpj_invalido` | CNPJ com formato ou dígitos verificadores errados, ou que a Receita não conhece. Na sincronização em lote, o `campo` traz o índice do item (`dados[3].cnpj`). Em `POST /plataforma/contas`, CNPJ errado dá `400 validacao` com `campo: "cnpj"` |
| 400 | `convite_invalido` | Convite com formato errado, que não existe, já usado ou revogado |
| 401 | `nao_autenticado` | Token ausente, inválido ou expirado; usuário ou conta inativos |
| 401 | `credenciais_invalidas` | Login próprio: e-mail ou senha incorretos |
| 403 | `sem_permissao` | Perfil ou papel sem permissão para a ação |
| 403 | `usuario_inativo` | Usuário desativado (no SSO e no login próprio) |
| 403 | `email_nao_confirmado` | Login próprio: o e-mail ainda não foi confirmado |
| 403 | `sem_vinculo` | Login certo, mas o e-mail não tem acesso do tipo pedido (equipe, em "Entrar como empresa"; cliente, em "Entrar como cliente"). A pessoa precisa de um convite |
| 403 | `email_diferente` | Convite aceito com login de outro e-mail (o código existe, mas a rota sempre usa o e-mail do convite, então hoje não aparece) |
| 404 | `nao_encontrado` | Não existe, é de outra conta ou o perfil não pode ver |
| 409 | `transicao_invalida` | Status não permite a ação |
| 409 | `conflito` | Registro duplicado |
| 409 | `equipe_em_outra_empresa` | Login próprio: a pessoa já é equipe ativa de outra empresa (um vínculo de equipe por vez) |
| 409 | `cnpj_ja_cadastrado` | Já existe outra empresa cliente com este CNPJ na conta (criar, editar e sincronização em lote; entre contas diferentes o mesmo CNPJ é aceito) ou, em `POST /plataforma/contas`, já existe uma empresa assinante com este CNPJ |
| 409 | `cnpj_irregular` | Com `bloquear_cnpj_irregular` ligado: criar ou editar empresa cliente, ou convidar cliente de uma empresa cliente, com CNPJ baixado, inapto, suspenso ou nulo na Receita |
| 409 | `dono_protegido` | Tentou desativar, desvincular, anonimizar, trocar o papel do Dono (Operador) ou, por `POST /usuarios` ou SSO, desativá-lo ou torná-lo cliente |
| 409 | `identidade_existente` | Aceite de convite com "criar senha" para um e-mail que já tem login |
| 409 | `prazo_reabertura_expirado` | Passou `dias_reabertura` |
| 409 | `configuracao_incompleta` | Falta política de SLA ou fila ativa do nível |
| 409 | `reabertura_desativada` | A política `reabertura.permitida` da conta está desligada |
| 409 | `desativado` | Recurso desligado por política da conta (ex.: avaliação de chamados ou do chat) |
| 409 | `chat_desativado` | O chat está desligado na conta (`chat_config.ativo`) |
| 409 | `sem_fila` | A conta não tem fila ativa para receber a conversa |
| 409 | `limite_chats` | O atendente já está no limite de conversas simultâneas |
| 409 | `nome_em_uso` | Meus documentos: já existe pasta com esse nome no mesmo lugar (criar, renomear, mover ou restaurar). No modelo de pastas, a mensagem lista as empresas clientes onde o nome colide |
| 409 | `pasta_do_modelo` | Meus documentos: tentou renomear, mover ou mandar para a lixeira, dentro da empresa cliente, uma pasta que vem do modelo de pastas |
| 409 | `movimento_invalido` | Meus documentos: mover uma pasta (do modelo ou extra) para dentro dela mesma ou de uma subpasta dela |
| 409 | `fora_da_lixeira` | Meus documentos: restaurar ou apagar de vez um item que não está na lixeira |
| 409 | `distribuicao_desativada` | `POST /admin/distribuicao/executar` com a distribuição automática desligada e sem ninguém que responde chamados (cargo Encarregado) em alguma carteira de clientes |
| 410 | `convite_expirado` | Link de convite com mais de 7 dias |
| 429 | `limite_requisicoes` | Conta passou do limite de requisições por minuto. Vem com `Retry-After` |
| 429 | `limite_tentativas` | Login próprio: muitas tentativas de login, senha ou convite vindas do mesmo IP. Também: consulta de CNPJ (30 a cada 15 minutos por sessão do painel ou por conta) e "Atualizar da Receita" (5 por hora por conta). Vem com `Retry-After` |
| 413 | `anexo_grande_demais` | Arquivo acima do limite da conta (anexo de chamado e documento) |
| 500 | `erro_interno` | Erro não tratado (o log não guarda corpo nem cabeçalhos) |
| 500 | `configuracao_ausente` | Falta variável de ambiente (ex.: `TICKETS_SESSAO_SEGREDO`, `SUPABASE_URL` ou as chaves do Supabase) |
| 502 | `erro_storage` | Falha no armazenamento de anexos e de documentos |
| 502 | `servico_autenticacao` | Login próprio: o Supabase Auth não respondeu ou recusou o pedido |
| 502 | `servico_cnpj` | A consulta à Receita (BrasilAPI) falhou ou passou de 3 segundos. As telas liberam o preenchimento à mão |

### Limite de requisições

O limite vale por conta: todos os usuários e o token da conta somam na mesma contagem, por minuto corrido. O padrão é 600 por minuto e o gestor muda em `PUT /configuracoes` (`limite_requisicoes_min`). Ao passar do limite a API responde `429 limite_requisicoes` com o cabeçalho `Retry-After` (segundos até o próximo minuto). A contagem começa depois que a conta é conhecida pelo token; `GET /saude`, `POST /auth/sso`, as rotas públicas do login próprio e tokens inválidos não contam. O login próprio tem limites por IP à parte (`429 limite_tentativas`, seção "Login autônomo e equipe").

Nos endpoints abaixo, os erros 401 e 404 de rota/id valem para todos e só aparecem quando há algo específico. "Perfis": cliente, atendente, gestor, sistema (token da conta). Desde 18/12/2026 (decisão 0022) `atendente` é o **Colaborador** (papel `Atendente`) e `gestor` é o **Operador** (papel `Dono`): a equipe só tem esses dois papéis. Em chamados, "time" é atendente, gestor ou sistema. O "gestor do produto" (painel da plataforma) é outra coisa e não tem perfil de conta.

## Objeto chamado

> `empresa_cliente.id_externo` e `aberto_por.id_externo` são os códigos da empresa e da pessoa na plataforma de origem (ou `null`, se não houver). Aparecem na lista, no detalhe e na resposta da abertura. A plataforma usa esses códigos para achar o chamado (veja `GET /tickets`).

Usado nas respostas de chamado (`GET /tickets`, `GET /tickets/{id}` e ações):

```json
{
  "id": "6f1c0a52-0000-4000-8000-000000000001",
  "numero": 12,
  "assunto": "Não consigo ver o relatório",
  "descricao": "Desde ontem o relatório semanal não aparece.",
  "status": "em_atendimento",
  "prioridade": "normal",
  "nivel": "N1",
  "fila": { "id": "…", "nome": "Básico" },
  "categoria": { "id": "…", "nome": "Relatórios" },
  "empresa_cliente": { "id": "…", "nome": "Empresa Exemplo", "id_externo": "emp-100" },
  "aberto_por_id": "…",
  "aberto_por": { "id": "…", "nome": "Maria Cliente", "id_externo": "u-100" },
  "responsavel": { "id": "…", "nome": "Ana Atendente" },
  "campos_extras": {},
  "origem": "tela",
  "sla": { "vence_em": "2026-12-03T16:00:00Z", "pausado": false, "alerta": false, "vencido": false },
  "expectativa_cliente_em": "2026-12-10",
  "primeira_resposta_em": null,
  "resolvido_em": null,
  "fechado_em": null,
  "motivo_fechamento": null,
  "reaberto_qtd": 0,
  "criado_em": "2026-12-01T12:00:00Z",
  "atualizado_em": "2026-12-01T12:05:00Z"
}
```

`responsavel` é `null` sem responsável. `categoria` é `null` quando quem abriu só escreveu o assunto (desde 17/12/2026; é o normal nas telas). Quem lê o objeto precisa tratar o nulo. `origem` é `tela` (usuário), `api` (token da conta) ou `chat` (aberto a partir de uma conversa do chat). Status: `novo`, `em_atendimento`, `aguardando_cliente`, `resolvido`, `fechado`.

`expectativa_cliente_em` (desde 17/12/2026) é a data que o cliente disse que precisa (`AAAA-MM-DD`), ou `null`. É informação: não é o prazo e não muda o SLA. Quem abre informa na criação e ninguém edita depois.

Para o **time** (atendente, gestor e token da conta), `sla` traz dois campos a mais: `vence_original_em` (o prazo do nível antes da primeira prorrogação, ou `null` se o prazo atual nunca foi prorrogado) e `prorrogacoes` (quantas vezes o prazo foi prorrogado; não volta a zero ao escalar ou reabrir). O cliente não recebe esses dois campos: ele vê só `sla.vence_em`, com a previsão atual. Exemplo do time: `"sla": { "vence_em": "2026-12-08T18:00:00Z", "pausado": false, "alerta": false, "vencido": false, "vence_original_em": "2026-12-03T16:00:00Z", "prorrogacoes": 1 }`.

Sempre que a API mascara uma senha ou chave no texto enviado (`sk-...`, `senha: ...`, sequências longas), grava o texto mascarado e acrescenta `"aviso": "Não envie senhas ou chaves por aqui."` à resposta. Vale para abertura, mensagens, resolver, reabrir e escalar.

## Públicos

### GET /saude

- Perfis: público.
- Parâmetros: nenhum.
- Requisição: `curl $BASE/saude`
- Serve para um monitor externo (ex.: UptimeRobot). Só devolve estados e números agregados, nada de dados de conta.
- Resposta `200` (tudo bem):
  ```json
  { "status": "ok", "versao": "v1", "banco": true,
    "job_sla": { "ok": true, "ultima_execucao": "2026-12-01T12:00:00+00:00" },
    "emails": { "atrasados": 0, "falhas_24h": 0 } }
  ```
- Resposta `503` (degradado): mesmo formato, com `"status": "degradado"`. Acontece quando o job `tickets-processar-sla` não roda há mais de 3 minutos ou a última execução falhou. Se o banco não responde, o corpo é só `{ "status": "degradado", "versao": "v1", "banco": false }`.
- `emails.atrasados`: e-mails pendentes há mais de 15 minutos (inclui o caso de provedor `desligado`). `emails.falhas_24h`: e-mails que viraram `falhou` nas últimas 24 horas. Esses dois números não mudam o status; só o job de SLA e o banco mudam.
- Erros: `404`, `503`.

> Divergência do planejado: o `/saude` só devolvia `ok`. Agora confere o banco e o job de SLA (escopo, seção 12).

> A confirmar: o monitor externo ainda não está configurado.

### POST /auth/sso

- Perfis: público (a segurança é a assinatura do JWT).
- Corpo: `token` (obrigatório): o JWT SSO.
- Requisição:
  ```
  curl -X POST $BASE/auth/sso -H "Content-Type: application/json" \
    -d '{ "token": "<jwt-sso-assinado-pela-plataforma>" }'
  ```
- Resposta `200`:
  ```json
  {
    "token_sessao": "<jwt-de-sessao>",
    "expira_em": "2026-12-01T13:00:00.000Z",
    "usuario": { "id": "…", "nome": "Maria Cliente", "email": "maria@exemplo.com", "perfil": "cliente", "empresa_cliente_id": "…" }
  }
  ```
- Efeito: cada login com sucesso e cada recusa (assinatura ou `exp` inválidos, usuário desativado) entra no log de acessos (`GET /admin/log-acessos`), com IP (`X-Forwarded-For`) e dispositivo (`User-Agent`). Falha ao gravar o log não impede o login.
- Perfil: o SSO só diz se a pessoa é cliente ou do time. Para quem já é do time, o perfil e o papel definidos no Ticket são mantidos (o SSO não promove ninguém a Operador). Perfil `gestor` no SSO é aceito, mas cria Colaborador. Cliente que passa a ser do time entra como atendente (Colaborador, papel `Atendente` pelo gatilho). Quem vira cliente perde o papel e sai de todas as filas.
- E-mail: a claim `email` é validada e gravada sem espaços e em minúsculas (seção "Validação de e-mail").
- Proteção do Operador (18/12/2026): token com `perfil: "cliente"` para quem é o Operador ativo da conta (mesmo `id_externo`) responde `409 dono_protegido` ("O Operador não pode ser removido nem trocar de papel. Transfira o papel de Operador antes."). É preciso transferir o papel antes (`POST /equipe/transferir-dono`).
- Erros: `400 validacao` (`token` ausente, `perfil` inválido, `email` inválido, cliente sem `empresa_id_externo`), `400 empresa_nao_sincronizada`, `401 nao_autenticado` (JWT malformado, sem `iss`, conta sem SSO, assinatura ou `exp` inválidos), `403 usuario_inativo`, `409 dono_protegido`, `500 configuracao_ausente`.

> Divergência do planejado: cliente cuja empresa não foi sincronizada recebe `400 empresa_nao_sincronizada`. A API não cria a empresa sozinha.

### POST /cnpj/consultar

Cadastro com CNPJ, Etapa 1 (desenho em `docs/designs/cadastro-cnpj.md`, decisão `docs/decisoes/0017-cache-global-de-cnpj-sem-conta-id.md`). Código em `servidor/rotas/cnpj.js`, `servidor/cnpj.js` e `compartilhado/cnpj.js`.

- Perfis: **sessão da plataforma** (gestor do produto, no painel) ou **sessão de usuário com a permissão `clientes.editar`** (formulário "Nova empresa cliente"). Sem sessão: `401`. Desde 13/12/2026 (decisão 0018) a rota deixou de ser pública, porque não há mais cadastro aberto. Limite: 30 a cada 15 minutos, por gestor (sessão da plataforma) ou por conta (sessão de usuário); `429 limite_tentativas`, com `Retry-After`; o contador fica na memória do servidor.
- Corpo: `cnpj` (obrigatório). Aceita pontuação, minúsculas e o CNPJ alfanumérico (IN RFB 2.229/2024): 12 caracteres `0-9A-Z` mais 2 dígitos verificadores. A API confere os dígitos antes de consultar.
- Requisição: `curl -X POST $BASE/cnpj/consultar -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "cnpj": "11.222.333/0001-81" }'`
- Resposta `200`: a **ficha da Receita**, com os mesmos campos que o cadastro grava na empresa (`fichaDaConsulta`, em `compartilhado/cnpj.js`). Nunca traz sócios.
  ```json
  { "cnpj": "11222333000181", "razao_social": "EMPRESA EXEMPLO 11222333 LTDA", "nome_fantasia": "Exemplo 1122",
    "situacao_cadastral": "ATIVA", "situacao_em": "2015-03-10",
    "cnae_principal": "Desenvolvimento de programas de computador sob encomenda", "porte": "EMPRESA DE PEQUENO PORTE",
    "capital_social": 50000, "natureza_juridica": "Sociedade Empresária Limitada",
    "endereco": { "logradouro": "Rua Exemplo", "numero": "100", "complemento": null, "bairro": "Centro", "municipio": "São Paulo", "uf": "SP", "cep": "01000000" },
    "telefone_receita": "1130000000", "email_receita": "contato@exemplo.com",
    "situacao": "regular" }
  ```
  O `endereco` traz `logradouro`, `numero`, `complemento`, `bairro`, `municipio`, `uf` e `cep`. Em MEI e empresário individual, só `municipio`, `uf` e `cep`.
  `situacao` é `regular` (ATIVA), `irregular` (BAIXADA, INAPTA, SUSPENSA ou NULA) ou `null` (situação que o sistema não classifica).
- MEI e empresário individual (LGPD): o CPF que aparece na razão social vem mascarado (`***.***.***-**`), e a ficha vem **sem telefone, e-mail e endereço completo** (só município, UF e CEP).
- Como consulta: usa o cache global de 30 dias; sem cache, chama a BrasilAPI (sem chave, limite de 3 segundos) e grava o resultado. O navegador nunca chama o provedor. Provedor e endereço mudam por `CNPJ_PROVEDOR` e `CNPJ_BRASILAPI_URL` (`docs/como-rodar.md`).
- Erros: `400 validacao` (campo `cnpj` ausente), `400 cnpj_invalido` (dígitos errados, ou CNPJ que a Receita não conhece), `401 nao_autenticado`, `403 sem_permissao` (sessão de usuário sem `clientes.editar`), `429 limite_tentativas`, `502 servico_cnpj` (provedor fora do ar ou lento; a tela libera o preenchimento à mão).
- Estado: coberta por `tests/api/cnpj.test.mjs`, que roda com `CNPJ_PROVEDOR=falso` (dados fictícios, sem rede). Nenhum teste usa a BrasilAPI de verdade.

> Divergência do planejado: o desenho prevê um segundo provedor de reserva (Etapa 2). Hoje só existe a BrasilAPI. "Os provedores falharam" significa "a BrasilAPI falhou".

> Divergência do planejado: até 13/12/2026 a rota devolvia só um resumo público (`resumoPublico`: razão social, nome fantasia, situação, atividade, porte, município e UF). Como agora exige sessão, ela devolve a ficha inteira (`fichaDaConsulta`), para os formulários "Nova empresa" e "Nova empresa cliente" mostrarem o que será gravado.

> Divergência do planejado: o desenho (`docs/designs/cadastro-cnpj.md`) previa esta consulta pública, para o cadastro de empresa e de cliente. Com o cadastro interno (decisão 0018) ela exige sessão. O risco de "consulta gratuita da BrasilAPI" da decisão 0017 deixou de existir para quem não tem login.

> Atenção: o limite é por processo (memória do servidor). Com vários processos, cada um conta separado.

## Login autônomo e equipe

Decisões em `docs/decisoes/0015-login-autonomo.md` (login próprio) e `docs/decisoes/0018-cadastro-interno-sem-administrador.md` (cadastro interno, sem Administrador, sem código de cliente). Código em `servidor/rotas/acesso.js` (parte pública e de sessão), `servidor/rotas/equipe-acesso.js` (lado da empresa), `servidor/rotas/plataforma.js` (painel da plataforma) e `servidor/supabaseAuth.js` (Supabase Auth). Regras de papéis e convites em `compartilhado/acesso.js`. Banco em `docs/modelo-de-dados.md` (migrations `20261213000100_login_autonomo.sql` e `20261214000200_cadastro_interno.sql`). Exemplos com dados fictícios.

> Verificação (13/12/2026): o fluxo completo (gestor do produto cadastra a empresa; Operador, equipe e cliente entram por convite; desvincular; segunda empresa do mesmo cliente) passa em `tests/api/login.test.mjs` contra o Supabase local, junto com a checagem de que as rotas antigas de cadastro e de código respondem `404`. Os formatos de erro abaixo vêm da leitura do código; os testes conferem os fluxos principais, não cada resposta de erro.

Como funciona, em resumo:

1. **Não há cadastro público.** A hierarquia é: gestor do produto (Grupo Silva, painel da plataforma) cadastra a empresa assinante e convida o **Operador** (papel `Dono` no banco e na API); o Operador convida a equipe e os clientes finais por e-mail. O cadastro aberto do Supabase Auth está desligado (`enable_signup = false` no local; na nuvem, desligue "Allow new users to sign up"). As identidades nascem só pelo aceite de convite (chave de serviço) e pelo script `scripts/criar-gestor.mjs`.
2. A identidade (e-mail e senha) fica no Supabase Auth. Só o servidor fala com ele.
3. `POST /auth/login` confere a identidade e devolve **a mesma sessão do SSO** (`token_sessao`, 60 minutos). Com duas ou mais empresas do tipo pedido, devolve antes um **token de identidade** (30 minutos), que só serve em `/auth/escolher`. O token de identidade não é aceito como sessão nas outras rotas. O gestor do produto recebe outra sessão, sem conta (seção "Painel da plataforma").
4. As rotas `/auth/*` abaixo, menos `vinculos`, `trocar-empresa` e `renovar`, são **públicas**: não pedem `Authorization` e não contam no limite de requisições da conta.
5. Os limites por IP (login 20 em 5 minutos, "esqueci a senha" 5 por hora, convite 20 em 15 minutos) respondem `429 limite_tentativas` com `Retry-After`. O contador fica na memória do servidor.

O objeto **sessão** que as rotas devolvem:

```json
{
  "token_sessao": "<jwt-de-sessao>",
  "expira_em": "2026-12-14T13:00:00.000Z",
  "usuario": { "id": "…", "nome": "Ana Operadora", "email": "ana@exemplo.com", "perfil": "gestor", "empresa_cliente_id": null },
  "conta": { "id": "…", "nome": "Empresa Exemplo" }
}
```

O objeto **vínculo** (item de `vinculos` e de `GET /auth/vinculos`):

```json
{ "usuario_id": "…", "conta_id": "…", "conta_nome": "Empresa Exemplo", "marca_cor": null, "perfil": "cliente", "papel": null, "empresa_cliente_id": "…", "empresa_nome": "Padaria Exemplo" }
```

`papel` é o nome mostrado: o papel `Dono` aparece como `Operador` e o `Atendente`, como `Colaborador`. Para cliente é `null`. Na API e no banco os papéis continuam `Dono` e `Atendente`.

### POST /auth/login

- Perfis: público. Limite: 20 por 5 minutos por IP.
- Corpo: `tipo` (`empresa` ou `cliente`), `email` e `senha`.
- Requisição:
  ```
  curl -X POST $BASE/auth/login -H "Content-Type: application/json" \
    -d '{ "tipo": "empresa", "email": "ana@exemplo.com", "senha": "senha-exemplo-123!" }'
  ```
- Resposta `200`, em um de dois formatos:
  - `{ "resultado": "sessao", "sessao": { … } }`: entrou. É o caso de quem tem um vínculo do tipo pedido e do gestor do produto. Para o gestor do produto, `sessao` não tem `conta`, traz `"plataforma": true` e `usuario.perfil` é `"plataforma"`.
  - `{ "resultado": "escolher", "token_identidade": "<jwt>", "nome": "Maria Cliente", "vinculos": [ … ] }`: dois ou mais vínculos do tipo pedido. A tela mostra "Escolha a empresa" e chama `POST /auth/escolher`. Na prática só o cliente chega aqui, porque a equipe tem no máximo um vínculo ativo.
- Regras:
  - `tipo: "empresa"` confere primeiro se o e-mail é de um gestor do produto ativo (`tickets.gestores_produto`); se for, devolve a sessão da plataforma. Senão, só considera vínculos de equipe. `tipo: "cliente"` só considera vínculos de cliente.
  - Sem nenhum vínculo do tipo pedido: `403 sem_vinculo`. A mensagem manda pedir um convite (equipe: "Peça um convite ao Operador da sua empresa."; cliente: "Peça um convite à empresa que atende você."). Não existe mais o resultado `precisa_codigo`.
  - Cada entrada em uma empresa vai para `log_acessos` (`Login`). Entrada recusada por usuário desativado também. A sessão da plataforma não tem conta e não entra nesse log.
- Erros: `400 validacao` (`tipo`, `email`, `senha`), `401 credenciais_invalidas`, `403 email_nao_confirmado`, `403 sem_vinculo`, `403 usuario_inativo`, `429 limite_tentativas`, `500 configuracao_ausente`, `502 servico_autenticacao`.

> Divergência do planejado: a senha só tem a regra de letra, número e caractere especial no aceite de convite com "criar senha" e em `POST /auth/redefinir-senha`. O login só confere se a senha veio preenchida, então quem já tinha senha mais simples continua entrando.

### POST /auth/escolher

- Perfis: público (a prova é o `token_identidade`, de 30 minutos). Sem limite por IP.
- Corpo: `token_identidade` e `usuario_id` (o `usuario_id` de um item de `vinculos`).
- Requisição: `curl -X POST $BASE/auth/escolher -H "Content-Type: application/json" -d '{ "token_identidade": "<jwt>", "usuario_id": "6f1c0a52-0000-4000-8000-000000000001" }'`
- Resposta `200`: `{ "resultado": "sessao", "sessao": { … } }`
- Erros: `400 validacao` (`usuario_id`), `401 nao_autenticado` (token de identidade ausente, inválido ou vencido), `403 usuario_inativo`, `404 nao_encontrado` (esse vínculo não é da identidade).

### POST /auth/esqueci-senha

- Perfis: público. Limite: 5 por hora por IP.
- Corpo: `email`.
- Requisição: `curl -X POST $BASE/auth/esqueci-senha -H "Content-Type: application/json" -d '{ "email": "maria@exemplo.com" }'`
- Resposta `200`: `{ "mensagem": "Se este e-mail tiver cadastro, enviamos um link para criar uma nova senha." }`. Sempre igual, exista o e-mail ou não.
- Efeito: o Supabase Auth manda o link, que volta para `TICKETS_URL_TELAS/?redefinir=1` com o token de recuperação no fragmento da URL (`#access_token=…&type=recovery`).
- Erros: `400 validacao` (`email`), `429 limite_tentativas`, `500 configuracao_ausente`.

### POST /auth/redefinir-senha

- Perfis: público. Limite: 5 por hora por IP (junto com `esqueci-senha`).
- Corpo: `token_recuperacao` (o `access_token` do link do e-mail) e `senha` (8 a 72 bytes, com letra, número e um caractere especial).
- Requisição: `curl -X POST $BASE/auth/redefinir-senha -H "Content-Type: application/json" -d '{ "token_recuperacao": "<token-do-link>", "senha": "nova-senha-123!" }'`
- Resposta `200`: `{ "mensagem": "Senha alterada. Entre com a nova senha." }`
- Erros: `400 validacao` (`token_recuperacao`, `senha`), `401 nao_autenticado` (link vencido ou já usado), `429 limite_tentativas`, `500 configuracao_ausente`, `502 servico_autenticacao`.

### POST /auth/convite/consultar

- Perfis: público. Limite: 20 por 15 minutos por IP.
- Corpo: `token` (o do link `/?convite=<token>`).
- Requisição: `curl -X POST $BASE/auth/convite/consultar -H "Content-Type: application/json" -d '{ "token": "<token-do-convite>" }'`
- Resposta `200`:
  ```json
  { "tipo": "equipe", "conta": "Empresa Exemplo", "papel": "Colaborador", "empresa": null,
    "email": "joao@exemplo.com", "nome": "João Colaborador", "expira_em": "2026-12-20T12:00:00.000Z", "tem_login": false }
  ```
  - `tipo`: `equipe` (convite com papel, inclusive o do Operador de uma empresa nova, que chega com `"papel": "Operador"`) ou `cliente` (convite de um cliente final: `papel` é `null` e `empresa` traz o nome da empresa cliente).
  - `tem_login`: o e-mail já tem senha no sistema. Se for `true`, a tela pede só a senha; se for `false`, a pessoa cria a senha. É a única informação sobre o e-mail que a rota revela, e só para quem tem o token do convite.
- Erros: `400 convite_invalido` (formato errado, não existe, já aceito ou revogado, ou de conta ou empresa cliente inativa), `410 convite_expirado` (mais de 7 dias), `429 limite_tentativas`.

### POST /auth/convite/aceitar

- Perfis: público. Limite: 20 por 15 minutos por IP.
- Corpo: `token`, `senha` e, para quem **ainda não tem login**, `criar_conta: true`, `nome` (obrigatório se o convite não trouxe o nome) e `aceite_termos: true`. Quem já tem login manda só `token` e `senha`. A senha nova (`criar_conta`) exige letra, número e um caractere especial.
- Requisição (quem não tem login):
  ```
  curl -X POST $BASE/auth/convite/aceitar -H "Content-Type: application/json" \
    -d '{ "token": "<token-do-convite>", "criar_conta": true, "nome": "João Colaborador", "senha": "senha-exemplo-123!", "aceite_termos": true }'
  ```
- Resposta `200`: `{ "resultado": "sessao", "sessao": { … } }`
- Efeito: com `criar_conta`, a identidade é criada já confirmada (o link chegou no e-mail do convite). O convite fica aceito e a pessoa entra na hora. O e-mail é sempre o do convite.
  - **Convite de equipe** (inclusive o do Operador): nasce o vínculo de equipe com o papel do convite. Recusa quem já é equipe ativa de outra empresa. Os cargos do convite (`convite_cargos`) são copiados para a pessoa (`usuario_cargos`, com `atribuido_por_id` = quem convidou). Entrada em `log_acessos`: `Login (convite aceito)`.
  - **Convite de cliente**: nasce o vínculo de cliente com a empresa cliente do convite. O cliente pode ter vínculos em várias empresas, então não há a recusa acima. Se havia um acesso desativado da mesma empresa, ele é reativado. Entrada em `log_acessos`: `Login (convite de cliente aceito)`.
- Erros: `400 validacao` (`senha`, `nome`, `aceite_termos`), `400 convite_invalido`, `401 credenciais_invalidas` (quem já tem login errou a senha), `403 email_nao_confirmado`, `403 usuario_inativo`, `403 email_diferente`, `409 conflito` (a pessoa já faz parte da equipe desta empresa), `409 equipe_em_outra_empresa` (só convite de equipe: "Esta pessoa já faz parte de outra empresa. Ela precisa ser desvinculada lá primeiro."), `409 identidade_existente` (`criar_conta` para um e-mail que já tem login: use a senha dele), `410 convite_expirado`, `429 limite_tentativas`, `500 configuracao_ausente`, `502 servico_autenticacao`.

> Divergência do planejado: o código define `403 email_diferente` (convite aceito com login de outro e-mail), mas a rota sempre confere a senha do e-mail do convite, então esse erro não aparece hoje. Ele está na tabela do guia de integração.

### GET /auth/vinculos

- Perfis: qualquer usuário com sessão. Quem não tem login próprio (SSO) e o token da conta recebem a lista vazia.
- Requisição: `curl $BASE/auth/vinculos -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [ { vínculo }, … ], "atual": "<usuario_id da sessão>" }`. Traz **todos** os vínculos ativos da identidade (equipe e cliente), em contas ativas. Alimenta o seletor de empresa do menu.
- Erros: `401`.

### POST /auth/trocar-empresa

- Perfis: usuário com sessão de login próprio.
- Corpo: `usuario_id` (de um item de `GET /auth/vinculos`).
- Requisição: `curl -X POST $BASE/auth/trocar-empresa -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "usuario_id": "6f1c0a52-0000-4000-8000-000000000001" }'`
- Resposta `200`: `{ "resultado": "sessao", "sessao": { … } }`. A tela guarda a nova sessão e recarrega.
- Efeito: grava `Troca de empresa` em `log_acessos`.
- Erros: `400 validacao` (`usuario_id`), `401`, `403 sem_permissao` (acesso sem login próprio), `403 usuario_inativo`, `404 nao_encontrado`.

### POST /auth/renovar

- Perfis: qualquer usuário com sessão (não serve para o token da conta nem para a sessão da plataforma, que tem `POST /plataforma/renovar`).
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/auth/renovar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: a sessão nova, **sem** `resultado` nem `conta`: `{ "token_sessao": "…", "expira_em": "…", "usuario": { … } }`. Vale mais 60 minutos. A tela chama quando faltam menos de 10 minutos.
- Erros: `401` (sessão vencida ou usuário desativado), `403 sem_permissao` (token da conta).

> Divergência do planejado: o memo não previa `renovar`, `vinculos` nem `trocar-empresa` como rotas separadas. Elas existem para o seletor de empresa e para a sessão não cair no meio do uso.

### GET /equipe/convites

- Perfis: permissão `admin.equipe`. Quem não é o Operador (nem o token da conta) recebe `papeis_convidaveis` vazio.
- Requisição: `curl $BASE/equipe/convites -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  {
    "dados": [{ "id": "…", "email": "joao@exemplo.com", "nome": "João Colaborador", "papel": "Atendente", "papel_rotulo": "Colaborador",
                "cargos": [{ "id": "…", "nome": "Project Manager" }],
                "expira_em": "…", "aceito_em": null, "revogado_em": null, "criado_em": "…", "convidado_por": "Ana Operadora", "situacao": "pendente" }],
    "papeis_convidaveis": [{ "id": "…", "nome": "Atendente", "rotulo": "Colaborador" }]
  }
  ```
  `situacao`: `pendente`, `aceito`, `revogado` ou `vencido`. Só convites de **equipe** (os de cliente estão em `GET /convites-clientes`), até 200, do mais novo para o mais antigo. `papeis_convidaveis` são os papéis que **quem pede** pode convidar: para o Operador e o token da conta, só o Colaborador (`Atendente`); para o Colaborador, a lista vem vazia (veja `docs/permissoes.md`).
- Erros: `403 sem_permissao`.

### POST /equipe/convites

- Perfis: permissão `admin.equipe` **e** ser o Operador da conta (papel `Dono`) ou o token da conta. O Operador convida só **Colaborador** (papel `Atendente`). Não existem mais Gestor, Supervisor nem papéis criados pela conta (decisão 0022). Ninguém convida um Operador: o papel só muda por transferência.
- Corpo: `email`, `cargo_ids` (lista com pelo menos um id de `GET /cargos`, até 100, sem repetir), `nome` (opcional na API; a tela exige) e `papel_id` (opcional; quem já integrava continua mandando, mas só vale o id do Colaborador. Sem ele, o convite é para Colaborador). A pessoa recebe esses cargos ao aceitar o convite.
- Requisição:
  ```
  curl -X POST $BASE/equipe/convites -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
    -d '{ "email": "joao@exemplo.com", "nome": "João Colaborador", "cargo_ids": ["0b1f0c52-0000-4000-8000-0000000000c1"] }'
  ```
- Resposta `201`:
  ```json
  { "id": "…", "email": "joao@exemplo.com", "nome": "João Colaborador", "expira_em": "2026-12-20T12:00:00.000Z", "criado_em": "…",
    "cargos": [{ "id": "0b1f0c52-0000-4000-8000-0000000000c1", "nome": "Project Manager" }],
    "papel": "Atendente", "papel_rotulo": "Colaborador", "situacao": "pendente",
    "link": "https://<seu-servidor-de-telas>/?convite=<token>", "email_enviado": true }
  ```
- Efeito: o link vale 7 dias e o token é guardado só como hash. **O link aparece só nesta resposta** (guarde-o só se for mandar por outro canal). O e-mail sai na hora pelo provedor do sistema (`EMAIL_PROVEDOR`), em HTML com a versão em texto puro (`compartilhado/emailConvite.js`); com o provedor desligado, `email_enviado` é `false` e quem convidou copia o link. Convites pendentes anteriores para o mesmo e-mail são revogados.
- Erros: `400 validacao` (`email`, `papel_id` com id que não existe; `cargo_ids` ausente, que não é lista de ids, vazio ("Escolha pelo menos um cargo.") ou com cargo que não existe, está inativo ou é de outra conta ("Cargo não encontrado.")), `403 sem_permissao` (quem chama não é o Operador, papel Dono, ou mandou o `papel_id` do Operador: "O papel de Operador não é convidado: ele muda só por transferência."), `409 conflito` (a pessoa já é equipe ativa desta empresa), `409 equipe_em_outra_empresa` (já é equipe ativa de outra empresa).

> Quebra de compatibilidade (17/12/2026): `cargo_ids` passou a ser obrigatório. A tela de Convites (Administração › Usuários e acessos, `Admin.jsx`) já envia `cargo_ids`: ela mostra as caixas de cargos e só habilita "Enviar convite" com pelo menos um cargo marcado. O convite do próprio Operador (painel da plataforma) não tem cargo. Decisão: `docs/decisoes/0019-cargos-carteira-e-pm.md`.

> A confirmar: a revogação dos convites pendentes usa só o e-mail, na conta inteira. Convidar alguém para a equipe também revoga um convite de **cliente** pendente do mesmo e-mail na mesma conta. Não foi conferido se isso é intencional.

### DELETE /equipe/convites/{id}

- Perfis: permissão `admin.equipe`, e a mesma regra de convidar (só o Operador ou o token da conta; o convite é sempre de Colaborador).
- Requisição: `curl -X DELETE $BASE/equipe/convites/<id> -H "Authorization: Bearer $TOKEN"`
- Resposta `204`. O convite fica com `revogado_em` preenchido (não é apagado).
- Erros: `403 sem_permissao`, `404 nao_encontrado` (não existe, de outra conta, de cliente, já aceito ou já revogado).

### POST /equipe/{id}/desvincular

- Perfis: permissão `admin.equipe` e ser o Operador (ou o token da conta). O Operador desvincula os colaboradores. O Colaborador recebe `403`. Ninguém desvincula a si mesmo, e o Operador nunca é desvinculado.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/equipe/<id>/desvincular -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "ativo": false }`
- Efeito: o vínculo vira `ativo = false`, o status vira `offline` e a pausa aberta é fechada. A pessoa fica livre para entrar na equipe de outra empresa. Repetir a chamada não dá erro.
- Erros: `403 sem_permissao` (quem chama não é o Operador), `404 nao_encontrado` (id de cliente ou inexistente), `409 dono_protegido`, `409 conflito` (desvincular a si mesmo).

> A confirmar: a desvinculação não tira a pessoa das filas (`fila_membros`) nem reatribui os chamados abertos dela. O código só desativa o vínculo.

### POST /equipe/transferir-dono

- Perfis: só o Operador (papel `Dono`) ou o token da conta.
- Corpo: `usuario_id` (alguém ativo da equipe).
- Requisição: `curl -X POST $BASE/equipe/transferir-dono -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "usuario_id": "3b7e0000-0000-4000-8000-000000000003" }'`
- Resposta `200`: `{ "dono": { "id": "…", "nome": "Bia Operadora" } }`
- Efeito: a pessoa escolhida vira Operador (papel `Dono`). O Operador anterior vira **Colaborador** (papel `Atendente`, perfil `atendente`), com os cargos que já tinha. Com o token da conta, serve para nomear o primeiro Operador de contas que já existiam sem ninguém no papel. A rota trava as linhas dos papéis Dono e Atendente (`for update`) durante a transferência: duas transferências ao mesmo tempo (por exemplo, clique duplo) entram na fila uma atrás da outra, e a conta não fica com dois Operadores.
- Erros: `400 validacao` (`usuario_id`), `403 sem_permissao` (quem chama não é o Operador), `404 nao_encontrado` (a pessoa não é da equipe ativa), `409 conflito` (já é o Operador), `409 configuracao_incompleta` (a conta não tem os papéis Dono e Atendente).

### POST /empresas-clientes/nova

- Perfis: permissão `clientes.editar` (e token da conta). Substitui o antigo `POST /codigos-clientes/empresas`.
- Corpo: `cnpj` (obrigatório) e, opcionais, `nome` (2 a 300 caracteres) e o contato do responsável (`responsavel_nome`, `responsavel_email`, `responsavel_telefone`).
- Requisição: `curl -X POST $BASE/empresas-clientes/nova -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "cnpj": "11222333000181", "nome": "Padaria Exemplo" }'`
- Resposta `201`: `{ "id": "…", "nome": "Padaria Exemplo", "ativa": true, "cnpj": "11222333000181", "situacao": "regular", "dados_receita": true }`. Cria uma empresa cliente sem plataforma de origem (`id_externo` no formato `local:<uuid>`), com `cnpj_origem = administrador`.
- Como preenche: consulta a Receita (com cache) e grava os dados da lista fixa. Sem `nome`, o nome da empresa vira a razão social (ou o nome fantasia). Com `nome`, vale o que foi digitado e a razão social fica em `razao_social`. `dados_receita` é `false` quando a Receita estava fora do ar e a empresa foi criada só com o CNPJ e o nome digitado; a rotina de preenchimento completa depois.
- Com a Receita fora do ar e sem `nome`: `502 servico_cnpj` no campo `nome` ("Informe o nome de usuário para cadastrar assim mesmo.").
- Bloqueio: com `bloquear_cnpj_irregular` ligado em `PUT /configuracoes`, CNPJ irregular na Receita dá `409 cnpj_irregular` e a empresa não é criada. Com o bloqueio desligado (padrão), a empresa é criada e `situacao` vem `irregular`.
- Erros: `400 validacao` (`cnpj` ausente, `nome`, `responsavel_*`), `400 cnpj_invalido`, `403 sem_permissao`, `409 cnpj_ja_cadastrado` (já existe empresa cliente com esse CNPJ nesta conta), `409 cnpj_irregular`, `502 servico_cnpj`.

### GET /convites-clientes

- Perfis: só o Operador (papel `Dono`) ou o token da conta.
- Requisição: `curl $BASE/convites-clientes -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  {
    "empresas": [{ "id": "…", "nome": "Padaria Exemplo", "ativa": true, "cnpj": "11222333000181", "situacao_cadastral": "ATIVA", "situacao": "regular", "clientes": 3 }],
    "convites": [{ "id": "…", "email": "maria@exemplo.com", "nome": "Maria Cliente", "empresa_cliente_id": "…", "empresa": "Padaria Exemplo",
                   "expira_em": "…", "aceito_em": null, "revogado_em": null, "criado_em": "…", "convidado_por": "Ana Operadora", "situacao": "pendente" }]
  }
  ```
  `clientes` conta os clientes ativos da empresa. `situacao` da empresa é `regular`, `irregular` ou `null`; `situacao` do convite é `pendente`, `aceito`, `revogado` ou `vencido`. Até 300 convites, do mais novo para o mais antigo. Alimenta a tela Clientes › Acessos de clientes.
- Erros: `403 sem_permissao`.

### POST /convites-clientes

- Perfis: só o Operador (papel `Dono`) ou o token da conta.
- Corpo: `empresa_cliente_id`, `email` e `nome` (opcional na API; a tela exige).
- Requisição: `curl -X POST $BASE/convites-clientes -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "empresa_cliente_id": "5c2d0000-0000-4000-8000-000000000005", "email": "maria@exemplo.com", "nome": "Maria Cliente" }'`
- Resposta `201`:
  ```json
  { "id": "…", "email": "maria@exemplo.com", "nome": "Maria Cliente", "empresa_cliente_id": "…", "expira_em": "2026-12-20T12:00:00.000Z", "criado_em": "…",
    "empresa": "Padaria Exemplo", "situacao": "pendente",
    "link": "https://<seu-servidor-de-telas>/?convite=<token>", "email_enviado": true }
  ```
- Efeito: o link vale 7 dias e o token é guardado só como hash; o link aparece só nesta resposta. O e-mail sai na hora, em HTML e texto puro (`email_enviado`). Um convite pendente anterior do mesmo e-mail para a mesma empresa cliente é revogado. Quem aceita vira cliente **dessa empresa cliente** e vê só os chamados dela.
- Bloqueio: com `bloquear_cnpj_irregular` ligado, não convida para empresa cliente com CNPJ irregular na Receita.
- Erros: `400 validacao` (`email`, `empresa_cliente_id` ausente ou de empresa que não existe nesta conta), `403 sem_permissao`, `409 conflito` (a pessoa já tem acesso por essa empresa), `409 desativado` (empresa cliente inativa), `409 cnpj_irregular`.

### DELETE /convites-clientes/{id}

- Perfis: só o Operador (papel `Dono`) ou o token da conta.
- Requisição: `curl -X DELETE $BASE/convites-clientes/<id> -H "Authorization: Bearer $TOKEN"`
- Resposta `204`. O convite fica com `revogado_em` preenchido. Só revoga convite pendente: quem já aceitou continua com acesso.
- Erros: `403 sem_permissao`, `404 nao_encontrado` (não existe, não é convite de cliente, já aceito ou já revogado).

> Divergência do planejado: o login autônomo original (decisão 0015) tinha o código de acesso de cliente. Ele saiu em 13/12/2026 (decisão 0018). Deixaram de existir `POST /auth/cadastro/empresa`, `POST /auth/cadastro/cliente`, `POST /auth/confirmacao`, `POST /auth/codigo`, `POST /auth/codigo/consultar`, `GET /codigos-clientes`, `POST /codigos-clientes/empresas`, `POST` e `DELETE /empresas-clientes/{id}/codigo`, o resultado `precisa_codigo` e os erros `codigo_invalido` e `cnpj_diferente`. Chamadas a essas rotas respondem `404 nao_encontrado`. A tabela `codigos_clientes` continua no banco como histórico, sem acesso da API.

## Painel da plataforma

O painel é do **gestor do produto** (hoje, o Grupo Silva). Ele cadastra as empresas assinantes e convida o Operador de cada uma. Decisão em `docs/decisoes/0018-cadastro-interno-sem-administrador.md`. Código em `servidor/rotas/plataforma.js` e, para a sessão, `servidor/auth.js`.

- **Sessão da plataforma.** O gestor entra em `POST /auth/login` com `tipo: "empresa"` e recebe a sessão sem conta (veja "Autenticação", item 3). Todas as rotas desta seção ficam fora da autenticação padrão da lista de rotas e conferem a sessão da plataforma dentro de cada rota. Sessão de usuário, token da conta e token de identidade respondem `401 nao_autenticado`.
- **Quem é gestor do produto.** A tabela `tickets.gestores_produto` (sem `conta_id`). A API **não tem** rota para criar gestor. O único jeito é o script `scripts/criar-gestor.mjs` (`docs/como-rodar.md`).
- **E-mail.** O convite do Operador sai pelo provedor do sistema (`EMAIL_PROVEDOR`), com o remetente `ClivDesk`.

### GET /plataforma/sessao

- Perfis: sessão da plataforma.
- Requisição: `curl $BASE/plataforma/sessao -H "Authorization: Bearer $TOKEN_PLATAFORMA"`
- Resposta `200`: `{ "gestor": { "id": "…", "nome": "Gestor Exemplo", "email": "gestor@exemplo.com" } }`
- Erros: `401 nao_autenticado` (sessão ausente, vencida, de outro tipo, ou gestor desativado).

### POST /plataforma/renovar

- Perfis: sessão da plataforma.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/plataforma/renovar -H "Authorization: Bearer $TOKEN_PLATAFORMA"`
- Resposta `200`: `{ "token_sessao": "…", "expira_em": "…", "plataforma": true, "usuario": { "id": "…", "nome": "Gestor Exemplo", "email": "gestor@exemplo.com", "perfil": "plataforma", "empresa_cliente_id": null } }`. Vale mais 60 minutos.
- Erros: `401 nao_autenticado`.

### GET /plataforma/contas

- Perfis: sessão da plataforma.
- Requisição: `curl $BASE/plataforma/contas -H "Authorization: Bearer $TOKEN_PLATAFORMA"`
- Resposta `200`:
  ```json
  { "dados": [{
      "id": "…", "nome": "Empresa Exemplo", "slug": "empresa-exemplo-a1b2c3", "ativa": true, "criado_em": "…",
      "cnpj": "11222333000181", "razao_social": "EMPRESA EXEMPLO 11222333 LTDA", "situacao_cadastral": "ATIVA", "situacao": "regular", "nicho": "Suporte de TI",
      "dono_nome": null, "dono_email": null,
      "convite_email": "ana@exemplo.com", "convite_expira_em": "…", "convite_vencido": false,
      "equipe": 0, "clientes": 0 }] }
  ```
  - `dono_nome` e `dono_email`: o Operador que já aceitou o convite (`null` enquanto ninguém aceitou).
  - `convite_email`, `convite_expira_em` e `convite_vencido`: o último convite de Operador ainda pendente (`null` quando não há convite pendente).
  - `equipe` e `clientes`: quantos usuários ativos de equipe e de cliente a empresa tem.
  - `situacao`: `regular`, `irregular` ou `null`.
  - Todas as empresas, da mais nova para a mais antiga, sem paginação.
- Erros: `401 nao_autenticado`.

### GET /plataforma/contas/{id}

- Perfis: sessão da plataforma.
- Parâmetros: `id` (UUID da empresa), no caminho.
- Requisição: `curl $BASE/plataforma/contas/<id> -H "Authorization: Bearer $TOKEN_PLATAFORMA"`
- Resposta `200`: a ficha da empresa assinante, só leitura.
  ```json
  {
    "id": "…", "nome": "Empresa Exemplo", "slug": "empresa-exemplo-a1b2c3", "ativa": true, "criado_em": "…", "nicho": "Suporte de TI",
    "cnpj": "11222333000181", "razao_social": "EMPRESA EXEMPLO 11222333 LTDA", "nome_fantasia": "Exemplo 1122",
    "situacao_cadastral": "ATIVA", "situacao_em": "2015-03-10", "cnae_principal": "…", "porte": "…", "capital_social": 50000,
    "natureza_juridica": "…", "endereco": { }, "telefone_receita": null, "email_receita": null, "dados_receita_em": "…",
    "responsavel_nome": "Ana Exemplo", "responsavel_email": "ana@exemplo.com", "responsavel_telefone": null,
    "situacao": "regular",
    "operador": { "nome": "Ana Operadora", "email": "ana@exemplo.com" },
    "convite": null,
    "equipe": 2, "clientes": 5, "empresas_clientes": 3
  }
  ```
  - `operador`: quem já aceitou o convite de Operador, ou `null`.
  - `convite`: o convite de Operador ainda pendente, `{ "email", "expira_em", "vencido" }`, ou `null`.
  - `equipe` e `clientes`: usuários ativos de equipe e de cliente. `empresas_clientes`: empresas clientes ativas.
- Erros: `401 nao_autenticado`, `404 nao_encontrado` (a empresa não existe).

### POST /plataforma/contas

- Perfis: sessão da plataforma.
- Corpo: `cnpj` (obrigatório), `dono_nome` (2 a 200 caracteres) e `dono_email` (obrigatórios: o Operador). Opcionais: `nome` (2 a 120; sem ele vale a razão social da Receita), `nicho` (até 200; sem ele vale a atividade principal da Receita) e o contato da empresa (`responsavel_nome`, `responsavel_email`, `responsavel_telefone`).
- Requisição:
  ```
  curl -X POST $BASE/plataforma/contas -H "Authorization: Bearer $TOKEN_PLATAFORMA" -H "Content-Type: application/json" \
    -d '{ "cnpj": "11.222.333/0001-81", "dono_nome": "Ana Operadora", "dono_email": "ana@exemplo.com" }'
  ```
- Resposta `201`:
  ```json
  {
    "conta": { "id": "…", "nome": "EMPRESA EXEMPLO 11222333 LTDA", "cnpj": "11222333000181", "situacao_cadastral": "ATIVA", "dados_receita": true },
    "convite": { "email": "ana@exemplo.com", "nome": "Ana Operadora", "expira_em": "2026-12-20T12:00:00.000Z" },
    "link": "https://<seu-servidor-de-telas>/?convite=<token>", "email_enviado": true, "aviso": null
  }
  ```
- Efeito, numa transação só (a empresa nunca fica sem o convite do Operador): cria a empresa com a **configuração padrão** (as três filas Básico, Intermediário e Avançado; SLA de 24, 48 e 72 horas úteis com alerta em 80%; horário comercial de segunda a sexta, das 9h às 18h; feriados nacionais; as categorias "Dúvida de uso" e "Outros"; os dois papéis, Dono e Atendente) e grava o convite do Operador (papel `Dono`, 7 dias, só o hash). Depois envia o e-mail. O link volta só nesta resposta. A empresa guarda qual gestor do produto a cadastrou (`contas.criada_por_gestor_id`).
- A Receita: consulta o CNPJ (com cache) e grava os dados da lista fixa. Receita fora do ar, ou CNPJ que ela ainda não conhece (empresa recém-aberta), não impede o cadastro **se o `nome` vier no corpo**: a empresa nasce só com o CNPJ e o nome, `dados_receita` é `false` e a rotina de preenchimento completa depois. Sem `nome` e sem dados da Receita, a resposta é `502 servico_cnpj`.
- CNPJ irregular só gera `aviso` ("A Receita mostra o CNPJ como baixada."), nunca bloqueia o cadastro da empresa assinante.
- O slug da empresa vem do nome mais um sufixo aleatório. Duas empresas assinantes não repetem o CNPJ (`409 cnpj_ja_cadastrado`); duas criações ao mesmo tempo com o mesmo CNPJ não passam as duas.
- Erros: `400 validacao` (primeiro campo inválido, com `campo`: `cnpj`, `nome`, `dono_nome`, `dono_email` ou `responsavel_*`), `401 nao_autenticado`, `409 cnpj_ja_cadastrado`, `409 equipe_em_outra_empresa` (`campo: "dono_email"`: o e-mail já é equipe ativa de outra empresa), `502 servico_cnpj` (campo `nome`).

### POST /plataforma/contas/{id}/convite-dono

- Perfis: sessão da plataforma.
- Corpo (opcional): `email` e `nome`. Sem `email`, usa o do último convite de Operador da empresa.
- Requisição: `curl -X POST $BASE/plataforma/contas/<id>/convite-dono -H "Authorization: Bearer $TOKEN_PLATAFORMA" -H "Content-Type: application/json" -d '{ "email": "ana@exemplo.com" }'`
- Resposta `201`: `{ "convite": { "email": "ana@exemplo.com", "nome": "Ana Operadora", "expira_em": "…" }, "link": "https://<seu-servidor-de-telas>/?convite=<token>", "email_enviado": true }`
- Efeito: o convite anterior do Operador deixa de valer (o link antigo responde `convite_invalido`) e sai um novo, de 7 dias. Serve para convite vencido, e-mail errado ou e-mail perdido.
- Erros: `400 validacao` (`email` inválido, ou sem e-mail e sem convite anterior), `401 nao_autenticado`, `404 nao_encontrado` (a empresa não existe), `409 conflito` (a empresa já tem Operador ativo: ele entra pelo login normal), `409 equipe_em_outra_empresa` (`campo: "email"`).

## Dados da empresa e CNPJ

Cadastro com CNPJ, Etapa 1 (desenho: `docs/designs/cadastro-cnpj.md`; código: `servidor/rotas/cnpj.js`). Duas fichas com os mesmos campos da Receita: a da **empresa cliente** (a empresa que o time atende) e a da **conta assinante** (a empresa que usa o sistema). A consulta do resumo do CNPJ está em "Públicos" (`POST /cnpj/consultar`, que agora exige sessão).

**Lista fixa de campos.** Só estes campos da Receita são guardados e devolvidos. O quadro de sócios nunca é guardado. Em MEI e empresário individual (natureza jurídica 213-5), o CPF no nome vem mascarado, `telefone_receita` e `email_receita` ficam `null` e o endereço traz só `municipio`, `uf` e `cep`, porque os dados costumam ser da pessoa.

Ficha da **empresa cliente** (`GET /empresas-clientes/{id}`):

```json
{
  "id": "…", "id_externo": "local:3d4e5f60-0000-4000-8000-000000000003", "nome": "Padaria Exemplo", "ativa": true,
  "cnpj_origem": "administrador", "cnpj": "11222333000181",
  "razao_social": "EMPRESA EXEMPLO 11222333 LTDA", "nome_fantasia": "Exemplo 1122",
  "situacao_cadastral": "ATIVA", "situacao_em": "2020-01-15T00:00:00.000Z", "situacao": "regular",
  "cnae_principal": { "codigo": "6201501", "descricao": "Desenvolvimento de programas de computador sob encomenda" },
  "porte": "EMPRESA DE PEQUENO PORTE", "capital_social": 50000, "natureza_juridica": "206-2 - Sociedade Empresária Limitada",
  "endereco": { "logradouro": "Avenida Paulista", "numero": "1000", "complemento": "Sala 1", "bairro": "Bela Vista", "municipio": "São Paulo", "uf": "SP", "cep": "01310100" },
  "telefone_receita": "1130000000", "email_receita": "contato@exemplo.com.br", "dados_receita_em": "2026-12-13T15:00:00.000Z",
  "responsavel_nome": "Rita Responsável", "responsavel_email": "rita@exemplo.com", "responsavel_telefone": "(11) 90000-0000",
  "colaborador_responsavel_id": "7c1d2e3f-0000-4000-8000-0000000000a1", "colaborador_responsavel_nome": "Ana Atendente"
}
```

- `cnpj_origem`: quem informou o CNPJ da empresa cliente: `administrador` (tela), `integracao` (sincronização em lote) ou `cliente` (valor de dados antigos: o cliente que informava o CNPJ ao entrar com código; o convite por e-mail não gera mais este valor). `null` sem CNPJ.
- `situacao`: `regular` (ATIVA), `irregular` (BAIXADA, INAPTA, SUSPENSA ou NULA) ou `null`.
- `dados_receita_em`: data da consulta que gerou os dados. `null` com CNPJ preenchido quer dizer "dados pendentes": a rotina de preenchimento (`POST /interno/cnpj/revalidar`) ou o botão "Atualizar da Receita" completa.
- Os campos da Receita (`razao_social` até `email_receita`) vêm `null` enquanto não houver consulta.
- `responsavel_nome`, `responsavel_email` e `responsavel_telefone` são o **contato do cliente** (a pessoa do lado da empresa cliente; nas telas, "Contato do cliente"). Não confunda com `colaborador_responsavel_id` e `colaborador_responsavel_nome`: a pessoa **da equipe** que cuida dos documentos desta empresa (veja "Meus documentos"). Ficam `null` sem colaborador responsável.
- A ficha da **conta** (`GET /conta`) tem os mesmos campos, sem `id_externo`, `ativa` e `cnpj_origem`, e com `nicho` (ramo da empresa).

> A confirmar: `situacao_em` é uma coluna de data. O servidor não converte datas (`postgres.js`), então a resposta sai como ISO com hora (`2020-01-15T00:00:00.000Z`). A tela `dataCurta` formata no fuso de São Paulo, o que pode mostrar o dia anterior. Não foi conferido no navegador.

### GET /empresas-clientes/{id}

- Perfis: permissão `clientes.ver` (e token da conta).
- Requisição: `curl $BASE/empresas-clientes/<id> -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: a ficha da empresa cliente (acima).
- Erros: `403 sem_permissao`, `404 nao_encontrado` (não existe ou é de outra conta).

### PATCH /empresas-clientes/{id}

- Perfis: permissão `clientes.editar` (e token da conta). Para mexer em `colaborador_responsavel_id`, também é preciso `documentos.gerenciar` ou ser o Dono (só `clientes.editar` não basta, para ninguém se nomear responsável e ganhar acesso aos documentos). O token da conta também pode.
- Corpo (envie só o que muda, ao menos um): `nome` (2 a 300 caracteres), `cnpj` (informa ou troca), `responsavel_nome` (até 200), `responsavel_email`, `responsavel_telefone`. `null` apaga o contato. `colaborador_responsavel_id`: UUID de um usuário **da equipe e ativo** da conta; `null` tira o colaborador responsável.
- Requisição: `curl -X PATCH $BASE/empresas-clientes/<id> -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nome": "Matriz", "responsavel_email": "compras@exemplo.com" }'`
- Resposta `200`: a ficha da empresa cliente, já com as mudanças.
- Efeito: ao informar ou trocar o `cnpj`, a API consulta a Receita (com cache), grava os dados novos, põe `cnpj_origem = administrador` e zera `dados_receita_em` até gravar a consulta. Com a Receita fora do ar, o CNPJ é salvo e os dados ficam pendentes. Mandar o mesmo CNPJ que a empresa já tem não altera os dados da Receita gravados. Mandar o `nome` não troca a razão social, que continua em `razao_social`.
- Bloqueio: com `bloquear_cnpj_irregular` ligado, trocar para um CNPJ irregular dá `409 cnpj_irregular`.
- Efeito do colaborador responsável: ele sobe e organiza os documentos da empresa mesmo sem a permissão `documentos.gerenciar`. O campo volta a `null` sozinho, por gatilho no banco, quando a pessoa é desativada ou vira cliente.
- Erros: `400 validacao` (campo inválido, nada para alterar, ou `colaborador_responsavel_id` que não é de alguém ativo da equipe), `400 cnpj_invalido`, `403 sem_permissao` (inclui mexer no colaborador responsável sem `documentos.gerenciar`), `404 nao_encontrado`, `409 cnpj_ja_cadastrado`, `409 cnpj_irregular`.

> Atenção: a consulta à Receita e o `POST /empresas-clientes/nova` não têm limite próprio. Valem só o limite de requisições da conta e o tempo máximo de 3 segundos por consulta.

> Atenção: ao trocar o CNPJ com a Receita fora do ar (em `PATCH /empresas-clientes/{id}` e em `PATCH /conta`), o código zera só `dados_receita_em`. Razão social, situação e endereço do CNPJ antigo continuam gravados até a rotina de preenchimento ou o botão "Atualizar da Receita" gravar os do novo. O código não limpa esses campos.

### POST /empresas-clientes/{id}/cnpj/atualizar

- Perfis: só o Operador (papel `Dono`) ou token da conta. Quem tem só `clientes.editar`, como o Colaborador com essa permissão ligada, recebe `403`. Limite: 5 por hora por conta, somados com `POST /conta/cnpj/atualizar` (`429 limite_tentativas`).
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/empresas-clientes/<id>/cnpj/atualizar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: a ficha da empresa cliente com os dados novos.
- Efeito: consulta a Receita **sem usar o cache** e grava os campos da lista fixa. O bloqueio de CNPJ irregular não vale aqui: a situação só é atualizada.
- Erros: `400 validacao` (a empresa ainda não tem CNPJ; `campo: "cnpj"`), `403 sem_permissao`, `404 nao_encontrado`, `429 limite_tentativas`, `502 servico_cnpj`.

### GET /conta

- Perfis: só o Operador (papel `Dono`) ou token da conta. Não confunda com `GET /admin/conta` (dados e marca da conta, permissão `admin.conta`): este traz a ficha com o CNPJ e os dados da Receita.
- Requisição: `curl $BASE/conta -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  { "id": "…", "nome": "Empresa Exemplo", "nicho": "Suporte de TI", "cnpj": "11222333000181", "razao_social": "EMPRESA EXEMPLO 11222333 LTDA",
    "situacao_cadastral": "ATIVA", "situacao": "regular", "dados_receita_em": "2026-12-13T15:00:00.000Z",
    "responsavel_nome": "Ana Dona", "…": "demais campos da ficha" }
  ```
- Erros: `403 sem_permissao`.

### PATCH /conta

- Perfis: só o Operador (papel `Dono`) e o token da conta. O Colaborador recebe `403`.
- Corpo (envie só o que muda, ao menos um): `nome` (2 a 120 caracteres), `nicho` (até 200; `null` apaga), `responsavel_nome`, `responsavel_email`, `responsavel_telefone` e `cnpj`.
- Requisição: `curl -X PATCH $BASE/conta -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nicho": "Suporte de TI", "cnpj": "11222333000181" }'`
- Resposta `200`: a ficha da conta.
- Efeito: ao informar ou trocar o `cnpj`, consulta a Receita (com cache) e grava os dados. Sem `nicho` no corpo e sem `nicho` gravado, ele recebe a descrição do CNPJ principal (CNAE). **Não confere se outra conta já usa o CNPJ.** Não há bloqueio por CNPJ irregular na conta.
- É assim que as contas criadas antes do CNPJ (como a do Grupo Silva) recebem o CNPJ.
- Erros: `400 validacao`, `400 cnpj_invalido`, `403 sem_permissao`.

### POST /conta/cnpj/atualizar

- Perfis: só o Operador (papel `Dono`) ou token da conta. Limite: 5 por hora por conta, somados com a atualização das empresas clientes.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/conta/cnpj/atualizar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: a ficha da conta com os dados novos. Consulta a Receita sem usar o cache.
- Erros: `400 validacao` (a conta ainda não tem CNPJ: o Dono informa primeiro), `403 sem_permissao`, `429 limite_tentativas`, `502 servico_cnpj`.

> Estado: coberto por `tests/api/cnpj.test.mjs` (provedor `falso`). Falta rodar com a BrasilAPI de verdade e contra a homologação na nuvem: a migration do CNPJ só foi aplicada no Supabase local.

## Meus documentos

Fase 1 (desenho: `docs/designs/meus-documentos.md`; código: `servidor/rotas/documentos.js` e `compartilhado/documentos.js`). Cada empresa cliente tem uma árvore de pastas e os documentos dela. O Operador (papel `Dono`) monta um **modelo de pastas** que vale para todas as empresas clientes da conta. A pasta que vem do modelo ("pasta do modelo") não se renomeia, não se move e não vai para a lixeira dentro da empresa. A pasta criada só para uma empresa é a "pasta extra". A fase 2 (espelho no Google Drive) não existe: só está no desenho.

Regras que valem para todas as rotas desta seção:

- **Token da conta:** recusado em todas (`403 sem_permissao`). Só sessão de usuário.
- **Quem pode o quê.** Pessoa da empresa cliente: só na própria empresa. Vê, baixa, envia, renomeia, move e manda documentos para a lixeira. Não cria pasta, não vê a lixeira e não restaura. Equipe: `documentos.gerenciar`, o papel `Dono` ou ser o **colaborador responsável** da empresa dá todos os poderes, menos apagar de vez. `documentos.gerenciar` implica ver. `documentos.ver` só vê (inclusive a lixeira). Apagar de vez é só do Dono. O colaborador responsável vê e gerencia a árvore e a lixeira da empresa dele, mas não apaga de vez.
- **Conferência da empresa em toda rota por item.** A API carrega a pasta ou o documento e confere a empresa. Para a pessoa da empresa cliente, item de outra empresa, ou item que está na lixeira, responde `404` (nunca `403`). Para a equipe sem permissão, `403 sem_permissao`.
- **Mover** só aceita destino da mesma empresa e fora da lixeira; senão `404`.
- **Nomes.** Pasta: de 1 a 120 caracteres. Documento: de 1 a 255. Espaços das pontas saem e espaços repetidos viram um. Não aceita `.` nem `..`, barras (`/` e `\`) nem caracteres de controle (`400 validacao`, com o `campo`). O nome da pasta é único entre as pastas irmãs fora da lixeira, sem diferenciar maiúsculas (`409 nome_em_uso`). Documentos da mesma pasta podem ter o mesmo nome.
- **Toda escrita grava um evento** em `tickets.documentos_eventos`, na mesma transação (fila de saída da fase 2; hoje ninguém a consome).
- **Armazenamento.** Bucket privado `documentos-clientes`, caminho `<conta_id>/<empresa_cliente_id>/<documento_id>`. Download por link assinado de 5 minutos.

Objetos devolvidos:

```json
{ "id": "…", "pasta_id": "…", "nome": "contrato.pdf", "tamanho_bytes": 20480, "tipo_mime": "application/pdf", "origem": "sistema",
  "criado_em": "2026-12-14T12:00:00.000Z", "enviado_por": { "id": "…", "nome": "Maria Cliente" } }
```

`enviado_por` é `null` quando não há autor. `origem` é sempre `sistema`. Pasta (criar, renomear, mover): `{ "id", "empresa_cliente_id", "pai_id", "nome", "modelo_id", "do_modelo", "criado_em", "lixeira_em" }`, em que `do_modelo` é `true` quando `modelo_id` não é nulo.

### GET /documentos/modelo

- Perfis: só o Operador (papel `Dono`).
- Requisição: `curl $BASE/documentos/modelo -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: a árvore do modelo (sem as pastas arquivadas) e quantas empresas clientes ele alcança. Irmãs saem por `ordem` e depois por nome.
  ```json
  { "pastas": [{ "id": "…", "pai_id": null, "nome": "Contratos", "ordem": 1, "criado_em": "…", "subpastas": [{ "id": "…", "pai_id": "…", "nome": "Assinados", "ordem": 1, "criado_em": "…", "subpastas": [] }] }],
    "empresas_clientes": 12 }
  ```
- Erros: `403 sem_permissao`.

### POST /documentos/modelo/pastas

- Perfis: só o Operador.
- Corpo: `nome`* (até 120), `pai_id` (pasta do modelo; ausente ou `null` = raiz), `ordem` (inteiro; padrão: a próxima entre as irmãs).
- Requisição: `curl -X POST $BASE/documentos/modelo/pastas -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nome": "Contratos" }'`
- Resposta `201`: `{ "id", "pai_id", "nome", "ordem", "criado_em", "pastas_criadas": 12 }`. `pastas_criadas` é quantas pastas reais nasceram, uma por empresa cliente.
- Efeito: a pasta nasce em todas as empresas clientes da conta, inclusive nas que já existiam (função `tickets.materializar_modelo`). Se a empresa já tem uma pasta extra com o mesmo nome no mesmo lugar, essa pasta é **adotada** (ganha o vínculo com o modelo) em vez de criar outra.
- Erros: `400 validacao`, `403 sem_permissao`, `404 nao_encontrado` (`pai_id` que não existe no modelo), `409 nome_em_uso` (já existe pasta irmã com esse nome no modelo).

### PATCH /documentos/modelo/pastas/{id}

- Perfis: só o Operador.
- Corpo (ao menos um): `nome`, `pai_id` (`null` leva para a raiz), `ordem`.
- Requisição: `curl -X PATCH $BASE/documentos/modelo/pastas/<id> -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nome": "Contratos assinados" }'`
- Resposta `200`: `{ "id", "pai_id", "nome", "ordem", "criado_em" }`.
- Efeito: renomear ou mover vale em todas as empresas clientes. Antes de aplicar, a API confere se o novo nome ou lugar colide com outra pasta (extra) em alguma empresa. Se colidir, recusa tudo.
- Erros: `400 validacao`, `403 sem_permissao`, `404 nao_encontrado` (pasta ou novo pai fora do modelo), `409 nome_em_uso` (a mensagem lista as empresas onde o nome colide, até 5 e "e mais N"), `409 movimento_invalido` (mover para dentro dela mesma ou de uma subpasta).

### POST /documentos/modelo/pastas/{id}/arquivar

- Perfis: só o Operador.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/documentos/modelo/pastas/<id>/arquivar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "pastas_modelo": 2, "para_lixeira": 9, "viraram_extras": 3 }`.
- Efeito: tira do modelo a pasta e as subpastas dele. Em cada empresa, de baixo para cima: a pasta sem documento e sem subpasta fora da lixeira vai para a lixeira e vira pasta extra (pode ser restaurada); as outras ficam e viram pastas extras. Um único `lixeira_lote` por operação. Não apaga documento. **Não há "desarquivar"** na fase 1.
- Erros: `403 sem_permissao`, `404 nao_encontrado` (já arquivada ou inexistente).

### GET /meus-documentos

- Perfis: só a pessoa da empresa cliente (a empresa vem da sessão; a rota não recebe id).
- Requisição: `curl $BASE/meus-documentos -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  { "empresa": { "id": "…", "nome": "Padaria Exemplo" },
    "pastas": [{ "id": "…", "pai_id": null, "nome": "Contratos", "modelo_id": "…", "do_modelo": true, "criado_em": "…",
                 "arquivos": 3, "ultimo_envio_em": "2026-12-14T12:00:00.000Z",
                 "documentos": [ { "id": "…", "pasta_id": "…", "nome": "contrato.pdf", "tamanho_bytes": 20480, "tipo_mime": "application/pdf", "origem": "sistema", "criado_em": "…", "enviado_por": { "id": "…", "nome": "Maria Cliente" } } ],
                 "subpastas": [] }],
    "permissoes": { "enviar": true, "organizar": true, "criar_pasta": false, "ver_lixeira": false, "restaurar": false, "apagar_de_vez": false, "responsavel": false } }
  ```
  - `pastas` é a árvore fora da lixeira. As pastas do modelo vêm primeiro, pela ordem do modelo; as extras vêm no fim, por nome. Documentos saem por nome.
  - `arquivos` e `ultimo_envio_em` contam a pasta e **todas as subpastas** (recursivo). Pasta vazia: `0` e `null`.
  - `permissoes` diz o que a sessão pode fazer; as telas mostram as ações por ela.
- Erros: `403 sem_permissao` (token da conta, ou sessão que não é de cliente: a equipe usa a rota abaixo).

### GET /empresas-clientes/{id}/documentos

- Perfis: equipe com `documentos.ver` ou `documentos.gerenciar`, o Dono ou o colaborador responsável da empresa. A pessoa da empresa cliente também pode, só na própria empresa (outra empresa: `404`).
- Requisição: `curl $BASE/empresas-clientes/<id>/documentos -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: o mesmo formato de `GET /meus-documentos`. Para a equipe, `empresa` traz também `colaborador_responsavel_id`, e `permissoes.responsavel` diz se a sessão é a responsável.
- Erros: `403 sem_permissao`, `404 nao_encontrado`.

### GET /empresas-clientes/{id}/documentos/lixeira

- Perfis: equipe com `documentos.ver` ou `documentos.gerenciar`, o Dono ou o colaborador responsável. A pessoa da empresa cliente recebe `403` (a lixeira fica com a equipe).
- Requisição: `curl $BASE/empresas-clientes/<id>/documentos/lixeira -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  { "pastas": [{ "id": "…", "pai_id": "…", "nome": "Rascunhos", "lixeira_em": "…", "lixeira_lote": "…", "pai_na_lixeira": false, "arquivos": 2 }],
    "documentos": [{ "id": "…", "pasta_id": "…", "nome": "contrato.pdf", "tamanho_bytes": 20480, "tipo_mime": "application/pdf", "origem": "sistema", "criado_em": "…",
                     "enviado_por": { "id": "…", "nome": "Maria Cliente" }, "pasta_nome": "Contratos", "pasta_na_lixeira": false,
                     "lixeira_em": "…", "lixeira_lote": "…", "lixeira_por": { "id": "…", "nome": "Rita Equipe" } }],
    "permissoes": { "enviar": true, "organizar": true, "criar_pasta": true, "ver_lixeira": true, "restaurar": true, "apagar_de_vez": false, "responsavel": false } }
  ```
  Lista do mais recente para o mais antigo. Itens do mesmo `lixeira_lote` foram juntos para a lixeira.
- Erros: `403 sem_permissao`, `404 nao_encontrado`.

### POST /empresas-clientes/{id}/pastas

- Perfis: equipe com `documentos.gerenciar`, o Dono ou o colaborador responsável da empresa.
- Corpo: `nome`* (até 120), `pai_id` (pasta da mesma empresa, fora da lixeira; ausente ou `null` = raiz). Pode ficar dentro de uma pasta do modelo.
- Requisição: `curl -X POST $BASE/empresas-clientes/<id>/pastas -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nome": "Fotos da obra", "pai_id": "<id-da-pasta>" }'`
- Resposta `201`: o objeto pasta (`do_modelo: false`).
- Erros: `400 validacao`, `403 sem_permissao`, `404 nao_encontrado` (empresa ou `pai_id`), `409 nome_em_uso`.

### POST /pastas-documentos/{id}/arquivos

- Perfis: pessoa da empresa cliente (só da própria empresa), equipe com `documentos.gerenciar`, o Dono ou o colaborador responsável.
- Corpo: `multipart/form-data`, campo `arquivo` (de 1 a 10 arquivos). Mesmos limites, tipos aceitos e conferência de conteúdo de `POST /tickets/{id}/anexos`: o tamanho máximo por arquivo é o `tamanho_max_anexo_mb` da conta (padrão 20 MB; o bucket aceita até 50 MB).
- Requisição: `curl -X POST $BASE/pastas-documentos/<id>/arquivos -H "Authorization: Bearer $TOKEN" -F "arquivo=@contrato.pdf"`
- Resposta `201`: `{ "dados": [ <objeto documento> ] }`.
- Efeito: o nome do arquivo vira o nome do documento (se tiver barras ou caracteres de controle, a API troca por `_`). Pasta na lixeira: `404`.
- Erros: `400 validacao` (sem arquivo, mais de 10, tipo não aceito, conteúdo que não confere), `403 sem_permissao`, `404 nao_encontrado`, `413 anexo_grande_demais`, `502 erro_storage`.

> Atenção: o arquivo é gravado no Storage antes de a transação do banco terminar. Se o banco falhar depois do envio, o objeto fica órfão no bucket. Não há limpeza de órfãos (pendência de engenharia).

### PATCH /pastas-documentos/{id}

- Perfis: equipe com `documentos.gerenciar`, o Dono ou o colaborador responsável. Só pasta extra. A pessoa da empresa cliente recebe `403`.
- Corpo (ao menos um): `nome`, `pai_id` (`null` leva para a raiz).
- Requisição: `curl -X PATCH $BASE/pastas-documentos/<id> -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nome": "Fotos da obra 2026" }'`
- Resposta `200`: o objeto pasta.
- Erros: `400 validacao`, `403 sem_permissao`, `404 nao_encontrado` (pasta, pasta na lixeira ou destino), `409 pasta_do_modelo`, `409 nome_em_uso`, `409 movimento_invalido`.

### POST /pastas-documentos/{id}/lixeira

- Perfis: equipe com `documentos.gerenciar`, o Dono ou o colaborador responsável. Só pasta extra.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/pastas-documentos/<id>/lixeira -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "lote": "…", "pastas": 2, "documentos": 5 }` (quantas pastas e documentos foram para a lixeira).
- Efeito: em cascata. A pasta, as subpastas e os documentos fora da lixeira recebem o mesmo `lixeira_em` e o mesmo `lixeira_lote`. Nada é apagado.
- Erros: `403 sem_permissao`, `404 nao_encontrado` (inclui pasta que já está na lixeira), `409 pasta_do_modelo` (a pasta, ou alguma subpasta, é do modelo).

### POST /pastas-documentos/{id}/restaurar

- Perfis: equipe com `documentos.gerenciar`, o Dono ou o colaborador responsável. A pessoa da empresa cliente recebe `404` (o item na lixeira não existe para ela).
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/pastas-documentos/<id>/restaurar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "pastas": 3, "documentos": 5 }`.
- Efeito: restaura o lote inteiro da pasta e também as pastas acima dela que estiverem na lixeira.
- Erros: `403 sem_permissao`, `404 nao_encontrado`, `409 fora_da_lixeira`, `409 nome_em_uso` (já existe pasta irmã com esse nome fora da lixeira).

### DELETE /pastas-documentos/{id}

- Perfis: só o Operador (papel `Dono`). Só pasta que está na lixeira.
- Requisição: `curl -X DELETE $BASE/pastas-documentos/<id> -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "pastas": 2, "documentos": 5 }`.
- Efeito: apaga de vez, em cascata: a pasta, as subpastas, os documentos (linhas e objetos do Storage) e grava um evento por item. A remoção no Storage roda dentro da transação: se falhar, nada é apagado do banco e dá para tentar de novo. Só vale se **toda** a subárvore já está na lixeira.
- Erros: `403 sem_permissao`, `404 nao_encontrado`, `409 fora_da_lixeira` (a pasta, ou alguma subpasta, não está na lixeira), `502 erro_storage`.

### GET /documentos/{id}/link

- Perfis: quem vê a empresa do documento (pessoa da empresa cliente, equipe com `documentos.ver`/`gerenciar`, o Dono ou o colaborador responsável).
- Requisição: `curl $BASE/documentos/<id>/link -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "url": "<TICKETS_URL_PUBLICA>/storage/v1/object/sign/documentos-clientes/…?token=<assinatura>&download=contrato.pdf", "expira_em": "2026-12-14T12:05:00.000Z", "nome": "contrato.pdf" }`. A URL vale 5 minutos e força o download.
- Erros: `403 sem_permissao`, `404 nao_encontrado` (inclui documento na lixeira, para a pessoa da empresa cliente), `502 erro_storage`.

### PATCH /documentos/{id}

- Perfis: pessoa da empresa cliente (só da própria empresa), equipe com `documentos.gerenciar`, o Dono ou o colaborador responsável.
- Corpo (ao menos um): `nome`, `pasta_id` (pasta de destino da mesma empresa, fora da lixeira; todo documento fica numa pasta, então `null` dá `400`).
- Requisição: `curl -X PATCH $BASE/documentos/<id> -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "pasta_id": "<id-da-pasta>" }'`
- Resposta `200`: o objeto documento.
- Erros: `400 validacao`, `403 sem_permissao`, `404 nao_encontrado` (documento, documento na lixeira ou pasta de destino).

### POST /documentos/{id}/lixeira

- Perfis: os mesmos de `PATCH /documentos/{id}`.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/documentos/<id>/lixeira -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "lote": "…" }`.
- Erros: `403 sem_permissao`, `404 nao_encontrado` (inclui documento que já está na lixeira).

### POST /documentos/{id}/restaurar

- Perfis: equipe com `documentos.gerenciar`, o Dono ou o colaborador responsável. A pessoa da empresa cliente recebe `404`.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/documentos/<id>/restaurar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "pastas_restauradas": 1 }`.
- Efeito: restaura o documento e **só a cadeia de pastas** acima dele que estiver na lixeira (não o lote inteiro da pasta).
- Erros: `403 sem_permissao`, `404 nao_encontrado`, `409 fora_da_lixeira`, `409 nome_em_uso` (a pasta a restaurar colide com uma irmã).

### DELETE /documentos/{id}

- Perfis: só o Operador (papel `Dono`). Só documento que está na lixeira.
- Requisição: `curl -X DELETE $BASE/documentos/<id> -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "apagado": true }`.
- Efeito: apaga a linha, o objeto do Storage e grava o evento `documento_apagado`. É o jeito de atender um pedido de exclusão (LGPD).
- Erros: `403 sem_permissao`, `404 nao_encontrado`, `409 fora_da_lixeira`, `502 erro_storage`.

> Atenção: `documentos_eventos` não tem prazo de retenção. Cresce sem limpeza e, na fase 1, ninguém lê a fila (pendência de engenharia).

> Verificação (14/12/2026): `npm run test:unit` 92/92 (14 testes em `tests/unit/documentos.test.js`). pgTAP `09_documentos.test.sql` (27 testes) na homologação: 138/138 no total, rodando a migration dentro de uma transação desfeita, antes da aplicação definitiva. `tests/api/documentos.test.mjs` contra a homologação: o teste principal (modelo, envio, isolamento, lixeira, apagar de vez e eventos) passou. A recusa do token da conta deu `401` na homologação, porque o token de teste só existe no banco local: a recusa `403` não foi provada lá. O resto da suíte de API e os testes no Docker local não rodaram (falta de memória).

## Cargos e carteira de clientes

Desde 17/12/2026 (migration `20261217000100_cargos_e_carteira.sql`, código em `servidor/rotas/cargos.js`; decisão `docs/decisoes/0019-cargos-carteira-e-pm.md`). O **cargo** diz o que a pessoa atende e em qual canal ela responde ao cliente (contatos, chamados ou os dois, desde 17/12/2026, decisão `docs/decisoes/0021-quem-responde-contatos-e-chamados.md`); o **papel** diz o que ela pode fazer. A **carteira** diz quais colaboradores atendem cada empresa cliente. O chamado novo chega em quem tem cargo de chamados na carteira do cliente (veja "GET, PUT /admin/distribuicao e POST /admin/distribuicao/executar").

> Atenção: a migration `20261219000100_quem_responde.sql` (colunas `atende_contatos` e `atende_chamados`, cargo Responsável, hoje Encarregado, e regra de quem responde) **foi aplicada na homologação em 17/12/2026**. Os testes dela rodaram só em um Postgres 17 local; na homologação não rodaram. As contas que já existiam continuam sem cargos atribuídos às pessoas.

> Alteração de 17/12/2026 (migration `20261220000100_encarregado.sql`, **aplicada na homologação em 17/12/2026**, por ordem do usuário): o cargo "Responsável" passou a se chamar **Encarregado** e a Auditoria deixou de responder chamados (`atende_chamados` falso). Chamados: só o Encarregado responde e pode ser o responsável. Contatos: Project Manager, Auditoria, TI e Analista de CRM. A palavra "responsável" continua sendo quem cuida de um chamado (`responsavel_id`). O chamado que já está com alguém da Auditoria continua com a pessoa até alguém transferir; ela só não responde mais ao cliente. Quem tinha só o cargo Auditoria deixa de responder chamados: o Operador precisa dar o cargo Encarregado. Os testes dessa migration não rodaram na homologação. > A confirmar: o resultado dos testes pgTAP e de API dessa migration; este documento não registra nenhuma rodada.

> Quebra de compatibilidade (17/12/2026): responder ao cliente, assumir, resolver ou mudar status de chamado sem ter cargo de chamados devolve `403 sem_permissao`. Veja "POST /tickets/{id}/mensagens" e as outras rotas de chamado. Depois da migration, ninguém tem o cargo de chamados (hoje Encarregado): o Operador precisa dar os cargos (`PUT /equipe/{id}/cargos`).

> Atenção: a migration foi aplicada na homologação em 17/12/2026, mas as rotas abaixo foram testadas só em um banco local de teste (na homologação os testes de API não rodaram).

### GET /cargos

- Perfis: todo o time (atendente, gestor e token da conta). Cliente recebe `403`.
- Parâmetros: nenhum.
- Requisição: `curl $BASE/cargos -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  { "dados": [
    { "id": "0b1f0c52-0000-4000-8000-0000000000c1", "nome": "Project Manager", "descricao": null, "ordem": 1, "atende_contatos": true, "atende_chamados": false },
    { "id": "0b1f0c52-0000-4000-8000-0000000000c2", "nome": "Auditoria", "descricao": null, "ordem": 2, "atende_contatos": true, "atende_chamados": false },
    { "id": "0b1f0c52-0000-4000-8000-0000000000c3", "nome": "TI", "descricao": null, "ordem": 3, "atende_contatos": true, "atende_chamados": false },
    { "id": "0b1f0c52-0000-4000-8000-0000000000c4", "nome": "Analista de CRM", "descricao": null, "ordem": 4, "atende_contatos": true, "atende_chamados": false },
    { "id": "0b1f0c52-0000-4000-8000-0000000000c5", "nome": "Encarregado", "descricao": null, "ordem": 5, "atende_contatos": false, "atende_chamados": true }
  ] }
  ```
- Só cargos ativos, por `ordem` e nome. Os cinco cargos são fixos em toda conta (o Encarregado entrou em 17/12/2026 com o nome Responsável e foi renomeado no mesmo dia). `atende_contatos` e `atende_chamados` dizem em qual canal quem tem o cargo responde ao cliente: Project Manager, Auditoria, TI e Analista de CRM só contatos; Encarregado só chamados. Os ids do exemplo são fictícios. **Não existe rota para criar, renomear ou apagar cargo**: `POST /cargos`, `PATCH` e `DELETE /cargos/{id}` respondem `404`.
- Erros: `401`, `403 sem_permissao`.

### PUT /equipe/{id}/cargos

- Perfis: só o Operador (papel `Dono`) ou o token da conta. O Colaborador recebe `403`.
- Parâmetros: `id` na rota, de uma pessoa **da equipe e ativa** da conta.
- Corpo: `cargo_ids`, a lista **inteira** de cargos da pessoa (1 a 100 ids, sem repetir). Troca a lista: remove os que não estão nela e acrescenta os que faltam.
- Requisição:
  ```
  curl -X PUT $BASE/equipe/3b7e0000-0000-4000-8000-000000000003/cargos -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
    -d '{ "cargo_ids": ["0b1f0c52-0000-4000-8000-0000000000c1", "0b1f0c52-0000-4000-8000-0000000000c3"] }'
  ```
- Resposta `200`:
  ```json
  { "id": "3b7e0000-0000-4000-8000-000000000003",
    "cargos": [{ "id": "0b1f0c52-0000-4000-8000-0000000000c1", "nome": "Project Manager" }, { "id": "0b1f0c52-0000-4000-8000-0000000000c3", "nome": "TI" }] }
  ```
- Erros: `400 validacao` (campo `cargo_ids`: não é lista de ids, vazia ("Escolha pelo menos um cargo."), ou com cargo que não existe, está inativo ou é de outra conta), `403 sem_permissao` (quem chama não é o Operador), `404 nao_encontrado` (a pessoa não existe, é de outra conta, é cliente ou está inativa).

### GET /empresas-clientes/{id}/atendentes

- Perfis: permissão `clientes.ver` (e token da conta). Cliente recebe `403`.
- Parâmetros: `id` da empresa cliente, na rota.
- Requisição: `curl $BASE/empresas-clientes/<id>/atendentes -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  { "dados": [{ "id": "…", "nome": "Ana Atendente", "email": "ana@exemplo.com", "cargos": [{ "id": "…", "nome": "Project Manager" }] }] }
  ```
- A carteira da empresa, por nome, com os cargos de cada pessoa. Vazia quando ninguém foi definido.
- Erros: `403 sem_permissao`, `404 nao_encontrado` (empresa inexistente ou de outra conta).

### PUT /empresas-clientes/{id}/atendentes

- Perfis: só o Operador (papel `Dono`) ou o token da conta. O Colaborador recebe `403`.
- Parâmetros: `id` da empresa cliente, na rota.
- Corpo: `usuario_ids`, a lista **inteira** da carteira (0 a 100 ids, sem repetir). Lista vazia limpa a carteira. Só pessoas da equipe e ativas.
- Requisição:
  ```
  curl -X PUT $BASE/empresas-clientes/<id>/atendentes -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
    -d '{ "usuario_ids": ["3b7e0000-0000-4000-8000-000000000003"] }'
  ```
- Resposta `200`: `{ "dados": [ … ] }`, a carteira nova, no mesmo formato do `GET`.
- Erros: `400 validacao` (campo `usuario_ids`: não é lista de ids, ou com pessoa inexistente, de outra conta, cliente ou inativa: "Escolha só pessoas ativas da equipe."), `403 sem_permissao`, `404 nao_encontrado` (empresa).

> Atenção: quem sai da equipe (desativado, desvinculado ou que virou cliente) perde os cargos e sai de todas as carteiras, por gatilho no banco, na mesma transação.

> Atenção: `POST` e `PATCH /admin/equipe` (pessoa criada ou alterada pela equipe do SSO) não pedem nem definem cargo. Use `PUT /equipe/{id}/cargos`.


## Contatos

Desde 18/12/2026 o servidor tem estas rotas (`servidor/rotas/contatos.js`, registradas em `servidor/index.js`). As regras puras ficam em `compartilhado/contatos.js` e `compartilhado/anexosContato.js`; o banco, na migration `20261222000100_contatos.sql` (veja `docs/modelo-de-dados.md`, seção "Contatos"). A demonstração tem as mesmas rotas em memória (`web/src/demo/rotasContatos.js`): ao mudar uma, confira a outra. O back-end antigo de Contatos está guardado na branch `guardado/contatos-pm` e não foi usado. Decisões: `docs/decisoes/0021-quem-responde-contatos-e-chamados.md` e `docs/decisoes/0023-atendimento-de-contatos.md` (quem responde, transfere e abre contato; anexos). Desenho: `docs/designs/contatos-atendimento.md`.

> Atenção: a migration `20261222000100_contatos.sql` **foi aplicada na homologação em 18/12/2026**, por ordem do usuário. Produção não existe. Os testes de integração (`tests/api/contatos.test.mjs`) e o pgTAP (`13_contatos.test.sql`) estão escritos; este documento não registra rodada deles. > A confirmar: o resultado.

Contato é a conversa leve do dia a dia entre o cliente e o time; o chamado é o suporte com nível e prazo. Na API as mensagens se chamam `tramites`; nas telas, "mensagens". O assunto não muda quem atende: define a prioridade (a ordem da lista de assuntos) e serve de filtro.

**A conversa é gravada na hora**, a cada mensagem, e nunca muda. Encerrar só troca a situação: a conversa inteira continua no banco e a API não apaga contato, mensagem nem arquivo. A única coluna de mensagem que muda é `avisado_email`, gravada depois do envio do e-mail.

Regras de quem pode o quê (o servidor confere, e o banco confere de novo nos gatilhos):

- **Cliente**: só vê e escreve nos contatos dele. Contato de outro cliente responde `404`, nunca revela que existe. Cliente só abre contato com ele mesmo.
- **Time**: vê a lista inteira da conta (a lista não filtra por carteira). Quem pode responder está em "Time responde".
- **Token da conta**: tratado como Operador (`c.sistema`). As mensagens dele ficam sem autor e aparecem como "Equipe".
- **Entrega**: o contato do cliente chega na **PM da carteira do cliente** (`tickets.entregar_contatos`, no banco, na mesma transação da criação). Com duas PMs, vai para a que tem menos contatos abertos; no empate, vale a ordem em que entraram na carteira. Cliente sem PM: o contato fica sem responsável, o objeto traz `sem_pm: true` e todos os Operadores recebem o aviso `contato_sem_pm`. Quando uma PM entra na carteira do cliente (`carteira_clientes`) ou quando uma pessoa da carteira ganha o cargo Project Manager, gatilhos do banco entregam os contatos que esperavam, com o aviso "<Nome curto> entrou na conversa" e a notificação `contato_atribuido`. Se a PM sai da equipe, os contatos abertos dela voltam para a PM do cliente do mesmo jeito.
- **Cuida do cliente**: a PM da carteira do cliente e o **Operador** (em qualquer cliente, mesmo sem cargo de contatos). Eles respondem, transferem, encerram, reabrem e abrem contato novo. Desde 18/12/2026 (decisão `docs/decisoes/0023-atendimento-de-contatos.md`, que altera a parte de contatos da 0021: antes só a PM transferia e o Operador não).
- **Time responde**: quem cuida do cliente (acima) ou quem tem cargo de contatos (`responde.contatos` em `GET /me`) **e** recebeu o atendimento por transferência (é o responsável atual). Quem não cuida do cliente e não é o responsável recebe `403 sem_permissao`, com a mensagem certa: sem cargo de contatos, "Seu cargo não responde contatos."; contato sem responsável por falta de PM na carteira, "Este cliente ainda não tem PM: o Operador responde ou põe uma na carteira dele."; nos outros casos, "A resposta é liberada quando a PM do cliente ou o Operador transferir o atendimento para você." A PM do cliente continua respondendo depois de transferir.
- **Responder não muda o responsável.** Só a transferência (`PATCH /contatos/{id}`) troca quem é o responsável.
- **Transfere**: a PM do cliente do contato e o Operador. Outra PM (de outro cliente) e o próprio responsável, quando não cuidam do cliente, recebem `403` ("Só a PM do cliente ou o Operador transfere este atendimento.").
- **Abre contato novo**: a PM do cliente (só para os clientes da carteira dela) e o Operador (qualquer cliente). Os outros, mesmo com cargo de contatos, recebem `403` ("Só a PM do cliente ou o Operador abre um contato com ele."); sem cargo e sem ser o Operador: "Seu cargo não responde contatos.".
- **Encerrar** (nas telas "Encerrar atendimento") e **reabrir**: só o time que pode responder; o cliente recebe `403` ("Só a equipe encerra e reabre atendimentos."). As rotas e o valor `resolvido` do `status` não mudaram de nome; nas telas a situação é "Encerrado".
- **Administra** a lista de assuntos: só o Operador (e o token da conta). Os outros recebem `403` ("Só o Operador edita os assuntos."). Antes do servidor, o contrato dizia "quem tem alguma permissão de administração"; como só o Operador tem as chaves `admin.*`, o efeito é o mesmo, mas a conferência é pelo papel.

> Atenção: quem recebe uma transferência precisa ter cargo de contatos (`GET /contatos/responsaveis`). O Operador sem cargo não aparece na lista, então não recebe transferência (`400 validacao` em `responsavel_id`); ele só fica com o contato que abre, ou o que a entrega lhe der pelo banco.

Objeto contato: `{ "id", "numero", "origem" ("cliente" ou "time"), "status", "assunto": { "id", "nome", "prioridade", "ordem" }, "cliente": { "id", "nome", "email", "empresa" }, "responsavel": { "id", "nome" } ou null, "mensagem" (a primeira), "tramites_qtd", "criado_em", "resolvido_em", "ultimo_tramite_em", "respondido" (alguém do time já escreveu), "pode_responder", "pode_designar", "sem_pm", "pms" }`. `status`: `novo` (o cliente abriu e ninguém do time escreveu), `aguardando_time`, `aguardando_cliente` ou `resolvido` (nas telas, "Encerrado"). `prioridade` do assunto: `urgente`, `alta`, `normal` ou `baixa`. `mensagem` é o texto da primeira mensagem; se ela só tem arquivo, é o nome do primeiro arquivo; sem mensagem, `null`. `pode_designar` é verdadeiro para a PM do cliente do contato e para o Operador. `pode_responder` é verdadeiro para o cliente do contato, para quem cuida do cliente (PM e Operador) e para o responsável atual que tem cargo de contatos. `sem_pm` é verdadeiro quando o contato está sem responsável porque o cliente não tem PM na carteira. `pms` (**só para o time**; o cliente não recebe o campo) lista as PMs da carteira do cliente: `[{ "id", "nome" }]`, vazia quando o cliente não tem PM. Para o cliente, `assunto` traz só `id` e `nome` (sem prioridade nem ordem).

| Método e rota | Perfis | O que faz |
| --- | --- | --- |
| `GET /contatos/assuntos` | Cliente e time | Assuntos ativos, por `ordem`: `{ "dados": [{ "id", "nome", "prioridade", "pede_briefing", "ordem", "ativo" }] }`. O cliente recebe só `id`, `nome` e `pede_briefing`. Com `incluir_inativos=true`, só o Operador vê os desativados (para os outros o parâmetro é ignorado) |
| `POST /contatos/assuntos` | Operador | Cria assunto no fim da lista. Corpo: `nome` (3 a 60 caracteres, sem repetir, sem diferenciar maiúsculas), `prioridade` (padrão `normal`), `pede_briefing` (padrão `false`). `201` com o assunto |
| `PATCH /contatos/assuntos/{id}` | Operador | Muda `nome`, `prioridade`, `pede_briefing` ou `ativo`. Assunto não se apaga: desativa-se. O reativado vai para o fim da lista. Corpo vazio: `400 validacao` ("Envie o que deve mudar."). Desativar o único ativo: `409 conflito` ("Deixe pelo menos um assunto ativo: sem assunto, o cliente não abre contato.") |
| `PUT /contatos/assuntos/ordem` | Operador | Corpo: `ids`, **todos** os assuntos ativos, uma vez cada, na nova ordem. A ordem é a prioridade. Resposta `{ "dados": [<assunto>] }` |
| `GET /contatos` | Cliente (só os dele) e time | Lista `{ "dados": [<contato>], "pagina", "por_pagina", "total" }`. Filtros: `situacao` (`abertos`, padrão, `resolvidos` ou `todos`), `busca` (até 100 caracteres, procura no número com `#`, nome do cliente, empresa e assunto), `assunto_id`, `origem` (`cliente` ou `time`), `responsavel_id` (um id ou `sem`). `ordenar`: `numero`, `nome`, `assunto`, `prioridade`, `criado_em`, `ultimo_tramite_em` ou `responsavel`, com `-` na frente para decrescente (padrão `-criado_em`). Sem responsável fica por último nas duas direções. Páginas: `pagina` (padrão 1) e `por_pagina` (padrão 25, máximo 100); as telas pedem 50 |
| `GET /contatos/resumo` | Time | `{ "em_aberto", "aguardando_time", "resolvidos_30d", "tempo_medio_resolucao_h" }`. `aguardando_time` conta `novo` e `aguardando_time`. A média, em horas inteiras, é `null` sem resolvidos nos últimos 30 dias. O cliente recebe `403` |
| `GET /contatos/responsaveis` | Time | `{ "dados": [{ "id", "nome", "cargos": ["TI"] }] }`: quem tem cargo de contatos, ativo, com os nomes dos cargos que atendem contatos, por nome |
| `GET /contatos/clientes` | Time | `{ "dados": [{ "id", "nome", "email", "empresa" }] }`: **só** os clientes ativos, de empresa ativa, com quem a pessoa pode abrir contato: os da carteira dela, se é PM, ou todos, se é o Operador. Quem não é PM nem Operador recebe lista vazia |
| `POST /contatos` | Cliente e time | Abre o contato (veja abaixo). `201` |
| `GET /contatos/{id}` | Cliente (só o dele) e time | `{ "contato": <contato>, "tramites": [...] }`, da mais antiga para a mais nova. **Abrir marca como lidos** os avisos do sino deste contato para quem abriu |
| `GET /contatos/{id}/anexos/{anexo_id}` | Cliente (só o dele) e time | `{ "url", "expira_em", "nome_arquivo" }`. O link é assinado e vale 5 minutos. Arquivo que não é do contato: `404` |
| `PATCH /contatos/{id}` | A PM do cliente do contato e o Operador | Corpo: `responsavel_id` (obrigatório, alguém de `GET /contatos/responsaveis`). Vazio ou `null`: `400 validacao` no campo `responsavel_id` ("Escolha quem fica com o atendimento."); pessoa sem cargo de contatos: `400 validacao` ("Escolha alguém da equipe que responde contatos."). Grava o aviso de sistema "transferiu" (ou "entrou", se o contato estava sem responsável) e a notificação `contato_atribuido` para quem recebe. Quem recebe passa a poder responder. Transferir para quem já é o responsável não grava nada. Os outros perfis recebem `403`. `409 transicao_invalida` se o contato está encerrado ("Atendimento encerrado. Reabra para transferir.") |
| `POST /contatos/{id}/tramites` | Cliente (o dele) e time que pode responder (veja as regras acima) | Corpo JSON: `corpo` (até 20.000 caracteres; obrigatório se não houver arquivo) e, só do time, `resolver` (`true` envia e encerra). Ou `multipart/form-data`, com os mesmos campos e até 5 campos `arquivo` (veja "Anexos da mensagem" abaixo). Senhas e chaves são mascaradas (a resposta traz `aviso`). Não muda o responsável. `201` com o objeto contato. `409 transicao_invalida` se o contato está encerrado (cliente: "Atendimento encerrado. Abra um novo contato para continuar."; time: "Atendimento encerrado. Reabra para continuar a conversa.") |
| `POST /contatos/{id}/resolver` | Time que pode responder | Encerra o atendimento (`status` `resolvido`, `resolvido_em` preenchido), grava o aviso "Atendimento encerrado" e avisa o cliente (`contato_resolvido`). `409 transicao_invalida` se já está encerrado ("O atendimento já está encerrado."). O cliente recebe `403` |
| `POST /contatos/{id}/reabrir` | Time que pode responder | Volta para `aguardando_time`, grava o aviso "Atendimento reaberto" e avisa o responsável e o cliente (`contato_reaberto`). Se quem atendia não responde mais contatos (e não é Operador), o atendimento volta para uma PM do cliente. `409 transicao_invalida` se já está em aberto ("O atendimento já está em aberto."). O cliente recebe `403` |

Abrir o contato (`POST /contatos`, JSON ou `multipart/form-data`):

- **Cliente**: `assunto_id` (assunto ativo). Se o assunto `pede_briefing`, `briefing` (mínimo de 10 caracteres, até 20.000) vira a primeira mensagem e podem vir `arquivo` (até 5; regras em "Anexos da mensagem"). O briefing continua obrigatório mesmo com arquivo. Se o assunto não pede briefing, o contato nasce sem mensagem e o texto e os arquivos enviados são ignorados. Status inicial: `novo`. O contato chega na PM do cliente (veja "Entrega").
- **Time** (só a PM do cliente e o Operador): `cliente_id` (da carteira da PM; qualquer um para o Operador), `assunto_id`, `mensagem` (obrigatória, mínimo de 10 caracteres, até 20.000), `responsavel_id` (opcional; o padrão é quem abre, e quem abre pode escolher outra pessoa da equipe que responde contatos, que já passa a poder responder), `avisar_email` (padrão `true`; só `false` desliga) e, se vier `multipart/form-data`, até 5 `arquivo`. Status inicial: `aguardando_cliente`. O cliente recebe o aviso `contato_mensagem_time` e, se `avisar_email` e o e-mail estiver ligado, um e-mail (veja "Avisos"). Quem não é a PM do cliente nem o Operador recebe `403` (veja "Abre contato novo").
- Resposta `201`: o objeto contato (com `aviso` se algum segredo foi mascarado).
- Erros de validação: `400 validacao` com `campo` `cliente_id` ("Escolha o cliente."; pessoa que não é cliente ativo de empresa ativa), `assunto_id` ("Escolha o assunto."), `briefing` ou `mensagem` ("Escreva o briefing / a mensagem (mínimo de 10 caracteres)."), `responsavel_id` e `arquivo`.

Anexos da mensagem (`POST /contatos/{id}/tramites` e `POST /contatos`, em `multipart/form-data`; regra única em `compartilhado/anexosContato.js`, usada pela tela, pelo servidor e pela demonstração):

- Campo `arquivo`, repetido, **até 5** por mensagem. Campo em branco (sem nome de arquivo) não conta. Mais de 5: `400 validacao` no campo `arquivo` ("Envie até 5 arquivos por mensagem.").
- Até **10 MB** cada. Se a conta aceita menos (`tamanho_max_anexo_mb`; padrão 20), vale o menor; nunca passa de 10 MB. Maior: `413 anexo_grande_demais` ("<nome> passa do limite de <N> MB.").
- Extensões aceitas: `png`, `jpg`, `jpeg`, `gif`, `webp`, `pdf`, `doc`, `docx`, `xls`, `xlsx`, `csv` e `txt`. Outra: `400 validacao` ("<nome> não é aceito. Envie imagem, PDF, Word, Excel, CSV e texto."). Arquivo vazio: `400 validacao` ("<nome> está vazio."). O tipo gravado sai da extensão, não do que o navegador declara.
- O servidor confere também o **conteúdo** (`conteudoConfere`, `compartilhado/arquivos.js`): se não bate com a extensão, `400 validacao` no campo `arquivo` ("O conteúdo de <nome> não confere com o tipo do arquivo ou não é aceito."). SVG, HTML e executáveis continuam fora da lista.
- A mensagem pode ser **só o arquivo**: em `POST /contatos/{id}/tramites`, `corpo` pode vir vazio se houver arquivo. Sem texto e sem arquivo: `400 validacao` no campo `corpo` ("Escreva a mensagem ou anexe um arquivo."). Na lista, a coluna `mensagem` de um contato que começou só com arquivo mostra o nome do primeiro arquivo.
- Confere todos antes de subir o primeiro. Os arquivos vão para o bucket privado `contatos-anexos` **antes** da transação que grava a mensagem; se a gravação falhar, o servidor os apaga do bucket. Quem não pode responder não grava arquivo nenhum.
- Storage fora do ar ou sem configuração: `502 erro_storage` (envio e link) ou `500 configuracao_ausente`.
- Cada anexo volta no trâmite como `{ "id", "nome_arquivo", "tamanho_bytes", "tipo_mime" }`. O endereço sai por `GET /contatos/{id}/anexos/{anexo_id}`.

Trâmite de mensagem: `{ "id", "tipo": "mensagem", "lado" ("cliente" ou "time"), "autor_id", "autor_nome", "corpo", "anexos": [{ "id", "nome_arquivo", "tamanho_bytes", "tipo_mime" }], "avisado_email", "criado_em" }`. `autor_nome` é "Equipe" quando a mensagem veio do token da conta. Aviso de sistema: `{ "id", "tipo": "sistema", "evento", "lado": null, "autor_id": null, "autor_nome": null, "corpo", "criado_em" }`, com `evento` `entrou` ("<Nome curto> entrou na conversa"), `transferiu` ("<Quem> transferiu o atendimento de <A> para <B>"), `resolvido` ("Atendimento encerrado") ou `reaberto` ("Atendimento reaberto"). O texto do aviso é montado na leitura (`textoDoAviso`), com o nome curto ("Felipe S."). (O aviso `saiu` deixou de ser gerado em 17/12/2026, porque o contato não fica mais sem responsável por escolha.)

Situação depois de cada mensagem: do time, `aguardando_cliente`; do cliente, `aguardando_time` (enquanto ninguém do time respondeu, o contato continua `novo`).

Avisos (sino e e-mail):

- **Sino** (`GET /notificacoes`, tipos `contato_*`): `contato_atribuido` (quem recebe o atendimento), `contato_mensagem_cliente` (o responsável, ou todos os Operadores se não há responsável), `contato_mensagem_time` (o cliente), `contato_sem_pm` (os Operadores, quando o contato do cliente chega e a empresa não tem PM), `contato_resolvido` e `contato_reaberto`. Quem fez a ação não é avisado. Enquanto a pessoa não leu um aviso do mesmo tipo no mesmo contato, não entra outro. Abrir o contato (`GET /contatos/{id}`) marca os avisos dele como lidos. Estes avisos **não** entram na fila de e-mails (não têm chamado).
- **E-mail ao cliente**: só quando o time escreve ou abre o contato, o contato tem `avisar_email`, o cliente está ativo e não tinha aviso por ler. Sai na hora, fora da fila, pelo provedor configurado (`EMAIL_PROVEDOR`); com o envio desligado nada é enviado e nada se acumula. O assunto é `<nome da conta>: <assunto do contato>` e o texto leva o link `<URL das telas>/entrar` para abrir Contatos. A mensagem já está gravada: se o e-mail falhar, nada se desfaz (o erro vai para o log). `avisado_email` do trâmite vira `true` quando sai. Não há resposta por e-mail em Contatos.

Exemplo: a PM do cliente responde com um arquivo (`POST /contatos/5b1e6a40-0000-4000-8000-0000000000c7/tramites`, `multipart/form-data`; dados fictícios):

```
corpo=Segue o relatório que combinamos.
arquivo=relatorio-mensal.pdf
```

```json
{
  "id": "5b1e6a40-0000-4000-8000-0000000000c7", "numero": 7, "origem": "cliente", "status": "aguardando_cliente",
  "assunto": { "id": "5b1e6a40-0000-4000-8000-0000000000a2", "nome": "Resultados e relatórios", "prioridade": "alta", "ordem": 2 },
  "cliente": { "id": "5b1e6a40-0000-4000-8000-0000000000b4", "nome": "Elisa Prado", "email": "elisa@example.com", "empresa": "Alfa Seguros" },
  "responsavel": { "id": "5b1e6a40-0000-4000-8000-0000000000e1", "nome": "Juliana Souza" },
  "mensagem": "Gostaria de entender a queda de agendamentos na última semana.", "tramites_qtd": 4,
  "criado_em": "2026-12-18T14:00:00.000Z", "resolvido_em": null, "ultimo_tramite_em": "2026-12-18T14:20:00.000Z", "respondido": true,
  "pode_responder": true, "pode_designar": true, "sem_pm": false,
  "pms": [{ "id": "5b1e6a40-0000-4000-8000-0000000000e1", "nome": "Juliana Souza" }]
}
```

Exemplo: transferir (`PATCH /contatos/5b1e6a40-0000-4000-8000-0000000000c7`, corpo `{ "responsavel_id": "5b1e6a40-0000-4000-8000-0000000000e2" }`) devolve o mesmo objeto, já com o novo `responsavel` e o aviso "transferiu" na conversa. Quem não é a PM do cliente nem o Operador recebe `403`:

```json
{ "erro": { "codigo": "sem_permissao", "mensagem": "Só a PM do cliente ou o Operador transfere este atendimento." } }
```

Erros (todos do mesmo formato da API): `400 validacao` (com `campo`: `nome`, `prioridade`, `pede_briefing`, `ativo`, `ids`, `ordenar`, `situacao`, `origem`, `assunto_id`, `responsavel_id`, `cliente_id`, `briefing`, `mensagem`, `corpo`, `arquivo`), `403 sem_permissao`, `404 nao_encontrado` (contato, assunto ou arquivo; também o contato de outro cliente), `409 conflito` (nome de assunto repetido: "Já existe um assunto com este nome."; desativar o único assunto ativo), `409 transicao_invalida`, `413 anexo_grande_demais`, `500 configuracao_ausente` e `502 erro_storage`. Não há código de erro novo em 18/12/2026.

> Divergência do planejado: o contrato de 18/12/2026 (escrito a partir da demonstração) dizia que a PM entrava no contato "na próxima leitura" e que "quem administra" editava os assuntos. No servidor, a entrega é feita pelo banco na hora (gatilhos) e só o Operador edita os assuntos.

> A confirmar: o servidor ainda não tem retenção para `contato_tramites` e `contato_anexos`, e um arquivo pode ficar órfão no bucket `contatos-anexos` se o servidor cair entre o envio e a gravação. O e-mail "avisado" só existe do time para o cliente.

> Divergência do planejado: o texto de 16/12/2026 dizia que Contatos seria substituído pelo chamado em trâmites. Não vale mais (17/12/2026): contato e chamado são dois canais, cada um com os seus responsáveis (decisão 0021).

## Usuário e categorias

### GET /me

- Perfis: todos.
- Parâmetros: nenhum.
- Requisição: `curl $BASE/me -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  {
    "conta": { "id": "…", "nome": "Grupo Exemplo", "razao_social": "GRUPO EXEMPLO LTDA", "cnpj": "11222333000181", "slug": "grupo-exemplo", "marca_logo_url": null, "marca_cor": null, "fuso_padrao": "America/Sao_Paulo" },
    "empresa_cliente": null,
    "perfil": "atendente",
    "papel": "Atendente",
    "permissoes_sistema": ["chamados.atender", "chat.atender", "clientes.ver"],
    "cargos": ["Encarregado"],
    "responde": { "contatos": false, "chamados": true },
    "status": "offline",
    "modulos": ["chamados", "kanban", "papeis", "equipe", "status", "politicas", "conta", "avaliacoes", "auditoria", "chat", "chatbots", "inicio", "relatorios", "artigos", "distribuicao", "acesso", "cargos", "contatos"],
    "usuario": { "id": "…", "nome": "Ana Atendente", "email": "ana@exemplo.com", "empresa_cliente_id": null },
    "permissoes": { "abrir_chamado": true, "ver_notas_internas": true, "assumir": true, "escalar": true, "mudar_prioridade": true, "configurar": false, "reabrir_e_confirmar": false }
  }
  ```
  - `conta.razao_social` e `conta.cnpj`: dados da Receita da empresa assinante (`null` quando a conta não tem CNPJ). `conta.nome` é o nome de usuário da empresa.
  - `empresa_cliente`: para quem é cliente, `{ "id", "nome", "razao_social", "cnpj" }` da empresa cliente dele; para os demais (equipe e token da conta), `null`.
  - `papel` e `permissoes_sistema`: papel do usuário e as chaves de permissão dele (as 18 de `docs/permissoes.md`). Para cliente, `papel` é `null` e a lista é vazia. Com token da conta, `papel` é `Sistema` e a lista traz todas as chaves.
  - `cargos`: os nomes dos cargos ativos da pessoa, por ordem (`[]` para cliente, para quem não tem cargo e para o token da conta). Desde 17/12/2026.
  - `responde`: o que a pessoa responde, pelo cargo: `{ "contatos": boolean, "chamados": boolean }`. Nenhum papel dispensa o cargo; o token da conta responde aos dois (`true`, `true`). Cliente recebe `false`, `false`. As telas de Chamados só usam `pode_responder` na caixa de escrever do detalhe (quem não tem o cargo só escreve nota interna, desde 18/12/2026); ainda **não** usam `responde.chamados` (veja `docs/telas.md`). Desde 17/12/2026.
  - `status`: `online`, `pausa` ou `offline` (status de atendimento; o token da conta fica `offline`).
  - `papel`: nome do papel no banco: `Dono` ou `Atendente`, só esses dois desde 18/12/2026 (decisão 0022). As telas mostram `Dono` como "Operador" e `Atendente` como "Colaborador". Os papéis `Administrador` (13/12/2026, decisão 0018), `Gestor`, `Supervisor` e os criados pela conta (18/12/2026) deixaram de existir.
  - `modulos`: módulos que o back-end já oferece. As telas escondem o que não está na lista. O módulo `acesso` (login autônomo: convites de equipe e de clientes, desvincular e transferência do Operador) entrou em 12/12/2026. O módulo `cargos` (cargos da equipe e carteira de clientes) entrou em 17/12/2026. O módulo `contatos` (rotas `/contatos`, veja a seção Contatos) entrou em 18/12/2026; as telas do time e do cliente só mostram Contatos quando ele está na lista. O objeto `permissoes` (`abrir_chamado` etc.) continua como antes.
  > A confirmar: a lista `MODULOS` (`servidor/rotas/fase1.js`) **não inclui `documentos`**. As telas de Meus documentos (menu do cliente, aba Documentos da ficha e Modelo de pastas) não dependem de módulo: o menu do cliente sempre mostra o item e as telas usam as chaves `documentos.*` e as `permissoes` devolvidas pela própria API de documentos. Não está decidido se o módulo deve entrar na lista, como `acesso` entrou.
  Com token da conta, `perfil` é `sistema` e `usuario` é `null`.
  - `permissoes.configurar` é `true` para quem tem `admin.estrutura`.
- Erros: `401`.

### GET /categorias

- Perfis: todos.
- Parâmetros: `incluir_inativas=true` (só com a permissão `admin.estrutura` e token da conta; para os outros é ignorado).
- Requisição: `curl $BASE/categorias -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  {
    "dados": [{
      "id": "…", "nome": "Relatórios", "descricao": null, "nivel_padrao": "N1", "fila_padrao_id": "…",
      "campos_extras_schema": [{ "chave": "modulo", "rotulo": "Módulo", "obrigatorio": false }],
      "artigos_sugeridos": [{ "titulo": "Como exportar um relatório", "url": "https://exemplo.com/ajuda/1" }],
      "ordem": 1, "ativa": true
    }],
    "mensagem_deflexao": "Isto resolveu seu problema?"
  }
  ```
- Erros: `401`.

> Divergência do planejado: `artigos_sugeridos` continua sendo só uma lista de links por categoria, e a `mensagem_deflexao` vem da conta. A busca de perguntas e respostas está em `GET /artigos` (seção "Base de conhecimento (FAQ) por produto"). Ainda não há métrica de deflexão por artigo.

## Chamados

### POST /tickets

- Perfis: cliente, atendente, gestor, sistema.
- Corpo:

| Campo | Obrigatório | Regra |
| --- | --- | --- |
| `categoria_id` | Não | Categoria ativa. Se vier, define nível, fila, campos extras e SLA. Se não vier, o chamado nasce no nível Básico (N1), na primeira fila ativa do nível, com o SLA do Básico, e quem cuida do cliente faz a triagem. Desde 17/12/2026 (antes era obrigatório) |
| `assunto` | Sim | 5 a 150 caracteres |
| `descricao` | Sim | 10 a 20000 caracteres |
| `prioridade` | Não | `baixa`, `normal`, `alta`, `urgente`. Padrão `normal`. Para cliente, só vale se a política `cliente.pode_definir_prioridade` da conta estiver ligada (padrão: desligada); senão é ignorada |
| `campos_extras` | Não | Objeto. Só chaves do `campos_extras_schema` da categoria; as obrigatórias precisam vir. Sem categoria, não há chaves permitidas: qualquer chave dá `400 validacao` ("Campo extra desconhecido") |
| `empresa_cliente_id` | Só time | Cliente usa a própria empresa. Time precisa informar |
| `expectativa_cliente_em` | Não | Data (`AAAA-MM-DD`) para a qual o cliente precisa da entrega. De hoje até 1 ano à frente, no fuso da conta. Não muda o SLA. Desde 17/12/2026 |

- Requisição (sem categoria, como as telas devem fazer):
  ```
  curl -X POST $BASE/tickets -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
    -d '{ "assunto": "Não consigo ver o relatório", "descricao": "Desde ontem o relatório semanal não aparece." }'
  ```
- Resposta `201`:
  ```json
  { "id": "…", "numero": 12, "status": "novo", "nivel": "N1", "prioridade": "normal",
    "fila": { "id": "…", "nome": "Básico" }, "responsavel": null, "sla_vence_em": "2026-12-03T16:00:00Z", "criado_em": "2026-12-01T12:00:00Z" }
  ```
- `responsavel` é `{ "id", "nome" }` quando a distribuição automática da conta já escolheu alguém, ou `null`.
- Efeitos: inicia o SLA, grava o evento `criado` e notifica o cliente que abriu (`chamado_aberto`). Se alguém que responde chamados (cargo Encarregado) está na carteira da empresa cliente, o chamado já nasce com essa pessoa como responsável, mesmo com a distribuição desligada (regra `carteira`). Senão, com a distribuição automática ligada e alguém apto na fila, nasce com responsável da fila (regra `fila`). Nos dois casos a API grava o evento `responsavel` e notifica só essa pessoa (`atribuido`). Se ninguém recebe, notifica os membros da fila que respondem chamados (`chamado_aberto`) ou, se nenhum membro da fila responde, todas as pessoas da conta com cargo de chamados. Só entre os que respondem chamados: quem não tem o cargo não é avisado. O status continua `novo`. O status continua `novo`. Veja "GET, PUT /admin/distribuicao e POST /admin/distribuicao/executar".
- Erros: `400 validacao` (campos, categoria, empresa; `expectativa_cliente_em` fora do formato, inexistente, anterior a hoje ou além de 1 ano, com `campo: "expectativa_cliente_em"`), `409 configuracao_incompleta` (sem política de SLA do nível).

> Divergência do planejado: por padrão o cliente não escolhe prioridade e todo chamado dele nasce `normal`. A conta pode liberar com a política `cliente.pode_definir_prioridade`.

### GET /tickets

- Perfis: cliente (só da própria empresa), atendente sem `chamados.ver_todos` (os atribuídos a ele; os sem responsável das filas de que é membro e das empresas da carteira dele; se tem cargo de chamados, também **todos** os chamados das empresas da carteira dele e os sem responsável em que nem a carteira do cliente nem a fila têm quem responda, senão o chamado ficaria parado sem ninguém ver; não vê chamado de outro atendente fora disso, mesmo da mesma fila), gestor (Operador) e sistema (todos). Veja `docs/permissoes.md`.
- Parâmetros (todos opcionais): `status`, `nivel` (N1, N2, N3), `prioridade`, `sla` (`no_prazo`, `alerta`, `vencido`), `fila_id`, `responsavel_id`, `atribuicao` (`sem_responsavel` ou `com_responsavel`), `empresa_cliente_id`, `numero` (número exato do chamado; aceita `123` ou `#123`), `cliente_id_externo` (`id_externo` de quem abriu o chamado), `empresa_id_externo` (`id_externo` da empresa cliente), `categoria_id`, `situacao` (`abertos`: tudo que não está Fechado, inclusive Resolvido; `fechados`: só Fechado), `criado_de` e `criado_ate` (data ISO 8601), `expectativa_de` e `expectativa_ate` (data `AAAA-MM-DD`; filtram por `expectativa_cliente_em`, com os dois extremos incluídos), `busca` (trecho do assunto ou número, com ou sem `#`), `ordenar` (aceita também `expectativa_cliente_em`), `pagina`, `por_pagina`.
- Requisição: `curl "$BASE/tickets?status=novo&sla=alerta&ordenar=-criado_em" -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [<objeto chamado>], "pagina": 1, "por_pagina": 25, "total": 1 }`
- Erros: `400 validacao` (filtro, data ou `ordenar` inválidos; `atribuicao` fora dos dois valores; `expectativa_de` ou `expectativa_ate` fora do formato `AAAA-MM-DD` (com `campo` igual ao nome do parâmetro); `numero` que não seja de 1 a 9 dígitos, com `#` opcional, com `campo` `numero`; `cliente_id_externo` ou `empresa_id_externo` vazios ou com mais de 200 caracteres).

Para a plataforma de origem localizar um chamado: `GET /tickets?numero=123`, `GET /tickets?cliente_id_externo=u-100` ou `GET /tickets?empresa_id_externo=emp-100`. Os filtros somam com os outros e respeitam a visibilidade: o cliente só acha os chamados da própria empresa, mesmo com o número de outra. Chame com o token da conta, a partir do servidor (nunca do navegador).

```bash
curl "$BASE/tickets?cliente_id_externo=u-100&situacao=abertos" -H "Authorization: Bearer $TOKEN_DA_CONTA"
```

> Se `status` e `situacao` vierem juntos, os dois filtros valem.

### GET /tickets/{id}

- Perfis: os mesmos da lista. Chamado que o perfil não vê responde 404.
- Parâmetros: `id` na rota.
- Requisição: `curl $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001 -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: o objeto chamado mais:
  - `mensagens`: `[{ "id", "tipo" ("publica" ou "nota_interna"), "corpo", "corpo_mascarado", "autor_id", "autor_nome", "autor_perfil", "origem", "criado_em" }]`. `origem` diz de onde veio a mensagem: `tela`, `api` ou `email` (resposta do cliente por e-mail). O time recebe também `autor_cargos`: os nomes dos cargos do autor (ex.: `["Project Manager"]`; lista vazia para quem não tem cargo, como o cliente). O cliente não recebe `autor_cargos`
  - `prorrogacoes`: `[{ "id", "vence_antes_em", "vence_depois_em", "justificativa", "autor_nome", "criado_em" }]`, da mais antiga para a mais nova. `autor_nome` é `null` quando o token da conta prorrogou. O cliente só recebe a lista se a conta deixa (`prorrogacao_visivel_cliente`, padrão ligado); senão o campo não vem
  - `anexos`: `[{ "id", "mensagem_id", "nome_arquivo", "tamanho_bytes", "tipo_mime", "criado_em" }]`
  - `eventos` (só para o time): `[{ "id", "tipo", "de", "para", "dados", "autor_id", "autor_nome", "criado_em" }]`. Na atribuição automática, `dados.regra` diz quem escolheu: `carteira` (quem tem cargo de chamados na carteira do cliente) ou `fila`. Os eventos antigos, gravados antes de 17/12/2026, podem ter `pm_da_carteira` ou `pm`
  - `responsavel.cargos` (só para o time): os nomes dos cargos do responsável, quando há responsável
  - `pode_responder` (só para o time): `true` quando quem consulta responde chamados: tem cargo de chamados (Encarregado), seja qual for o papel, ou é o token da conta. É o que a tela deve usar para mostrar ou esconder responder, assumir e resolver
  - `pode_designar` (só para o time): `true` quando o chamado está aberto (Novo, Em atendimento ou Aguardando cliente) e quem consulta pode escolher o responsável: Operador e token da conta (mesmo sem cargo) ou o atendente que tem cargo de chamados. O atendente sem o cargo recebe `false`
  - `designaveis` (só para o time): com `pode_designar` verdadeiro, as pessoas ativas da equipe com cargo de chamados, as da carteira da empresa primeiro e depois por nome: `[{ "id", "nome", "na_carteira": true, "cargos": ["Encarregado"] }]` (`cargos` são nomes). Sem `pode_designar`, lista vazia. Substitui o campo `carteira` (que existiu só entre 17/12/2026 e esta mudança, sem e-mail e com cargos como objetos)
- O cliente nunca recebe notas internas, nem os anexos delas, nem `eventos`, nem `pode_responder`, `pode_designar` e `designaveis`, nem `autor_cargos` e `responsavel.cargos`. Do cliente, só vê anexos ligados a mensagens e os que ele mesmo enviou e ainda não ligou.
- Erros: `404`.

> Divergência do planejado: o escopo mostra eventos no detalhe. A API só os devolve ao time. O cliente vê mensagens públicas e os anexos delas.

### GET /tickets/{id}/cliente

- Perfis: só o time (atendente, gestor, sistema). Cliente recebe `403`. Chamado que o perfil não vê responde `404`.
- Parâmetros: `id` na rota.
- Requisição: `curl $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/cliente -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  {
    "cliente": { "id": "…", "nome": "Maria Cliente", "email": "maria@exemplo.com.br", "ativo": true,
                 "criado_em": "2026-10-02T13:00:00Z", "ultimo_acesso_em": "2026-12-09T18:30:00Z" },
    "empresa": { "id": "…", "nome": "Empresa Exemplo", "ativa": true, "produtos": [{ "id": "…", "nome": "Terceirização Comercial" }] },
    "resumo": { "chamados": 7, "abertos": 2, "resolvidos": 5, "reabertos": 1, "chats": 3, "nota_media": 4.5, "avaliacoes": 4 },
    "chamados": [{ "id": "…", "numero": 9, "assunto": "Relatório não abre", "status": "fechado", "criado_em": "2026-11-20T12:00:00Z", "categoria": "Relatórios" }],
    "chats": [{ "id": "…", "numero": 4, "status": "encerrado", "criado_em": "2026-12-01T14:00:00Z", "atendente": "Ana Atendente", "nota": 5 }]
  }
  ```
- `cliente` é `null` quando o chamado foi aberto pelo time ou pela API. Nesse caso `chats` vem vazio e o `resumo` e a nota média contam a empresa inteira, não uma pessoa.
- `chamados`: até 10 chamados recentes da mesma pessoa (ou da empresa), sem repetir o atual. Respeitam a visibilidade de quem consulta (atendente sem `chamados.ver_todos` vê só o que a regra de `GET /tickets` permite). Os números do `resumo` são só contagens e não passam por esse filtro. `chats`: até 5 conversas recentes. `produtos` traz só produtos ativos.
- Erros: `403 sem_permissao` (cliente), `404`.

### PATCH /tickets/{id}

- Perfis: atendente, gestor, sistema. Cliente: `409 transicao_invalida` se enviar `status`; `403` nos demais casos. **Cargo de chamados** (desde 17/12/2026): o atendente (perfil `atendente`: papel sem permissão de administração) precisa de cargo de chamados em qualquer PATCH, senão `403 sem_permissao` ("Só quem tem o cargo Encarregado responde chamados."). Operador e token da conta mudam nível, prioridade, responsável e fecham o chamado sem o cargo; mas **mudar o status** para Em atendimento ou Aguardando cliente exige o cargo de qualquer um deles (token da conta passa).
- Corpo (todos opcionais, pode combinar):

| Campo | Regra |
| --- | --- |
| `status` | Só `em_atendimento` (de Novo), `aguardando_cliente` (de Em atendimento) ou `fechado` (de aberto ou Resolvido; exige `motivo` e a permissão `chamados.encerrar`, que o token da conta tem) |
| `nivel` | Escala o chamado. Exige `motivo`. Mesmas regras de `POST /tickets/{id}/escalar` |
| `prioridade` | Só ordena a fila; não muda o prazo. Quem quer mais prazo usa `POST /tickets/{id}/prorrogar` |
| `responsavel_id` | Alguém ativo da equipe **com cargo de chamados**, ou `null` para tirar. Quem não tem o cargo recebe `400` no campo `responsavel_id` ("Escolha alguém ativo da equipe com o cargo Encarregado."). O atendente só mexe se o chamado é dele, está sem responsável, ou é da fila ou da carteira do cliente (senão `403`: "Este chamado não é da sua fila nem da sua carteira de clientes."). Operador e token da conta atribuem a qualquer pessoa com cargo de chamados. A lista de quem pode ser escolhido vem em `designaveis`, em `GET /tickets/{id}`. O banco também confere (gatilho): se o chamado já tinha responsável sem o cargo, ele continua até alguém passar adiante |
| `motivo` | Até 2000 caracteres |

Campos que não estão na tabela são ignorados. Em especial, `expectativa_cliente_em` e as datas do SLA não mudam por aqui.

- Requisição: `curl -X PATCH $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001 -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "status": "aguardando_cliente" }'`
- Resposta `200`: objeto chamado. Passar para `aguardando_cliente` pausa o SLA e notifica o cliente. Fechar notifica o cliente (`fechado`).
- Erros: `400 validacao` (campo, `motivo` ausente, responsável sem cargo de chamados ou inválido, nível igual ao atual), `403 sem_permissao` (atendente sem cargo de chamados, fora da fila e da carteira, ou fechando sem a permissão `chamados.encerrar`), `404`, `409 transicao_invalida`, `409 configuracao_incompleta`.

Outras transições (resolver, confirmar, reabrir) têm rota própria. Veja `docs/ciclo-de-vida.md`.

### POST /tickets/{id}/assumir

- Perfis: atendente e gestor **com cargo de chamados** (Encarregado); quem não tem recebe `403 sem_permissao` ("Só quem tem o cargo Encarregado assume chamados."). Se o chamado tem outro responsável, o atendente assume só se for membro da fila do chamado ou estiver na carteira do cliente; se o chamado é dele ou está sem responsável, assume (desde que o veja). Token da conta não pode (precisa de usuário): `403`.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/assumir -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: objeto chamado, com o usuário como responsável. Se estava Novo, vai para Em atendimento.
- Erros: `403 sem_permissao`, `404`, `409 transicao_invalida` (chamado resolvido ou fechado).

### POST /tickets/{id}/escalar

- Perfis: atendente (com cargo de chamados), gestor, sistema. Operador e token da conta escalam sem o cargo; o atendente sem cargo recebe `403`.
- Corpo: `nivel` (`N1`, `N2` ou `N3`, obrigatório), `motivo` (obrigatório, até 2000).
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/escalar -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nivel": "N2", "motivo": "Depende de ajuste na integração" }'`
- Resposta `200`: objeto chamado.
- Efeitos: só em Novo ou Em atendimento. Vai para a primeira fila ativa do nível (ordem de nome), limpa o responsável, reinicia o SLA com o prazo do novo nível, grava uma nota interna com o motivo e o evento `nivel`. Se a conta ligou a distribuição automática (e `ao_escalar`), já entrega o chamado a alguém da nova fila (evento `responsavel`, regra `fila`, notificação `atribuido`). Se ninguém da nova fila pode receber (distribuição desligada, `ao_escalar` desligado ou ninguém apto) e há alguém com cargo de chamados na carteira do cliente, o chamado vai para essa pessoa (regra `carteira`). Só quando também não há ninguém, notifica os membros da fila que respondem chamados (`escalado`) ou, se nenhum responde, todas as pessoas da conta com cargo de chamados. O status não muda.
- Erros: `400 validacao` (sem motivo, mesmo nível), `404`, `409 transicao_invalida`, `409 configuracao_incompleta` (sem fila ativa do nível).

### POST /tickets/{id}/prorrogar

Desde 17/12/2026. Muda o prazo do chamado para uma data maior, guardando o prazo original e o motivo. Não confunda com `expectativa_cliente_em`, que é o desejo do cliente e não muda.

- Perfis: o **responsável** pelo chamado, o Operador (papel `Dono`) e o token da conta. Outro colaborador e o cliente recebem `403 sem_permissao`. Quem não vê o chamado recebe `404`.
- Corpo:

| Campo | Obrigatório | Regra |
| --- | --- | --- |
| `vence_em` | Sim | Data e hora ISO 8601. Precisa ser depois do prazo atual e de agora, e no máximo daqui a 1 ano |
| `justificativa` | Sim | 15 a 1000 caracteres. Senhas e chaves são mascaradas (a resposta traz `aviso`) |

- Requisição:
  ```
  curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/prorrogar -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
    -d '{ "vence_em": "2026-12-22T21:00:00Z", "justificativa": "O fornecedor pediu mais dois dias para liberar o acesso." }'
  ```
- Resposta `200`: objeto chamado, como o time vê (`sla.vence_em` é a data nova, `sla.vence_original_em` o prazo de antes e `sla.prorrogacoes` a contagem):
  ```json
  { "id": "6f1c0a52-0000-4000-8000-000000000001", "numero": 12, "status": "em_atendimento",
    "sla": { "vence_em": "2026-12-22T21:00:00Z", "pausado": false, "alerta": false, "vencido": false,
             "vence_original_em": "2026-12-03T16:00:00Z", "prorrogacoes": 1 } }
  ```
  (o objeto completo tem todos os campos de "Objeto chamado").
- Efeitos:
  - Grava `sla_vence_original_em` na primeira prorrogação (as seguintes não o trocam), soma 1 na contagem, guarda a mudança (prazo antes, prazo depois, justificativa e autor) e grava o evento `prazo_prorrogado`.
  - Refaz o alerta na janela entre agora e o prazo novo e zera a marca de alerta enviado: o alerta pode sair de novo.
  - **Prorrogar depois do vencimento mantém `sla.vencido` verdadeiro.** O atraso não some das listas (`GET /tickets?sla=vencido`) nem dos relatórios. Prorrogar antes do vencimento deixa `sla.vencido` falso. Com o chamado em Aguardando cliente (relógio pausado) e sem marca de vencido, também fica falso.
  - Funciona com o chamado em Aguardando cliente (o relógio está pausado). A pausa continua valendo sobre a data nova.
  - Se a conta deixa o cliente ver a prorrogação (`prorrogacao_visivel_cliente`, padrão ligado), notifica quem abriu o chamado (`prazo_prorrogado`), que também recebe e-mail: "Prazo de entrega alterado para <data>. Motivo: <justificativa>". Desligado, ninguém é avisado.
  - Escalar ou reabrir depois começa um prazo novo: limpa `vence_original_em`, mas a contagem `prorrogacoes` fica.
- Erros: `400 validacao` (`vence_em` ausente, inválido, anterior ao prazo atual ou a agora, ou além de 1 ano; `justificativa` ausente, com menos de 15 ou mais de 1000 caracteres), `403 sem_permissao`, `404`, `409 transicao_invalida` (chamado Resolvido ou Fechado: só se prorroga chamado aberto).

### POST /tickets/{id}/mensagens

- Perfis: cliente (só pública), atendente, gestor, sistema. **Resposta pública do time exige cargo de chamados** (Encarregado, seja qual for o papel; token da conta responde): sem o cargo, `403 sem_permissao`. Nota interna: qualquer pessoa do time escreve.
- Corpo: `corpo` (obrigatório, 1 a 20000), `tipo` (`publica` padrão, ou `nota_interna`; só time), `aguardar_cliente` (booleano; só resposta pública do time), `anexo_ids` (lista de até 10 ids de anexos já enviados).
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/mensagens -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "corpo": "Pode me enviar uma captura de tela?", "aguardar_cliente": true }'`
- Resposta `201`: `{ "mensagem": { "id", "tipo", "corpo", "corpo_mascarado", "autor_id", "origem", "criado_em" }, "status_ticket": "aguardando_cliente" }`. `origem` é `tela` (usuário) ou `api` (token da conta)
- Efeitos:
  - Cliente respondendo em Aguardando cliente: volta a Em atendimento e o SLA retoma. Notifica responsável (ou fila): `mensagem_cliente`.
  - Time, resposta pública: grava `primeira_resposta_em` (só com usuário), passa Novo para Em atendimento e notifica o cliente (`mensagem_publica`). Com `aguardar_cliente` o chamado vai para Aguardando cliente, o SLA pausa e o cliente recebe `aguardando_cliente`.
  - Nota interna não notifica ninguém e não muda status.
- Erros: `400 validacao` (campos, `anexo_ids` inválidos ou já usados), `403 sem_permissao` (cliente com nota interna; time sem cargo de chamados em resposta pública), `404`, `409 transicao_invalida` (chamado fechado; cliente em chamado resolvido; `aguardar_cliente` fora de Em atendimento). O banco repete a regra: o gatilho `ticket_mensagens_cargo` recusa (`23514`) resposta pública de autor da equipe sem o cargo.

### POST /tickets/{id}/anexos

- Perfis: cliente, atendente, gestor, sistema (quem vê o chamado).
- Corpo: `multipart/form-data`, campo `arquivo` (de 1 a 10 arquivos).
- Limites: tamanho máximo por arquivo em `tamanho_max_anexo_mb` da conta (padrão 20 MB). Aceitos: imagens (png, jpeg, gif, webp, bmp, heic, heif, avif), vídeos (mp4, mov, webm, mkv, avi), PDF, texto e CSV, documentos Office (`.doc`, `.xls`, `.ppt`, `openxmlformats`) e OpenDocument. Extensões bloqueadas: exe, bat, cmd, com, msi, scr, dll, ps1, vbs, js, jar, sh, apk, app, reg, lnk. Também são sempre recusados SVG, HTML e extensões de página (html, htm, xhtml, shtml, svg, svgz, xml, xsl, mht, mhtml, hta).
- Conferência do conteúdo: o tipo informado pelo navegador pode ser falso. Por isso a API lê os primeiros 512 bytes e confere a assinatura do arquivo com o tipo declarado (`conteudoConfere`, em `compartilhado/arquivos.js`). Texto e CSV não podem ter marcação HTML nem bytes nulos. Arquivo cujo conteúdo não bate com o tipo é recusado.
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/anexos -H "Authorization: Bearer $TOKEN" -F "arquivo=@captura.png"`
- Resposta `201`: `{ "dados": [{ "id": "…", "nome_arquivo": "captura.png", "tamanho_bytes": 20480, "tipo_mime": "image/png", "criado_em": "…" }] }`
- O anexo fica solto até ser ligado a uma mensagem com `anexo_ids` em `POST /tickets/{id}/mensagens`. Só quem enviou liga o anexo.
- Erros: `400 validacao` (sem arquivo, mais de 10, tipo não aceito, conteúdo que não confere com o tipo), `404`, `409 transicao_invalida` (chamado fechado), `413 anexo_grande_demais`, `502 erro_storage`.

> Divergência do planejado: o escopo previa o arquivo junto da mensagem. O envio é separado e depois ligado por `anexo_ids`.

### GET /anexos/{id}

- Perfis: quem pode ver o chamado. Cliente não acessa anexo de nota interna nem anexo solto de outra pessoa.
- Requisição: `curl $BASE/anexos/9a2b3c4d-0000-4000-8000-000000000009 -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "url": "<TICKETS_URL_PUBLICA>/storage/v1/object/sign/ticket-anexos/…?token=<assinatura>", "expira_em": "2026-12-01T12:05:00.000Z", "nome_arquivo": "captura.png" }`. A URL vale 5 minutos e força o download (parâmetro `download=` com o nome do arquivo), para o navegador não abrir o arquivo como página.
- Erros: `404`, `502 erro_storage`.

### POST /tickets/{id}/resolver

- Perfis: atendente, gestor e sistema, todos com cargo de chamados (token da conta passa). Sem o cargo: `403 sem_permissao`.
- Corpo: `mensagem` (obrigatório, 1 a 20000): solução, gravada como mensagem pública.
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/resolver -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "mensagem": "Relatório liberado. Pode conferir?" }'`
- Resposta `200`: objeto chamado com `status: "resolvido"` e `resolvido_em`. Notifica o cliente (`resolvido`).
- Erros: `400 validacao`, `403 sem_permissao` (sem cargo de chamados), `404`, `409 transicao_invalida` (só de Em atendimento).

### POST /tickets/{id}/confirmar

- Perfis: cliente.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/confirmar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: objeto chamado com `status: "fechado"` e `motivo_fechamento: "confirmado_pelo_cliente"`. Notifica responsável ou fila (`confirmado`).
- Erros: `403 sem_permissao`, `404`, `409 transicao_invalida` (só de Resolvido).

### POST /tickets/{id}/reabrir

- Perfis: cliente.
- Corpo: `motivo` (obrigatório, 1 a 5000): gravado como mensagem pública.
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/reabrir -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "motivo": "O erro voltou hoje de manhã." }'`
- Resposta `200`: objeto chamado em `em_atendimento`, com `reaberto_qtd` +1. O SLA reinicia. Notifica responsável ou fila (`reaberto`).
- Efeitos de política: com `reabertura.permitida` desligada, responde `409 reabertura_desativada`. Com `geral.remover_avaliacao_ao_reabrir` ligada (padrão), a avaliação do chamado é apagada.
- Erros: `400 validacao`, `403`, `404`, `409 transicao_invalida` (só de Resolvido), `409 reabertura_desativada`, `409 prazo_reabertura_expirado`.

> Divergência do planejado: a tabela inicial previa reabertura por atendente e gestor. No código só o cliente reabre.

## Notificações

A API lista as notificações da plataforma. Parte dos tipos também vai por e-mail, enviado em segundo plano (veja `docs/arquitetura.md`, seção E-mails).

### GET /notificacoes

- Perfis: cliente, atendente, gestor. Token da conta: `403`.
- Parâmetros: `lida` (`true` ou `false`), `pagina`, `por_pagina`. Mais recentes primeiro.
- Requisição: `curl "$BASE/notificacoes?lida=false" -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  { "dados": [{ "id": "…", "tipo": "mensagem_publica", "lida": false, "ticket_id": "…", "ticket_numero": 12, "ticket_assunto": "Não consigo ver o relatório",
                "empresa_cliente_id": null, "empresa_nome": null, "contato_id": null, "contato_numero": null, "contato_assunto": null, "criado_em": "…" }],
    "pagina": 1, "por_pagina": 25, "total": 1 }
  ```
- Tipos de Contatos (desde 18/12/2026): `contato_atribuido`, `contato_mensagem_cliente`, `contato_mensagem_time`, `contato_sem_pm`, `contato_resolvido` e `contato_reaberto`. Vêm **sem chamado** e com `contato_id`, `contato_numero` e `contato_assunto` preenchidos (a tela abre a conversa pelo `contato_id`). Não vão por e-mail. Quando e para quem cada um é gravado está na seção Contatos, em "Avisos".
- Tipos gravados pela API: `chamado_aberto`, `mensagem_cliente`, `mensagem_publica`, `aguardando_cliente`, `atribuido`, `escalado`, `resolvido`, `confirmado`, `reaberto`, `fechado`, `prazo_prorrogado` (para quem abriu o chamado, quando a conta deixa o cliente ver a prorrogação; vai também por e-mail) e `email_recusado` (para o responsável ou a fila: um e-mail de resposta foi recusado por remetente desconhecido ou não confirmado; não vai por e-mail). O job de SLA grava `sla_alerta`, `sla_vencido`, `lembrete_resposta` e `fechado_automaticamente`. Quem fez a ação não é notificado.
- Tipos do CNPJ, só para o Operador (Dono) ativo da conta: `cnpj_irregular_cliente` ("Cliente com CNPJ irregular na Receita": a rotina de preenchimento achou situação irregular num CNPJ que o cliente informou, em dados antigos) e `cnpj_informado_cliente` ("CNPJ informado pelo cliente, confira"). Este último **deixou de ser gerado** com o fim do código de cliente (decisão 0018); notificações antigas continuam sendo listadas. Vêm **sem chamado** (`ticket_id`, `ticket_numero` e `ticket_assunto` são `null`) e com `empresa_cliente_id` e `empresa_nome`. Não geram e-mail: a fila de e-mails só enfileira notificação com chamado.
- Erros: `403 sem_permissao`.

### POST /notificacoes/{id}/lida

- Perfis: cliente, atendente, gestor (só as próprias).
- Requisição: `curl -X POST $BASE/notificacoes/3d4e5f60-0000-4000-8000-000000000003/lida -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "lida": true }`
- Erros: `403 sem_permissao`, `404`.

## Resposta por e-mail

Desde 17/12/2026 (decisão `docs/decisoes/0020-tramites-prazos-e-resposta-por-email.md`). O cliente responde o e-mail de aviso do chamado e a resposta vira mensagem pública. Vem **desligada**: sem `EMAIL_ENTRADA_PROVEDOR` e `EMAIL_ENTRADA_DOMINIO` a rota responde `404` e os e-mails saem sem endereço de resposta. Como ligar: `docs/como-rodar.md`, seção "Resposta por e-mail".

Como funciona:

1. O e-mail enviado ao cliente leva `Reply-To: chamado+<token>@<domínio de entrada>`. O token identifica a conta e o chamado. Só o cliente tem esse endereço; e-mail para o time sai sem ele.
2. O cliente responde. O provedor (Resend) recebe e chama `POST /webhooks/email`.
3. A API processa uma vez cada e-mail e grava o resultado em `emails_recebidos`.

O assunto dos e-mails do chamado é sempre `Chamado #<número>: <assunto do chamado>`, e todos saem com `Auto-Submitted: auto-generated`. Os e-mails do mesmo chamado para a mesma pessoa apontam para o primeiro (`In-Reply-To` e `References`).

### POST /webhooks/email

- Perfis: nenhum. Rota pública, chamada só pelo provedor de e-mail. Não usa token: a assinatura do aviso é a prova.
- Cabeçalhos: `svix-id`, `svix-timestamp` (segundos; tolerância de 5 minutos) e `svix-signature` (`v1,<base64>`), no padrão Svix. A assinatura é o HMAC-SHA256 de `<svix-id>.<svix-timestamp>.<corpo>` com `EMAIL_WEBHOOK_SEGREDO`.
- Corpo: o aviso `email.received` do provedor. Só estes campos importam: `data.email_id` (id do e-mail no provedor), `data.message_id`, `data.from`, `data.to`, `data.cc`, `data.subject` e `data.attachments`. O texto, os cabeçalhos e os anexos são lidos depois, pela API do provedor.
- Requisição (fictícia):
  ```
  curl -X POST $BASE/webhooks/email -H "Content-Type: application/json" \
    -H "svix-id: msg_exemplo" -H "svix-timestamp: 1797500000" -H "svix-signature: v1,<assinatura>" \
    -d '{ "type": "email.received", "data": { "email_id": "e1d0c5c2-0000-4000-8000-000000000001", "message_id": "<abc@mail.exemplo.com>",
          "from": "Maria Cliente <maria@exemplo.com.br>", "to": ["chamado+<token>@entrada.exemplo.com"], "subject": "Re: Chamado #12: Não consigo ver o relatório", "attachments": [] } }'
  ```
- Resposta `200`: `{ "status": "processado" }`, `{ "status": "ignorado", "motivo": "..." }` ou `{ "status": "recusado", "motivo": "..." }`. Os motivos estão na tabela abaixo.
- Erros: `401 nao_autenticado` (assinatura ausente, errada ou fora do prazo), `404 nao_encontrado` (entrada de e-mail desligada), `500 erro_interno` (falha ao processar: o provedor deve mandar de novo, e o reenvio continua de onde parou).

Ordem das conferências (a primeira que falhar decide):

1. Assinatura do webhook.
2. Token do endereço. A API refaz o token do chamado com o segredo do servidor e compara. Token ausente, desconhecido ou que não confere responde `{ "status": "recusado", "motivo": "token_invalido" }`, **só escreve no log do servidor** (`email_recusado token_invalido`) e não grava nada no banco: `emails_recebidos` exige `conta_id`, e esse e-mail não tem conta.
3. Cada e-mail é registrado uma vez (pelo id do provedor e pelo `Message-ID`). A cópia de um e-mail já tratado responde `ignorado` com `repetido`.
4. Remetente. Precisa ser cliente ativo da mesma empresa do chamado (não só quem abriu). O e-mail do remetente da conta e o de qualquer endereço do domínio de entrada são ignorados. Mais de 20 e-mails da mesma pessoa em 10 minutos também.
5. Conteúdo: se o provedor informar que o DMARC do remetente falhou, o e-mail é recusado. Resposta automática (`Auto-Submitted` diferente de `no`, `X-Autoreply`, `X-Autorespond` ou `Precedence` `bulk`, `junk`, `list` ou `auto_reply`) é ignorada. Fica só o que a pessoa escreveu agora, sem a conversa citada e sem assinatura; se não sobrar texto nem anexo, é ignorado.
6. Trâmite, com as mesmas regras da resposta pela tela.

| `status` | `motivo` | Significado |
| --- | --- | --- |
| `processado` | | Virou mensagem pública do chamado, com `origem: "email"` |
| `recusado` | `token_invalido` | Token que não aponta chamado. Só no log |
| `recusado` | `remetente_desconhecido` | Quem escreveu não é cliente ativo da empresa do chamado. Notifica o responsável (ou a fila) com `email_recusado` |
| `recusado` | `remetente_nao_confirmado` | O servidor de e-mail do remetente reportou DMARC com falha. Notifica como acima |
| `ignorado` | `repetido` | Cópia de um e-mail já tratado |
| `ignorado` | `remetente_do_sistema` | O e-mail saiu do próprio sistema |
| `ignorado` | `resposta_automatica` | Aviso de férias, robô ou lista |
| `ignorado` | `sem_texto` | Só havia conversa anterior ou assinatura |
| `ignorado` | `limite_remetente` | Mais de 20 e-mails da mesma pessoa em 10 minutos |
| `ignorado` | `chamado_fechado` | Chamado Fechado, ou Resolvido fora do prazo de reabertura, ou com reabertura desligada na conta. Nada é gravado no chamado e a pessoa recebe um e-mail automático com o link das telas para abrir outro, no máximo um a cada 24 horas por chamado. Vale também para quem só manda anexo |
| `ignorado` | `outro_aviso` | O aviso não é `email.received` |

O que vira trâmite:

- O texto vira mensagem pública do autor (o cliente que escreveu), com `origem: "email"`, até 20000 caracteres. Senhas e chaves são mascaradas. Se só vieram anexos, o texto é "Enviou anexos por e-mail.".
- Chamado em Aguardando cliente volta a Em atendimento e o SLA retoma. Quem atende é notificado (`mensagem_cliente`).
- Chamado Resolvido, dentro do prazo de reabertura e com a reabertura permitida na conta, é **reaberto** (motivo "Resposta por e-mail"; o SLA recomeça). Quem responde "obrigado" também reabre.
- Anexos: valem as regras e os limites dos anexos da tela (tipo, conteúdo e `tamanho_max_anexo_mb`), até 10 por e-mail. Imagem embutida com menos de 20 KB (logotipo de assinatura) é descartada. O anexo que não passa **não barra** a resposta: o nome dele entra no fim do texto ("Anexos não aceitos: ...").

### GET /emails-recebidos

- Perfis: Operador (papel `Dono`) e token da conta. Os demais recebem `403 sem_permissao`.
- Parâmetros: `pagina`, `por_pagina`.
- Requisição: `curl $BASE/emails-recebidos -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: os e-mails `recusado` e `ignorado` dos últimos 30 dias, do mais novo ao mais antigo. Os processados não entram (viraram mensagem do chamado), nem o `token_invalido` (só no log).
  ```json
  { "dados": [{ "id": "…", "de": "estranho@exemplo.com", "assunto": "Re: Chamado #12: Não consigo ver o relatório",
                "status": "recusado", "motivo": "remetente_desconhecido",
                "motivo_texto": "Quem escreveu não é cliente ativo da empresa deste chamado.",
                "recebido_em": "2026-12-17T14:00:00.000Z",
                "ticket": { "id": "6f1c0a52-0000-4000-8000-000000000001", "numero": 12, "assunto": "Não consigo ver o relatório" } }],
    "pagina": 1, "por_pagina": 25, "total": 1 }
  ```
- Erros: `403 sem_permissao`.
- Retenção: o banco apaga os registros com mais de 90 dias.

## Sincronização com a plataforma de origem

`POST` só com o token da conta. Aceitam um objeto ou `{ "dados": [ ... ] }` com 1 a 500 itens. Criam ou atualizam pelo `id_externo`.

### POST /empresas-clientes

- Perfis: sistema.
- Corpo, por item: `id_externo` (obrigatório), `nome` (obrigatório), `ativa` (padrão `true`), `cnpj` (opcional) e `produtos` (opcional: lista de códigos de produto, o `id_externo` de `POST /produtos`).
  - `produtos` enviado **substitui** a lista de produtos da empresa (`[]` tira todos). `produtos` omitido **mantém** a lista que já existe.
  - Os produtos definem quais perguntas do FAQ os clientes da empresa veem.
  - `cnpj` enviado é gravado com `cnpj_origem = integracao`. Omitido (ou vazio), **mantém** o CNPJ que a empresa já tem. A API só confere os dígitos e a unicidade na conta; **não consulta a Receita no lote**. Quando o CNPJ é novo ou muda, `dados_receita_em` fica nulo e a rotina de preenchimento completa os dados depois.
  - O `nome` enviado continua sobrescrevendo o nome a cada envio. A razão social, quando existe, fica em `razao_social`.
- Requisição: `curl -X POST $BASE/empresas-clientes -H "Authorization: Bearer $TOKEN_CONTA" -H "Content-Type: application/json" -d '{ "dados": [{ "id_externo": "emp-001", "nome": "Empresa Exemplo", "cnpj": "11.222.333/0001-81", "produtos": ["terceirizacao"] }] }'`
- Resposta `200`: `{ "dados": [{ "id": "…", "id_externo": "emp-001", "nome": "Empresa Exemplo", "ativa": true, "cnpj": "11222333000181", "produtos": ["terceirizacao"] }] }`. `produtos` traz os códigos (`id_externo`) dos produtos da empresa. `cnpj` é `null` em empresa sem CNPJ.
- CNPJ inválido ou repetido **recusa o lote inteiro** (nada é gravado) e o `campo` do erro traz a posição do item, no formato `dados[3].cnpj`. Os erros de `nome` e `id_externo` continuam sem posição.
- Erros: `400 validacao` (inclui `produtos` que não é lista de textos), `400 cnpj_invalido` (`campo: "dados[N].cnpj"`), `400 produto_nao_encontrado` (código de produto não cadastrado), `403 sem_permissao`, `409 cnpj_ja_cadastrado` (`campo: "dados[N].cnpj"`: CNPJ repetido no lote ou já usado por outra empresa cliente da conta).

### GET /empresas-clientes

- Perfis: atendente, gestor, sistema.
- Parâmetros: nenhum. Lista todas as empresas da conta, ordenadas por nome (sem paginação).
- Requisição: `curl $BASE/empresas-clientes -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id": "…", "id_externo": "emp-001", "nome": "Empresa Exemplo", "ativa": true, "cnpj": "11222333000181", "situacao_cadastral": "ATIVA", "produtos": ["terceirizacao"] }] }`. `produtos` traz os códigos dos produtos da empresa (lista vazia se não tem nenhum). `cnpj` e `situacao_cadastral` são `null` quando a empresa não tem CNPJ ou ainda não tem dados da Receita. A ficha completa está em `GET /empresas-clientes/{id}`.
- Erros: `403 sem_permissao` (cliente).

> Divergência do planejado: rota não prevista no escopo. Criada para o filtro de empresa da fila de atendimento.

### POST /usuarios

- Perfis: sistema.
- Corpo, por item: `id_externo`, `nome`, `email`, `perfil` (`cliente`, `atendente`, `gestor`), `empresa_id_externo` (obrigatório para cliente; a empresa já precisa estar sincronizada), `ativo` (padrão `true`).
- E-mail: validado e gravado sem espaços e em minúsculas. Perfil: a plataforma de origem só define se a pessoa é cliente ou do time. Para quem já é do time, o perfil e o papel do Ticket são mantidos; cliente que passa a ser do time entra como atendente (Colaborador); quem vira cliente perde o papel e sai de todas as filas. O perfil `gestor` é aceito, mas cria Colaborador (a resposta traz perfil `atendente`; decisão 0022).
- Proteção do Operador (18/12/2026): item com `ativo: false` ou `perfil: "cliente"` para o Operador ativo da conta (mesmo `id_externo`) responde `409 dono_protegido`. Na sincronização em lote, esse erro recusa o **lote inteiro**. Sincronizar nome e e-mail do Operador continua valendo. Para desativar ou rebaixar o Operador, transfira o papel antes (`POST /equipe/transferir-dono`).
- Requisição: `curl -X POST $BASE/usuarios -H "Authorization: Bearer $TOKEN_CONTA" -H "Content-Type: application/json" -d '{ "id_externo": "u-100", "nome": "Maria Cliente", "email": "maria@exemplo.com", "perfil": "cliente", "empresa_id_externo": "emp-001" }'`
- Resposta `200`: `{ "dados": [{ "id": "…", "id_externo": "u-100", "nome": "Maria Cliente", "email": "maria@exemplo.com", "perfil": "cliente", "empresa_cliente_id": "…", "ativo": true }] }`
- Erros: `400 validacao` (inclui `email` inválido), `400 empresa_nao_sincronizada`, `403 sem_permissao`, `409 dono_protegido` (o item desativaria ou viraria cliente o Operador ativo).

### GET /usuarios/{id}/exportacao

- Perfis: permissão `admin.equipe` (e token da conta). LGPD, escopo seção 12.
- Parâmetros: `id` do usuário na rota.
- Requisição: `curl $BASE/usuarios/2b7e1c3a-0000-4000-8000-000000000002/exportacao -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  { "gerado_em": "2026-12-01T12:00:00.000Z",
    "usuario": { "id": "…", "id_externo": "u-100", "nome": "Maria Cliente", "email": "maria@exemplo.com", "perfil": "cliente", "ativo": true, "ultimo_acesso_em": null, "criado_em": "…", "empresa_cliente": "Empresa Exemplo" },
    "chamados_abertos": [{ "id": "…", "numero": 12, "assunto": "…", "descricao": "…", "status": "novo", "campos_extras": {}, "criado_em": "…", "fechado_em": null }],
    "mensagens_escritas": [{ "id": "…", "chamado": 12, "tipo": "publica", "corpo": "…", "criado_em": "…" }],
    "anexos_enviados": [{ "id": "…", "chamado": 12, "nome_arquivo": "captura.png", "tamanho_bytes": 20480, "tipo_mime": "image/png", "criado_em": "…" }],
    "documentos_enviados": [{ "id": "…", "nome": "contrato.pdf", "pasta": "Contratos", "empresa_cliente": "Empresa Exemplo", "tamanho_bytes": 20480, "tipo_mime": "application/pdf", "origem": "sistema", "criado_em": "…", "lixeira_em": null }],
    "contatos_abertos": [{ "id": "…", "numero": 7, "assunto": "Resultados e relatórios", "origem": "cliente", "status": "aguardando_time", "criado_em": "…", "resolvido_em": null }],
    "contato_mensagens": [{ "id": "…", "contato": 7, "corpo": "…", "criado_em": "…" }],
    "contato_anexos": [{ "id": "…", "contato": 7, "nome_arquivo": "relatorio.pdf", "tamanho_bytes": 20480, "tipo_mime": "application/pdf", "criado_em": "…" }],
    "notificacoes": [{ "tipo": "mensagem_publica", "lida": false, "criado_em": "…" }],
    "emails": [{ "para": "maria@exemplo.com", "assunto": "…", "status": "enviado", "criado_em": "…", "enviado_em": "…" }],
    "emails_recebidos": [{ "de": "maria@exemplo.com", "assunto": "Re: Chamado #12: …", "status": "processado", "recebido_em": "…" }],
    "observacao": "Os arquivos anexados podem ser baixados pelo time em GET /anexos/{id} e, os de Contatos, em GET /contatos/{id}/anexos/{anexo_id}. Os documentos enviados pertencem à empresa cliente: o arquivo sai por GET /documentos/{id}/link e o pedido de exclusão é atendido pelo Operador com \"apagar de vez\"." }
  ```
- Erros: `403 sem_permissao`, `404`.

### POST /usuarios/{id}/anonimizar

- Perfis: permissão `admin.equipe` (e token da conta).
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/usuarios/2b7e1c3a-0000-4000-8000-000000000002/anonimizar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "nome": "Usuário anonimizado 2b7e1c3a", "email": "anonimizado+2b7e1c3a@anonimizado.invalid", "ativo": false, "observacao": "…" }`
- O que faz: troca nome, e-mail e `id_externo` e desativa o usuário. Troca também o destinatário (`para`) em `email_envios` e o remetente (`de`) em `emails_recebidos`. O texto das mensagens e dos chamados **não** muda, e os chamados continuam no histórico. O log registra só conta, usuário e quem pediu, sem dados pessoais.
- Proteção do Operador (18/12/2026): anonimizar o Operador ativo responde `409 dono_protegido`. Transfira o papel de Operador antes.
- Erros: `403 sem_permissao`, `404`, `409 transicao_invalida` (usuário já anonimizado), `409 dono_protegido` (o usuário é o Operador ativo).

> A confirmar: o texto das mensagens e dos chamados do usuário pode conter dados pessoais, e a anonimização não os remove. Falta decidir se isso basta para a LGPD.

### GET /usuarios

- Perfis: atendente, gestor, sistema.
- Parâmetros: `perfil`, `pagina`, `por_pagina`. Ordenado por nome.
- Requisição: `curl "$BASE/usuarios?perfil=atendente" -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id", "id_externo", "nome", "email", "perfil", "empresa_cliente_id", "ativo", "ultimo_acesso_em" }], "pagina": 1, "por_pagina": 25, "total": 1 }`
- Erros: `400 validacao`, `403 sem_permissao`.

> Divergência do planejado: `GET /usuarios` não estava no escopo. Foi criado para o time escolher o responsável.

## Configuração

Escrita só com a permissão `admin.estrutura` (e token da conta). Leitura: veja a coluna "Lê". Desativar é `PATCH` com `"ativa": false`. `DELETE` só existe onde indicado e responde `204`.

| Recurso | Lê | Campos (obrigatórios em negrito na criação) | DELETE |
| --- | --- | --- | --- |
| `/filas` | time | **nome**, **nivel**, ativa | Não |
| `/categorias` | todos (`GET` em "Usuário e categorias") | **nome**, descricao, **nivel_padrao**, **fila_padrao_id**, campos_extras_schema (lista), artigos_sugeridos (lista), ordem, ativa | Não |
| `/politicas-sla` | time | **nivel**, prioridade (ou `null`), **prazo_resolucao_min**, prazo_primeira_resposta_min, alerta_percentual, **calendario_id**, ativa | Não |
| `/calendarios` | `admin.estrutura` | **nome**, fuso (ex.: `America/Sao_Paulo`), padrao | Não |
| `/feriados` | `admin.estrutura` (filtro `calendario_id`) | **calendario_id**, **data** (AAAA-MM-DD), **descricao**, recorrente_anual | Sim |
| `/respostas-padrao` | time | **titulo**, **corpo**, categoria_id, ativa | Sim |

Cada recurso tem: `GET /recurso` (lista, `{ "dados": [...] }`), `POST /recurso` (`201`, devolve a linha), `PATCH /recurso/{id}` (`200`, devolve a linha; envie só o que muda) e, quando indicado, `DELETE /recurso/{id}`. Marcar um calendário como `padrao` desmarca o anterior.

- Requisição: `curl -X POST $BASE/feriados -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "calendario_id": "…", "data": "2026-12-24", "descricao": "Recesso", "recorrente_anual": false }'`
- Resposta `201`: `{ "id": "…", "conta_id": "…", "calendario_id": "…", "data": "2026-12-24", "descricao": "Recesso", "recorrente_anual": false, "criado_em": "…", "atualizado_em": "…" }`
- Erros: `400 validacao` (tipo ou valor inválido, nada para alterar), `400 referencia_invalida`, `403 sem_permissao`, `404`, `409 conflito`.

> Divergência do planejado: o escopo dizia CRUD para todos. Filas, categorias, políticas e calendários só desativam. Apagar quebraria o histórico de chamados.

> Divergência do planejado: respostas padrão só têm CRUD. Não há ainda inserção da resposta na mensagem.

### GET /filas/{id}/membros, POST /filas/{id}/membros, DELETE /filas/{id}/membros/{usuario_id}

- Perfis: GET time; POST e DELETE com `admin.estrutura` (e token da conta).
- Corpo do POST: `usuario_id` (alguém ativo da equipe: Colaborador ou Operador). Se já foi membro, reativa. Fora disso, `400` no campo `usuario_id` ("Membro precisa ser alguém ativo da equipe.").
- Requisição: `curl -X POST $BASE/filas/<fila_id>/membros -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "usuario_id": "…" }'`
- Respostas: GET `200 { "dados": [{ "id", "nome", "email", "perfil", "ativo" }] }`; POST `201 { "fila_id", "usuario_id", "ativo": true }`; DELETE `204`.
- Erros: `400 validacao`, `403 sem_permissao`, `404` (fila ou membro).

### GET /calendarios/{id}/turnos, POST /calendarios/{id}/turnos, DELETE /calendarios/{id}/turnos/{turno_id}

- Perfis: permissão `admin.estrutura` (e token da conta).
- Corpo do POST: `dia_semana` (0 domingo a 6 sábado), `inicio` e `fim` (`hh:mm`; `fim` depois de `inicio`).
- Requisição: `curl -X POST $BASE/calendarios/<id>/turnos -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "dia_semana": 6, "inicio": "09:00", "fim": "13:00" }'`
- Respostas: GET `200 { "dados": [{ "id", "dia_semana", "inicio", "fim" }] }`; POST `201 { "id", "dia_semana": 6, "inicio": "09:00", "fim": "13:00" }`; DELETE `204`.
- Erros: `400 validacao`, `403 sem_permissao`, `404`.

### GET /configuracoes

- Perfis: permissão `admin.estrutura` (e token da conta).
- Requisição: `curl $BASE/configuracoes -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dias_encerramento_auto": 5, "dias_reabertura": 7, "tamanho_max_anexo_mb": 20, "limite_requisicoes_min": 600, "mensagem_deflexao": null, "url_chamado_modelo": null, "bloquear_cnpj_irregular": false, "prorrogacao_visivel_cliente": true, "atualizado_em": "…" }`
- Erros: `403 sem_permissao`.

### PUT /configuracoes

- Perfis: permissão `admin.estrutura` (e token da conta).
- Corpo (envie só o que muda, ao menos um): `dias_encerramento_auto`, `dias_reabertura`, `tamanho_max_anexo_mb`, `limite_requisicoes_min` (inteiros positivos; o último é o limite de requisições por minuto da conta, padrão 600), `mensagem_deflexao` (1 a 1000 caracteres), `url_chamado_modelo` (URL http(s) com `{id}` no lugar do id do chamado, ou `null` para remover) e `bloquear_cnpj_irregular` (`true` ou `false`; padrão `false`). Ligado, a API recusa com `409 cnpj_irregular` criar ou editar empresa cliente com CNPJ irregular na Receita e convidar clientes para ela. Nunca bloqueia o cliente final aceitando o convite, o cadastro da empresa assinante no painel, "Atualizar da Receita" nem a rotina de preenchimento. `prorrogacao_visivel_cliente` (`true` ou `false`; padrão `true`, desde 17/12/2026): ligado, o cliente vê as prorrogações do prazo com o motivo e recebe e-mail; desligado, vê só a previsão nova em `sla.vence_em`. Valor que não seja booleano responde `400 validacao`.
- Requisição: `curl -X PUT $BASE/configuracoes -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "dias_reabertura": 10 }'`
- Resposta `200`: as configurações atualizadas, como no GET.
- Erros: `400 validacao`, `403 sem_permissao`.

## Papéis, equipe, políticas e avaliações

Sistema completo, fase 1 (decisão 0009). Código em `servidor/rotas/fase1.js`. A permissão exigida é uma das 18 chaves de `docs/permissoes.md`; o token da conta tem todas. Sem a permissão, `403 sem_permissao`. Exemplos com dados fictícios.

### PUT /me/status

- Perfis: time com usuário (Colaborador e Operador). Token da conta: `403`.
- Corpo: `status` (`online`, `pausa` ou `offline`) e `motivo` (só para `pausa`, até 60 caracteres; padrão "Pausa").
- Requisição: `curl -X PUT $BASE/me/status -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "status": "pausa", "motivo": "Almoço" }'`
- Resposta `200`: `{ "status": "pausa", "motivo": "Almoço" }`. Fecha a pausa aberta e, se o novo status é `pausa`, abre outra.
- Erros: `400 validacao`, `403 sem_permissao`.

### GET /equipe/status

- Perfis: time.
- Requisição: `curl $BASE/equipe/status -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id": "…", "nome": "Ana Atendente", "status": "online", "motivo_pausa": null, "filas": ["Básico"], "chats_ativos": 1, "chamados_abertos": 3 }], "fila_espera": 2 }`. Lista os usuários ativos que não são clientes. `chats_ativos` conta as conversas em atendimento de cada um; `fila_espera` conta as conversas na fila de espera da conta.
- Erros: `403 sem_permissao`.

### GET /equipe/{id}/atividade

- Perfis: time com usuário. Permissão `chamados.ver_todos` ou `chat.supervisionar` vê qualquer atendente; sem elas, o atendente vê só a própria atividade. Token da conta: `403`.
- Requisição: `curl $BASE/equipe/0b1f0c52-0000-4000-8000-000000000001/atividade -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  {
    "usuario": { "id": "…", "nome": "Ana Atendente", "email": "ana@exemplo.com", "status": "online", "papel": "Atendente" },
    "resumo": { "abertos": 4, "aguardando_cliente": 1, "vencidos": 0, "resolvidos_30d": 22, "tmr_horas": 18.4, "nota_media": 4.6, "chats_ativos": 1 },
    "chamados_abertos": [{ "id": "…", "numero": 41, "assunto": "Erro ao emitir nota", "status": "em_atendimento", "prioridade": "alta", "empresa": "Empresa Exemplo", "cliente": "Carla Cliente", "criado_em": "…",
      "sla": { "vence_em": "…", "vencido": false, "alerta": false, "pausado": false }, "ultimo_envio": { "texto": "Estamos verificando.", "em": "…" } }],
    "tratativas": [{ "ticket_id": "…", "numero": 41, "assunto": "Erro ao emitir nota", "cliente": "Carla Cliente", "texto": "Estamos verificando.", "em": "…" }],
    "chats": [{ "id": "…", "numero": 7, "cliente": "Carla Cliente", "status": "encerrado", "atendido_em": "…", "encerrado_em": "…" }]
  }
  ```
- `chamados_abertos`: até 200, do mais antigo para o mais novo (só Novo, Em atendimento e Aguardando cliente). `ultimo_envio` é a última mensagem pública do atendente no chamado (nota interna não entra). `tratativas`: últimas 30 mensagens públicas enviadas. `chats`: últimas 10 conversas. `resumo` olha os últimos 30 dias em `resolvidos_30d`, `tmr_horas` (horas corridas) e `nota_media`.
- Erros: `403 sem_permissao` (atendente sem permissão olhando outro, ou token da conta), `404` (id inexistente, de outra conta ou de cliente).

### GET /pausas

- Perfis: permissão `chat.supervisionar`.
- Requisição: `curl $BASE/pausas -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id": "…", "usuario_id": "…", "usuario_nome": "Ana Atendente", "motivo": "Almoço", "inicio": "…", "fim": null, "minutos": 42 }] }`. Últimas 200 pausas; `fim` nulo é pausa em andamento.
- Erros: `403 sem_permissao`.

### GET /admin/papeis e PUT /admin/papeis/{id}

Desde 18/12/2026 (decisão 0022) a conta tem só dois papéis: Dono (Operador) e Atendente (Colaborador). `POST /admin/papeis` e `DELETE /admin/papeis/{id}` saíram: respondem `404` (rota não encontrada). O banco também não deixa a API inserir nem apagar papel.

- Perfis: permissão `admin.equipe` (na prática, o Operador e o token da conta).
- `GET`: os dois papéis, o Dono primeiro, com `usuarios` (quantas pessoas têm o papel).
- Corpo do PUT: `permissoes` (lista de chaves válidas) e `descricao`, os dois opcionais. O nome não muda. As permissões do Colaborador valem para **todos** os colaboradores da conta.
- Regras do PUT: o Dono (Operador) mantém as 18 permissões (`409 conflito`, "O Operador mantém todas as permissões."). O Colaborador não pode receber nenhuma chave `admin.*` (`admin.equipe`, `admin.estrutura`, `admin.conta`, `admin.logs`): `400 validacao` no campo `permissoes` ("As permissões de administração são só do Operador."). O banco repete a regra (`papeis_gestao_so_do_operador`).
- Requisição: `curl -X PUT $BASE/admin/papeis/0b1f0c52-0000-4000-8000-000000000004 -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "permissoes": ["chamados.atender", "chat.atender", "clientes.ver", "relatorios.ver"] }'`
- Resposta: `GET` `200` com `{ "dados": [{ "id": "…", "nome": "Atendente", "descricao": "Colaborador: o cargo diz se responde contatos, chamados ou os dois.", "sistema": true, "permissoes": ["chamados.atender", "chat.atender", "clientes.ver"], "usuarios": 4 }] }`. `PUT` `200` com o papel.
- Erros: `400 validacao` (`permissoes` não é lista, tem chave inexistente, ou tem chave `admin.*` para o Colaborador), `403 sem_permissao`, `404` (papel), `409 conflito` (tirar permissão do Dono).

### GET, POST /admin/equipe e PATCH /admin/equipe/{id}

- Perfis: permissão `admin.equipe`.
- Corpo do POST: `nome` e `email` (obrigatórios), `papel_id` (opcional; sem ele, a pessoa entra como Colaborador), `filas` (lista de ids de fila), `id_externo` (o `sub` do SSO; se faltar, usa o e-mail). O PATCH aceita `ativo`, `papel_id` e `filas` (troca a lista inteira).
- E-mail do POST: validado e gravado sem espaços e em minúsculas (`400` no campo `email`). Nome vazio dá `400` no campo `nome`.
- Limite: ninguém troca o próprio papel (`403`). Como só existe o papel Colaborador para atribuir (o Dono não se atribui por aqui), o `PATCH` com `papel_id` hoje só confirma o Colaborador. As regras antigas de "só concede o que o próprio papel tem" saíram junto com os papéis intermediários.
- O `perfil` do usuário segue o papel, calculado pelo gatilho `usuarios_papel_padrao`: `gestor` só para o Dono; o resto é `atendente`. O `POST` grava sempre `atendente`.
- Papel Dono (Operador, login próprio): não se atribui por aqui (`409 conflito`, "O papel de Operador só muda pela transferência."; use `POST /equipe/transferir-dono`). Desativar o Dono ou trocar o papel dele dá `409 dono_protegido`. Para tirar alguém da equipe com a regra de hierarquia, use `POST /equipe/{id}/desvincular`. Reativar (`ativo: true`) alguém que já entrou na equipe de outra empresa dá `409 equipe_em_outra_empresa`.
- Requisição: `curl -X PATCH $BASE/admin/equipe/3b7e0000-0000-4000-8000-000000000003 -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "ativo": false }'`
- Resposta: `GET` `200` com `{ "dados": [{ "id": "…", "nome": "Ana Atendente", "email": "ana@exemplo.com", "perfil": "atendente", "papel_id": "…", "papel_nome": "Atendente", "ativo": true, "status": "online", "filas": ["…"], "cargos": [{ "id": "…", "nome": "Project Manager" }], "ultimo_acesso_em": "…", "chamados_abertos": 3, "chats_ativos": 1, "limite_chats": 3 }] }`. `POST` `201` e `PATCH` `200` devolvem o usuário nesse formato. `cargos` (desde 17/12/2026) é a lista de cargos da pessoa, vazia para quem ainda não tem; quem define é `PUT /equipe/{id}/cargos`.
- Erros: `400 validacao` (e-mail, `papel_id` ou `filas` inválidos), `403 sem_permissao` (inclui os limites acima e trocar o próprio papel), `404`, `409 conflito` (desativar o próprio acesso; atribuir o papel Dono; e-mail ou `id_externo` já usado), `409 dono_protegido`, `409 equipe_em_outra_empresa`.

### GET, PUT /admin/politicas, /admin/conta, /admin/chat-config, /admin/seguranca e /admin/inativos

- Perfis: `admin.conta` para `politicas`, `conta` e `seguranca`; `admin.estrutura` para `chat-config` e `inativos`.
- O GET devolve os valores padrão misturados com os gravados. O PUT aceita só chaves conhecidas, mescla com o que já existe e devolve o resultado. Tipo diferente do padrão dá `400 validacao` (com `campo`).
- `politicas`: chaves como `cliente.pode_definir_prioridade`, `avaliacao.nps`, `reabertura.permitida`, `geral.remover_avaliacao_ao_reabrir`, `geral.anexo_max_mb`. Lista completa em `POLITICAS_PADRAO` (`rotas/fase1.js`).
- `conta`: `nome`, `responsavel`, `email`, `telefone`, `site`, `segmento`, `colaboradores`, `idioma`, `fuso` (fuso IANA, como `America/Sao_Paulo`; fuso inválido dá `400` no campo `fuso`), `formato_data`, `marca_cor` (`#RRGGBB`), `marca_logo_url`. O PUT também atualiza nome, marca e fuso da própria conta.
- `chat-config`: aparência, horário, limite de chats por atendente e motivos de pausa do chat. Desde a fase 2 o PUT valida `chatbot_id` (uuid de um chatbot da conta, ou `null`), `horario_inicio` e `horario_fim` (`HH:MM`), `limite_chats_por_atendente` (inteiro de 1 a 20) e `dias` (inteiros de 0, domingo, a 6, sábado). O chat usa esses valores (seção "Chat ao vivo e chatbots").
- `seguranca`: `sessao_minutos`, `exigir_2fa_admin`, `bloquear_apos_tentativas`.
- `inativos`: `ativo`, `aguardando_cliente_dias` (grava `dias_encerramento_auto`) e `resolvido_dias` (grava `dias_reabertura`); inteiros positivos.
- Requisição: `curl -X PUT $BASE/admin/politicas -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "reabertura.permitida": false }'`
- Resposta `200`: `{ "cliente.pode_definir_prioridade": false, "reabertura.permitida": false, "…": "…" }`
- Erros: `400 validacao`, `403 sem_permissao`.

> Atenção: hoje a API **aplica** só estas políticas: `cliente.pode_definir_prioridade`, `reabertura.permitida`, `geral.remover_avaliacao_ao_reabrir` e `avaliacao.chamado_ao_finalizar` e as chaves da distribuição automática (`geral.atribuicao_automatica` e `distribuicao.*`, editadas em Administração › Distribuição). As outras são só salvas. `seguranca` também é só salva (por exemplo, `sessao_minutos` não muda a duração da sessão, que continua 60 minutos).

### GET, PUT /admin/distribuicao e POST /admin/distribuicao/executar

- Perfis: `admin.estrutura` nas três rotas (o token da conta também). Sem a permissão: `403`.
- Configuração (campo `config` do `GET` e corpo do `PUT`; só os campos enviados mudam):

| Campo | Regra |
| --- | --- |
| `modo` | `desativada` (padrão), `rodizio` ou `menos_ocupado` |
| `somente_online` | Booleano. Se verdadeiro, só recebe quem está com status Online. Padrão `false` |
| `limite_por_atendente` | Inteiro de 0 a 500. É o máximo de chamados abertos (Novo, Em atendimento, Aguardando cliente) por pessoa. `0` = sem limite. Padrão `0` |
| `ao_escalar` | Booleano. Se verdadeiro, ao escalar o chamado já vai para alguém da nova fila. Padrão `true` |

- **Quem cuida do cliente vem antes da fila** (desde 17/12/2026; decisões `docs/decisoes/0019-cargos-carteira-e-pm.md` e `docs/decisoes/0021-quem-responde-contatos-e-chamados.md`). Só recebe chamado quem tem **cargo de chamados** (Encarregado). Ao abrir um chamado, a API tenta, nesta ordem:
  1. **A carteira** da empresa cliente: pessoas ativas da equipe, na carteira, com cargo de chamados. Regra `carteira`.
  2. **A fila**, como descrito abaixo, só entre membros com cargo de chamados. Regra `fila`.
  - A regra `carteira` vale **mesmo com `modo` `desativada`**, e estar offline não tira a vez de quem cuida do cliente. Entre duas ou mais pessoas da carteira, `menos_ocupado` escolhe a menos ocupada e qualquer outro modo (inclusive `desativada`) usa o rodízio.
  - `somente_online` e `limite_por_atendente` são só preferência entre as pessoas da carteira: se nenhuma passa, a escolha segue entre todas as da carteira que respondem chamados.
  - Se ninguém da carteira tem cargo de chamados, vale a fila. Se nem a fila tem quem receba, o chamado fica sem responsável e os avisos vão só para quem responde chamados.
  - Na **escalação**, a ordem se inverte: a fila do novo nível primeiro (se a distribuição está ligada e `ao_escalar` é verdadeiro), depois a carteira.
  - As regras `pm_da_carteira` e `pm` (decisão 0019) **deixaram de existir**. Quem tinha só o cargo Project Manager não recebe mais chamado.
- Regras de escolha da fila (as mesmas da API e da demonstração, em `compartilhado/distribuicao.js`):
  - Candidatos: membros ativos da fila, com usuário ativo, perfil atendente ou gestor e **cargo de chamados**, depois dos filtros `somente_online` e `limite_por_atendente`.
  - `rodizio`: recebe quem pegou chamado há mais tempo. Quem nunca recebeu vem primeiro; em empate, ordem de nome.
  - `menos_ocupado`: recebe quem tem menos chamados abertos; empate segue o rodízio.
  - O "último recebido" vem do último evento `responsavel` em que a pessoa foi a nova responsável (atribuição automática ou manual). Desde 18/12/2026 o evento da atribuição automática grava a hora real da atribuição (`clock_timestamp()`), não a hora em que a transação começou: com chamados abertos ao mesmo tempo, a vez do rodízio da carteira saía trocada e dois chamados seguidos caíam na mesma pessoa.
- Quando roda: ao abrir chamado (`POST /tickets`, pela tela ou pela API), ao abrir chamado a partir do chat sem atendente definido, ao escalar (se `ao_escalar`) e em `POST /admin/distribuicao/executar`. Só vale para chamado aberto e sem responsável. A API usa um bloqueio por conta (advisory lock; era por fila até 16/12/2026) para dois chamados simultâneos não caírem na mesma vez do rodízio. A distribuição não muda o status do chamado.
- Evento gravado: `responsavel`, sem autor (aparece como "sistema"), com `de` vazio, `para` = id do escolhido e `dados` = `{ "automatico": true, "regra": "carteira", "modo": "rodizio", "gatilho": "abertura", "motivo": "Distribuição automática" }`. `regra` é `carteira` ou `fila` (eventos gravados antes de 17/12/2026 podem ter `pm_da_carteira` ou `pm`). `gatilho` é `abertura`, `escalacao` ou `manual` (botão "Distribuir agora"). O escolhido recebe a notificação `atribuido`.
- Onde fica: em `configuracoes_conta.politicas`, nas chaves `geral.atribuicao_automatica` (modo), `distribuicao.somente_online`, `distribuicao.limite_por_atendente` e `distribuicao.ao_escalar`. Padrões em `POLITICAS_PADRAO` (`rotas/fase1.js`). Sem migration.

#### GET /admin/distribuicao

- Requisição: `curl $BASE/admin/distribuicao -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  {
    "config": { "modo": "rodizio", "somente_online": true, "limite_por_atendente": 10, "ao_escalar": true },
    "filas": [{
      "id": "…", "nome": "Básico", "nivel": "N1", "sem_responsavel": 2,
      "proximo": { "id": "…", "nome": "Ana Atendente" },
      "membros": [{ "id": "…", "nome": "Ana Atendente", "status": "online", "abertos": 3,
                    "ultima_atribuicao": "2026-12-10T12:00:00Z", "atende_chamados": true, "pode_receber": true }]
    }]
  }
  ```
- Só filas ativas, ordenadas por nível e nome. `proximo` é `null` quando a distribuição está desligada ou ninguém pode receber. `pode_receber` é falso para quem não passa em `somente_online` ou `limite_por_atendente`, ou para quem não tem cargo de chamados (`atende_chamados` falso: o painel lista a pessoa, mas ela não recebe). `sem_responsavel` conta os chamados abertos da fila sem responsável.
- O painel mostra só os membros das filas: a carteira dos clientes não aparece nele, e `proximo` não considera a regra `carteira`.

> Divergência do planejado: o painel da distribuição ainda descreve só a fila. A regra da carteira (regra `carteira`) não tem tela própria nem aparece em `GET /admin/distribuicao`.

#### PUT /admin/distribuicao

- Requisição: `curl -X PUT $BASE/admin/distribuicao -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "modo": "menos_ocupado", "limite_por_atendente": 10 }'`
- Resposta `200`: o mesmo corpo do `GET`, já com a configuração nova.
- Erros: `400 validacao` com o `campo` certo (`modo` fora da lista, `somente_online` ou `ao_escalar` que não são booleanos, `limite_por_atendente` fora de 0 a 500 ou não inteiro), `403 sem_permissao`.

#### POST /admin/distribuicao/executar

- Distribui agora os chamados abertos que estão sem responsável, do prazo mais próximo para o mais distante (até 500 por chamada).
- Corpo (opcional): `{ "fila_id": "…" }` para distribuir só os daquela fila.
- Requisição: `curl -X POST $BASE/admin/distribuicao/executar -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "fila_id": "6f1c0a52-0000-4000-8000-0000000000f1" }'`
- Resposta `200`: `{ "distribuidos": 2, "sem_responsavel": 1, "config": { … }, "filas": [ … ] }`. `sem_responsavel` é quantos continuam sem ninguém (ninguém pode receber agora). `config` e `filas` seguem o formato do `GET`.
- Erros: `400 validacao` (`fila_id` inválido), `403 sem_permissao`, `409 distribuicao_desativada` (distribuição desligada e ninguém com cargo de chamados em nenhuma carteira de clientes).

> Atenção ("Distribuir agora"): com a distribuição desligada e sem ninguém com cargo de chamados em nenhuma carteira, esta rota responde `409 distribuicao_desativada`. Havendo alguém, ela entrega os chamados sem responsável a quem cuida de cada cliente (regra `carteira`), mesmo com a distribuição desligada. A conferência do `409` é feita **uma vez para a conta**, não por chamado: chamado de cliente sem carteira com cargo de chamados continua sem responsável (conta em `sem_responsavel`).

### POST /tickets/{id}/avaliar

- Perfis: cliente que vê o chamado.
- Corpo: `nota` (inteiro de 1 a 5, obrigatório), `nps` (inteiro de 0 a 10, opcional), `comentario` (até 2000 caracteres, opcional).
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/avaliar -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nota": 5, "nps": 9, "comentario": "Atendimento rápido." }'`
- Resposta `201`: `{ "id": "…", "nota": 5, "nps": 9, "comentario": "Atendimento rápido.", "criado_em": "…" }`. É uma avaliação por chamado: enviar de novo substitui a anterior. O atendente avaliado é o responsável atual do chamado.
- Erros: `400 validacao`, `403 sem_permissao` (não é cliente), `404`, `409 transicao_invalida` (só Resolvido ou Fechado), `409 desativado` (política `avaliacao.chamado_ao_finalizar` desligada).

### GET /tickets/{id}/avaliacao

- Perfis: quem vê o chamado.
- Requisição: `curl $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/avaliacao -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "nota": 5, "nps": 9, "comentario": "…", "criado_em": "…" }`, ou `null` se não há avaliação.
- Erros: `404`.

### GET /avaliacoes

- Perfis: permissão `satisfacao.ver`.
- Parâmetros: `dias` (1 a 365, padrão 30), `origem` (`chamado` ou `chat`), `atendente_id`.
- Requisição: `curl "$BASE/avaliacoes?dias=30" -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  {
    "dados": [{ "id": "…", "origem": "chamado", "referencia": "…", "numero": 12, "cliente_nome": "Maria Cliente", "empresa": "Empresa Exemplo",
                "atendente_id": "…", "atendente_nome": "Ana Atendente", "fila_nome": "Básico", "nota": 5, "nps": 9, "comentario": "…", "criado_em": "…" }],
    "total": 1,
    "kpis": [{ "chave": "csat", "rotulo": "CSAT", "valor": 100, "anterior": null, "formato": "percentual", "maior_melhor": true, "definicao": "% das avaliações com nota 4 ou 5." }],
    "distribuicao": { "tipo": "barra", "categorias": ["1", "2", "3", "4", "5"], "series": [{ "nome": "Avaliações", "valores": [0, 0, 0, 0, 1] }] }
  }
  ```
  Os `kpis` são `csat`, `nota` (média) e `nps` (promotores menos detratores, em pontos percentuais). `anterior` é o período de mesmo tamanho logo antes. A lista traz até 200 avaliações, da mais recente. Nas avaliações de chat (`origem: "chat"`), `referencia` é o id da conversa, `numero` é o número da conversa e `fila_nome` é a fila da conversa.
- Erros: `400 validacao`, `403 sem_permissao`.

### GET /admin/log-acessos

- Perfis: permissão `admin.logs`.
- Requisição: `curl $BASE/admin/log-acessos -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id": "…", "usuario_nome": "Ana Atendente", "perfil": "atendente", "acao": "Login (SSO)", "ip": "203.0.113.10", "dispositivo": "Mozilla/5.0", "criado_em": "…", "sucesso": true }] }`. Últimos 300 acessos. Valores ausentes viram "—". Além de `Login (SSO)`, o login próprio grava `Login`, `Login (convite aceito)`, `Login (convite de cliente aceito)`, `Troca de empresa` e `Tentativa recusada (… usuário desativado)`. O IP vem do cabeçalho interno `x-ip-cliente` (veja `docs/arquitetura.md`).
- Erros: `403 sem_permissao`.

### GET /admin/auditoria

- Perfis: permissão `admin.logs`.
- Requisição: `curl $BASE/admin/auditoria -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id": "…", "quando": "…", "quem": "Ana Atendente", "chamado": 12, "acao": "escalado", "de": "N1", "para": "N2" }] }`. Últimos 300 eventos dos chamados (`ticket_eventos`); `quem` é "Sistema" quando não há autor.
- Erros: `403 sem_permissao`.

> Atenção: a auditoria cobre só eventos de chamados. Mudanças de papéis, políticas e configurações não são registradas nela.

## Chat ao vivo e chatbots

Sistema completo, fase 2 (decisão 0009). Código em `servidor/rotas/chat.js`; motor do chatbot em `compartilhado/chatbot.js`. As telas consultam a API por polling (não há tempo real). Exemplos com dados fictícios.

Rotas `/chat/*` são do cliente (time e token da conta recebem `403 sem_permissao`). Rotas `/chats/*` são do time: exigem usuário (o token da conta recebe `403`) e a permissão `chat.atender`. Rotas `/chatbots` exigem `chatbot.editar`.

Objeto **conversa**:

```json
{
  "id": "9c2d0000-0000-4000-8000-000000000001", "numero": 7, "status": "espera",
  "fila_id": "7a1e0000-0000-4000-8000-000000000001", "fila_nome": "Básico", "atendente_id": null, "atendente_nome": null,
  "entrou_fila_em": "2026-12-01T13:00:00Z", "atendido_em": null, "encerrado_em": null, "criado_em": "2026-12-01T12:59:00Z",
  "ticket_id": null, "cliente": { "id": "3b7e0000-0000-4000-8000-000000000009", "nome": "Maria Cliente", "empresa": "Empresa Exemplo" },
  "posicao_fila": 2, "espera_estimada_min": 4, "nota": null, "comentario_nota": null, "nao_lidas": 1
}
```

`status`: `bot`, `espera`, `em_atendimento`, `encerrado` ou `abandonado`. `posicao_fila` e `espera_estimada_min` só vêm preenchidos em `espera` (a espera é `posição × 4 min ÷ atendentes online`, no mínimo 1). `nao_lidas` são as mensagens do cliente que o atendente ainda não leu.

Objeto **mensagem**: `{ "id": "…", "chat_id": "…", "autor": "cliente", "autor_nome": "Maria Cliente", "texto": "Olá", "criado_em": "…" }`. `autor` é `cliente`, `atendente`, `bot` ou `sistema`. Mensagens do bot com menu trazem `opcoes: [{ "id": "0", "rotulo": "Falar com um consultor" }]`.

Quando a rota devolve "conversa e mensagens", o formato é `{ "chat": { conversa }, "mensagens": [ … ] }`.

### GET /chat/config

- Perfis: cliente.
- Requisição: `curl $BASE/chat/config -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "ativo": true, "cor": "#1f5fbf", "titulo": "Fale com o suporte", "saudacao": "Olá! Como podemos ajudar?", "posicao": "direita", "chatbot_id": null, "mensagem_offline": "…", "horario_inicio": "09:00", "horario_fim": "18:00", "dias": [1, 2, 3, 4, 5], "avaliacao_ao_final": true, "online": true, "dentro_horario": true }`.
- `dentro_horario` é verdadeiro quando agora, no fuso da conta, cai num dia e horário da configuração. `online` é `dentro_horario` e pelo menos um membro do time com status online. A resposta **não traz** o limite de chats por atendente nem os motivos de pausa.
- Erros: `403 sem_permissao` (não é cliente).

### GET /chat/ativo

- Perfis: cliente.
- Requisição: `curl $BASE/chat/ativo -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: conversa e mensagens da conversa aberta (`bot`, `espera` ou `em_atendimento`), ou `{ "chat": null, "mensagens": [] }`. Uma conversa encerrada **sem nota** continua aparecendo por 10 minutos, para o cliente poder avaliar.
- Erros: `403 sem_permissao`.

### POST /chat/iniciar

- Perfis: cliente.
- Corpo: nenhum (`{}`).
- Requisição: `curl -X POST $BASE/chat/iniciar -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{}'`
- Resposta `201` com conversa e mensagens. É idempotente: se o cliente já tem uma conversa aberta, devolve a mesma, com `200`.
- Com chatbot ativo em uso (`chat_config.chatbot_id`), o bot roda a partir do bloco inicial. Sem chatbot, o sistema envia a saudação e coloca o cliente na fila da primeira fila Básico (N1) ativa. Fora do horário, a mensagem de "fora do horário" vai primeiro.
- Erros: `403 sem_permissao`, `409 chat_desativado`, `409 sem_fila`.

### GET /chat/{id}

- Perfis: cliente dono da conversa.
- Requisição: `curl $BASE/chat/9c2d0000-0000-4000-8000-000000000001 -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: conversa e mensagens.
- Erros: `403 sem_permissao`, `404` (inexistente, de outro cliente ou de outra conta).

### POST /chat/{id}/mensagens

- Perfis: cliente dono da conversa.
- Corpo: `texto` (até 5000 caracteres) **ou** `opcao_id` (id da opção de menu que o bot mostrou). Pelo menos um.
- Requisição: `curl -X POST $BASE/chat/9c2d0000-0000-4000-8000-000000000001/mensagens -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "opcao_id": "0" }'`
- Resposta `200`: conversa e mensagens, com a resposta do bot se houver. Se o texto parecia uma senha ou chave, a API mascara e acrescenta `"aviso": "Não envie senhas ou chaves por aqui. Mascaramos o que parecia um segredo."`.
- Com o bot esperando resposta, o texto ou a opção avança o bot. Se o bot foi apagado ou não tem próximo passo, o cliente vai para a fila.
- Erros: `400 validacao` (`texto` vazio ou grande demais; `opcao_id` inválida), `403 sem_permissao`, `404`, `409 transicao_invalida` (conversa encerrada).

### POST /chat/{id}/encerrar

- Perfis: cliente dono da conversa.
- Requisição: `curl -X POST $BASE/chat/9c2d0000-0000-4000-8000-000000000001/encerrar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: a conversa. Na fila (`espera`), o status vira `abandonado`; nos outros casos, `encerrado`.
- Erros: `403 sem_permissao`, `404`, `409 transicao_invalida` (já encerrada).

### POST /chat/{id}/avaliar

- Perfis: cliente dono da conversa.
- Corpo: `nota` (inteiro de 1 a 5, obrigatório), `comentario` (até 2000 caracteres, opcional).
- Requisição: `curl -X POST $BASE/chat/9c2d0000-0000-4000-8000-000000000001/avaliar -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nota": 5, "comentario": "Resolveram rápido." }'`
- Resposta `200`: a conversa, com `nota` e `comentario_nota`. É uma avaliação por conversa: avaliar de novo substitui a anterior. O atendente avaliado é o da conversa.
- Erros: `400 validacao`, `403 sem_permissao`, `404`, `409 transicao_invalida` (só conversa `encerrada`; `abandonado` não avalia), `409 desativado` (política `avaliacao.chat_ao_finalizar` ou `chat_config.avaliacao_ao_final` desligada).

### GET /chats

- Perfis: time com `chat.atender`.
- Parâmetros: `situacao` (`ativos`, padrão; `historico`; `em_atendimento`), `busca` (nome do cliente ou número da conversa), `todos=1` (só vale com `chat.supervisionar`; em `ativos`, inclui as conversas em atendimento de todos) e `meus=1` (em `historico`, só as conversas do próprio usuário; quem tem `chat.supervisionar` vê todas por padrão).
- Quem não tem `chat.supervisionar` vê a fila de espera só das filas de que é membro, e as próprias conversas em atendimento.
- Requisição: `curl "$BASE/chats?situacao=ativos" -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [ { conversa } ], "minha_capacidade": 3, "meu_status": "online" }`. `minha_capacidade` é o limite de conversas por atendente. O histórico traz até 200 conversas; as demais listas, até 500.
- Erros: `400 validacao` (`situacao` inválida), `403 sem_permissao`.

### GET /chats/{id}

- Perfis: time com `chat.atender`. Vê a conversa quem é o atendente dela, quem é membro da fila da conversa ou quem tem `chat.supervisionar`. Nos outros casos: `404`.
- Requisição: `curl $BASE/chats/9c2d0000-0000-4000-8000-000000000001 -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "chat": { … }, "mensagens": [ … ], "respostas_bot": { "empresa": "Empresa Exemplo" }, "outros_chamados": [{ "id": "…", "numero": 12, "assunto": "…", "status": "novo" }] }`. `respostas_bot` são as respostas do cliente às perguntas do chatbot. `outros_chamados` são os 5 chamados mais recentes que o cliente abriu. Se quem lê é o atendente da conversa, ela é marcada como lida.
- Erros: `403 sem_permissao`, `404`.

### POST /chats/{id}/aceitar

- Perfis: time com `chat.atender`, com usuário.
- Requisição: `curl -X POST $BASE/chats/9c2d0000-0000-4000-8000-000000000001/aceitar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: a conversa, agora `em_atendimento` com o usuário como atendente. Efeitos: grava a mensagem de sistema "… entrou na conversa", coloca o atendente em status `online` e fecha a pausa aberta dele.
- Erros: `403 sem_permissao`, `404`, `409 transicao_invalida` (a conversa não está na fila), `409 limite_chats` (o atendente já está no `limite_chats_por_atendente`).

### POST /chats/{id}/mensagens

- Perfis: o atendente da conversa.
- Corpo: `texto` (obrigatório, até 5000 caracteres; a API mascara senhas e chaves).
- Requisição: `curl -X POST $BASE/chats/9c2d0000-0000-4000-8000-000000000001/mensagens -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "texto": "Já estou verificando." }'`
- Resposta `200`: a conversa.
- Erros: `400 validacao`, `403 sem_permissao`, `404`, `409 transicao_invalida` (a conversa não está em atendimento por este usuário: aceite antes).

### POST /chats/{id}/transferir

- Perfis: o atendente da conversa, ou quem tem `chat.supervisionar`. Atendente sem `chat.supervisionar` só transfere se a política `atendente.pode_transferir_chat` estiver ligada (padrão: ligada).
- Corpo: `atendente_id` (a conversa vai direto para esse atendente, em atendimento) **ou** `fila_id` (volta para a fila de espera). Sem os dois, usa a fila atual da conversa.
- Requisição: `curl -X POST $BASE/chats/9c2d0000-0000-4000-8000-000000000001/transferir -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "fila_id": "7a1e0000-0000-4000-8000-000000000002" }'`
- Resposta `200`: a conversa. Grava uma mensagem de sistema com o destino.
- Erros: `400 validacao` (atendente ou fila inválidos), `403 sem_permissao`, `404`, `409 transicao_invalida` (só conversas na fila ou em atendimento).

> A confirmar: ao transferir direto para um atendente, a API não confere o limite de conversas dele nem se ele é membro da fila.

### POST /chats/{id}/encerrar

- Perfis: o atendente da conversa, ou quem tem `chat.supervisionar`.
- Requisição: `curl -X POST $BASE/chats/9c2d0000-0000-4000-8000-000000000001/encerrar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: a conversa, `encerrado`. A mensagem de sistema convida o cliente a avaliar se `chat_config.avaliacao_ao_final` está ligado.
- Erros: `403 sem_permissao`, `404`, `409 transicao_invalida` (já encerrada).

### POST /chats/{id}/converter

- Perfis: o atendente da conversa, ou quem tem `chat.supervisionar`.
- Corpo: `assunto` (opcional; padrão "Atendimento do chat #N") e `categoria_id` (opcional; padrão a primeira categoria ativa).
- Requisição: `curl -X POST $BASE/chats/9c2d0000-0000-4000-8000-000000000001/converter -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "assunto": "Erro ao emitir relatório" }'`
- Resposta `201`: `{ "ticket_id": "…", "numero": 13 }`. O chamado nasce com origem `chat`, em nome do cliente, com a conversa como descrição, já assumido pelo usuário e em "Em atendimento", se ele tem cargo de chamados. Sem o cargo, o chamado nasce `novo` e segue a distribuição (carteira do cliente ou fila). O mesmo vale para o chamado aberto pelo chatbot (sem atendente: sempre pela distribuição). Fila e nível seguem a categoria. A conversa guarda o `ticket_id`.
- Erros: `400 validacao` (categoria inválida ou não encontrada; cliente sem empresa cadastrada), `403 sem_permissao`, `404`, `409 conflito` (a conversa já virou chamado).

### GET /chatbots

- Perfis: `chatbot.editar`.
- Requisição: `curl $BASE/chatbots -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id": "5d3f0000-0000-4000-8000-000000000003", "nome": "Triagem", "ativo": true, "canal": "chat", "inicio": "b1", "blocos": [ … ], "atualizado_em": "…" }], "em_uso": "5d3f0000-0000-4000-8000-000000000003" }`. `em_uso` é o id do chatbot do widget, ou `null`.
- Erros: `403 sem_permissao`.

### POST /chatbots

- Perfis: `chatbot.editar`.
- Corpo: `nome` (até 80 caracteres; padrão "Novo chatbot") e, opcionalmente, `inicio` e `blocos`. Sem `blocos`, o chatbot nasce com um menu "Falar com um consultor" que transfere para a fila Básico.
- Blocos (`id` até 40 caracteres, `texto` até 2000, no máximo 200 blocos): `mensagem` (`proximo`), `menu` (`opcoes` de 1 a 12, cada uma com `rotulo` e `proximo`), `pergunta` (`variavel` em minúsculas, números e `_`; `proximo`), `artigo` (`artigo_id`, `proximo`), `transferir` (`fila_id`), `abrir_chamado` (`categoria_id`) e `encerrar`.
- Requisição: `curl -X POST $BASE/chatbots -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nome": "Triagem", "inicio": "b1", "blocos": [{ "id": "b1", "tipo": "menu", "texto": "Como posso ajudar?", "opcoes": [{ "rotulo": "Falar com um consultor", "proximo": "b2" }] }, { "id": "b2", "tipo": "transferir", "texto": "Vou chamar um consultor.", "fila_id": null }] }'`
- Resposta `201`: o chatbot, com `ativo: false`.
- Erros: `400 validacao` (campo `blocos`, com a mensagem do primeiro problema: bloco sem id, id repetido, tipo desconhecido, ligação para bloco que não existe, bloco inicial inexistente), `403 sem_permissao`.

### PUT /chatbots/{id}

- Perfis: `chatbot.editar`.
- Corpo: `nome`, `ativo`, `inicio`, `blocos` (qualquer um deles, com as mesmas regras do POST) e `usar_no_chat`.
- `usar_no_chat: true` (com o chatbot ativo) define este como o bot do widget (`chat_config.chatbot_id`). Desativar o chatbot em uso, ou enviar `usar_no_chat: false`, tira do widget. Conversas já abertas continuam com o bot com que começaram.
- Requisição: `curl -X PUT $BASE/chatbots/5d3f0000-0000-4000-8000-000000000003 -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "ativo": true, "usar_no_chat": true }'`
- Resposta `200`: o chatbot.
- Erros: `400 validacao`, `403 sem_permissao`, `404`.

### DELETE /chatbots/{id}

- Perfis: `chatbot.editar`.
- Requisição: `curl -X DELETE $BASE/chatbots/5d3f0000-0000-4000-8000-000000000003 -H "Authorization: Bearer $TOKEN"`
- Resposta `204`. Se era o chatbot do widget, ele sai do widget. Conversas que usavam o bot ficam com `chatbot_id` nulo; se o cliente responder ao bot apagado, vai para a fila.
- Erros: `403 sem_permissao`, `404`.

### POST /chatbots/{id}/simular

- Perfis: `chatbot.editar`. Não grava nada.
- Corpo: `bot` (rascunho `{ inicio, blocos }`; sem ele, usa o chatbot salvo), `passo` (id do bloco em que o simulador espera resposta), `texto` e `opcao_id` (a resposta). Sem `passo`, começa do bloco inicial.
- Requisição: `curl -X POST $BASE/chatbots/5d3f0000-0000-4000-8000-000000000003/simular -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "passo": "b1", "opcao_id": "0" }'`
- Resposta `200`: `{ "falas": [{ "autor": "bot", "texto": "Vou chamar um consultor." }], "aguardando": null, "acao": { "tipo": "transferir", "fila_id": null } }`. `aguardando` é o bloco que espera resposta; `acao` é a ação final (`transferir`, `abrir_chamado` ou `encerrar`) ou `null`.
- Erros: `400 validacao` (campo `bot`: rascunho inválido), `403 sem_permissao`, `404`.

O bloco `artigo` mostra o texto do bloco e, em seguida, a pergunta, a resposta e o link do artigo do FAQ (se ele tiver link). Na conversa real, só aparece se o cliente da conversa pode ver o artigo (publicado e do produto da empresa dele, ou geral). Se não puder, ou se o artigo foi apagado, aparece só o texto do bloco. Na simulação (`POST /chatbots/{id}/simular`), que não tem cliente, o artigo aparece sempre.

> Atenção: não há job que marque como `abandonado` uma conversa esquecida na fila. Ela fica em `espera` até o cliente sair ou o time encerrar.

## Base de conhecimento (FAQ) por produto

Cada conta cadastra seus **produtos** (ex.: "Terceirização Comercial") e liga cada empresa cliente a um ou mais deles. Cada **artigo** (pergunta e resposta) vale para os produtos ligados a ele. Artigo sem produto vale para todos os clientes.

Regra de visibilidade do cliente: só vê artigo **publicado** e do produto da empresa dele (ou sem produto). Rascunho e artigo de outro produto nunca aparecem para o cliente, nem na lista, nem ao abrir pelo id (responde `404`). O time vê tudo, inclusive rascunhos.

Permissões: `admin.estrutura` (produtos), `clientes.editar` (produtos da empresa) e `artigos.editar` (artigos). O token da conta tem todas. Ler produtos e artigos não exige permissão do papel: qualquer usuário do time lê, e o cliente lê o que pode ver.

### Objeto produto

`{ "id": "…", "id_externo": "terceirizacao", "nome": "Terceirização Comercial", "descricao": "…", "ativo": true, "ordem": 1 }`

`id_externo` é o código do produto na plataforma de origem e é único por conta.

### Objeto artigo

```json
{
  "id": "…", "codigo": "C-01", "titulo": "Como funciona a contratação?",
  "resposta": "Texto da resposta.", "secao": "Contratação e Onboarding", "url": null,
  "categoria_id": null, "palavras_chave": ["contrato"], "produtos": ["<id do produto>"],
  "publicado": true, "a_validar": false, "ordem": 1,
  "visualizacoes": 12, "votos_util": 5, "votos_nao_util": 1, "util": 83, "atualizado_em": "2026-12-03T12:00:00Z"
}
```

- `titulo` é a pergunta. `codigo` (até 40 caracteres, único por conta) serve para reimportar sem duplicar.
- `secao` é a seção do FAQ (até 100 caracteres), diferente da categoria de chamado. `categoria_id` (opcional) faz o artigo ser sugerido ao abrir chamado nessa categoria.
- `produtos` é a lista de ids dos produtos. Lista vazia: vale para todos.
- `a_validar`: a resposta ainda precisa de validação interna. É só um aviso para o time; quem controla a visibilidade é `publicado`.
- `util` é a porcentagem de votos "ajudou" (`null` se não há votos).
- **Para o cliente**, o objeto vem sem `publicado`, `a_validar`, `visualizacoes`, `votos_util`, `votos_nao_util` e `util`.

### GET /produtos

- Perfis: time e sistema veem todos; o cliente vê só os produtos ativos da empresa dele.
- Parâmetros: nenhum. Ordenados por `ordem` e nome.
- Requisição: `curl $BASE/produtos -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [ { objeto produto } ] }`
- Erros: `401`.

### POST /produtos

- Perfis: `admin.estrutura`.
- Corpo: um produto ou `{ "dados": [ ... ] }` com 1 a 100. Por item: `id_externo` (obrigatório, até 100), `nome` (obrigatório, até 100), `descricao` (até 500), `ativo` (padrão `true`), `ordem` (inteiro, padrão 0). Cria ou atualiza pelo `id_externo`.
- Requisição: `curl -X POST $BASE/produtos -H "Authorization: Bearer $TOKEN_CONTA" -H "Content-Type: application/json" -d '{ "id_externo": "terceirizacao", "nome": "Terceirização Comercial", "ordem": 1 }'`
- Resposta `200`: `{ "dados": [ { objeto produto } ] }`
- Erros: `400 validacao`, `403 sem_permissao`.

Ao atualizar um produto que já existe, `descricao`, `ativo` e `ordem` não enviados mantêm o valor atual.

### PATCH /produtos/{id}

- Perfis: `admin.estrutura`.
- Corpo: qualquer campo de `POST /produtos`; só o que vier é alterado.
- Resposta `200`: o produto.
- Erros: `400 validacao` (inclui corpo vazio), `403 sem_permissao`, `404`.

### PUT /empresas-clientes/{id}/produtos

- Perfis: `clientes.editar`.
- Corpo: `{ "produtos": [ ... ] }`, com até 50 itens. Cada item é o id ou o código (`id_externo`) do produto. A lista enviada substitui a anterior.
- Requisição: `curl -X PUT $BASE/empresas-clientes/<id>/produtos -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "produtos": ["terceirizacao", "terceirizacao_marketing"] }'`
- Resposta `200`: `{ "empresa_cliente_id": "…", "produtos": ["<id do produto>", "<id do produto>"] }` (ids, não códigos)
- Erros: `400 validacao`, `400 produto_nao_encontrado`, `403 sem_permissao`, `404` (empresa).

### GET /artigos

- Perfis: todos. O cliente recebe só o que pode ver, sem campos internos. O time recebe tudo.
- Parâmetros: `busca` (até 200 caracteres), `produto` (id do produto; só para o time; traz os artigos desse produto e os gerais), `secao` (texto exato), `categoria_id`.
- Busca: usa os termos com 3 ou mais letras, sem acento. Casar no título vale mais que na palavra-chave, que vale mais que na resposta. Termo raro pesa mais que termo comum. Palavras com 6 ou mais letras perdem as 2 últimas (ex.: "trocar" casa com "troca"). Com `busca`, devolve só quem casou, até 30, do mais relevante ao menos. Sem `busca`, ordena por `ordem` e título.
- Requisição: `curl "$BASE/artigos?busca=contrato" -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [ { objeto artigo } ] }` (sem paginação)
- Erros: `401`, `403 sem_permissao`.

### POST /artigos

- Perfis: `artigos.editar`.
- Corpo: `titulo` e `resposta` (obrigatórios; até 300 e 10000 caracteres), `codigo`, `secao`, `url` (precisa começar com http:// ou https://, até 1000), `categoria_id`, `palavras_chave` e `produtos` (listas de textos, até 50 itens; `produtos` aceita ids ou códigos), `publicado` e `a_validar` (booleanos, padrão `false`), `ordem` (inteiro de 0 a 100000).
- Requisição: `curl -X POST $BASE/artigos -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "codigo": "C-01", "titulo": "Como funciona a contratação?", "resposta": "Texto da resposta.", "produtos": ["terceirizacao"], "publicado": true }'`
- Resposta `201`: o artigo.
- Erros: `400 validacao`, `400 produto_nao_encontrado`, `403 sem_permissao`, `409 codigo_em_uso`.

### POST /artigos/importar

- Perfis: `artigos.editar`. Se o corpo trouxer `produtos`, também `admin.estrutura`.
- Corpo: `artigos` (1 a 1000; mesmos campos de `POST /artigos`, com `codigo` obrigatório) e `produtos` (opcional; mesmos campos de `POST /produtos`). Tudo numa transação: se um item falha, nada é gravado.
- Reimportar atualiza pelo `codigo`, sem duplicar. Os campos do artigo são sobrescritos com o que veio, inclusive `publicado`, `a_validar` e `produtos`. Em produto que já existe, só `nome` e `descricao` mudam.
- Requisição: `curl -X POST $BASE/artigos/importar -H "Authorization: Bearer $TOKEN_CONTA" -H "Content-Type: application/json" -d '{ "produtos": [{ "id_externo": "terceirizacao", "nome": "Terceirização Comercial" }], "artigos": [{ "codigo": "C-01", "titulo": "Pergunta?", "resposta": "Resposta.", "produtos": ["terceirizacao"], "publicado": true }] }'`
- Resposta `200`: `{ "importados": 1, "produtos": 1 }`
- Erros: `400 validacao` (o campo vem como `artigos[n].codigo` quando falta o código), `400 produto_nao_encontrado`, `403 sem_permissao`.
- Como importar o FAQ do Grupo Silva: `docs/como-rodar.md`.

### GET /artigos/{id}

- Perfis: todos. Cliente que não pode ver o artigo recebe `404`. Quando o cliente abre, a API conta uma visualização.
- Resposta `200`: o artigo (sem campos internos para o cliente).
- Erros: `401`, `404`.

### PATCH /artigos/{id}

- Perfis: `artigos.editar`.
- Corpo: qualquer campo de `POST /artigos`; só o que vier é alterado. `produtos` enviado substitui a lista.
- Resposta `200`: o artigo.
- Erros: `400 validacao` (inclui corpo vazio), `400 produto_nao_encontrado`, `403 sem_permissao`, `404`, `409 codigo_em_uso`.

### DELETE /artigos/{id}

- Perfis: `artigos.editar`.
- Resposta `204`. Chatbot com bloco `artigo` que apontava para ele passa a mostrar só o texto do bloco.
- Erros: `403 sem_permissao`, `404`.

### POST /artigos/{id}/util

- Perfis: todos que podem ver o artigo (a mesma regra de visibilidade; senão `404`). Não conta visualização.
- Corpo: `{ "util": true }` ou `{ "util": false }` (obrigatório). Soma um voto em `votos_util` ou `votos_nao_util`. Não há controle de voto repetido.
- Resposta `200`: `{ "ok": true }`
- Erros: `400 validacao`, `404`.

> A confirmar: o produto da empresa ainda não é gravado no chamado. A API não filtra nem separa chamados por produto.

## Indicadores e relatórios

Sistema completo, fase 3 (decisões 0009 e 0010). Código em `servidor/rotas/indicadores.js`; as contas dos indicadores ficam em `compartilhado/metricas.js`, o mesmo código da demonstração. Exemplos com dados fictícios.

Como funciona: o SQL carrega as linhas da conta no período (o dobro dele, para comparar com o período anterior), sempre dentro da conta (RLS). Quem calcula é o módulo compartilhado. Os 16 KPIs e suas definições estão em `docs/arquitetura.md`.

Filtros aceitos em `GET /painel` e `GET /relatorios/{chave}`:

| Parâmetro | Regra |
| --- | --- |
| `dias` | Inteiro de 1 a 90. Padrão 30. Fora disso: `400 validacao` |
| `fila_id`, `atendente_id`, `empresa_id`, `categoria_id` | UUID. Inválido: `400 validacao` |
| `nivel` | `N1`, `N2` ou `N3`. Outro valor: `400 validacao` |

Nas rotas com `{chave}` (texto), a chave tem letras minúsculas, números e `-` (até 40 caracteres). Chave fora desse formato responde `404`.

> Atenção: o período máximo é 90 dias.

> Atenção: o relatório `can-emails` (e-mails recebidos) vem vazio até a fase 5 (entrada de e-mail).

### GET /painel

- Perfis: permissão `relatorios.ver`.
- Parâmetros: os filtros acima.
- Requisição: `curl "$BASE/painel?dias=30&nivel=N1" -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "kpis": [{ "chave": "tmr", "rotulo": "TMR", "valor": 18.4, "formato": "horas", "anterior": 20.1, "maior_melhor": false, "definicao": "…" }], "criados_resolvidos": { "tipo": "linha", "categorias": ["01/12"], "series": [{ "nome": "Criados", "valores": [5] }] }, "sla_por_nivel": {…}, "backlog_idade": {…}, "horario_pico": { "tipo": "mapa_calor", "linhas": […], "colunas": […], "valores": [[…]] }, "satisfacao": {…}, "categorias": {…}, "equipe": […] }`. São 16 KPIs, 6 gráficos e a tabela da equipe.
- Erros: `400 validacao`, `403 sem_permissao`.

### GET /inicio

- Perfis: time (atendente, gestor e token da conta). Cliente: `403`.
- Requisição: `curl $BASE/inicio -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "kpis": […16 KPIs dos últimos 7 dias…], "grafico": { "tipo": "linha", … }, "contadores": { "meus_abertos": 3, "meus_aguardando": 1, "sem_responsavel": 5, "vencidos": 0, "chats_espera": 2 } }`. O gráfico cobre 14 dias.
- Quem não tem `chamados.ver_todos` recebe em `kpis` e `grafico` só os números dos próprios chamados (filtro `atendente_id` = o próprio usuário). Nos `contadores`, só `meus_abertos` e `meus_aguardando` são pessoais; os outros são da conta.
- Erros: `403 sem_permissao`.

### GET /inicio/contadores

- Perfis: time.
- Consulta leve, só com os contadores. O menu chama a cada 10 segundos.
- Requisição: `curl $BASE/inicio/contadores -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "contadores": { "meus_abertos": 3, "meus_aguardando": 1, "sem_responsavel": 5, "vencidos": 0, "chats_espera": 2 } }`
- Erros: `403 sem_permissao`.

### GET /relatorios/catalogo

- Perfis: permissão `relatorios.ver`.
- Requisição: `curl $BASE/relatorios/catalogo -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id": "op-criados", "grupo": "Chamados", "subgrupo": "Operação", "titulo": "Criados no período", "descricao": "…", "grafico": false }] }`. São 30 relatórios. `grafico: false` quando o relatório só tem tabela.
- Erros: `403 sem_permissao`.

### GET /relatorios/{chave}

- Perfis: permissão `relatorios.ver`. Os relatórios `ace-equipe` e `ace-clientes` (log de acessos) pedem também `admin.logs`.
- Parâmetros: `chave` (id do catálogo) e os filtros acima.
- Requisição: `curl "$BASE/relatorios/op-atendentes?dias=30" -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "op-atendentes", "titulo": "Por atendente", "descricao": "…", "colunas": [{ "chave": "grupo", "rotulo": "Atendente" }], "linhas": [{ "grupo": "Ana Atendente", "…": 12 }], "grafico": { "tipo": "barra", … }, "totais": { … } }`. `grafico` e `totais` podem faltar.
- Erros: `400 validacao`, `403 sem_permissao`, `404` (chave que não está no catálogo).

### Relatórios personalizados

Combinações aceitas (`OPCOES_PERSONALIZADO`):

| Fonte | `agrupar_por` | `metrica` |
| --- | --- | --- |
| `chamados` | `empresa`, `categoria`, `atendente`, `fila`, `nivel`, `prioridade`, `status`, `dia` | `quantidade`, `tmr_horas`, `tmpr_min`, `sla_pct` |
| `chats` | `atendente`, `fila`, `dia` | `quantidade`, `tme_min`, `tma_min` |
| `avaliacoes` | `atendente`, `empresa`, `fila`, `dia` | `quantidade`, `nota_media`, `csat_pct` |

`periodo_dias` vai de 1 a 90 (padrão 30). Combinação inválida: `400 validacao` (campo `relatorio`) com a lista do que vale. Todas as rotas pedem `relatorios.ver`. Os relatórios salvos são da conta: quem tem a permissão vê todos.

#### GET /relatorios-personalizados

- Requisição: `curl $BASE/relatorios-personalizados -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id": "…", "nome": "Chamados por empresa", "fonte": "chamados", "agrupar_por": "empresa", "metrica": "quantidade", "periodo_dias": 30, "visualizacao": "grafico", "criado_em": "…" }] }`
- Erros: `403 sem_permissao`.

#### POST /relatorios-personalizados

- Corpo: `nome` (obrigatório, até 100 caracteres), `fonte`, `agrupar_por`, `metrica`, `periodo_dias` e `visualizacao` (`grafico` ou `tabela`; padrão `grafico`).
- Requisição: `curl -X POST $BASE/relatorios-personalizados -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nome": "Chamados por empresa", "fonte": "chamados", "agrupar_por": "empresa", "metrica": "quantidade", "periodo_dias": 30 }'`
- Resposta `201`: o relatório salvo (mesmo formato da lista).
- Erros: `400 validacao`, `403 sem_permissao`.

#### POST /relatorios-personalizados/previa

- Corpo: igual ao do `POST`, sem salvar (`nome` é opcional; padrão "Prévia").
- Resposta `200`: resultado no formato de `GET /relatorios/{chave}` (`id` = `personalizado`; colunas `grupo` e `valor`; até 20 itens no gráfico).
- Erros: `400 validacao`, `403 sem_permissao`.

#### GET /relatorios-personalizados/{id}/resultado

- Resposta `200`: resultado do relatório salvo, com o período dele (mesmo formato da prévia).
- Erros: `403 sem_permissao`, `404` (id inexistente ou de outra conta).

#### DELETE /relatorios-personalizados/{id}

- Resposta `204`, sem corpo.
- Erros: `403 sem_permissao`, `404`.

### GET /exportar/{chave}

- Perfis: permissão `relatorios.exportar`. A chave `backup` pede também `admin.conta`.
- Chaves: `clientes`, `chamados`, `chats`, `avaliacoes` (CSV) e `backup` (JSON). Outra chave: `404`.
- Requisição: `curl $BASE/exportar/chamados -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "nome_arquivo": "chamados-2026-12-01.csv", "tipo": "text/csv", "conteudo": "numero;assunto;…" }`. Quem chama grava o `conteudo` em arquivo. No backup, `tipo` é `application/json`.
- CSV de chamados: colunas `numero`, `assunto`, `empresa`, `categoria`, `fila`, `nivel`, `status`, `prioridade`, `origem`, `responsavel`, `criado_em`, `primeira_resposta_em`, `resolvido_em`, `fechado_em`, `sla_vencido`, `sla_vence_em`, `prazo_original_em`, `prorrogacoes_qtd`, `expectativa_cliente_em` (`AAAA-MM-DD`) e `reaberto_qtd`. As quatro do meio (de `sla_vence_em` a `expectativa_cliente_em`) são de 17/12/2026. `prazo_original_em` fica vazio se o prazo atual nunca foi prorrogado.
- CSV: separador `;`. Valor que começa com `=`, `+`, `-` ou `@` (ou tabulação) ganha `'` na frente, para o Excel não rodar como fórmula. Nos chamados, o nível sai como Básico, Intermediário ou Avançado.
- Limite: 50 mil linhas por arquivo. No backup, se os chamados chegam ao limite, a resposta é `413 muito_grande`.
- O backup tem conta, chamados, mensagens (inclui notas internas), empresas, usuários, chats, mensagens do chat e avaliações. Não tem tokens, segredos nem o conteúdo dos anexos.
- Erros: `403 sem_permissao`, `404`, `413 muito_grande`.

> Atenção: o backup inclui notas internas dos chamados. Por isso só quem tem `admin.conta` baixa.

## Rotas internas

> Não é para as telas nem para integrações. `POST /interno/emails` é chamada pelo `pg_cron` do banco ou pelo próprio servidor; `POST /interno/cnpj/revalidar` só pelo próprio servidor. Não use token de usuário nem da conta.

### POST /interno/emails

- Perfis: nenhum perfil de usuário. O `pg_cron` do Supabase chama esta rota (a URL vem do segredo `tickets_api_url` do Vault, mais `/v1/interno/emails`); o próprio servidor também envia a fila quando `EMAIL_ENVIO_NODE_SEGUNDOS` é maior que 0. Autenticação própria: cabeçalho `X-Tickets-Cron` com o valor de `TICKETS_CRON_SEGREDO` (comparado em tempo constante; o segredo precisa ter 32 ou mais caracteres).
- Parâmetros: nenhum (corpo `{}`).
- Requisição (feita pelo banco):
  ```
  curl -X POST $BASE/interno/emails -H "X-Tickets-Cron: <segredo-do-cron>" -H "Content-Type: application/json" -d '{}'
  ```
- O que faz: reserva até 50 e-mails vencidos de `email_envios` (de todas as contas), envia pelo provedor de `EMAIL_PROVEDOR` e registra o resultado. Com o provedor `desligado` (padrão), não envia nada e a fila acumula.
- Resposta `200`: `{ "enviados": 3, "falhas": 0, "provedor": "mailpit" }`
- Erros: `401 nao_autenticado` (cabeçalho ausente ou errado, ou `TICKETS_CRON_SEGREDO` não definido ou curto), `500 erro_interno`.
- Falha de envio não derruba a rota: conta em `falhas` e agenda nova tentativa. O log guarda só o id e a mensagem do erro.

Os tipos de notificação que viram e-mail estão em `docs/arquitetura.md` (seção E-mails).

### POST /interno/cnpj/revalidar

- Perfis: nenhum perfil de usuário. Mesma autenticação de `POST /interno/emails`: cabeçalho `X-Tickets-Cron` com o valor de `TICKETS_CRON_SEGREDO` (comparado em tempo constante; mínimo de 32 caracteres).
- Parâmetros: nenhum.
- Requisição: `curl -X POST $BASE/interno/cnpj/revalidar -H "X-Tickets-Cron: <segredo-do-cron>"`
- O que faz (rotina de preenchimento): pega até 50 contas e empresas clientes **ativas** (de todas as contas) que têm CNPJ e `dados_receita_em` nulo, consulta cada uma na Receita **sem usar o cache** e grava os campos da lista fixa (funções `tickets.cnpj_pendentes` e `tickets.cnpj_aplicar`). Para conta sem `nicho`, o `nicho` recebe a descrição do CNPJ principal. Se um CNPJ que o cliente informou (`cnpj_origem = cliente`, só em dados antigos) volta como irregular, o Operador (Dono) recebe `cnpj_irregular_cliente`.
- Se o provedor está fora do ar, a rotina para no primeiro erro e tenta de novo na próxima rodada. CNPJ que a Receita não conhece fica sem dados.
- Resposta `200`: `{ "pendentes": 3, "preenchidos": 3, "falhas": 0 }`
- Erros: `401 nao_autenticado` (cabeçalho ausente ou errado, ou `TICKETS_CRON_SEGREDO` não definido ou curto).
- Quem chama: o próprio servidor, a cada N horas, com `CNPJ_REVALIDAR_NODE_HORAS` (a primeira rodada sai 1 minuto depois de subir). Nenhum job do `pg_cron` chama esta rota ainda.

> Divergência do planejado: o desenho prevê a revalidação de dados com mais de 30 dias, com provedor de reserva, e um job diário do `pg_cron` (Etapa 2). Hoje a rotina só completa o que tem `dados_receita_em` nulo, só usa a BrasilAPI, não avisa quando uma empresa vira irregular depois de preenchida, e só o Node a agenda. O `pg_cron` só roda a limpeza do cache de CNPJ (`tickets-limpar-cache-cnpj`).

> A confirmar: o desenho quer a chamada diária pelo `pg_cron` com `pg_net`, que depende de a API ter endereço público (a hospedagem ainda não foi definida).

`url_chamado_modelo` (opcional): link do chamado nos e-mails, uma URL http(s) com `{id}` no lugar do id do chamado (ex.: `https://app.exemplo.com/suporte/chamados/{id}`). `null` remove. Sem ele, o e-mail vai sem link. Erro: `400 validacao` se a URL não for http(s) ou não tiver `{id}`.

## Contrato proposto (protótipo)

> **Parte destas rotas já existe no back-end real (fase 1, seção "Papéis, equipe, políticas e avaliações"; fase 2, seção "Chat ao vivo e chatbots"; fase 3, seção "Indicadores e relatórios").** As demais existem só na API de demonstração em memória (`web/src/demo/rotasSistema.js`) e são o contrato proposto para o back-end. Os formatos de resposta estão em `web/src/api/tiposSistema.js`. Decisão em `docs/decisoes/0009-sistema-completo-prototipo.md`.

A permissão exigida é uma das 18 chaves das permissões dos papéis (ex.: `relatorios.ver`). Quando falta a permissão, a API responde `403 sem_permissao`.

Já implementadas na fase 1: `GET /equipe/status`, `PUT /me/status`, `GET /pausas`, `GET /avaliacoes`, `POST /tickets/{id}/avaliar`, `GET /tickets/{id}/avaliacao`, `/admin/equipe`, `/admin/papeis`, `/admin/conta`, `/admin/politicas`, `/admin/seguranca`, `/admin/chat-config`, `/admin/inativos`, `/admin/auditoria` e `/admin/log-acessos`. As outras linhas da tabela continuam só no protótipo. Já implementada a base de conhecimento (seção "Base de conhecimento (FAQ) por produto"): `/produtos`, `/artigos` e `PUT /empresas-clientes/{id}/produtos`. Também já implementadas na fase 2 (seção "Chat ao vivo e chatbots"): todas as rotas de chat e de chatbots. As avaliações de chat entram em `GET /avaliacoes`. Já implementadas na fase 3 (seção "Indicadores e relatórios"): `/painel`, `/inicio`, `/inicio/contadores`, `/relatorios/*`, `/relatorios-personalizados/*`, `/exportar/{chave}` e `GET /equipe/{id}/atividade`.

| Módulo | Rota | O que faz | Permissão |
| --- | --- | --- | --- |
| Painel | `GET /painel` | KPIs e gráficos do período (`dias`, filtros) | `relatorios.ver` |
| Painel | `GET /inicio` | KPIs dos últimos 7 dias, gráfico de 14 dias e contadores (implementado) | Time |
| Relatórios | `GET /relatorios/catalogo` | Lista dos 30 relatórios | `relatorios.ver` |
| Relatórios | `GET /relatorios/{id}` | Resultado: colunas, linhas, gráfico e totais | `relatorios.ver` |
| Relatórios | `GET`, `POST /relatorios-personalizados`, `POST .../previa`, `GET .../{id}/resultado`, `DELETE .../{id}` | Relatórios personalizados (fonte, agrupamento, métrica, período) | `relatorios.ver` |
| Exportação | `GET /exportar/{chave}` | Dados em CSV ou backup em JSON (implementado; backup também pede `admin.conta`) | `relatorios.exportar` |
| Chat (cliente) | `GET /chat/config`, `GET /chat/ativo`, `POST /chat/iniciar`, `GET /chat/{id}`, `POST /chat/{id}/mensagens`, `POST /chat/{id}/encerrar`, `POST /chat/{id}/avaliar` | Widget: configuração, conversa, fila, mensagens e nota | Cliente |
| Chat (consultor) | `GET /chats` (`situacao`: ativos, historico, em_atendimento; `busca`), `GET /chats/{id}`, `POST /chats/{id}/aceitar`, `/mensagens`, `/transferir`, `/converter` (abre chamado), `/encerrar` | Console do consultor | `chat.atender` |
| Equipe | `GET /equipe/status`, `PUT /me/status` (online, pausa com motivo, offline), `GET /pausas` | Status e pausas dos atendentes | `chat.supervisionar` (equipe e pausas) |
| Chatbot | `GET`, `POST /chatbots`, `PUT`, `DELETE /chatbots/{id}`, `POST /chatbots/{id}/simular` | Construtor e simulador | `chatbot.editar` |
| Satisfação | `GET /avaliacoes`, `POST /tickets/{id}/avaliar`, `GET /tickets/{id}/avaliacao` | Avaliações (nota, NPS, comentário) | `satisfacao.ver`; avaliar: cliente |
| Conhecimento | `GET /produtos`, `POST /produtos`, `PATCH /produtos/{id}`, `PUT /empresas-clientes/{id}/produtos`, `GET`, `POST /artigos`, `POST /artigos/importar`, `GET`, `PATCH`, `DELETE /artigos/{id}`, `POST /artigos/{id}/util` | FAQ por produto (implementado; o time vê rascunhos) | `artigos.editar`; produtos: `admin.estrutura`; produtos da empresa: `clientes.editar` |
| Clientes | `GET`, `POST /clientes`, `PATCH /clientes/{id}`, `POST /clientes/importar` | Cadastro e importação CSV | `clientes.ver`, `clientes.editar` |
| Empresas | `GET`, `POST /empresas`, `PATCH /empresas/{id}` | Cadastro de empresas | `clientes.ver`, `clientes.editar` |
| Administração | `GET`, `POST`, `PATCH /admin/equipe` | Usuários e acessos (papel, ativo, filas) | `admin.equipe` |
| Administração | `GET /admin/papeis`, `PUT /admin/papeis/{id}` | Papéis e permissões (só os dois papéis; sem criar nem apagar) | `admin.equipe` |
| Administração | `GET`, `PUT /admin/conta`, `/admin/politicas`, `/admin/email`, `/admin/seguranca` | Dados da conta, políticas (8 abas), e-mail e segurança | `admin.conta` |
| Administração | `GET`, `PUT /admin/chat-config`, `/admin/inativos` | Chat e chamados inativos | `admin.estrutura` |
| Administração | `GET /admin/email/recebidos`, `/enviados`, `/modelos`; `PUT /admin/email/modelos`; `POST /admin/email/simular-recebimento` | Caixa de entrada, logs e modelos de e-mail (protótipo; a rota real de e-mails recusados é `GET /emails-recebidos`, seção "Resposta por e-mail") | `admin.conta` |
| Administração | `GET`, `POST /admin/api/tokens`, `DELETE /admin/api/tokens/{id}` | Tokens de API (o valor aparece uma única vez) | `admin.conta` |
| Administração | `GET`, `POST /admin/webhooks`, `PATCH`, `DELETE /admin/webhooks/{id}`, `GET /admin/webhooks/entregas` | Webhooks, teste e entregas | `admin.conta` |
| Administração | `GET`, `POST`, `DELETE /admin/blacklist` e `/admin/ips` | Lista de bloqueio e IPs permitidos | `admin.conta` |
| Administração | `GET /admin/auditoria`, `GET /admin/log-acessos` | Auditoria e log de acessos | `admin.logs` |

Mudanças em rotas que já existem: `GET /me` ganhou `papel`, `permissoes_sistema`, `status` e `modulos` (implementado). O campo `demonstracao` existe só na API de demonstração.

> A confirmar: os formatos de payload, os códigos de erro, a paginação e os escopos dos tokens ainda não foram definidos para o back-end real. Os de `tiposSistema.js` são a proposta.

> Divergência do planejado: o escopo aprovado deixava o chat ao vivo fora do MVP, e avaliação e dashboard eram da fase 2. Veja a decisão 0009.

## Webhooks (fase 2)

> Não implementado. A tabela é o planejado.

| Evento | Quando dispara |
| --- | --- |
| ticket.criado | Chamado aberto |
| ticket.status_alterado | Mudança de status |
| ticket.mensagem_publica | Nova resposta visível ao cliente |
| ticket.escalado | Mudança de nível |
| ticket.sla_alerta | Prazo perto de vencer |
| ticket.sla_vencido | Prazo vencido |
| ticket.fechado | Chamado fechado |
