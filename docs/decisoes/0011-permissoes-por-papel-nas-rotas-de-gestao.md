# 0011 – Permissões do papel nas rotas de gestão

- Data: 2026-12-09
- Status: Aceita **Em 18/12/2026, a decisão 0022 a substitui onde ela fala em Gestor, Supervisor ou papéis criados pela conta:** a equipe tem só Operador (Dono) e Colaborador (Atendente). O texto abaixo fica como foi escrito.

## Contexto

Desde a fase 1, cada usuário do time tem um papel com permissões (`admin.equipe`, `admin.estrutura`, `admin.conta` e outras). Porém as rotas de estrutura, configurações e LGPD ainda exigiam o perfil "gestor". Além disso, quem tinha só `admin.equipe` podia criar ou editar papéis e dar a si mesmo todas as outras permissões. O SSO também reescrevia o perfil do usuário a cada login, o que desfazia o papel definido no Ticket.

## Decisão

- As rotas que exigiam o perfil "gestor" passam a exigir a permissão do papel: `admin.estrutura` (filas, categorias, calendários, turnos, membros de fila, demais cadastros e `/configuracoes`) e `admin.equipe` (exportação e anonimização LGPD). O token da conta continua podendo tudo.
- Quem administra a equipe só concede permissões que o próprio papel tem, não edita nem apaga papel, e não mexe em usuário, que tenha permissões que ele não tem. Ninguém troca o próprio papel.
- A plataforma de origem (SSO e `POST /usuarios`) só define se a pessoa é cliente ou do time. Para quem já é do time, perfil e papel do Ticket são mantidos. Quem vira cliente perde o papel e sai das filas.

## Consequências

- Muda o comportamento da API para papéis personalizados: quem tinha perfil "gestor" mas um papel sem `admin.estrutura` ou `admin.equipe` perde essas rotas. Nos papéis padrão (Administrador e Gestor) o acesso continua igual.
- O papel passa a ser a única fonte de permissão para administração, o que combina com a configuração por conta.
- A plataforma de origem não promove ninguém a gestor. Promoção é feita no Ticket, em `/admin/equipe`.
