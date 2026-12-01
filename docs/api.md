# API

A API da etapa 4 está implementada em `supabase/functions/api/`. Webhooks ainda não existem (fase 2).

Base: `<projeto>/functions/v1/api/v1`. Local: `http://127.0.0.1:44321/functions/v1/api/v1`. Todos os exemplos abaixo usam dados fictícios e `$BASE` para a base.

## Autenticação

Toda rota exige o cabeçalho `Authorization: Bearer <token>`, menos `GET /saude` e `POST /auth/sso`. Há dois tipos de token. A API decide pelo formato: três partes separadas por ponto é sessão de usuário; qualquer outro valor é token da conta.

1. **Token da conta (perfil "sistema").** Servidor a servidor. A conta guarda só o hash SHA-256 do token. Cria e atualiza empresas e usuários, e tem acesso de gestor. Não tem usuário: não recebe notificações e, ao abrir chamado, o autor fica vazio e a origem é `api`.
2. **Sessão de usuário.** O usuário faz login na plataforma de origem. A plataforma gera um JWT SSO e a tela troca por um token de sessão em `POST /auth/sso`. A sessão dura 60 minutos, é assinada com `TICKETS_SESSAO_SEGREDO` e traz a conta e o usuário. A cada chamada a API confere se o usuário e a conta continuam ativos.

A conta (`conta_id`) vem sempre do token, nunca do corpo. Dado de outra conta não aparece: responde 404.

### JWT do SSO

Algoritmo HS256, assinado com o segredo SSO da conta (guardado no Vault). Claims:

| Claim | Obrigatória | Descrição |
| --- | --- | --- |
| `iss` | Sim | Slug da conta (ex.: `grupo-silva`). Identifica a conta e o segredo |
| `sub` | Sim | `id_externo` do usuário na plataforma de origem |
| `nome` | Sim | Nome do usuário |
| `email` | Sim | E-mail do usuário |
| `perfil` | Sim | `cliente`, `atendente` ou `gestor` |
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

Só `GET /tickets`: parâmetro `ordenar`. Valores: `sla_vence_em` (padrão), `criado_em`, `atualizado_em`, `numero`, `prioridade`. Prefixo `-` inverte (ex.: `-criado_em`). Nulos vão por último. Empate: prioridade maior primeiro, depois número. Outro valor responde `400 validacao`.

### Formato de erro

```json
{ "erro": { "codigo": "validacao", "mensagem": "O campo assunto é obrigatório.", "campo": "assunto" } }
```

`campo` só aparece quando o erro é de um campo.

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
| 401 | `nao_autenticado` | Token ausente, inválido ou expirado; usuário ou conta inativos |
| 403 | `sem_permissao` | Perfil ou papel sem permissão para a ação |
| 403 | `usuario_inativo` | Usuário desativado (no SSO) |
| 404 | `nao_encontrado` | Não existe, é de outra conta ou o perfil não pode ver |
| 409 | `transicao_invalida` | Status não permite a ação |
| 409 | `conflito` | Registro duplicado |
| 409 | `prazo_reabertura_expirado` | Passou `dias_reabertura` |
| 409 | `configuracao_incompleta` | Falta política de SLA ou fila ativa do nível |
| 409 | `reabertura_desativada` | A política `reabertura.permitida` da conta está desligada |
| 409 | `desativado` | Recurso desligado por política da conta (ex.: avaliação de chamados) |
| 429 | `limite_requisicoes` | Conta passou do limite de requisições por minuto. Vem com `Retry-After` |
| 413 | `anexo_grande_demais` | Arquivo acima do limite da conta |
| 500 | `erro_interno` | Erro não tratado (o log não guarda corpo nem cabeçalhos) |
| 500 | `configuracao_ausente` | Falta variável de ambiente (ex.: `TICKETS_SESSAO_SEGREDO`) |
| 502 | `erro_storage` | Falha no armazenamento de anexos |

### Limite de requisições

O limite vale por conta: todos os usuários e o token da conta somam na mesma contagem, por minuto corrido. O padrão é 600 por minuto e o gestor muda em `PUT /configuracoes` (`limite_requisicoes_min`). Ao passar do limite a API responde `429 limite_requisicoes` com o cabeçalho `Retry-After` (segundos até o próximo minuto). A contagem começa depois que a conta é conhecida pelo token; `GET /saude`, `POST /auth/sso` e tokens inválidos não contam.

Nos endpoints abaixo, os erros 401 e 404 de rota/id valem para todos e só aparecem quando há algo específico. "Perfis": cliente, atendente, gestor, sistema (token da conta). Em chamados, "time" é atendente, gestor ou sistema.

