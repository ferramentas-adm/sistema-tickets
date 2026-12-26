# Ciclo de vida do chamado

As transições manuais estão na API (etapa 4) e as automáticas no job de SLA (etapa 3). Rotas em `docs/api.md`.

| De | Para | Quando |
| --- | --- | --- |
| Novo | Em atendimento | Atendente assume |
| Em atendimento | Aguardando cliente | Atendente pede informação (SLA pausa) |
| Aguardando cliente | Em atendimento | Cliente responde |
| Aguardando cliente | Fechado | Sem resposta no prazo (automático) |
| Em atendimento | Resolvido | Solução enviada |
| Resolvido | Fechado | Cliente confirma ou passa o prazo sem confirmação (`dias_reabertura`) |
| Novo, Em atendimento ou Aguardando cliente | Fechado | Cliente encerra o próprio chamado (se a conta deixa) |

Nada reabre (desde 18/12/2026, decisão 0027). Chamado Resolvido ou Fechado não volta a Em atendimento: o cliente abre um novo contato.

## Transições manuais (API)

| De | Para | Quem | Como |
| --- | --- | --- | --- |
| Novo | Em atendimento | Time | `PATCH /tickets/{id}` com `status`, ou `POST .../assumir` (só quem tem cargo de chamados, em qualquer chamado aberto que vê, mesmo com outro responsável; o Operador também só com o cargo) |
| Novo | Em atendimento | Time | Primeira resposta pública do time (gatilho `primeira_resposta`) |
| Em atendimento | Aguardando cliente | Time | `PATCH` com `status`, ou mensagem pública com `aguardar_cliente: true`. O SLA pausa |
| Aguardando cliente | Em atendimento | Cliente | Cliente responde em `POST .../mensagens` (gatilho `mensagem_cliente`). O SLA retoma |
| Aguardando cliente | Em atendimento | Cliente | Cliente responde **por e-mail** (`POST /webhooks/email`, mesmo gatilho `mensagem_cliente`). O SLA retoma |
| Em atendimento | Resolvido | Time | `POST .../resolver` com a mensagem de solução |
| Resolvido | Fechado | Cliente | `POST .../confirmar` (motivo `confirmado_pelo_cliente`) |
| Novo, Em atendimento ou Aguardando cliente | Fechado | Cliente | `POST .../encerrar`, só com a política `cliente.pode_encerrar` ligada (padrão: desligada). Motivo `encerrado_pelo_cliente`; notifica o responsável ou a fila |
| Novo, Em atendimento, Aguardando cliente ou Resolvido | Fechado | Operador, Colaborador com `chamados.encerrar` e cargo de chamados, ou sistema | `PATCH` com `status: "fechado"` e `motivo` obrigatório |

Regras:

- `PATCH` só aceita as transições Novo para Em atendimento, Em atendimento para Aguardando cliente e o fechamento por quem pode encerrar (o Operador, ou o Colaborador com a permissão `chamados.encerrar`). Qualquer outra responde `409 transicao_invalida`.
- **Cargo de chamados (desde 17/12/2026, decisão 0021).** Passar para Em atendimento ou Aguardando cliente, assumir e resolver exigem cargo de chamados (Encarregado), seja qual for o papel; o token da conta passa. Sem o cargo, `403 sem_permissao`, e o status não muda. O fechamento manual não exige o cargo (só a permissão `chamados.encerrar`; o atendente sem cargo recebe `403` em qualquer `PATCH`). Responder ao cliente em Aguardando cliente (`aguardar_cliente`) também exige o cargo.
- Cliente que envia `status` no `PATCH` recebe `409 transicao_invalida`. Ele só confirma (`POST .../confirmar`) ou, se a conta deixa, encerra (`POST .../encerrar`) pelas rotas próprias.
- Resolver só vale a partir de Em atendimento. Com o prazo vencido e a política `atendente.justificar_prazo_vencido` ligada, quem resolve pela tela precisa mandar `justificativa` (vira nota interna; o token da conta não precisa).
- `POST .../reabrir` (chamado) e `POST /contatos/{id}/reabrir` continuam existindo só para quem já integrou: respondem sempre `409 reabertura_desativada`.
- Chamado Fechado não recebe mensagem nem anexo (`409`). Cliente não responde em chamado Resolvido (`409 reabertura_desativada`): confirma a solução ou abre um novo contato.
- Escalar (`POST .../escalar` ou `PATCH` com `nivel`) só vale em Novo e Em atendimento e exige motivo.
- Prorrogar o prazo (`POST .../prorrogar`) vale em Novo, Em atendimento e Aguardando cliente, e **não muda o status**. Em Resolvido ou Fechado responde `409 transicao_invalida`. Só o responsável pelo chamado e o Operador prorrogam.
- Resposta do cliente por e-mail num chamado Novo ou Em atendimento só acrescenta a mensagem (o status não muda). Em chamado Resolvido ou Fechado **nada é gravado no chamado**: a pessoa recebe um e-mail com o link para abrir um novo contato. Nada reabre por e-mail. Veja "Resposta por e-mail" em `docs/api.md`.
- A distribuição automática (quem tem cargo de chamados na carteira do cliente ou, sem ninguém, a fila) só define o responsável (evento `responsavel`, sem autor). A designação feita por quem tem cargo de chamados (ou pelo Operador e o token da conta) também só troca o responsável. Não muda o status: o chamado distribuído continua Novo até o atendente começar a atender (ou responder).
- Cada mudança grava o evento `status` com o gatilho nos dados, quando houver.

> Divergência do planejado: quem encerra (o Operador) também encerra manualmente chamados Resolvidos. O escopo falava só em chamados abertos.

Escalar de nível (ex.: de Básico para Intermediário) não muda o status: o chamado continua no status atual (Novo ou Em atendimento), na fila do novo nível.

## Transições automáticas (job de SLA)

O job `processar_sla` roda a cada minuto. Veja `docs/sla.md`.

| De | Para | Quando | Motivo gravado |
| --- | --- | --- | --- |
| Aguardando cliente | Fechado | Passam `dias_encerramento_auto` dias úteis (padrão 5) desde que o SLA pausou | `sem_resposta_cliente` |
| Resolvido | Fechado | Passam `dias_reabertura` dias corridos (padrão 7) desde `resolvido_em` sem confirmação do cliente. O nome da coluna e do motivo ficaram, mas não reabre nada: é o prazo de "Encerrar Resolvido sem confirmação" | `prazo_reabertura_expirado` |

Nas duas, o job grava `fechado_em`, o evento `status` e avisa o cliente do chamado (`fechado_automaticamente`). No primeiro caso, também grava uma mensagem de sistema.

Antes de fechar, o chamado em "Aguardando cliente" recebe um lembrete (`lembrete_resposta`) na metade do prazo.

O lembrete e o aviso de encerramento vão para o cliente que abriu o chamado. Se foi a equipe que abriu, vão para todos os clientes ativos da empresa. Chamado aberto pela API sem pessoa não avisa ninguém (migration `20261229000100_prazo_avisa_o_cliente.sql`, ainda não aplicada na homologação nem na produção; detalhes em `docs/sla.md`).

Com a política "Encerrar chamados parados automaticamente" (`inativos.ativo`, em `PUT /admin/inativos`) desligada, o job não lembra nem fecha nenhum dos dois casos. Desde 18/12/2026 (migration `20261225000100_politicas_de_chamados.sql`).
