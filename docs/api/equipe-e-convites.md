# API: equipe e convites

Parte de `docs/api.md` (índice e convenções gerais).

## Login autônomo e equipe

### GET /equipe/convites

- Perfis: permissão `admin.equipe`. Quem não é o Operador (nem o token da conta) recebe `papeis_convidaveis` vazio.
- Requisição: `curl $BASE/equipe/convites -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  {
    "dados": [{ "id": "…", "email": "joao@exemplo.com", "nome": "João Colaborador", "papel": "Atendente", "papel_rotulo": "Colaborador",
                "cargos": [{ "id": "…", "nome": "Project Manager" }],
                "expira_em": "…", "aceito_em": null, "revogado_em": null, "criado_em": "…", "convidado_por": "Ana Operadora", "situacao": "pendente",
                "email_devolvido_em": null, "email_devolvido_motivo": null }],
    "papeis_convidaveis": [{ "id": "…", "nome": "Atendente", "rotulo": "Colaborador" }]
  }
  ```
  `situacao`: `pendente`, `aceito`, `revogado` ou `vencido`. Só convites de **equipe** (os de cliente estão em `GET /convites-clientes`), até 200, do mais novo para o mais antigo. `papeis_convidaveis` são os papéis que **quem pede** pode convidar: para o Operador e o token da conta, só o Colaborador (`Atendente`); para o Colaborador, a lista vem vazia (veja `docs/permissoes.md`).
  `email_devolvido_em` e `email_devolvido_motivo` (desde 23/12/2026) dizem quando e por que o e-mail do convite voltou: `recusado`, `caixa_cheia` ou `bloqueado`. `null` nos dois quando não houve aviso (veja `POST /webhooks/email` em `docs/api/chamados.md`).
- Erros: `403 sem_permissao`.

### POST /equipe/convites

- Perfis: permissão `admin.equipe` **e** ser o Operador da conta (papel `Dono`) ou o token da conta. O Operador convida só **Colaborador** (papel `Atendente`). Não existem mais Gestor, Supervisor nem papéis criados pela conta (decisão 0022). Ninguém convida um Operador: o papel só muda por transferência.
- Corpo: `email`, `cargo_ids` (lista com pelo menos um id de `GET /cargos`, até 100, sem repetir), `nome` (opcional na API; a tela exige) e `papel_id` (opcional; quem já integrava continua mandando, mas só vale o id do Colaborador. Sem ele, o convite é para Colaborador). A pessoa recebe esses cargos ao aceitar o convite.
- Requisição:
  ```
  curl -X POST $BASE/equipe/convites -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
    -d '{ "email": "joao@exemplo.com", "nome": "João Colaborador", "cargo_ids": ["0b1f0c52-0000-4000-8000-0000000000c1"] }'
  ```
- Resposta `201`:
  ```json
  { "id": "…", "email": "joao@exemplo.com", "nome": "João Colaborador", "expira_em": "2026-12-20T12:00:00.000Z", "criado_em": "…",
    "cargos": [{ "id": "0b1f0c52-0000-4000-8000-0000000000c1", "nome": "Project Manager" }],
    "papel": "Atendente", "papel_rotulo": "Colaborador", "situacao": "pendente",
    "link": "https://<seu-servidor-de-telas>/?convite=<token>", "email_enviado": true }
  ```
- Efeito: o link vale 7 dias e o token é guardado só como hash. **O link aparece só nesta resposta** (guarde-o só se for mandar por outro canal). O e-mail sai na hora pelo provedor do sistema (`EMAIL_PROVEDOR`), em HTML com a versão em texto puro (`compartilhado/emailConvite.js`); com o provedor desligado, `email_enviado` é `false` e quem convidou copia o link. Convites pendentes anteriores para o mesmo e-mail são revogados.
- Domínio: o domínio do e-mail é conferido antes (desde 23/12/2026): erro de digitação conhecido (`gmial.com`, `hotmial.com`...), domínio que não existe ou que não recebe e-mail dão `400 validacao` no campo `email`. A consulta só roda com `EMAIL_PROVEDOR=resend` (o erro de digitação é recusado sempre) e, fora do ar, não impede o convite.
- Erros: `400 validacao` (`email`, `papel_id` com id que não existe; `cargo_ids` ausente, que não é lista de ids, vazio ("Escolha pelo menos um cargo.") ou com cargo que não existe, está inativo ou é de outra conta ("Cargo não encontrado.")), `403 sem_permissao` (quem chama não é o Operador, papel Dono, ou mandou o `papel_id` do Operador: "O papel de Operador não é convidado: ele muda só por transferência."), `409 conflito` (a pessoa já é equipe ativa desta empresa), `409 equipe_em_outra_empresa` (já é equipe ativa de outra empresa).

> Quebra de compatibilidade (17/12/2026): `cargo_ids` passou a ser obrigatório. A tela de Convites (Acessos › Equipe, `Admin.jsx`) já envia `cargo_ids`: o cartão "Novo usuário" mostra as caixas de cargos quando há mais de um na opção escolhida (com um só, ele já vai marcado) e só habilita "Enviar convite" com pelo menos um cargo. O convite do próprio Operador (painel da plataforma) não tem cargo. Decisão: `docs/decisoes/0019-cargos-carteira-e-pm.md`.