## Objeto chamado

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
  "empresa_cliente": { "id": "…", "nome": "Empresa Exemplo" },
  "aberto_por_id": "…",
  "aberto_por": { "id": "…", "nome": "Maria Cliente" },
  "responsavel": { "id": "…", "nome": "Ana Atendente" },
  "campos_extras": {},
  "origem": "tela",
  "sla": { "vence_em": "2026-12-03T16:00:00Z", "pausado": false, "alerta": false, "vencido": false },
  "primeira_resposta_em": null,
  "resolvido_em": null,
  "fechado_em": null,
  "motivo_fechamento": null,
  "reaberto_qtd": 0,
  "criado_em": "2026-12-01T12:00:00Z",
  "atualizado_em": "2026-12-01T12:05:00Z"
}
```

`responsavel` é `null` sem responsável. `origem` é `tela` (usuário) ou `api` (token da conta). Status: `novo`, `em_atendimento`, `aguardando_cliente`, `resolvido`, `fechado`.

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
- Erros: `400 validacao` (`token` ausente, `perfil` inválido, cliente sem `empresa_id_externo`), `400 empresa_nao_sincronizada`, `401 nao_autenticado` (JWT malformado, sem `iss`, conta sem SSO, assinatura ou `exp` inválidos), `403 usuario_inativo`, `500 configuracao_ausente`.

> Divergência do planejado: cliente cuja empresa não foi sincronizada recebe `400 empresa_nao_sincronizada`. A API não cria a empresa sozinha.

## Usuário e categorias

### GET /me

- Perfis: todos.
- Parâmetros: nenhum.
- Requisição: `curl $BASE/me -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  {
    "conta": { "id": "…", "nome": "Grupo Exemplo", "slug": "grupo-exemplo", "marca_logo_url": null, "marca_cor": null, "fuso_padrao": "America/Sao_Paulo" },
    "perfil": "atendente",
    "papel": "Atendente",
    "permissoes_sistema": ["chamados.atender", "chat.atender", "clientes.ver"],
    "status": "offline",
    "modulos": ["chamados", "kanban", "papeis", "equipe", "status", "politicas", "conta", "avaliacoes", "auditoria"],
    "usuario": { "id": "…", "nome": "Ana Atendente", "email": "ana@exemplo.com", "empresa_cliente_id": null },
    "permissoes": { "abrir_chamado": true, "ver_notas_internas": true, "assumir": true, "escalar": true, "mudar_prioridade": true, "configurar": false, "reabrir_e_confirmar": false }
  }
  ```
  - `papel` e `permissoes_sistema`: papel do usuário e as chaves de permissão dele (as 16 de `docs/permissoes.md`). Para cliente, `papel` é `null` e a lista é vazia. Com token da conta, `papel` é `Sistema` e a lista traz todas as chaves.
  - `status`: `online`, `pausa` ou `offline` (status de atendimento; o token da conta fica `offline`).
  - `modulos`: módulos que o back-end já oferece. As telas escondem o que não está na lista. O objeto `permissoes` (`abrir_chamado` etc.) continua como antes.
  Com token da conta, `perfil` é `sistema` e `usuario` é `null`.
- Erros: `401`.

### GET /categorias

- Perfis: todos.
- Parâmetros: `incluir_inativas=true` (só gestor e sistema; para os outros é ignorado).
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

> Divergência do planejado: a sugestão de artigos (M2) é parcial. A API devolve `artigos_sugeridos` por categoria e a `mensagem_deflexao` da conta. Não há busca de artigos.

## Chamados

### POST /tickets

- Perfis: cliente, atendente, gestor, sistema.
- Corpo:

| Campo | Obrigatório | Regra |
| --- | --- | --- |
| `categoria_id` | Sim | Categoria ativa. Define nível, fila e SLA |
| `assunto` | Sim | 5 a 150 caracteres |
| `descricao` | Sim | 10 a 20000 caracteres |
| `prioridade` | Não | `baixa`, `normal`, `alta`, `urgente`. Padrão `normal`. Para cliente, só vale se a política `cliente.pode_definir_prioridade` da conta estiver ligada (padrão: desligada); senão é ignorada |
| `campos_extras` | Não | Objeto. Só chaves do `campos_extras_schema` da categoria; as obrigatórias precisam vir |
| `empresa_cliente_id` | Só time | Cliente usa a própria empresa. Time precisa informar |

- Requisição:
  ```
  curl -X POST $BASE/tickets -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
    -d '{ "categoria_id": "…", "assunto": "Não consigo ver o relatório", "descricao": "Desde ontem o relatório semanal não aparece." }'
  ```
- Resposta `201`:
  ```json
  { "id": "…", "numero": 12, "status": "novo", "nivel": "N1", "prioridade": "normal",
    "fila": { "id": "…", "nome": "Básico" }, "sla_vence_em": "2026-12-03T16:00:00Z", "criado_em": "2026-12-01T12:00:00Z" }
  ```
- Efeitos: inicia o SLA, grava o evento `criado` e notifica os membros da fila e o cliente que abriu (`chamado_aberto`).
- Erros: `400 validacao` (campos, categoria, empresa), `409 configuracao_incompleta` (sem política de SLA do nível).

> Divergência do planejado: por padrão o cliente não escolhe prioridade e todo chamado dele nasce `normal`. A conta pode liberar com a política `cliente.pode_definir_prioridade`.

### GET /tickets

- Perfis: cliente (só da própria empresa), atendente (filas de que é membro e atribuídos a ele), gestor e sistema (todos). Veja `docs/permissoes.md`.
- Parâmetros (todos opcionais): `status`, `nivel` (N1, N2, N3), `prioridade`, `sla` (`no_prazo`, `alerta`, `vencido`), `fila_id`, `responsavel_id`, `empresa_cliente_id`, `categoria_id`, `situacao` (`abertos`: tudo que não está Fechado, inclusive Resolvido; `fechados`: só Fechado), `criado_de` e `criado_ate` (data ISO 8601), `busca` (trecho do assunto ou número, com ou sem `#`), `ordenar`, `pagina`, `por_pagina`.
- Requisição: `curl "$BASE/tickets?status=novo&sla=alerta&ordenar=-criado_em" -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [<objeto chamado>], "pagina": 1, "por_pagina": 25, "total": 1 }`
- Erros: `400 validacao` (filtro, data ou `ordenar` inválidos).

> Se `status` e `situacao` vierem juntos, os dois filtros valem.

### GET /tickets/{id}

