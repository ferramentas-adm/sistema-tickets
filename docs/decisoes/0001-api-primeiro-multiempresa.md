# 0001 – API primeiro e multiempresa desde o início

- Data: 2026-11-27
- Status: Aceita

## Contexto

O sistema de tickets começa dentro do Silva Connect, mas a ideia é tratá-lo por fora e comercializá-lo para outras empresas.

## Decisão

- Todas as telas usam a API; nada acessa o banco do módulo diretamente.
- Código e banco do módulo isolados do Silva Connect.
- Toda tabela tem `conta_id`; o Grupo Silva é a primeira conta.
- Usuários guardados por referência (`id_externo`), login pela plataforma de origem.

## Consequências

- Um pouco mais de trabalho no início (autenticação por conta, filtros por `conta_id`).
- Vender para outra empresa passa a ser criar uma conta, sem reescrever o sistema.
