# Modelo de dados

> Planejado. O documentador substitui cada tabela pela versão real quando a migration for criada.

Todas as tabelas ficam no banco do módulo e têm `conta_id`.

| Tabela | Campos principais | Observação |
| --- | --- | --- |
| contas | id, nome, plano, ativa, marca, token_api, criado_em | Empresa que usa o sistema |
| empresas_clientes | id, conta_id, id_externo, nome | Empresas atendidas pela conta |
| usuarios | id, conta_id, id_externo, empresa_cliente_id, nome, email, perfil | Login pela plataforma de origem |
| tickets | id, conta_id, numero, empresa_cliente_id, aberto_por, assunto, descricao, categoria_id, nivel, fila_id, status, prioridade, responsavel_id, sla_vence_em, sla_pausado_em, sla_minutos_consumidos, primeira_resposta_em, resolvido_em, fechado_em, reaberto_qtd, criado_em, atualizado_em | Tabela central |
| ticket_mensagens | id, conta_id, ticket_id, autor_id, tipo (publica / nota_interna / sistema), corpo, criado_em | Nota interna nunca vai para o cliente |
| ticket_anexos | id, conta_id, mensagem_id, nome_arquivo, url, tamanho, tipo_mime | Arquivo em storage |
| ticket_eventos | id, conta_id, ticket_id, autor_id, tipo, de, para, criado_em | Histórico e auditoria |
| categorias | id, conta_id, nome, nivel_padrao, fila_padrao_id, campos_extras, artigos_sugeridos, ativa | Define nível e fila |
| filas | id, conta_id, nome, nivel, ativa | Uma por nível no MVP |
| fila_membros | conta_id, fila_id, usuario_id | Quem atende cada fila |
| politicas_sla | id, conta_id, nivel, prazo_resolucao_horas, alerta_percentual, calendario_id | 24 / 48 / 72 no Grupo Silva |
| calendarios | id, conta_id, nome, turnos, fuso | Horário comercial |
| feriados | id, conta_id, calendario_id, data, descricao | Param o relógio |
| respostas_padrao | id, conta_id, titulo, corpo, categoria_id, ativa | Macros |

Fase 2: avaliacoes, webhooks, webhook_entregas.
