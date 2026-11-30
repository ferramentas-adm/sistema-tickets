# 0004 – Motor de SLA em PL/pgSQL no banco

- Data: 2026-11-30
- Status: Aceita

## Contexto

A etapa 3 do plano (seção 16 do escopo) cria o cálculo de SLA em horas úteis e os jobs de alerta, vencimento e encerramento automático. Duas partes precisam da mesma lógica: a API (abertura, escalação, reabertura, pausa) e o job do `pg_cron`. Duas implementações separadas poderiam divergir.

## Decisão

- O motor fica em funções PL/pgSQL no schema `tickets` (migration `20261130000600_motor_sla.sql`). A API e o job chamam as mesmas funções.
- O job é a função `tickets.processar_sla(p_agora)`, agendada no `pg_cron` a cada 1 minuto (`tickets-processar-sla`), como pede o `CLAUDE.md`.
- As funções recebem `p_agora`, para os testes pgTAP serem determinísticos.
- O job roda como dono e não executa pela API (`revoke` de `tickets_api`). As demais funções do schema são executáveis pela API e respeitam o RLS dentro da transação dela.
- O vencimento e o alerta ficam pré-calculados no chamado (`sla_vence_em`, `sla_alerta_em`). O job só compara datas.
- Idempotência por `UPDATE ... WHERE NOT <marca>` e trava consultiva contra execução paralela.

Interpretação do escopo: `sla_inicio_em` é o início do trecho de contagem atual e `sla_minutos_consumidos` são os minutos úteis antes desse trecho.

## Consequências

- Uma só fonte da regra de SLA, testada no banco (23 testes).
- A regra fica no banco, não no TypeScript. Mudar a regra exige migration.
- O job ignora o RLS e processa todas as contas. Ele usa o `conta_id` de cada chamado.
- Não há alerta se o job parar (pendência, escopo seção 12).
- A lógica de arredondar "metade" do prazo de encerramento está em aberto (veja `docs/sla.md`).
