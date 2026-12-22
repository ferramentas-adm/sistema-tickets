# Documentação – Sistema de Tickets (ClivDesk)

Desde 13/12/2026 o sistema se chama **ClivDesk**, um produto da linha GS (Grupo Silva). O design system está em [designs/clivdesk-design-system.md](designs/clivdesk-design-system.md).

Esta pasta descreve o que o sistema faz **hoje**. Ela é mantida pelo subagente `documentador` (Claude Code) e conferida a cada pull request pelo workflow `docs.yml`.

O que ainda não foi construído aparece como **Planejado**. Onde o código difere do escopo, o documento traz `> Divergência do planejado:`; o que ainda depende de decisão aparece como `> A confirmar:`.

## Situação (01/12/2026)

- Etapas 1 a 7 do plano (seção 16 do escopo) prontas: banco, motor de SLA, API, e-mails e telas (React).
- Fechamento do MVP também pronto: LGPD, limite de requisições, monitoramento (`/saude`) e teste com 10 mil chamados.
- Falta a etapa 8 (homologação, piloto e produção) e as fases 2 e 3. Pendências abertas em [CHANGELOG.md](CHANGELOG.md) e [funcionalidades.md](funcionalidades.md).
- Desde 12/12/2026: a API é um servidor Node + Express em JavaScript (decisão 0014) e o sistema tem login próprio, com landing page (decisão 0015). Em 13/12/2026 o cadastro virou interno (decisão 0018): sem cadastro público, o gestor do produto cadastra as empresas, e equipe e clientes entram por convite; o papel Administrador saiu (Operador > Colaborador). Em 18/12/2026 saíram também Gestor, Supervisor e os papéis criados pela conta: a equipe tem só Operador e Colaborador (decisão 0022). A migration do cadastro interno passou no Supabase local (pgTAP 111/111, API 88/88, unitários 78/78) e foi aplicada na homologação em 13/12/2026.
- Em 17/12/2026, a Parte B do chamado em trâmites ficou pronta no back-end, sem telas e sem commit (decisão 0020): data esperada pelo cliente, prorrogação do prazo com justificativa e resposta do cliente por e-mail (desligada por padrão). A migration `20261218000100_tramites_prazos_email.sql` foi aplicada na homologação em 17/12/2026. As telas (Parte C) estão só começadas: a lista de trâmites do chamado existe desde 17/12/2026 (`docs/telas.md`); data esperada, prorrogação e origem da mensagem ainda não têm tela.
- Em 17/12/2026 (decisão 0021): o cargo passou a dizer em qual canal a pessoa responde. Só quem tem cargo de chamados (Encarregado) responde, assume e resolve chamados, e o chamado novo chega em quem tem esse cargo na carteira do cliente (a regra da PM da decisão 0019 saiu). Contatos (conversa leve com o cliente) ganhou telas novas, **só no front**, com dados de exemplo; não havia back-end de contatos (ele veio em 18/12/2026, veja abaixo). As migrations `20261217000100`, `20261218000100` e `20261219000100` foram aplicadas na homologação em 17/12/2026 (os testes pgTAP e de API delas não rodaram lá). As contas que já existiam continuam sem cargos atribuídos às pessoas: o Operador dá os cargos em Administração › Equipe.
- Em 17/12/2026 (alteração das decisões 0019 e 0021, migration `20261220000100_encarregado.sql`, aplicada na homologação): o cargo "Responsável" passou a se chamar **Encarregado** e a Auditoria passou a responder só contatos. Chamados: só o Encarregado. Contatos (então ainda só no front): o contato do cliente chega na PM da carteira dele e só a PM do cliente transfere. O detalhe do chamado ganhou a lista de trâmites, e as telas passaram a ocupar a largura do monitor.
- Em 18/12/2026 (decisão 0023, que altera a parte de contatos da 0021), Contatos (então ainda só no front) virou atendimento em tela cheia, com ficha da pessoa ao lado e anexos de até 5 arquivos. "Resolver" virou "Encerrar atendimento" (na API o status continua `resolvido`). A PM do cliente e o Operador respondem, transferem e abrem contato novo; os outros só respondem o atendimento recebido por transferência. Desenho: [designs/contatos-atendimento.md](designs/contatos-atendimento.md).
- Em 18/12/2026, Contatos ganhou **back-end**: rotas `/contatos` (seção Contatos de [api.md](api.md)), cinco tabelas e o bucket `contatos-anexos` ([modelo-de-dados.md](modelo-de-dados.md), migration `20261222000100_contatos.sql`, **aplicada na homologação em 18/12/2026**, por ordem do usuário). A conversa é gravada na hora, a cada mensagem, e continua inteira depois de encerrada. As telas do time e do cliente usam a API (o cliente real vê Contatos no menu), e os dados de exemplo no navegador saíram. O sino avisa e a exportação LGPD inclui contatos. Os testes novos estão escritos, mas esta documentação não registra rodada deles. Decisão: [decisoes/0023-atendimento-de-contatos.md](decisoes/0023-atendimento-de-contatos.md).
- Em 18/12/2026, o convite de cliente passou a poder sair só com o e-mail: a empresa cliente nasce no aceite, com o CNPJ que o cliente informa (decisão 0025, que muda a 0018). A API e a tela de aceite estão prontas, e o formulário do Operador oferece "Empresa nova: o cliente informa o CNPJ" (decisão 0026). A migration `20261223000100_cnpj_no_aceite.sql` foi aplicada na homologação em 18/12/2026.
- Em 18/12/2026, nasceu a **aba Clientes** (decisão 0026): uma tela só com a tabela de clientes (PM, cadastro e situação com o motivo escrito), ficha em gaveta, checklist de entrada e linha do tempo. Cada empresa tem no máximo uma PM (`409 pm_unica`), só o Operador a define, e o cliente recebe boas-vindas no sino e por e-mail na primeira vez. Saíram as telas Empresas e Importar clientes. A migration `20261224000100_aba_clientes.sql` foi aplicada na homologação em 18/12/2026. Rotas em [api/clientes-e-cnpj.md](api/clientes-e-cnpj.md), seção "Aba Clientes".
- Em 18/12/2026 (alteração da decisão 0021), todo Encarregado passou a ver, assumir, responder, repassar e resolver qualquer chamado da conta, sem depender de carteira ou fila. A carteira e a fila só decidem para quem vai o chamado novo. Sem migration.
- Em 18/12/2026 (decisão 0027), por escolha do usuário: **nada reabre** (chamado e contato encerrados; as rotas `/reabrir` respondem `409 reabertura_desativada`), **chamado não tem prioridade** nas telas, nos relatórios (29 agora) e no CSV, e **o cliente vê só os próprios chamados** (o que a equipe ou a API abre em nome da empresa, todos os clientes dela veem). As políticas de chamados passaram a funcionar uma a uma (migration `20261225000100_politicas_de_chamados.sql`, aplicada na homologação). Quem sai da equipe, perde o cargo ou deixa de ser PM devolve o que estava aberto (`servidor/redistribuir.js`). A aba Clientes ganhou o botão "Ver pastas" e o formulário "Novo contato" ganhou novo visual.
- Em 20/12/2026 (decisão 0028, que muda o item 2 da 0027), a pedido do usuário: o **e-mail abre chamado** (endereço de abertura ligado a uma categoria), a prioridade volta à lista, ao filtro e ao detalhe, com a nova **Crítica** acima de Urgente, e a empresa que o **Helum** diz ser cliente top sobe a prioridade dos chamados abertos. Servidor e API prontos; migrations `20261227000100` e `20261227000200` aplicadas na homologação em 21/12/2026; telas prontas no mesmo dia (`docs/telas/time.md`).
- Níveis nas telas: **Básico** (N1), **Intermediário** (N2) e **Avançado** (N3). No código, banco e API continuam N1/N2/N3.