- Perfis: os mesmos da lista. Chamado que o perfil não vê responde 404.
- Parâmetros: `id` na rota.
- Requisição: `curl $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001 -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: o objeto chamado mais:
  - `mensagens`: `[{ "id", "tipo" ("publica" ou "nota_interna"), "corpo", "corpo_mascarado", "autor_id", "autor_nome", "autor_perfil", "criado_em" }]`
  - `anexos`: `[{ "id", "mensagem_id", "nome_arquivo", "tamanho_bytes", "tipo_mime", "criado_em" }]`
  - `eventos` (só para o time): `[{ "id", "tipo", "de", "para", "dados", "autor_id", "autor_nome", "criado_em" }]`
- O cliente nunca recebe notas internas, nem os anexos delas, nem `eventos`. Do cliente, só vê anexos ligados a mensagens e os que ele mesmo enviou e ainda não ligou.
- Erros: `404`.

> Divergência do planejado: o escopo mostra eventos no detalhe. A API só os devolve ao time. O cliente vê mensagens públicas e os anexos delas.

### PATCH /tickets/{id}

- Perfis: atendente, gestor, sistema. Cliente: `409 transicao_invalida` se enviar `status`; `403` nos demais casos.
- Corpo (todos opcionais, pode combinar):

| Campo | Regra |
| --- | --- |
| `status` | Só `em_atendimento` (de Novo), `aguardando_cliente` (de Em atendimento) ou `fechado` (de aberto ou Resolvido; exige `motivo` e a permissão `chamados.encerrar`, que o token da conta tem) |
| `nivel` | Escala o chamado. Exige `motivo`. Mesmas regras de `POST /tickets/{id}/escalar` |
| `prioridade` | Só ordena a fila; não muda o prazo |
| `responsavel_id` | Atendente ou gestor ativo, ou `null` para tirar. Atendente só atribui a si ou a membro da fila do chamado |
| `motivo` | Até 2000 caracteres |

- Requisição: `curl -X PATCH $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001 -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "status": "aguardando_cliente" }'`
- Resposta `200`: objeto chamado. Passar para `aguardando_cliente` pausa o SLA e notifica o cliente. Fechar notifica o cliente (`fechado`).
- Erros: `400 validacao` (campo, `motivo` ausente, responsável inválido, nível igual ao atual), `403 sem_permissao` (atendente fora da fila ou fechando), `404`, `409 transicao_invalida`, `409 configuracao_incompleta`.

Outras transições (resolver, confirmar, reabrir) têm rota própria. Veja `docs/ciclo-de-vida.md`.

### POST /tickets/{id}/assumir

- Perfis: atendente (membro da fila) e gestor. Token da conta não pode (precisa de usuário): `403`.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/assumir -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: objeto chamado, com o usuário como responsável. Se estava Novo, vai para Em atendimento.
- Erros: `403 sem_permissao`, `404`, `409 transicao_invalida` (chamado resolvido ou fechado).

### POST /tickets/{id}/escalar

- Perfis: atendente, gestor, sistema.
- Corpo: `nivel` (`N1`, `N2` ou `N3`, obrigatório), `motivo` (obrigatório, até 2000).
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/escalar -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nivel": "N2", "motivo": "Depende de ajuste na integração" }'`
- Resposta `200`: objeto chamado.
- Efeitos: só em Novo ou Em atendimento. Vai para a primeira fila ativa do nível (ordem de nome), limpa o responsável, reinicia o SLA com o prazo do novo nível, grava uma nota interna com o motivo, o evento `nivel` e notifica a fila (`escalado`). O status não muda.
- Erros: `400 validacao` (sem motivo, mesmo nível), `404`, `409 transicao_invalida`, `409 configuracao_incompleta` (sem fila ativa do nível).

### POST /tickets/{id}/mensagens

- Perfis: cliente (só pública), atendente, gestor, sistema.
- Corpo: `corpo` (obrigatório, 1 a 20000), `tipo` (`publica` padrão, ou `nota_interna`; só time), `aguardar_cliente` (booleano; só resposta pública do time), `anexo_ids` (lista de até 10 ids de anexos já enviados).
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/mensagens -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "corpo": "Pode me enviar uma captura de tela?", "aguardar_cliente": true }'`
- Resposta `201`: `{ "mensagem": { "id", "tipo", "corpo", "corpo_mascarado", "autor_id", "criado_em" }, "status_ticket": "aguardando_cliente" }`
- Efeitos:
  - Cliente respondendo em Aguardando cliente: volta a Em atendimento e o SLA retoma. Notifica responsável (ou fila): `mensagem_cliente`.
  - Time, resposta pública: grava `primeira_resposta_em` (só com usuário), passa Novo para Em atendimento e notifica o cliente (`mensagem_publica`). Com `aguardar_cliente` o chamado vai para Aguardando cliente, o SLA pausa e o cliente recebe `aguardando_cliente`.
  - Nota interna não notifica ninguém e não muda status.
- Erros: `400 validacao` (campos, `anexo_ids` inválidos ou já usados), `403 sem_permissao` (cliente com nota interna), `404`, `409 transicao_invalida` (chamado fechado; cliente em chamado resolvido; `aguardar_cliente` fora de Em atendimento).

### POST /tickets/{id}/anexos

