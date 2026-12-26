# Modelo de dados: equipe, cargos e convites

Parte de `docs/modelo-de-dados.md` (índice e convenções gerais).

## Papéis, atendimento e avaliações (fase 1 do sistema completo)

### papeis

Papéis e permissões da conta. Migration `20261201000100_papeis_politicas_avaliacoes.sql`.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| nome | text | Único por conta |
| descricao | text | Padrão vazio |
| sistema | boolean | `true` nos 2 papéis da conta (Dono e Atendente). Padrão `false`. Os papéis Administrador (13/12/2026, migration `20261214000200`), Gestor, Supervisor e os criados pela conta (18/12/2026, migration `20261221000100`) foram removidos |
| permissoes | text[] | Chaves de permissão (as 18 de `docs/permissoes.md`). Padrão vazio |
| criado_em, atualizado_em | timestamptz | |

Únicos: `(conta_id, nome)`, `(conta_id, id)`. Quem valida as chaves é a API, mas desde 18/12/2026 o banco garante duas regras (checks):

- `papeis_operador_ou_colaborador`: `nome` só pode ser `Dono` ou `Atendente`.
- `papeis_gestao_so_do_operador`: só o `Dono` pode ter `admin.equipe`, `admin.estrutura`, `admin.conta` ou `admin.logs`.

A API (`tickets_api`) só lê e altera `papeis`: não insere nem apaga (`revoke insert, delete`). O Dono e o Atendente nascem com a conta, por `criar_papeis_padrao`. O Dono nasce com as 18 permissões; o Atendente, com `chamados.atender`, `chat.atender` e `clientes.ver`.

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

Log de acessos (login pelo SSO e pelo login próprio, com sucesso ou recusado).

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| usuario_id | uuid | FK composta para `usuarios`. Nulo se não houve usuário (token recusado) |
| usuario_nome, perfil | text | Cópia do momento do acesso |
| acao | text | Ex.: `Login (SSO)`, `Login`, `Login (convite aceito)`, `Login (convite de cliente aceito)`, `Troca de empresa` |
| ip | text | Até 64 caracteres |
| dispositivo | text | `User-Agent`, até 200 caracteres |
| sucesso | boolean | |
| criado_em | timestamptz | |

Índice: `log_acessos_idx (conta_id, criado_em desc)`. A API só lê (`select`); quem grava é a função `registrar_acesso`.

RLS por `conta_id` (política `isolamento_conta`) nas quatro tabelas. A API pode ler, inserir, alterar e apagar `papeis` e `avaliacoes`; ler, inserir e alterar `pausas`; só ler `log_acessos`.

## Login autônomo (convites e códigos de cliente)

Migrations `20261213000100_login_autonomo.sql` e `20261214000200_cadastro_interno.sql`. Decisões em `docs/decisoes/0015-login-autonomo.md` e `docs/decisoes/0018-cadastro-interno-sem-administrador.md`. Além das colunas novas de `contas` e `usuarios` (acima), três tabelas: `convites_equipe` e `codigos_clientes` (com `conta_id`, RLS e a política `isolamento_conta`) e `gestores_produto` (sem `conta_id`). A API só lê, insere e altera `convites_equipe` (nunca apaga): revogar é preencher `revogado_em`, e o histórico fica.

### gestores_produto

Quem usa o painel da plataforma: os gestores do produto (Grupo Silva), que cadastram as empresas assinantes. Migration `20261214000200_cadastro_interno.sql`.

> Atenção: tabela sem conta_id. É de propósito (segunda exceção ao princípio multiempresa, aprovada pelo dono do produto em 13/12/2026, decisão 0018): o gestor do produto não pertence a nenhuma empresa.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| auth_id | uuid | Único. Identidade no Supabase Auth (`auth.users.id`). Sem chave estrangeira |
| email | text | Único, em minúsculas (check) |
| nome | text | Obrigatório |
| ativo | boolean | Padrão `true`. Gestor desativado não entra no painel |
| criado_em, atualizado_em | timestamptz | Gatilho `definir_atualizado_em` |
| sessoes_desde | timestamptz | Sessões emitidas antes disto não valem mais (troca de senha). Opcional. Migration `20261230000100_encerrar_sessoes.sql`, ainda não aplicada |
| sessoes_encerradas | uuid[] | Ids das últimas 50 sessões encerradas pelo Sair. Padrão `{}`. Mesma migration. A API lê só por `tickets.sessoes_do_gestor` |

