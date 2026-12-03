# Modelo de dados

Banco: PostgreSQL (Supabase), schema `tickets`. Migrations em `supabase/migrations/` (de `20261130000100` a `20261203000100`). Decisão em `docs/decisoes/0003-schema-tickets-e-rls.md`.

## Regras gerais

- Toda tabela tem `conta_id`, exceto `contas`, que é a própria conta. Em `configuracoes_conta` e `ticket_contadores`, `conta_id` é a chave primária.
- Chave primária `id` do tipo `uuid` (`gen_random_uuid()`), salvo onde indicado.
- Datas em `timestamptz` (UTC). Fuso padrão `America/Sao_Paulo`.
- Todas as tabelas têm `criado_em` e `atualizado_em` (gatilho `definir_atualizado_em`), exceto `ticket_eventos`, `pausas`, `avaliacoes`, `log_acessos` e `relatorios_personalizados`, que são registros e não têm `atualizado_em` (`pausas` nem tem `criado_em`: usa `inicio` e `fim`). As tabelas de ligação `empresa_produtos` e `artigo_produtos` também não têm `atualizado_em`, nem `id` próprio: a chave primária é o par de ids (`artigo_produtos` não tem `criado_em`).
- Cada tabela com `conta_id` tem `unique (conta_id, id)`. Ele serve de alvo para chaves estrangeiras compostas `(conta_id, x_id)`. Assim o banco recusa referência a registro de outra conta (erro `23503`).
- Índices únicos sempre incluem `conta_id`.
- Row Level Security (RLS) ativa em todas as tabelas, com a política `isolamento_conta`. Veja `docs/arquitetura.md`.
- Chamados nunca são apagados: o papel da API não tem `DELETE` em `tickets`, `ticket_mensagens` e `ticket_anexos`.

## Tipos (enums)

| Tipo | Valores |
| --- | --- |
| nivel_suporte | N1, N2, N3 (para o usuário: Básico, Intermediário e Avançado; veja `docs/arquitetura.md`) |
| status_ticket | novo, em_atendimento, aguardando_cliente, resolvido, fechado |
| prioridade_ticket | baixa, normal, alta, urgente |
| perfil_usuario | cliente, atendente, gestor |
| tipo_mensagem | publica, nota_interna, sistema |
| origem_ticket | tela, api, email, chat |
| tipo_evento | criado, status, nivel, responsavel, prioridade, sla_recalculado, sla_alerta, sla_vencido, reaberto, mensagem |

## Contas, empresas e usuários

### contas

Empresa que usa o sistema. Única tabela sem `conta_id`.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| nome | text | Obrigatório |
| slug | text | Único. Só minúsculas, números e hífen |
| plano | text | Padrão `padrao` |
| ativa | boolean | Padrão `true` |
| marca_logo_url | text | Opcional |
| marca_cor | text | Opcional. Formato `#RRGGBB` |
| fuso_padrao | text | Padrão `America/Sao_Paulo` |
| token_api_hash | text | Único. Só o hash SHA-256 (hex) do token da conta |
| sso_segredo_id | uuid | Id do segredo do SSO (HS256) no Supabase Vault. O segredo não fica na tabela |
| criado_em, atualizado_em | timestamptz | |

> Divergência do planejado: o escopo previa `marca` e `token_api`. O código tem `marca_logo_url`, `marca_cor`, `token_api_hash` (nunca o token) e `sso_segredo_id`.

### empresas_clientes

Empresas atendidas pela conta.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| id_externo | text | Id na plataforma de origem |
| nome | text | |
| ativa | boolean | Padrão `true` |

Únicos: `(conta_id, id_externo)`, `(conta_id, id)`.

### usuarios

Usuários por referência. O login vem da plataforma de origem.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| id_externo | text | Id na plataforma de origem |
| empresa_cliente_id | uuid | FK composta `(conta_id, empresa_cliente_id)` para `empresas_clientes`. Opcional |
| nome, email | text | |
| perfil | perfil_usuario | cliente, atendente ou gestor |
| ativo | boolean | Padrão `true` |
| ultimo_acesso_em | timestamptz | Opcional |
| papel_id | uuid | FK composta `(conta_id, papel_id)` para `papeis`. Opcional. O gatilho `usuarios_papel_padrao` preenche no insert, para quem não é cliente: gestor recebe Administrador, atendente recebe Atendente |
| status_atendimento | text | `online`, `pausa` ou `offline`. Padrão `offline` |
| pausa_motivo | text | Motivo da pausa atual. Opcional |

Únicos: `(conta_id, id_externo)`, `(conta_id, id)`.
Índice: `usuarios_empresa_idx (conta_id, empresa_cliente_id)`.
Check `usuarios_empresa_por_perfil`: o perfil é `cliente` se, e somente se, `empresa_cliente_id` está preenchida. Atendente e gestor não têm empresa.

## Configuração por conta

