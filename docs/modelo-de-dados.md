# Modelo de dados

Banco: PostgreSQL (Supabase), schema `tickets`. Migrations em `supabase/migrations/` (de `20261130000100` a `20261222000100`).

> A migration `20261222000100_contatos.sql` (decisões 0021 e 0023; desenho em `docs/designs/contatos-atendimento.md`) cria `assuntos_contato`, `contato_contadores`, `contatos`, `contato_tramites` e `contato_anexos`, a coluna `notificacoes.contato_id`, as funções de entrega na PM e de quem responde, os gatilhos que conferem isso no banco e o bucket privado `contatos-anexos`. Veja a seção "Contatos". **Foi aplicada na homologação em 18/12/2026**, por ordem do usuário. Produção não existe.

> A migration `20261221000100_operador_e_colaborador.sql` (decisão `docs/decisoes/0022-so-operador-e-colaborador.md`, pedido do usuário em 18/12/2026) deixa só dois papéis em `papeis`: Dono (Operador) e Atendente (Colaborador). Recria `criar_papeis_padrao` (conta nova nasce com os dois) e o gatilho `usuarios_papel_padrao` (agora também em `update`, e o perfil sai do papel), passa quem tinha Gestor, Supervisor ou papel criado pela conta para Atendente (os cargos ficam), revoga os convites pendentes desses papéis e aponta os encerrados para o Atendente, apaga os papéis que sobraram, tira as chaves `admin.*` do Atendente e cria as constraints `papeis_operador_ou_colaborador` e `papeis_gestao_so_do_operador`. Tira `insert` e `delete` de `papeis` do papel `tickets_api`. Foi aplicada na homologação em 18/12/2026, por ordem do usuário. Não existe produção. Nenhuma tabela nova, nenhuma sem `conta_id`.

> A migration `20261219000100_quem_responde.sql` (decisão `docs/decisoes/0021-quem-responde-contatos-e-chamados.md`) acrescenta `atende_contatos` e `atende_chamados` em `cargos`, o cargo Responsável (renomeado Encarregado pela migration `20261220000100`), a função `responde_chamados` e três gatilhos que só deixam responder chamados (e ser o responsável por um) quem tem cargo de chamados. Veja "Cargos e carteira de clientes". **Foi aplicada na homologação em 17/12/2026**, por ordem do usuário (`supabase db push`, sem erro; todas as contas ficaram com os 5 cargos). O teste pgTAP `12_quem_responde.test.sql` planeja 14 testes e **não rodou na homologação**. > A confirmar: o resultado da execução; este documento não registra nenhuma rodada.

> A migration `20261220000100_encarregado.sql` (17/12/2026, decisões 0019 e 0021) só muda **dados** de `cargos`, sem coluna, tabela nem índice novo: renomeia o cargo "Responsável" para "Encarregado" (`update … where nome = 'Responsável'`), põe `atende_chamados` falso na Auditoria e recria `tickets.criar_cargos_padrao` com os valores novos. Os gatilhos de `20261219000100` não mudaram: conferem o cargo só na troca do responsável e na resposta pública, então o chamado que já está com alguém da Auditoria continua com ela até alguém transferir. **Foi aplicada na homologação em 17/12/2026**, por ordem do usuário. Os testes `10_cargos_e_carteira`, `11_tramites_prazos_email` e `12_quem_responde` foram ajustados para o nome novo. > A confirmar: o resultado deles, que este documento não registra.

> A migration `20261218000100_tramites_prazos_email.sql` (decisão `docs/decisoes/0020-tramites-prazos-e-resposta-por-email.md`) acrescenta a data esperada pelo cliente, a prorrogação do prazo e a resposta por e-mail: colunas novas em `tickets`, `ticket_mensagens`, `email_envios` e `configuracoes_conta`; tabelas `prazo_prorrogacoes` e `emails_recebidos`; o valor `prazo_prorrogado` em `tipo_evento`; e o job `tickets-limpar-emails-recebidos`. **Foi aplicada na homologação em 17/12/2026**, por ordem do usuário (`supabase db push`, sem erro). O teste pgTAP `11_tramites_prazos_email.test.sql` planeja 36 testes e **não rodou na homologação**. Em 17/12/2026 a função `sla_prorrogar` mudou: prorrogar depois do vencimento mantém `sla_vencido` verdadeiro (veja `docs/sla.md`). > A confirmar: o resultado da execução; este documento não registra nenhuma rodada.

> A migration `20261217000100_cargos_e_carteira.sql` (cargos, carteira de clientes e chamado sem categoria; decisão `docs/decisoes/0019-cargos-carteira-e-pm.md`) cria `cargos`, `convite_cargos`, `usuario_cargos` e `carteira_clientes` e tira o `not null` de `tickets.categoria_id`. **Foi aplicada na homologação em 17/12/2026**, por ordem do usuário (`supabase db push`, sem erro; todas as contas ficaram com os 5 cargos). Os testes pgTAP não rodaram lá. Antes disso foi aplicada só em um banco local de teste (Postgres 17 nativo, sem Docker), onde o teste pgTAP `10_cargos_e_carteira.test.sql` (25 testes) passou. No total, pgTAP 163 ok em 10 arquivos.

> A migration `20261213000100_login_autonomo.sql` (colunas novas em `contas` e `usuarios`, tabelas `convites_equipe` e `codigos_clientes`, papel Dono e cinco funções de login) foi aplicada na homologação e no Supabase local em 13/12/2026, e o teste pgTAP `07_login_autonomo.test.sql` passa nos dois. Decisão em `docs/decisoes/0003-schema-tickets-e-rls.md`.

> A migration `20261214000100_cnpj.sql` (cadastro com CNPJ) está aplicada no Supabase local e na homologação na nuvem (`tacijmnykceoseapwojb`), desde 13/12/2026. O nome do arquivo tem a data 14/12, mas ela foi escrita em 13/12/2026.