- Conflito com convite de cliente (desde 18/12/2026): se o e-mail tem um convite de **cliente sem empresa**, ainda válido, o convite de equipe responde `409 conflito` ("Este e-mail tem um convite de cliente pendente. Revogue esse convite antes."). Os dois bateriam no mesmo índice único. Convite de cliente vencido não conta. Convidar para a equipe revoga só os convites pendentes do e-mail que não têm empresa (os de equipe); o convite de cliente com empresa não é tocado.

### DELETE /equipe/convites/{id}

- Perfis: permissão `admin.equipe`, e a mesma regra de convidar (só o Operador ou o token da conta; o convite é sempre de Colaborador).
- Requisição: `curl -X DELETE $BASE/equipe/convites/<id> -H "Authorization: Bearer $TOKEN"`
- Resposta `204`. O convite fica com `revogado_em` preenchido (não é apagado).
- Erros: `403 sem_permissao`, `404 nao_encontrado` (não existe, de outra conta, de cliente, já aceito ou já revogado).

### POST /equipe/{id}/desvincular

- Perfis: permissão `admin.equipe` e ser o Operador (ou o token da conta). O Operador desvincula os colaboradores. O Colaborador recebe `403`. Ninguém desvincula a si mesmo, e o Operador nunca é desvinculado.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/equipe/<id>/desvincular -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "ativo": false, "chamados_devolvidos": 2, "empresas_sem_pm": [{ "id": "…", "nome": "Empresa Exemplo" }] }`. `chamados_devolvidos` conta os chamados abertos que voltaram para a distribuição; `empresas_sem_pm` lista as empresas ativas que ficaram sem PM e pedem uma nova (aba Clientes). Os dois campos são de 18/12/2026.
- Efeito: o vínculo vira `ativo = false`, o status vira `offline` e a pausa aberta é fechada. A pessoa fica livre para entrar na equipe de outra empresa. Repetir a chamada não dá erro (responde `chamados_devolvidos: 0` e `empresas_sem_pm: []`). Desde 18/12/2026 a saída devolve o que estava aberto com a pessoa: os chamados voltam para a distribuição, os contatos vão para a PM do cliente, a troca de PM entra no histórico da empresa e as boas-vindas da PM nova saem. Veja `docs/api/cargos-e-carteira.md` e a decisão 0027.
- Erros: `403 sem_permissao` (quem chama não é o Operador), `404 nao_encontrado` (id de cliente ou inexistente), `409 dono_protegido`, `409 conflito` (desvincular a si mesmo).

> A confirmar: a desvinculação não tira a pessoa das filas (`fila_membros`). Os chamados abertos dela já são devolvidos (desde 18/12/2026).

### POST /equipe/transferir-dono

- Perfis: só o Operador (papel `Dono`) ou o token da conta.
- Corpo: `usuario_id` (alguém ativo da equipe).
- Requisição: `curl -X POST $BASE/equipe/transferir-dono -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "usuario_id": "3b7e0000-0000-4000-8000-000000000003" }'`
- Resposta `200`: `{ "dono": { "id": "…", "nome": "Bia Operadora" } }`
- Efeito: a pessoa escolhida vira Operador (papel `Dono`). O Operador anterior vira **Colaborador** (papel `Atendente`, perfil `atendente`), com os cargos que já tinha. Se ele não tem cargo de contatos, os contatos abertos no nome dele voltam para a PM do cliente (desde 18/12/2026). Com o token da conta, serve para nomear o primeiro Operador de contas que já existiam sem ninguém no papel. A rota trava as linhas dos papéis Dono e Atendente (`for update`) durante a transferência: duas transferências ao mesmo tempo (por exemplo, clique duplo) entram na fila uma atrás da outra, e a conta não fica com dois Operadores.
- Erros: `400 validacao` (`usuario_id`), `403 sem_permissao` (quem chama não é o Operador), `404 nao_encontrado` (a pessoa não é da equipe ativa), `409 conflito` (já é o Operador), `409 configuracao_incompleta` (a conta não tem os papéis Dono e Atendente).

### GET /convites-clientes

- Perfis: só o Operador (papel `Dono`) ou o token da conta.
- Requisição: `curl $BASE/convites-clientes -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  {
    "empresas": [{ "id": "…", "nome": "Padaria Exemplo", "ativa": true, "cnpj": "11222333000181", "situacao_cadastral": "ATIVA", "situacao": "regular", "clientes": 3 }],
    "convites": [{ "id": "…", "email": "maria@exemplo.com", "nome": "Maria Cliente", "empresa_cliente_id": "…", "empresa": "Padaria Exemplo",
                   "expira_em": "…", "aceito_em": null, "revogado_em": null, "criado_em": "…", "convidado_por": "Ana Operadora", "situacao": "pendente",
                   "email_devolvido_em": "2026-12-23T12:00:05.000Z", "email_devolvido_motivo": "recusado" }]
  }
  ```
  `clientes` conta os clientes ativos da empresa. `situacao` da empresa é `regular`, `irregular` ou `null`; `situacao` do convite é `pendente`, `aceito`, `revogado` ou `vencido`. Até 300 convites, do mais novo para o mais antigo. Só convites de cliente (sem papel). Convite sem empresa e ainda pendente vem com `empresa_cliente_id` e `empresa` nulos; depois do aceite, aponta para a empresa criada. Alimenta a tela Clientes › Acessos de clientes. `email_devolvido_em` e `email_devolvido_motivo` (`recusado`, `caixa_cheia` ou `bloqueado`; desde 23/12/2026) marcam o convite cujo e-mail voltou.