### configuracoes_conta

Uma linha por conta (PK `conta_id`, FK `contas`).

| Coluna | Tipo | Padrão | Observação |
| --- | --- | --- | --- |
| dias_encerramento_auto | integer | 5 | Maior que 0. Dias úteis em "Aguardando cliente" até fechar |
| dias_reabertura | integer | 7 | Maior que 0. Dias corridos para reabrir "Resolvido" |
| tamanho_max_anexo_mb | integer | 20 | Entre 1 e 50 |
| mensagem_deflexao | text | Texto padrão ("Você já olhou o nosso tutorial?...") | Mensagem de deflexão |
| limite_requisicoes_min | integer | 600 | Maior que 0. Limite de requisições por minuto da conta (todos os usuários e o token somados) |
| politicas | jsonb | `{}` | Objeto. Políticas da conta (chaves como `reabertura.permitida`). O que falta usa o padrão do código (`POLITICAS_PADRAO`) |
| dados_conta | jsonb | `{}` | Objeto. Dados da empresa (responsável, telefone, site, idioma etc.) |
| chat_config | jsonb | `{}` | Objeto. Configuração do chat (aparência, horário, limite por atendente, `chatbot_id`). A API do chat lê daqui; o que falta usa o padrão do código (`CHAT_PADRAO`) |
| seguranca | jsonb | `{}` | Objeto. Sessão, 2FA e bloqueio (guardados; ainda não aplicados) |
| url_chamado_modelo | text | Nulo | Modelo do link do chamado nos e-mails. Precisa conter `{id}`, trocado pelo id do chamado (ex.: `https://app.exemplo.com/suporte/chamados/{id}`). Sem ele, o e-mail sai sem link |

### calendarios

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| nome | text | Único por conta |
| fuso | text | Padrão `America/Sao_Paulo` |
| padrao | boolean | Padrão `false` |

Únicos: `(conta_id, nome)`, `(conta_id, id)`. Índice único parcial `calendarios_um_padrao_por_conta (conta_id) where padrao`: no máximo um calendário padrão por conta.

### calendario_turnos

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id, calendario_id | uuid | FK composta para `calendarios`, `on delete cascade` |
| dia_semana | smallint | 0 a 6. **0 = domingo**, 6 = sábado |
| inicio, fim | time | `fim` maior que `inicio` |

Índice: `calendario_turnos_idx (conta_id, calendario_id, dia_semana, inicio)`.

### feriados

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id, calendario_id | uuid | FK composta para `calendarios`, `on delete cascade` |
| data | date | |
| descricao | text | |
| recorrente_anual | boolean | Padrão `false`. Se `true`, vale todo ano no mesmo dia e mês |

Único: `(conta_id, calendario_id, data)`.

### filas

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| nome | text | Único por conta. Nome padrão das contas novas: Básico, Intermediário e Avançado |
| nivel | nivel_suporte | Código do nível (N1, N2 ou N3) |
| ativa | boolean | Padrão `true` |

Únicos: `(conta_id, nome)`, `(conta_id, id)`.

### fila_membros

Quem atende cada fila. PK `(fila_id, usuario_id)`.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| conta_id | uuid | Parte das FKs compostas |
| fila_id | uuid | FK composta para `filas`, `on delete cascade` |
| usuario_id | uuid | FK composta para `usuarios` |
| ativo | boolean | Padrão `true` |

Índice: `fila_membros_usuario_idx (conta_id, usuario_id)`.

### politicas_sla

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| nivel | nivel_suporte | |
| prioridade | prioridade_ticket | Nulo = vale para todas as prioridades |
| prazo_resolucao_min | integer | Maior que 0. Em minutos úteis |
| prazo_primeira_resposta_min | integer | Maior que 0. Nulo = sem prazo |
| alerta_percentual | integer | Padrão 80. Entre 1 e 100 |
| calendario_id | uuid | FK composta para `calendarios` |
| ativa | boolean | Padrão `true` |

Único: `(conta_id, id)`. Índice único parcial `politicas_sla_ativa_unica (conta_id, nivel, prioridade) where ativa`, com nulos tratados como iguais: uma política ativa por conta, nível e prioridade.

> Divergência do planejado: o escopo previa `prazo_resolucao_horas`. O código guarda `prazo_resolucao_min` (minutos) e acrescenta `prioridade`, `prazo_primeira_resposta_min` e `ativa`.

### categorias

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| nome | text | Único por conta |
| descricao | text | Opcional |
| nivel_padrao | nivel_suporte | |
| fila_padrao_id | uuid | FK composta para `filas` |
| campos_extras_schema | jsonb | Lista (array). Itens: `{chave, rotulo, tipo, obrigatorio}`. Padrão `[]` |
| artigos_sugeridos | jsonb | Lista (array). Itens: `{titulo, url}`. Padrão `[]` |
| ordem | integer | Padrão 0 |
| ativa | boolean | Padrão `true` |