> A migration `20261214000200_cadastro_interno.sql` (decisão `docs/decisoes/0018-cadastro-interno-sem-administrador.md`) cria `gestores_produto`, generaliza `convites_equipe`, tira o papel Administrador e remove `criar_conta_autonoma` e `codigo_cliente_por_hash`. Está aplicada e testada (pgTAP 111/111) no Supabase local. Aplicada na homologação em 13/12/2026.

> A migration `20261215000100_documentos.sql` (Meus documentos, fase 1; desenho em `docs/designs/meus-documentos.md`) cria `pastas_modelo`, `pastas_documentos`, `documentos` e `documentos_eventos`, a coluna `empresas_clientes.colaborador_responsavel_id`, o bucket `documentos-clientes` e as chaves `documentos.ver` e `documentos.gerenciar`. Foi aplicada na homologação em 14/12/2026, por ordem do usuário. O teste pgTAP `09_documentos.test.sql` (27 testes) passou na homologação (138/138 no total). Ainda não foi rodada no Supabase local (Docker).

## Regras gerais

- Toda tabela tem `conta_id`, exceto `contas`, que é a própria conta, `cnpj_consultas` (cache global de CNPJ, exceção aprovada em 13/12/2026; veja a seção "CNPJ" e a decisão `docs/decisoes/0017-cache-global-de-cnpj-sem-conta-id.md`) e `gestores_produto` (quem usa o painel da plataforma, segunda exceção aprovada em 13/12/2026; veja "Login autônomo" e a decisão `docs/decisoes/0018-cadastro-interno-sem-administrador.md`). Em `configuracoes_conta` e `ticket_contadores`, `conta_id` é a chave primária.
- Chave primária `id` do tipo `uuid` (`gen_random_uuid()`), salvo onde indicado.
- Datas em `timestamptz` (UTC). Fuso padrão `America/Sao_Paulo`.
- Todas as tabelas têm `criado_em` e `atualizado_em` (gatilho `definir_atualizado_em`), exceto `ticket_eventos`, `pausas`, `avaliacoes`, `log_acessos`, `relatorios_personalizados` e `prazo_prorrogacoes`, que são registros e não têm `atualizado_em`. `emails_recebidos` também não tem `atualizado_em` e usa `recebido_em` no lugar de `criado_em`. As tabelas de Meus documentos (`pastas_modelo`, `pastas_documentos`, `documentos` e `documentos_eventos`) também não têm `atualizado_em`, e `documentos_eventos` tem `id` `bigint` e não tem `unique (conta_id, id)` (`pausas` nem tem `criado_em`: usa `inicio` e `fim`). As tabelas de ligação `empresa_produtos` e `artigo_produtos` também não têm `atualizado_em`, nem `id` próprio: a chave primária é o par de ids (`artigo_produtos` não tem `criado_em`). O mesmo vale para `convite_cargos`, `usuario_cargos` e `carteira_clientes` (com `criado_em`). `contato_tramites` e `contato_anexos` também não têm `atualizado_em` (a mensagem não muda) e não têm `unique (conta_id, id)`: `contato_tramites` tem `unique (conta_id, contato_id, id)`, alvo da FK dos arquivos. `contato_contadores` tem só `conta_id` como chave, como `ticket_contadores`.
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
| tipo_evento | criado, status, nivel, responsavel, prioridade, sla_recalculado, sla_alerta, sla_vencido, reaberto, mensagem, prazo_prorrogado |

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
| criada_por_auth_id | uuid | Único. Identidade (`auth.users.id`) que cadastrou a empresa pelo cadastro público do login próprio. **Não é mais gravada** desde a migration `20261214000200` (sem cadastro público). Sem chave estrangeira. Nulo nas contas criadas por `criar_conta` ou pelo painel |
| criada_por_gestor_id | uuid | FK `gestores_produto`. Gestor do produto que cadastrou a empresa pelo painel da plataforma. Opcional (nulo nas contas criadas por `criar_conta`) |
| sso_segredo_id | uuid | Id do segredo do SSO (HS256) no Supabase Vault. O segredo não fica na tabela |
| cnpj | text | CNPJ da empresa assinante, normalizado: 14 caracteres, 12 alfanuméricos maiúsculos e 2 dígitos (check `^[0-9A-Z]{12}[0-9]{2}$`). Opcional. Não há índice único. O painel recusa CNPJ repetido entre empresas assinantes (`plataforma_criar_conta`, com trava por CNPJ); `PATCH /conta` não confere |
| razao_social, nome_fantasia | text | Da Receita. Opcionais |
| situacao_cadastral | text | Da Receita, em maiúsculas (ATIVA, BAIXADA, INAPTA, SUSPENSA, NULA). Opcional |
| situacao_em | date | Data da situação cadastral. Opcional |
| cnae_principal | jsonb | `{ "codigo", "descricao" }`. Opcional |
| porte, natureza_juridica | text | Da Receita. Opcionais |
| capital_social | numeric(18,2) | Da Receita. Opcional |
| endereco | jsonb | Logradouro, número, complemento, bairro, município, UF e CEP. Em MEI e empresário individual só município, UF e CEP |
| telefone_receita, email_receita | text | Declarados na Receita. Nulos em MEI e empresário individual (LGPD) |
| dados_receita_em | timestamptz | Data da consulta à Receita que gerou os dados. **Nulo com CNPJ preenchido quer dizer "dados pendentes"**: a rotina de preenchimento completa |
| responsavel_nome, responsavel_email, responsavel_telefone | text | Contato do responsável, digitado. Até 200, 200 e 40 caracteres (check) |
| nicho | text | Ramo da empresa, digitado. Nasce com a descrição do CNAE principal. Até 200 caracteres (check) |
| criado_em, atualizado_em | timestamptz | |

A API (`tickets_api`) altera, além de nome, marca e fuso, as colunas de CNPJ, da Receita, de responsável e `nicho` (`grant update` por coluna, migration `20261214000100_cnpj.sql`). Todas as colunas novas aceitam nulo, então as contas que já existiam continuam valendo.

