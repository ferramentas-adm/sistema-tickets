# 0010 – Métricas calculadas na API, com módulo compartilhado com a demonstração

- Data: 2026-12-01
- Status: Aceita

## Contexto

O protótipo (decisão 0009) mostrava 16 KPIs, gráficos e 30 relatórios, calculados em `web/src/demo/metricas.ts`. Essas definições eram o contrato que o back-end real deveria seguir. Na fase 3 era preciso levar os indicadores para a API. Havia duas saídas: reescrever as contas em SQL ou reaproveitar o código do protótipo. Reescrever criaria duas implementações das mesmas regras, que podem divergir com o tempo.

## Decisão

- As contas ficam em `supabase/functions/_shared/metricas.ts`, em funções puras (sem banco, sem rede). A API (Deno) e a demonstração (web) importam o mesmo arquivo.
- A demonstração mantém só um adaptador, `web/src/demo/metricas.ts`, que monta os dados a partir do estado em memória.
- Na API, o SQL (`rotas/indicadores.ts`, função `carregar`) só traz as linhas do período, o dobro dele para comparar com o período anterior, sempre dentro da conta (RLS). Quem calcula é o módulo compartilhado.
- O período máximo é de 90 dias (`DIAS_MAXIMO`).
- Os relatórios personalizados são salvos na tabela `relatorios_personalizados` (com `conta_id` e RLS). As combinações de fonte, agrupamento e métrica são validadas pelo módulo (`OPCOES_PERSONALIZADO`, `validarPersonalizado`), não por restrições do banco.
- O CSV usa `;` e neutraliza fórmulas (prefixo `'` em valores que começam com `=`, `+`, `-` ou `@`).
- Índices por período em `tickets`, `ticket_eventos`, `chats` e `pausas` sustentam as leituras.

## Consequências

- Os dois lugares usam as mesmas definições. Mudar um KPI muda a API e a demonstração juntas, e os testes unitários (`tests/unit/metricas.test.ts`) valem para os dois.
- O limite de 90 dias existe porque a API carrega as linhas e calcula em memória. O desempenho foi medido com 10 mil chamados: painel com cerca de 200 ms de mediana (`tests/desempenho/fila-10mil.mjs`).
- Contas muito maiores podem precisar de agregação no SQL ou de cache. Isso não foi feito.
- `web/` passa a importar código de `supabase/functions/_shared/` (como já acontece com `chatbot.ts` e `mascarar.ts`). O arquivo precisa continuar sem dependências do Deno.
- A demonstração usa fuso fixo de -03:00; a API usa o fuso da conta (`offsetDoFuso`). Os resultados por dia podem diferir para contas em outro fuso.
- As consultas do carregamento não repetem `conta_id` no SQL: dependem do RLS da transação da conta (princípio 3).
- O relatório de e-mails recebidos vem vazio até a fase 5 (entrada de e-mail).