Únicos: `(conta_id, nome)`, `(conta_id, id)`.

> Divergência do planejado: o escopo chamava a coluna de `campos_extras`. Na categoria ela é `campos_extras_schema`. O nome `campos_extras` existe em `tickets`, com os valores preenchidos.

### respostas_padrao

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| titulo | text | |
| corpo | text | Aceita as variáveis `{{cliente_nome}}` e `{{numero}}` |
| categoria_id | uuid | FK composta para `categorias`. Opcional |
| ativa | boolean | Padrão `true` |

Único: `(conta_id, id)`.

## Chamados

### ticket_contadores

Numeração do chamado por conta. PK `conta_id` (FK `contas`).

| Coluna | Tipo | Observação |
| --- | --- | --- |
| ultimo_numero | integer | Padrão 0 |

O gatilho `tickets_numero` (antes do `insert` em `tickets`) cria ou incrementa a linha da conta. A linha fica travada durante o `update`, então duas aberturas ao mesmo tempo na mesma conta não recebem o mesmo número.

> Divergência do planejado: tabela nova, não prevista no escopo.

### tickets

Tabela central.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| numero | integer | Atribuído pelo gatilho. Único por conta |
| empresa_cliente_id | uuid | FK composta para `empresas_clientes` |
| aberto_por_id | uuid | FK composta para `usuarios`. **Nulo = aberto pelo sistema** (token da conta) |
| assunto | text | De 5 a 150 caracteres |
| descricao | text | Mínimo de 10 caracteres |
| categoria_id | uuid | FK composta para `categorias` |
| nivel | nivel_suporte | |
| fila_id | uuid | FK composta para `filas` |
| status | status_ticket | Padrão `novo` |
| prioridade | prioridade_ticket | Padrão `normal` |
| responsavel_id | uuid | FK composta para `usuarios`. Opcional |
| campos_extras | jsonb | Objeto. Padrão `{}` |
| sla_politica_id | uuid | FK composta para `politicas_sla`. Opcional |
| sla_inicio_em | timestamptz | Início do trecho de contagem atual (abertura, retomada, escalação ou reabertura) |
| sla_vence_em | timestamptz | |
| sla_alerta_em | timestamptz | Instante do alerta, pré-calculado para o job não recalcular a cada minuto |
| sla_pausado_em | timestamptz | |
| sla_minutos_consumidos | integer | Padrão 0. Minutos úteis gastos antes do trecho atual |
| sla_alerta_enviado | boolean | Padrão `false` |
| sla_vencido | boolean | Padrão `false` |
| lembrete_enviado | boolean | Padrão `false`. Lembrete ao cliente na metade do prazo de encerramento automático |
| primeira_resposta_em, resolvido_em, fechado_em | timestamptz | |
| motivo_fechamento | text | |
| reaberto_qtd | integer | Padrão 0 |
| origem | origem_ticket | Padrão `tela` |
| ticket_principal_id | uuid | FK composta para `tickets`. Reservado para mesclar chamados (fase 3) |

Únicos: `(conta_id, numero)`, `(conta_id, id)`.
Índices: `tickets_fila_sla_idx (conta_id, status, sla_vence_em)`, `tickets_fila_status_idx (conta_id, fila_id, status)`, `tickets_empresa_idx (conta_id, empresa_cliente_id)`, `tickets_responsavel_idx (conta_id, responsavel_id, status)`.

> Divergência do planejado: colunas novas `sla_inicio_em`, `sla_alerta_em`, `sla_alerta_enviado`, `sla_vencido`, `sla_politica_id`, `lembrete_enviado`, `motivo_fechamento`, `campos_extras`, `origem` e `ticket_principal_id`. A coluna `aberto_por` do escopo é `aberto_por_id`.

> A confirmar: o uso das colunas de SLA depende do motor de SLA (etapa 3). Nesta etapa só existem as colunas.

### ticket_mensagens

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id, ticket_id | uuid | FK composta para `tickets` |
| autor_id | uuid | FK composta para `usuarios`. Nulo = mensagem do sistema |
| tipo | tipo_mensagem | publica, nota_interna ou sistema |
| corpo | text | Mínimo de 1 caractere |
| corpo_mascarado | boolean | Padrão `false`. `true` se algum segredo foi mascarado antes de gravar |

Único: `(conta_id, id)`. Índice: `ticket_mensagens_ticket_idx (conta_id, ticket_id, criado_em)`.

Nota interna nunca vai para o cliente. O banco guarda as notas na mesma tabela. O filtro é responsabilidade da API (implementado: `docs/permissoes.md`).

### ticket_anexos

