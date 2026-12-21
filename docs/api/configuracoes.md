# API: configurações

Parte de `docs/api.md` (índice e convenções gerais).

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
    "modulos": ["chamados", "kanban", "papeis", "equipe", "status", "politicas", "conta", "avaliacoes", "auditoria", "chat", "chatbots", "inicio", "relatorios", "artigos", "distribuicao", "acesso", "cargos", "contatos", "clientes"],
    "mensagem_ao_resolver": "Chamado finalizado. Obrigado por falar com a gente!",
    "justificar_prazo_vencido": true,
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
  - `modulos`: módulos que o back-end já oferece. As telas escondem o que não está na lista. O módulo `acesso` (login autônomo: convites de equipe e de clientes, desvincular e transferência do Operador) entrou em 12/12/2026. O módulo `cargos` (cargos da equipe e carteira de clientes) entrou em 17/12/2026. O módulo `contatos` (rotas `/contatos`, veja a seção Contatos) entrou em 18/12/2026; as telas do time e do cliente só mostram Contatos quando ele está na lista. O módulo `clientes` (aba Clientes, rotas `/empresas-clientes/painel`, `/ficha`, `/informacoes`, `/checklist` e `/pm`) entrou em 18/12/2026 (decisão 0026); sem ele, o item Clientes some do menu do time. O objeto `permissoes` (`abrir_chamado` etc.) continua como antes.
  > A confirmar: a lista `MODULOS` (`servidor/rotas/fase1.js`) **não inclui `documentos`**. As telas de Meus documentos (menu do cliente, aba Documentos da ficha e Modelo de pastas) não dependem de módulo: o menu do cliente sempre mostra o item e as telas usam as chaves `documentos.*` e as `permissoes` devolvidas pela própria API de documentos. Não está decidido se o módulo deve entrar na lista, como `acesso` entrou.
  Com token da conta, `perfil` é `sistema` e `usuario` é `null`.
  - `mensagem_ao_resolver` e `justificar_prazo_vencido` (só para a equipe; o cliente não recebe, desde 18/12/2026): servem à caixa de solução. `mensagem_ao_resolver` é o texto que já vem escrito (política `geral.mensagem_finalizacao`). `justificar_prazo_vencido` diz se resolver com o prazo vencido pede justificativa (política `atendente.justificar_prazo_vencido`; veja `POST /tickets/{id}/resolver`).
  - `permissoes.configurar` é `true` para quem tem `admin.estrutura`. `permissoes.mudar_prioridade` e `permissoes.reabrir_e_confirmar` continuam no objeto por compatibilidade, mas as telas não usam mais: chamado não tem prioridade nas telas e nada reabre (o cliente só confirma).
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
      "ordem": 1, "ativa": true,
      "prioridade_padrao": "normal", "prioridade_cliente_top": null
    }],
    "mensagem_deflexao": "Isto resolveu seu problema?"
  }
  ```
- `prioridade_padrao` e `prioridade_cliente_top` (desde 20/12/2026, decisão 0028) só vêm para a equipe; o cliente não os recebe. `prioridade_padrao` é a prioridade do chamado aberto nesta categoria (`null` = `normal`); `prioridade_cliente_top` é a que vale quando o Helum diz que a empresa é cliente top (`null` = a padrão). Valores: `baixa`, `normal`, `alta`, `urgente` ou `critica`. Vale para chamado aberto pela tela, pela API e por e-mail.
- Erros: `401`.

> Divergência do planejado: `artigos_sugeridos` continua sendo só uma lista de links por categoria, e a `mensagem_deflexao` vem da conta. A busca de perguntas e respostas está em `GET /artigos` (seção "Base de conhecimento (FAQ) por produto"). Ainda não há métrica de deflexão por artigo.

## Configuração

Escrita só com a permissão `admin.estrutura` (e token da conta). Leitura: veja a coluna "Lê". Desativar é `PATCH` com `"ativa": false`. `DELETE` só existe onde indicado e responde `204`.

| Recurso | Lê | Campos (obrigatórios em negrito na criação) | DELETE |
| --- | --- | --- | --- |
| `/filas` | time | **nome**, **nivel**, ativa | Não |
| `/categorias` | todos (`GET` em "Usuário e categorias") | **nome**, descricao, **nivel_padrao**, **fila_padrao_id**, campos_extras_schema (lista), artigos_sugeridos (lista), prioridade_padrao (ou `null`), prioridade_cliente_top (ou `null`), ordem, ativa | Não |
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
- Resposta `200`: `{ "dias_encerramento_auto": 5, "dias_reabertura": 7, "tamanho_max_anexo_mb": 20, "limite_requisicoes_min": 600, "mensagem_deflexao": null, "url_chamado_modelo": null, "bloquear_cnpj_irregular": false, "prorrogacao_visivel_cliente": true, "atualizado_em": "…" }`. `dias_reabertura` não reabre nada (nada reabre desde 18/12/2026): é o prazo em dias para o chamado Resolvido sem confirmação fechar sozinho. O nome da coluna ficou; as telas chamam de "Encerrar Resolvido sem confirmação após".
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
- Desativar (`ativo: false`) uma pessoa ativa devolve o que estava aberto no nome dela, como `POST /equipe/{id}/desvincular` (desde 18/12/2026): chamados para a distribuição, contatos para a PM do cliente, troca de PM no histórico da empresa.
- Requisição: `curl -X PATCH $BASE/admin/equipe/3b7e0000-0000-4000-8000-000000000003 -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "ativo": false }'`
- Resposta: `GET` `200` com `{ "dados": [{ "id": "…", "nome": "Ana Atendente", "email": "ana@exemplo.com", "perfil": "atendente", "papel_id": "…", "papel_nome": "Atendente", "ativo": true, "status": "online", "filas": ["…"], "cargos": [{ "id": "…", "nome": "Project Manager" }], "ultimo_acesso_em": "…", "chamados_abertos": 3, "chats_ativos": 1, "limite_chats": 3 }] }`. `POST` `201` e `PATCH` `200` devolvem o usuário nesse formato. `cargos` (desde 17/12/2026) é a lista de cargos da pessoa, vazia para quem ainda não tem; quem define é `PUT /equipe/{id}/cargos`.
- Erros: `400 validacao` (e-mail, `papel_id` ou `filas` inválidos), `403 sem_permissao` (inclui os limites acima e trocar o próprio papel), `404`, `409 conflito` (desativar o próprio acesso; atribuir o papel Dono; e-mail ou `id_externo` já usado), `409 dono_protegido`, `409 equipe_em_outra_empresa`.

