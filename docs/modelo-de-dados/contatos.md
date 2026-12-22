# Modelo de dados: Contatos

Parte de `docs/modelo-de-dados.md` (índice e convenções gerais).

## Contatos

Migration `20261222000100_contatos.sql` (18/12/2026; **aplicada na homologação em 18/12/2026**, por ordem do usuário). Decisões `docs/decisoes/0021-quem-responde-contatos-e-chamados.md` e `docs/decisoes/0023-atendimento-de-contatos.md`; desenho em `docs/designs/contatos-atendimento.md`; rotas em `docs/api.md`, seção Contatos. Cinco tabelas novas, todas com `conta_id`, RLS e a política `isolamento_conta` (`for all to tickets_api`, com `using` e `with check` por `tickets.conta_atual()`), mais uma coluna em `notificacoes`. Teste pgTAP: `supabase/tests/database/13_contatos.test.sql` (34 testes planejados). > A confirmar: o resultado da rodada.

Contato é a conversa do dia a dia entre o cliente e o time. **Nada se apaga**: o assunto é desativado, o contato é encerrado e a mensagem é definitiva. A API só tem `insert` em mensagens e arquivos.

### assuntos_contato

Assuntos que o cliente escolhe ao abrir um contato. A ordem da lista é a prioridade.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| nome | text | De 3 a 60 caracteres (depois de tirar espaços das pontas) |
| prioridade | `prioridade_ticket` | Padrão `normal` |
| pede_briefing | boolean | Padrão `false`. Se verdadeiro, o cliente escreve um resumo antes de a conversa abrir |
| ordem | integer | Padrão 0. Os ativos ficam de 1 a N; os desativados vão para o fim |
| ativo | boolean | Padrão `true` |
| criado_em, atualizado_em | timestamptz | Gatilho `definir_atualizado_em` |

Únicos: `(conta_id, id)` e `assuntos_contato_nome_unico` em `(conta_id, lower(btrim(nome)))`. Permissão: `select, insert, update`. Cada conta nasce com seis assuntos (`tickets.criar_assuntos_padrao`): Alinhamento da operação (alta, com briefing), Resultados e relatórios (alta, com briefing), Reuniões (normal), Dúvida de uso (normal), Treinamento da equipe (baixa, com briefing) e Outros (normal). A migration também criou os seis nas contas que já existiam.

### contato_contadores

Número do contato por conta (`#1`, `#2`…). Fica à parte de `ticket_contadores`.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| conta_id | uuid | PK, FK `contas` |
| ultimo_numero | integer | Padrão 0. O gatilho `contatos_numero` soma 1 a cada contato novo |

> Atenção: esta tabela não tem `id`, `unique (conta_id, id)` nem `criado_em`/`atualizado_em`: a chave é o próprio `conta_id`, como em `ticket_contadores`. A API não tem permissão direta nela; quem a atualiza é a função `tickets.atribuir_numero_contato` (`security definer`).

### contatos

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| numero | integer | Atribuído pelo gatilho. `unique (conta_id, numero)` |
| origem | text | `cliente` ou `time`: quem pediu |
| empresa_cliente_id | uuid | FK composta para `empresas_clientes` |
| cliente_id | uuid | FK composta para `usuarios`: a pessoa do cliente |
| criado_por_id | uuid | FK composta para `usuarios`. Nulo = token da conta |
| assunto_id | uuid | FK composta para `assuntos_contato` |
| responsavel_id | uuid | FK composta para `usuarios`. Nulo = ninguém ainda (cliente sem PM) |
| status | text | `novo` (padrão), `aguardando_time`, `aguardando_cliente` ou `resolvido` |
| avisar_email | boolean | Padrão `true`. Contato aberto pelo time: avisar o cliente por e-mail |
| resolvido_em | timestamptz | Preenchido se, e só se, `status = 'resolvido'` (check) |
| criado_em, atualizado_em | timestamptz | Gatilho `definir_atualizado_em` |

Únicos: `(conta_id, numero)` e `(conta_id, id)`. Índices: `contatos_abertos_idx` (parcial, fora de `resolvido`), `contatos_resolvidos_idx` (parcial, só `resolvido`), `contatos_responsavel_idx`, `contatos_empresa_idx`, `contatos_cliente_idx` e `contatos_assunto_idx`. Permissão: `select, insert, update`.

### contato_tramites

Mensagens e avisos da conversa, na ordem de `seq`.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| seq | bigint | `generated always as identity`. Ordem da conversa |
| conta_id | uuid | FK `contas` |
| contato_id | uuid | FK composta `(conta_id, contato_id)` para `contatos` |
| tipo | text | `mensagem` (padrão) ou `sistema` |
| evento | text | Só no aviso de sistema: `entrou`, `transferiu`, `resolvido` ou `reaberto` |
| lado | text | Só na mensagem: `cliente` ou `time` |
| autor_id, de_id, para_id | uuid | FK composta para `usuarios`. `autor_id` nulo = sistema (entrega automática ou token da conta). `de_id` e `para_id` valem nos avisos de transferência e entrada |
| corpo | text | Padrão vazio; até 20.000 caracteres. Vazio só na mensagem que leva apenas arquivos (a API confere) |
| avisado_email | boolean | Padrão `false`. Virou `true` quando o e-mail ao cliente saiu. É a única coluna que a API altera |
| criado_em | timestamptz | Padrão `clock_timestamp()`. Não há `atualizado_em` |