Arquivo guardado no Supabase Storage. O banco guarda só a referência.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id, ticket_id | uuid | FK composta para `tickets` |
| mensagem_id | uuid | FK composta para `ticket_mensagens`. Nulo enquanto o anexo foi enviado mas ainda não ligado a uma mensagem |
| nome_arquivo | text | |
| chave_storage | text | Único. Caminho no bucket privado |
| tamanho_bytes | bigint | 0 ou mais |
| tipo_mime | text | |
| enviado_por_id | uuid | FK composta para `usuarios`. Opcional |

Único: `(conta_id, id)`. Índice: `ticket_anexos_ticket_idx (conta_id, ticket_id)`.

> Divergência do planejado: o escopo previa `mensagem_id`, `url` e `tamanho`. O código tem `ticket_id` (obrigatório), `enviado_por_id`, `chave_storage` e `tamanho_bytes`. O `mensagem_id` ficou opcional.

### ticket_eventos

Histórico e auditoria. **Imutável.**

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id, ticket_id | uuid | FK composta para `tickets` |
| autor_id | uuid | FK composta para `usuarios`. Nulo = sistema |
| tipo | tipo_evento | |
| de, para | text | Valor anterior e novo |
| dados | jsonb | Padrão `{}` |
| criado_em | timestamptz | Não há `atualizado_em` |

Índice: `ticket_eventos_ticket_idx (conta_id, ticket_id, criado_em)`.
O gatilho `ticket_eventos_imutavel` recusa `UPDATE` e `DELETE`, e `ticket_eventos_sem_truncate` recusa `TRUNCATE` (erro `P0001`). Vale até para o dono das tabelas. O papel da API só tem `SELECT` e `INSERT`.

### notificacoes

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id, usuario_id | uuid | FK composta para `usuarios` |
| ticket_id | uuid | FK composta para `tickets`. Opcional |
| tipo | text | |
| lida | boolean | Padrão `false` |

Índice: `notificacoes_usuario_idx (conta_id, usuario_id, lida, criado_em desc)`.

> Divergência do planejado: tabela não listada na versão anterior deste documento.

### email_envios

Fila de e-mails das notificações. Migration `20261130000900_emails.sql`. Fluxo em `docs/arquitetura.md`. A API (`tickets_api`) lê, insere e altera só a coluna `para` (para a anonimização LGPD).

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| notificacao_id | uuid | FK `notificacoes`. Opcional |
| usuario_id | uuid | FK composta para `usuarios` |
| ticket_id | uuid | FK composta para `tickets`. Opcional |
| para | text | E-mail do usuário no momento do enfileiramento |
| remetente_nome | text | Nome da conta |
| assunto, corpo | text | Texto pronto. Sem conteúdo de mensagem nem de nota interna |
| status | text | `pendente` (padrão), `enviando`, `enviado` ou `falhou` |
| tentativas | integer | Padrão 0. Soma a cada reserva para envio |
| proxima_tentativa_em | timestamptz | Padrão agora. Só envia quando já passou |
| ultimo_erro | text | Até 500 caracteres. Só a mensagem do erro |
| enviado_em | timestamptz | Preenchido ao enviar |
| criado_em, atualizado_em | timestamptz | |

Índice: `email_envios_fila_idx (status, proxima_tentativa_em)`. RLS com a política `isolamento_conta`.

> Atenção: o índice `email_envios_fila_idx` não começa por `conta_id`. É de propósito: o job de envio lê a fila de todas as contas.

> Divergência do planejado: tabela não prevista na versão anterior deste documento. Também não há chave composta `(conta_id, id)` única nem FK composta para `notificacoes` (a FK é só por `notificacao_id`).

### limite_requisicoes

Contador do limite de requisições. Migration `20261130001000_lgpd_limite_saude.sql`.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| conta_id | uuid | FK `contas`. PK com `janela` |
| janela | timestamptz | Início do minuto. PK com `conta_id` |
| contagem | integer | Requisições da conta nessa janela. Padrão 0 |

RLS ligada e sem política nem permissão para a API: só a função `consumir_requisicao` (`security definer`) mexe na tabela. O job `tickets-limpar-limites` apaga janelas com mais de 1 hora, de hora em hora (minuto 7).

> Divergência do planejado: tabela sem `criado_em` e `atualizado_em`. É um contador, não um registro de negócio.

## Papéis, atendimento e avaliações (fase 1 do sistema completo)

### papeis

Papéis e permissões da conta. Migration `20261201000100_papeis_politicas_avaliacoes.sql`.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| nome | text | Único por conta |
| descricao | text | Padrão vazio |
| sistema | boolean | `true` nos 4 papéis padrão, que não podem ser apagados. Padrão `false` |
| permissoes | text[] | Chaves de permissão (as 16 de `docs/permissoes.md`). Padrão vazio |
| criado_em, atualizado_em | timestamptz | |

Únicos: `(conta_id, nome)`, `(conta_id, id)`. Quem valida as chaves é a API, não o banco.

### pausas

