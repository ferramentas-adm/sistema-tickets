# Modelo de dados: chat, FAQ e relatórios

Parte de `docs/modelo-de-dados.md` (índice e convenções gerais).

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

Migration `20261201000300_relatorios.sql`. Os KPIs e relatórios **não** têm tabela própria: a API lê as tabelas de chamados, chats, avaliações, pausas e log de acessos do período e calcula em `compartilhado/metricas.js` (decisão 0010). A migration cria só a tabela dos relatórios personalizados salvos e índices para as leituras por período.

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

Migration `20261203000100_base_conhecimento.sql`. Quatro tabelas, todas com `conta_id` e RLS (política `isolamento_conta`). As regras de visibilidade e de busca ficam na API (`compartilhado/conhecimento.js`), não no banco: o cliente só vê artigo publicado dos produtos da empresa dele, ou artigo sem produto.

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