- RLS ligada, **sem política e sem nenhum grant** para `tickets_api` (`revoke all`): a API não lê nem grava direto. O acesso é só pelas funções `security definer` `gestor_produto`, `plataforma_contas` e `plataforma_criar_conta` (seção "Funções de apoio à API").
- A API não tem rota para criar gestor. Quem cria é o script `scripts/criar-gestor.mjs`, que cria a identidade no Supabase Auth e grava a linha aqui.
- Não tem `unique (conta_id, id)`, porque não tem `conta_id`.

### convites_equipe

Convites por e-mail, de dois tipos: **equipe** (`papel_id` preenchido; inclusive o convite do Operador de uma empresa nova, criado pelo painel da plataforma) e **cliente final** (`papel_id` nulo; desde a migration `20261223000100`, `empresa_cliente_id` pode ficar nulo: a empresa nasce no aceite e o convite passa a apontar para ela). Só o Operador (papel Dono) convida pessoas; o convite do próprio Operador sai do painel da plataforma.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| email | text | Em minúsculas (check) |
| nome | text | Opcional |
| papel_id | uuid | FK composta `(conta_id, papel_id)` para `papeis`. **Opcional** desde a migration `20261214000200`: nulo no convite de cliente |
| tipo | text | `equipe` ou `cliente`. Not null. O gatilho `convites_equipe_tipo` (`tickets.convite_definir_tipo`) preenche quando o insert não diz: com empresa cliente e sem papel é `cliente`, senão `equipe`. Convite de cliente sem empresa precisa dizer `tipo = 'cliente'` |
| empresa_cliente_id | uuid | FK composta `(conta_id, empresa_cliente_id)` para `empresas_clientes`. Só no convite de cliente. Nulo no convite de cliente sem empresa, até o aceite |
| token_hash | text | Único. Hash SHA-256 (hex) do token do link. O token nunca é guardado |
| convidado_por_id | uuid | FK composta para `usuarios`. Opcional (nulo se foi o token da conta) |
| expira_em | timestamptz | Criação mais 7 dias |
| aceito_em, aceito_por_id | timestamptz, uuid | Preenchidos quando alguém aceita. `aceito_por_id` é FK composta para `usuarios` |
| revogado_em | timestamptz | Preenchido ao revogar (ou ao convidar de novo o mesmo e-mail) |
| email_devolvido_em | timestamptz | Quando o provedor avisou que o e-mail do convite não foi entregue (migration `20261228000100_convite_devolvido.sql`) |
| email_devolvido_motivo | text | `recusado`, `caixa_cheia` ou `bloqueado`. O check `convites_equipe_devolvido` exige os dois campos juntos ou os dois nulos |
| criado_em, atualizado_em | timestamptz | |

Check `convites_equipe_tipo` (refeito em 18/12/2026): `tipo = 'equipe'` exige `papel_id` e proíbe `empresa_cliente_id`; `tipo = 'cliente'` proíbe `papel_id` (a empresa é opcional). Um convite de equipe sem papel continua recusado (`23514`). Índices: `unique (conta_id, id)`, `convites_equipe_conta_idx (conta_id, criado_em desc)` e o único parcial `convites_equipe_um_pendente (conta_id, email, empresa_cliente_id)` com `nulls not distinct`, onde `aceito_em` e `revogado_em` são nulos: um convite pendente por e-mail e destino em cada conta (a API revoga o anterior ao convidar de novo). Como o índice trata nulo como igual, só pode haver um convite pendente por e-mail **sem empresa**, seja de equipe ou de cliente.

### codigos_clientes

> Atenção: **tabela histórica.** O código de acesso de cliente saiu em 13/12/2026 (decisão 0018) e o convite por e-mail o substituiu. A tabela e os dados ficam no banco, mas a migration `20261214000200` tirou todos os grants de `tickets_api`: a API não lê nem grava aqui. A função `codigo_cliente_por_hash` foi apagada.

Código que ligava um cliente a **uma** empresa cliente.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| empresa_cliente_id | uuid | FK composta `(conta_id, empresa_cliente_id)` para `empresas_clientes` |
| codigo_hash | text | Único. HMAC-SHA256 (hex) do código normalizado, com `TICKETS_SESSAO_SEGREDO`. O código nunca é guardado |
| dica | text | Os 4 últimos símbolos do código (check de 4 caracteres). É o que a tela mostra |
| criado_por_id | uuid | FK composta para `usuarios`. Opcional |
| expira_em | timestamptz | Padrão da API: 30 dias. De 1 a 365 |
| revogado_em | timestamptz | Preenchido ao trocar ou revogar |
| usos | integer | Quantas vezes foi usado para entrar. Mínimo 0 |
| ultimo_uso_em | timestamptz | Opcional |
| criado_em, atualizado_em | timestamptz | |

