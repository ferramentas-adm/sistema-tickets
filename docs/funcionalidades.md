# Funcionalidades

Status: **Planejado**, **Em desenvolvimento** ou **Pronto**. O documentador atualiza esta lista quando uma função é concluída.

## MVP

| Função | Status |
| --- | --- |
| Abertura de chamado no Silva Connect (categoria, assunto, descrição, anexos, campos por categoria) | Pronto: API e telas (falta embutir no Silva Connect) |
| Sugestão de FAQ e tutoriais antes de abrir o chamado | Em desenvolvimento (parcial: tela com busca nos títulos dos `artigos_sugeridos` das categorias e mensagem de deflexão; não há API de busca do FAQ nem métrica de deflexão) |
| Níveis Básico (N1), Intermediário (N2) e Avançado (N3) com filas próprias | Em desenvolvimento (API pronta, tela pendente) |
| SLA em horas úteis com turnos e feriados | Pronto no back-end (motor no banco desde a etapa 3; tela pendente) |
| Pausa do SLA em "Aguardando cliente" | Em desenvolvimento (API pronta, tela pendente) |
| Escalonamento de nível e alertas de prazo | Em desenvolvimento (API pronta, tela pendente). Escalonamento na API; alertas pelo job de SLA |
| Fila do atendente ordenada pelo SLA | Pronto: API e tela (falta embutir no Silva Connect) |
| Notas internas, histórico e respostas padrão | Pronto: API e telas (notas, histórico, escalar, resolver e respostas padrão com variáveis `{{cliente_nome}}` e `{{numero}}`) |
| Painel do cliente: acompanhar, responder e reabrir | Pronto: API e telas (acompanhar, responder, confirmar e reabrir) (falta embutir no Silva Connect) |
| Encerramento automático de chamado parado aguardando o cliente | Pronto no back-end (job de SLA desde a etapa 3) |
| Notificações por e-mail e na plataforma | Em desenvolvimento (e-mail e API prontos; sininho na plataforma pronto nas telas. Pendente: e-mail de nova mensagem do cliente [A DEFINIR], modelos de texto por conta e marca no e-mail) |
| API REST | Pronto (inclui limite de requisições por conta, 600 por minuto por padrão) |
| Perfis e permissões | Pronto: API e telas por perfil |
| Multiempresa (`conta_id`) | Pronto |
| Configurações do gestor (filas, categorias, SLA, calendários, feriados, membros) | Pronto: API e tela de Configurações |
| Proteção de credenciais em mensagens | Pronto (a API mascara chaves e senhas e devolve aviso) |

## Fase 2

| Função | Status |
| --- | --- |
| Avaliação do atendimento | Planejado |
| Atribuição automática em rodízio | Planejado |
| Justificativa de SLA não cumprido | Planejado |
| Dashboard do gestor | Planejado |
| Webhooks | Planejado |

## Fase 3

| Função | Status |
| --- | --- |
| Mesclar chamados duplicados | Planejado |
| Chamados recorrentes e respostas agendadas | Planejado |
| Fluxos de aprovação | Planejado |
| Atribuição por habilidade | Planejado |

## Sistema completo (protótipo)

Pedido do Felipe em 01/12/2026. Status **Protótipo (demonstração)**: só no front-end e na API de demonstração em memória, com back-end real pendente. A **fase 1 do back-end** está pronta (status **Pronto (back-end, fase 1)**): papéis e permissões, status do atendente e pausas, políticas e dados da conta, avaliação do chamado, log de acessos e auditoria. A **fase 2** está pronta (status **Pronto (back-end, fase 2)**): chat ao vivo com fila, chatbots, avaliação do chat e abertura de chamado a partir do chat. Veja `docs/decisoes/0009-sistema-completo-prototipo.md` e `docs/telas.md`.

| Função | Status |
| --- | --- |
| Chat ao vivo com fila, botão flutuante, posição e tempo estimado | Pronto (back-end, fase 2). Telas sem tempo real (polling); conversa esquecida na fila não vira abandonada sozinha |
| Chatbot (construtor com 7 tipos de bloco e simulador) | Pronto (back-end, fase 2). O bloco `artigo` ainda não resolve o link do artigo, porque não há artigos no back-end |
| Avaliação do chamado (nota, NPS, comentário; CSAT, nota média e NPS em `GET /avaliacoes`) | Pronto (back-end, fase 1) |
| Nota ao final de cada atendimento de chat | Pronto (back-end, fase 2). Respeita a política `avaliacao.chat_ao_finalizar` e `chat_config.avaliacao_ao_final` |
| Abrir chamado a partir do chat (pelo consultor ou pelo chatbot) | Pronto (back-end, fase 2). O chamado nasce com origem `chat` |
| KPIs (SLA, TMR, TMPR, FCR, CSAT, NPS, TME, TMA e outros 16 indicadores) | Protótipo (demonstração), back-end pendente |
| Relatórios (30 relatórios, tabela e gráfico, personalizados, exportação) | Protótipo (demonstração), back-end pendente |
| Kanban de chamados | Protótipo (demonstração). O quadro usa as regras da API; falta aplicar no modo real |
| Integração por e-mail (abrir e responder chamados por e-mail, modelos, logs) | Protótipo (demonstração), back-end pendente. Notificações por e-mail já existem (M11) |
| API: tokens com escopos | Protótipo (demonstração), back-end pendente. Hoje existe só o token da conta |
| Webhooks (cadastro, teste e entregas) | Protótipo (demonstração), back-end pendente |
| Papéis e permissões (16 permissões, 4 papéis padrão) | Pronto (back-end, fase 1) |
| Usuários e acessos (equipe, papel, filas, ativar e desativar) | Pronto (back-end, fase 1) |
| Status do atendente (online, pausa, offline) e pausas | Pronto (back-end, fase 1). `chats_ativos` e `fila_espera` são reais desde a fase 2 |
| Clientes e empresas (cadastro e importação CSV) | Protótipo (demonstração), back-end pendente |
| Base de conhecimento (artigos) | Protótipo (demonstração), back-end pendente |
| Log de acessos (login SSO, com recusas) e auditoria de eventos dos chamados | Pronto (back-end, fase 1) |
| Lista de bloqueio e IPs permitidos | Protótipo (demonstração), back-end pendente |
| Políticas da administração (8 abas), dados da conta, chat e segurança | Pronto em parte (back-end, fase 1): tudo é salvo; só 4 políticas são aplicadas (prioridade do cliente, reabertura, remoção da avaliação ao reabrir, avaliação do chamado) |
