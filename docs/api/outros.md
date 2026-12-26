# API: outros assuntos

Parte de `docs/api.md` (índice e convenções gerais).

## Públicos

### GET /saude

- Perfis: público.
- Parâmetros: nenhum.
- Requisição: `curl $BASE/saude`
- Serve para um monitor externo (ex.: UptimeRobot). Só devolve estados e números agregados, nada de dados de conta.
- Resposta `200` (tudo bem):
  ```json
  { "status": "ok", "versao": "v1", "banco": true,
    "job_sla": { "ok": true, "ultima_execucao": "2026-12-01T12:00:00+00:00" },
    "emails": { "atrasados": 0, "falhas_24h": 0 } }
  ```
- Resposta `503` (degradado): mesmo formato, com `"status": "degradado"`. Acontece quando o job `tickets-processar-sla` não roda há mais de 3 minutos ou a última execução falhou. Se o banco não responde, o corpo é só `{ "status": "degradado", "versao": "v1", "banco": false }`.
- `emails.atrasados`: e-mails pendentes há mais de 15 minutos (inclui o caso de provedor `desligado`). `emails.falhas_24h`: e-mails que viraram `falhou` nas últimas 24 horas. Esses dois números não mudam o status; só o job de SLA e o banco mudam.
- Erros: `404`, `503`.

> Divergência do planejado: o `/saude` só devolvia `ok`. Agora confere o banco e o job de SLA (escopo, seção 12).

> A confirmar: o monitor externo ainda não está configurado.

## Painel da plataforma

O painel é do **gestor do produto** (hoje, o Grupo Silva). Ele cadastra as empresas assinantes e convida o Operador de cada uma. Decisão em `docs/decisoes/0018-cadastro-interno-sem-administrador.md`. Código em `servidor/rotas/plataforma.js` e, para a sessão, `servidor/auth.js`.

- **Sessão da plataforma.** O gestor entra em `POST /auth/login` com `tipo: "empresa"` e recebe a sessão sem conta (veja "Autenticação", item 3). Todas as rotas desta seção ficam fora da autenticação padrão da lista de rotas e conferem a sessão da plataforma dentro de cada rota. Sessão de usuário, token da conta e token de identidade respondem `401 nao_autenticado`.
- **Quem é gestor do produto.** A tabela `tickets.gestores_produto` (sem `conta_id`). A API **não tem** rota para criar gestor. O único jeito é o script `scripts/criar-gestor.mjs` (`docs/como-rodar.md`).
- **E-mail.** O convite do Operador sai pelo provedor do sistema (`EMAIL_PROVEDOR`), com o remetente `ClivDesk`.

### GET /plataforma/sessao

- Perfis: sessão da plataforma.
- Requisição: `curl $BASE/plataforma/sessao -H "Authorization: Bearer $TOKEN_PLATAFORMA"`
- Resposta `200`: `{ "gestor": { "id": "…", "nome": "Gestor Exemplo", "email": "gestor@exemplo.com" } }`
- Erros: `401 nao_autenticado` (sessão ausente, vencida, de outro tipo, ou gestor desativado).

### POST /plataforma/renovar

- Perfis: sessão da plataforma.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/plataforma/renovar -H "Authorization: Bearer $TOKEN_PLATAFORMA"`
- Resposta `200`: `{ "token_sessao": "…", "expira_em": "…", "plataforma": true, "usuario": { "id": "…", "nome": "Gestor Exemplo", "email": "gestor@exemplo.com", "perfil": "plataforma", "empresa_cliente_id": null } }`. Vale mais 60 minutos. Só funciona até 12 horas depois do login.
- Erros: `401 nao_autenticado` (também sessão encerrada ou 12 horas depois do login).

### POST /plataforma/sair

- Perfis: sessão da plataforma.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/plataforma/sair -H "Authorization: Bearer $TOKEN_PLATAFORMA"`
- Resposta `200`: `{ "ok": true }`
- Efeito: este token e os renovados dele param de valer. Precisa da migration `20261230000100`.
- Erros: `401 nao_autenticado`.

### GET /plataforma/contas

- Perfis: sessão da plataforma.
- Requisição: `curl $BASE/plataforma/contas -H "Authorization: Bearer $TOKEN_PLATAFORMA"`
- Resposta `200`:
  ```json
  { "dados": [{
      "id": "…", "nome": "Empresa Exemplo", "slug": "empresa-exemplo-a1b2c3", "ativa": true, "criado_em": "…",
      "cnpj": "11222333000181", "razao_social": "EMPRESA EXEMPLO 11222333 LTDA", "situacao_cadastral": "ATIVA", "situacao": "regular", "nicho": "Suporte de TI",
      "dono_nome": null, "dono_email": null,
      "convite_email": "ana@exemplo.com", "convite_expira_em": "…", "convite_vencido": false,
      "equipe": 0, "clientes": 0 }] }
  ```
  - `dono_nome` e `dono_email`: o Operador que já aceitou o convite (`null` enquanto ninguém aceitou).
  - `convite_email`, `convite_expira_em` e `convite_vencido`: o último convite de Operador ainda pendente (`null` quando não há convite pendente).
  - `equipe` e `clientes`: quantos usuários ativos de equipe e de cliente a empresa tem.
  - `situacao`: `regular`, `irregular` ou `null`.
  - Todas as empresas, da mais nova para a mais antiga, sem paginação.
- Erros: `401 nao_autenticado`.

### GET /plataforma/contas/{id}

- Perfis: sessão da plataforma.
- Parâmetros: `id` (UUID da empresa), no caminho.
- Requisição: `curl $BASE/plataforma/contas/<id> -H "Authorization: Bearer $TOKEN_PLATAFORMA"`
- Resposta `200`: a ficha da empresa assinante, só leitura.
  ```json
  {
    "id": "…", "nome": "Empresa Exemplo", "slug": "empresa-exemplo-a1b2c3", "ativa": true, "criado_em": "…", "nicho": "Suporte de TI",
    "cnpj": "11222333000181", "razao_social": "EMPRESA EXEMPLO 11222333 LTDA", "nome_fantasia": "Exemplo 1122",
    "situacao_cadastral": "ATIVA", "situacao_em": "2015-03-10", "cnae_principal": "…", "porte": "…", "capital_social": 50000,
    "natureza_juridica": "…", "endereco": { }, "telefone_receita": null, "email_receita": null, "dados_receita_em": "…",
    "responsavel_nome": "Ana Exemplo", "responsavel_email": "ana@exemplo.com", "responsavel_telefone": null,
    "situacao": "regular",
    "operador": { "nome": "Ana Operadora", "email": "ana@exemplo.com" },
    "convite": null,
    "equipe": 2, "clientes": 5, "empresas_clientes": 3
  }
  ```
  - `operador`: quem já aceitou o convite de Operador, ou `null`.
  - `convite`: o convite de Operador ainda pendente, `{ "email", "expira_em", "vencido" }`, ou `null`.
  - `equipe` e `clientes`: usuários ativos de equipe e de cliente. `empresas_clientes`: empresas clientes ativas.
- Erros: `401 nao_autenticado`, `404 nao_encontrado` (a empresa não existe).

### POST /plataforma/contas

- Perfis: sessão da plataforma.
- Corpo: `cnpj` (obrigatório), `dono_nome` (2 a 200 caracteres) e `dono_email` (obrigatórios: o Operador). Opcionais: `nome` (2 a 120; sem ele vale a razão social da Receita), `nicho` (até 200; sem ele vale a atividade principal da Receita) e o contato da empresa (`responsavel_nome`, `responsavel_email`, `responsavel_telefone`).
- Requisição:
  ```
  curl -X POST $BASE/plataforma/contas -H "Authorization: Bearer $TOKEN_PLATAFORMA" -H "Content-Type: application/json" \
    -d '{ "cnpj": "11.222.333/0001-81", "dono_nome": "Ana Operadora", "dono_email": "ana@exemplo.com" }'
  ```
- Resposta `201`:
  ```json
  {
    "conta": { "id": "…", "nome": "EMPRESA EXEMPLO 11222333 LTDA", "cnpj": "11222333000181", "situacao_cadastral": "ATIVA", "dados_receita": true },
    "convite": { "email": "ana@exemplo.com", "nome": "Ana Operadora", "expira_em": "2026-12-20T12:00:00.000Z" },
    "link": "https://<seu-servidor-de-telas>/?convite=<token>", "email_enviado": true, "aviso": null
  }
  ```
- Efeito, numa transação só (a empresa nunca fica sem o convite do Operador): cria a empresa com a **configuração padrão** (as três filas Básico, Intermediário e Avançado; SLA de 24, 48 e 72 horas úteis com alerta em 80%; horário comercial de segunda a sexta, das 9h às 18h; feriados nacionais; as categorias "Dúvida de uso" e "Outros"; os dois papéis, Dono e Atendente) e grava o convite do Operador (papel `Dono`, 7 dias, só o hash). Depois envia o e-mail. O link volta só nesta resposta. A empresa guarda qual gestor do produto a cadastrou (`contas.criada_por_gestor_id`).
- A Receita: consulta o CNPJ (com cache) e grava os dados da lista fixa. Receita fora do ar, ou CNPJ que ela ainda não conhece (empresa recém-aberta), não impede o cadastro **se o `nome` vier no corpo**: a empresa nasce só com o CNPJ e o nome, `dados_receita` é `false` e a rotina de preenchimento completa depois. Sem `nome` e sem dados da Receita, a resposta é `502 servico_cnpj`.
- CNPJ irregular só gera `aviso` ("A Receita mostra o CNPJ como baixada."), nunca bloqueia o cadastro da empresa assinante.
- O slug da empresa vem do nome mais um sufixo aleatório. Duas empresas assinantes não repetem o CNPJ (`409 cnpj_ja_cadastrado`); duas criações ao mesmo tempo com o mesmo CNPJ não passam as duas.
- Domínio do `dono_email`: o domínio do e-mail é conferido antes (desde 23/12/2026): erro de digitação conhecido (`gmial.com`, `hotmial.com`...), domínio que não existe ou que não recebe e-mail dão `400 validacao` com `campo: "dono_email"`. A consulta só roda com `EMAIL_PROVEDOR=resend` (o erro de digitação é recusado sempre) e, fora do ar, não impede o convite. A devolução posterior do e-mail do Operador não é marcada no convite.
- Erros: `400 validacao` (primeiro campo inválido, com `campo`: `cnpj`, `nome`, `dono_nome`, `dono_email` ou `responsavel_*`), `401 nao_autenticado`, `409 cnpj_ja_cadastrado`, `409 equipe_em_outra_empresa` (`campo: "dono_email"`: o e-mail já é equipe ativa de outra empresa), `502 servico_cnpj` (campo `nome`).

### POST /plataforma/contas/{id}/convite-dono

