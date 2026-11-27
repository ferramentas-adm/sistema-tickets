# API

> Planejado. O documentador completa cada endpoint com parâmetros, exemplos e erros reais.

Autenticação: token da conta + login do usuário pela plataforma de origem (SSO via JWT). Toda consulta é filtrada por `conta_id`; o cliente só vê chamados da própria empresa.

## Endpoints

| Método | Rota | O que faz | Perfis |
| --- | --- | --- | --- |
| POST | /tickets | Abre chamado | Cliente, sistema |
| GET | /tickets | Lista com filtros | Cliente (só os dele), atendente |
| GET | /tickets/{id} | Detalhe com mensagens e eventos | Cliente, atendente |
| PATCH | /tickets/{id} | Muda status, nível, responsável, prioridade | Atendente, gestor |
| POST | /tickets/{id}/mensagens | Responde ou adiciona nota interna | Cliente (só pública), atendente |
| POST | /tickets/{id}/anexos | Envia arquivo | Cliente, atendente |
| POST | /tickets/{id}/reabrir | Reabre dentro do prazo | Cliente |
| GET | /categorias | Categorias, campos extras e artigos sugeridos | Tela de abertura |
| CRUD | /filas, /politicas-sla, /calendarios, /feriados, /respostas-padrao | Configuração | Gestor |

## Webhooks (fase 2)

| Evento | Quando dispara |
| --- | --- |
| ticket.criado | Chamado aberto |
| ticket.status_alterado | Mudança de status |
| ticket.mensagem_publica | Nova resposta visível ao cliente |
| ticket.escalado | Mudança de nível |
| ticket.sla_alerta | Prazo perto de vencer |
| ticket.sla_vencido | Prazo vencido |
| ticket.fechado | Chamado fechado |
