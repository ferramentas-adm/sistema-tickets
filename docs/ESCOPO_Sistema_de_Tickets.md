# Escopo técnico detalhado – Sistema de Tickets (Help Desk)

> **Para quem vai construir (pessoa ou IA):** este documento é a especificação completa do sistema. Leia inteiro antes de escrever código. Siga as regras da seção 0. Onde houver **[A DEFINIR]**, não invente: use a sugestão indicada como padrão configurável e registre a dúvida na lista de decisões pendentes.
>
> Versão: 27/11/2026 · Responsável: Felipe Silva (dono da área de suporte) · Aprovação técnica: Lucas (líder de tecnologia)

---

## 0. Direcionamento para quem vai desenvolver

1. **Construa por etapas, na ordem da seção 16.** Não pule para telas antes de ter modelo de dados, motor de SLA e API funcionando e testados.
2. **API primeiro.** Toda tela consome a API. Nenhuma tela, script ou outro sistema acessa as tabelas do módulo diretamente.
3. **Multiempresa desde a primeira linha.** Toda tabela tem `conta_id`. Toda consulta filtra por `conta_id` obtido do token, nunca de um parâmetro enviado pelo cliente.
4. **O sistema é um produto separado.** Ele roda dentro do Silva Connect no início, mas não pode depender de tabelas, sessões ou código do Silva Connect. A integração é só por API, token e webhooks.
5. **Não invente regra de negócio.** Valores marcados como [A DEFINIR] devem existir como configuração por conta, com o padrão sugerido.
6. **Teste o motor de SLA com testes automatizados** antes de qualquer tela (casos da seção 15).
7. **Documente enquanto constrói.** Toda mudança de endpoint, tabela, regra ou tela atualiza `/docs` (seção 17).
8. **Segurança:** nunca grave senha, token ou chave de API em log, mensagem de chamado ou documentação.
9. **Idioma:** textos de interface e mensagens em português do Brasil. Nomes de código: [A DEFINIR] (sugestão: tabelas e campos em português, como neste documento).
10. **Fuso padrão:** America/Sao_Paulo. Datas gravadas em UTC no banco e convertidas pelo fuso do calendário da conta.

---

## 1. Contexto do negócio

- O **Grupo Silva** vende dois produtos:
  - **Terceirização Comercial:** time comercial terceirizado (SDR, closer ou vendedor), que trabalha pelo WhatsApp comercial do cliente e registra tudo no Silva Connect. Não inclui IA.
  - **Terceirização + Marketing (2.0):** tudo do anterior, mais posicionamento no Instagram, formulário de qualificação na bio e **IA de SDR** (agente de IA que qualifica leads pelo WhatsApp, usando a chave da Claude Platform do cliente).
- O **Silva Connect** é a plataforma da empresa (CRM): o profissional registra prospecções, agenda e relatórios; o cliente acompanha a operação. Tem ambiente de homologação na Cloud.
- **Problema atual:** o suporte acontece no WhatsApp (grupo de cada projeto, mensagens diretas para a tecnologia). Não há controle de prazo, fila nem histórico.
- **Meta:** o cliente nunca chama a tecnologia no WhatsApp. Ele consulta FAQ e tutoriais dentro da plataforma; se não resolver, abre um chamado com prazo garantido.
- **Decisão de compra:** foram avaliadas TomTicket, Zoho Desk, Jira Service Management, Zendesk, Movidesk e Freshdesk. Decidiu-se **desenvolver internamente**, usando as funções dessas ferramentas como referência (TomTicket Enterprise como principal).
- **Visão de produto:** depois de validado no Grupo Silva, o sistema será **comercializado para outras empresas**. Por isso é multiempresa e acessado por API.
- Início do desenvolvimento: **30/11/2026**.

---

## 2. Objetivo e escopo

**Objetivo:** todo pedido de suporte vira um chamado com dono, prazo (SLA), status e histórico, aberto e acompanhado dentro da plataforma de origem.

### 2.1 Dentro do escopo

- Central de ajuda que leva ao FAQ e aos tutoriais antes de abrir chamado.
- Abertura, acompanhamento, resposta e reabertura de chamados pelo cliente.
- Três níveis de suporte (N1, N2, N3) com filas próprias.
- SLA em horas úteis (turnos e feriados), com pausa, alertas e escalonamento.
- Fila do atendente, notas internas, respostas padrão, histórico e auditoria.
- Notificações por e-mail e dentro da plataforma.
- Configurações por conta (gestor).
- API REST, autenticação por conta e SSO; webhooks (fase 2).
- Relatórios e dashboard (fase 2).

### 2.2 Fora do escopo

- Conteúdo de FAQ e Wiki (fica em outra área do Silva Connect; o sistema só aponta para eles via links/IDs configurados).
- Atendimento por WhatsApp, chat ao vivo, telefonia, redes sociais.
- IA respondendo chamados.
- Cobrança/faturamento das contas que comprarem o sistema (futuro).

---

## 3. Glossário