- Perfis: sessão da plataforma.
- Corpo (opcional): `email` e `nome`. Sem `email`, usa o do último convite de Operador da empresa.
- Requisição: `curl -X POST $BASE/plataforma/contas/<id>/convite-dono -H "Authorization: Bearer $TOKEN_PLATAFORMA" -H "Content-Type: application/json" -d '{ "email": "ana@exemplo.com" }'`
- Resposta `201`: `{ "convite": { "email": "ana@exemplo.com", "nome": "Ana Operadora", "expira_em": "…" }, "link": "https://<seu-servidor-de-telas>/?convite=<token>", "email_enviado": true }`
- Efeito: o convite anterior do Operador deixa de valer (o link antigo responde `convite_invalido`) e sai um novo, de 7 dias. Serve para convite vencido, e-mail errado ou e-mail perdido.
- Domínio: quando o corpo traz `email`, o domínio do e-mail é conferido antes (desde 23/12/2026): erro de digitação conhecido (`gmial.com`, `hotmial.com`...), domínio que não existe ou que não recebe e-mail dão `400 validacao` no campo `email`. A consulta só roda com `EMAIL_PROVEDOR=resend` (o erro de digitação é recusado sempre) e, fora do ar, não impede o convite.
- Erros: `400 validacao` (`email` inválido, ou sem e-mail e sem convite anterior), `401 nao_autenticado`, `404 nao_encontrado` (a empresa não existe), `409 conflito` (a empresa já tem Operador ativo: ele entra pelo login normal), `409 equipe_em_outra_empresa` (`campo: "email"`).

## Contatos

Desde 18/12/2026 o servidor tem estas rotas (`servidor/rotas/contatos.js`, registradas em `servidor/index.js`). As regras puras ficam em `compartilhado/contatos.js` e `compartilhado/anexosContato.js`; o banco, na migration `20261222000100_contatos.sql` (veja `docs/modelo-de-dados.md`, seção "Contatos"). A demonstração tem as mesmas rotas em memória (`web/src/demo/rotasContatos.js`): ao mudar uma, confira a outra. O back-end antigo de Contatos está guardado na branch `guardado/contatos-pm` e não foi usado. Decisões: `docs/decisoes/0021-quem-responde-contatos-e-chamados.md` e `docs/decisoes/0023-atendimento-de-contatos.md` (quem responde, transfere e abre contato; anexos). Desenho: `docs/designs/contatos-atendimento.md`.

> Atenção: a migration `20261222000100_contatos.sql` **foi aplicada na homologação em 18/12/2026**, por ordem do usuário. Produção não existe. Os testes de integração (`tests/api/contatos.test.mjs`) e o pgTAP (`13_contatos.test.sql`) estão escritos; este documento não registra rodada deles. > A confirmar: o resultado.

Contato é a conversa leve do dia a dia entre o cliente e o time; o chamado é o suporte com nível e prazo. Na API as mensagens se chamam `tramites`; nas telas, "mensagens". O assunto não muda quem atende: define a prioridade (a ordem da lista de assuntos) e serve de filtro. O contato continua com a prioridade do assunto; o chamado, não (desde 18/12/2026).

**A conversa é gravada na hora**, a cada mensagem, e nunca muda. Encerrar só troca a situação: a conversa inteira continua no banco e a API não apaga contato, mensagem nem arquivo. A única coluna de mensagem que muda é `avisado_email`, gravada depois do envio do e-mail.

Regras de quem pode o quê (o servidor confere, e o banco confere de novo nos gatilhos):

- **Cliente**: só vê e escreve nos contatos dele. Contato de outro cliente responde `404`, nunca revela que existe. Cliente só abre contato com ele mesmo.
- **Time**: vê a lista inteira da conta (a lista não filtra por carteira). Quem pode responder está em "Time responde".
- **Token da conta**: tratado como Operador (`c.sistema`). As mensagens dele ficam sem autor e aparecem como "Equipe".
- **Entrega**: o contato do cliente chega na **PM da carteira do cliente** (`tickets.entregar_contatos`, no banco, na mesma transação da criação). Com duas PMs, vai para a que tem menos contatos abertos; no empate, vale a ordem em que entraram na carteira. Cliente sem PM: o contato fica sem responsável, o objeto traz `sem_pm: true` e todos os Operadores recebem o aviso `contato_sem_pm`. Quando uma PM entra na carteira do cliente (`carteira_clientes`) ou quando uma pessoa da carteira ganha o cargo Project Manager, gatilhos do banco entregam os contatos que esperavam, com o aviso "<Nome curto> entrou na conversa" e a notificação `contato_atribuido`. Se a PM sai da equipe, os contatos abertos dela voltam para a PM do cliente do mesmo jeito.
- **Cuida do cliente**: a PM da carteira do cliente e o **Operador** (em qualquer cliente, mesmo sem cargo de contatos). Eles respondem, transferem, encerram e abrem contato novo. Desde 18/12/2026 (decisão `docs/decisoes/0023-atendimento-de-contatos.md`, que altera a parte de contatos da 0021: antes só a PM transferia e o Operador não).
- **Time responde**: quem cuida do cliente (acima) ou quem tem cargo de contatos (`responde.contatos` em `GET /me`) **e** recebeu o atendimento por transferência (é o responsável atual). Quem não cuida do cliente e não é o responsável recebe `403 sem_permissao`, com a mensagem certa: sem cargo de contatos, "Seu cargo não responde contatos."; contato sem responsável por falta de PM na carteira, "Este cliente ainda não tem PM: o Operador responde ou põe uma na carteira dele."; nos outros casos, "A resposta é liberada quando a PM do cliente ou o Operador transferir o atendimento para você." A PM do cliente continua respondendo depois de transferir.
- **Responder não muda o responsável.** Só a transferência (`PATCH /contatos/{id}`) troca quem é o responsável.
- **Transfere**: a PM do cliente do contato e o Operador. Outra PM (de outro cliente) e o próprio responsável, quando não cuidam do cliente, recebem `403` ("Só a PM do cliente ou o Operador transfere este atendimento.").
- **Abre contato novo**: a PM do cliente (só para os clientes da carteira dela) e o Operador (qualquer cliente). Os outros, mesmo com cargo de contatos, recebem `403` ("Só a PM do cliente ou o Operador abre um contato com ele."); sem cargo e sem ser o Operador: "Seu cargo não responde contatos.".
- **Encerrar** (nas telas "Encerrar atendimento"): só o time que pode responder; o cliente recebe `403` ("Só a equipe encerra atendimentos."). **Reabrir não existe mais** (desde 18/12/2026, decisão 0027): quem quer continuar abre um novo contato. As rotas e o valor `resolvido` do `status` não mudaram de nome; nas telas a situação é "Encerrado".
- **Administra** a lista de assuntos: só o Operador (e o token da conta). Os outros recebem `403` ("Só o Operador edita os assuntos."). Antes do servidor, o contrato dizia "quem tem alguma permissão de administração"; como só o Operador tem as chaves `admin.*`, o efeito é o mesmo, mas a conferência é pelo papel.

> Atenção: quem recebe uma transferência precisa ter cargo de contatos (`GET /contatos/responsaveis`). O Operador sem cargo não aparece na lista, então não recebe transferência (`400 validacao` em `responsavel_id`); ele só fica com o contato que abre, ou o que a entrega lhe der pelo banco.

Objeto contato: `{ "id", "numero", "origem" ("cliente" ou "time"), "status", "assunto": { "id", "nome", "prioridade", "ordem" }, "cliente": { "id", "nome", "email", "empresa" }, "responsavel": { "id", "nome" } ou null, "mensagem" (a primeira), "tramites_qtd", "criado_em", "resolvido_em", "ultimo_tramite_em", "respondido" (alguém do time já escreveu), "pode_responder", "pode_designar", "sem_pm", "pms" }`. `status`: `novo` (o cliente abriu e ninguém do time escreveu), `aguardando_time`, `aguardando_cliente` ou `resolvido` (nas telas, "Encerrado"). `prioridade` do assunto: `urgente`, `alta`, `normal` ou `baixa`. `mensagem` é o texto da primeira mensagem; se ela só tem arquivo, é o nome do primeiro arquivo; sem mensagem, `null`. `pode_designar` é verdadeiro para a PM do cliente do contato e para o Operador. `pode_responder` é verdadeiro para o cliente do contato, para quem cuida do cliente (PM e Operador) e para o responsável atual que tem cargo de contatos. `sem_pm` é verdadeiro quando o contato está sem responsável porque o cliente não tem PM na carteira. `pms` (**só para o time**; o cliente não recebe o campo) lista as PMs da carteira do cliente: `[{ "id", "nome" }]`, vazia quando o cliente não tem PM. Para o cliente, `assunto` traz só `id` e `nome` (sem prioridade nem ordem).

| Método e rota | Perfis | O que faz |
| --- | --- | --- |
| `GET /contatos/assuntos` | Cliente e time | Assuntos ativos, por `ordem`: `{ "dados": [{ "id", "nome", "prioridade", "pede_briefing", "ordem", "ativo" }] }`. O cliente recebe só `id`, `nome` e `pede_briefing`. Com `incluir_inativos=true`, só o Operador vê os desativados (para os outros o parâmetro é ignorado) |
| `POST /contatos/assuntos` | Operador | Cria assunto no fim da lista. Corpo: `nome` (3 a 60 caracteres, sem repetir, sem diferenciar maiúsculas), `prioridade` (padrão `normal`), `pede_briefing` (padrão `false`). `201` com o assunto |
| `PATCH /contatos/assuntos/{id}` | Operador | Muda `nome`, `prioridade`, `pede_briefing` ou `ativo`. Assunto não se apaga: desativa-se. O reativado vai para o fim da lista. Corpo vazio: `400 validacao` ("Envie o que deve mudar."). Desativar o único ativo: `409 conflito` ("Deixe pelo menos um assunto ativo: sem assunto, o cliente não abre contato.") |
| `PUT /contatos/assuntos/ordem` | Operador | Corpo: `ids`, **todos** os assuntos ativos, uma vez cada, na nova ordem. A ordem é a prioridade. Resposta `{ "dados": [<assunto>] }` |
| `GET /contatos` | Cliente (só os dele) e time | Lista `{ "dados": [<contato>], "pagina", "por_pagina", "total" }`. Filtros: `situacao` (`abertos`, padrão, `resolvidos` ou `todos`), `busca` (até 100 caracteres, procura no número com `#`, nome do cliente, empresa e assunto), `assunto_id`, `origem` (`cliente` ou `time`), `responsavel_id` (um id ou `sem`). `ordenar`: `numero`, `nome`, `assunto`, `prioridade`, `criado_em`, `ultimo_tramite_em` ou `responsavel`, com `-` na frente para decrescente (padrão `-criado_em`). Sem responsável fica por último nas duas direções. Páginas: `pagina` (padrão 1) e `por_pagina` (padrão 25, máximo 100); as telas pedem 50 |
| `GET /contatos/resumo` | Time | `{ "em_aberto", "aguardando_time", "resolvidos_30d", "tempo_medio_resolucao_h" }`. `aguardando_time` conta `novo` e `aguardando_time`. A média, em horas inteiras, é `null` sem resolvidos nos últimos 30 dias. O cliente recebe `403` |
| `GET /contatos/responsaveis` | Time | `{ "dados": [{ "id", "nome", "cargos": ["TI"] }] }`: quem tem cargo de contatos, ativo, com os nomes dos cargos que atendem contatos, por nome |
| `GET /contatos/clientes` | Time | `{ "dados": [{ "id", "nome", "email", "empresa" }] }`: **só** os clientes ativos, de empresa ativa, com quem a pessoa pode abrir contato: os da carteira dela, se é PM, ou todos, se é o Operador. Quem não é PM nem Operador recebe lista vazia |
| `POST /contatos` | Cliente e time | Abre o contato (veja abaixo). `201` |
| `GET /contatos/{id}` | Cliente (só o dele) e time | `{ "contato": <contato>, "tramites": [...] }`, da mais antiga para a mais nova. **Abrir marca como lidos** os avisos do sino deste contato para quem abriu |
| `GET /contatos/{id}/anexos/{anexo_id}` | Cliente (só o dele) e time | `{ "url", "expira_em", "nome_arquivo" }`. O link é assinado e vale 5 minutos. Arquivo que não é do contato: `404` |
| `PATCH /contatos/{id}` | A PM do cliente do contato e o Operador | Corpo: `responsavel_id` (obrigatório, alguém de `GET /contatos/responsaveis`). Vazio ou `null`: `400 validacao` no campo `responsavel_id` ("Escolha quem fica com o atendimento."); pessoa sem cargo de contatos: `400 validacao` ("Escolha alguém da equipe que responde contatos."). Grava o aviso de sistema "transferiu" (ou "entrou", se o contato estava sem responsável) e a notificação `contato_atribuido` para quem recebe. Quem recebe passa a poder responder. Transferir para quem já é o responsável não grava nada. Os outros perfis recebem `403`. `409 transicao_invalida` se o contato está encerrado ("Atendimento encerrado. Reabra para transferir.") |
| `POST /contatos/{id}/tramites` | Cliente (o dele) e time que pode responder (veja as regras acima) | Corpo JSON: `corpo` (até 20.000 caracteres; obrigatório se não houver arquivo) e, só do time, `resolver` (`true` envia e encerra). Ou `multipart/form-data`, com os mesmos campos e até 5 campos `arquivo` (veja "Anexos da mensagem" abaixo). Senhas e chaves são mascaradas (a resposta traz `aviso`). Não muda o responsável. `201` com o objeto contato. `409 transicao_invalida` se o contato está encerrado (cliente: "Atendimento encerrado. Abra um novo contato para continuar."; time: "Atendimento encerrado. Reabra para continuar a conversa.") |
| `POST /contatos/{id}/resolver` | Time que pode responder | Encerra o atendimento (`status` `resolvido`, `resolvido_em` preenchido), grava o aviso "Atendimento encerrado" e avisa o cliente (`contato_resolvido`). `409 transicao_invalida` se já está encerrado ("O atendimento já está encerrado."). O cliente recebe `403` |
| `POST /contatos/{id}/reabrir` | Qualquer perfil que enxergue o contato | Rota mantida só para quem já integrou: responde sempre `409 reabertura_desativada` ("Um atendimento encerrado não reabre. Abra um novo contato."). Não grava nada. `404` se o contato não é do perfil. Antes de 18/12/2026 reabria o atendimento |