Pausas dos atendentes (status `pausa` em `PUT /me/status`).

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | |
| usuario_id | uuid | FK composta `(conta_id, usuario_id)` para `usuarios` |
| motivo | text | |
| inicio | timestamptz | Padrão `now()` |
| fim | timestamptz | Nulo enquanto a pausa está aberta |

Índice: `pausas_usuario_idx (conta_id, usuario_id, inicio desc)`.

### avaliacoes

Avaliação do atendimento (nota de 1 a 5, NPS de 0 a 10 e comentário). Uma por chamado e uma por conversa de chat.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | |
| origem | text | `chamado` ou `chat` |
| ticket_id | uuid | FK composta para `tickets`. Obrigatório se a origem é `chamado`, e só nela (check) |
| chat_id | uuid | FK composta `(conta_id, chat_id)` para `chats` (fase 2). Obrigatório se a origem é `chat`, e só nela (check) |
| usuario_id | uuid | Quem avaliou. FK composta para `usuarios` |
| atendente_id | uuid | Quem foi avaliado. FK composta para `usuarios` |
| nota | smallint | De 1 a 5 |
| nps | smallint | De 0 a 10. Opcional |
| comentario | text | Opcional |
| criado_em | timestamptz | |

Índices: `avaliacoes_um_por_chamado` (único em `(conta_id, ticket_id)` onde `origem = 'chamado'`), `avaliacoes_um_por_chat` (único em `(conta_id, chat_id)` onde `origem = 'chat'`; uma avaliação por conversa) e `avaliacoes_periodo_idx (conta_id, criado_em desc)`.

### log_acessos

Log de acessos (login pelo SSO, com sucesso ou recusado).

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| usuario_id | uuid | FK composta para `usuarios`. Nulo se não houve usuário (token recusado) |
| usuario_nome, perfil | text | Cópia do momento do acesso |
| acao | text | Ex.: `Login (SSO)` |
| ip | text | Até 64 caracteres |
| dispositivo | text | `User-Agent`, até 200 caracteres |
| sucesso | boolean | |
| criado_em | timestamptz | |

Índice: `log_acessos_idx (conta_id, criado_em desc)`. A API só lê (`select`); quem grava é a função `registrar_acesso`.

RLS por `conta_id` (política `isolamento_conta`) nas quatro tabelas. A API pode ler, inserir, alterar e apagar `papeis` e `avaliacoes`; ler, inserir e alterar `pausas`; só ler `log_acessos`.

## Chat e chatbots (fase 2 do sistema completo)

Migration `20261201000200_chat_chatbots.sql`. Também acrescenta `chat` ao enum `origem_ticket` (chamado aberto pelo chat) e a chave estrangeira de `avaliacoes.chat_id`.

### chatbots

Chatbots da conta. O bot em uso no widget fica em `configuracoes_conta.chat_config.chatbot_id`.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| nome | text | De 1 a 80 caracteres |
| ativo | boolean | Padrão `false` |
| inicio | text | Id do bloco inicial |
| blocos | jsonb | Lista (array) de blocos. Tipos: `mensagem`, `menu`, `pergunta`, `artigo`, `transferir`, `abrir_chamado`, `encerrar`. Quem valida a estrutura é a API (`validarChatbot`), não o banco |
| criado_em, atualizado_em | timestamptz | `atualizado_em` muda por gatilho |

Único: `(conta_id, id)`.

### chat_contadores

Numeração das conversas por conta. Uma linha por conta (PK `conta_id`, FK `contas`), coluna `ultimo_numero`. O gatilho `chats_numero` (função `atribuir_numero_chat`, `security definer`) incrementa a cada conversa nova. A API só lê.

### chats

Conversas do chat ao vivo.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| numero | integer | Sequencial por conta, definido pelo gatilho. Único por conta |
| cliente_id | uuid | FK composta para `usuarios` |
| fila_id | uuid | FK composta para `filas`. Nulo enquanto fala com o bot |
| atendente_id | uuid | FK composta para `usuarios`. Nulo até alguém aceitar |
| status | text | `bot` (com o chatbot), `espera` (na fila), `em_atendimento`, `encerrado` ou `abandonado` (cliente saiu da fila). Padrão `bot` |
| entrou_fila_em, atendido_em, encerrado_em | timestamptz | `entrou_fila_em` é obrigatório em `espera`; `atendente_id` é obrigatório em `em_atendimento` (checks) |
| ticket_id | uuid | FK composta para `tickets`. Preenchido quando a conversa vira chamado |
| chatbot_id | uuid | FK composta para `chatbots` (`on delete set null` na coluna) |
| bot_passo | text | Bloco em que o bot espera resposta |
| bot_respostas | jsonb | Objeto com as respostas dos blocos `pergunta` (variável e valor). Padrão `{}` |
| lida_atendente_ate | timestamptz | Até quando o atendente leu (base das mensagens não lidas) |
| resolvido_pelo_bot | boolean | `true` quando o bot encerrou sozinho. Padrão `false` |
| criado_em, atualizado_em | timestamptz | |