| Termo | Significado |
| --- | --- |
| Conta | Empresa que usa o sistema (o Grupo Silva é a primeira). Isola todos os dados. |
| Empresa cliente | Empresa atendida pela conta (no Grupo Silva: cada cliente da Terceirização). |
| Usuário | Pessoa que acessa: cliente, atendente ou gestor. |
| Plataforma de origem | Sistema onde o usuário faz login (Silva Connect, no início). |
| Chamado / ticket | Pedido de suporte. |
| Nível | N1 (uso), N2 (integração e automação), N3 (engenharia). |
| Fila | Grupo de atendentes que recebe chamados de um nível. |
| SLA | Prazo de resolução do chamado, em horas úteis. |
| Calendário | Turnos de trabalho e feriados que definem as horas úteis. |
| Nota interna | Mensagem que só o time vê. |
| Resposta padrão | Texto pronto que o atendente insere (macro). |

---

## 4. Perfis e permissões

| Ação | Cliente | Atendente | Gestor | Sistema (token da conta) |
| --- | --- | --- | --- | --- |
| Ver central de ajuda | Sim | Sim | Sim | – |
| Abrir chamado | Sim (para a própria empresa) | Sim (em nome de um cliente) | Sim | Sim |
| Ver chamados | Só os que o cliente abriu, mais os que o time ou a API abriram em nome da empresa dele (decisão 0027, 18/12/2026; antes: todos da própria empresa) | Das filas de que é membro + os atribuídos a ele | Todos da conta | Todos da conta |
| Responder (mensagem pública) | Sim, nos próprios | Sim | Sim | Sim |
| Nota interna | Não (nem vê que existe) | Sim | Sim | Sim |
| Anexar arquivo | Sim | Sim | Sim | Sim |
| Assumir / atribuir responsável | Não | Assumir para si; atribuir na própria fila | Qualquer | Sim |
| Mudar status | Só "confirmar solução" e, se a conta deixar, encerrar o próprio chamado aberto (decisão 0027, 18/12/2026: nada reabre) | Sim | Sim | Sim |
| Mudar nível / escalar | Não | Sim | Sim | Sim |
| Mudar prioridade | Não | Sim | Sim | Sim (só pela API desde 18/12/2026; as telas não têm prioridade de chamado, decisão 0027) |
| Configurações (SLA, filas, categorias, calendário, respostas padrão) | Não | Não | Sim | Sim |
| Relatórios | Não | Os próprios | Todos | Sim |

Atendentes têm um ou mais níveis (N1, N2, N3) por meio das filas. Mínimo inicial: 5 atendentes no Grupo Silva.

---

## 5. Arquitetura

```
Silva Connect (telas + login) ──┐
                                ├──► API de tickets ──► Banco do módulo (conta_id em tudo)
Outras plataformas (futuro) ────┘         │                     │
                                          │                     ├─ Storage de anexos
                                          │                     └─ Fila de jobs (SLA, e-mails, webhooks)
                                          └──► Webhooks para a plataforma de origem
```

### 5.1 Princípios

1. **API primeiro:** as telas chamam a API; nada acessa o banco do módulo diretamente.
2. **Isolamento:** código, banco (ou schema) e deploy próprios. Sem chave estrangeira para tabelas do Silva Connect.
3. **Multiempresa:** `conta_id` em todas as tabelas, em todos os índices únicos e em todos os filtros.
4. **Usuários por referência:** o módulo guarda `id_externo`, nome, e-mail e perfil. Cria/atualiza o usuário no primeiro acesso (provisionamento just-in-time pelo token SSO).
5. **Configuração por conta:** SLA, calendários, feriados, categorias, filas, respostas padrão, marca.
6. **Eventos:** toda mudança relevante gera um evento interno; webhooks e notificações consomem esses eventos.
7. **Telas reaproveitáveis:** central de ajuda e formulário de abertura como componente/widget embutível (script ou iframe) em outras plataformas.

### 5.2 Componentes

| Componente | Responsabilidade |
| --- | --- |
| API REST | Regras de negócio, autenticação, permissões, validações |
| Motor de SLA | Calcular vencimento em horas úteis, pausar, retomar, recalcular |
| Agendador (job a cada 1 minuto, sugerido) | Disparar alertas, marcar vencidos, encerrar chamados parados |
| Serviço de notificações | E-mail e notificação na plataforma |
| Serviço de webhooks (fase 2) | Entregar eventos assinados com reenvio |
| Storage | Guardar anexos (nunca no banco) |
| Front-end | Telas do cliente, atendente e gestor dentro do Silva Connect |

Stack, banco, storage e serviço de e-mail: **[A DEFINIR]** com o Lucas na etapa 1.

### 5.3 Ambientes

- Desenvolvimento local.
- Homologação: Cloud de homologação do Silva Connect.
- Produção: [A DEFINIR].
- Variáveis de ambiente para todos os segredos (nunca no código).

---

## 6. Funcionalidades por fase

Referências: TomTicket (T), Zoho Desk (Z), Jira Service Management (J), Zendesk (ZD).

### 6.1 MVP