Abrir o contato (`POST /contatos`, JSON ou `multipart/form-data`):

- **Cliente**: `assunto_id` (assunto ativo). Se o assunto `pede_briefing`, `briefing` (mínimo de 10 caracteres, até 20.000) vira a primeira mensagem e podem vir `arquivo` (até 5; regras em "Anexos da mensagem"). O briefing continua obrigatório mesmo com arquivo. Se o assunto não pede briefing, o contato nasce sem mensagem e o texto e os arquivos enviados são ignorados. Status inicial: `novo`. O contato chega na PM do cliente (veja "Entrega").
- **Time** (só a PM do cliente e o Operador): `cliente_id` (da carteira da PM; qualquer um para o Operador), `assunto_id`, `mensagem` (obrigatória, mínimo de 10 caracteres, até 20.000), `responsavel_id` (opcional; o padrão é quem abre, e quem abre pode escolher outra pessoa da equipe que responde contatos, que já passa a poder responder), `avisar_email` (padrão `true`; só `false` desliga) e, se vier `multipart/form-data`, até 5 `arquivo`. Status inicial: `aguardando_cliente`. O cliente recebe o aviso `contato_mensagem_time` e, se `avisar_email` e o e-mail estiver ligado, um e-mail (veja "Avisos"). Quem não é a PM do cliente nem o Operador recebe `403` (veja "Abre contato novo").
- Resposta `201`: o objeto contato (com `aviso` se algum segredo foi mascarado).
- Erros de validação: `400 validacao` com `campo` `cliente_id` ("Escolha o cliente."; pessoa que não é cliente ativo de empresa ativa), `assunto_id` ("Escolha o assunto."), `briefing` ou `mensagem` ("Escreva o briefing / a mensagem (mínimo de 10 caracteres)."), `responsavel_id` e `arquivo`.

Anexos da mensagem (`POST /contatos/{id}/tramites` e `POST /contatos`, em `multipart/form-data`; regra única em `compartilhado/anexosContato.js`, usada pela tela, pelo servidor e pela demonstração):

- Campo `arquivo`, repetido, **até 5** por mensagem. Campo em branco (sem nome de arquivo) não conta. Mais de 5: `400 validacao` no campo `arquivo` ("Envie até 5 arquivos por mensagem.").
- Até **10 MB** cada. Se a conta aceita menos (`tamanho_max_anexo_mb`; padrão 20), vale o menor; nunca passa de 10 MB. Maior: `413 anexo_grande_demais` ("<nome> passa do limite de <N> MB.").
- Extensões aceitas: `png`, `jpg`, `jpeg`, `gif`, `webp`, `pdf`, `doc`, `docx`, `xls`, `xlsx`, `csv` e `txt`. Outra: `400 validacao` ("<nome> não é aceito. Envie imagem, PDF, Word, Excel, CSV e texto."). Arquivo vazio: `400 validacao` ("<nome> está vazio."). O tipo gravado sai da extensão, não do que o navegador declara.
- O servidor confere também o **conteúdo** (`conteudoConfere`, `compartilhado/arquivos.js`): se não bate com a extensão, `400 validacao` no campo `arquivo` ("O conteúdo de <nome> não confere com o tipo do arquivo ou não é aceito."). SVG, HTML e executáveis continuam fora da lista.
- A mensagem pode ser **só o arquivo**: em `POST /contatos/{id}/tramites`, `corpo` pode vir vazio se houver arquivo. Sem texto e sem arquivo: `400 validacao` no campo `corpo` ("Escreva a mensagem ou anexe um arquivo."). Na lista, a coluna `mensagem` de um contato que começou só com arquivo mostra o nome do primeiro arquivo.
- Confere todos antes de subir o primeiro. Os arquivos vão para o bucket privado `contatos-anexos` **antes** da transação que grava a mensagem; se a gravação falhar, o servidor os apaga do bucket. Quem não pode responder não grava arquivo nenhum.
- Storage fora do ar ou sem configuração: `502 erro_storage` (envio e link) ou `500 configuracao_ausente`.
- Cada anexo volta no trâmite como `{ "id", "nome_arquivo", "tamanho_bytes", "tipo_mime" }`. O endereço sai por `GET /contatos/{id}/anexos/{anexo_id}`.

Trâmite de mensagem: `{ "id", "tipo": "mensagem", "lado" ("cliente" ou "time"), "autor_id", "autor_nome", "corpo", "anexos": [{ "id", "nome_arquivo", "tamanho_bytes", "tipo_mime" }], "avisado_email", "criado_em" }`. `autor_nome` é "Equipe" quando a mensagem veio do token da conta. Aviso de sistema: `{ "id", "tipo": "sistema", "evento", "lado": null, "autor_id": null, "autor_nome": null, "corpo", "criado_em" }`, com `evento` `entrou` ("<Nome curto> entrou na conversa"), `transferiu` ("<Quem> transferiu o atendimento de <A> para <B>"), `resolvido` ("Atendimento encerrado") ou `reaberto` ("Atendimento reaberto"; só nos contatos reabertos antes de 18/12/2026, que ainda mostram o aviso no histórico). O texto do aviso é montado na leitura (`textoDoAviso`), com o nome curto ("Felipe S."). (O aviso `saiu` deixou de ser gerado em 17/12/2026, porque o contato não fica mais sem responsável por escolha.)

Situação depois de cada mensagem: do time, `aguardando_cliente`; do cliente, `aguardando_time` (enquanto ninguém do time respondeu, o contato continua `novo`).

Avisos (sino e e-mail):

- **Sino** (`GET /notificacoes`, tipos `contato_*`): `contato_atribuido` (quem recebe o atendimento), `contato_mensagem_cliente` (o responsável, ou todos os Operadores se não há responsável), `contato_mensagem_time` (o cliente), `contato_sem_pm` (os Operadores, quando o contato do cliente chega e a empresa não tem PM), `contato_resolvido` e `contato_reaberto` (este não é mais gravado desde 18/12/2026; fica o dos avisos antigos). Quem fez a ação não é avisado. Enquanto a pessoa não leu um aviso do mesmo tipo no mesmo contato, não entra outro. Abrir o contato (`GET /contatos/{id}`) marca os avisos dele como lidos. Estes avisos **não** entram na fila de e-mails (não têm chamado).
- **E-mail ao cliente**: só quando o time escreve ou abre o contato, o contato tem `avisar_email`, o cliente está ativo e não tinha aviso por ler. Sai na hora, fora da fila, pelo provedor configurado (`EMAIL_PROVEDOR`); com o envio desligado nada é enviado e nada se acumula. O assunto é `<nome da conta>: <assunto do contato>` e o texto leva o link `<URL das telas>/entrar` para abrir Contatos. A mensagem já está gravada: se o e-mail falhar, nada se desfaz (o erro vai para o log). `avisado_email` do trâmite vira `true` quando sai. Não há resposta por e-mail em Contatos.

Exemplo: a PM do cliente responde com um arquivo (`POST /contatos/5b1e6a40-0000-4000-8000-0000000000c7/tramites`, `multipart/form-data`; dados fictícios):

```
corpo=Segue o relatório que combinamos.
arquivo=relatorio-mensal.pdf
```

```json
{
  "id": "5b1e6a40-0000-4000-8000-0000000000c7", "numero": 7, "origem": "cliente", "status": "aguardando_cliente",
  "assunto": { "id": "5b1e6a40-0000-4000-8000-0000000000a2", "nome": "Resultados e relatórios", "prioridade": "alta", "ordem": 2 },
  "cliente": { "id": "5b1e6a40-0000-4000-8000-0000000000b4", "nome": "Elisa Prado", "email": "elisa@example.com", "empresa": "Alfa Seguros" },
  "responsavel": { "id": "5b1e6a40-0000-4000-8000-0000000000e1", "nome": "Juliana Souza" },
  "mensagem": "Gostaria de entender a queda de agendamentos na última semana.", "tramites_qtd": 4,
  "criado_em": "2026-12-18T14:00:00.000Z", "resolvido_em": null, "ultimo_tramite_em": "2026-12-18T14:20:00.000Z", "respondido": true,
  "pode_responder": true, "pode_designar": true, "sem_pm": false,
  "pms": [{ "id": "5b1e6a40-0000-4000-8000-0000000000e1", "nome": "Juliana Souza" }]
}
```

Exemplo: transferir (`PATCH /contatos/5b1e6a40-0000-4000-8000-0000000000c7`, corpo `{ "responsavel_id": "5b1e6a40-0000-4000-8000-0000000000e2" }`) devolve o mesmo objeto, já com o novo `responsavel` e o aviso "transferiu" na conversa. Quem não é a PM do cliente nem o Operador recebe `403`:

```json
{ "erro": { "codigo": "sem_permissao", "mensagem": "Só a PM do cliente ou o Operador transfere este atendimento." } }
```

Erros (todos do mesmo formato da API): `400 validacao` (com `campo`: `nome`, `prioridade`, `pede_briefing`, `ativo`, `ids`, `ordenar`, `situacao`, `origem`, `assunto_id`, `responsavel_id`, `cliente_id`, `briefing`, `mensagem`, `corpo`, `arquivo`), `403 sem_permissao`, `404 nao_encontrado` (contato, assunto ou arquivo; também o contato de outro cliente), `409 conflito` (nome de assunto repetido: "Já existe um assunto com este nome."; desativar o único assunto ativo), `409 transicao_invalida`, `413 anexo_grande_demais`, `500 configuracao_ausente` e `502 erro_storage`. Não há código de erro novo em 18/12/2026.

> Divergência do planejado: o contrato de 18/12/2026 (escrito a partir da demonstração) dizia que a PM entrava no contato "na próxima leitura" e que "quem administra" editava os assuntos. No servidor, a entrega é feita pelo banco na hora (gatilhos) e só o Operador edita os assuntos.

> A confirmar: o servidor ainda não tem retenção para `contato_tramites` e `contato_anexos`, e um arquivo pode ficar órfão no bucket `contatos-anexos` se o servidor cair entre o envio e a gravação. O e-mail "avisado" só existe do time para o cliente.

> Divergência do planejado: o texto de 16/12/2026 dizia que Contatos seria substituído pelo chamado em trâmites. Não vale mais (17/12/2026): contato e chamado são dois canais, cada um com os seus responsáveis (decisão 0021).

## Notificações

A API lista as notificações da plataforma. Parte dos tipos também vai por e-mail, enviado em segundo plano (veja `docs/arquitetura.md`, seção E-mails).

### GET /notificacoes

- Perfis: cliente, atendente, gestor. Token da conta: `403`.
- Parâmetros: `lida` (`true` ou `false`), `pagina`, `por_pagina`. Mais recentes primeiro.
- Requisição: `curl "$BASE/notificacoes?lida=false" -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  { "dados": [{ "id": "…", "tipo": "mensagem_publica", "lida": false, "ticket_id": "…", "ticket_numero": 12, "ticket_assunto": "Não consigo ver o relatório",
                "texto": null, "empresa_cliente_id": null, "empresa_nome": null, "contato_id": null, "contato_numero": null, "contato_assunto": null, "criado_em": "…" }],
    "pagina": 1, "por_pagina": 25, "total": 1 }
  ```
- Tipos de Contatos (desde 18/12/2026): `contato_atribuido`, `contato_mensagem_cliente`, `contato_mensagem_time`, `contato_sem_pm`, `contato_resolvido` e `contato_reaberto` (este não é mais gravado desde 18/12/2026). Vêm **sem chamado** e com `contato_id`, `contato_numero` e `contato_assunto` preenchidos (a tela abre a conversa pelo `contato_id`). Não vão por e-mail. Quando e para quem cada um é gravado está na seção Contatos, em "Avisos".
- Tipos gravados pela API: `chamado_aberto`, `mensagem_cliente`, `mensagem_publica`, `aguardando_cliente`, `atribuido`, `escalado`, `resolvido`, `confirmado`, `encerrado_pelo_cliente` (para o responsável ou a fila, quando o cliente encerra o chamado aberto; desde 18/12/2026), `fechado`, `prazo_prorrogado` (para o cliente do chamado, quando a conta deixa ele ver a prorrogação e o prazo; vai também por e-mail). `reaberto` não é mais gravado (nada reabre) e fica só nos avisos antigos e `email_recusado` (para o responsável ou a fila: um e-mail de resposta foi recusado por remetente desconhecido ou não confirmado; não vai por e-mail). O job de SLA grava `sla_alerta`, `sla_vencido`, `lembrete_resposta` e `fechado_automaticamente`. Quem fez a ação não é notificado.
- Tipos do CNPJ, só para o Operador (Dono) ativo da conta: `cnpj_irregular_cliente` ("Cliente com CNPJ irregular na Receita": a rotina de preenchimento achou situação irregular num CNPJ que o cliente informou, em dados antigos) e `cnpj_informado_cliente` ("CNPJ informado pelo cliente, confira"). Este último **deixou de ser gerado** com o fim do código de cliente (decisão 0018); notificações antigas continuam sendo listadas. Vêm **sem chamado** (`ticket_id`, `ticket_numero` e `ticket_assunto` são `null`) e com `empresa_cliente_id` e `empresa_nome`. Não geram e-mail: a fila de e-mails só enfileira notificação com chamado.
- Tipos da abertura por e-mail e do cliente top (desde 20/12/2026, decisão 0028): `prioridade_cliente_top` (para o responsável ou a fila, com chamado: o Helum disse que a empresa é cliente top e a prioridade do chamado subiu para a da categoria; não vai por e-mail) e `email_remetente_ambiguo` (só para o Operador, sem chamado, com `texto` pronto: "O e-mail ... está cadastrado em mais de uma empresa cliente e tentou abrir um chamado. Deixe-o em uma empresa só."; não repete enquanto o aviso anterior não for lido).
- Tipos do aceite de convite de cliente (desde 18/12/2026, decisão 0025), também só para o Operador e sem chamado: `cliente_aceitou` (a primeira pessoa de uma empresa aceitou o convite), `cliente_aceitou_sem_pm` (idem, e a empresa não tem PM na carteira: defina a PM) e `cliente_cnpj_repetido` (alguém tentou aceitar um convite com o CNPJ de uma empresa já cadastrada; não vinculou). Vêm com `empresa_cliente_id` e `empresa_nome`. Um aviso igual ainda não lido, da mesma empresa, não se repete (vale também para `cnpj_irregular_cliente`).
- Tipo da aba Clientes (desde 18/12/2026, decisão 0026): `boas_vindas_pm`, para as pessoas do **cliente** com acesso à empresa, quando a empresa tem PM pela primeira vez (uma vez por empresa). Vem sem chamado, com `empresa_cliente_id` e `empresa_nome`, e o campo `texto` traz a frase pronta ("Sua PM é Ana Prado. Ela vai entrar em contato pelo WhatsApp."). `texto` é nulo nos outros tipos. A tela abre Contatos ao clicar. O mesmo texto vai por e-mail, fora da fila de `email_envios`. Depende da migration `20261224000100_aba_clientes.sql`, aplicada na homologação em 18/12/2026: num banco sem ela, `GET /notificacoes` falha para todos, porque a consulta lê `notificacoes.texto`.
- Erros: `403 sem_permissao`.

### POST /notificacoes/{id}/lida

- Perfis: cliente, atendente, gestor (só as próprias).
- Requisição: `curl -X POST $BASE/notificacoes/3d4e5f60-0000-4000-8000-000000000003/lida -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "lida": true }`
- Erros: `403 sem_permissao`, `404`.

## Chat ao vivo e chatbots

Sistema completo, fase 2 (decisão 0009). Código em `servidor/rotas/chat.js`; motor do chatbot em `compartilhado/chatbot.js`. As telas consultam a API por polling (não há tempo real). Exemplos com dados fictícios.

Rotas `/chat/*` são do cliente (time e token da conta recebem `403 sem_permissao`). Rotas `/chats/*` são do time: exigem usuário (o token da conta recebe `403`) e a permissão `chat.atender`. Rotas `/chatbots` exigem `chatbot.editar`.

Objeto **conversa**:

```json
{
  "id": "9c2d0000-0000-4000-8000-000000000001", "numero": 7, "status": "espera",
  "fila_id": "7a1e0000-0000-4000-8000-000000000001", "fila_nome": "Básico", "atendente_id": null, "atendente_nome": null,
  "entrou_fila_em": "2026-12-01T13:00:00Z", "atendido_em": null, "encerrado_em": null, "criado_em": "2026-12-01T12:59:00Z",
  "ticket_id": null, "cliente": { "id": "3b7e0000-0000-4000-8000-000000000009", "nome": "Maria Cliente", "empresa": "Empresa Exemplo" },
  "posicao_fila": 2, "espera_estimada_min": 4, "nota": null, "comentario_nota": null, "nao_lidas": 1
}
```

`status`: `bot`, `espera`, `em_atendimento`, `encerrado` ou `abandonado`. `posicao_fila` e `espera_estimada_min` só vêm preenchidos em `espera` (a espera é `posição × 4 min ÷ atendentes online`, no mínimo 1). `nao_lidas` são as mensagens do cliente que o atendente ainda não leu.

Objeto **mensagem**: `{ "id": "…", "chat_id": "…", "autor": "cliente", "autor_nome": "Maria Cliente", "texto": "Olá", "criado_em": "…" }`. `autor` é `cliente`, `atendente`, `bot` ou `sistema`. Mensagens do bot com menu trazem `opcoes: [{ "id": "0", "rotulo": "Falar com um consultor" }]`.

Quando a rota devolve "conversa e mensagens", o formato é `{ "chat": { conversa }, "mensagens": [ … ] }`.

### GET /chat/config

- Perfis: cliente.
- Requisição: `curl $BASE/chat/config -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "ativo": true, "cor": "#1f5fbf", "titulo": "Fale com o suporte", "saudacao": "Olá! Como podemos ajudar?", "posicao": "direita", "chatbot_id": null, "mensagem_offline": "…", "horario_inicio": "09:00", "horario_fim": "18:00", "dias": [1, 2, 3, 4, 5], "avaliacao_ao_final": true, "online": true, "dentro_horario": true }`.
- `dentro_horario` é verdadeiro quando agora, no fuso da conta, cai num dia e horário da configuração. `online` é `dentro_horario` e pelo menos um membro do time com status online. A resposta **não traz** o limite de chats por atendente nem os motivos de pausa.
- Erros: `403 sem_permissao` (não é cliente).

### GET /chat/ativo

- Perfis: cliente.
- Requisição: `curl $BASE/chat/ativo -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: conversa e mensagens da conversa aberta (`bot`, `espera` ou `em_atendimento`), ou `{ "chat": null, "mensagens": [] }`. Uma conversa encerrada **sem nota** continua aparecendo por 10 minutos, para o cliente poder avaliar.
- Erros: `403 sem_permissao`.

### POST /chat/iniciar

- Perfis: cliente.
- Corpo: nenhum (`{}`).
- Requisição: `curl -X POST $BASE/chat/iniciar -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{}'`
- Resposta `201` com conversa e mensagens. É idempotente: se o cliente já tem uma conversa aberta, devolve a mesma, com `200`.
- Com chatbot ativo em uso (`chat_config.chatbot_id`), o bot roda a partir do bloco inicial. Sem chatbot, o sistema envia a saudação e coloca o cliente na fila da primeira fila Básico (N1) ativa. Fora do horário, a mensagem de "fora do horário" vai primeiro.
- Erros: `403 sem_permissao`, `409 chat_desativado`, `409 sem_fila`.

### GET /chat/{id}