Únicos: `(conta_id, contato_id, id)`. Checks: `(tipo = 'mensagem') = (lado is not null)` e `(tipo = 'sistema') = (evento is not null)`. Índices: `contato_tramites_contato_idx (conta_id, contato_id, seq)` e `contato_tramites_autor_idx (conta_id, autor_id)`. Permissão: `select, insert` e `update (avisado_email)`. O texto do aviso de sistema **não** é gravado: é montado na leitura (`compartilhado/contatos.js`, `textoDoAviso`).

### contato_anexos

Arquivos das mensagens. O conteúdo fica no bucket privado `contatos-anexos` (veja "Storage").

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| contato_id, tramite_id | uuid | FK composta `(conta_id, contato_id, tramite_id)` para `contato_tramites` |
| nome_arquivo | text | De 1 a 255 caracteres |
| chave_storage | text | Único. Caminho no bucket: `<conta_id>/<contato_id>/<uuid>-<nome>` |
| tamanho_bytes | bigint | Maior que zero |
| tipo_mime | text | Sai da extensão, não do navegador |
| enviado_por_id | uuid | FK composta para `usuarios`. Nulo = token da conta |
| criado_em | timestamptz | Padrão `now()`. Não há `atualizado_em` |

Índices: `contato_anexos_tramite_idx (conta_id, contato_id, tramite_id)` e `contato_anexos_enviado_por_idx (conta_id, enviado_por_id)`. Permissão: `select, insert`.

### notificacoes (coluna nova)

`contato_id` (uuid, opcional): FK composta `(conta_id, contato_id)` para `contatos`. Preenchida nos avisos de Contatos (`contato_atribuido`, `contato_mensagem_cliente`, `contato_mensagem_time`, `contato_sem_pm`, `contato_resolvido` e `contato_reaberto`), que não têm chamado e por isso não entram na fila de e-mails. Índice parcial `notificacoes_contato_idx (conta_id, contato_id, usuario_id)`.

### Funções e gatilhos de Contatos

| Função ou gatilho | Quem executa | O que faz |
| --- | --- | --- |
| `tickets.eh_operador(p_usuario)` | `tickets_api` | Verdadeiro se a pessoa é da equipe, está ativa e tem o papel Dono (o Operador) |
| `tickets.responde_contatos(p_usuario)` | `tickets_api` | Verdadeiro se a pessoa é da equipe, está ativa e tem um cargo ativo com `atende_contatos` |
| `tickets.pms_da_empresa(p_empresa)` | `tickets_api` | PMs da carteira da empresa cliente: equipe ativa com o cargo Project Manager, na ordem em que entraram na carteira (`ordem`) |
| `tickets.cuida_do_cliente(p_usuario, p_empresa)` | `tickets_api` | Verdadeiro para o Operador ou para uma PM da carteira da empresa |
| `tickets.entregar_contatos(p_conta, p_empresa)` | `tickets_api` | Dá responsável aos contatos abertos sem ninguém: a PM do cliente com menos contatos abertos (empate: a ordem da carteira). Sem PM, o contato continua esperando. Grava o aviso `entrou` e a notificação `contato_atribuido`. Trava a conta com `pg_advisory_xact_lock` para dois contatos não caírem na mesma vez. Devolve quantos entregou |
| `carteira_clientes_entregar_contatos` (função `entregar_contatos_da_carteira`) | Gatilho `after insert` em `carteira_clientes` | Entrega os contatos da empresa quando alguém entra na carteira |
| `usuario_cargos_entregar_contatos` (função `entregar_contatos_do_cargo`) | Gatilho `after insert` em `usuario_cargos` | Entrega os contatos da conta quando alguém ganha o cargo Project Manager |
| `tickets.limpar_cargos_e_carteira()` | Gatilho `usuarios_limpar_cargos_e_carteira` | Recriada: além de tirar cargos e carteira de quem sai da equipe, solta os contatos **abertos** dele (`responsavel_id` volta a nulo) e os entrega a uma PM do cliente. Os encerrados guardam quem atendeu |
| `contatos_responsavel_com_cargo_novo` e `contatos_responsavel_com_cargo` (função `exigir_responsavel_de_contato`) | Gatilhos `before insert` e `before update of responsavel_id` em `contatos` | Recusam (`23514`) responsável que não tem cargo de contatos e não é o Operador |
| `contato_tramites_quem_responde` (função `exigir_quem_responde_contato`) | Gatilho `before insert` em `contato_tramites`, só para `tipo = 'mensagem'` | Recusa (`23514`) mensagem em contato encerrado, mensagem do cliente escrita por outra pessoa e resposta do time de quem não cuida do cliente e não é o responsável com cargo de contatos. Mensagem sem autor (token da conta) passa |
| `tickets.criar_assuntos_padrao(p_conta)` | Só o dono (`security definer`; `revoke` de `public`) | Cria os seis assuntos padrão, só para conta sem nenhum assunto |
| `tickets.depois_criar_conta()` | Gatilho `contas_papeis_padrao` | Recriada: conta nova nasce também com os assuntos de contato |
| `tickets.atribuir_numero_contato()` | Gatilho `contatos_numero` (`security definer`) | Soma 1 em `contato_contadores` e grava o número no contato |

> Atenção: os gatilhos de quem responde são a segunda camada. A primeira é a API (`servidor/rotas/contatos.js`), que devolve `403` com a mensagem certa antes de chegar ao banco.