| # | Funcionalidade | Referência |
| --- | --- | --- |
| M1 | Abertura de chamado: categoria, assunto, descrição, anexos, campos extras por categoria | T, J |
| M2 | Sugestão de FAQ/tutoriais antes de abrir | T, Z |
| M3 | Níveis N1/N2/N3 com filas; categoria define nível e fila padrão | T, J |
| M4 | SLA em horas úteis com turnos e feriados | T, Z |
| M5 | Pausa do SLA em "Aguardando cliente" | – |
| M6 | Escalonamento de nível e alertas de prazo | T, Z |
| M7 | Fila do atendente ordenada pelo SLA | J |
| M8 | Notas internas, histórico, respostas padrão | T, ZD |
| M9 | Painel do cliente: acompanhar, responder, confirmar solução (reabrir saiu em 18/12/2026, decisão 0027) | T, J |
| M10 | Encerramento automático de chamados parados | T |
| M11 | Notificações por e-mail e na plataforma | Todas |
| M12 | API REST com autenticação por conta e SSO | T, Z |
| M13 | Perfis e permissões | Todas |
| M14 | Multiempresa (`conta_id`) | – |
| M15 | Configurações do gestor | Todas |
| M16 | Proteção de credenciais em mensagens | – |

### 6.2 Fase 2

| # | Funcionalidade | Referência |
| --- | --- | --- |
| F2.1 | Avaliação do atendimento (nota 1–5 e comentário) | T, Z, ZD |
| F2.2 | Atribuição automática em rodízio por fila | T, Z |
| F2.3 | Justificativa obrigatória de SLA não cumprido | T |
| F2.4 | Dashboard e relatórios | Todas |
| F2.5 | Webhooks | T, Z |

### 6.3 Fase 3

| # | Funcionalidade | Referência |
| --- | --- | --- |
| F3.1 | Mesclar chamados duplicados (principal e secundários) | Z, ZD |
| F3.2 | Chamados recorrentes e respostas agendadas | T |
| F3.3 | Fluxos de aprovação | T, Z |
| F3.4 | Atribuição por habilidade | ZD, Z |
| F3.5 | Widget embutível para outras plataformas | Z |
| F3.6 | Painel de administração de contas (venda do produto) | – |

---

## 7. Regras de negócio detalhadas

### 7.1 Chamado

- **Número visível:** sequencial por conta (`numero`), começando em 1. Exibido como `#123`. Único por `conta_id`.
- **Campos obrigatórios na abertura:** categoria, assunto (5 a 150 caracteres), descrição (mínimo 10 caracteres) e os campos extras obrigatórios da categoria.
- **Prioridade:** Baixa, Normal (padrão), Alta, Urgente. No MVP a prioridade não altera o prazo; só ordena a fila dentro do mesmo vencimento. [A DEFINIR] se Urgente terá prazo próprio.
- **Empresa cliente:** vem do usuário que abre. Atendente abrindo em nome do cliente escolhe a empresa.
- **Edição:** o cliente não edita assunto nem descrição depois de aberto; complementa por nova mensagem.
- **Exclusão:** chamados nunca são apagados. Somente o gestor pode arquivar (fase 3).

### 7.2 Status

| Status | Significado | SLA |
| --- | --- | --- |
| Novo | Aberto, ninguém assumiu | Corre |
| Em atendimento | Atendente responsável trabalhando | Corre |
| Aguardando cliente | Depende de resposta do cliente | **Pausado** |
| Resolvido | Solução enviada, aguardando confirmação ou prazo de reabertura | Parado (concluído) |
| Fechado | Encerrado em definitivo | Parado |

Transições permitidas:

| De | Para | Quem | Gatilho |
| --- | --- | --- | --- |
| Novo | Em atendimento | Atendente/gestor | Assumir ou primeira resposta pública do atendente |
| Em atendimento | Aguardando cliente | Atendente | Ação explícita ao responder |
| Aguardando cliente | Em atendimento | Sistema | Cliente envia mensagem |
| Aguardando cliente | Fechado | Sistema | Sem resposta do cliente no prazo de encerramento automático |
| Em atendimento | Resolvido | Atendente | Marca como resolvido (mensagem de solução obrigatória) |
| Resolvido | Fechado | Cliente ou sistema | Cliente confirma, ou acaba o prazo de reabertura |
| Resolvido | Em atendimento | Cliente | ~~Reabre dentro do prazo~~ Não existe mais: nada reabre (decisão 0027, 18/12/2026) |
| Qualquer aberto | Fechado | Gestor | Encerramento manual com motivo (duplicado, indevido) |

Qualquer outra transição é recusada pela API (erro 409).

### 7.3 Níveis, filas e escalonamento

- Cada categoria tem `nivel_padrao` e `fila_padrao_id`.
- No MVP há uma fila por nível: N1, N2, N3.
- **Escalar:** atendente muda o nível (N1→N2, N2→N3, ou para baixo). O chamado vai para a fila do novo nível, o responsável é limpo, o status continua "Em atendimento" e o SLA é recalculado (7.4). Motivo da escalação obrigatório (registrado como nota interna).
- **Assumir:** atendente da fila clica em "Assumir" e vira responsável.
- **Atribuição automática (fase 2):** rodízio entre membros ativos da fila.

### 7.4 SLA

Prazos de resolução propostos (aprovação pendente; configuráveis por conta e nível):