Únicos: `(conta_id, numero)` e `(conta_id, id)`. Índices: `chats_fila_idx` (fila de espera por ordem de chegada), `chats_atendente_idx` (conversas em atendimento de cada atendente), `chats_cliente_idx`, `chats_encerrados_idx` e `chats_um_aberto_por_cliente` (único em `(conta_id, cliente_id)` onde o status é `bot`, `espera` ou `em_atendimento`: um chat aberto por cliente).

### chat_mensagens

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | Parte da FK composta `(conta_id, chat_id)` para `chats` |
| chat_id | uuid | |
| autor | text | `cliente`, `atendente`, `bot` ou `sistema` |
| autor_id | uuid | FK composta para `usuarios`. Nulo para bot e sistema |
| autor_nome | text | Cópia do nome no momento |
| texto | text | Até 5000 caracteres |
| opcoes | jsonb | Lista de opções de menu do bot. Opcional |
| criado_em | timestamptz | Padrão `clock_timestamp()` (e não `now()`), para manter a ordem de várias mensagens na mesma transação (bot e sistema) |

Índice: `chat_mensagens_chat_idx (conta_id, chat_id, criado_em)`.

RLS por `conta_id` (política `isolamento_conta`) nas quatro tabelas. A API pode ler, inserir, alterar e apagar `chatbots`; ler, inserir e alterar `chats`; só ler e inserir `chat_mensagens` (**não apaga mensagens**); só ler `chat_contadores`.

## Relatórios (fase 3 do sistema completo)

Migration `20261201000300_relatorios.sql`. Os KPIs e relatórios **não** têm tabela própria: a API lê as tabelas de chamados, chats, avaliações, pausas e log de acessos do período e calcula em `supabase/functions/_shared/metricas.ts` (decisão 0010). A migration cria só a tabela dos relatórios personalizados salvos e índices para as leituras por período.

### relatorios_personalizados

Relatórios personalizados salvos (fonte, agrupamento, métrica e período). As combinações válidas estão em `docs/api.md` (seção "Indicadores e relatórios").

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK para `contas` |
| nome | text | De 1 a 100 caracteres |
| fonte | text | `chamados`, `chats` ou `avaliacoes` |
| agrupar_por | text | Validado pela API conforme a fonte |
| metrica | text | Validada pela API conforme a fonte |
| periodo_dias | integer | De 1 a 90 |
| visualizacao | text | `grafico` (padrão) ou `tabela` |
| criado_por | uuid | FK composta `(conta_id, criado_por)` para `usuarios`. Pode ser nulo (token da conta) |
| criado_em | timestamptz | Padrão `now()` |

Índice: `relatorios_personalizados_conta_idx (conta_id, criado_em desc)`.

Índices novos para leituras por período (todos começam por `conta_id`):

| Índice | Tabela | Colunas |
| --- | --- | --- |
| `tickets_criado_idx` | `tickets` | `(conta_id, criado_em)` |
| `tickets_resolvido_idx` | `tickets` | `(conta_id, resolvido_em)`, só onde `resolvido_em` não é nulo |
| `ticket_eventos_nivel_idx` | `ticket_eventos` | `(conta_id, criado_em)`, só onde `tipo = 'nivel'` (escalações) |
| `chats_periodo_idx` | `chats` | `(conta_id, entrou_fila_em)` |
| `pausas_periodo_idx` | `pausas` | `(conta_id, inicio)` |

RLS por `conta_id` (política `isolamento_conta`). A API pode ler, inserir e apagar `relatorios_personalizados`; não altera (para mudar, apaga e cria de novo).

## Base de conhecimento (FAQ) por produto

Migration `20261203000100_base_conhecimento.sql`. Quatro tabelas, todas com `conta_id` e RLS (política `isolamento_conta`). As regras de visibilidade e de busca ficam na API (`supabase/functions/_shared/conhecimento.ts`), não no banco: o cliente só vê artigo publicado dos produtos da empresa dele, ou artigo sem produto.

### produtos

Produtos que a conta vende (ex.: "Terceirização Comercial").

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| id_externo | text | Código do produto na plataforma de origem (1 a 100 caracteres) |
| nome | text | 1 a 100 caracteres |
| descricao | text | Opcional, até 500 caracteres |
| ativo | boolean | Padrão `true` |
| ordem | integer | Padrão 0 |
| criado_em, atualizado_em | timestamptz | |

Únicos: `(conta_id, id_externo)`, `(conta_id, id)`. A API não tem `DELETE` em `produtos` (só `select`, `insert` e `update`): para tirar um produto de circulação, use `ativo = false`.

### empresa_produtos

Produtos que cada empresa cliente tem. Define quais perguntas o cliente vê.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| conta_id | uuid | FK `contas` |
| empresa_cliente_id | uuid | FK composta `(conta_id, empresa_cliente_id)` para `empresas_clientes`, `on delete cascade` |
| produto_id | uuid | FK composta `(conta_id, produto_id)` para `produtos`, `on delete cascade` |
| criado_em | timestamptz | |

