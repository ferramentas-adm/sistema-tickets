# Modelo de dados: contas, empresas, usuários e configuração

Parte de `docs/modelo-de-dados.md` (índice e convenções gerais).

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
| cnpj_origem | text | Quem informou o CNPJ: `administrador` (tela), `integracao` (sincronização em lote) ou `cliente` (CNPJ informado pelo cliente: dados antigos, do código de acesso, e, desde 18/12/2026, a empresa que nasce no aceite de convite de cliente sem empresa). Check. Nulo sem CNPJ |
| razao_social, nome_fantasia, situacao_cadastral, situacao_em, cnae_principal, porte, capital_social, natureza_juridica, endereco, telefone_receita, email_receita, dados_receita_em | | Os mesmos de `contas` (lista fixa de campos da Receita; mesmas regras para MEI e empresário individual) |
| responsavel_nome, responsavel_email, responsavel_telefone | text | Contato do responsável **do lado do cliente**, digitado (nas telas, "Contato do cliente") |
| colaborador_responsavel_id | uuid | FK composta `(conta_id, colaborador_responsavel_id)` para `usuarios`, `on delete set null`. Pessoa **da equipe** que sobe e organiza os documentos da empresa (Meus documentos). Opcional. Nome diferente de propósito, para não confundir com `responsavel_*` |
| convite_aceito_em | timestamptz | Quando a primeira pessoa da empresa aceitou o convite. O gatilho `convites_equipe_marcar_empresa` preenche no aceite e nunca sobrescreve. A migration preencheu as empresas que já tinham convite aceito |
| ficha_vista_em | timestamptz | Quando o Operador abriu a ficha depois do aceite (tira a etiqueta "Novo"). A migration preencheu as empresas antigas com a hora da migration |

> A confirmar: nenhuma rota grava `ficha_vista_em` ainda, e nenhuma tela mostra a etiqueta "Novo". Isso fica para a aba Clientes (Parte 2).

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
| telefone | text | Telefone ou WhatsApp que o cliente informou ao aceitar o convite (check: até 40 caracteres). Opcional. Gravado só quando a empresa nasce no aceite. A anonimização limpa |
| cargo_na_empresa | text | Cargo da pessoa na empresa cliente, em texto livre (check: até 120 caracteres). **Não é** o cargo da equipe (`cargos`). Opcional, gravado como `telefone`. A anonimização limpa |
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