- Perfis: cliente, atendente, gestor, sistema (quem vê o chamado).
- Corpo: `multipart/form-data`, campo `arquivo` (de 1 a 10 arquivos).
- Limites: tamanho máximo por arquivo em `tamanho_max_anexo_mb` da conta (padrão 20 MB). Aceitos: imagens, vídeos, PDF, texto e CSV, documentos Office (`.doc`, `.xls`, `.ppt`, `openxmlformats`) e OpenDocument. Extensões bloqueadas: exe, bat, cmd, com, msi, scr, dll, ps1, vbs, js, jar, sh, apk, app, reg, lnk.
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/anexos -H "Authorization: Bearer $TOKEN" -F "arquivo=@captura.png"`
- Resposta `201`: `{ "dados": [{ "id": "…", "nome_arquivo": "captura.png", "tamanho_bytes": 20480, "tipo_mime": "image/png", "criado_em": "…" }] }`
- O anexo fica solto até ser ligado a uma mensagem com `anexo_ids` em `POST /tickets/{id}/mensagens`. Só quem enviou liga o anexo.
- Erros: `400 validacao` (sem arquivo, mais de 10, tipo não aceito), `404`, `409 transicao_invalida` (chamado fechado), `413 anexo_grande_demais`, `502 erro_storage`.

> Divergência do planejado: o escopo previa o arquivo junto da mensagem. O envio é separado e depois ligado por `anexo_ids`.

### GET /anexos/{id}

- Perfis: quem pode ver o chamado. Cliente não acessa anexo de nota interna nem anexo solto de outra pessoa.
- Requisição: `curl $BASE/anexos/9a2b3c4d-0000-4000-8000-000000000009 -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "url": "http://127.0.0.1:44321/storage/v1/object/sign/ticket-anexos/…?token=<assinatura>", "expira_em": "2026-12-01T12:05:00.000Z", "nome_arquivo": "captura.png" }`. A URL vale 5 minutos.
- Erros: `404`, `502 erro_storage`.

### POST /tickets/{id}/resolver

- Perfis: atendente, gestor, sistema.
- Corpo: `mensagem` (obrigatório, 1 a 20000): solução, gravada como mensagem pública.
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/resolver -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "mensagem": "Relatório liberado. Pode conferir?" }'`
- Resposta `200`: objeto chamado com `status: "resolvido"` e `resolvido_em`. Notifica o cliente (`resolvido`).
- Erros: `400 validacao`, `403`, `404`, `409 transicao_invalida` (só de Em atendimento).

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
  { "dados": [{ "id": "…", "tipo": "mensagem_publica", "lida": false, "ticket_id": "…", "ticket_numero": 12, "ticket_assunto": "Não consigo ver o relatório", "criado_em": "…" }],
    "pagina": 1, "por_pagina": 25, "total": 1 }
  ```
- Tipos gravados pela API: `chamado_aberto`, `mensagem_cliente`, `mensagem_publica`, `aguardando_cliente`, `atribuido`, `escalado`, `resolvido`, `confirmado`, `reaberto`, `fechado`. O job de SLA grava `sla_alerta`, `sla_vencido`, `lembrete_resposta` e `fechado_automaticamente`. Quem fez a ação não é notificado.
- Erros: `403 sem_permissao`.

### POST /notificacoes/{id}/lida

- Perfis: cliente, atendente, gestor (só as próprias).
- Requisição: `curl -X POST $BASE/notificacoes/3d4e5f60-0000-4000-8000-000000000003/lida -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "lida": true }`
- Erros: `403 sem_permissao`, `404`.

## Sincronização com a plataforma de origem

`POST` só com o token da conta. Aceitam um objeto ou `{ "dados": [ ... ] }` com 1 a 500 itens. Criam ou atualizam pelo `id_externo`.

### POST /empresas-clientes

- Perfis: sistema.
- Corpo, por item: `id_externo` (obrigatório), `nome` (obrigatório), `ativa` (padrão `true`).
- Requisição: `curl -X POST $BASE/empresas-clientes -H "Authorization: Bearer $TOKEN_CONTA" -H "Content-Type: application/json" -d '{ "dados": [{ "id_externo": "emp-001", "nome": "Empresa Exemplo" }] }'`
- Resposta `200`: `{ "dados": [{ "id": "…", "id_externo": "emp-001", "nome": "Empresa Exemplo", "ativa": true }] }`
- Erros: `400 validacao`, `403 sem_permissao`.

### GET /empresas-clientes

- Perfis: atendente, gestor, sistema.
- Parâmetros: nenhum. Lista todas as empresas da conta, ordenadas por nome (sem paginação).
- Requisição: `curl $BASE/empresas-clientes -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id": "…", "id_externo": "emp-001", "nome": "Empresa Exemplo", "ativa": true }] }`
- Erros: `403 sem_permissao` (cliente).

> Divergência do planejado: rota não prevista no escopo. Criada para o filtro de empresa da fila de atendimento.

### POST /usuarios

- Perfis: sistema.
- Corpo, por item: `id_externo`, `nome`, `email`, `perfil` (`cliente`, `atendente`, `gestor`), `empresa_id_externo` (obrigatório para cliente; a empresa já precisa estar sincronizada), `ativo` (padrão `true`).
- Requisição: `curl -X POST $BASE/usuarios -H "Authorization: Bearer $TOKEN_CONTA" -H "Content-Type: application/json" -d '{ "id_externo": "u-100", "nome": "Maria Cliente", "email": "maria@exemplo.com", "perfil": "cliente", "empresa_id_externo": "emp-001" }'`
- Resposta `200`: `{ "dados": [{ "id": "…", "id_externo": "u-100", "nome": "Maria Cliente", "email": "maria@exemplo.com", "perfil": "cliente", "empresa_cliente_id": "…", "ativo": true }] }`
- Erros: `400 validacao`, `400 empresa_nao_sincronizada`, `403 sem_permissao`.

### GET /usuarios/{id}/exportacao