> Divergência do planejado: o escopo previa `marca` e `token_api`. O código tem `marca_logo_url`, `marca_cor`, `token_api_hash` (nunca o token) e `sso_segredo_id`.

### empresas_clientes

Empresas atendidas pela conta.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| id_externo | text | Id na plataforma de origem |
| nome | text | Na criação pela tela, vem da razão social e pode ser editado. A sincronização em lote sobrescreve a cada envio |
| ativa | boolean | Padrão `true` |
| cnpj | text | Normalizado, mesmo formato de `contas.cnpj`. Opcional |
| cnpj_origem | text | Quem informou o CNPJ: `administrador` (tela), `integracao` (sincronização em lote) ou `cliente` (valor de dados antigos: CNPJ informado pelo cliente ao entrar com código; o convite por e-mail não grava mais). Check. Nulo sem CNPJ |
| razao_social, nome_fantasia, situacao_cadastral, situacao_em, cnae_principal, porte, capital_social, natureza_juridica, endereco, telefone_receita, email_receita, dados_receita_em | | Os mesmos de `contas` (lista fixa de campos da Receita; mesmas regras para MEI e empresário individual) |
| responsavel_nome, responsavel_email, responsavel_telefone | text | Contato do responsável **do lado do cliente**, digitado (nas telas, "Contato do cliente") |
| colaborador_responsavel_id | uuid | FK composta `(conta_id, colaborador_responsavel_id)` para `usuarios`, `on delete set null`. Pessoa **da equipe** que sobe e organiza os documentos da empresa (Meus documentos). Opcional. Nome diferente de propósito, para não confundir com `responsavel_*` |

Únicos: `(conta_id, id_externo)`, `(conta_id, id)` e o índice único parcial `empresas_clientes_cnpj_unico (conta_id, cnpj)` onde `cnpj` não é nulo: **o CNPJ é único por conta**. Repetir na mesma conta dá `23505`, traduzido em `409 cnpj_ja_cadastrado`. Empresas clientes de contas diferentes podem ter o mesmo CNPJ.

### usuarios

Usuários por referência. O login vem da plataforma de origem (SSO) ou do login próprio (Supabase Auth). Cada linha é um **vínculo** entre uma pessoa e uma conta.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| id_externo | text | Id na plataforma de origem. No login próprio: `auth:<auth_id>` (equipe) ou `auth:<auth_id>:<empresa_cliente_id>` (cliente) |
| empresa_cliente_id | uuid | FK composta `(conta_id, empresa_cliente_id)` para `empresas_clientes`. Opcional |
| nome, email | text | |
| perfil | perfil_usuario | cliente, atendente ou gestor |
| ativo | boolean | Padrão `true` |
| ultimo_acesso_em | timestamptz | Opcional |
| papel_id | uuid | FK composta `(conta_id, papel_id)` para `papeis`. Opcional. O gatilho `usuarios_papel_padrao` (insert e update de `papel_id` ou `perfil`) preenche, para quem não é cliente e está sem papel, o Atendente, mesmo que o perfil pedido seja `gestor`, e calcula o perfil pelo papel: Dono dá `gestor`; qualquer outro, `atendente` (decisão 0022) |
| status_atendimento | text | `online`, `pausa` ou `offline`. Padrão `offline` |
| pausa_motivo | text | Motivo da pausa atual. Opcional |
| auth_id | uuid | Identidade no Supabase Auth (`auth.users.id`). Nulo para quem entra só pelo SSO. **Sem chave estrangeira** para `auth.users`: o banco do módulo não depende de tabela de outro sistema |
| termos_aceitos_em | timestamptz | Quando a pessoa aceitou os termos de uso e a política de privacidade. Opcional |
| cnpj_informado | text | CNPJ que o cliente final informou ao entrar com o código (normalizado). **Não é mais gravado** desde o fim do código de cliente (decisão 0018); fica só nos dados antigos. Opcional |

Únicos: `(conta_id, id_externo)`, `(conta_id, id)`.
Índices: `usuarios_empresa_idx (conta_id, empresa_cliente_id)`, `usuarios_auth_idx (auth_id)` (onde `auth_id` não é nulo) e o único parcial `usuarios_um_vinculo_equipe (auth_id)` onde `auth_id` não é nulo, `ativo` e `perfil <> 'cliente'`: **no máximo um vínculo de equipe ativo por pessoa no sistema todo**. O cliente pode ter vários vínculos. Para a pessoa entrar na equipe de outra empresa, o vínculo atual precisa ficar `ativo = false` (`POST /equipe/{id}/desvincular`). Quem viola a regra recebe `23505`, traduzido em `409 equipe_em_outra_empresa`.

