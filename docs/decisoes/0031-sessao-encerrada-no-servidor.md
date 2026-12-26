# 0031 – Sessão que termina no servidor

- Data: 2026-12-26
- Status: Aceita

## Contexto

A sessão é um token assinado, que o servidor não guardava. Sair ou trocar a senha não invalidava o token. Quem copiasse um token podia continuar usando e renovando.

## Decisão

- Cada sessão tem um id (`sid`) e a hora do login (`inicio`).
- Sair grava o id como encerrado. Vale para o token e os renovados dele.
- Trocar a senha encerra todas as sessões da pessoa emitidas antes.
- A renovação e a troca de empresa só funcionam até 12 horas depois do login.
- O banco guarda só as últimas 50 sessões encerradas por pessoa, sem tabela de sessões.

## Consequências

- O servidor passa a conferir a sessão no banco a cada chamada, junto da consulta que já fazia do usuário. No painel da plataforma há uma consulta a mais.
- Quem fica logado mais de 12 horas precisa entrar de novo.
- Precisa aplicar a migration `20261230000100_encerrar_sessoes.sql`. Sem ela, o Sair e a troca de senha não encerram a sessão no servidor.
