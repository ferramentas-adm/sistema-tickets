-- Prioridade Crítica, acima de Urgente (decisão 0028). Fica sozinha nesta migration porque o Postgres não deixa
-- usar um valor novo de enum na mesma transação em que ele é criado; quem usa é a 20261227000200.
-- A ordem do enum é a da fila (order by prioridade desc): baixa, normal, alta, urgente, critica.
alter type tickets.prioridade_ticket add value if not exists 'critica' after 'urgente';