> Atenção: `usuarios_um_vinculo_equipe` e `usuarios_auth_idx` não incluem `conta_id`. É de propósito: a regra vale entre contas.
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
| bloquear_cnpj_irregular | boolean | `false` | Ligado, a API recusa criar ou editar empresa cliente com CNPJ irregular na Receita e gerar código para ela (`409 cnpj_irregular`). Nunca bloqueia o cliente final. Not null |
| prorrogacao_visivel_cliente | boolean | `true` | O cliente vê a prorrogação do prazo com o motivo e recebe e-mail. Desligado, vê só a previsão nova. Not null. Desde a migration `20261218000100` |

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
| categoria_id | uuid | FK composta para `categorias`. **Opcional** desde a migration `20261217000100`: nulo quando quem abriu só escreveu o assunto (o chamado nasce no nível Básico). Quem envia categoria (integração, chat) continua com ela |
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
| sla_vencido | boolean | Padrão `false`. A prorrogação do prazo não zera a marca de um chamado já vencido; só `sla_iniciar` (escalação e reabertura) a zera |
| lembrete_enviado | boolean | Padrão `false`. Lembrete ao cliente na metade do prazo de encerramento automático |
| primeira_resposta_em, resolvido_em, fechado_em | timestamptz | |
| motivo_fechamento | text | |
| reaberto_qtd | integer | Padrão 0 |
| origem | origem_ticket | Padrão `tela` |
| ticket_principal_id | uuid | FK composta para `tickets`. Reservado para mesclar chamados (fase 3) |
| expectativa_cliente_em | date | Para quando o cliente disse que precisa. Opcional, só na abertura. É o desejo dele, não um prazo: não muda o SLA. O gatilho `tickets_validar_expectativa` (só no `insert`) recusa data anterior a hoje no fuso da conta ou além de 1 ano (`23514`). Migration `20261218000100` |
| sla_vence_original_em | timestamptz | Prazo do nível antes da primeira prorrogação. Nulo = nunca prorrogado neste prazo. Limpo por `sla_iniciar` (escalação e reabertura). Anda com a pausa, a não ser que já tivesse vencido antes dela |
| prorrogacoes_qtd | integer | Padrão 0 (`>= 0`). Quantas vezes o prazo foi prorrogado. **Não** volta a zero ao escalar ou reabrir |
| sla_prazo_min | integer | Depois de prorrogar: minutos úteis do início até o prazo novo (`>= 0`). Substitui o prazo da política em `sla_retomar`, para a pausa continuar valendo sobre a data nova. Nulo = vale a política. Limpo por `sla_iniciar` |
| sla_alerta_min | integer | O mesmo, até o alerta (`>= 0`). Nulo = vale `minutos_alerta(política)`. Limpo por `sla_iniciar` |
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
| empresa_cliente_id | uuid | FK composta `(conta_id, empresa_cliente_id)` para `empresas_clientes`. Opcional. Preenchida nos avisos de CNPJ (`cnpj_informado_cliente` e `cnpj_irregular_cliente`), que não têm chamado |
| contato_id | uuid | FK composta `(conta_id, contato_id)` para `contatos`. Opcional. Preenchida nos avisos de Contatos (migration `20261222000100`), que também não têm chamado |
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
| conversa_id | uuid | Primeiro e-mail desta conversa (mesmo chamado e mesma pessoa). O primeiro aponta para si mesmo. Vira o `In-Reply-To` e o `References` dos seguintes. Migration `20261218000100` |
| para_cliente | boolean | Padrão `false`. `true` quando o destinatário é cliente: só esses e-mails levam `Reply-To` com o token do chamado |
| criado_em, atualizado_em | timestamptz | |

Índices: `email_envios_fila_idx (status, proxima_tentativa_em)` e `email_envios_conversa_idx (ticket_id, usuario_id, criado_em)`. RLS com a política `isolamento_conta`.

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

- RLS ligada, **sem política e sem nenhum grant** para `tickets_api` (`revoke all`): a API não lê nem grava direto. O acesso é só pelas funções `security definer` `gestor_produto`, `plataforma_contas` e `plataforma_criar_conta` (seção "Funções de apoio à API").
- A API não tem rota para criar gestor. Quem cria é o script `scripts/criar-gestor.mjs`, que cria a identidade no Supabase Auth e grava a linha aqui.
- Não tem `unique (conta_id, id)`, porque não tem `conta_id`.

### convites_equipe

Convites por e-mail, de dois tipos: **equipe** (`papel_id` preenchido; inclusive o convite do Operador de uma empresa nova, criado pelo painel da plataforma) e **cliente final** de uma empresa cliente (`empresa_cliente_id` preenchido). Só o Operador (papel Dono) convida pessoas; o convite do próprio Operador sai do painel da plataforma.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| email | text | Em minúsculas (check) |
| nome | text | Opcional |
| papel_id | uuid | FK composta `(conta_id, papel_id)` para `papeis`. **Opcional** desde a migration `20261214000200`: nulo no convite de cliente |
| empresa_cliente_id | uuid | FK composta `(conta_id, empresa_cliente_id)` para `empresas_clientes`. Preenchido só no convite de cliente |
| token_hash | text | Único. Hash SHA-256 (hex) do token do link. O token nunca é guardado |
| convidado_por_id | uuid | FK composta para `usuarios`. Opcional (nulo se foi o token da conta) |
| expira_em | timestamptz | Criação mais 7 dias |
| aceito_em, aceito_por_id | timestamptz, uuid | Preenchidos quando alguém aceita. `aceito_por_id` é FK composta para `usuarios` |
| revogado_em | timestamptz | Preenchido ao revogar (ou ao convidar de novo o mesmo e-mail) |
| criado_em, atualizado_em | timestamptz | |

Check `convites_equipe_tipo`: `papel_id` e `empresa_cliente_id` nunca os dois nem nenhum (um é nulo, o outro não). Índices: `unique (conta_id, id)`, `convites_equipe_conta_idx (conta_id, criado_em desc)` e o único parcial `convites_equipe_um_pendente (conta_id, email, empresa_cliente_id)` com `nulls not distinct`, onde `aceito_em` e `revogado_em` são nulos: um convite pendente por e-mail e destino em cada conta (a API revoga o anterior ao convidar de novo).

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

Permissões: `tickets_api` tem `select, insert, update` em `convites_equipe`, sem `delete`. Em `codigos_clientes` não tem nenhum. Em `gestores_produto` também não tem nenhum.

## CNPJ (cache global e rotina de preenchimento)

Migration `20261214000100_cnpj.sql`. Desenho em `docs/designs/cadastro-cnpj.md`; decisão em `docs/decisoes/0017-cache-global-de-cnpj-sem-conta-id.md`. As colunas novas de `contas`, `empresas_clientes`, `usuarios`, `configuracoes_conta` e `notificacoes` estão nas tabelas acima. Teste pgTAP: `supabase/tests/database/08_cnpj.test.sql` (14 testes).

> Aplicada no Supabase local e na homologação na nuvem em 13/12/2026 (`npm run test:db:nuvem` passou, com `08_cnpj.test.sql` 14 ok).

### cnpj_consultas

Cache global das consultas à Receita. Guarda só dado público, e só os campos da lista fixa (`compartilhado/cnpj.js`, `camposDaReceita`). Nunca guarda o quadro de sócios, nem quem consultou.