## Por onde começar

- Quer entender o produto: [funcionalidades.md](funcionalidades.md), depois [telas.md](telas.md). Para ver funcionando sem instalar nada, use a demonstração em HTML único (seção "Demonstração" de [telas/embutir-e-demonstracao.md](telas/embutir-e-demonstracao.md)).
- Vai programar: [como-rodar.md](como-rodar.md) (a API sobe com `npm run dev`; veja também o que roda sem Supabase), depois [arquitetura.md](arquitetura.md) e [decisoes/](decisoes/).
- Vai integrar outra plataforma (ex.: Silva Connect): [api.md](api.md) e a seção de embutir as telas em [telas/embutir-e-demonstracao.md](telas/embutir-e-demonstracao.md).

## Documentos

| Documento | Conteúdo |
| --- | --- |
| [contexto-do-projeto.md](contexto-do-projeto.md) | Histórico, datas, migrations aplicadas e detalhes de cada parte (saiu do `CLAUDE.md`) |
| [ESCOPO_Sistema_de_Tickets.md](ESCOPO_Sistema_de_Tickets.md) | Especificação original aprovada (não é alterada; mudanças viram decisões) |
| [funcionalidades.md](funcionalidades.md) | Funções por fase e o status de cada uma |
| [arquitetura.md](arquitetura.md) | Como o sistema é montado: banco, API, jobs, e-mails, telas e monitoramento |
| [modelo-de-dados.md](modelo-de-dados.md) | Índice, regras gerais e tipos; as tabelas ficam em [modelo-de-dados/](modelo-de-dados/) |
| [api.md](api.md) | Índice, convenções, erros e limite de requisições; as rotas ficam em [api/](api/) |
| [sla.md](sla.md) | Níveis, prazos em horas úteis, pausa, alertas e encerramento automático |
| [ciclo-de-vida.md](ciclo-de-vida.md) | Status do chamado e transições (manuais e automáticas) |
| [telas.md](telas.md) | Índice e funcionamento geral; as telas ficam em [telas/](telas/) |
| [permissoes.md](permissoes.md) | Perfis e o que cada um pode fazer |
| [como-rodar.md](como-rodar.md) | Ambiente local, variáveis, testes, demonstração e deploy em homologação |
| [deploy.md](deploy.md) | Como publicar o servidor e o que falta: hospedagem, variáveis, rotinas e conferências |
| [escopo-integracao-silva-connect.html](escopo-integracao-silva-connect.html) ([PDF](escopo-integracao-silva-connect.pdf)) | Escopo, para validação, da integração com o Silva Connect: cliente na aba "Chamados" e no botão flutuante; time de suporte na Central de Suporte |
| [CHANGELOG.md](CHANGELOG.md) | Histórico de mudanças e pendências (até 14/12/2026: [changelog/](changelog/)) |
| [decisoes/](decisoes/) | Registros de decisões (0001 a 0029) |
| [memos/](memos/) | Memos de discovery aprovados (hoje: [login autônomo](memos/login-autonomo.md)) |