| Nível | O que entra | Exemplos | Prazo padrão |
| --- | --- | --- | --- |
| N1 | Dúvida de uso | Acesso ao Silva Connect, onde ver relatório, convite que não chegou | 24 horas úteis |
| N2 | Integração e automação | WhatsApp desconectado, Google Agenda, CRM, IA de SDR | 48 horas úteis |
| N3 | Engenharia | Plataforma fora do ar, erro de sistema, perda de dados | 72 horas úteis |

Regras:

1. **Horas úteis** = minutos dentro dos turnos do calendário da conta, excluindo feriados.
2. O relógio **começa na abertura**. Se aberto fora do turno, começa no início do próximo turno.
3. **Pausa** em "Aguardando cliente": grava `sla_pausado_em`; ao sair, soma o tempo útil já consumido e recalcula o vencimento a partir do momento da retomada com os minutos restantes.
4. **Escalação:** novo prazo integral do novo nível, contado da escalação. O vencimento anterior fica registrado em `ticket_eventos`.
5. **Reabertura:** novo prazo integral do nível atual, contado da reabertura.
6. **Resolvido/Fechado:** relógio para; grava `resolvido_em`. SLA cumprido se `resolvido_em <= sla_vence_em`.
7. **Primeira resposta:** grava `primeira_resposta_em` na primeira mensagem pública do atendente. [A DEFINIR] se haverá prazo próprio de primeira resposta.
8. **Alertas:** ao atingir o percentual de alerta (padrão sugerido 80%, [A DEFINIR]) notifica responsável e gestor; ao vencer, notifica de novo e marca `sla_vencido = true`.
9. Chamado **vencido sem responsável** é notificado ao gestor.
10. Mudança de calendário/feriado **não recalcula** chamados já abertos (só os novos e os recalculados por pausa, escalação ou reabertura).

Algoritmo de vencimento (pseudocódigo):

```
funcao calcular_vencimento(inicio, minutos_necessarios, calendario):
    t = proximo_instante_util(inicio, calendario)      # pula noite, fim de semana, feriado
    restante = minutos_necessarios
    enquanto restante > 0:
        fim_turno = fim_do_turno_atual(t, calendario)
        disponivel = minutos_entre(t, fim_turno)
        se disponivel >= restante:
            retorna t + restante minutos
        restante = restante - disponivel
        t = proximo_instante_util(fim_turno, calendario)
```

Exemplo: turno 9h–18h de segunda a sexta. Chamado N1 (24h úteis = 1.440 min) aberto na sexta às 16h: 2h na sexta + 9h na segunda + 9h na terça = 20h; faltam 4h → vence **quarta às 13h**.

### 7.5 Encerramento automático e reabertura

- Chamado em "Aguardando cliente" sem mensagem do cliente por **X dias úteis** é fechado pelo sistema, com mensagem automática. [A DEFINIR] X (sugestão: 5 dias úteis). Lembrete ao cliente na metade do prazo.
- Chamado "Resolvido" pode ser reaberto pelo cliente por **Y dias** (sugestão: 7 dias corridos, [A DEFINIR]). Depois disso, fecha sozinho. Após fechado, o cliente abre um novo chamado (com link para o anterior).

### 7.6 Sugestão de FAQ/tutoriais (deflexão)

- Cada categoria tem `artigos_sugeridos` (lista de IDs/links de artigos do FAQ e tutoriais do Silva Connect).
- Enquanto o cliente digita o assunto, o front busca artigos pelas palavras (endpoint de busca do FAQ do Silva Connect, [A DEFINIR] se existe) e mostra os da categoria.
- Mensagem fixa: "Você já olhou o nosso tutorial? Você já olhou o nosso FAQ? De toda forma, o nosso time está aqui para te atender."
- Registrar se o cliente clicou em artigo e desistiu de abrir (métrica de deflexão, fase 2).

### 7.7 Proteção de credenciais

- Antes de gravar mensagem, detectar padrões de segredo (ex.: chaves que começam com `sk-`, sequências longas de letras e números, palavras "senha:"/"password:").
- Ao detectar: avisar o usuário na tela ("Não envie senhas ou chaves por aqui") e mascarar o valor no texto gravado (ex.: `sk-ant-****`).
- Nunca gravar segredos em logs.

### 7.8 Anexos

- Tamanho máximo por arquivo: [A DEFINIR] (sugestão 20 MB). Máximo de 10 por mensagem.
- Tipos aceitos: imagens, PDF, documentos Office, CSV, TXT, vídeos curtos. Bloquear executáveis.
- Armazenados em storage com URL assinada e expirável. Nunca públicos.

---

## 8. Modelo de dados

Regras gerais: chave primária UUID; `conta_id` em todas as tabelas; `criado_em` e `atualizado_em` em todas; índices únicos sempre incluem `conta_id`; datas em UTC.