- Perfis: gestor e sistema (LGPD, escopo seção 12).
- Parâmetros: `id` do usuário na rota.
- Requisição: `curl $BASE/usuarios/2b7e1c3a-0000-4000-8000-000000000002/exportacao -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  { "gerado_em": "2026-12-01T12:00:00.000Z",
    "usuario": { "id": "…", "id_externo": "u-100", "nome": "Maria Cliente", "email": "maria@exemplo.com", "perfil": "cliente", "ativo": true, "ultimo_acesso_em": null, "criado_em": "…", "empresa_cliente": "Empresa Exemplo" },
    "chamados_abertos": [{ "id": "…", "numero": 12, "assunto": "…", "descricao": "…", "status": "novo", "campos_extras": {}, "criado_em": "…", "fechado_em": null }],
    "mensagens_escritas": [{ "id": "…", "chamado": 12, "tipo": "publica", "corpo": "…", "criado_em": "…" }],
    "anexos_enviados": [{ "id": "…", "chamado": 12, "nome_arquivo": "captura.png", "tamanho_bytes": 20480, "tipo_mime": "image/png", "criado_em": "…" }],
    "notificacoes": [{ "tipo": "mensagem_publica", "lida": false, "criado_em": "…" }],
    "emails": [{ "para": "maria@exemplo.com", "assunto": "…", "status": "enviado", "criado_em": "…", "enviado_em": "…" }],
    "observacao": "Os arquivos anexados podem ser baixados pelo time em GET /anexos/{id}." }
  ```
- Erros: `403 sem_permissao`, `404`.

### POST /usuarios/{id}/anonimizar

- Perfis: gestor e sistema.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/usuarios/2b7e1c3a-0000-4000-8000-000000000002/anonimizar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "nome": "Usuário anonimizado 2b7e1c3a", "email": "anonimizado+2b7e1c3a@anonimizado.invalid", "ativo": false, "observacao": "…" }`
- O que faz: troca nome, e-mail e `id_externo` e desativa o usuário. Troca também o destinatário (`para`) em `email_envios`. O texto das mensagens e dos chamados **não** muda, e os chamados continuam no histórico. O log registra só conta, usuário e quem pediu, sem dados pessoais.
- Erros: `403 sem_permissao`, `404`, `409 transicao_invalida` (usuário já anonimizado).

> A confirmar: o texto das mensagens e dos chamados do usuário pode conter dados pessoais, e a anonimização não os remove. Falta decidir se isso basta para a LGPD.

### GET /usuarios

- Perfis: atendente, gestor, sistema.
- Parâmetros: `perfil`, `pagina`, `por_pagina`. Ordenado por nome.
- Requisição: `curl "$BASE/usuarios?perfil=atendente" -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id", "id_externo", "nome", "email", "perfil", "empresa_cliente_id", "ativo", "ultimo_acesso_em" }], "pagina": 1, "por_pagina": 25, "total": 1 }`
- Erros: `400 validacao`, `403 sem_permissao`.

> Divergência do planejado: `GET /usuarios` não estava no escopo. Foi criado para o time escolher o responsável.

## Configuração

Escrita só para gestor e sistema. Leitura: veja a coluna "Lê". Desativar é `PATCH` com `"ativa": false`. `DELETE` só existe onde indicado e responde `204`.

| Recurso | Lê | Campos (obrigatórios em negrito na criação) | DELETE |
| --- | --- | --- | --- |
| `/filas` | time | **nome**, **nivel**, ativa | Não |
| `/categorias` | todos (`GET` em "Usuário e categorias") | **nome**, descricao, **nivel_padrao**, **fila_padrao_id**, campos_extras_schema (lista), artigos_sugeridos (lista), ordem, ativa | Não |
| `/politicas-sla` | time | **nivel**, prioridade (ou `null`), **prazo_resolucao_min**, prazo_primeira_resposta_min, alerta_percentual, **calendario_id**, ativa | Não |
| `/calendarios` | gestor | **nome**, fuso (ex.: `America/Sao_Paulo`), padrao | Não |
| `/feriados` | gestor (filtro `calendario_id`) | **calendario_id**, **data** (AAAA-MM-DD), **descricao**, recorrente_anual | Sim |
| `/respostas-padrao` | time | **titulo**, **corpo**, categoria_id, ativa | Sim |

Cada recurso tem: `GET /recurso` (lista, `{ "dados": [...] }`), `POST /recurso` (`201`, devolve a linha), `PATCH /recurso/{id}` (`200`, devolve a linha; envie só o que muda) e, quando indicado, `DELETE /recurso/{id}`. Marcar um calendário como `padrao` desmarca o anterior.

- Requisição: `curl -X POST $BASE/feriados -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "calendario_id": "…", "data": "2026-12-24", "descricao": "Recesso", "recorrente_anual": false }'`
- Resposta `201`: `{ "id": "…", "conta_id": "…", "calendario_id": "…", "data": "2026-12-24", "descricao": "Recesso", "recorrente_anual": false, "criado_em": "…", "atualizado_em": "…" }`
- Erros: `400 validacao` (tipo ou valor inválido, nada para alterar), `400 referencia_invalida`, `403 sem_permissao`, `404`, `409 conflito`.

> Divergência do planejado: o escopo dizia CRUD para todos. Filas, categorias, políticas e calendários só desativam. Apagar quebraria o histórico de chamados.

> Divergência do planejado: respostas padrão só têm CRUD. Não há ainda inserção da resposta na mensagem.

### GET /filas/{id}/membros, POST /filas/{id}/membros, DELETE /filas/{id}/membros/{usuario_id}