### GET, PUT /admin/politicas, /admin/conta, /admin/chat-config, /admin/seguranca e /admin/inativos

- Perfis: `admin.conta` para `politicas`, `conta` e `seguranca`; `admin.estrutura` para `chat-config` e `inativos`.
- O GET devolve os valores padrão misturados com os gravados. O PUT aceita só chaves conhecidas, junta com o que já existe **no banco** (desde 18/12/2026: quem salva a distribuição ao mesmo tempo não perde o que mudou) e devolve o resultado. A tela envia só as chaves que a pessoa mudou. Tipo diferente do padrão dá `400 validacao` (com `campo`).
- `politicas`: chaves como `cliente.ver_prazo`, `cliente.pode_encerrar`, `avaliacao.nps`, `avaliacao.dias_para_responder`, `atendente.justificar_prazo_vencido`, `email.notificar_resposta`. Lista completa em `POLITICAS_PADRAO` (`rotas/fase1.js`). Chave que não está na lista é ignorada. Saíram em 18/12/2026, por decisão do usuário: `cliente.pode_definir_prioridade`, `cliente.exigir_categoria`, `cliente.membros_veem_chamados_da_empresa`, `reabertura.permitida`, `reabertura.dias`, `geral.remover_avaliacao_ao_reabrir`, `geral.mascarar_senhas`, `geral.anexo_max_mb`, `atendente.ve_todas_filas`, `atendente.pode_encerrar_chamado`, `atendente.aprovacao_gestor_para_encerrar`, `atendente.cronometro` e as de chamados por e-mail (`email.criar_chamado_de_novos_remetentes`, `email.apenas_clientes_cadastrados`, `email.confirmacao_ao_criar`, `email.reabrir_fechado_com_resposta`, `email.usar_copias`, `email.ocultar_copias`, `email.notificar_reaberto`).
- `conta`: `nome`, `responsavel`, `email`, `telefone`, `site`, `segmento`, `colaboradores`, `idioma`, `fuso` (fuso IANA, como `America/Sao_Paulo`; fuso inválido dá `400` no campo `fuso`), `formato_data`, `marca_cor` (`#RRGGBB`), `marca_logo_url`. O PUT também atualiza nome, marca e fuso da própria conta.
- `chat-config`: aparência, horário, limite de chats por atendente e motivos de pausa do chat. Desde a fase 2 o PUT valida `chatbot_id` (uuid de um chatbot da conta, ou `null`), `horario_inicio` e `horario_fim` (`HH:MM`), `limite_chats_por_atendente` (inteiro de 1 a 20) e `dias` (inteiros de 0, domingo, a 6, sábado). O chat usa esses valores (seção "Chat ao vivo e chatbots").
- `seguranca`: `sessao_minutos`, `exigir_2fa_admin`, `bloquear_apos_tentativas`.
- `inativos`: `ativo`, `aguardando_cliente_dias` (grava `dias_encerramento_auto`) e `resolvido_dias` (grava `dias_reabertura`); inteiros positivos.
- Requisição: `curl -X PUT $BASE/admin/politicas -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "cliente.pode_encerrar": true }'`
- Resposta `200`: `{ "cliente.pode_encerrar": true, "cliente.ver_prazo": true, "…": "…" }`
- Erros: `400 validacao`, `403 sem_permissao`.

