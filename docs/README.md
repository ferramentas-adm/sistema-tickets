# Documentação – Sistema de Tickets

Esta pasta descreve o que o sistema faz **hoje**. Ela é mantida pelo subagente `documentador` (Claude Code).

O que ainda não foi construído aparece como **Planejado**. Onde o código difere do escopo, o documento traz `> Divergência do planejado:`; o que ainda depende de decisão aparece como `> A confirmar:`.

## Situação (01/12/2026)

- Etapas 1 a 7 do plano (seção 16 do escopo) prontas: banco, motor de SLA, API, e-mails e telas (React).
- Fechamento do MVP também pronto: LGPD, limite de requisições, monitoramento (`/saude`) e teste com 10 mil chamados.
- Falta a etapa 8 (homologação, piloto e produção) e as fases 2 e 3. Pendências abertas em [CHANGELOG.md](CHANGELOG.md) e [funcionalidades.md](funcionalidades.md).
- Níveis nas telas: **Básico** (N1), **Intermediário** (N2) e **Avançado** (N3). No código, banco e API continuam N1/N2/N3.

## Por onde começar

- Quer entender o produto: [funcionalidades.md](funcionalidades.md), depois [telas.md](telas.md). Para ver funcionando sem instalar nada, use a demonstração em HTML único (seção "Demonstração" de [telas.md](telas.md)).
- Vai programar: [como-rodar.md](como-rodar.md), depois [arquitetura.md](arquitetura.md) e [decisoes/](decisoes/).
- Vai integrar outra plataforma (ex.: Silva Connect): [api.md](api.md) e a seção de embutir as telas em [telas.md](telas.md).

## Documentos

| Documento | Conteúdo |
| --- | --- |
| [ESCOPO_Sistema_de_Tickets.md](ESCOPO_Sistema_de_Tickets.md) | Especificação original aprovada (não é alterada; mudanças viram decisões) |
| [fluxo-clivdesk.md](fluxo-clivdesk.md) | Fluxograma do ClivDesk – suporte (objetivos CV1 a CV4, caminhos de contato, FAQ e chamado, tela de Contatos) |
| [funcionalidades.md](funcionalidades.md) | Funções por fase e o status de cada uma |
| [arquitetura.md](arquitetura.md) | Como o sistema é montado: banco, API, jobs, e-mails, telas e monitoramento |
| [modelo-de-dados.md](modelo-de-dados.md) | Tabelas, campos, índices e funções do banco |
| [api.md](api.md) | Rotas, autenticação, permissões por rota, erros e limite de requisições |
| [sla.md](sla.md) | Níveis, prazos em horas úteis, pausa, alertas e encerramento automático |
| [ciclo-de-vida.md](ciclo-de-vida.md) | Status do chamado e transições (manuais e automáticas) |
| [telas.md](telas.md) | Telas do cliente, do atendente e do gestor, como embutir e a demonstração |
| [permissoes.md](permissoes.md) | Perfis e o que cada um pode fazer |
| [como-rodar.md](como-rodar.md) | Ambiente local, variáveis, testes, demonstração e deploy em homologação |
| [escopo-integracao-silva-connect.html](escopo-integracao-silva-connect.html) ([PDF](escopo-integracao-silva-connect.pdf)) | Escopo, para validação, da integração com o Silva Connect: cliente na aba "Chamados" e no botão flutuante; time de suporte na Central de Suporte |
| [CHANGELOG.md](CHANGELOG.md) | Histórico de mudanças e pendências |
| [decisoes/](decisoes/) | Registros de decisões (0001 a 0010) |