- Perfis: GET time; POST e DELETE gestor e sistema.
- Corpo do POST: `usuario_id` (atendente ou gestor ativo). Se já foi membro, reativa.
- Requisição: `curl -X POST $BASE/filas/<fila_id>/membros -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "usuario_id": "…" }'`
- Respostas: GET `200 { "dados": [{ "id", "nome", "email", "perfil", "ativo" }] }`; POST `201 { "fila_id", "usuario_id", "ativo": true }`; DELETE `204`.
- Erros: `400 validacao`, `403 sem_permissao`, `404` (fila ou membro).

### GET /calendarios/{id}/turnos, POST /calendarios/{id}/turnos, DELETE /calendarios/{id}/turnos/{turno_id}

- Perfis: gestor e sistema.
- Corpo do POST: `dia_semana` (0 domingo a 6 sábado), `inicio` e `fim` (`hh:mm`; `fim` depois de `inicio`).
- Requisição: `curl -X POST $BASE/calendarios/<id>/turnos -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "dia_semana": 6, "inicio": "09:00", "fim": "13:00" }'`
- Respostas: GET `200 { "dados": [{ "id", "dia_semana", "inicio", "fim" }] }`; POST `201 { "id", "dia_semana": 6, "inicio": "09:00", "fim": "13:00" }`; DELETE `204`.
- Erros: `400 validacao`, `403 sem_permissao`, `404`.

### GET /configuracoes

- Perfis: gestor e sistema.
- Requisição: `curl $BASE/configuracoes -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dias_encerramento_auto": 5, "dias_reabertura": 7, "tamanho_max_anexo_mb": 20, "limite_requisicoes_min": 600, "mensagem_deflexao": null, "url_chamado_modelo": null, "atualizado_em": "…" }`
- Erros: `403 sem_permissao`.

### PUT /configuracoes

- Perfis: gestor e sistema.
- Corpo (envie só o que muda, ao menos um): `dias_encerramento_auto`, `dias_reabertura`, `tamanho_max_anexo_mb`, `limite_requisicoes_min` (inteiros positivos; o último é o limite de requisições por minuto da conta, padrão 600), `mensagem_deflexao` (1 a 1000 caracteres), `url_chamado_modelo` (URL http(s) com `{id}` no lugar do id do chamado, ou `null` para remover).
- Requisição: `curl -X PUT $BASE/configuracoes -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "dias_reabertura": 10 }'`
- Resposta `200`: as configurações atualizadas, como no GET.
- Erros: `400 validacao`, `403 sem_permissao`.

## Papéis, equipe, políticas e avaliações

Sistema completo, fase 1 (decisão 0009). Código em `supabase/functions/api/rotas/fase1.ts`. A permissão exigida é uma das 16 chaves de `docs/permissoes.md`; o token da conta tem todas. Sem a permissão, `403 sem_permissao`. Exemplos com dados fictícios.

### PUT /me/status

- Perfis: time com usuário (atendente e gestor). Token da conta: `403`.
- Corpo: `status` (`online`, `pausa` ou `offline`) e `motivo` (só para `pausa`, até 60 caracteres; padrão "Pausa").
- Requisição: `curl -X PUT $BASE/me/status -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "status": "pausa", "motivo": "Almoço" }'`
- Resposta `200`: `{ "status": "pausa", "motivo": "Almoço" }`. Fecha a pausa aberta e, se o novo status é `pausa`, abre outra.
- Erros: `400 validacao`, `403 sem_permissao`.

### GET /equipe/status

- Perfis: time.
- Requisição: `curl $BASE/equipe/status -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id": "…", "nome": "Ana Atendente", "status": "online", "motivo_pausa": null, "filas": ["Básico"], "chats_ativos": 0, "chamados_abertos": 3 }], "fila_espera": 0 }`. Lista os usuários ativos que não são clientes.
- Erros: `403 sem_permissao`.

> A confirmar: `chats_ativos` e `fila_espera` vêm sempre `0`, porque o chat ao vivo ainda não existe no back-end.

### GET /pausas

- Perfis: permissão `chat.supervisionar`.
- Requisição: `curl $BASE/pausas -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id": "…", "usuario_id": "…", "usuario_nome": "Ana Atendente", "motivo": "Almoço", "inicio": "…", "fim": null, "minutos": 42 }] }`. Últimas 200 pausas; `fim` nulo é pausa em andamento.
- Erros: `403 sem_permissao`.

### GET, POST /admin/papeis e PUT, DELETE /admin/papeis/{id}

- Perfis: permissão `admin.equipe`.
- Corpo do POST: `nome` (obrigatório), `descricao`, `permissoes` (lista de chaves válidas). O PUT aceita os mesmos campos; em papel padrão o nome não muda.
- Requisição: `curl -X POST $BASE/admin/papeis -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nome": "Auditor", "permissoes": ["relatorios.ver", "admin.logs"] }'`
- Resposta: `GET` `200` com `{ "dados": [{ "id": "…", "nome": "Atendente", "descricao": "…", "sistema": true, "permissoes": ["chamados.atender"], "usuarios": 4 }] }` (`usuarios` é quantos usam o papel). `POST` `201` com o papel. `PUT` `200` com o papel. `DELETE` `204`.
- Erros: `400 validacao` (nome vazio ou chave de permissão inexistente), `403 sem_permissao`, `404` (papel), `409 conflito` (apagar papel padrão; apagar papel com usuários; tirar `admin.equipe` do Administrador; nome já usado na conta).

### GET, POST /admin/equipe e PATCH /admin/equipe/{id}

