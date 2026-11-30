# Perfis e permissões

As regras abaixo estão em `supabase/functions/api/permissoes.ts` e nas rotas. Há quatro perfis na API: cliente, atendente, gestor e **sistema** (token da conta, sem usuário). Nesta tabela, "time" é atendente, gestor ou sistema.

| Ação | Cliente | Atendente | Gestor | Sistema |
| --- | --- | --- | --- | --- |
| Abrir chamado | Sim (própria empresa, prioridade sempre normal) | Sim (informa a empresa) | Sim | Sim (informa a empresa) |
| Ver chamados | Só da própria empresa | Filas de que é membro e atribuídos a ele | Todos da conta | Todos da conta |
| Responder (mensagem pública) | Sim | Sim | Sim | Sim |
| Nota interna (criar e ver) | Não, nem vê | Sim | Sim | Sim |
| Ver eventos (histórico) do chamado | Não | Sim | Sim | Sim |
| Enviar e baixar anexos | Sim, só de chamados que vê; não vê anexo de nota interna | Sim | Sim | Sim |
| Assumir chamado | Não | Só da fila de que é membro | Sim | Não (precisa de usuário) |
| Atribuir responsável (PATCH) | Não | A si ou a membro da fila do chamado, se for membro | Sim | Sim |
| Mudar status Novo para Em atendimento e Em atendimento para Aguardando cliente | Não | Sim | Sim | Sim |
| Resolver | Não | Sim | Sim | Sim |
| Escalar nível e mudar prioridade | Não | Sim | Sim | Sim |
| Fechar manualmente (exige motivo) | Não | Não | Sim | Sim |
| Confirmar solução | Sim | Não | Não | Não |
| Reabrir | Sim, dentro do prazo | Não | Não | Não |
| Ler filas, políticas de SLA e respostas padrão | Não | Sim | Sim | Sim |
| Configurar filas, categorias, SLA, calendários, feriados, turnos, membros, respostas padrão e configurações da conta | Não | Não | Sim | Sim |
| Listar usuários (`GET /usuarios`) | Não | Sim | Sim | Sim |
| Exportar e anonimizar dados de um usuário (LGPD) | Não | Não | Sim | Sim |
| Sincronizar empresas e usuários | Não | Não | Não | Sim |
| Notificações | Próprias | Próprias | Próprias | Não tem |
| Listar categorias | Sim | Sim | Sim (e inativas) | Sim (e inativas) |

> Divergência do planejado: a tabela inicial dizia que atendente e gestor reabrem. No código só o cliente reabre e confirma.

> Divergência do planejado: a tabela inicial dizia "da sua fila". O atendente vê as filas de que é membro e também os chamados atribuídos a ele.

## Visibilidade de chamados

- A API aplica o filtro em toda leitura e ação sobre um chamado (`filtroVisibilidade`).
- Chamado que o perfil não vê responde **404**, nunca 403. A API não revela que ele existe. O mesmo vale para chamado de outra conta e para id malformado.
- 403 (`sem_permissao`) aparece só quando o usuário vê o chamado mas não pode fazer a ação (ex.: atendente que vê o chamado só por estar atribuído, mas não é membro da fila, tentando assumir; ou cliente enviando nota interna).
- Nota interna nunca sai para o cliente, nem na tela nem na API: filtrada no detalhe e nos anexos.

## Nível de banco

A API aplica a tabela acima. O banco garante o isolamento entre contas e os limites do papel `tickets_api`:

- Toda linha é filtrada por `conta_id` (RLS, política `isolamento_conta`). A API roda cada transação como `tickets_api` com `app.conta_id` vindo do token.
- Chamados, mensagens e anexos não podem ser apagados.
- Eventos (`ticket_eventos`) só podem ser lidos e inseridos. Nem o dono altera ou apaga.
- Um usuário com perfil `cliente` precisa ter empresa cliente. Atendente e gestor não têm.
- Em `contas`, a API só altera nome, marca e fuso.
- As funções `autenticar_token_conta` e `sso_da_conta` são as únicas que a API chama sem conta definida. `criar_conta` não é executável pela API.

Limite de requisições: vale por conta, igual para todos os perfis (`docs/api.md`).

O banco não separa nota interna de mensagem pública por perfil. Esse filtro é da API.