> Atenção: tabela sem conta_id. É de propósito (exceção ao princípio multiempresa, aprovada pelo dono do produto em 13/12/2026): a consulta é compartilhada entre as contas para não repetir chamadas ao provedor.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| cnpj | text | PK. Normalizado (check `^[0-9A-Z]{12}[0-9]{2}$`) |
| dados | jsonb | Obrigatório. Só os campos da lista fixa, já com a regra de MEI e empresário individual aplicada |
| fonte | text | Obrigatório. Quem respondeu: `brasilapi` ou `falso` (testes) |
| consultado_em | timestamptz | Padrão `now()`. O cache vale por 30 dias; depois a API consulta de novo |

- RLS ligada, **sem nenhuma política e sem nenhum grant** para `tickets_api`: a API não lê nem grava direto (`42501`). O acesso é só pelas funções `security definer` abaixo.
- Não tem `criado_em`, `atualizado_em` nem `unique (conta_id, id)`.

### Funções do CNPJ

Todas `security definer`, com `search_path` vazio e `revoke` de `public`.

| Função | Quem executa | O que faz |
| --- | --- | --- |
| `tickets.cnpj_cache_ler(p_cnpj)` | `tickets_api` | Devolve `dados`, `fonte` e `consultado_em` do CNPJ, ou nada |
| `tickets.cnpj_cache_gravar(p_cnpj, p_dados, p_fonte)` | `tickets_api` | Grava ou substitui a consulta (`on conflict` atualiza) |
| `tickets.cnpj_cache_limpar()` | Só o dono (`pg_cron`). A API não executa | LGPD: apaga a consulta com mais de 30 dias cujo CNPJ **não** está em nenhuma conta nem empresa cliente. Devolve quantas apagou |
| `tickets.cnpj_pendentes(p_limite)` | `tickets_api` | Contas ativas e empresas clientes ativas (de contas ativas) com CNPJ e `dados_receita_em` nulo, de todas as contas. Devolve `tipo`, `conta_id`, `id`, `cnpj` e `cnpj_origem`. Limite de 1 a 500 (padrão 50) |
| `tickets.cnpj_aplicar(p_tipo, p_id, p_cnpj, p_dados)` | `tickets_api` | Grava os campos da Receita numa conta (`p_tipo = 'conta'`, e `nicho` se estiver vazio) ou empresa cliente (`'empresa'`), **só se o CNPJ da linha ainda é `p_cnpj`**. Devolve se gravou. Tipo diferente dá `22023` |

Job do `pg_cron`: `tickets-limpar-cache-cnpj`, todo dia às 04:17 (`17 4 * * *`), chama `tickets.cnpj_cache_limpar()`.

> Atenção: `cnpj_pendentes` e `cnpj_aplicar` rodam como dono, leem e gravam linhas de várias contas e não filtram por `conta_id`. É exceção deliberada, como as funções do login. Quem chama (`servidor/rotas/cnpj.js`) só passa o que acabou de sair de `cnpj_pendentes` e da consulta à Receita.

## Meus documentos

Migration `20261215000100_documentos.sql`. Desenho em `docs/designs/meus-documentos.md` (fase 1; as colunas `drive_id` ficam nulas até a fase 2, que não foi construída). Teste pgTAP: `supabase/tests/database/09_documentos.test.sql` (27 testes). Todas as tabelas abaixo têm `conta_id`, RLS ligada e a política `isolamento_conta` (comparando com `tickets.conta_atual()`), como as demais. Rotas em `docs/api.md` (seção "Meus documentos").

### pastas_modelo

Modelo de pastas da conta, feito pelo Operador (papel `Dono`). Vale para todas as empresas clientes e é "materializado" em `pastas_documentos`.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| pai_id | uuid | FK composta `(conta_id, pai_id)` para `pastas_modelo`. Nulo = raiz |
| nome | text | De 1 a 120 caracteres (sem contar espaços das pontas) |
| ordem | integer | Padrão 0. Ordem entre as irmãs; as pastas reais herdam essa ordem |
| criado_em | timestamptz | |
| arquivada_em | timestamptz | Arquivar tira a pasta (e as subpastas) do modelo. Não há desarquivar na fase 1 |

Únicos: `(conta_id, id)` e o índice `pastas_modelo_nome_unico`: nome único entre irmãs ativas, sem diferenciar maiúsculas (`lower(nome)`). Índice: `pastas_modelo_pai_idx (conta_id, pai_id)`. Permissões de `tickets_api`: `select`, `insert` e `update` (sem `delete`: a pasta é arquivada, nunca apagada). Esta tabela não tem `atualizado_em`.

### pastas_documentos

As pastas reais de cada empresa cliente: as que vêm do modelo (`modelo_id` preenchido) e as extras, só daquela empresa.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id, empresa_cliente_id | uuid | FK composta para `empresas_clientes` |
| pai_id | uuid | FK composta `(conta_id, empresa_cliente_id, pai_id)` para `pastas_documentos`: a pasta só fica dentro de outra pasta **da mesma empresa**. Nulo = raiz |
| nome | text | De 1 a 120 caracteres |
| modelo_id | uuid | FK composta `(conta_id, modelo_id)` para `pastas_modelo`. Nulo = pasta extra. Pasta do modelo não é editada na empresa |
| criado_em | timestamptz | |
| lixeira_em | timestamptz | Nulo = fora da lixeira |
| lixeira_lote | uuid | Itens que foram juntos para a lixeira na mesma operação têm o mesmo lote. Check: `lixeira_em` e `lixeira_lote` são nulos ou preenchidos juntos |
| drive_id | text | Reservado para uma integração com o Google Drive (sem desenho desde 14/12/2026). Sempre nulo |

Únicos: `(conta_id, id)`, `(conta_id, empresa_cliente_id, id)` e os índices parciais `pastas_documentos_nome_unico` (nome único entre irmãs **fora da lixeira**, sem diferenciar maiúsculas), `pastas_documentos_modelo_unico (conta_id, empresa_cliente_id, modelo_id)` (uma pasta real por pasta do modelo em cada empresa) e `pastas_documentos_drive_unico (conta_id, drive_id)`. Check `pastas_documentos_modelo_fora_da_lixeira`: pasta do modelo nunca fica na lixeira (ao arquivar no modelo, ela perde o `modelo_id` antes). Índices de apoio: pai, modelo e lote. Permissões de `tickets_api`: `select`, `insert`, `update` e `delete` (só "apagar de vez", pela API, a partir da lixeira).

