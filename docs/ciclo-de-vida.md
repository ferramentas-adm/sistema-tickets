# Ciclo de vida do chamado

> Planejado.

| De | Para | Quando |
| --- | --- | --- |
| Novo | Em atendimento | Atendente assume |
| Em atendimento | Aguardando cliente | Atendente pede informação (SLA pausa) |
| Aguardando cliente | Em atendimento | Cliente responde |
| Aguardando cliente | Fechado | Sem resposta no prazo (automático) |
| Em atendimento | Resolvido | Solução enviada |
| Resolvido | Fechado | Cliente confirma ou acaba o prazo de reabertura |
| Resolvido | Em atendimento | Cliente reabre |

Escalar de nível não muda o status: o chamado continua "Em atendimento" na fila do novo nível.
