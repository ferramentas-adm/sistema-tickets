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
| Novo | Em atendimento | Time | `PATCH /tickets/{id}` com `status`, ou `POST .../assumir` (só quem tem cargo de chamados; o atendente, se o chamado é dele, está sem responsável, ou é da fila ou da carteira do cliente; ou o Operador com o cargo) |
| Novo | Em atendimento | Time | Primeira resposta pública do time (gatilho `primeira_resposta`) |
| Em atendimento | Aguardando cliente | Time | `PATCH` com `status`, ou mensagem pública com `aguardar_cliente: true`. O SLA pausa |
| Aguardando cliente | Em atendimento | Cliente | Cliente responde em `POST .../mensagens` (gatilho `mensagem_cliente`). O SLA retoma |
| Aguardando cliente | Em atendimento | Cliente | Cliente responde **por e-mail** (`POST /webhooks/email`, mesmo gatilho `mensagem_cliente`). O SLA retoma |
| Em atendimento | Resolvido | Time | `POST .../resolver` com a mensagem de solução |
| Resolvido | Fechado | Cliente | `POST .../confirmar` (motivo `confirmado_pelo_cliente`) |
| Resolvido | Em atendimento | Cliente | `POST .../reabrir`, dentro de `dias_reabertura`. O SLA reinicia (motivo `reabertura`) |
| Resolvido | Em atendimento | Cliente | Cliente responde **por e-mail**, dentro de `dias_reabertura` e com a reabertura permitida na conta. Mesmas regras do `reabrir`; o motivo gravado no evento é "Resposta por e-mail" |
| Novo, Em atendimento, Aguardando cliente ou Resolvido | Fechado | Operador, Colaborador com `chamados.encerrar` e cargo de chamados, ou sistema | `PATCH` com `status: "fechado"` e `motivo` obrigatório |

Regras:

- `PATCH` só aceita as transições Novo para Em atendimento, Em atendimento para Aguardando cliente e o fechamento por quem pode encerrar (o Operador, ou o Colaborador com a permissão `chamados.encerrar`). Qualquer outra responde `409 transicao_invalida`.
- **Cargo de chamados (desde 17/12/2026, decisão 0021).** Passar para Em atendimento ou Aguardando cliente, assumir e resolver exigem cargo de chamados (Encarregado), seja qual for o papel; o token da conta passa. Sem o cargo, `403 sem_permissao`, e o status não muda. O fechamento manual não exige o cargo (só a permissão `chamados.encerrar`; o atendente sem cargo recebe `403` em qualquer `PATCH`). Responder ao cliente em Aguardando cliente (`aguardar_cliente`) também exige o cargo.
- Cliente que envia `status` no `PATCH` recebe `409 transicao_invalida`. Ele só confirma ou reabre pelas rotas próprias.
- Resolver só vale a partir de Em atendimento.
- Chamado Fechado não recebe mensagem nem anexo (`409`). Cliente não responde em chamado Resolvido: precisa reabrir ou confirmar.
- Escalar (`POST .../escalar` ou `PATCH` com `nivel`) só vale em Novo e Em atendimento e exige motivo.
- Prorrogar o prazo (`POST .../prorrogar`) vale em Novo, Em atendimento e Aguardando cliente, e **não muda o status**. Em Resolvido ou Fechado responde `409 transicao_invalida`. Só o responsável pelo chamado e o Operador prorrogam.
- Resposta do cliente por e-mail num chamado Novo ou Em atendimento só acrescenta a mensagem (o status não muda). Em chamado Fechado, ou Resolvido fora do prazo de reabertura ou com a reabertura desligada, **nada é gravado no chamado**: a pessoa recebe um e-mail com o link para abrir outro. Chamado fechado não reabre por e-mail. Veja "Resposta por e-mail" em `docs/api.md`.
- A distribuição automática (quem tem cargo de chamados na carteira do cliente ou, sem ninguém, a fila) só define o responsável (evento `responsavel`, sem autor). A designação feita por quem tem cargo de chamados (ou pelo Operador e o token da conta) também só troca o responsável. Não muda o status: o chamado distribuído continua Novo até o atendente começar a atender (ou responder).
- Cada mudança grava o evento `status` com o gatilho nos dados, quando houver.

> Divergência do planejado: quem encerra (o Operador) também encerra manualmente chamados Resolvidos. O escopo falava só em chamados abertos.

Escalar de nível (ex.: de Básico para Intermediário) não muda o status: o chamado continua no status atual (Novo ou Em atendimento), na fila do novo nível.

## Transições automáticas (job de SLA)

O job `processar_sla` roda a cada minuto. Veja `docs/sla.md`.

| De | Para | Quando | Motivo gravado |
| --- | --- | --- | --- |
| Aguardando cliente | Fechado | Passam `dias_encerramento_auto` dias úteis (padrão 5) desde que o SLA pausou | `sem_resposta_cliente` |
| Resolvido | Fechado | Passam `dias_reabertura` dias corridos (padrão 7) desde `resolvido_em` | `prazo_reabertura_expirado` |

Nas duas, o job grava `fechado_em`, o evento `status` e notifica quem abriu o chamado (`fechado_automaticamente`). No primeiro caso, também grava uma mensagem de sistema.

Antes de fechar, o chamado em "Aguardando cliente" recebe um lembrete (`lembrete_resposta`) na metade do prazo.