> Atenção: desde 18/12/2026 a API **aplica** todas as chaves de `politicas`, uma a uma:
>
> | Chave (padrão) | O que faz |
> | --- | --- |
> | `cliente.ver_prazo` (ligada) | Desligada, o cliente não vê a previsão de retorno: `sla.vence_em` vem `null` no chamado, na abertura e nos e-mails, e a prorrogação some do detalhe e não gera aviso |
> | `cliente.ver_historico_status` (ligada) | Liga o campo `historico_status` no detalhe do chamado do cliente |
> | `cliente.pode_encerrar` (desligada) | Libera `POST /tickets/{id}/encerrar` e o campo `pode_encerrar` |
> | `avaliacao.chamado_ao_finalizar` (ligada) | Desligada, `POST /tickets/{id}/avaliar` responde `409 desativado` |
> | `avaliacao.nps` (ligada) | Desligada, a pergunta de 0 a 10 some da tela e o `nps` enviado é guardado como `null` |
> | `avaliacao.dias_para_responder` (7; 0 é sem limite) | Passado o prazo, `avaliar` responde `409 transicao_invalida` ("O prazo para avaliar este chamado acabou.") |
> | `avaliacao.chat_ao_finalizar` (ligada) e `atendente.pode_transferir_chat` (ligada) | Valem para o chat (veja a seção Chat) |
> | `atendente.justificar_prazo_vencido` (ligada) | Exige `justificativa` ao resolver com o prazo vencido; vira nota interna. Não vale para o token da conta |
> | `atendente.email_ao_ser_atribuido` (ligada) | Desligada, quem recebe um chamado não ganha e-mail (o aviso no sino continua). Aplicada no banco (`enfileirar_email`) |
> | `email.notificar_criacao`, `email.notificar_resposta`, `email.notificar_status`, `email.notificar_resolvido` (ligadas) | Desligada, o cliente não recebe o e-mail daquele tipo (o aviso no sino continua). `notificar_criacao` vale só para o chamado que o time abriu: a confirmação de quem abriu sai sempre. `notificar_status` cobre aguardando resposta, lembrete, prazo alterado e encerrado. Aplicadas no banco |
> | `geral.mensagem_finalizacao` | O texto que já vem escrito na caixa de solução (`mensagem_ao_resolver` em `GET /me`) |
> | `geral.atribuicao_automatica` e `distribuicao.*` | Distribuição automática, editada em Administração › Distribuição |
>
> Chave nova que a conta nunca salvou vale como o padrão da tabela. `seguranca` e `chat-config` continuam sendo só salvos (por exemplo, `sessao_minutos` não muda a duração da sessão, que continua 60 minutos). `seguranca` também é só salva (por exemplo, `sessao_minutos` não muda a duração da sessão, que continua 60 minutos).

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
- **Devolução** (desde 18/12/2026, `servidor/redistribuir.js`): quando alguém sai da equipe (desativar, desvincular, anonimizar ou sincronizar como inativo/cliente) ou perde o cargo Encarregado, os chamados abertos dele ficam sem responsável e passam de novo por esta distribuição (gatilho `saida`, evento `responsavel` com o motivo "Saiu da equipe" ou "Deixou o cargo Encarregado"). Sem ninguém para receber, os membros da fila são avisados (`chamado_aberto`). Os contatos vão para a PM do cliente (veja Cargos e carteira).
- Evento gravado: `responsavel`, sem autor (aparece como "sistema"), com `de` vazio, `para` = id do escolhido e `dados` = `{ "automatico": true, "regra": "carteira", "modo": "rodizio", "gatilho": "abertura", "motivo": "Distribuição automática" }`. `regra` é `carteira` ou `fila` (eventos gravados antes de 17/12/2026 podem ter `pm_da_carteira` ou `pm`). `gatilho` é `abertura`, `escalacao` ou `manual` (botão "Distribuir agora"). O escolhido recebe a notificação `atribuido`.
- Onde fica: em `configuracoes_conta.politicas`, nas chaves `geral.atribuicao_automatica` (modo), `distribuicao.somente_online`, `distribuicao.limite_por_atendente` e `distribuicao.ao_escalar`. Padrões em `POLITICAS_PADRAO` (`rotas/fase1.js`). Sem migration.

