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
