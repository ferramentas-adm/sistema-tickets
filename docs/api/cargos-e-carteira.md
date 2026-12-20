# API: cargos e carteira

Parte de `docs/api.md` (índice e convenções gerais).

## Cargos e carteira de clientes

Desde 17/12/2026 (migration `20261217000100_cargos_e_carteira.sql`, código em `servidor/rotas/cargos.js`; decisão `docs/decisoes/0019-cargos-carteira-e-pm.md`). O **cargo** diz o que a pessoa atende e em qual canal ela responde ao cliente (contatos, chamados ou os dois, desde 17/12/2026, decisão `docs/decisoes/0021-quem-responde-contatos-e-chamados.md`); o **papel** diz o que ela pode fazer. A **carteira** diz quais colaboradores atendem cada empresa cliente. O chamado novo chega em quem tem cargo de chamados na carteira do cliente (veja "GET, PUT /admin/distribuicao e POST /admin/distribuicao/executar").

> Atenção: a migration `20261219000100_quem_responde.sql` (colunas `atende_contatos` e `atende_chamados`, cargo Responsável, hoje Encarregado, e regra de quem responde) **foi aplicada na homologação em 17/12/2026**. Os testes dela rodaram só em um Postgres 17 local; na homologação não rodaram. As contas que já existiam continuam sem cargos atribuídos às pessoas.

> Alteração de 17/12/2026 (migration `20261220000100_encarregado.sql`, **aplicada na homologação em 17/12/2026**, por ordem do usuário): o cargo "Responsável" passou a se chamar **Encarregado** e a Auditoria deixou de responder chamados (`atende_chamados` falso). Chamados: só o Encarregado responde e pode ser o responsável. Contatos: Project Manager, Auditoria, TI e Analista de CRM. A palavra "responsável" continua sendo quem cuida de um chamado (`responsavel_id`). O chamado que já está com alguém da Auditoria continua com a pessoa até alguém transferir; ela só não responde mais ao cliente. Quem tinha só o cargo Auditoria deixa de responder chamados: o Operador precisa dar o cargo Encarregado. Os testes dessa migration não rodaram na homologação. > A confirmar: o resultado dos testes pgTAP e de API dessa migration; este documento não registra nenhuma rodada.

> Quebra de compatibilidade (17/12/2026): responder ao cliente, assumir, resolver ou mudar status de chamado sem ter cargo de chamados devolve `403 sem_permissao`. Veja "POST /tickets/{id}/mensagens" e as outras rotas de chamado. Depois da migration, ninguém tem o cargo de chamados (hoje Encarregado): o Operador precisa dar os cargos (`PUT /equipe/{id}/cargos`).

> Atenção: a migration foi aplicada na homologação em 17/12/2026, mas as rotas abaixo foram testadas só em um banco local de teste (na homologação os testes de API não rodaram).

### GET /cargos

- Perfis: todo o time (atendente, gestor e token da conta). Cliente recebe `403`.
- Parâmetros: nenhum.
- Requisição: `curl $BASE/cargos -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  { "dados": [
    { "id": "0b1f0c52-0000-4000-8000-0000000000c1", "nome": "Project Manager", "descricao": null, "ordem": 1, "atende_contatos": true, "atende_chamados": false },
    { "id": "0b1f0c52-0000-4000-8000-0000000000c2", "nome": "Auditoria", "descricao": null, "ordem": 2, "atende_contatos": true, "atende_chamados": false },
    { "id": "0b1f0c52-0000-4000-8000-0000000000c3", "nome": "TI", "descricao": null, "ordem": 3, "atende_contatos": true, "atende_chamados": false },
    { "id": "0b1f0c52-0000-4000-8000-0000000000c4", "nome": "Analista de CRM", "descricao": null, "ordem": 4, "atende_contatos": true, "atende_chamados": false },
    { "id": "0b1f0c52-0000-4000-8000-0000000000c5", "nome": "Encarregado", "descricao": null, "ordem": 5, "atende_contatos": false, "atende_chamados": true }
  ] }
  ```
- Só cargos ativos, por `ordem` e nome. Os cinco cargos são fixos em toda conta (o Encarregado entrou em 17/12/2026 com o nome Responsável e foi renomeado no mesmo dia). `atende_contatos` e `atende_chamados` dizem em qual canal quem tem o cargo responde ao cliente: Project Manager, Auditoria, TI e Analista de CRM só contatos; Encarregado só chamados. Os ids do exemplo são fictícios. **Não existe rota para criar, renomear ou apagar cargo**: `POST /cargos`, `PATCH` e `DELETE /cargos/{id}` respondem `404`.
- Erros: `401`, `403 sem_permissao`.

### PUT /equipe/{id}/cargos

- Perfis: só o Operador (papel `Dono`) ou o token da conta. O Colaborador recebe `403`.
- Parâmetros: `id` na rota, de uma pessoa **da equipe e ativa** da conta.
- Corpo: `cargo_ids`, a lista **inteira** de cargos da pessoa (1 a 100 ids, sem repetir). Troca a lista: remove os que não estão nela e acrescenta os que faltam.
- Requisição:
  ```
  curl -X PUT $BASE/equipe/3b7e0000-0000-4000-8000-000000000003/cargos -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
    -d '{ "cargo_ids": ["0b1f0c52-0000-4000-8000-0000000000c1", "0b1f0c52-0000-4000-8000-0000000000c3"] }'
  ```