- Erros: `403 sem_permissao`.

### POST /convites-clientes

- Perfis: só o Operador (papel `Dono`) ou o token da conta.
- Corpo: `email`, `nome` (opcional na API; a tela exige) e `empresa_cliente_id` (**opcional desde 18/12/2026**, decisão 0025). Sem a empresa, o link pede o CNPJ no aceite e a empresa cliente nasce ali (veja `POST /auth/convite/aceitar`).
- Requisição (convite pela empresa): `curl -X POST $BASE/convites-clientes -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "empresa_cliente_id": "5c2d0000-0000-4000-8000-000000000005", "email": "maria@exemplo.com", "nome": "Maria Cliente" }'`
- Resposta `201`:
  ```json
  { "id": "…", "email": "maria@exemplo.com", "nome": "Maria Cliente", "empresa_cliente_id": "…", "expira_em": "2026-12-20T12:00:00.000Z", "criado_em": "…",
    "empresa": "Padaria Exemplo", "situacao": "pendente",
    "link": "https://<seu-servidor-de-telas>/?convite=<token>", "email_enviado": true }
  ```
  Requisição sem empresa: `-d '{ "email": "maria@exemplo.com", "nome": "Maria Cliente" }'`. A resposta traz `"empresa_cliente_id": null` e `"empresa": null`.
- Efeito: o link vale 7 dias e o token é guardado só como hash; o link aparece só nesta resposta. O e-mail sai na hora, em HTML e texto puro (`email_enviado`). Um convite pendente anterior do mesmo e-mail para o mesmo destino (a mesma empresa cliente, ou "sem empresa") é revogado. Quem aceita vira cliente **da empresa cliente do convite**, ou da que nasce no aceite, e vê só os chamados que ele abre (mais os que o time abre em nome da empresa). No convite sem empresa, o e-mail avisa para ter o CNPJ da empresa em mãos.
- Bloqueio: com `bloquear_cnpj_irregular` ligado, não convida para empresa cliente com CNPJ irregular na Receita. No convite sem empresa, a conferência é no aceite.
- Domínio: o domínio do e-mail é conferido antes (desde 23/12/2026): erro de digitação conhecido (`gmial.com`, `hotmial.com`...), domínio que não existe ou que não recebe e-mail dão `400 validacao` no campo `email`. A consulta só roda com `EMAIL_PROVEDOR=resend` (o erro de digitação é recusado sempre) e, fora do ar, não impede o convite.
- Erros: `400 validacao` (`email`, ou `empresa_cliente_id` de empresa que não existe nesta conta), `403 sem_permissao`, `409 conflito` (a pessoa já tem acesso por essa empresa), `409 desativado` (empresa cliente inativa), `409 cnpj_irregular`.

### DELETE /convites-clientes/{id}

- Perfis: só o Operador (papel `Dono`) ou o token da conta.
- Requisição: `curl -X DELETE $BASE/convites-clientes/<id> -H "Authorization: Bearer $TOKEN"`
- Resposta `204`. O convite fica com `revogado_em` preenchido. Só revoga convite pendente: quem já aceitou continua com acesso. Serve também para o convite sem empresa.
- Erros: `403 sem_permissao`, `404 nao_encontrado` (não existe, não é convite de cliente, já aceito ou já revogado).

- Convite de equipe pendente (só o que ainda não venceu, desde 18/12/2026): sem empresa, se o e-mail tem um convite de equipe pendente, responde `409 conflito` ("Este e-mail tem um convite de equipe pendente. Revogue esse convite antes."). O inverso funciona: convidar para a equipe revoga os convites pendentes do e-mail.

> Divergência do planejado: o login autônomo original (decisão 0015) tinha o código de acesso de cliente. Ele saiu em 13/12/2026 (decisão 0018). Deixaram de existir `POST /auth/cadastro/empresa`, `POST /auth/cadastro/cliente`, `POST /auth/confirmacao`, `POST /auth/codigo`, `POST /auth/codigo/consultar`, `GET /codigos-clientes`, `POST /codigos-clientes/empresas`, `POST` e `DELETE /empresas-clientes/{id}/codigo`, o resultado `precisa_codigo` e os erros `codigo_invalido` e `cnpj_diferente`. Chamadas a essas rotas respondem `404 nao_encontrado`. A tabela `codigos_clientes` continua no banco como histórico, sem acesso da API.