#### GET /admin/distribuicao

- Requisição: `curl $BASE/admin/distribuicao -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  {
    "config": { "modo": "rodizio", "somente_online": true, "limite_por_atendente": 10, "ao_escalar": true },
    "pela_carteira": true,
    "filas": [{
      "id": "…", "nome": "Básico", "nivel": "N1", "sem_responsavel": 2,
      "proximo": { "id": "…", "nome": "Ana Atendente" },
      "membros": [{ "id": "…", "nome": "Ana Atendente", "status": "online", "abertos": 3,
                    "ultima_atribuicao": "2026-12-10T12:00:00Z", "atende_chamados": true, "pode_receber": true }]
    }]
  }
  ```
- Só filas ativas, ordenadas por nível e nome. `proximo` é `null` quando a distribuição está desligada ou ninguém pode receber. `pode_receber` é falso para quem não passa em `somente_online` ou `limite_por_atendente`, ou para quem não tem cargo de chamados (`atende_chamados` falso: o painel lista a pessoa, mas ela não recebe). `sem_responsavel` conta os chamados abertos da fila sem responsável.
- `pela_carteira` (desde 18/12/2026): `true` quando alguém que responde chamados (Encarregado) está em alguma carteira. Então há quem receba mesmo com o modo `desativada`, e "Distribuir agora" fica liberado (sem isso, `POST /admin/distribuicao/executar` responde `409 distribuicao_desativada`). A tela usa o campo para explicar que, com a distribuição da fila desligada, o chamado vai só para o Encarregado da carteira.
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
- Regras (desde 18/12/2026): a tela só oferece a nota quando `avaliacao.pode` do detalhe é verdadeiro. Com `avaliacao.nps` desligada, o `nps` enviado não é guardado. Passados os `avaliacao.dias_para_responder` dias, a API recusa.
- Erros: `400 validacao`, `403 sem_permissao` (não é cliente), `404`, `409 transicao_invalida` (só Resolvido ou Fechado, ou o prazo para avaliar acabou), `409 desativado` (política `avaliacao.chamado_ao_finalizar` desligada).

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
- Parâmetro (opcional, desde 18/12/2026): `usuario_id` (uuid) limita aos acessos de uma pessoa; id inválido dá `400 validacao`. Pelo id, porque há nomes iguais.
- Requisição: `curl "$BASE/admin/log-acessos?usuario_id=3b7e0000-0000-4000-8000-000000000003" -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id": "…", "usuario_id": "…", "usuario_nome": "Ana Atendente", "perfil": "atendente", "acao": "Login (SSO)", "ip": "203.0.113.10", "dispositivo": "Mozilla/5.0", "criado_em": "…", "sucesso": true }] }`. Últimos 300 acessos. Valores ausentes viram "—". Além de `Login (SSO)`, o login próprio grava `Login`, `Login (convite aceito)`, `Login (convite de cliente aceito)`, `Troca de empresa` e `Tentativa recusada (… usuário desativado)`. O IP vem do cabeçalho interno `x-ip-cliente` (veja `docs/arquitetura.md`).
- Erros: `403 sem_permissao`.

### GET /admin/auditoria

- Perfis: permissão `admin.logs`.
- Requisição: `curl $BASE/admin/auditoria -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id": "…", "quando": "…", "quem": "Ana Atendente", "chamado": 12, "acao": "escalado", "de": "N1", "para": "N2" }] }`. Últimos 300 eventos dos chamados (`ticket_eventos`); `quem` é "Sistema" quando não há autor.
- Erros: `403 sem_permissao`.

> Atenção: a auditoria cobre só eventos de chamados. Mudanças de papéis, políticas e configurações não são registradas nela.
