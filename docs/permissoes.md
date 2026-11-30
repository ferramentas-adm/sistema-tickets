# Perfis e permissões

> Planejado.

| Ação | Cliente | Atendente N1/N2/N3 | Gestor |
| --- | --- | --- | --- |
| Abrir chamado | Sim | Sim | Sim |
| Ver chamados | Só da própria empresa | Da sua fila | Todos da conta |
| Responder | Sim | Sim | Sim |
| Nota interna | Não (nem vê) | Sim | Sim |
| Mudar status, nível e responsável | Não | Sim | Sim |
| Reabrir | Sim, dentro do prazo | Sim | Sim |
| Configurar SLA, filas e categorias | Não | Não | Sim |

## Nível de banco

As permissões da tabela acima serão aplicadas pela API (etapa 4). O banco garante só o isolamento entre contas e limites do papel `tickets_api`:

- Toda linha é filtrada por `conta_id` (RLS, política `isolamento_conta`).
- Chamados, mensagens e anexos não podem ser apagados.
- Eventos (`ticket_eventos`) só podem ser lidos e inseridos. Nem o dono altera ou apaga.
- Um usuário com perfil `cliente` precisa ter empresa cliente. Atendente e gestor não têm.
- Em `contas`, a API só altera nome, marca e fuso.

O banco não separa nota interna de mensagem pública por perfil. Esse filtro é da API.

> Divergência do planejado: o filtro por perfil (cliente, atendente, gestor) ainda não existe no código. Só o isolamento por conta está implementado.
