# 0026 – Aba Clientes e uma PM por empresa

- Data: 2026-12-18
- Status: Aceita. Pedida pelo usuário em 18/12/2026 (Parte 2 do trabalho que começou na decisão 0025). Muda a decisão 0019 no ponto "a empresa pode ter mais de uma PM na carteira" e troca as telas Clientes, Empresas e Importar clientes por uma tela só.

## Contexto

Até aqui o time cuidava dos clientes em três telas (Clientes, Empresas e Importar clientes), e a PM era só um cargo na carteira da empresa. Uma empresa podia ter duas PMs, e ninguém via numa tela só quem era a PM, se o cadastro estava completo e se o cliente estava bem atendido.

O usuário pediu uma aba Clientes que coordene tudo: a tabela de clientes, a PM de cada um, o que falta no cadastro e a situação do cliente, com o motivo escrito.

## Decisão

1. **Uma PM por empresa.** A PM da empresa é quem está na carteira dela e tem o cargo Project Manager (`tickets.pms_da_empresa`). Uma segunda PM na carteira recebe `409 pm_unica` ("<empresa> só pode ter uma PM. Troque a PM na aba Clientes."). Vale em `PUT /empresas-clientes/{id}/atendentes` e em `PUT /equipe/{id}/cargos` (quando a pessoa ganha o cargo e está na carteira de uma empresa que já tem PM). A carteira antiga com duas PMs pode diminuir aos poucos; o que não pode é entrar outra. A regra fica na API (`servidor/pmDaEmpresa.js`), não em gatilho do banco.
2. **Só o Operador define a PM**, pela aba Clientes: na própria linha da tabela (lista de PMs) ou na ficha. A rota é `PUT /empresas-clientes/{id}/pm` e troca só a PM; o resto da carteira continua. `usuario_id` nulo tira a PM. Só quem está ativo, é da equipe e tem o cargo Project Manager pode ser escolhido.
3. **O Operador e a PM da empresa editam as informações do time e o checklist de entrada** (`PATCH /empresas-clientes/{id}/informacoes` e `PUT /empresas-clientes/{id}/checklist`). Os outros do time só leem. O cliente nunca vê essas informações nem as anotações internas.
4. **Boas-vindas ao cliente uma vez por empresa.** Quando a empresa tem PM e alguém do cliente com acesso, o cliente recebe "Sua PM é <nome>. Ela vai entrar em contato <canal>." no sino (aviso `boas_vindas_pm`, com o texto pronto em `notificacoes.texto`) e por e-mail. Vale a primeira vez que as duas coisas existem: troca de PM depois do aceite ou aceite depois de a PM ser definida. Uma troca de PM depois disso não manda de novo (`empresas_clientes.boas_vindas_enviadas_em`). E-mail fora do ar não desfaz a troca.
5. **Histórico da empresa.** Troca de PM e item do checklist marcado ou desmarcado ficam em `empresas_eventos` (só inserção e leitura). A ficha mostra tudo numa linha do tempo, junto com o aceite do convite, os chamados e os contatos da empresa.
6. **Saúde do cliente com o motivo escrito** (`compartilhado/saudeCliente.js`). Em risco: chamado com prazo vencido, ou o dobro da cadência de contato sem falar com o cliente. Atenção: sem PM, cadastro abaixo de 70% ou cadência passada. Senão, Em dia. A cadência é de 1 a 90 dias (padrão 7). Quem nunca teve contato conta desde o aceite do convite. Empresa inativa aparece como Inativa.
7. **Uma tela só no menu.** Clientes é item único, sem submenus. O cabeçalho tem só o botão "Enviar convite" (pedido do usuário). Saem as telas **Empresas** e **Importar clientes**. A importação por CSV e a edição dos produtos do FAQ por empresa **não têm mais tela**; as rotas da API que existem (`POST /empresas-clientes`, `PUT /empresas-clientes/{id}/produtos`) continuam. A importação por CSV só existia na demonstração.
8. **Administração › Acessos de clientes continua**, e o convite lá aceita empresa opcional. Sem empresa, a pessoa informa o CNPJ no aceite (decisão 0025). O botão "Enviar convite" da aba Clientes usa o mesmo formulário e também deixa a empresa de fora.
9. **Contato já aberto fica com a PM antiga** quando a PM muda. Só os contatos novos chegam na PM nova.
10. **Chamados na linha do tempo seguem a visibilidade de quem pede** (`filtroVisibilidade`). Os contatos aparecem para todo o time com `clientes.ver`, como na lista de Contatos.
11. **Nada sai para o perfil cliente.** As cinco rotas novas respondem `403` ao cliente.