| Tabela | Campos | Observações |
| --- | --- | --- |
| **contas** | id, nome, slug, plano, ativa, marca_logo_url, marca_cor, fuso_padrao, token_api_hash, criado_em | Token guardado só como hash |
| **empresas_clientes** | id, conta_id, id_externo, nome, ativa | Único: (conta_id, id_externo) |
| **usuarios** | id, conta_id, id_externo, empresa_cliente_id (nulo para time interno), nome, email, perfil (cliente/atendente/gestor), ativo, ultimo_acesso_em | Único: (conta_id, id_externo) |
| **tickets** | id, conta_id, numero, empresa_cliente_id, aberto_por_id, assunto, descricao, categoria_id, nivel, fila_id, status, prioridade, responsavel_id, campos_extras (JSON), sla_politica_id, sla_inicio_em, sla_vence_em, sla_pausado_em, sla_minutos_consumidos, sla_alerta_enviado, sla_vencido, primeira_resposta_em, resolvido_em, fechado_em, motivo_fechamento, reaberto_qtd, origem (tela/api/email), ticket_principal_id (fase 3) | Único: (conta_id, numero). Índices: (conta_id, status, sla_vence_em), (conta_id, fila_id, status), (conta_id, empresa_cliente_id) |
| **ticket_mensagens** | id, conta_id, ticket_id, autor_id, tipo (publica/nota_interna/sistema), corpo, corpo_mascarado (bool), criado_em | Nota interna nunca retornada para perfil cliente |
| **ticket_anexos** | id, conta_id, mensagem_id, nome_arquivo, chave_storage, tamanho_bytes, tipo_mime | |
| **ticket_eventos** | id, conta_id, ticket_id, autor_id (nulo = sistema), tipo (criado, status, nivel, responsavel, prioridade, sla_recalculado, sla_alerta, sla_vencido, reaberto, mensagem), de, para, dados (JSON), criado_em | Auditoria imutável |
| **categorias** | id, conta_id, nome, descricao, nivel_padrao, fila_padrao_id, campos_extras_schema (JSON), artigos_sugeridos (JSON), ordem, ativa | |
| **filas** | id, conta_id, nome, nivel, ativa | |
| **fila_membros** | conta_id, fila_id, usuario_id, ativo | PK: (fila_id, usuario_id) |
| **politicas_sla** | id, conta_id, nivel, prioridade (nulo = todas), prazo_resolucao_min, prazo_primeira_resposta_min (nulo), alerta_percentual, calendario_id, ativa | |
| **calendarios** | id, conta_id, nome, fuso, padrao | |
| **calendario_turnos** | id, conta_id, calendario_id, dia_semana (0–6), inicio (hh:mm), fim (hh:mm) | Vários turnos por dia (ex.: pausa de almoço) |
| **feriados** | id, conta_id, calendario_id, data, descricao, recorrente_anual | |
| **respostas_padrao** | id, conta_id, titulo, corpo, categoria_id (nulo = todas), ativa | Suporta variáveis: {{cliente_nome}}, {{numero}} |
| **notificacoes** | id, conta_id, usuario_id, ticket_id, tipo, lida, criado_em | Sininho na plataforma |
| **configuracoes_conta** | conta_id, dias_encerramento_auto, dias_reabertura, tamanho_max_anexo_mb, mensagem_deflexao | |

Fase 2: **avaliacoes** (id, conta_id, ticket_id, nota 1–5, comentario, criado_em), **webhooks** (id, conta_id, url, eventos[], segredo_hash, ativo), **webhook_entregas** (id, conta_id, webhook_id, evento, payload, status, tentativas, proxima_tentativa_em, resposta_codigo), **sla_justificativas** (ticket_id, conta_id, motivo, autor_id).

---

## 9. API

### 9.1 Convenções

- REST + JSON, versão no caminho: `/api/v1`.
- Datas em ISO 8601 com fuso.
- Paginação: `?pagina=1&por_pagina=25` (máx. 100); resposta com `dados`, `pagina`, `total`.
- Ordenação: `?ordenar=sla_vence_em` / `-criado_em`.
- Erros: `{ "erro": { "codigo": "transicao_invalida", "mensagem": "...", "campo": "status" } }`.

| HTTP | Quando |
| --- | --- |
| 400 | Validação (campo faltando ou inválido) |
| 401 | Token ausente ou inválido |
| 403 | Sem permissão |
| 404 | Não existe ou é de outra conta (nunca revelar que existe) |
| 409 | Transição de status inválida / conflito |
| 413 | Anexo grande demais |
| 429 | Limite de requisições |

### 9.2 Autenticação

- **Token da conta** (header `Authorization: Bearer <token>`) para chamadas servidor a servidor.
- **SSO do usuário:** a plataforma de origem gera um JWT assinado (segredo compartilhado por conta) com `sub` (id_externo), `nome`, `email`, `perfil`, `empresa_id_externo`, `exp`. A API valida, cria/atualiza o usuário e emite sessão.
- `conta_id` sempre vem do token, nunca do corpo da requisição.
- Limite de requisições: [A DEFINIR] (sugestão 600/min por conta).

### 9.3 Endpoints do MVP