- Resposta `200`:
  ```json
  { "id": "3b7e0000-0000-4000-8000-000000000003",
    "cargos": [{ "id": "0b1f0c52-0000-4000-8000-0000000000c1", "nome": "Project Manager" }, { "id": "0b1f0c52-0000-4000-8000-0000000000c3", "nome": "TI" }] }
  ```
- Efeitos de saída (desde 18/12/2026, `servidor/redistribuir.js`): quem perde o direito de atender devolve o que estava aberto no nome dele, na mesma transação. Sem cargo de contatos (e sem ser Operador), os contatos abertos dele voltam para a PM do cliente (`contato_sem_pm` para os Operadores, se a empresa não tem PM). Sem o cargo Encarregado, os chamados abertos voltam para a distribuição (evento `responsavel` com o motivo "Deixou o cargo Encarregado"). Quem deixa de ser PM de uma empresa passa os contatos dela para a PM nova. A ex-PM que continua na carteira sem responder chamados sai da carteira daquela empresa, se outra pessoa já assumiu como PM (para não bater na regra de uma PM por empresa).
- Erros: `400 validacao` (campo `cargo_ids`: não é lista de ids, vazia ("Escolha pelo menos um cargo."), ou com cargo que não existe, está inativo ou é de outra conta), `403 sem_permissao` (quem chama não é o Operador), `404 nao_encontrado` (a pessoa não existe, é de outra conta, é cliente ou está inativa), `409 pm_unica` (desde 18/12/2026: a pessoa ganharia o cargo Project Manager e está na carteira de uma empresa que já tem outra PM; a mensagem diz qual empresa).

### GET /empresas-clientes/{id}/atendentes

- Perfis: permissão `clientes.ver` (e token da conta). Cliente recebe `403`.
- Parâmetros: `id` da empresa cliente, na rota.
- Requisição: `curl $BASE/empresas-clientes/<id>/atendentes -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  { "dados": [{ "id": "…", "nome": "Ana Atendente", "email": "ana@exemplo.com", "cargos": [{ "id": "…", "nome": "Project Manager" }] }] }
  ```
- A carteira da empresa, por nome, com os cargos de cada pessoa. Vazia quando ninguém foi definido.
- Erros: `403 sem_permissao`, `404 nao_encontrado` (empresa inexistente ou de outra conta).

### PUT /empresas-clientes/{id}/atendentes

- Perfis: só o Operador (papel `Dono`) ou o token da conta. O Colaborador recebe `403`.
- Parâmetros: `id` da empresa cliente, na rota.
- Corpo: `usuario_ids`, a lista **inteira** da carteira (0 a 100 ids, sem repetir). Lista vazia limpa a carteira. Só pessoas da equipe e ativas.
- Requisição:
  ```
  curl -X PUT $BASE/empresas-clientes/<id>/atendentes -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
    -d '{ "usuario_ids": ["3b7e0000-0000-4000-8000-000000000003"] }'
  ```
- Resposta `200`: `{ "dados": [ … ] }`, a carteira nova, no mesmo formato do `GET`.
- Erros: `400 validacao` (campo `usuario_ids`: não é lista de ids, ou com pessoa inexistente, de outra conta, cliente ou inativa: "Escolha só pessoas ativas da equipe."), `403 sem_permissao`, `404 nao_encontrado` (empresa), `409 pm_unica` (desde 18/12/2026: a lista deixaria a empresa com duas pessoas que têm o cargo Project Manager e uma delas é nova na carteira; a mensagem é "<empresa> só pode ter uma PM. Troque a PM na aba Clientes."). Para trocar a PM sem mexer no resto da carteira, use `PUT /empresas-clientes/{id}/pm` (`docs/api/clientes-e-cnpj.md`, seção "Aba Clientes").

> Atualização de 18/12/2026 (decisão 0026): cada empresa cliente tem no máximo uma PM. Uma carteira antiga com duas PMs pode diminuir aos poucos (tirar uma PM é aceito); receber outra, não. Qualquer troca de PM por estas duas rotas (ou pelo cargo) grava o histórico da empresa e, na primeira vez que a empresa tem PM e alguém do cliente com acesso, manda as boas-vindas "Sua PM é ..." ao cliente. A regra roda na API (`servidor/pmDaEmpresa.js`); o banco não a confere. A migration `20261224000100_aba_clientes.sql` foi aplicada na homologação em 18/12/2026.

> Atenção: quem sai da equipe (desativado, desvinculado ou que virou cliente) perde os cargos e sai de todas as carteiras, por gatilho no banco, na mesma transação. Desde 18/12/2026 a API também devolve o que estava aberto no nome da pessoa: os contatos vão para a PM do cliente, os chamados voltam para a distribuição, e a troca de PM vai para o histórico da empresa (decisão 0027, `servidor/redistribuir.js`). Isso vale ao desativar (`PATCH /admin/equipe/{id}`), desvincular (`POST /equipe/{id}/desvincular`), anonimizar (`POST /usuarios/{id}/anonimizar`) e sincronizar usuário inativo ou virando cliente (`POST /usuarios/sincronizar`). Quem deixa de ser Operador pela transferência (`POST /equipe/transferir-dono`) devolve os contatos, se não tiver cargo de contatos. Tirar a PM de uma empresa pela carteira também passa os contatos abertos dela para a PM nova.

> Atenção: `POST` e `PATCH /admin/equipe` (pessoa criada ou alterada pela equipe do SSO) não pedem nem definem cargo. Use `PUT /equipe/{id}/cargos`.