- Perfis: cliente dono da conversa.
- Requisição: `curl $BASE/chat/9c2d0000-0000-4000-8000-000000000001 -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: conversa e mensagens.
- Erros: `403 sem_permissao`, `404` (inexistente, de outro cliente ou de outra conta).

### POST /chat/{id}/mensagens

- Perfis: cliente dono da conversa.
- Corpo: `texto` (até 5000 caracteres) **ou** `opcao_id` (id da opção de menu que o bot mostrou). Pelo menos um.
- Requisição: `curl -X POST $BASE/chat/9c2d0000-0000-4000-8000-000000000001/mensagens -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "opcao_id": "0" }'`
- Resposta `200`: conversa e mensagens, com a resposta do bot se houver. Se o texto parecia uma senha ou chave, a API mascara e acrescenta `"aviso": "Não envie senhas ou chaves por aqui. Mascaramos o que parecia um segredo."`.
- Com o bot esperando resposta, o texto ou a opção avança o bot. Se o bot foi apagado ou não tem próximo passo, o cliente vai para a fila.
- Erros: `400 validacao` (`texto` vazio ou grande demais; `opcao_id` inválida), `403 sem_permissao`, `404`, `409 transicao_invalida` (conversa encerrada).

### POST /chat/{id}/encerrar

- Perfis: cliente dono da conversa.
- Requisição: `curl -X POST $BASE/chat/9c2d0000-0000-4000-8000-000000000001/encerrar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: a conversa. Na fila (`espera`), o status vira `abandonado`; nos outros casos, `encerrado`.
- Erros: `403 sem_permissao`, `404`, `409 transicao_invalida` (já encerrada).

### POST /chat/{id}/avaliar

- Perfis: cliente dono da conversa.
- Corpo: `nota` (inteiro de 1 a 5, obrigatório), `comentario` (até 2000 caracteres, opcional).
- Requisição: `curl -X POST $BASE/chat/9c2d0000-0000-4000-8000-000000000001/avaliar -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nota": 5, "comentario": "Resolveram rápido." }'`
- Resposta `200`: a conversa, com `nota` e `comentario_nota`. É uma avaliação por conversa: avaliar de novo substitui a anterior. O atendente avaliado é o da conversa.
- Erros: `400 validacao`, `403 sem_permissao`, `404`, `409 transicao_invalida` (só conversa `encerrada`; `abandonado` não avalia), `409 desativado` (política `avaliacao.chat_ao_finalizar` ou `chat_config.avaliacao_ao_final` desligada).

### GET /chats

- Perfis: time com `chat.atender`.
- Parâmetros: `situacao` (`ativos`, padrão; `historico`; `em_atendimento`), `busca` (nome do cliente ou número da conversa), `todos=1` (só vale com `chat.supervisionar`; em `ativos`, inclui as conversas em atendimento de todos) e `meus=1` (em `historico`, só as conversas do próprio usuário; quem tem `chat.supervisionar` vê todas por padrão).
- Quem não tem `chat.supervisionar` vê a fila de espera só das filas de que é membro, e as próprias conversas em atendimento.
- Requisição: `curl "$BASE/chats?situacao=ativos" -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [ { conversa } ], "minha_capacidade": 3, "meu_status": "online" }`. `minha_capacidade` é o limite de conversas por atendente. O histórico traz até 200 conversas; as demais listas, até 500.
- Erros: `400 validacao` (`situacao` inválida), `403 sem_permissao`.

### GET /chats/{id}

- Perfis: time com `chat.atender`. Vê a conversa quem é o atendente dela, quem é membro da fila da conversa ou quem tem `chat.supervisionar`. Nos outros casos: `404`.
- Requisição: `curl $BASE/chats/9c2d0000-0000-4000-8000-000000000001 -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "chat": { … }, "mensagens": [ … ], "respostas_bot": { "empresa": "Empresa Exemplo" }, "outros_chamados": [{ "id": "…", "numero": 12, "assunto": "…", "status": "novo" }] }`. `respostas_bot` são as respostas do cliente às perguntas do chatbot. `outros_chamados` são os 5 chamados mais recentes que o cliente abriu. Se quem lê é o atendente da conversa, ela é marcada como lida.
- Erros: `403 sem_permissao`, `404`.

### POST /chats/{id}/aceitar

- Perfis: time com `chat.atender`, com usuário.
- Requisição: `curl -X POST $BASE/chats/9c2d0000-0000-4000-8000-000000000001/aceitar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: a conversa, agora `em_atendimento` com o usuário como atendente. Efeitos: grava a mensagem de sistema "… entrou na conversa", coloca o atendente em status `online` e fecha a pausa aberta dele.
- Erros: `403 sem_permissao`, `404`, `409 transicao_invalida` (a conversa não está na fila), `409 limite_chats` (o atendente já está no `limite_chats_por_atendente`).

### POST /chats/{id}/mensagens

- Perfis: o atendente da conversa.
- Corpo: `texto` (obrigatório, até 5000 caracteres; a API mascara senhas e chaves).
- Requisição: `curl -X POST $BASE/chats/9c2d0000-0000-4000-8000-000000000001/mensagens -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "texto": "Já estou verificando." }'`
- Resposta `200`: a conversa.
- Erros: `400 validacao`, `403 sem_permissao`, `404`, `409 transicao_invalida` (a conversa não está em atendimento por este usuário: aceite antes).

### POST /chats/{id}/transferir

- Perfis: o atendente da conversa, ou quem tem `chat.supervisionar`. Atendente sem `chat.supervisionar` só transfere se a política `atendente.pode_transferir_chat` estiver ligada (padrão: ligada).
- Corpo: `atendente_id` (a conversa vai direto para esse atendente, em atendimento) **ou** `fila_id` (volta para a fila de espera). Sem os dois, usa a fila atual da conversa.
- Requisição: `curl -X POST $BASE/chats/9c2d0000-0000-4000-8000-000000000001/transferir -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "fila_id": "7a1e0000-0000-4000-8000-000000000002" }'`
- Resposta `200`: a conversa. Grava uma mensagem de sistema com o destino.
- Erros: `400 validacao` (atendente ou fila inválidos), `403 sem_permissao`, `404`, `409 transicao_invalida` (só conversas na fila ou em atendimento).

> A confirmar: ao transferir direto para um atendente, a API não confere o limite de conversas dele nem se ele é membro da fila.

### POST /chats/{id}/encerrar

- Perfis: o atendente da conversa, ou quem tem `chat.supervisionar`.
- Requisição: `curl -X POST $BASE/chats/9c2d0000-0000-4000-8000-000000000001/encerrar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: a conversa, `encerrado`. A mensagem de sistema convida o cliente a avaliar se `chat_config.avaliacao_ao_final` está ligado.
- Erros: `403 sem_permissao`, `404`, `409 transicao_invalida` (já encerrada).

### POST /chats/{id}/converter

- Perfis: o atendente da conversa, ou quem tem `chat.supervisionar`.
- Corpo: `assunto` (opcional; padrão "Atendimento do chat #N") e `categoria_id` (opcional; padrão a primeira categoria ativa).
- Requisição: `curl -X POST $BASE/chats/9c2d0000-0000-4000-8000-000000000001/converter -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "assunto": "Erro ao emitir relatório" }'`
- Resposta `201`: `{ "ticket_id": "…", "numero": 13 }`. O chamado nasce com origem `chat`, em nome do cliente, com a conversa como descrição, já assumido pelo usuário e em "Em atendimento", se ele tem cargo de chamados. Sem o cargo, o chamado nasce `novo` e segue a distribuição (carteira do cliente ou fila). O mesmo vale para o chamado aberto pelo chatbot (sem atendente: sempre pela distribuição). Fila e nível seguem a categoria. A conversa guarda o `ticket_id`.
- Erros: `400 validacao` (categoria inválida ou não encontrada; cliente sem empresa cadastrada), `403 sem_permissao`, `404`, `409 conflito` (a conversa já virou chamado).

### GET /chatbots

- Perfis: `chatbot.editar`.
- Requisição: `curl $BASE/chatbots -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id": "5d3f0000-0000-4000-8000-000000000003", "nome": "Triagem", "ativo": true, "canal": "chat", "inicio": "b1", "blocos": [ … ], "atualizado_em": "…" }], "em_uso": "5d3f0000-0000-4000-8000-000000000003" }`. `em_uso` é o id do chatbot do widget, ou `null`.
- Erros: `403 sem_permissao`.

### POST /chatbots

- Perfis: `chatbot.editar`.
- Corpo: `nome` (até 80 caracteres; padrão "Novo chatbot") e, opcionalmente, `inicio` e `blocos`. Sem `blocos`, o chatbot nasce com um menu "Falar com um consultor" que transfere para a fila Básico.
- Blocos (`id` até 40 caracteres, `texto` até 2000, no máximo 200 blocos): `mensagem` (`proximo`), `menu` (`opcoes` de 1 a 12, cada uma com `rotulo` e `proximo`), `pergunta` (`variavel` em minúsculas, números e `_`; `proximo`), `artigo` (`artigo_id`, `proximo`), `transferir` (`fila_id`), `abrir_chamado` (`categoria_id`) e `encerrar`.
- Requisição: `curl -X POST $BASE/chatbots -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nome": "Triagem", "inicio": "b1", "blocos": [{ "id": "b1", "tipo": "menu", "texto": "Como posso ajudar?", "opcoes": [{ "rotulo": "Falar com um consultor", "proximo": "b2" }] }, { "id": "b2", "tipo": "transferir", "texto": "Vou chamar um consultor.", "fila_id": null }] }'`
- Resposta `201`: o chatbot, com `ativo: false`.
- Erros: `400 validacao` (campo `blocos`, com a mensagem do primeiro problema: bloco sem id, id repetido, tipo desconhecido, ligação para bloco que não existe, bloco inicial inexistente), `403 sem_permissao`.

### PUT /chatbots/{id}

- Perfis: `chatbot.editar`.
- Corpo: `nome`, `ativo`, `inicio`, `blocos` (qualquer um deles, com as mesmas regras do POST) e `usar_no_chat`.
- `usar_no_chat: true` (com o chatbot ativo) define este como o bot do widget (`chat_config.chatbot_id`). Desativar o chatbot em uso, ou enviar `usar_no_chat: false`, tira do widget. Conversas já abertas continuam com o bot com que começaram.
- Requisição: `curl -X PUT $BASE/chatbots/5d3f0000-0000-4000-8000-000000000003 -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "ativo": true, "usar_no_chat": true }'`
- Resposta `200`: o chatbot.
- Erros: `400 validacao`, `403 sem_permissao`, `404`.

### DELETE /chatbots/{id}

- Perfis: `chatbot.editar`.
- Requisição: `curl -X DELETE $BASE/chatbots/5d3f0000-0000-4000-8000-000000000003 -H "Authorization: Bearer $TOKEN"`
- Resposta `204`. Se era o chatbot do widget, ele sai do widget. Conversas que usavam o bot ficam com `chatbot_id` nulo; se o cliente responder ao bot apagado, vai para a fila.
- Erros: `403 sem_permissao`, `404`.

### POST /chatbots/{id}/simular