| Método | Rota | Descrição | Perfis |
| --- | --- | --- | --- |
| POST | /auth/sso | Troca JWT da plataforma por sessão | – |
| GET | /me | Usuário logado e permissões | Todos |
| GET | /categorias | Categorias ativas com campos extras e artigos sugeridos | Todos |
| POST | /tickets | Abre chamado | Cliente, atendente, sistema |
| GET | /tickets | Lista com filtros: status, nivel, fila_id, responsavel_id, empresa_cliente_id, prioridade, sla (no_prazo/alerta/vencido), busca, periodo | Conforme permissão |
| GET | /tickets/{id} | Detalhe + mensagens + eventos (notas internas só para o time) | Conforme permissão |
| PATCH | /tickets/{id} | Altera status, nivel, responsavel_id, prioridade | Atendente, gestor |
| POST | /tickets/{id}/assumir | Atendente vira responsável | Atendente |
| POST | /tickets/{id}/escalar | Muda nível com motivo | Atendente, gestor |
| POST | /tickets/{id}/mensagens | Mensagem pública ou nota interna; opcional `aguardar_cliente: true` | Cliente (pública), time |
| POST | /tickets/{id}/anexos | Upload (multipart) | Todos com acesso |
| GET | /anexos/{id} | URL assinada temporária | Todos com acesso |
| POST | /tickets/{id}/resolver | Marca resolvido com mensagem de solução | Atendente |
| POST | /tickets/{id}/confirmar | Cliente confirma a solução (fecha) | Cliente |
| POST | /tickets/{id}/reabrir | Mantida só por compatibilidade: responde sempre `409 reabertura_desativada` (decisão 0027, 18/12/2026) | Qualquer perfil que veja o chamado |
| GET | /notificacoes | Notificações do usuário | Todos |
| POST | /notificacoes/{id}/lida | Marca como lida | Todos |
| CRUD | /filas, /filas/{id}/membros | Filas e membros | Gestor |
| CRUD | /categorias (admin) | Categorias | Gestor |
| CRUD | /politicas-sla | Prazos por nível | Gestor |
| CRUD | /calendarios, /calendarios/{id}/turnos, /feriados | Horário comercial | Gestor |
| CRUD | /respostas-padrao | Macros | Gestor |
| GET/PUT | /configuracoes | Configurações da conta | Gestor |
| POST | /empresas-clientes, /usuarios (sincronização) | A plataforma de origem envia clientes e usuários | Sistema |

### 9.4 Exemplo – abrir chamado

Requisição:

```json
POST /api/v1/tickets
{
  "categoria_id": "c1f…",
  "assunto": "WhatsApp comercial desconectou",
  "descricao": "Desde hoje de manhã o número aparece como desconectado no Silva Connect.",
  "prioridade": "normal",
  "campos_extras": { "numero_whatsapp": "(11) 9****-0000" }
}
```

Resposta `201`:

```json
{
  "id": "7a2…",
  "numero": 124,
  "status": "novo",
  "nivel": "N2",
  "fila": { "id": "f2…", "nome": "N2 – Integrações" },
  "sla_vence_em": "2026-12-08T13:00:00-03:00",
  "criado_em": "2026-12-01T10:00:00-03:00"
}
```

### 9.5 Webhooks (fase 2)

Eventos: `ticket.criado`, `ticket.status_alterado`, `ticket.mensagem_publica`, `ticket.escalado`, `ticket.responsavel_alterado`, `ticket.sla_alerta`, `ticket.sla_vencido`, `ticket.resolvido`, `ticket.fechado`, `ticket.reaberto`.

- Corpo: `{ "evento": "...", "conta_id": "...", "ocorrido_em": "...", "ticket": { ... } }` (sem notas internas).
- Assinatura: header `X-Assinatura` = HMAC-SHA256 do corpo com o segredo do webhook.
- Reenvio com espera crescente (1 min, 5 min, 30 min, 2 h, 12 h); depois, marcar como falho e avisar o gestor.
- Idempotência: header `X-Evento-Id` único.

---

## 10. Notificações

| Evento | Quem recebe | Canal |
| --- | --- | --- |
| Chamado aberto | Cliente (confirmação com número) e membros da fila | E-mail + plataforma |
| Nova mensagem pública do time | Cliente | E-mail + plataforma |
| Nova mensagem do cliente | Responsável (ou fila, se sem responsável) | Plataforma (+ e-mail [A DEFINIR]) |
| Mudou para Aguardando cliente | Cliente | E-mail + plataforma |
| Lembrete de resposta pendente | Cliente | E-mail |
| Escalado | Fila do novo nível | Plataforma |
| SLA em alerta / vencido | Responsável e gestor | E-mail + plataforma |
| Resolvido | Cliente (com botões confirmar e abrir novo contato; desde 18/12/2026 não reabre) | E-mail + plataforma |
| Fechado automaticamente | Cliente | E-mail |

E-mails com a marca da conta, link direto para o chamado, sem conteúdo de notas internas. Modelos de texto editáveis por conta (fase 2).

---

## 11. Telas

Acesso ao suporte fixo no Silva Connect: botão flutuante no canto inferior **ou** item fixo no menu lateral ([A DEFINIR]). Layout segue o padrão visual do Silva Connect.

### 11.1 Cliente

**Central de ajuda**
- Busca única (FAQ + tutoriais).
- Atalhos por categoria (ícone + nome).
- Seção "Meus chamados abertos" (até 3, com status).
- Botão "Abrir chamado" no fim da página.

