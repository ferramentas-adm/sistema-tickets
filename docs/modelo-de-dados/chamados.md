# Modelo de dados: chamados

Parte de `docs/modelo-de-dados.md` (índice e convenções gerais).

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
| categoria_id | uuid | FK composta para `categorias`. **Opcional** desde a migration `20261217000100`: nulo quando quem abriu só escreveu o assunto (o chamado nasce no nível Básico). Quem envia categoria (integração, chat) continua com ela |
| nivel | nivel_suporte | |
| fila_id | uuid | FK composta para `filas` |
| status | status_ticket | Padrão `novo` |
| prioridade | prioridade_ticket | Padrão `normal`. Vem da categoria (`prioridade_padrao` ou, para cliente top no Helum, `prioridade_cliente_top`); a equipe e a API podem escolher na abertura. Valores de `baixa` a `critica` (acima de `urgente`; migration `20261227000100`). Sem uso nas telas desde 18/12/2026; a decisão 0028 devolve a prioridade à lista, ao filtro e ao detalhe, ainda não feito nas telas |
| responsavel_id | uuid | FK composta para `usuarios`. Opcional |
| campos_extras | jsonb | Objeto. Padrão `{}` |
| sla_politica_id | uuid | FK composta para `politicas_sla`. Opcional |
| sla_inicio_em | timestamptz | Início do trecho de contagem atual (abertura, retomada, escalação ou reabertura) |
| sla_vence_em | timestamptz | |
| sla_alerta_em | timestamptz | Instante do alerta, pré-calculado para o job não recalcular a cada minuto |
| sla_pausado_em | timestamptz | |
| sla_minutos_consumidos | integer | Padrão 0. Minutos úteis gastos antes do trecho atual |
| sla_alerta_enviado | boolean | Padrão `false` |
| sla_vencido | boolean | Padrão `false`. A prorrogação do prazo não zera a marca de um chamado já vencido; só `sla_iniciar` (escalação e reabertura) a zera |
| lembrete_enviado | boolean | Padrão `false`. Lembrete ao cliente na metade do prazo de encerramento automático |
| primeira_resposta_em, resolvido_em, fechado_em | timestamptz | |
| motivo_fechamento | text | |
| reaberto_qtd | integer | Padrão 0. Nada reabre mais (desde 18/12/2026, decisão 0027): a coluna fica com o valor dos chamados antigos, e o CSV de chamados ainda a traz |
| origem | origem_ticket | Padrão `tela` |
| ticket_principal_id | uuid | FK composta para `tickets`. Reservado para mesclar chamados (fase 3) |
| expectativa_cliente_em | date | Para quando o cliente disse que precisa. Opcional, só na abertura. É o desejo dele, não um prazo: não muda o SLA. O gatilho `tickets_validar_expectativa` (só no `insert`) recusa data anterior a hoje no fuso da conta ou além de 1 ano (`23514`). Migration `20261218000100` |
| sla_vence_original_em | timestamptz | Prazo do nível antes da primeira prorrogação. Nulo = nunca prorrogado neste prazo. Limpo por `sla_iniciar` (escalação e reabertura). Anda com a pausa, a não ser que já tivesse vencido antes dela |
| prorrogacoes_qtd | integer | Padrão 0 (`>= 0`). Quantas vezes o prazo foi prorrogado. **Não** volta a zero ao escalar |
| sla_prazo_min | integer | Depois de prorrogar: minutos úteis do início até o prazo novo (`>= 0`). Substitui o prazo da política em `sla_retomar`, para a pausa continuar valendo sobre a data nova. Nulo = vale a política. Limpo por `sla_iniciar` |
| sla_alerta_min | integer | O mesmo, até o alerta (`>= 0`). Nulo = vale `minutos_alerta(política)`. Limpo por `sla_iniciar` |
| email_origem | text | E-mail de quem abriu o chamado por e-mail. Nulo nos outros. Trocado pelo e-mail anonimizado quando o usuário é anonimizado (LGPD, `anonimizarUsuario`). Migration `20261227000200` |
| email_message_id | text | `Message-ID` do e-mail que abriu o chamado. Os e-mails do sistema respondem a ele e caem na mesma conversa do cliente. Migration `20261227000200` |
| email_token | text | Token do endereço de resposta (`chamado+<token>@<domínio>`): HMAC feito pelo servidor, 26 caracteres em base32 minúsculo, gravado no primeiro e-mail enviado ao cliente. Único quando não nulo (`tickets_email_token_unico`). Só o servidor lê e grava, pelas funções `definir_email_token` e `chamado_do_email_token`. **A API não devolve este campo** |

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
| origem | origem_ticket | Padrão `tela`. De onde veio a mensagem: `tela`, `api` ou `email` (resposta do cliente por e-mail). Migration `20261218000100`. As mensagens antigas ficam `tela` |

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
| empresa_cliente_id | uuid | FK composta `(conta_id, empresa_cliente_id)` para `empresas_clientes`. Opcional. Preenchida nos avisos de CNPJ (`cnpj_informado_cliente` e `cnpj_irregular_cliente`) e nos do aceite de convite de cliente (`cliente_aceitou`, `cliente_aceitou_sem_pm` e `cliente_cnpj_repetido`, desde 18/12/2026), que não têm chamado |
| contato_id | uuid | FK composta `(conta_id, contato_id)` para `contatos`. Opcional. Preenchida nos avisos de Contatos (migration `20261222000100`), que também não têm chamado |
| texto | text | Até 500 caracteres. Texto pronto do aviso, quando ele não cabe num tipo fixo. Hoje só o `boas_vindas_pm` ("Sua PM é ...", migration `20261224000100_aba_clientes.sql`, aplicada na homologação em 18/12/2026). Nulo nos outros tipos |
| tipo | text | |
| lida | boolean | Padrão `false` |