PK: `(empresa_cliente_id, produto_id)`. Índice: `empresa_produtos_produto_idx (conta_id, produto_id)`.

### artigos

Perguntas e respostas do FAQ. O `titulo` é a pergunta.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| codigo | text | Opcional (1 a 40). Código do FAQ (ex.: `C-01`); a importação usa para atualizar sem duplicar |
| titulo | text | A pergunta (1 a 300) |
| resposta | text | 1 a 10000 |
| secao | text | Opcional, até 100. Seção do FAQ (não é a categoria de chamado) |
| url | text | Opcional, até 1000. Link do tutorial |
| categoria_id | uuid | Opcional. FK composta para `categorias`, `on delete set null`. O artigo é sugerido ao abrir chamado nessa categoria |
| palavras_chave | text[] | Padrão `{}`. Entram na busca |
| publicado | boolean | Padrão `false`. Só artigo publicado aparece para o cliente |
| a_validar | boolean | Padrão `false`. A resposta ainda precisa de validação interna |
| ordem | integer | Padrão 0 |
| visualizacoes | integer | Padrão 0. Soma quando o cliente abre o artigo |
| votos_util | integer | Padrão 0 |
| votos_nao_util | integer | Padrão 0 |
| atualizado_por | uuid | Opcional. FK composta para `usuarios`, `on delete set null`. Nulo quando quem alterou foi o token da conta |
| criado_em, atualizado_em | timestamptz | |

Únicos: `(conta_id, codigo)` (vários artigos podem ter `codigo` nulo), `(conta_id, id)`. Índice: `artigos_conta_idx (conta_id, secao, ordem)`. A API pode apagar artigos (`delete`).

### artigo_produtos

Produtos a que cada artigo se aplica. Artigo sem linhas aqui vale para todos os clientes.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| conta_id | uuid | FK `contas` |
| artigo_id | uuid | FK composta `(conta_id, artigo_id)` para `artigos`, `on delete cascade` |
| produto_id | uuid | FK composta `(conta_id, produto_id)` para `produtos`, `on delete cascade` |

PK: `(artigo_id, produto_id)`. Índice: `artigo_produtos_produto_idx (conta_id, produto_id)`.

> Divergência do planejado: o escopo previa `artigos_sugeridos` só como lista de links em `categorias`. Os artigos agora têm tabela própria, e `categorias.artigos_sugeridos` continua existindo ao lado.

> A confirmar: o produto ainda não é gravado em `tickets`; não há coluna de produto no chamado.

## Funções de apoio à API

Migration `20261130000800_api_autenticacao_e_anexos.sql`. As funções do motor de SLA estão em `docs/sla.md`.

| Função | Quem executa | O que faz |
| --- | --- | --- |
| `tickets.autenticar_token_conta(p_hash text)` | `tickets_api` | Recebe o hash SHA-256 (hex) do token e devolve o `conta_id` da conta ativa, ou nada |
| `tickets.sso_da_conta(p_slug text)` | `tickets_api` | Devolve `conta_id` e o segredo HS256 do SSO (lido do Vault) da conta ativa com esse `slug` |
| `tickets.criar_conta(p_nome, p_slug, p_token, p_segredo_sso)` | Só o dono (SQL Editor). A API não executa | Cria a conta e a configuração inicial. Devolve o `conta_id` |

Funções de e-mail (migration `20261130000900_emails.sql`):

| Função | Quem executa | O que faz |
| --- | --- | --- |
| `tickets.montar_email(p_tipo, p_usuario, p_ticket)` | `tickets_api` | Devolve assunto e corpo para o tipo de notificação. Nada para tipos que não vão por e-mail |
| `tickets.enfileirar_email()` | Gatilho `notificacoes_enfileirar_email` | Depois de cada notificação com chamado, grava em `email_envios` se o usuário estiver ativo e o tipo pedir e-mail |
| `tickets.reservar_emails(p_limite)` | `tickets_api` (`security definer`) | Marca até 50 e-mails vencidos como `enviando`, de todas as contas, e devolve as linhas. Recupera os presos em `enviando` há mais de 10 minutos |
| `tickets.registrar_envio_email(p_id, p_ok, p_erro)` | `tickets_api` (`security definer`) | Marca `enviado`, ou agenda nova tentativa em 1, 5, 30 e 120 minutos. Na 5ª tentativa, `falhou` |
| `tickets.disparar_envio_emails()` | Só o dono (pg_cron) | Se há e-mail pendente, chama a rota interna da API por `pg_net`. URL e segredo vêm do Vault (`tickets_api_url`, `tickets_cron_segredo`) |

Funções do fechamento do MVP (migration `20261130001000_lgpd_limite_saude.sql`):

