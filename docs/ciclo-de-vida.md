# Ciclo de vida do chamado

> Planejado. Só as transições automáticas abaixo estão no código (job de SLA, etapa 3). As transições feitas por pessoas ainda não estão implementadas (etapa 4).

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

## Transições automáticas (job de SLA)

O job `processar_sla` roda a cada minuto. Veja `docs/sla.md`.

| De | Para | Quando | Motivo gravado |
| --- | --- | --- | --- |
| Aguardando cliente | Fechado | Passam `dias_encerramento_auto` dias úteis (padrão 5) desde que o SLA pausou | `sem_resposta_cliente` |
| Resolvido | Fechado | Passam `dias_reabertura` dias corridos (padrão 7) desde `resolvido_em` | `prazo_reabertura_expirado` |

Nas duas, o job grava `fechado_em`, o evento `status` e notifica quem abriu o chamado (`fechado_automaticamente`). No primeiro caso, também grava uma mensagem de sistema.

Antes de fechar, o chamado em "Aguardando cliente" recebe um lembrete (`lembrete_resposta`) na metade do prazo.
