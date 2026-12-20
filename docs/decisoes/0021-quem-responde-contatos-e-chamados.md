# 0021 – Quem responde contatos e quem responde chamados

- Data: 2026-12-17
- Status: Aceita. Substitui em parte a decisão 0019: a PM deixa de receber o chamado novo. Cargos e carteira continuam como lá. **Alterada em 17/12/2026** (cargo Encarregado e regras de Contatos): veja a seção no fim. **Em 18/12/2026, a decisão 0022 a substitui onde ela fala em Gestor, Supervisor ou papéis criados pela conta:** a equipe tem só Operador (Dono) e Colaborador (Atendente). O texto abaixo fica como foi escrito. **Parte de contatos alterada em 18/12/2026 pela decisão 0023:** antes só a PM do cliente transferia e o Operador não; agora a PM do cliente e o Operador respondem, transferem e abrem contato novo, e os outros só respondem o atendimento recebido por transferência. **Parte de chamados alterada em 18/12/2026:** todo Encarregado vê e age em qualquer chamado da conta; veja a seção "Alteração de 18/12/2026: chamados para todos os Encarregados" no fim.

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
- A migration `20261219000100_quem_responde.sql` **foi aplicada na homologação em 17/12/2026**, por ordem do usuário (`supabase db push`, sem erro; todas as contas ficaram com os 5 cargos). Os testes pgTAP e de API não rodaram na homologação; só em um Postgres 17 local (pgTAP `12_quem_responde.test.sql` e os testes de API). As contas que já existiam continuam sem cargos atribuídos às pessoas: o Operador dá os cargos em Administração › Equipe.

## Alteração de 17/12/2026: cargo Encarregado e regras de Contatos

Pedido do usuário no mesmo dia (desenho em `docs/superpowers/specs/2026-12-17-tramites-pm-encarregado-design.md`). O texto acima fica como foi escrito; onde ele diverge, vale esta seção.

**O cargo "Responsável" virou Encarregado, e a Auditoria só responde contatos.** A palavra "responsável" continua sendo quem cuida de um chamado (`responsavel_id`). O quadro de quem responde fica assim:

| Cargo | Contatos | Chamados |
|---|---|---|
| Project Manager | Sim | Não |
| Auditoria | Sim | Não |
| TI | Sim | Não |
| Analista de CRM | Sim | Não |
| Encarregado | Não | Sim |

- Migration `20261220000100_encarregado.sql`: renomeia o cargo, põe `atende_chamados` falso na Auditoria e recria `tickets.criar_cargos_padrao`. É só mudança de dados, sem coluna nova. **Foi aplicada na homologação em 17/12/2026**, por ordem do usuário.
- Os gatilhos da migration `20261219000100` não mudaram: conferem o cargo só na troca do responsável e na resposta pública. O chamado que já está com alguém da Auditoria continua com ela até alguém transferir; ela só não responde mais ao cliente.
- Mensagens da API: "Só quem tem o cargo Encarregado responde chamados.", "Só quem tem o cargo Encarregado assume chamados.", "Escolha alguém ativo da equipe com o cargo Encarregado." e, em "Distribuir agora", "Ative a distribuição automática ou ponha alguém com o cargo Encarregado na carteira dos clientes antes de distribuir." Os códigos de erro são os de antes (`sem_permissao`, `validacao` e `distribuicao_desativada`); nenhum código novo.
- **Compatibilidade:** quem procurava o cargo pelo nome "Responsável" em `GET /cargos` ou em `GET /me` passa a ver "Encarregado", e a Auditoria vem com `atende_chamados` falso.
- O Operador precisa dar o cargo Encarregado a quem vai responder chamados. Quem só tinha Auditoria deixa de responder chamados.

**Contatos: quem recebe, quem responde e quem transfere (só front, contrato em `web/src/demo/rotasContatos.js`).** A decisão acima dizia que Operador, Gestor e PM designam. Mudou:

> Atualização de 18/12/2026 (decisão 0024): Contatos ganhou back-end; onde esta seção diz "só front" ou "não há tabela nem rota de contatos no servidor", isso deixou de valer.

> Alterada em 18/12/2026 (decisão 0023): a lista abaixo vale até essa data. Hoje o Operador também responde, transfere e abre contato (em qualquer cliente, mesmo sem cargo); "Respondem o responsável e a PM do cliente" virou "respondem a PM do cliente e o Operador, e os outros só o atendimento recebido por transferência"; e só a PM do cliente e o Operador abrem contato. A entrega na PM da carteira e o aviso "Cliente sem PM" não mudaram.