| Função | Quem executa | O que faz |
| --- | --- | --- |
| `tickets.consumir_requisicao(p_conta)` | `tickets_api` (`security definer`) | Soma 1 na janela do minuto. Devolve os segundos até a próxima janela se a conta passou de `limite_requisicoes_min`, ou nulo. Chamada em `auth.ts` depois que a conta é conhecida |
| `tickets.saude_jobs()` | `tickets_api` (`security definer`) | Última execução e último status dos jobs `tickets-processar-sla` e `tickets-enviar-emails` (lê `cron.job_run_details`) |
| `tickets.saude_emails()` | `tickets_api` (`security definer`) | E-mails pendentes há mais de 15 minutos e e-mails `falhou` nas últimas 24 horas, de todas as contas |

> Atenção: `saude_emails` e `saude_jobs` rodam como dono e não filtram por `conta_id`. Devolvem só números agregados e estados, para o `GET /saude` público.

O job `tickets-enviar-emails` roda a cada minuto e chama `disparar_envio_emails`. A migration liga a extensão `pg_net`.

> Atenção: `reservar_emails` e `registrar_envio_email` rodam como dono e não filtram por `conta_id`. Só a rota interna os chama.

As duas primeiras funções de apoio à API são `security definer`, com `search_path` vazio. Existem porque, antes de saber a conta, o RLS esconde tudo. Devolvem só o mínimo para autenticar.

A migration `20261130001100_nomes_dos_niveis.sql` renomeou as filas que ainda tinham os nomes padrão antigos ("N1 – Uso", "N2 – Integrações" e "N3 – Engenharia"), recriou a `criar_conta` com os nomes novos e criou `tickets.nome_nivel(p_nivel)` (N1 vira Básico, N2 Intermediário e N3 Avançado; executável pela API). Nenhum outro código usa a `nome_nivel` ainda. O enum e as colunas não mudaram. Filas com outros nomes não são alteradas.

`criar_conta` exige token e segredo com 32 ou mais caracteres. Guarda só o hash do token, põe o segredo no Vault (`sso_<slug>`) e cria: linha em `configuracoes_conta`, calendário padrão "Horário comercial" com turnos seg–sex 9h–18h, filas Básico (N1), Intermediário (N2) e Avançado (N3) e políticas de SLA de 1440, 2880 e 4320 minutos (alerta em 80%).

Funções e gatilhos da fase 1 (migration `20261201000100_papeis_politicas_avaliacoes.sql`):

| Função | Quem executa | O que faz |
| --- | --- | --- |
| `tickets.criar_papeis_padrao(p_conta)` | Só o dono (`security definer`; `revoke` de `public`). A API não executa | Cria Administrador, Gestor, Supervisor e Atendente (sem repetir) e dá papel aos gestores (Administrador) e atendentes (Atendente) sem papel. A migration rodou para todas as contas existentes |
| `tickets.depois_criar_conta()` | Gatilho `contas_papeis_padrao` | Conta nova já nasce com os papéis padrão |
| `tickets.papel_padrao_usuario()` | Gatilho `usuarios_papel_padrao` | Usuário novo, que não é cliente e está sem papel, recebe Administrador (gestor) ou Atendente |
| `tickets.registrar_acesso(p_conta, p_usuario, p_nome, p_perfil, p_acao, p_ip, p_dispositivo, p_sucesso)` | `tickets_api` (`security definer`) | Grava em `log_acessos`. Roda como dono porque o SSO recusado acontece antes de a conta estar no contexto da transação |

Papéis padrão (permissões em `docs/permissoes.md`): Administrador tem as 16; Gestor tem todas menos `admin.conta`; Supervisor e Atendente têm conjuntos menores.

> Atenção: `registrar_acesso` roda como dono e aceita qualquer `conta_id` recebido. Quem chama (`auth.ts`) passa a conta já resolvida pelo SSO.

## Storage

Bucket `ticket-anexos`, criado pela mesma migration. É privado (`public = false`), com limite de 50 MB por arquivo e sem políticas de acesso. Só a API grava, com a chave de serviço, no caminho `<conta_id>/<ticket_id>/<uuid>-<nome>` (guardado em `ticket_anexos.chave_storage`). O download é por URL assinada de 5 minutos.

> Atenção: `storage.buckets` é do Supabase e não tem `conta_id`. O isolamento por conta vem do caminho do arquivo e da API, que só assina URL de anexo que o RLS deixa ler.

## Pendentes de fases futuras

Fase 2: webhooks e webhook_entregas. Ainda não existem no banco. A tabela `avaliacoes` já existe (fase 1 do sistema completo).

Sistema completo (decisão 0009), ainda sem tabelas: tokens de API com escopos e e-mails recebidos. Os artigos ganharam tabelas (veja "Base de conhecimento (FAQ) por produto"). Relatórios personalizados ganharam tabela na fase 3.
