# Modelo de dados

Banco: PostgreSQL (Supabase), schema `tickets`. Migrations em `supabase/migrations/` (de `20261130000100` a `20261130000500`). Decisão em `docs/decisoes/0003-schema-tickets-e-rls.md`.

## Regras gerais

- Toda tabela tem `conta_id`, exceto `contas`, que é a própria conta. Em `configuracoes_conta` e `ticket_contadores`, `conta_id` é a chave primária.
- Chave primária `id` do tipo `uuid` (`gen_random_uuid()`), salvo onde indicado.
- Datas em `timestamptz` (UTC). Fuso padrão `America/Sao_Paulo`.
- Todas as tabelas têm `criado_em` e `atualizado_em` (gatilho `definir_atualizado_em`), exceto `ticket_eventos`, que é imutável e só tem `criado_em`.
- Cada tabela com `conta_id` tem `unique (conta_id, id)`. Ele serve de alvo para chaves estrangeiras compostas `(conta_id, x_id)`. Assim o banco recusa referência a registro de outra conta (erro `23503`).
- Índices únicos sempre incluem `conta_id`.
- Row Level Security (RLS) ativa em todas as tabelas, com a política `isolamento_conta`. Veja `docs/arquitetura.md`.
- Chamados nunca são apagados: o papel da API não tem `DELETE` em `tickets`, `ticket_mensagens` e `ticket_anexos`.

## Tipos (enums)

| Tipo | Valores |
| --- | --- |
| nivel_suporte | N1, N2, N3 |
| status_ticket | novo, em_atendimento, aguardando_cliente, resolvido, fechado |
| prioridade_ticket | baixa, normal, alta, urgente |
| perfil_usuario | cliente, atendente, gestor |
| tipo_mensagem | publica, nota_interna, sistema |
| origem_ticket | tela, api, email |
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
| nome | text | Único por conta |
| nivel | nivel_suporte | |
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

Nota interna nunca vai para o cliente. O banco guarda as notas na mesma tabela. O filtro é responsabilidade da API (ainda não implementada).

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

## Pendentes de fases futuras

Fase 2: avaliacoes, webhooks, webhook_entregas. Ainda não existem no banco.