- O contato do cliente chega na **PM da carteira do cliente**. Com duas PMs, na que tem menos contatos abertos; no empate, vale a ordem da carteira. Cliente sem PM: contato sem responsável, com `sem_pm: true`; quando a carteira ganha uma PM, o contato vai para ela na próxima leitura.
- **Só a PM do cliente transfere.** Operador, Gestor, outra PM e o próprio responsável recebem `403` ("Só a PM do cliente transfere este contato."). Passar `responsavel_id` nulo agora dá `400` (o contato não fica mais sem responsável por escolha).
- Respondem o responsável e a PM do cliente. O contato aberto pelo time fica com quem abriu; só a PM do cliente escolhe outra pessoa ("Só a PM do cliente escolhe outra pessoa para o contato."). Quem não tem cargo de contatos não abre contato.
- A função `designaContatos` foi removida; entrou `carteiraPorIndice(empresaIds, pmIds)`, que a demonstração e os dados de exemplo usam para montar a carteira.
- Continua valendo o que a decisão diz: não há tabela nem rota de contatos no servidor. Quando existir, a regra da carteira vai vir de `carteira_clientes` (que já tem `conta_id`, RLS e `isolamento_conta`).

## Alteração de 18/12/2026: chamados para todos os Encarregados

Pedido do usuário em 18/12/2026. O texto acima fica como foi escrito; onde ele diverge, vale esta seção. Sem migration.

**O que mudou.** Quem tem o cargo Encarregado **vê, assume, responde, repassa e resolve qualquer chamado da conta**, sem depender de carteira ou de fila. Antes o cargo só ampliava a visão para os chamados da carteira da pessoa e para os sem responsável em que nem a carteira nem a fila tinham quem respondesse. O Operador e o token da conta continuam vendo tudo. O cliente continua vendo só a empresa dele.

- **Quem não tem o cargo** (Colaborador com Project Manager, Auditoria, TI ou Analista de CRM, por exemplo) fica com a regra de antes da decisão: vê os chamados dele e os sem responsável das filas de que é membro e das empresas da carteira dele. O Colaborador sem o cargo continua sem responder, assumir nem repassar (`403`).
- **A carteira e a fila decidem só duas coisas:** para quem o chamado **novo** vai (regras `carteira` e `fila`, sem mudança) e quem recebe o aviso de chamado novo. Elas deixaram de limitar o que o Encarregado vê e faz.
- **Regra tirada:** o `403` "Este chamado não é da sua fila nem da sua carteira de clientes." deixou de existir. No código saíram `exigirMeuOuDaFila` (`servidor/rotas/tickets.js`), `naCarteira` (`servidor/distribuicao.js`) e `ehMembroDaFila` (`servidor/permissoes.js`). `filtroVisibilidade` agora confere primeiro o cliente, depois o cargo de chamados (ou `chamados.ver_todos`) e só então a regra de fila e carteira.
- **Tela Chamados do Encarregado** (`web/src/telas/time/Fila.jsx`): abas "Meus chamados", "Sem responsável" e "Todos", nessa ordem, e abre em "Meus chamados" (os chamados com ele como responsável). O filtro Responsável aparece só em "Todos". Quem tem `chamados.ver_todos` e quem não tem o cargo mantêm as abas de antes. A demonstração (`web/src/demo/apiDemo.js`) segue a mesma regra e agora lê a carteira.

**Consequências.**

- **Mudança de comportamento da API, sem código de erro novo.** `GET /tickets` e `GET /tickets/{id}` passam a devolver, para o Encarregado, chamados que antes davam lista vazia ou `404`. `POST /tickets/{id}/assumir` e `PATCH /tickets/{id}` (`responsavel_id`) deixam de dar `403` por fila ou carteira. `pode_designar` é verdadeiro para o Encarregado em qualquer chamado aberto.
- **Privacidade interna:** todo Encarregado lê as notas internas de todos os chamados. A nota interna continua sem aparecer para o cliente, na tela e na API.
- **Princípios:** nenhum quebrado. Todas as consultas continuam por `comConta` e o isolamento entre contas (`conta_id`, RLS) não mudou.
- **Testes:** `tests/api/cargos.test.mjs` ganhou o teste "todo Encarregado vê, assume, responde e resolve qualquer chamado, sem carteira e sem fila" e o de `tests/api/distribuicao.test.mjs` mudou para "Encarregado vê também os chamados de outro Encarregado". Passaram em 18/12/2026 (29 de 29).

## Alteração de 18/12/2026: quem sai devolve o que estava aberto

Decisão `docs/decisoes/0027-nada-reabre-sem-prioridade-e-cliente-ve-so-os-seus.md`. Quem perde o cargo Encarregado ou sai da equipe devolve os chamados abertos à distribuição; quem perde o cargo de contatos (e não é Operador) devolve os contatos à PM do cliente. A visibilidade do cliente passou a ser só os próprios chamados, mais os que o time ou a API abriu em nome da empresa. A regra do Encarregado (ver e agir em qualquer chamado da conta) não mudou.