### documentos

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id, empresa_cliente_id | uuid | FK composta para `empresas_clientes` |
| pasta_id | uuid | FK composta `(conta_id, empresa_cliente_id, pasta_id)` para `pastas_documentos`: o documento só fica numa pasta da própria empresa |
| nome | text | De 1 a 255 caracteres. Pode repetir na mesma pasta |
| chave_storage | text | Caminho no bucket `documentos-clientes`: `<conta_id>/<empresa_cliente_id>/<documento_id>` |
| tamanho_bytes | bigint | 0 ou mais |
| tipo_mime | text | |
| enviado_por_id | uuid | FK composta para `usuarios`. Opcional |
| origem | text | `sistema` (padrão). `drive` é aceito pelo banco, mas nada grava |
| criado_em | timestamptz | |
| lixeira_em, lixeira_por_id, lixeira_lote | | Como em `pastas_documentos`; `lixeira_por_id` é FK composta para `usuarios` |
| drive_id | text | Reservado, sempre nulo. Índice único parcial `documentos_drive_unico (conta_id, drive_id)` |

Único: `(conta_id, id)`. Índices: pasta, empresa, `enviado_por_id` e lote. Permissões de `tickets_api`: `select`, `insert`, `update` e `delete`. Esta tabela não tem `atualizado_em`.

### documentos_eventos

Registro de tudo que muda em pastas e documentos. Era a fila de saída para o robô do Drive da fase 2, que foi retirada em 14/12/2026; hoje só se grava, e ninguém lê.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | bigint | PK, `generated always as identity` |
| conta_id, empresa_cliente_id | uuid | FK composta para `empresas_clientes` |
| tipo | text | Check: `pasta_criada`, `pasta_renomeada`, `pasta_movida`, `pasta_lixeira`, `pasta_restaurada`, `pasta_apagada`, `documento_criado`, `documento_renomeado`, `documento_movido`, `documento_lixeira`, `documento_restaurado`, `documento_apagado` |
| alvo_id | uuid | Pasta ou documento. Sem FK: o item pode ter sido apagado de vez |
| autor_id | uuid | FK composta para `usuarios`. Nulo = sistema (ex.: materialização do modelo numa empresa nova pela integração) |
| dados | jsonb | Detalhes do evento (nome, nome anterior, pasta de origem e destino, lote...). Padrão `{}` |
| criado_em | timestamptz | |
| aplicado_em | timestamptz | Sempre nulo (não há robô que aplique) |

Índices: `(conta_id, empresa_cliente_id, id)` e `(conta_id, alvo_id)`. Permissões de `tickets_api`: `select` e `insert` (mais o uso da sequência). Não tem `delete` nem `update` na fase 1.

> Atenção: `documentos_eventos` não tem `atualizado_em`, não tem prazo de retenção (cresce sem limpeza) e ninguém a consome na fase 1. É pendência de engenharia.

### Gatilhos e funções de Meus documentos

| Item | O que faz |
| --- | --- |
| `tickets.materializar_modelo(p_conta, p_empresa, p_autor)` | Único ponto que transforma o modelo em pastas reais. Cria, de cima para baixo, as pastas do modelo que faltam em cada empresa cliente da conta (ou só em `p_empresa`). Pasta extra com o mesmo nome no mesmo lugar é **adotada** (ganha o `modelo_id`). Cada pasta criada grava um evento `pasta_criada`. Devolve quantas criou. Roda com os direitos de quem chama (a RLS vale). `tickets_api` executa |
| `empresas_clientes_modelo_documentos` (gatilho `after insert` em `empresas_clientes`, função `tickets.empresa_recebe_modelo`) | Empresa cliente nova recebe a árvore inteira do modelo. Cobre todos os caminhos de criação: tela, sincronização pela integração e SQL |
| `tickets.arquivar_pasta_modelo(p_conta, p_modelo, p_autor)` | Arquiva a pasta e as subpastas do modelo. Em cada empresa, de baixo para cima: a pasta sem documento e sem subpasta fora da lixeira vai para a lixeira e perde o `modelo_id`; as demais só perdem o `modelo_id`. Um único `lixeira_lote` por operação. Devolve `pastas_modelo`, `para_lixeira` e `viraram_extras`, ou nulo se a pasta não existe ou já foi arquivada. `tickets_api` executa |
| `usuarios_limpar_colaborador_responsavel` (gatilho `after update of ativo, perfil` em `usuarios`, função `tickets.limpar_colaborador_responsavel`) | Pessoa desativada ou que virou cliente deixa de ser colaborador responsável, na mesma transação |
| `tickets.criar_papeis_padrao(p_conta)` | Recriada: Dono nasce com `documentos.ver` e `documentos.gerenciar`; Atendente (Colaborador) sem nenhuma. A migration também acrescentou as chaves nos papéis do sistema que já existiam. (Gestor e Supervisor saíram em 18/12/2026.) |