Índices: `unique (conta_id, id)` e o único parcial `codigos_clientes_um_ativo (conta_id, empresa_cliente_id)` onde `revogado_em` é nulo (um código valendo por empresa cliente; gerar outro revoga o anterior).

> Atenção: `convites_equipe.token_hash` (e `codigos_clientes.codigo_hash`, da tabela histórica) são únicos **sem** `conta_id`. É de propósito: a busca acontece antes de a conta ser conhecida (`convite_por_hash`). O token do convite tem 256 bits.

Permissões: `tickets_api` tem `select, insert, update` em `convites_equipe`, sem `delete`. Em `codigos_clientes` não tem nenhum. Em `gestores_produto` também não tem nenhum. O webhook, sem conta na sessão, marca a devolução por `tickets.registrar_convite_devolvido` (veja `docs/modelo-de-dados/funcoes-e-storage.md`).

## Cargos e carteira de clientes

Migration `20261217000100_cargos_e_carteira.sql`. Decisão em `docs/decisoes/0019-cargos-carteira-e-pm.md`; desenho em `docs/designs/cargos-e-carteira.md`. Quatro tabelas novas, todas com `conta_id`, RLS e a política `isolamento_conta` (`for all to tickets_api`, com `using` e `with check` por `tickets.conta_atual()`).

O **cargo** diz o que a pessoa atende e, desde a migration `20261219000100_quem_responde.sql` (decisão `docs/decisoes/0021-quem-responde-contatos-e-chamados.md`), em qual canal ela responde ao cliente: contatos, chamados ou os dois. O **papel** (tabela `papeis`) diz o que ela pode fazer. Um não muda o outro: nenhum papel dispensa o cargo de chamados.

> A migration `20261219000100_quem_responde.sql` **foi aplicada na homologação em 17/12/2026**. Os testes dela (pgTAP `12_quem_responde.test.sql` e testes de API; decisão 0021) rodaram só em um Postgres 17 local. As contas que já existiam na homologação continuam sem cargos atribuídos às pessoas.

### cargos

Os cargos da conta. São fixos: a API só lê.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| nome | text | De 1 a 60 caracteres. Os cinco padrão: Project Manager, Auditoria, TI, Analista de CRM e Encarregado (o quinto entrou na migration `20261219000100` como Responsável e foi renomeado na `20261220000100`) |
| descricao | text | Opcional |
| ordem | integer | Padrão 0. Os cinco padrão têm 1, 2, 3, 4 e 5 |
| atende_contatos | boolean | Padrão `false`, não nulo (migration `20261219000100`). Quem tem este cargo responde aos contatos |
| atende_chamados | boolean | Padrão `false`, não nulo (migration `20261219000100`). Quem tem este cargo responde aos chamados e pode ser o responsável por eles |
| ativo | boolean | Padrão `true` |
| criado_em, atualizado_em | timestamptz | Gatilho `definir_atualizado_em` |

Únicos: `(conta_id, nome)` e `(conta_id, id)`. Permissão: `tickets_api` só tem `select` (criar, renomear e apagar cargo dão `42501`).

Valores dos cinco cargos padrão:

| Cargo | `atende_contatos` | `atende_chamados` |
| --- | --- | --- |
| Project Manager | sim | não |
| Auditoria | sim | não (desde a migration `20261220000100`) |
| TI | sim | não |
| Analista de CRM | sim | não |
| Encarregado | não | sim |

### convite_cargos

Cargos que a pessoa recebe ao aceitar um convite de equipe.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| conta_id | uuid | FK `contas` |
| convite_id | uuid | FK composta `(conta_id, convite_id)` para `convites_equipe` |
| cargo_id | uuid | FK composta `(conta_id, cargo_id)` para `cargos` |
| criado_em | timestamptz | |

Chave primária `(convite_id, cargo_id)`. Índice `convite_cargos_cargo_idx (conta_id, cargo_id)`. O gatilho `convite_cargos_so_equipe` recusa (`23514`) cargo em convite de cliente (`papel_id` nulo). O convite do próprio Operador, criado pelo painel da plataforma, não tem cargo. Permissão: `select, insert, delete`.

### usuario_cargos

Cargos de cada pessoa da equipe (um ou mais).

| Coluna | Tipo | Observação |
| --- | --- | --- |
| conta_id | uuid | FK `contas` |
| usuario_id | uuid | FK composta `(conta_id, usuario_id)` para `usuarios` |
| cargo_id | uuid | FK composta `(conta_id, cargo_id)` para `cargos` |
| atribuido_por_id | uuid | FK composta para `usuarios`. Nulo = sistema (token da conta). No aceite do convite, é quem convidou |
| criado_em | timestamptz | |