Índice: `notificacoes_usuario_idx (conta_id, usuario_id, lida, criado_em desc)`.

> Divergência do planejado: tabela não listada na versão anterior deste documento.

### email_envios

Fila de e-mails das notificações. Migration `20261130000900_emails.sql`. Fluxo em `docs/arquitetura.md`. A API (`tickets_api`) lê, insere e altera só a coluna `para` (para a anonimização LGPD). Desde a migration `20261227000200`, também recebe o aviso a quem escreveu de um e-mail não cadastrado.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| notificacao_id | uuid | FK `notificacoes`. Opcional |
| usuario_id | uuid | FK composta para `usuarios`. **Nulo só no aviso a quem não está cadastrado** (`aviso` preenchido; desde a migration `20261227000200`) |
| ticket_id | uuid | FK composta para `tickets`. Opcional |
| para | text | E-mail do usuário no momento do enfileiramento |
| remetente_nome | text | Nome da conta |
| assunto, corpo | text | Texto pronto. Sem conteúdo de mensagem nem de nota interna |
| status | text | `pendente` (padrão), `enviando`, `enviado` ou `falhou` |
| tentativas | integer | Padrão 0. Soma a cada reserva para envio |
| proxima_tentativa_em | timestamptz | Padrão agora. Só envia quando já passou |
| ultimo_erro | text | Até 500 caracteres. Só a mensagem do erro |
| enviado_em | timestamptz | Preenchido ao enviar |
| conversa_id | uuid | Primeiro e-mail desta conversa (mesmo chamado e mesma pessoa). O primeiro aponta para si mesmo. Vira o `In-Reply-To` e o `References` dos seguintes. Migration `20261218000100` |
| para_cliente | boolean | Padrão `false`. `true` quando o destinatário é cliente: só esses e-mails levam `Reply-To` com o token do chamado |
| mensagem_id | uuid | FK composta `(conta_id, mensagem_id)` para `ticket_mensagens`. A mensagem do chamado que este e-mail leva ao cliente (resposta pública ou solução); a tela mostra se foi entregue. Índice parcial `email_envios_mensagem_idx`. Migration `20261227000200` |
| em_resposta_a | text | `Message-ID` do e-mail do cliente que começou a conversa (chamado aberto por e-mail); vira `In-Reply-To` e `References`. Migration `20261227000200` |
| aviso | text | Só `remetente_nao_cadastrado`: o aviso a quem escreveu de um e-mail que não é de cliente. Nulo nos demais. Índice parcial `email_envios_aviso_idx (conta_id, para, criado_em)`. Migration `20261227000200` |
| criado_em, atualizado_em | timestamptz | |

Índices: `email_envios_fila_idx (status, proxima_tentativa_em)` e `email_envios_conversa_idx (ticket_id, usuario_id, criado_em)`. RLS com a política `isolamento_conta`. A restrição `email_envios_aviso_sem_usuario` exige: com `aviso` nulo, `usuario_id` preenchido; com `aviso`, sem `usuario_id`, sem chamado, sem notificação e `para_cliente` falso. O aviso tem o e-mail de alguém de fora e sai depois de 90 dias (job `tickets-limpar-avisos-email`, pg_cron, todo dia às 04:32).

> Atenção: o índice `email_envios_fila_idx` não começa por `conta_id`. É de propósito: o job de envio lê a fila de todas as contas.

> Divergência do planejado: tabela não prevista na versão anterior deste documento. Também não há chave composta `(conta_id, id)` única nem FK composta para `notificacoes` (a FK é só por `notificacao_id`).

### prazo_prorrogacoes