- Perfis: `chatbot.editar`. Não grava nada.
- Corpo: `bot` (rascunho `{ inicio, blocos }`; sem ele, usa o chatbot salvo), `passo` (id do bloco em que o simulador espera resposta), `texto` e `opcao_id` (a resposta). Sem `passo`, começa do bloco inicial.
- Requisição: `curl -X POST $BASE/chatbots/5d3f0000-0000-4000-8000-000000000003/simular -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "passo": "b1", "opcao_id": "0" }'`
- Resposta `200`: `{ "falas": [{ "autor": "bot", "texto": "Vou chamar um consultor." }], "aguardando": null, "acao": { "tipo": "transferir", "fila_id": null } }`. `aguardando` é o bloco que espera resposta; `acao` é a ação final (`transferir`, `abrir_chamado` ou `encerrar`) ou `null`.
- Erros: `400 validacao` (campo `bot`: rascunho inválido), `403 sem_permissao`, `404`.

O bloco `artigo` mostra o texto do bloco e, em seguida, a pergunta, a resposta e o link do artigo do FAQ (se ele tiver link). Na conversa real, só aparece se o cliente da conversa pode ver o artigo (publicado e do produto da empresa dele, ou geral). Se não puder, ou se o artigo foi apagado, aparece só o texto do bloco. Na simulação (`POST /chatbots/{id}/simular`), que não tem cliente, o artigo aparece sempre.

> Atenção: não há job que marque como `abandonado` uma conversa esquecida na fila. Ela fica em `espera` até o cliente sair ou o time encerrar.

## Base de conhecimento (FAQ) por produto

Cada conta cadastra seus **produtos** (ex.: "Terceirização Comercial") e liga cada empresa cliente a um ou mais deles. Cada **artigo** (pergunta e resposta) vale para os produtos ligados a ele. Artigo sem produto vale para todos os clientes.

Regra de visibilidade do cliente: só vê artigo **publicado** e do produto da empresa dele (ou sem produto). Rascunho e artigo de outro produto nunca aparecem para o cliente, nem na lista, nem ao abrir pelo id (responde `404`). O time vê tudo, inclusive rascunhos.

Permissões: `admin.estrutura` (produtos), `clientes.editar` (produtos da empresa) e `artigos.editar` (artigos). O token da conta tem todas. Ler produtos e artigos não exige permissão do papel: qualquer usuário do time lê, e o cliente lê o que pode ver.

### Objeto produto

`{ "id": "…", "id_externo": "terceirizacao", "nome": "Terceirização Comercial", "descricao": "…", "ativo": true, "ordem": 1 }`

`id_externo` é o código do produto na plataforma de origem e é único por conta.

### Objeto artigo

```json
{
  "id": "…", "codigo": "C-01", "titulo": "Como funciona a contratação?",
  "resposta": "Texto da resposta.", "secao": "Contratação e Onboarding", "url": null,
  "categoria_id": null, "palavras_chave": ["contrato"], "produtos": ["<id do produto>"],
  "publicado": true, "a_validar": false, "ordem": 1,
  "visualizacoes": 12, "votos_util": 5, "votos_nao_util": 1, "util": 83, "atualizado_em": "2026-12-03T12:00:00Z"
}
```

- `titulo` é a pergunta. `codigo` (até 40 caracteres, único por conta) serve para reimportar sem duplicar.
- `secao` é a seção do FAQ (até 100 caracteres), diferente da categoria de chamado. `categoria_id` (opcional) faz o artigo ser sugerido ao abrir chamado nessa categoria.
- `produtos` é a lista de ids dos produtos. Lista vazia: vale para todos.
- `a_validar`: a resposta ainda precisa de validação interna. É só um aviso para o time; quem controla a visibilidade é `publicado`.
- `util` é a porcentagem de votos "ajudou" (`null` se não há votos).
- **Para o cliente**, o objeto vem sem `publicado`, `a_validar`, `visualizacoes`, `votos_util`, `votos_nao_util` e `util`.

### GET /produtos

- Perfis: time e sistema veem todos; o cliente vê só os produtos ativos da empresa dele.
- Parâmetros: nenhum. Ordenados por `ordem` e nome.
- Requisição: `curl $BASE/produtos -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [ { objeto produto } ] }`
- Erros: `401`.

### POST /produtos

- Perfis: `admin.estrutura`.
- Corpo: um produto ou `{ "dados": [ ... ] }` com 1 a 100. Por item: `id_externo` (obrigatório, até 100), `nome` (obrigatório, até 100), `descricao` (até 500), `ativo` (padrão `true`), `ordem` (inteiro, padrão 0). Cria ou atualiza pelo `id_externo`.
- Requisição: `curl -X POST $BASE/produtos -H "Authorization: Bearer $TOKEN_CONTA" -H "Content-Type: application/json" -d '{ "id_externo": "terceirizacao", "nome": "Terceirização Comercial", "ordem": 1 }'`
- Resposta `200`: `{ "dados": [ { objeto produto } ] }`
- Erros: `400 validacao`, `403 sem_permissao`.

Ao atualizar um produto que já existe, `descricao`, `ativo` e `ordem` não enviados mantêm o valor atual.

### PATCH /produtos/{id}

- Perfis: `admin.estrutura`.
- Corpo: qualquer campo de `POST /produtos`; só o que vier é alterado.
- Resposta `200`: o produto.
- Erros: `400 validacao` (inclui corpo vazio), `403 sem_permissao`, `404`.

### PUT /empresas-clientes/{id}/produtos

- Perfis: `clientes.editar`.
- Corpo: `{ "produtos": [ ... ] }`, com até 50 itens. Cada item é o id ou o código (`id_externo`) do produto. A lista enviada substitui a anterior.
- Requisição: `curl -X PUT $BASE/empresas-clientes/<id>/produtos -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "produtos": ["terceirizacao", "terceirizacao_marketing"] }'`
- Resposta `200`: `{ "empresa_cliente_id": "…", "produtos": ["<id do produto>", "<id do produto>"] }` (ids, não códigos)
- Erros: `400 validacao`, `400 produto_nao_encontrado`, `403 sem_permissao`, `404` (empresa).

### GET /artigos

- Perfis: todos. O cliente recebe só o que pode ver, sem campos internos. O time recebe tudo.
- Parâmetros: `busca` (até 200 caracteres), `produto` (id do produto; só para o time; traz os artigos desse produto e os gerais), `secao` (texto exato), `categoria_id`.
- Busca: usa os termos com 3 ou mais letras, sem acento. Casar no título vale mais que na palavra-chave, que vale mais que na resposta. Termo raro pesa mais que termo comum. Palavras com 6 ou mais letras perdem as 2 últimas (ex.: "trocar" casa com "troca"). Com `busca`, devolve só quem casou, até 30, do mais relevante ao menos. Sem `busca`, ordena por `ordem` e título.
- Requisição: `curl "$BASE/artigos?busca=contrato" -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [ { objeto artigo } ] }` (sem paginação)
- Erros: `401`, `403 sem_permissao`.

### POST /artigos