**Abrir chamado**
- Passo 1: escolher categoria (mostra artigos sugeridos da categoria).
- Passo 2: assunto (sugestões de artigos aparecem enquanto digita) e descrição.
- Passo 3: campos extras da categoria e anexos.
- Mensagem de deflexão visível acima do botão "Enviar".
- Ao enviar: tela de confirmação com número do chamado e prazo previsto em linguagem simples ("Previsão de retorno até quarta, 13h").

**Meus chamados**
- Lista: número, assunto, status (etiqueta colorida), última atualização. Filtro aberto/fechado.
- Detalhe: conversa em ordem cronológica, anexos, status atual, previsão; caixa de resposta; botões "Confirmar solução" e "Abrir novo contato" quando resolvido (a reabertura saiu em 18/12/2026, decisão 0027).

### 11.2 Atendente

**Fila de atendimento**
- Abas por fila (N1, N2, N3) e "Meus chamados".
- Colunas: número, empresa cliente, assunto, categoria, status, prioridade, responsável, tempo restante de SLA.
- Ordem padrão: vencimento mais próximo primeiro.
- Cor do SLA: verde (no prazo), amarelo (alerta), vermelho (vencido), cinza (pausado).
- Filtros: status, prioridade, categoria, empresa, responsável, SLA.

**Detalhe do chamado**
- Cabeçalho: número, assunto, empresa, status, nível, prioridade, responsável, relógio do SLA.
- Conversa com abas "Resposta ao cliente" e "Nota interna" (nota interna com fundo diferente e aviso "visível só para o time").
- Inserir resposta padrão.
- Ações: assumir, escalar (com motivo), aguardar cliente, resolver, mudar prioridade.
- Lateral: dados do cliente, outros chamados da mesma empresa, histórico de eventos.

### 11.3 Gestor

**Configurações:** categorias (com campos extras e artigos sugeridos), filas e membros, políticas de SLA, calendário (turnos por dia) e feriados, respostas padrão, configurações gerais (dias de encerramento automático, dias de reabertura, tamanho de anexo, mensagem de deflexão).

**Dashboard (fase 2):** % SLA cumprido por nível e por atendente; volume por dia, categoria e empresa; tempo médio de primeira resposta e de resolução; chamados vencidos agora; avaliação média; taxa de deflexão.

---

## 12. Requisitos não funcionais

- **Segurança:** HTTPS obrigatório; tokens com hash; JWT com expiração curta; proteção contra acesso entre contas testada automaticamente; uploads verificados por tipo.
- **LGPD:** dados pessoais mínimos (nome, e-mail); exportar e anonimizar dados de um usuário a pedido da conta; registro de quem acessou o quê (eventos).
- **Desempenho:** listagem da fila em menos de 1 segundo com 10 mil chamados por conta (sugestão).
- **Confiabilidade:** jobs de SLA idempotentes (rodar duas vezes não duplica alertas); backups diários do banco [A DEFINIR].
- **Observabilidade:** logs estruturados sem dados sensíveis; alerta se o job de SLA parar de rodar.
- **Escalabilidade:** nada de estado em memória do servidor; jobs em fila.
- **Acessibilidade:** contraste adequado, navegação por teclado, status não indicado só por cor (ícone + texto).

---

## 13. Integração com o Silva Connect (primeira conta)

1. Criar a conta "Grupo Silva" no módulo e gerar token e segredo de SSO.
2. Sincronizar empresas clientes e usuários via API (carga inicial + atualização quando houver mudança no Silva Connect).
3. Botão/menu de suporte no Silva Connect abre as telas do módulo, autenticando via JWT.
4. Links dos artigos do FAQ e tutoriais cadastrados nas categorias.
5. (Fase 2) Silva Connect recebe webhooks para mostrar avisos de chamados no próprio painel.
6. (A avaliar) Chamados N3 virarem tarefa no Flow (plataforma interna de demandas do time de tecnologia, com controle de tempo).

---

## 14. Categorias iniciais (sugestão, [A DEFINIR] com o suporte)

| Categoria | Nível | Exemplos | Campos extras |
| --- | --- | --- | --- |
| Acesso ao Silva Connect | N1 | Convite não chegou, erro de permissão, senha | E-mail usado |
| Dúvida de uso da plataforma | N1 | Onde ver prospecções, relatórios, agenda | – |
| Relatórios e acompanhamento | N1 | Relatório semanal, atividades não aparecem | Período |
| WhatsApp comercial | N2 | Desconectou, QR Code, número bloqueado | Número (mascarado) |
| Integração de agenda/CRM | N2 | Google Agenda, CRM do cliente | Sistema |
| IA de SDR | N2 | IA não responde, não lê campos, chave de API | Número conectado |
| Erro ou instabilidade da plataforma | N3 | Tela não carrega, erro ao salvar | Tela, horário, print |
| Outros | N1 | – | – |

---

## 15. Testes e critérios de aceite

Testes automatizados obrigatórios do motor de SLA e das permissões:

