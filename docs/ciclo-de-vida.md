# Ciclo de vida do chamado

As transições manuais estão na API (etapa 4) e as automáticas no job de SLA (etapa 3). Rotas em `docs/api.md`.

| De | Para | Quando |
| --- | --- | --- |
| Novo | Em atendimento | Atendente assume |
| Em atendimento | Aguardando cliente | Atendente pede informação (SLA pausa) |
| Aguardando cliente | Em atendimento | Cliente responde |
| Aguardando cliente | Fechado | Sem resposta no prazo (automático) |
| Em atendimento | Resolvido | Solução enviada |
| Resolvido | Fechado | Cliente confirma ou acaba o prazo de reabertura |
| Resolvido | Em atendimento | Cliente reabre |

## Transições manuais (API)

| De | Para | Quem | Como |
| --- | --- | --- | --- |
| Novo | Em atendimento | Time | `PATCH /tickets/{id}` com `status`, ou `POST .../assumir` (atendente membro da fila, designado pela PM, PM do cliente ou da carteira do cliente com o chamado sem responsável; ou gestor) |
| Novo | Em atendimento | Time | Primeira resposta pública do time (gatilho `primeira_resposta`) |
| Em atendimento | Aguardando cliente | Time | `PATCH` com `status`, ou mensagem pública com `aguardar_cliente: true`. O SLA pausa |
| Aguardando cliente | Em atendimento | Cliente | Cliente responde em `POST .../mensagens` (gatilho `mensagem_cliente`). O SLA retoma |
| Em atendimento | Resolvido | Time | `POST .../resolver` com a mensagem de solução |
| Resolvido | Fechado | Cliente | `POST .../confirmar` (motivo `confirmado_pelo_cliente`) |
| Resolvido | Em atendimento | Cliente | `POST .../reabrir`, dentro de `dias_reabertura`. O SLA reinicia (motivo `reabertura`) |
| Novo, Em atendimento, Aguardando cliente ou Resolvido | Fechado | Gestor ou sistema | `PATCH` com `status: "fechado"` e `motivo` obrigatório |

Regras:

- `PATCH` só aceita as transições Novo para Em atendimento, Em atendimento para Aguardando cliente e o fechamento pelo gestor. Qualquer outra responde `409 transicao_invalida`.
- Cliente que envia `status` no `PATCH` recebe `409 transicao_invalida`. Ele só confirma ou reabre pelas rotas próprias.
- Resolver só vale a partir de Em atendimento.
- Chamado Fechado não recebe mensagem nem anexo (`409`). Cliente não responde em chamado Resolvido: precisa reabrir ou confirmar.
- Escalar (`POST .../escalar` ou `PATCH` com `nivel`) só vale em Novo e Em atendimento e exige motivo.
- A distribuição automática (a PM do cliente ou, sem PM, a fila) só define o responsável (evento `responsavel`, sem autor). A designação feita pela PM também só troca o responsável. Não muda o status: o chamado distribuído continua Novo até o atendente começar a atender (ou responder).
- Cada mudança grava o evento `status` com o gatilho nos dados, quando houver.

> Divergência do planejado: o gestor também encerra manualmente chamados Resolvidos. O escopo falava só em chamados abertos.

Escalar de nível (ex.: de Básico para Intermediário) não muda o status: o chamado continua no status atual (Novo ou Em atendimento), na fila do novo nível.

## Transições automáticas (job de SLA)

O job `processar_sla` roda a cada minuto. Veja `docs/sla.md`.

| De | Para | Quando | Motivo gravado |
| --- | --- | --- | --- |
| Aguardando cliente | Fechado | Passam `dias_encerramento_auto` dias úteis (padrão 5) desde que o SLA pausou | `sem_resposta_cliente` |
| Resolvido | Fechado | Passam `dias_reabertura` dias corridos (padrão 7) desde `resolvido_em` | `prazo_reabertura_expirado` |

Nas duas, o job grava `fechado_em`, o evento `status` e notifica quem abriu o chamado (`fechado_automaticamente`). No primeiro caso, também grava uma mensagem de sistema.

Antes de fechar, o chamado em "Aguardando cliente" recebe um lembrete (`lembrete_resposta`) na metade do prazo.