Cada prorrogação do prazo de um chamado. Migration `20261218000100_tramites_prazos_email.sql`; decisão `docs/decisoes/0020-tramites-prazos-e-resposta-por-email.md`. Só aceita inserção: o papel da API tem `SELECT` e `INSERT`, sem `UPDATE` nem `DELETE`.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id, ticket_id | uuid | FK composta para `tickets` |
| autor_id | uuid | FK composta para `usuarios`. Nulo = token da conta |
| vence_antes_em | timestamptz | Prazo antes desta prorrogação |
| vence_depois_em | timestamptz | Prazo depois. Precisa ser maior que `vence_antes_em` |
| justificativa | text | De 1 a 2000 caracteres (a API exige de 15 a 1000) |
| criado_em | timestamptz | Não há `atualizado_em` |

Índice: `prazo_prorrogacoes_ticket_idx (conta_id, ticket_id, criado_em)`. RLS com a política `isolamento_conta`. Não tem `unique (conta_id, id)`. A prorrogação não apaga quando o chamado é escalado ou reaberto: a lista é o histórico de todas.

### emails_recebidos

Um registro por e-mail que chegou com um token válido de chamado. **Não guarda o conteúdo**: o texto aceito vira mensagem do chamado, e o recusado se perde de propósito. Token desconhecido não tem conta e vai só para o log do servidor (a tabela exige `conta_id`). O papel da API tem `SELECT`, `INSERT` e `UPDATE`.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| ticket_id | uuid | FK composta para `tickets`. Opcional |
| provedor_id | text | Id do e-mail no provedor. **Único (em toda a tabela, não por conta)**: o mesmo aviso entregue duas vezes vira uma linha só |
| message_id | text | `Message-ID` do e-mail. Único com `conta_id` |
| de | text | Remetente, em minúsculas |
| assunto | text | Opcional (até 300 caracteres, cortado pela API) |
| status | text | `recebido` (padrão; ainda em processamento), `processado`, `ignorado` ou `recusado` |
| motivo | text | Por que foi ignorado ou recusado (`remetente_desconhecido`, `chamado_fechado` etc.; lista em `docs/api.md`, "Resposta por e-mail") |
| mensagem_id | uuid | FK composta para `ticket_mensagens`. A mensagem criada, quando `processado` |
| recebido_em | timestamptz | Padrão agora |
| processado_em | timestamptz | Preenchido ao terminar |

Índices: `emails_recebidos_lista_idx (conta_id, recebido_em desc)` e `emails_recebidos_remetente_idx (conta_id, de, recebido_em)`. RLS com a política `isolamento_conta`. Não tem `criado_em`, `atualizado_em` nem `unique (conta_id, id)`.

Retenção: o job `tickets-limpar-emails-recebidos` (pg_cron, todo dia às 04:27) apaga os registros com mais de 90 dias, porque têm o e-mail de quem escreveu. A API mostra só os últimos 30 dias.

> Atenção: `provedor_id` é único na tabela inteira, sem `conta_id`. É o id do e-mail no provedor, não repete entre contas na prática, mas o índice não é isolado por conta como o das outras tabelas.

### enderecos_abertura

Endereços de e-mail que abrem chamado (decisão 0028). Migration `20261227000200_abertura_por_email_e_helum.sql`. A API (`tickets_api`) só lê (`select`). Os endereços entram pelo script `scripts/configurar-abertura-email.mjs`, não pela API nem por migration.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| endereco | text | Em minúsculas, no formato `algo@algo`. **Único no sistema todo** (sem `conta_id` na unicidade): é pelo endereço que se descobre a conta |
| categoria_id | uuid | FK composta `(conta_id, categoria_id)` para `categorias`: o assunto do chamado aberto neste endereço |
| ativo | boolean | Padrão `true`. O script desliga com `--desativar` |
| criado_em, atualizado_em | timestamptz | Gatilho `enderecos_abertura_atualizado_em` |

RLS com a política `isolamento_conta`. Categoria desativada ou conta inativa deixam o endereço mudo (função `endereco_de_abertura`).

> Atenção: a unicidade de `endereco` não é por conta. É de propósito: o webhook de e-mail não tem conta na sessão e acha a conta pelo endereço.

### limite_requisicoes

Contador do limite de requisições. Migration `20261130001000_lgpd_limite_saude.sql`.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| conta_id | uuid | FK `contas`. PK com `janela` |
| janela | timestamptz | Início do minuto. PK com `conta_id` |
| contagem | integer | Requisições da conta nessa janela. Padrão 0 |

RLS ligada e sem política nem permissão para a API: só a função `consumir_requisicao` (`security definer`) mexe na tabela. O job `tickets-limpar-limites` apaga janelas com mais de 1 hora, de hora em hora (minuto 7).

> Divergência do planejado: tabela sem `criado_em` e `atualizado_em`. É um contador, não um registro de negócio.
