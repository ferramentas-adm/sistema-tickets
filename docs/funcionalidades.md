# Funcionalidades

Status: **Planejado**, **Em desenvolvimento** ou **Pronto**. O documentador atualiza esta lista quando uma função é concluída.

## MVP

| Função | Status |
| --- | --- |
| Abertura de chamado no Silva Connect (categoria, assunto, descrição, anexos, campos por categoria) | Em desenvolvimento (API pronta, tela pendente) |
| Sugestão de FAQ e tutoriais antes de abrir o chamado | Em desenvolvimento (parcial: a API devolve `artigos_sugeridos` por categoria e a `mensagem_deflexao`; sem busca e sem tela) |
| Níveis N1, N2 e N3 com filas próprias | Em desenvolvimento (API pronta, tela pendente) |
| SLA em horas úteis com turnos e feriados | Pronto no back-end (motor no banco desde a etapa 3; tela pendente) |
| Pausa do SLA em "Aguardando cliente" | Em desenvolvimento (API pronta, tela pendente) |
| Escalonamento de nível e alertas de prazo | Em desenvolvimento (API pronta, tela pendente). Escalonamento na API; alertas pelo job de SLA |
| Fila do atendente ordenada pelo SLA | Em desenvolvimento (API pronta, tela pendente) |
| Notas internas, histórico e respostas padrão | Em desenvolvimento (API pronta, tela pendente). Notas e histórico prontos; respostas padrão só CRUD |
| Painel do cliente: acompanhar, responder e reabrir | Em desenvolvimento (API pronta, tela pendente) |
| Encerramento automático de chamado parado aguardando o cliente | Pronto no back-end (job de SLA desde a etapa 3) |
| Notificações por e-mail e na plataforma | Em desenvolvimento (back-end pronto: na plataforma, via API, e por e-mail nos tipos da seção 10; telas pendentes. Pendente: e-mail de nova mensagem do cliente [A DEFINIR], modelos de texto por conta e marca no e-mail) |
| API REST | Pronto (pendente: limite de 600 requisições por minuto) |
| Perfis e permissões | Pronto na API |
| Multiempresa (`conta_id`) | Pronto |
| Configurações do gestor (filas, categorias, SLA, calendários, feriados, membros) | Em desenvolvimento (API pronta, tela pendente) |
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