## Consequências

- **Migration nova:** `supabase/migrations/20261224000100_aba_clientes.sql`. Colunas de informações do time em `empresas_clientes` (produto, função contratada, datas do contrato, WhatsApp comercial, link do grupo, canal e horário preferidos, cadência de contato, próxima reunião, anotações internas e `boas_vindas_enviadas_em`), as tabelas `empresas_eventos` e `empresas_checklist` e a coluna `notificacoes.texto`. As duas tabelas novas têm `conta_id`, RLS e a política `isolamento_conta`. Foi aplicada na homologação em 18/12/2026, por ordem do usuário, junto com a `20261223000100_cnpj_no_aceite.sql`.
- **Princípios:** nenhum quebrado. Toda tabela nova tem `conta_id` e RLS, toda consulta nova passa por `comConta` e as telas só falam com a API. A PM e as pessoas continuam por referência (`usuarios`), sem cópia.
- **Compatibilidade da API:** `PUT /empresas-clientes/{id}/atendentes` e `PUT /equipe/{id}/cargos` ganham o `409 pm_unica` (código novo, já na seção 23 do `docs/guia-integracao.html`). `GET /notificacoes` ganha o campo `texto`. `GET /me` passa a trazer `clientes` entre os módulos. O resto só acrescenta.
- **Telas:** `Clientes.jsx` foi reescrita; entram `ClienteFicha.jsx` (gaveta) e `AcessosClientes.jsx` (a seção de Administração saiu de `Clientes.jsx`). `Empresas` e `ImportarClientes` foram apagadas. A ficha completa da empresa (`FichaEmpresa.jsx`, com Meus documentos) continua, aberta por "Ficha completa e documentos" na aba Cadastro da ficha.
- **Demonstração:** `web/src/demo/rotasClientes.js` repete as rotas e a regra de uma PM por empresa em memória, com as mesmas contas puras de `compartilhado/clientes.js`.
- **Próximas ideias** (não feitas): papéis das pessoas do cliente, avaliação do contato, lembrete de renovação do contrato, aviso para vários clientes e resumo semanal da carteira. Estão em `docs/funcionalidades.md`.
- **Testes:** pgTAP `supabase/tests/database/15_aba_clientes.test.sql` (17), `tests/api/clientes.test.mjs` (7), `tests/unit/clientes.test.js` (12) e `tests/unit/saude-cliente.test.js` (6). Todos passaram em 18/12/2026, os de banco e de API na homologação.

## Alteração de 18/12/2026: contato aberto passa para a PM nova

Decisão `docs/decisoes/0027-nada-reabre-sem-prioridade-e-cliente-ve-so-os-seus.md`. O item 9 acima mudou: quando a PM muda ou sai da equipe, os contatos abertos dela passam para a PM nova (`servidor/redistribuir.js`, chamado por `aposMudarPms`). Sem PM nova, ficam sem responsável e os Operadores recebem `contato_sem_pm`. Também nesta data entrou o botão "Ver pastas" em cada cliente da aba, que abre a tela de Meus documentos da empresa (`ve_documentos` no painel), e o convite ficou só do Operador também na ficha.