- Perfis: permissão `admin.equipe`.
- Corpo do POST: `nome` e `email` (obrigatórios), `papel_id`, `filas` (lista de ids de fila), `id_externo` (o `sub` do SSO; se faltar, usa o e-mail). O PATCH aceita `ativo`, `papel_id` e `filas` (troca a lista inteira).
- O `perfil` do usuário segue o papel: `gestor` se o papel tem `admin.equipe`, `admin.estrutura` ou `admin.conta`; senão `atendente`.
- Requisição: `curl -X PATCH $BASE/admin/equipe/3b7e0000-0000-4000-8000-000000000003 -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "ativo": false }'`
- Resposta: `GET` `200` com `{ "dados": [{ "id": "…", "nome": "Ana Atendente", "email": "ana@exemplo.com", "perfil": "atendente", "papel_id": "…", "papel_nome": "Atendente", "ativo": true, "status": "online", "filas": ["…"], "ultimo_acesso_em": "…", "chamados_abertos": 3, "chats_ativos": 0, "limite_chats": 3 }] }`. `POST` `201` e `PATCH` `200` devolvem o usuário nesse formato.
- Erros: `400 validacao` (e-mail, `papel_id` ou `filas` inválidos), `403 sem_permissao`, `404`, `409 conflito` (desativar o próprio acesso; e-mail ou `id_externo` já usado).

### GET, PUT /admin/politicas, /admin/conta, /admin/chat-config, /admin/seguranca e /admin/inativos

- Perfis: `admin.conta` para `politicas`, `conta` e `seguranca`; `admin.estrutura` para `chat-config` e `inativos`.
- O GET devolve os valores padrão misturados com os gravados. O PUT aceita só chaves conhecidas, mescla com o que já existe e devolve o resultado. Tipo diferente do padrão dá `400 validacao` (com `campo`).
- `politicas`: chaves como `cliente.pode_definir_prioridade`, `avaliacao.nps`, `reabertura.permitida`, `geral.remover_avaliacao_ao_reabrir`, `geral.anexo_max_mb`. Lista completa em `POLITICAS_PADRAO` (`rotas/fase1.ts`).
- `conta`: `nome`, `responsavel`, `email`, `telefone`, `site`, `segmento`, `colaboradores`, `idioma`, `fuso`, `formato_data`, `marca_cor` (`#RRGGBB`), `marca_logo_url`. O PUT também atualiza nome, marca e fuso da própria conta.
- `chat-config`: aparência, horário, limite de chats por atendente e motivos de pausa do chat.
- `seguranca`: `sessao_minutos`, `exigir_2fa_admin`, `bloquear_apos_tentativas`.
- `inativos`: `ativo`, `aguardando_cliente_dias` (grava `dias_encerramento_auto`) e `resolvido_dias` (grava `dias_reabertura`); inteiros positivos.
- Requisição: `curl -X PUT $BASE/admin/politicas -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "reabertura.permitida": false }'`
- Resposta `200`: `{ "cliente.pode_definir_prioridade": false, "reabertura.permitida": false, "…": "…" }`
- Erros: `400 validacao`, `403 sem_permissao`.

> Atenção: hoje a API **aplica** só estas políticas: `cliente.pode_definir_prioridade`, `reabertura.permitida`, `geral.remover_avaliacao_ao_reabrir` e `avaliacao.chamado_ao_finalizar`. As outras são só salvas. `chat-config` e `seguranca` também são só salvas (por exemplo, `sessao_minutos` não muda a duração da sessão, que continua 60 minutos).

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
  Os `kpis` são `csat`, `nota` (média) e `nps` (promotores menos detratores, em pontos percentuais). `anterior` é o período de mesmo tamanho logo antes. A lista traz até 200 avaliações, da mais recente.
- Erros: `400 validacao`, `403 sem_permissao`.

### GET /admin/log-acessos

- Perfis: permissão `admin.logs`.
- Requisição: `curl $BASE/admin/log-acessos -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id": "…", "usuario_nome": "Ana Atendente", "perfil": "atendente", "acao": "Login (SSO)", "ip": "203.0.113.10", "dispositivo": "Mozilla/5.0", "criado_em": "…", "sucesso": true }] }`. Últimos 300 acessos. Valores ausentes viram "—".
- Erros: `403 sem_permissao`.

### GET /admin/auditoria

- Perfis: permissão `admin.logs`.
- Requisição: `curl $BASE/admin/auditoria -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id": "…", "quando": "…", "quem": "Ana Atendente", "chamado": 12, "acao": "escalado", "de": "N1", "para": "N2" }] }`. Últimos 300 eventos dos chamados (`ticket_eventos`); `quem` é "Sistema" quando não há autor.
- Erros: `403 sem_permissao`.

> Atenção: a auditoria cobre só eventos de chamados. Mudanças de papéis, políticas e configurações não são registradas nela.

## Rotas internas

> Não é para as telas nem para integrações. Esta rota é chamada só pelo `pg_cron` do banco. Não use token de usuário nem da conta.

### POST /interno/emails

- Perfis: nenhum perfil de usuário. Autenticação própria: cabeçalho `X-Tickets-Cron` com o valor de `TICKETS_CRON_SEGREDO` (comparado em tempo constante; o segredo precisa ter 32 ou mais caracteres).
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

`url_chamado_modelo` (opcional): link do chamado nos e-mails, uma URL http(s) com `{id}` no lugar do id do chamado (ex.: `https://app.exemplo.com/suporte/chamados/{id}`). `null` remove. Sem ele, o e-mail vai sem link. Erro: `400 validacao` se a URL não for http(s) ou não tiver `{id}`.

## Contrato proposto (protótipo)

> **Parte destas rotas já existe no back-end real (fase 1, seção "Papéis, equipe, políticas e avaliações").** As demais existem só na API de demonstração em memória (`web/src/demo/rotasSistema.ts`) e são o contrato proposto para o back-end. Os formatos de resposta estão em `web/src/api/tiposSistema.ts`. Decisão em `docs/decisoes/0009-sistema-completo-prototipo.md`.

