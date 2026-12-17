# SLA

> Implementado no banco (etapa 3), em PL/pgSQL, no schema `tickets`. Os prazos abaixo são os do seed local. Cada conta define os seus em `politicas_sla`. A API usa o motor (etapa 4).

Nome do nível e código: Básico (N1), Intermediário (N2) e Avançado (N3). Veja `docs/arquitetura.md`.

| Nível | O que entra | Prazo de resolução |
| --- | --- | --- |
| Básico (N1) | Dúvida de uso | 24 horas úteis |
| Intermediário (N2) | Integração e automação | 48 horas úteis |
| Avançado (N3) | Engenharia | 72 horas úteis |

## Regras

- O relógio corre só dentro dos turnos cadastrados e para em feriados.
- Começa na abertura do chamado.
- Chamado aberto sem categoria (desde 17/12/2026) nasce no nível Básico, na primeira fila ativa do nível: vale o prazo do Básico (24 horas úteis no padrão). A PM do cliente escala quando o caso é de outro nível, e o prazo do novo nível conta da escalação. Chamado com categoria segue o nível dela, como antes.
- Pausa em "Aguardando cliente" e volta quando o cliente responde.
- Ao escalar, vale o prazo do novo nível, contado da escalação.
- Reabertura recomeça o relógio do nível atual.
- Alertas ao responsável e ao gestor ao atingir o percentual da política (80% no seed) e no vencimento.

## Como o cálculo funciona

Tudo é em minutos úteis: minutos dentro dos turnos do calendário, fora de feriados. Os cálculos usam o fuso do calendário. O banco grava em UTC.

- Se o instante inicial está fora do turno, a contagem começa no início do próximo turno. Exemplo: sábado 10h começa a contar na segunda 9h.
- Turnos partidos (almoço) funcionam: o intervalo entre turnos não conta.
- Feriado é uma data exata ou, se `recorrente_anual`, o mesmo dia e mês em qualquer ano.
- Dia útil é um dia que tem turno e não é feriado.
- O cálculo olha até 3.660 dias à frente. Se o calendário não tiver turnos suficientes, a função dá erro.

## Funções

Todas estão no schema `tickets`. As que recebem `p_agora` aceitam um instante fixo, para os testes serem repetíveis. Sem ele, usam `now()`.

| Função | O que faz |
| --- | --- |
| `eh_feriado(calendario, data)` | Diz se a data é feriado no calendário |
| `eh_dia_util(calendario, data)` | Diz se a data tem turno e não é feriado |
| `calcular_vencimento(inicio, minutos, calendario)` | Soma os minutos úteis a partir do início. Com 0 minutos, devolve o próximo instante útil |
| `minutos_uteis_entre(de, ate, calendario)` | Conta os minutos úteis entre dois instantes (arredonda para baixo) |
| `somar_dias_uteis(inicio, dias, calendario)` | Soma dias úteis e mantém o horário local do início |
| `politica_vigente(conta, nivel, prioridade)` | Devolve a política ativa da prioridade exata. Se não houver, a de prioridade nula |
| `minutos_alerta(politica)` | `ceil(prazo * alerta_percentual / 100)` |
| `sla_iniciar(ticket, p_agora, motivo, autor)` | Inicia ou reinicia o SLA com o prazo integral do nível atual |
| `sla_pausar(ticket, p_agora)` | Pausa o relógio |
| `sla_retomar(ticket, p_agora, autor)` | Retoma o relógio com os minutos restantes |
| `notificar(conta, usuario, ticket, tipo)` | Cria uma notificação na plataforma. Sem usuário, não faz nada |
| `notificar_gestores(conta, ticket, tipo)` | Notifica todos os gestores ativos da conta |
| `processar_sla(p_agora)` | Job de SLA (veja abaixo) |

`sla_iniciar` dá erro (`P0002`) se a conta não tem política ativa para o nível.

Permissões: a API (`tickets_api`) pode executar todas as funções do schema, menos `processar_sla`. Essa só roda pelo `pg_cron`, como dono.

## Campos do chamado usados no SLA

Veja `docs/modelo-de-dados.md`. Os campos que mudam com o relógio:

- `sla_inicio_em`: início do trecho de contagem atual.
- `sla_minutos_consumidos`: minutos úteis gastos antes do trecho atual.
- `sla_vence_em` e `sla_alerta_em`: calculados na hora, para o job não recalcular a cada minuto.
- `sla_pausado_em`: preenchido enquanto o relógio está pausado.
- `sla_alerta_enviado`, `sla_vencido`, `lembrete_enviado`: marcas que evitam repetir avisos.

> Divergência do planejado: o escopo não define o que `sla_inicio_em` e `sla_minutos_consumidos` guardam. O código usa esta interpretação: `sla_inicio_em` é o início do trecho atual (muda a cada retomada) e `sla_minutos_consumidos` são os minutos úteis de antes desse trecho. O minuto total gasto é `sla_minutos_consumidos` mais os minutos úteis desde `sla_inicio_em`.

## Início, escalação e reabertura

`sla_iniciar` serve para os três casos. Ela:

1. Escolhe a política vigente pelo nível e pela prioridade atuais do chamado.
2. Calcula o vencimento com o prazo integral, a partir de `p_agora`.
3. Calcula o alerta (`minutos_alerta`) a partir de `p_agora`.
4. Zera `sla_minutos_consumidos`, `sla_pausado_em`, `sla_alerta_enviado`, `sla_vencido` e `lembrete_enviado`.
5. Se o chamado já tinha vencimento, grava o evento `sla_recalculado`. O vencimento anterior vai em `de`, o novo em `para` e o motivo em `dados` (`abertura`, `escalacao` ou `reabertura`). Na primeira abertura, não grava evento.

Quem chama deve passar o motivo. O padrão é `abertura`.

## Pausa e retomada

- `sla_pausar`: soma em `sla_minutos_consumidos` os minutos úteis entre `sla_inicio_em` e `p_agora`, grava `sla_pausado_em` e zera `lembrete_enviado`. Se já está pausado, ou o SLA nunca iniciou, não faz nada. A função não muda o status do chamado.
- `sla_retomar`: calcula o vencimento a partir de `p_agora` com `prazo - sla_minutos_consumidos` minutos (mínimo 0). Grava `sla_inicio_em = p_agora`, limpa `sla_pausado_em` e zera `lembrete_enviado`. Se o alerta ainda não foi enviado, recalcula `sla_alerta_em` com o mesmo critério. Grava o evento `sla_recalculado` com motivo `retomada` e `minutos_consumidos`. Se não está pausado, devolve o vencimento atual sem mudar nada.

## Job `processar_sla`

Roda a cada 1 minuto pelo `pg_cron` (job `tickets-processar-sla`). Detalhes em `docs/arquitetura.md`.

- Não roda em paralelo. Usa trava consultiva (`pg_try_advisory_xact_lock`). Se já há uma execução, devolve `{"ignorado": "execução já em andamento"}`.
- É idempotente. Alertas e vencimentos usam `UPDATE ... WHERE NOT <marca>`: rodar duas vezes não duplica evento nem notificação.
- Devolve um JSON com as contagens: `alertas`, `vencidos`, `lembretes`, `fechados_aguardando` e `fechados_resolvidos`.
- Processa todas as contas. Cada linha usa o `conta_id` do próprio chamado.

Passos de cada execução:

1. **Alerta.** Chamados em "Novo" ou "Em atendimento" com `sla_alerta_em` vencido e sem alerta enviado. Marca `sla_alerta_enviado`, grava o evento `sla_alerta` e notifica o responsável e os gestores (`sla_alerta`).
2. **Vencido.** Chamados em "Novo" ou "Em atendimento" com `sla_vence_em` vencido. Marca `sla_vencido`, grava o evento `sla_vencido` (com `sem_responsavel`) e notifica o responsável e os gestores (`sla_vencido`). Chamado sem responsável também chega ao gestor.
3. **Aguardando cliente.** Para chamados em "Aguardando cliente" com `sla_pausado_em`:
   - Encerramento automático: quando `p_agora` chega a `dias_encerramento_auto` dias úteis depois de `sla_pausado_em` (padrão 5), o chamado vai para "Fechado" com `motivo_fechamento = sem_resposta_cliente`. O job grava uma mensagem de sistema ("Chamado encerrado automaticamente porque não recebemos sua resposta. Se precisar, abra um novo chamado."), o evento `status` e notifica quem abriu o chamado (`fechado_automaticamente`).
   - Lembrete: uma vez, quando passam `max(dias_encerramento_auto / 2, 1)` dias úteis (divisão inteira; com 5, são 2 dias). Notifica quem abriu (`lembrete_resposta`) e marca `lembrete_enviado`.
   - O dia útil usa o calendário da política do chamado. A hora local é mantida.
4. **Resolvido.** Chamados em "Resolvido" com `resolvido_em` mais `dias_reabertura` dias corridos (padrão 7) vencidos vão para "Fechado" com `motivo_fechamento = prazo_reabertura_expirado`. O job grava o evento `status` e notifica quem abriu (`fechado_automaticamente`).

> A confirmar: "metade" do prazo de encerramento deve arredondar para baixo ou para cima? Hoje arredonda para baixo, com mínimo de 1 dia (5 dias úteis dão lembrete em 2 dias úteis).

### Tipos de notificação

`sla_alerta`, `sla_vencido`, `lembrete_resposta` e `fechado_automaticamente`. Só aparecem na plataforma. O envio por e-mail ainda não existe (etapa 5).

### Configurações usadas

Em `configuracoes_conta`: `dias_encerramento_auto` (padrão 5, dias úteis) e `dias_reabertura` (padrão 7, dias corridos). Sem linha de configuração, o job usa esses padrões.

## Exemplo

Turno de 9h às 18h: chamado Básico (N1) aberto na sexta às 16h vence na quarta às 13h (2h na sexta, 9h na segunda, 9h na terça, 4h na quarta). Exemplo validado por teste.

## Testes

Casos 1 a 9, 15 e 16 da seção 15 do escopo estão em `supabase/tests/database/02_motor_sla.test.sql` (23 testes). Veja `docs/como-rodar.md`.

## Pendências

- Não há alerta se o job `tickets-processar-sla` parar de rodar (escopo, seção 12). Hoje só dá para ver em `cron.job_run_details`.
- O SLA ainda não é iniciado, pausado nem retomado pela API. As funções existem, mas as transições de status entram na etapa 4.