| # | Caso | Resultado esperado |
| --- | --- | --- |
| 1 | N1 aberto sexta 16h, turno 9h–18h | Vence quarta 13h |
| 2 | Aberto sábado 10h | Relógio começa segunda 9h |
| 3 | Feriado na terça | Terça não conta |
| 4 | Turno com pausa de almoço (9h–12h, 13h–18h) | Intervalo não conta |
| 5 | Aguardando cliente por 2 dias | Prazo não anda nesse período |
| 6 | Escalado de N1 para N2 | Novo prazo de 48h úteis da escalação; evento registrado |
| 7 | Reaberto | Novo prazo integral do nível atual |
| 8 | 80% do prazo consumido | Um único alerta (job rodando várias vezes não duplica) |
| 9 | Prazo vencido | Alerta e `sla_vencido = true` |
| 10 | Cliente da empresa A pede chamado da empresa B | 404 |
| 11 | Token da conta X pede chamado da conta Y | 404 |
| 12 | Cliente lista mensagens | Notas internas não aparecem |
| 13 | Transição Novo → Fechado pelo cliente | 409 |
| 14 | Mensagem com chave `sk-ant-...` | Aviso + valor mascarado |
| 15 | Aguardando cliente sem resposta por X dias | Fecha sozinho e avisa |
| 16 | Resolvido sem ação por Y dias | Fecha sozinho |
| 17 | Abertura pela API | Mesmo resultado da tela |
| 18 | Anexo acima do limite | 413 |

**Aceite do MVP:** todos os casos passando; piloto do time de suporte em homologação com clientes selecionados, sem chamado perdido e sem SLA calculado errado; aprovação do Lucas.

---

## 16. Plano de desenvolvimento (ordem obrigatória)

1. **Alinhamento técnico**
   - Fechar decisões pendentes (seção 18) com o Lucas.
   - Definir stack, banco, storage, e-mail e idioma do código.
   - Criar repositório no GitHub com `CLAUDE.md`, `/docs` e o workflow de documentação.
   - Subir ambiente de homologação.
2. **Base de dados e configuração**
   - Migrations de todas as tabelas do MVP com `conta_id` e índices.
   - Seeds: conta Grupo Silva, filas N1/N2/N3, políticas 24/48/72, calendário 9h–18h seg–sex [A DEFINIR], feriados nacionais, categorias iniciais.
3. **Motor de SLA**
   - `calcular_vencimento`, pausa, retomada, recálculo.
   - Job de alertas, vencidos e encerramentos automáticos.
   - Testes 1 a 9, 15 e 16.
4. **API**
   - Autenticação (token da conta + SSO JWT) e middleware de `conta_id`.
   - Endpoints do MVP, validações, transições, eventos.
   - Upload de anexos e URLs assinadas.
   - Proteção de credenciais.
   - Testes 10 a 14, 17 e 18.
5. **Notificações**: e-mail e plataforma conforme a seção 10.
6. **Telas do cliente**: botão de suporte, central de ajuda, abrir chamado, meus chamados.
7. **Telas do atendente e do gestor**: fila, detalhe, configurações.
8. **Homologação e produção**
   - Testes de aceite com o time de suporte.
   - Piloto com poucos clientes.
   - Produção e comunicado aos clientes (suporte só por chamado).
   - Atualizar FAQ "Como eu abro um chamado?" e gravar tutorial.
9. **Fase 2** e **Fase 3**, na ordem das seções 6.2 e 6.3.

---

## 17. Documentação contínua

- Repositório no GitHub; desenvolvimento com Claude Code.
- `/docs` em Markdown: README, funcionalidades, arquitetura, modelo-de-dados, api, sla, ciclo-de-vida, telas, permissoes, como-rodar, CHANGELOG e decisoes/ (registros de decisão).
- Subagente `documentador` (`.claude/agents/documentador.md`) chamado ao terminar cada funcionalidade; comando `/documentar`; workflow `docs.yml` em cada pull request.
- Regra: documentar o que o código faz hoje; divergência do planejado é anotada; nada de segredo na documentação.

---

## 18. Decisões pendentes

| # | Decisão | Sugestão padrão até decidir |
| --- | --- | --- |
| 1 | Aprovar prazos 24/48/72h úteis | Usar esses valores |
| 2 | Haverá prazo de primeira resposta? | Campo existe, nulo |
| 3 | Horário comercial e feriados | Seg–sex 9h–18h; feriados nacionais |
| 4 | Percentual do alerta | 80% |
| 5 | Prazo de reabertura | 7 dias corridos |
| 6 | Encerramento automático aguardando cliente | 5 dias úteis, lembrete na metade |
| 7 | Urgente tem prazo próprio? | Não no MVP |
| 8 | Stack, banco, storage, serviço de e-mail | – |
| 9 | Idioma dos nomes no código | Português |
| 10 | Botão flutuante ou item fixo no menu lateral | – |
| 11 | Categorias iniciais e nível de cada uma | Tabela da seção 14 |
| 12 | Atendentes de cada nível | – |
| 13 | Integração com o Flow (N3 vira tarefa?) | Fora do MVP |
| 14 | Existe busca de artigos do FAQ por API no Silva Connect? | Usar só artigos da categoria |
| 15 | Tamanho máximo de anexo | 20 MB |
| 16 | Limite de requisições da API | 600/min por conta |