A permissão exigida é uma das 16 chaves da matriz de papéis (ex.: `relatorios.ver`). Quando falta a permissão, a API responde `403 sem_permissao`.

Já implementadas na fase 1: `GET /equipe/status`, `PUT /me/status`, `GET /pausas`, `GET /avaliacoes`, `POST /tickets/{id}/avaliar`, `GET /tickets/{id}/avaliacao`, `/admin/equipe`, `/admin/papeis`, `/admin/conta`, `/admin/politicas`, `/admin/seguranca`, `/admin/chat-config`, `/admin/inativos`, `/admin/auditoria` e `/admin/log-acessos`. As outras linhas da tabela continuam só no protótipo. Avaliações de chat ainda não existem no back-end (a tabela aceita `origem = 'chat'`, mas não há chat).

| Módulo | Rota | O que faz | Permissão |
| --- | --- | --- | --- |
| Painel | `GET /painel` | KPIs e gráficos do período (`dias`, filtros) | `relatorios.ver` |
| Painel | `GET /inicio` | Atalhos, contadores (meus abertos, aguardando, sem responsável, vencidos, chats em espera) | Time |
| Relatórios | `GET /relatorios/catalogo` | Lista dos 30 relatórios | `relatorios.ver` |
| Relatórios | `GET /relatorios/{id}` | Resultado: colunas, linhas, gráfico e totais | `relatorios.ver` |
| Relatórios | `GET`, `POST /relatorios-personalizados`, `POST .../previa`, `DELETE .../{id}` | Relatórios personalizados (fonte, agrupamento, métrica, período) | `relatorios.ver` |
| Exportação | `GET /exportar/{tipo}` | Dados em CSV ou backup em JSON | `relatorios.exportar` |
| Chat (cliente) | `GET /chat/config`, `GET /chat/ativo`, `POST /chat/iniciar`, `GET /chats/{id}`, `POST /chats/{id}/mensagens`, `POST /chats/{id}/encerrar`, `POST /chats/{id}/avaliar` | Widget: configuração, conversa, fila, mensagens e nota | Cliente |
| Chat (consultor) | `GET /chats` (`situacao`: ativos, historico, em_atendimento; `busca`), `GET /chats/{id}`, `POST /chats/{id}/aceitar`, `/mensagens`, `/transferir`, `/converter` (abre chamado), `/encerrar` | Console do consultor | `chat.atender` |
| Equipe | `GET /equipe/status`, `PUT /me/status` (online, pausa com motivo, offline), `GET /pausas` | Status e pausas dos atendentes | `chat.supervisionar` (equipe e pausas) |
| Chatbot | `GET`, `POST /chatbots`, `PUT`, `DELETE /chatbots/{id}`, `POST /chatbots/{id}/simular` | Construtor e simulador | `chatbot.editar` |
| Satisfação | `GET /avaliacoes`, `POST /tickets/{id}/avaliar`, `GET /tickets/{id}/avaliacao` | Avaliações (nota, NPS, comentário) | `satisfacao.ver`; avaliar: cliente |
| Conhecimento | `GET`, `POST /artigos`, `PATCH`, `DELETE /artigos/{id}` | Artigos (o time vê rascunhos) | `artigos.editar` |
| Clientes | `GET`, `POST /clientes`, `PATCH /clientes/{id}`, `POST /clientes/importar` | Cadastro e importação CSV | `clientes.ver`, `clientes.editar` |
| Empresas | `GET`, `POST /empresas`, `PATCH /empresas/{id}` | Cadastro de empresas | `clientes.ver`, `clientes.editar` |
| Administração | `GET`, `POST`, `PATCH /admin/equipe` | Usuários e acessos (papel, ativo, filas) | `admin.equipe` |
| Administração | `GET`, `POST /admin/papeis`, `PUT`, `DELETE /admin/papeis/{id}` | Papéis e permissões | `admin.equipe` |
| Administração | `GET`, `PUT /admin/conta`, `/admin/politicas`, `/admin/email`, `/admin/seguranca` | Dados da conta, políticas (8 abas), e-mail e segurança | `admin.conta` |
| Administração | `GET`, `PUT /admin/chat-config`, `/admin/inativos` | Chat e chamados inativos | `admin.estrutura` |
| Administração | `GET /admin/email/recebidos`, `/enviados`, `/modelos`; `PUT /admin/email/modelos`; `POST /admin/email/simular-recebimento` | Caixa de entrada, logs e modelos de e-mail | `admin.conta` |
| Administração | `GET`, `POST /admin/api/tokens`, `DELETE /admin/api/tokens/{id}` | Tokens de API (o valor aparece uma única vez) | `admin.conta` |
| Administração | `GET`, `POST /admin/webhooks`, `PATCH`, `DELETE /admin/webhooks/{id}`, `GET /admin/webhooks/entregas` | Webhooks, teste e entregas | `admin.conta` |
| Administração | `GET`, `POST`, `DELETE /admin/blacklist` e `/admin/ips` | Lista de bloqueio e IPs permitidos | `admin.conta` |
| Administração | `GET /admin/auditoria`, `GET /admin/log-acessos` | Auditoria e log de acessos | `admin.logs` |

Mudanças em rotas que já existem: `GET /me` ganhou `papel`, `permissoes_sistema`, `status` e `modulos` (implementado). O campo `demonstracao` existe só na API de demonstração.

> A confirmar: os formatos de payload, os códigos de erro, a paginação e os escopos dos tokens ainda não foram definidos para o back-end real. Os de `tiposSistema.ts` são a proposta.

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