Chave primária `(usuario_id, cargo_id)`. Índice `usuario_cargos_cargo_idx (conta_id, cargo_id)`. Permissão: `select, insert, delete`.

### carteira_clientes

Colaboradores que atendem cada empresa cliente (um ou mais).

| Coluna | Tipo | Observação |
| --- | --- | --- |
| conta_id | uuid | FK `contas` |
| empresa_cliente_id | uuid | FK composta `(conta_id, empresa_cliente_id)` para `empresas_clientes` |
| usuario_id | uuid | FK composta `(conta_id, usuario_id)` para `usuarios` |
| atribuido_por_id | uuid | FK composta para `usuarios`. Nulo = sistema |
| criado_em | timestamptz | |

Chave primária `(empresa_cliente_id, usuario_id)`. Índice `carteira_clientes_usuario_idx (conta_id, usuario_id)`. Permissão: `select, insert, delete`.

> Desde 18/12/2026 (decisão 0026) cada empresa tem no máximo uma PM: a pessoa da carteira com o cargo Project Manager (`tickets.pms_da_empresa`). A regra roda na API (`servidor/pmDaEmpresa.js`, `409 pm_unica`); o banco **não** impede duas PMs na mesma carteira. A troca de PM fica em `empresas_eventos` (veja `docs/modelo-de-dados/contas-e-configuracao.md`).

### Gatilhos e funções de cargos e carteira

| Item | O que faz |
| --- | --- |
| `tickets.criar_cargos_padrao(p_conta)` | Cria os cargos padrão, sem repetir. Desde a migration `20261219000100` são cinco (entra o Responsável, hoje Encarregado) e, se o cargo já existe, atualiza `atende_contatos` e `atende_chamados` (`on conflict … do update`). `security definer`, `revoke` de `public`: a API não executa. A migration a rodou para todas as contas que já existiam |
| `tickets.responde_chamados(p_usuario)` | Devolve `true` se a pessoa é da equipe (perfil diferente de `cliente`), está ativa e tem um cargo ativo com `atende_chamados`. `stable`, `execute` para `tickets_api`. A API a usa em `servidor/auth.js` (`atendeChamados`), na distribuição, na visibilidade e nos avisos |
| `tickets_responsavel_com_cargo_novo` (`before insert` em `tickets`) e `tickets_responsavel_com_cargo` (`before update of responsavel_id`), função `tickets.exigir_responsavel_de_chamado` | Recusam (`23514`, "o responsável precisa ter um cargo que responde chamados") um responsável sem cargo de chamados. O de insert vale quando `responsavel_id` não é nulo; o de update só quando o responsável **muda** e o novo não é nulo: o chamado que já tinha responsável sem o cargo continua com ele até alguém passar adiante |
| `ticket_mensagens_cargo` (`before insert` em `ticket_mensagens`), função `tickets.exigir_cargo_na_resposta` | Recusa (`23514`, "só quem tem cargo de chamados responde ao cliente") mensagem **pública** de um autor da equipe sem cargo de chamados. Ficam de fora a nota interna, a mensagem do cliente e a mensagem do sistema (sem autor) |
| `tickets.depois_criar_conta()` | Recriada: conta nova nasce com os papéis padrão **e** os cargos (gatilho `contas_papeis_padrao`). Vale também para as contas criadas pelo painel da plataforma |
| `usuario_cargos_equipe_ativa` e `carteira_clientes_equipe_ativa` (função `tickets.exigir_equipe_ativa`) | Antes de gravar, recusam (`23514`) pessoa inativa ou cliente. A leitura usa `for share`: desativar a pessoa ao mesmo tempo espera a transação terminar |
| `usuarios_limpar_cargos_e_carteira` (gatilho `after update of ativo, perfil` em `usuarios`, função `tickets.limpar_cargos_e_carteira`) | Pessoa desativada, desvinculada ou que virou cliente perde os cargos e sai das carteiras, na mesma transação |

A migration também copiou o `colaborador_responsavel_id` de cada empresa cliente (Meus documentos) para a carteira dela, quando a pessoa está ativa e é da equipe. A coluna `empresas_clientes.colaborador_responsavel_id` continua existindo; daí em diante, carteira e colaborador responsável são independentes.

> Atenção: quem já estava na equipe antes da migration começa **sem cargo**. Depois da migration `20261219000100`, ninguém tem o cargo de chamados (Encarregado desde a migration `20261220000100`), e quem só tinha Project Manager, TI ou Analista de CRM deixa de responder chamados. Sem ninguém com cargo de chamados, o chamado novo fica sem responsável.