> Atenção: a coluna `empresas_clientes.colaborador_responsavel_id` tem índice parcial `empresas_clientes_colaborador_idx (conta_id, colaborador_responsavel_id)`. Não há mais papéis personalizados (decisão 0022): o Operador liga as chaves de documentos para todos os colaboradores pela tela de papéis.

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
| `tickets.consumir_requisicao(p_conta)` | `tickets_api` (`security definer`) | Soma 1 na janela do minuto. Devolve os segundos até a próxima janela se a conta passou de `limite_requisicoes_min`, ou nulo. Chamada em `auth.js` depois que a conta é conhecida |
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
| `tickets.criar_papeis_padrao(p_conta)` | Só o dono (`security definer`; `revoke` de `public`). A API não executa | Cria Dono e Atendente (sem repetir) e dá o papel Atendente a quem é da equipe e está sem papel. Recriada na migration `20261214000200` (que apagou o papel Administrador) e de novo na `20261221000100`, que deixou só os dois papéis: quem tinha Gestor, Supervisor ou papel da conta virou Atendente, convites pendentes desses papéis foram revogados e os antigos passaram a apontar para o Atendente |
| `tickets.depois_criar_conta()` | Gatilho `contas_papeis_padrao` | Conta nova já nasce com os papéis padrão e, desde a migration `20261217000100`, com os cinco cargos (veja "Cargos e carteira de clientes") |
| `tickets.papel_padrao_usuario()` | Gatilho `usuarios_papel_padrao` | Roda em `insert` e em `update of papel_id, perfil`. Quem não é cliente e está sem papel recebe o Atendente; o perfil sai do papel (Dono dá `gestor`, qualquer outro dá `atendente`). Desde a migration `20261221000100` |
| `tickets.registrar_acesso(p_conta, p_usuario, p_nome, p_perfil, p_acao, p_ip, p_dispositivo, p_sucesso)` | `tickets_api` (`security definer`) | Grava em `log_acessos`. Roda como dono porque o SSO recusado acontece antes de a conta estar no contexto da transação |

Os dois papéis (permissões em `docs/permissoes.md`): Dono (Operador nas telas) tem as 18; Atendente (Colaborador nas telas) tem o conjunto menor que o Operador escolhe, sem nenhuma `admin.*`. Quem pode convidar, desvincular e cuidar dos acessos de clientes é decidido pela API pelo **nome** do papel (só o Dono), não pelas chaves de permissão.

> Atenção: `registrar_acesso` roda como dono e aceita qualquer `conta_id` recebido. Quem chama (`servidor/auth.js` e `servidor/rotas/acesso.js`) passa a conta já resolvida pelo SSO ou pelo login próprio.

Funções do login autônomo (migration `20261213000100_login_autonomo.sql`). Todas `security definer`, com `search_path` vazio, `revoke` de `public` e `grant execute` só para `tickets_api`. Existem porque, antes de escolher a empresa, o RLS esconde tudo. São exceção deliberada à regra de filtrar por `conta_id`: rodam como dono e devolvem só o mínimo.

| Função | O que faz |
| --- | --- |
| `tickets.vinculos_da_identidade(p_auth)` | Vínculos ativos de uma identidade em contas ativas (para clientes, só de empresas cliente ativas): conta, papel, empresa cliente. Alimenta "Escolha a empresa" e a troca de empresa |
| `tickets.equipe_em_outra_conta(p_email, p_auth, p_conta)` | A pessoa (por identidade ou por e-mail) já é equipe ativa em OUTRA conta ativa? A API usa ao convidar, para recusar antes de mandar o e-mail. O índice `usuarios_um_vinculo_equipe` é a garantia final |
| `tickets.convite_por_hash(p_hash)` | Convite pelo hash do token, com conta, e-mail, nome, papel, empresa cliente (`empresa_cliente_id`, `empresa_nome`) e se já foi aceito ou revogado. Devolve também os vencidos, para a tela explicar o motivo. Convite de cliente só aparece se a empresa cliente está ativa. Quem decide se vale é a API. Recriada na migration `20261214000200` (colunas novas) |

Apagadas na migration `20261214000200_cadastro_interno.sql`: `tickets.criar_conta_autonoma` (a empresa não nasce mais no primeiro login de quem se cadastrou) e `tickets.codigo_cliente_por_hash` (sem código de cliente).

Funções do cadastro interno (migration `20261214000200_cadastro_interno.sql`). Todas `security definer`, com `search_path` vazio, `revoke` de `public` e `grant execute` só para `tickets_api`:

| Função | O que faz |
| --- | --- |
| `tickets.gestor_produto(p_auth, p_id)` | Gestor do produto **ativo**, pela identidade (login) ou pelo id (sessão da plataforma). Devolve `id`, `auth_id`, `email` e `nome` |
| `tickets.plataforma_contas(p_gestor)` | Lista das empresas assinantes para o painel: dados da conta, o Operador (nome e e-mail) ou o convite pendente dele, e as contagens de equipe e de clientes ativos. Confere de novo que o gestor está ativo; sem gestor ativo, devolve nada |
| `tickets.plataforma_criar_conta(p_gestor, p_nome, p_slug, p_cnpj)` | Cria a empresa assinante com a configuração padrão (a mesma que o login autônomo criava): `configuracoes_conta`, calendário seg–sex 9h–18h, feriados nacionais, filas Básico (N1), Intermediário (N2) e Avançado (N3), SLA de 1440, 2880 e 4320 minutos (alerta em 80%) e duas categorias (Dúvida de uso e Outros). Os papéis, com o Dono, vêm do gatilho `contas_papeis_padrao`. Grava `criada_por_gestor_id`. Gestor inativo dá `42501`. CNPJ já usado por outra conta dá erro `P0001` com `hint = cnpj_ja_cadastrado` (a API traduz em `409`), com trava `pg_advisory_xact_lock` por CNPJ |
| `tickets.identidade_existe(p_email)` | Devolve só verdadeiro ou falso: o e-mail já tem login em `auth.users`? A tela de convite usa para pedir só a senha. Nunca devolve dados da pessoa |

> Atenção: `plataforma_criar_conta` roda como dono e cria uma conta inteira. Quem chama (`servidor/rotas/plataforma.js`) só passa o `id` de um gestor já conferido pela sessão da plataforma, e a função confere de novo que ele está ativo. Carnaval e Corpus Christi não são cadastrados como feriado (> A confirmar: [A DEFINIR], como no seed).

> Atenção: `plataforma_contas` e `identidade_existe` leem linhas de várias contas (e `auth.users`). O primeiro só devolve algo a gestor ativo; o segundo só devolve verdadeiro ou falso.