- Perfis: `artigos.editar`.
- Corpo: `titulo` e `resposta` (obrigatórios; até 300 e 10000 caracteres), `codigo`, `secao`, `url` (precisa começar com http:// ou https://, até 1000), `categoria_id`, `palavras_chave` e `produtos` (listas de textos, até 50 itens; `produtos` aceita ids ou códigos), `publicado` e `a_validar` (booleanos, padrão `false`), `ordem` (inteiro de 0 a 100000).
- Requisição: `curl -X POST $BASE/artigos -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "codigo": "C-01", "titulo": "Como funciona a contratação?", "resposta": "Texto da resposta.", "produtos": ["terceirizacao"], "publicado": true }'`
- Resposta `201`: o artigo.
- Erros: `400 validacao`, `400 produto_nao_encontrado`, `403 sem_permissao`, `409 codigo_em_uso`.

### POST /artigos/importar

- Perfis: `artigos.editar`. Se o corpo trouxer `produtos`, também `admin.estrutura`.
- Corpo: `artigos` (1 a 1000; mesmos campos de `POST /artigos`, com `codigo` obrigatório) e `produtos` (opcional; mesmos campos de `POST /produtos`). Tudo numa transação: se um item falha, nada é gravado.
- Reimportar atualiza pelo `codigo`, sem duplicar. Os campos do artigo são sobrescritos com o que veio, inclusive `publicado`, `a_validar` e `produtos`. Em produto que já existe, só `nome` e `descricao` mudam.
- Requisição: `curl -X POST $BASE/artigos/importar -H "Authorization: Bearer $TOKEN_CONTA" -H "Content-Type: application/json" -d '{ "produtos": [{ "id_externo": "terceirizacao", "nome": "Terceirização Comercial" }], "artigos": [{ "codigo": "C-01", "titulo": "Pergunta?", "resposta": "Resposta.", "produtos": ["terceirizacao"], "publicado": true }] }'`
- Resposta `200`: `{ "importados": 1, "produtos": 1 }`
- Erros: `400 validacao` (o campo vem como `artigos[n].codigo` quando falta o código), `400 produto_nao_encontrado`, `403 sem_permissao`.
- Como importar o FAQ do Grupo Silva: `docs/como-rodar.md`.

### GET /artigos/{id}

- Perfis: todos. Cliente que não pode ver o artigo recebe `404`. Quando o cliente abre, a API conta uma visualização.
- Resposta `200`: o artigo (sem campos internos para o cliente).
- Erros: `401`, `404`.

### PATCH /artigos/{id}

- Perfis: `artigos.editar`.
- Corpo: qualquer campo de `POST /artigos`; só o que vier é alterado. `produtos` enviado substitui a lista.
- Resposta `200`: o artigo.
- Erros: `400 validacao` (inclui corpo vazio), `400 produto_nao_encontrado`, `403 sem_permissao`, `404`, `409 codigo_em_uso`.

### DELETE /artigos/{id}

- Perfis: `artigos.editar`.
- Resposta `204`. Chatbot com bloco `artigo` que apontava para ele passa a mostrar só o texto do bloco.
- Erros: `403 sem_permissao`, `404`.

### POST /artigos/{id}/util

- Perfis: todos que podem ver o artigo (a mesma regra de visibilidade; senão `404`). Não conta visualização.
- Corpo: `{ "util": true }` ou `{ "util": false }` (obrigatório). Soma um voto em `votos_util` ou `votos_nao_util`. Não há controle de voto repetido.
- Resposta `200`: `{ "ok": true }`
- Erros: `400 validacao`, `404`.

> A confirmar: o produto da empresa ainda não é gravado no chamado. A API não filtra nem separa chamados por produto.

## Indicadores e relatórios

Sistema completo, fase 3 (decisões 0009 e 0010). Código em `servidor/rotas/indicadores.js`; as contas dos indicadores ficam em `compartilhado/metricas.js`, o mesmo código da demonstração. Exemplos com dados fictícios.

Como funciona: o SQL carrega as linhas da conta no período (o dobro dele, para comparar com o período anterior), sempre dentro da conta (RLS). Quem calcula é o módulo compartilhado. Os 16 KPIs e suas definições estão em `docs/arquitetura.md`.

Filtros aceitos em `GET /painel` e `GET /relatorios/{chave}`:

| Parâmetro | Regra |
| --- | --- |
| `dias` | Inteiro de 1 a 90. Padrão 30. Fora disso: `400 validacao` |
| `fila_id`, `atendente_id`, `empresa_id`, `categoria_id` | UUID. Inválido: `400 validacao` |
| `nivel` | `N1`, `N2` ou `N3`. Outro valor: `400 validacao` |

Nas rotas com `{chave}` (texto), a chave tem letras minúsculas, números e `-` (até 40 caracteres). Chave fora desse formato responde `404`.

> Atenção: o período máximo é 90 dias.

> Atenção: o relatório `can-emails` (e-mails recebidos) vem vazio até a fase 5 (entrada de e-mail).

### GET /painel

- Perfis: permissão `relatorios.ver`.
- Parâmetros: os filtros acima.
- Requisição: `curl "$BASE/painel?dias=30&nivel=N1" -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "kpis": [{ "chave": "tmr", "rotulo": "TMR", "valor": 18.4, "formato": "horas", "anterior": 20.1, "maior_melhor": false, "definicao": "…" }], "criados_resolvidos": { "tipo": "linha", "categorias": ["01/12"], "series": [{ "nome": "Criados", "valores": [5] }] }, "sla_por_nivel": {…}, "backlog_idade": {…}, "horario_pico": { "tipo": "mapa_calor", "linhas": […], "colunas": […], "valores": [[…]] }, "satisfacao": {…}, "categorias": {…}, "equipe": […] }`. São 16 KPIs, 6 gráficos e a tabela da equipe.
- Erros: `400 validacao`, `403 sem_permissao`.

### GET /inicio

- Perfis: time (atendente, gestor e token da conta). Cliente: `403`.
- Requisição: `curl $BASE/inicio -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "kpis": […16 KPIs dos últimos 7 dias…], "grafico": { "tipo": "linha", … }, "contadores": { "meus_abertos": 3, "meus_aguardando": 1, "sem_responsavel": 5, "vencidos": 0, "chats_espera": 2 } }`. O gráfico cobre 14 dias.
- Quem não tem `chamados.ver_todos` recebe em `kpis` e `grafico` só os números dos próprios chamados (filtro `atendente_id` = o próprio usuário). Nos `contadores`, só `meus_abertos` e `meus_aguardando` são pessoais; os outros são da conta.
- Erros: `403 sem_permissao`.

### GET /inicio/contadores

- Perfis: time.
- Consulta leve, só com os contadores. O menu chama a cada 10 segundos.
- Requisição: `curl $BASE/inicio/contadores -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "contadores": { "meus_abertos": 3, "meus_aguardando": 1, "sem_responsavel": 5, "vencidos": 0, "chats_espera": 2 } }`
- Erros: `403 sem_permissao`.

### GET /relatorios/catalogo

- Perfis: permissão `relatorios.ver`.
- Requisição: `curl $BASE/relatorios/catalogo -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id": "op-criados", "grupo": "Chamados", "subgrupo": "Operação", "titulo": "Criados no período", "descricao": "…", "grafico": false }] }`. São 29 relatórios (o "Por prioridade" saiu em 18/12/2026). `grafico: false` quando o relatório só tem tabela.
- Erros: `403 sem_permissao`.

### GET /relatorios/{chave}

- Perfis: permissão `relatorios.ver`. Os relatórios `ace-equipe` e `ace-clientes` (log de acessos) pedem também `admin.logs`.
- Parâmetros: `chave` (id do catálogo) e os filtros acima.
- Requisição: `curl "$BASE/relatorios/op-atendentes?dias=30" -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "op-atendentes", "titulo": "Por atendente", "descricao": "…", "colunas": [{ "chave": "grupo", "rotulo": "Atendente" }], "linhas": [{ "grupo": "Ana Atendente", "…": 12 }], "grafico": { "tipo": "barra", … }, "totais": { … } }`. `grafico` e `totais` podem faltar.
- Erros: `400 validacao`, `403 sem_permissao`, `404` (chave que não está no catálogo).

### Relatórios personalizados

Combinações aceitas (`OPCOES_PERSONALIZADO`):

| Fonte | `agrupar_por` | `metrica` |
| --- | --- | --- |
| `chamados` | `empresa`, `categoria`, `atendente`, `fila`, `nivel`, `prioridade`, `status`, `dia` | `quantidade`, `tmr_horas`, `tmpr_min`, `sla_pct` |
| `chats` | `atendente`, `fila`, `dia` | `quantidade`, `tme_min`, `tma_min` |
| `avaliacoes` | `atendente`, `empresa`, `fila`, `dia` | `quantidade`, `nota_media`, `csat_pct` |

`periodo_dias` vai de 1 a 90 (padrão 30). Combinação inválida: `400 validacao` (campo `relatorio`) com a lista do que vale. Todas as rotas pedem `relatorios.ver`. Os relatórios salvos são da conta: quem tem a permissão vê todos.

#### GET /relatorios-personalizados

- Requisição: `curl $BASE/relatorios-personalizados -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id": "…", "nome": "Chamados por empresa", "fonte": "chamados", "agrupar_por": "empresa", "metrica": "quantidade", "periodo_dias": 30, "visualizacao": "grafico", "criado_em": "…" }] }`
- Erros: `403 sem_permissao`.

#### POST /relatorios-personalizados

- Corpo: `nome` (obrigatório, até 100 caracteres), `fonte`, `agrupar_por`, `metrica`, `periodo_dias` e `visualizacao` (`grafico` ou `tabela`; padrão `grafico`).
- Requisição: `curl -X POST $BASE/relatorios-personalizados -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nome": "Chamados por empresa", "fonte": "chamados", "agrupar_por": "empresa", "metrica": "quantidade", "periodo_dias": 30 }'`
- Resposta `201`: o relatório salvo (mesmo formato da lista).
- Erros: `400 validacao`, `403 sem_permissao`.

#### POST /relatorios-personalizados/previa

- Corpo: igual ao do `POST`, sem salvar (`nome` é opcional; padrão "Prévia").
- Resposta `200`: resultado no formato de `GET /relatorios/{chave}` (`id` = `personalizado`; colunas `grupo` e `valor`; até 20 itens no gráfico).
- Erros: `400 validacao`, `403 sem_permissao`.

#### GET /relatorios-personalizados/{id}/resultado

- Resposta `200`: resultado do relatório salvo, com o período dele (mesmo formato da prévia).
- Erros: `403 sem_permissao`, `404` (id inexistente ou de outra conta).

#### DELETE /relatorios-personalizados/{id}

- Resposta `204`, sem corpo.
- Erros: `403 sem_permissao`, `404`.

### GET /exportar/{chave}

- Perfis: permissão `relatorios.exportar`. A chave `backup` pede também `admin.conta`.
- Chaves: `clientes`, `chamados`, `chats`, `avaliacoes` (CSV) e `backup` (JSON). Outra chave: `404`.
- Requisição: `curl $BASE/exportar/chamados -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "nome_arquivo": "chamados-2026-12-01.csv", "tipo": "text/csv", "conteudo": "numero;assunto;…" }`. Quem chama grava o `conteudo` em arquivo. No backup, `tipo` é `application/json`.
- CSV de chamados: colunas `numero`, `assunto`, `empresa`, `categoria`, `fila`, `nivel`, `status`, `origem`, `responsavel`, `criado_em`, `primeira_resposta_em`, `resolvido_em`, `fechado_em`, `sla_vencido`, `sla_vence_em`, `prazo_original_em`, `prorrogacoes_qtd`, `expectativa_cliente_em` (`AAAA-MM-DD`) e `reaberto_qtd`. A coluna `prioridade` saiu em 18/12/2026. As quatro do meio (de `sla_vence_em` a `expectativa_cliente_em`) são de 17/12/2026. `prazo_original_em` fica vazio se o prazo atual nunca foi prorrogado.
- CSV: separador `;`. Valor que começa com `=`, `+`, `-` ou `@` (ou tabulação) ganha `'` na frente, para o Excel não rodar como fórmula. Nos chamados, o nível sai como Básico, Intermediário ou Avançado.
- Limite: 50 mil linhas por arquivo. No backup, se os chamados chegam ao limite, a resposta é `413 muito_grande`.
- O backup tem conta, chamados, mensagens (inclui notas internas), empresas, usuários, chats, mensagens do chat e avaliações. Não tem tokens, segredos nem o conteúdo dos anexos.
- Erros: `403 sem_permissao`, `404`, `413 muito_grande`.

> Atenção: o backup inclui notas internas dos chamados. Por isso só quem tem `admin.conta` baixa.

## Rotas internas

> Não é para as telas nem para integrações. `POST /interno/emails` é chamada pelo `pg_cron` do banco ou pelo próprio servidor; `POST /interno/cnpj/revalidar` só pelo próprio servidor; `POST /interno/helum/sincronizar` pelo `pg_cron` ou pelo próprio servidor. Não use token de usuário nem da conta.

### POST /interno/emails

- Perfis: nenhum perfil de usuário. O `pg_cron` do Supabase chama esta rota (a URL vem do segredo `tickets_api_url` do Vault, mais `/v1/interno/emails`); o próprio servidor também envia a fila quando `EMAIL_ENVIO_NODE_SEGUNDOS` é maior que 0. Autenticação própria: cabeçalho `X-Tickets-Cron` com o valor de `TICKETS_CRON_SEGREDO` (comparado em tempo constante; o segredo precisa ter 32 ou mais caracteres).
- Parâmetros: nenhum (corpo `{}`).
- Requisição (feita pelo banco):
  ```
  curl -X POST $BASE/interno/emails -H "X-Tickets-Cron: <segredo-do-cron>" -H "Content-Type: application/json" -d '{}'
  ```
- O que faz: reserva até 50 e-mails vencidos de `email_envios` (de todas as contas), envia pelo provedor de `EMAIL_PROVEDOR` e registra o resultado. Com o provedor `desligado` (padrão), não envia nada e a fila acumula.
- Resposta `200`: `{ "enviados": 3, "falhas": 0, "provedor": "mailpit" }`
- Erros: `401 nao_autenticado` (cabeçalho ausente ou errado, ou `TICKETS_CRON_SEGREDO` não definido ou curto), `500 erro_interno`.
- Falha de envio não derruba a rota: conta em `falhas` e agenda nova tentativa. O log guarda só o id e a mensagem do erro.

Os tipos de notificação que viram e-mail estão em `docs/arquitetura.md` (seção E-mails).

### POST /interno/cnpj/revalidar

- Perfis: nenhum perfil de usuário. Mesma autenticação de `POST /interno/emails`: cabeçalho `X-Tickets-Cron` com o valor de `TICKETS_CRON_SEGREDO` (comparado em tempo constante; mínimo de 32 caracteres).
- Parâmetros: nenhum.
- Requisição: `curl -X POST $BASE/interno/cnpj/revalidar -H "X-Tickets-Cron: <segredo-do-cron>"`
- O que faz (rotina de preenchimento): pega até 50 contas e empresas clientes **ativas** (de todas as contas) que têm CNPJ e `dados_receita_em` nulo, consulta cada uma na Receita **sem usar o cache** e grava os campos da lista fixa (funções `tickets.cnpj_pendentes` e `tickets.cnpj_aplicar`). Para conta sem `nicho`, o `nicho` recebe a descrição do CNPJ principal. Se um CNPJ que o cliente informou (`cnpj_origem = cliente`: dados antigos e empresas criadas no aceite do convite, quando a Receita estava fora do ar) volta como irregular, o Operador (Dono) recebe `cnpj_irregular_cliente`.
- Se o provedor está fora do ar, a rotina para no primeiro erro e tenta de novo na próxima rodada. CNPJ que a Receita não conhece fica sem dados.
- Resposta `200`: `{ "pendentes": 3, "preenchidos": 3, "falhas": 0 }`
- Erros: `401 nao_autenticado` (cabeçalho ausente ou errado, ou `TICKETS_CRON_SEGREDO` não definido ou curto).
- Quem chama: o próprio servidor, a cada N horas, com `CNPJ_REVALIDAR_NODE_HORAS` (a primeira rodada sai 1 minuto depois de subir). Nenhum job do `pg_cron` chama esta rota ainda.

> Divergência do planejado: o desenho prevê a revalidação de dados com mais de 30 dias, com provedor de reserva, e um job diário do `pg_cron` (Etapa 2). Hoje a rotina só completa o que tem `dados_receita_em` nulo, só usa a BrasilAPI, não avisa quando uma empresa vira irregular depois de preenchida, e só o Node a agenda. O `pg_cron` só roda a limpeza do cache de CNPJ (`tickets-limpar-cache-cnpj`).

> A confirmar: o desenho quer a chamada diária pelo `pg_cron` com `pg_net`, que depende de a API ter endereço público (a hospedagem ainda não foi definida).

`url_chamado_modelo` (opcional): link do chamado nos e-mails, uma URL http(s) com `{id}` no lugar do id do chamado (ex.: `https://app.exemplo.com/suporte/chamados/{id}`). `null` remove. Sem ele, o e-mail vai sem link. Erro: `400 validacao` se a URL não for http(s) ou não tiver `{id}`.

### POST /interno/helum/sincronizar

- Perfis: nenhum perfil de usuário. Mesma autenticação de `POST /interno/emails`: cabeçalho `X-Tickets-Cron` com o valor de `TICKETS_CRON_SEGREDO` (comparado em tempo constante; mínimo de 32 caracteres). Código em `servidor/helum.js` e `servidor/cron.js`.
- Parâmetros: nenhum (corpo `{}`).
- Quem chama: o `pg_cron` do banco, a cada 15 minutos (job `tickets-sincronizar-helum`, função `tickets.disparar_helum`, que só chama quando há empresa para consultar; a URL vem dos segredos `tickets_api_url` e `tickets_cron_segredo` do Vault, mais `/v1/interno/helum/sincronizar`). O próprio servidor também chama quando `HELUM_SINCRONIZAR_NODE_MINUTOS` é maior que 0 (útil quando o `pg_cron` não alcança o servidor).
- Requisição: `curl -X POST $BASE/interno/helum/sincronizar -H "X-Tickets-Cron: <segredo-do-cron>" -H "Content-Type: application/json" -d '{}'`
- O que faz: pega até 50 empresas clientes ativas, com CNPJ e com chamado aberto, das contas com `configuracoes_conta.helum_ativo`, que nunca foram consultadas ou foram há mais de 24 horas (função `tickets.helum_pendentes`, as nunca consultadas primeiro), e consulta cada uma no Helum. Se a empresa é top, sobe a prioridade dos chamados abertos dela (regras em `docs/api/chamados.md`, seção "Cliente top no Helum"). Falha só de um CNPJ marca a tentativa e segue para o próximo; três falhas gerais seguidas (Helum fora do ar, chave errada, limite) param a rodada.
- Resposta `200`: `{ "ligado": true, "consultadas": 3, "falhas": 0, "chamados_alterados": 1 }`. Sem `HELUM_API_URL` ou `HELUM_API_CHAVE`: `{ "ligado": false, "consultadas": 0, "falhas": 0, "chamados_alterados": 0 }`.
- Erros: `401 nao_autenticado` (cabeçalho ausente ou errado, ou `TICKETS_CRON_SEGREDO` não definido ou curto).

## Contrato proposto (protótipo)

> **Parte destas rotas já existe no back-end real (fase 1, seção "Papéis, equipe, políticas e avaliações"; fase 2, seção "Chat ao vivo e chatbots"; fase 3, seção "Indicadores e relatórios").** As demais existem só na API de demonstração em memória (`web/src/demo/rotasSistema.js`) e são o contrato proposto para o back-end. Os formatos de resposta estão em `web/src/api/tiposSistema.js`. Decisão em `docs/decisoes/0009-sistema-completo-prototipo.md`.

A permissão exigida é uma das 18 chaves das permissões dos papéis (ex.: `relatorios.ver`). Quando falta a permissão, a API responde `403 sem_permissao`.

Já implementadas na fase 1: `GET /equipe/status`, `PUT /me/status`, `GET /pausas`, `GET /avaliacoes`, `POST /tickets/{id}/avaliar`, `GET /tickets/{id}/avaliacao`, `/admin/equipe`, `/admin/papeis`, `/admin/conta`, `/admin/politicas`, `/admin/seguranca`, `/admin/chat-config`, `/admin/inativos`, `/admin/auditoria` e `/admin/log-acessos`. As outras linhas da tabela continuam só no protótipo. Já implementada a base de conhecimento (seção "Base de conhecimento (FAQ) por produto"): `/produtos`, `/artigos` e `PUT /empresas-clientes/{id}/produtos`. Também já implementadas na fase 2 (seção "Chat ao vivo e chatbots"): todas as rotas de chat e de chatbots. As avaliações de chat entram em `GET /avaliacoes`. Já implementadas na fase 3 (seção "Indicadores e relatórios"): `/painel`, `/inicio`, `/inicio/contadores`, `/relatorios/*`, `/relatorios-personalizados/*`, `/exportar/{chave}` e `GET /equipe/{id}/atividade`.

| Módulo | Rota | O que faz | Permissão |
| --- | --- | --- | --- |
| Painel | `GET /painel` | KPIs e gráficos do período (`dias`, filtros) | `relatorios.ver` |
| Painel | `GET /inicio` | KPIs dos últimos 7 dias, gráfico de 14 dias e contadores (implementado) | Time |
| Relatórios | `GET /relatorios/catalogo` | Lista dos 29 relatórios | `relatorios.ver` |
| Relatórios | `GET /relatorios/{id}` | Resultado: colunas, linhas, gráfico e totais | `relatorios.ver` |
| Relatórios | `GET`, `POST /relatorios-personalizados`, `POST .../previa`, `GET .../{id}/resultado`, `DELETE .../{id}` | Relatórios personalizados (fonte, agrupamento, métrica, período) | `relatorios.ver` |
| Exportação | `GET /exportar/{chave}` | Dados em CSV ou backup em JSON (implementado; backup também pede `admin.conta`) | `relatorios.exportar` |
| Chat (cliente) | `GET /chat/config`, `GET /chat/ativo`, `POST /chat/iniciar`, `GET /chat/{id}`, `POST /chat/{id}/mensagens`, `POST /chat/{id}/encerrar`, `POST /chat/{id}/avaliar` | Widget: configuração, conversa, fila, mensagens e nota | Cliente |
| Chat (consultor) | `GET /chats` (`situacao`: ativos, historico, em_atendimento; `busca`), `GET /chats/{id}`, `POST /chats/{id}/aceitar`, `/mensagens`, `/transferir`, `/converter` (abre chamado), `/encerrar` | Console do consultor | `chat.atender` |
| Equipe | `GET /equipe/status`, `PUT /me/status` (online, pausa com motivo, offline), `GET /pausas` | Status e pausas dos atendentes | `chat.supervisionar` (equipe e pausas) |
| Chatbot | `GET`, `POST /chatbots`, `PUT`, `DELETE /chatbots/{id}`, `POST /chatbots/{id}/simular` | Construtor e simulador | `chatbot.editar` |
| Satisfação | `GET /avaliacoes`, `POST /tickets/{id}/avaliar`, `GET /tickets/{id}/avaliacao` | Avaliações (nota, NPS, comentário) | `satisfacao.ver`; avaliar: cliente |
| Conhecimento | `GET /produtos`, `POST /produtos`, `PATCH /produtos/{id}`, `PUT /empresas-clientes/{id}/produtos`, `GET`, `POST /artigos`, `POST /artigos/importar`, `GET`, `PATCH`, `DELETE /artigos/{id}`, `POST /artigos/{id}/util` | FAQ por produto (implementado; o time vê rascunhos) | `artigos.editar`; produtos: `admin.estrutura`; produtos da empresa: `clientes.editar` |
| Clientes | `GET`, `POST /clientes`, `PATCH /clientes/{id}`, `POST /clientes/importar` | Cadastro e importação CSV | `clientes.ver`, `clientes.editar` |
| Empresas | `GET`, `POST /empresas`, `PATCH /empresas/{id}` | Cadastro de empresas | `clientes.ver`, `clientes.editar` |
| Administração | `GET`, `POST`, `PATCH /admin/equipe` | Usuários e acessos (papel, ativo, filas) | `admin.equipe` |
| Administração | `GET /admin/papeis`, `PUT /admin/papeis/{id}` | Papéis e permissões (só os dois papéis; sem criar nem apagar) | `admin.equipe` |
| Administração | `GET`, `PUT /admin/conta`, `/admin/politicas`, `/admin/email`, `/admin/seguranca` | Dados da conta, políticas (8 abas), e-mail e segurança | `admin.conta` |
| Administração | `GET`, `PUT /admin/chat-config`, `/admin/inativos` | Chat e chamados inativos | `admin.estrutura` |
| Administração | `GET /admin/email/recebidos`, `/enviados`, `/modelos`; `PUT /admin/email/modelos`; `POST /admin/email/simular-recebimento` | Caixa de entrada, logs e modelos de e-mail (protótipo; a rota real de e-mails recusados é `GET /emails-recebidos`, seção "Resposta por e-mail") | `admin.conta` |
| Administração | `GET`, `POST /admin/api/tokens`, `DELETE /admin/api/tokens/{id}` | Tokens de API (o valor aparece uma única vez) | `admin.conta` |
| Administração | `GET`, `POST /admin/webhooks`, `PATCH`, `DELETE /admin/webhooks/{id}`, `GET /admin/webhooks/entregas` | Webhooks, teste e entregas | `admin.conta` |
| Administração | `GET`, `POST`, `DELETE /admin/blacklist` e `/admin/ips` | Lista de bloqueio e IPs permitidos | `admin.conta` |
| Administração | `GET /admin/auditoria`, `GET /admin/log-acessos` | Auditoria e log de acessos | `admin.logs` |

Mudanças em rotas que já existem: `GET /me` ganhou `papel`, `permissoes_sistema`, `status` e `modulos` (implementado). O campo `demonstracao` existe só na API de demonstração.

> A confirmar: os formatos de payload, os códigos de erro, a paginação e os escopos dos tokens ainda não foram definidos para o back-end real. Os de `tiposSistema.js` são a proposta.

> Divergência do planejado: o escopo aprovado deixava o chat ao vivo fora do MVP, e avaliação e dashboard eram da fase 2. Veja a decisão 0009.

## Webhooks (fase 2)

> Não implementado. A tabela é o planejado.

| Evento | Quando dispara |
| --- | --- |
| ticket.criado | Chamado aberto |
| ticket.status_alterado | Mudança de status |
| ticket.mensagem_publica | Nova resposta visível ao cliente |
| ticket.escalado | Mudança de nível |
| ticket.sla_alerta | Prazo perto de vencer |
| ticket.sla_vencido | Prazo vencido |
| ticket.fechado | Chamado fechado |
