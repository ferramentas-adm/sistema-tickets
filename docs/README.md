# Documentação – Sistema de Tickets

Esta pasta descreve o que o sistema faz **hoje**. Ela é mantida pelo subagente `documentador` (Claude Code) e conferida a cada pull request pelo workflow `docs.yml`.

Enquanto uma parte não foi construída, ela aparece como **Planejado** e segue o documento de especificação. Quando o código chega, o documentador troca o planejado pelo real.

| Documento | Conteúdo |
| --- | --- |
| [funcionalidades.md](funcionalidades.md) | Lista de funções por fase e status de cada uma |
| [arquitetura.md](arquitetura.md) | Como o sistema é montado e os princípios |
| [modelo-de-dados.md](modelo-de-dados.md) | Tabelas e campos |
| [api.md](api.md) | Endpoints e webhooks |
| [sla.md](sla.md) | Níveis, prazos e regras de cálculo |
| [ciclo-de-vida.md](ciclo-de-vida.md) | Status do chamado e transições |
| [telas.md](telas.md) | Telas do cliente, do atendente e do gestor |
| [permissoes.md](permissoes.md) | Perfis e o que cada um pode fazer |
| [como-rodar.md](como-rodar.md) | Ambiente local, variáveis e deploy |
| [CHANGELOG.md](CHANGELOG.md) | Histórico de mudanças |
| [decisoes/](decisoes/) | Registros de decisões de arquitetura |