> Atenção: `vinculos_da_identidade`, `equipe_em_outra_conta` e `convite_por_hash` leem linhas de várias contas. Quem chama precisa passar uma identidade ou um hash já em mãos.

Funções de trâmites, prazos e resposta por e-mail (migration `20261218000100_tramites_prazos_email.sql`):

| Função | Quem executa | O que faz |
| --- | --- | --- |
| `tickets.validar_expectativa_cliente()` | Gatilho `tickets_validar_expectativa` (antes do `insert`, só com a data preenchida) | Recusa data esperada anterior a hoje (no fuso da conta) ou além de 1 ano (`23514`) |
| `tickets.sla_prorrogar(p_ticket, p_vence, p_justificativa, p_autor, p_agora)` | `tickets_api` | Troca o prazo por uma data maior (`23514` se não for maior que o atual e que `p_agora`). Guarda o original na primeira vez, soma a contagem, grava `sla_prazo_min` e `sla_alerta_min`, refaz o alerta, zera `sla_alerta_enviado` e **mantém** `sla_vencido` (fica `true` se já estava, ou se o prazo antigo já tinha passado com o relógio andando; prorrogar depois do vencimento não apaga o atraso), e grava em `prazo_prorrogacoes` e o evento `prazo_prorrogado`. Devolve o id da prorrogação. Quem pode e em que situação é conferido pela API |
| `tickets.sla_iniciar(...)` | `tickets_api` | Recriada: além do que já fazia, limpa `sla_vence_original_em`, `sla_prazo_min` e `sla_alerta_min` (prazo novo na escalação e na reabertura). Não zera `prorrogacoes_qtd` |
| `tickets.sla_retomar(...)` | `tickets_api` | Recriada: com `sla_prazo_min` preenchido, o novo prazo usa os minutos da prorrogação, e nunca fica antes da data prometida. Desconta a pausa também do prazo original, a não ser que ele já tivesse vencido antes da pausa. O alerta usa `sla_alerta_min` |
| `tickets.conversa_do_email(p_ticket, p_usuario)` | `tickets_api` | Devolve o id da conversa (o primeiro e-mail do chamado para essa pessoa), ou nulo se não houve |
| `tickets.montar_email(...)` | `tickets_api` | Recriada: tipo novo `prazo_prorrogado` ("Prazo de entrega alterado para <data>. Motivo: <justificativa>") e assunto fixo `Chamado #<número>: <assunto>` em todos os tipos; o título do aviso foi para a primeira linha do corpo |
| `tickets.enfileirar_email()` | Gatilho `notificacoes_enfileirar_email` | Recriada: grava `para_cliente` e `conversa_id` |
| `tickets.definir_email_token(p_ticket, p_token)` | `tickets_api` (`security definer`; `revoke` de `public`) | Grava `tickets.email_token`. Roda como dono porque o envio não tem conta na sessão |
| `tickets.chamado_do_email_token(p_token)` | `tickets_api` (`security definer`; `revoke` de `public`) | Devolve `conta_id` e `ticket_id` do chamado com esse token, ou nada. Alimenta `POST /webhooks/email` |

> Atenção: `definir_email_token` e `chamado_do_email_token` rodam como dono e não filtram por `conta_id`: o token é a prova. A API confere o token de novo com o HMAC do servidor antes de aceitar (`servidor/rotas/email-entrada.js`), então um valor gravado no banco por outro caminho não abre nada.

> Atenção: `definir_email_token` grava o token que a API calcula, e a função não valida o formato nem que o token é o do chamado. Quem chama é só o servidor.

## Storage

Bucket `ticket-anexos`, criado pela mesma migration. É privado (`public = false`), com limite de 50 MB por arquivo e sem políticas de acesso. Só a API grava, com a chave de serviço, no caminho `<conta_id>/<ticket_id>/<uuid>-<nome>` (guardado em `ticket_anexos.chave_storage`). Anexo que chega por e-mail usa o caminho `<conta_id>/<ticket_id>/email-<id em emails_recebidos>-<posição>-<nome>`, e repetir o processamento do mesmo e-mail sobrescreve o objeto em vez de duplicar. O download é por URL assinada de 5 minutos.

Bucket `documentos-clientes` (migration `20261215000100_documentos.sql`, Meus documentos). Também privado, com limite de 50 MB por arquivo e sem políticas de acesso. Só a API grava, com a chave de serviço, no caminho `<conta_id>/<empresa_cliente_id>/<documento_id>` (guardado em `documentos.chave_storage`). O limite por arquivo da conta (`tamanho_max_anexo_mb`) vale também aqui. O download é por URL assinada de 5 minutos.

Bucket `contatos-anexos` (migration `20261222000100_contatos.sql`, Contatos). Também privado, com limite de 10 MB por arquivo (`file_size_limit` 10485760) e sem políticas de acesso. Só a API grava, com a chave de serviço, no caminho `<conta_id>/<contato_id>/<uuid>-<nome>` (guardado em `contato_anexos.chave_storage`). A API ainda confere o limite da conta (`tamanho_max_anexo_mb`) e fica com o menor. O download é por URL assinada de 5 minutos.

> Atenção: `storage.buckets` é do Supabase e não tem `conta_id`. O isolamento por conta vem do caminho do arquivo e da API, que só assina URL de anexo ou de documento que o RLS deixa ler.

> Atenção: o envio grava o arquivo no Storage antes de a transação do banco terminar. Se a transação falhar depois, o objeto fica órfão no bucket (vale para anexos e documentos). Em Contatos o servidor tenta apagar os arquivos quando a gravação falha, então só sobra órfão se ele cair entre o envio e a gravação. Não há limpeza de órfãos.

## Pendentes de fases futuras

Fase 2: webhooks e webhook_entregas. Ainda não existem no banco. A tabela `avaliacoes` já existe (fase 1 do sistema completo).

Sistema completo (decisão 0009), ainda sem tabelas: tokens de API com escopos e e-mails recebidos. Os artigos ganharam tabelas (veja "Base de conhecimento (FAQ) por produto"). Relatórios personalizados ganharam tabela na fase 3.
