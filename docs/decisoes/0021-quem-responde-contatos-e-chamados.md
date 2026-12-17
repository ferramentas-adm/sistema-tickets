# 0021 – Quem responde contatos e quem responde chamados

- Data: 2026-12-17
- Status: Aceita. Substitui em parte a decisão 0019: a PM deixa de receber o chamado novo. Cargos e carteira continuam como lá.

## Contexto

Na decisão 0019 o chamado novo chegava na PM, que designava alguém da carteira do cliente. Depois disso o usuário separou os dois canais: **contato** é a conversa leve do dia a dia; **chamado** é o suporte com nível e prazo. Cada canal tem gente diferente respondendo. Pedido de 17/12/2026: "para a aba chamados serão outros responsáveis e outros cargos... Auditor e responsável, altere as permissões no banco", e o Auditor "também pode responder os contatos".

## Decisão

**O cargo diz em qual canal a pessoa responde.** Cada cargo tem `atende_contatos` e `atende_chamados`. A conta passa a ter cinco cargos fixos:

| Cargo | Contatos | Chamados |
|---|---|---|
| Project Manager | Sim | Não |
| Auditoria | Sim | Sim |
| TI | Sim | Não |
| Analista de CRM | Sim | Não |
| Responsável (novo) | Não | Sim |

**Papel nenhum dispensa o cargo.** O Operador e o Gestor também precisam de um cargo de chamados para responder ao cliente num chamado. O token da conta (servidor a servidor) responde. Nota interna qualquer pessoa do time escreve. Quem administra continua mudando nível, prioridade e responsável, e encerra o chamado, sem ter o cargo.

**Só quem responde chamados pode ser o responsável por um.** A API confere e devolve a mensagem certa (`400` no campo `responsavel_id`, `403` na resposta). Os gatilhos `tickets_responsavel_com_cargo` e `ticket_mensagens_cargo` são a última barreira no banco. A regra vale na troca: o chamado que já tinha responsável sem o cargo continua com ele até alguém passar adiante.

**Quem recebe o chamado novo.** Nesta ordem:

1. Quem tem cargo de chamados na **carteira** da empresa cliente. Regra `carteira`. Vale mesmo com a distribuição da fila desligada, e estar offline não tira a vez de quem cuida do cliente.
2. A **distribuição da fila**, só entre membros com cargo de chamados. Regra `fila`.

Ao escalar, a fila do nível novo vem primeiro e a carteira depois. As regras `pm_da_carteira` e `pm` da decisão 0019 deixam de existir.

**Quem vê.** O colaborador (papel sem `chamados.ver_todos`) continua vendo os chamados dele, os sem responsável das filas dele e os sem responsável das empresas da carteira. Quem responde chamados vê também todos os chamados da carteira, e os sem responsável em que nem a carteira nem a fila têm quem responda. Sem essa última regra, o chamado ficaria parado sem ninguém ver.

**Quem responde contatos.** Quem tem cargo de contatos e é o responsável, ou quando o contato está sem responsável (responder faz a pessoa assumir), ou quem designa. Designam: Operador, Gestor e PM; as outras pessoas só passam adiante o próprio contato. Esta parte existe **só na demonstração e nos dados de exemplo** (`web/src/demo/rotasContatos.js`): não há tabela nem rota de contatos no servidor. A API já informa em `GET /me` o que a pessoa responde (`responde.contatos` e `responde.chamados`).

## Alternativas recusadas

- **Permissão por papel em vez de cargo.** O papel é da hierarquia e do que a pessoa vê e administra. Um Colaborador pode ser Auditor ou TI, e isso não muda o que ele administra.
- **Liberar Operador e Gestor sem cargo.** Seria mais cômodo, mas o pedido foi que só Auditor e Responsável respondam. O Operador pode dar o cargo a si mesmo.
- **Conferir só na API.** O banco também confere, porque chat, e-mail e integrações gravam mensagens por caminhos diferentes.

## Consequências

- **Quebra de compatibilidade da API.** Responder, assumir ou resolver chamado sem cargo de chamados devolve `403`. `GET /tickets/{id}` troca `carteira` por `designaveis` e ganha `pode_responder`. `GET /cargos` ganha `atende_contatos` e `atende_chamados`. Nenhum código de erro novo.
- **O Operador precisa dar os cargos.** Depois da migration ninguém tem o cargo Responsável, e quem só tinha Project Manager, TI ou Analista de CRM deixa de responder chamados. Sem ninguém com cargo de chamados, o chamado novo fica sem responsável.
- **A aba Chamados não mudou** (pedido do usuário: só a aba Contatos mudava nesta etapa). Os botões de responder aparecem para quem não tem o cargo, e a API responde `403` com a explicação. As telas ainda leem `categoria.nome` sem conferir o nulo, como já registrado na decisão 0019.
- A migration `20261219000100_quem_responde.sql` **não foi aplicada em nenhum banco compartilhado**. Espera a aprovação do usuário. Foi testada em um Postgres 17 local (pgTAP `12_quem_responde.test.sql` e os testes de API).
