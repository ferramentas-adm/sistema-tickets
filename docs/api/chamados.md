# API: chamados

Parte de `docs/api.md` (índice e convenções gerais).

## Objeto chamado

> `empresa_cliente.id_externo` e `aberto_por.id_externo` são os códigos da empresa e da pessoa na plataforma de origem (ou `null`, se não houver). Aparecem na lista, no detalhe e na resposta da abertura. A plataforma usa esses códigos para achar o chamado (veja `GET /tickets`).

Usado nas respostas de chamado (`GET /tickets`, `GET /tickets/{id}` e ações):

```json
{
  "id": "6f1c0a52-0000-4000-8000-000000000001",
  "numero": 12,
  "assunto": "Não consigo ver o relatório",
  "descricao": "Desde ontem o relatório semanal não aparece.",
  "status": "em_atendimento",
  "prioridade": "normal",
  "nivel": "N1",
  "fila": { "id": "…", "nome": "Básico" },
  "categoria": { "id": "…", "nome": "Relatórios" },
  "empresa_cliente": { "id": "…", "nome": "Empresa Exemplo", "id_externo": "emp-100" },
  "aberto_por_id": "…",
  "aberto_por": { "id": "…", "nome": "Maria Cliente", "id_externo": "u-100" },
  "responsavel": { "id": "…", "nome": "Ana Atendente" },
  "campos_extras": {},
  "origem": "tela",
  "sla": { "vence_em": "2026-12-03T16:00:00Z", "pausado": false, "alerta": false, "vencido": false },
  "expectativa_cliente_em": "2026-12-10",
  "primeira_resposta_em": null,
  "resolvido_em": null,
  "fechado_em": null,
  "motivo_fechamento": null,
  "reaberto_qtd": 0,
  "criado_em": "2026-12-01T12:00:00Z",
  "atualizado_em": "2026-12-01T12:05:00Z"
}
```

`prioridade` é `baixa`, `normal`, `alta`, `urgente` ou `critica` (a Crítica é a mais alta, acima de Urgente; desde 20/12/2026, decisão 0028). Os relatórios e o CSV não a usam (desde 18/12/2026). Quem escolhe é a categoria, nunca o cliente: a prioridade padrão dela (`prioridade_padrao`) ou, quando a empresa é cliente top no Helum, a de cliente top (`prioridade_cliente_top`). Veja `GET /categorias` e "Cliente top no Helum" abaixo. A tela da equipe mostra a prioridade na lista e no detalhe (`docs/telas/time.md`).

`responsavel` é `null` sem responsável. `categoria` é `null` quando quem abriu só escreveu o assunto (desde 17/12/2026; é o normal nas telas). Quem lê o objeto precisa tratar o nulo. `origem` é `tela` (usuário), `api` (token da conta), `email` (aberto por e-mail enviado a um endereço de abertura; desde 20/12/2026) ou `chat` (aberto a partir de uma conversa do chat). Status: `novo`, `em_atendimento`, `aguardando_cliente`, `resolvido`, `fechado`.

`expectativa_cliente_em` (desde 17/12/2026) é a data que o cliente disse que precisa (`AAAA-MM-DD`), ou `null`. É informação: não é o prazo e não muda o SLA. Quem abre informa na criação e ninguém edita depois.

Para o **time** (atendente, gestor e token da conta), `sla` traz dois campos a mais: `vence_original_em` (o prazo do nível antes da primeira prorrogação, ou `null` se o prazo atual nunca foi prorrogado) e `prorrogacoes` (quantas vezes o prazo foi prorrogado; não volta a zero ao escalar). O cliente não recebe esses dois campos: ele vê só `sla.vence_em`, com a previsão atual. Com a política `cliente.ver_prazo` desligada (padrão: ligada), o cliente recebe `sla.vence_em: null`, `alerta` e `vencido` falsos e só `pausado` com o valor real; a previsão também some do `sla_vence_em` da resposta da abertura e dos e-mails dele. Exemplo do time: `"sla": { "vence_em": "2026-12-08T18:00:00Z", "pausado": false, "alerta": false, "vencido": false, "vence_original_em": "2026-12-03T16:00:00Z", "prorrogacoes": 1 }`.

Para o **time**, o objeto traz ainda (desde 20/12/2026, decisão 0028): `email_origem` (o e-mail de quem escreveu, só nos chamados `origem: "email"`; `null` nos outros), `cliente_top` (`true` quando o Helum disse que a empresa é cliente top; só o sim ou não, sem nenhum número do Helum) e `empresa_cliente.cnpj` (ou `null`). O cliente não recebe nenhum dos três. A demonstração devolve `email_origem: null` e `cliente_top: false`.

Sempre que a API mascara uma senha ou chave no texto enviado (`sk-...`, `senha: ...`, sequências longas), grava o texto mascarado e acrescenta `"aviso": "Não envie senhas ou chaves por aqui."` à resposta. Vale para abertura, mensagens, resolver e escalar.

## Chamados

### POST /tickets

- Perfis: cliente, atendente, gestor, sistema.
- Corpo:

| Campo | Obrigatório | Regra |
| --- | --- | --- |
| `categoria_id` | Não | Categoria ativa. Se vier, define nível, fila, campos extras e SLA. Se não vier, o chamado nasce no nível Básico (N1), na primeira fila ativa do nível, com o SLA do Básico, e quem cuida do cliente faz a triagem. Desde 17/12/2026 (antes era obrigatório) |
| `assunto` | Sim | 5 a 150 caracteres |
| `descricao` | Sim | 10 a 20000 caracteres |
| `prioridade` | Não | `baixa`, `normal`, `alta`, `urgente` ou `critica`. Só para integrações e para o time: as telas não mandam o campo. Sem ela, vale a da categoria: `prioridade_cliente_top` se a empresa é cliente top no Helum, senão `prioridade_padrao`, senão `normal`. Para cliente é ignorada. Prioridade enviada fica marcada no evento `criado` (`prioridade_escolhida`) e a rotina do Helum não a muda |
| `campos_extras` | Não | Objeto. Só chaves do `campos_extras_schema` da categoria; as obrigatórias precisam vir. Sem categoria, não há chaves permitidas: qualquer chave dá `400 validacao` ("Campo extra desconhecido") |
| `empresa_cliente_id` | Só time | Cliente usa a própria empresa. Time precisa informar |
| `expectativa_cliente_em` | Não | Data (`AAAA-MM-DD`) para a qual o cliente precisa da entrega. De hoje até 1 ano à frente, no fuso da conta. Não muda o SLA. Desde 17/12/2026 |

- Requisição (sem categoria, como as telas devem fazer):
  ```
  curl -X POST $BASE/tickets -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
    -d '{ "assunto": "Não consigo ver o relatório", "descricao": "Desde ontem o relatório semanal não aparece." }'
  ```
- Resposta `201`:
  ```json
  { "id": "…", "numero": 12, "status": "novo", "nivel": "N1", "prioridade": "normal",
    "fila": { "id": "…", "nome": "Básico" }, "responsavel": null, "sla_vence_em": "2026-12-03T16:00:00Z", "criado_em": "2026-12-01T12:00:00Z" }
  ```
- `responsavel` é `{ "id", "nome" }` quando a distribuição automática da conta já escolheu alguém, ou `null`.
- Efeitos: inicia o SLA, grava o evento `criado` e notifica o cliente (`chamado_aberto`): quem abriu ou, quando o time ou a API abriu em nome da empresa, todos os clientes ativos dela. Para esses o e-mail diz que o nosso time abriu o chamado e só sai com `email.notificar_criacao` ligada. Chamado aberto pela API sem pessoa (token da conta) não avisa ninguém do cliente. Se alguém que responde chamados (cargo Encarregado) está na carteira da empresa cliente, o chamado já nasce com essa pessoa como responsável, mesmo com a distribuição desligada (regra `carteira`). Senão, com a distribuição automática ligada e alguém apto na fila, nasce com responsável da fila (regra `fila`). Nos dois casos a API grava o evento `responsavel` e notifica só essa pessoa (`atribuido`). Se ninguém recebe, notifica os membros da fila que respondem chamados (`chamado_aberto`) ou, se nenhum membro da fila responde, todas as pessoas da conta com cargo de chamados. Só entre os que respondem chamados: quem não tem o cargo não é avisado. O status continua `novo`. O status continua `novo`. Veja "GET, PUT /admin/distribuicao e POST /admin/distribuicao/executar".
- Erros: `400 validacao` (campos, categoria, empresa; `expectativa_cliente_em` fora do formato, inexistente, anterior a hoje ou além de 1 ano, com `campo: "expectativa_cliente_em"`), `409 configuracao_incompleta` (sem política de SLA do nível).

- Cliente top: antes de gravar, se a conta usa o Helum (`configuracoes_conta.helum_ativo`), a categoria tem `prioridade_cliente_top` e a empresa nunca foi consultada ou foi há mais de 24 horas, a API consulta o Helum por até 3 segundos. Sem resposta, o chamado abre com o último valor conhecido (ou a prioridade padrão) e a rotina tenta de novo. O Helum nunca barra a abertura.
- A criação (gravar, iniciar o SLA, evento `criado`, distribuir e avisar) é a mesma da abertura por e-mail (`inserirChamado` em `servidor/rotas/tickets.js`).

> Divergência do planejado: o cliente nunca escolhe prioridade. A política `cliente.pode_definir_prioridade` foi retirada em 18/12/2026. Desde 20/12/2026 o chamado do cliente não nasce mais sempre `normal`: nasce com a prioridade da categoria (decisão 0028, que muda o item 2 da 0027).

### GET /tickets

- Perfis: cliente (só os chamados que ele abriu e os da empresa dele que o time ou a API abriram em nome dela, que todos os clientes da empresa veem; o chamado de um colega não aparece; desde 18/12/2026, decisão 0027), atendente com cargo de chamados (Encarregado) vê **todos** os chamados da conta, sem depender de carteira ou fila (desde 18/12/2026, decisão 0021); atendente sem o cargo e sem `chamados.ver_todos` vê os atribuídos a ele e os sem responsável das filas de que é membro e das empresas da carteira dele, e não vê chamado de outro atendente fora disso, mesmo da mesma fila; gestor (Operador) e sistema veem todos. Veja `docs/permissoes.md`.
- Parâmetros (todos opcionais): `status`, `nivel` (N1, N2, N3), `prioridade` (`baixa`, `normal`, `alta`, `urgente` ou `critica`), `origem` (`tela`, `api`, `email` ou `chat`; desde 20/12/2026), `sla` (`no_prazo`, `alerta`, `vencido`), `fila_id`, `responsavel_id`, `atribuicao` (`sem_responsavel` ou `com_responsavel`), `empresa_cliente_id`, `numero` (número exato do chamado; aceita `123` ou `#123`), `cliente_id_externo` (`id_externo` de quem abriu o chamado), `empresa_id_externo` (`id_externo` da empresa cliente), `categoria_id`, `situacao` (`abertos`: tudo que não está Fechado, inclusive Resolvido; `fechados`: só Fechado), `criado_de` e `criado_ate` (data ISO 8601), `expectativa_de` e `expectativa_ate` (data `AAAA-MM-DD`; filtram por `expectativa_cliente_em`, com os dois extremos incluídos), `busca` (trecho do assunto ou número, com ou sem `#`), `ordenar` (aceita também `expectativa_cliente_em`), `pagina`, `por_pagina`.
- Requisição: `curl "$BASE/tickets?status=novo&sla=alerta&ordenar=-criado_em" -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [<objeto chamado>], "pagina": 1, "por_pagina": 25, "total": 1 }`
- Erros: `400 validacao` (filtro, data ou `ordenar` inválidos; `atribuicao` fora dos dois valores; `expectativa_de` ou `expectativa_ate` fora do formato `AAAA-MM-DD` (com `campo` igual ao nome do parâmetro); `numero` que não seja de 1 a 9 dígitos, com `#` opcional, com `campo` `numero`; `cliente_id_externo` ou `empresa_id_externo` vazios ou com mais de 200 caracteres).

Para a plataforma de origem localizar um chamado: `GET /tickets?numero=123`, `GET /tickets?cliente_id_externo=u-100` ou `GET /tickets?empresa_id_externo=emp-100`. Os filtros somam com os outros e respeitam a visibilidade: o cliente só acha os chamados que ele abriu e os que o time ou a API abriram em nome da empresa dele, mesmo com o número de outro. Chame com o token da conta, a partir do servidor (nunca do navegador).

```bash
curl "$BASE/tickets?cliente_id_externo=u-100&situacao=abertos" -H "Authorization: Bearer $TOKEN_DA_CONTA"
```

> Se `status` e `situacao` vierem juntos, os dois filtros valem.

### GET /tickets/{id}

- Perfis: os mesmos da lista. Chamado que o perfil não vê (inclusive o de um colega do cliente) responde 404.
- Parâmetros: `id` na rota.
- Requisição: `curl $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001 -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: o objeto chamado mais:
  - `mensagens`: `[{ "id", "tipo" ("publica" ou "nota_interna"), "corpo", "corpo_mascarado", "autor_id", "autor_nome", "autor_perfil", "origem", "criado_em" }]`. `origem` diz de onde veio a mensagem: `tela`, `api` ou `email` (resposta do cliente por e-mail). O time recebe também `autor_cargos`: os nomes dos cargos do autor (ex.: `["Project Manager"]`; lista vazia para quem não tem cargo, como o cliente) e `email_status` (desde 20/12/2026): a situação do e-mail que levou aquela mensagem ao cliente, `pendente`, `enviado` ou `falhou`, ou `null` se ela não foi por e-mail. Com mais de um cliente recebendo, vale a pior situação (`falhou`, depois `pendente`). O cliente não recebe `autor_cargos` nem `email_status`
  - `prorrogacoes`: `[{ "id", "vence_antes_em", "vence_depois_em", "justificativa", "autor_nome", "criado_em" }]`, da mais antiga para a mais nova. `autor_nome` é `null` quando o token da conta prorrogou. O cliente só recebe a lista se a conta deixa (`prorrogacao_visivel_cliente`, padrão ligado) e se mostra o prazo (`cliente.ver_prazo`); senão o campo não vem
  - `anexos`: `[{ "id", "mensagem_id", "nome_arquivo", "tamanho_bytes", "tipo_mime", "criado_em" }]`
  - `eventos` (só para o time): `[{ "id", "tipo", "de", "para", "dados", "autor_id", "autor_nome", "criado_em" }]`. Na atribuição automática, `dados.regra` diz quem escolheu: `carteira` (quem tem cargo de chamados na carteira do cliente) ou `fila`. Os eventos antigos, gravados antes de 17/12/2026, podem ter `pm_da_carteira` ou `pm`
  - `avaliacao` (só para o cliente, desde 18/12/2026): `{ "pode": true, "nps": true }`. `pode` diz se a tela deve oferecer a nota: chamado Resolvido ou Fechado, política `avaliacao.chamado_ao_finalizar` ligada e dentro de `avaliacao.dias_para_responder` dias (0 é sem limite) contados de `resolvido_em` ou `fechado_em`. `nps` diz se a pergunta de 0 a 10 aparece (`avaliacao.nps`)
  - `pode_encerrar` (só para o cliente, desde 18/12/2026): `true` quando a política `cliente.pode_encerrar` está ligada e o chamado está aberto (Novo, Em atendimento ou Aguardando cliente). Veja `POST /tickets/{id}/encerrar`
  - `historico_status` (só para o cliente, desde 18/12/2026, e só com `cliente.ver_historico_status` ligada, que é o padrão): `[{ "id", "de", "para", "criado_em" }]`, as mudanças de situação em ordem. Sem autor e sem motivo, de propósito: podem vir de conversa interna
  - `responsavel.cargos` (só para o time): os nomes dos cargos do responsável, quando há responsável
  - `pode_responder` (só para o time): `true` quando quem consulta responde chamados: tem cargo de chamados (Encarregado), seja qual for o papel, ou é o token da conta. É o que a tela deve usar para mostrar ou esconder responder, assumir e resolver
  - `emails_da_resposta` (só para o time, desde 20/12/2026): lista dos e-mails dos clientes que receberiam a próxima resposta pública por e-mail: quem abriu o chamado ou, se a equipe abriu, os clientes ativos da empresa. Vem vazia quando a conta desligou "Quando o time responder" (`email.notificar_resposta`) e o chamado não foi aberto por e-mail: nesses chamados a resposta sai sempre. A tela usa a lista para avisar antes de enviar
  - `pode_designar` (só para o time): `true` quando o chamado está aberto (Novo, Em atendimento ou Aguardando cliente) e quem consulta pode escolher o responsável: Operador e token da conta (mesmo sem cargo) ou o atendente que tem cargo de chamados. O atendente sem o cargo recebe `false`
  - `designaveis` (só para o time): com `pode_designar` verdadeiro, as pessoas ativas da equipe com cargo de chamados, as da carteira da empresa primeiro e depois por nome: `[{ "id", "nome", "na_carteira": true, "cargos": ["Encarregado"] }]` (`cargos` são nomes). Sem `pode_designar`, lista vazia. Substitui o campo `carteira` (que existiu só entre 17/12/2026 e esta mudança, sem e-mail e com cargos como objetos)
- O cliente nunca recebe notas internas, nem os anexos delas, nem `eventos` (a situação ele só vê em `historico_status`), nem `pode_responder`, `pode_designar` e `designaveis`, nem `autor_cargos` e `responsavel.cargos`. Do cliente, só vê anexos ligados a mensagens e os que ele mesmo enviou e ainda não ligou.
- Erros: `404`.

> Divergência do planejado: o escopo mostra eventos no detalhe. A API só os devolve ao time. O cliente vê mensagens públicas e os anexos delas.

### GET /tickets/{id}/cliente

- Perfis: só o time (atendente, gestor, sistema). Cliente recebe `403`. Chamado que o perfil não vê responde `404`.
- Parâmetros: `id` na rota.
- Requisição: `curl $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/cliente -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  {
    "cliente": { "id": "…", "nome": "Maria Cliente", "email": "maria@exemplo.com.br", "ativo": true,
                 "criado_em": "2026-10-02T13:00:00Z", "ultimo_acesso_em": "2026-12-09T18:30:00Z" },
    "empresa": { "id": "…", "nome": "Empresa Exemplo", "ativa": true, "produtos": [{ "id": "…", "nome": "Terceirização Comercial" }] },
    "resumo": { "chamados": 7, "abertos": 2, "resolvidos": 5, "reabertos": 1, "chats": 3, "nota_media": 4.5, "avaliacoes": 4 },
    "chamados": [{ "id": "…", "numero": 9, "assunto": "Relatório não abre", "status": "fechado", "criado_em": "2026-11-20T12:00:00Z", "categoria": "Relatórios" }],
    "chats": [{ "id": "…", "numero": 4, "status": "encerrado", "criado_em": "2026-12-01T14:00:00Z", "atendente": "Ana Atendente", "nota": 5 }]
  }
  ```
- `cliente` é `null` quando o chamado foi aberto pelo time ou pela API. Nesse caso `chats` vem vazio e o `resumo` e a nota média contam a empresa inteira, não uma pessoa.
- `chamados`: até 10 chamados recentes da mesma pessoa (ou da empresa), sem repetir o atual. Respeitam a visibilidade de quem consulta (quem não tem cargo de chamados nem `chamados.ver_todos` vê só o que a regra de `GET /tickets` permite). Os números do `resumo` são só contagens e não passam por esse filtro. `chats`: até 5 conversas recentes. `produtos` traz só produtos ativos.
- Erros: `403 sem_permissao` (cliente), `404`.

### PATCH /tickets/{id}

- Perfis: atendente, gestor, sistema. Cliente: `409 transicao_invalida` se enviar `status` ("O cliente só pode confirmar a solução."); `403` nos demais casos. **Cargo de chamados** (desde 17/12/2026): o atendente (perfil `atendente`: papel sem permissão de administração) precisa de cargo de chamados em qualquer PATCH, senão `403 sem_permissao` ("Só quem tem o cargo Encarregado responde chamados."). Operador e token da conta mudam nível, prioridade, responsável e fecham o chamado sem o cargo; mas **mudar o status** para Em atendimento ou Aguardando cliente exige o cargo de qualquer um deles (token da conta passa).
- Corpo (todos opcionais, pode combinar):

| Campo | Regra |
| --- | --- |
| `status` | Só `em_atendimento` (de Novo), `aguardando_cliente` (de Em atendimento) ou `fechado` (de aberto ou Resolvido; exige `motivo` e a permissão `chamados.encerrar`, que o token da conta tem) |
| `nivel` | Escala o chamado. Exige `motivo`. Mesmas regras de `POST /tickets/{id}/escalar` |
| `prioridade` | `baixa`, `normal`, `alta`, `urgente` ou `critica`. Só para integrações: as telas não mostram nem mudam. Não muda o prazo. Quem quer mais prazo usa `POST /tickets/{id}/prorrogar`. Chamado cuja prioridade alguém já mudou (evento `prioridade`) não é mais mexido pela rotina do Helum |
| `responsavel_id` | Alguém ativo da equipe **com cargo de chamados**, ou `null` para tirar. Quem não tem o cargo recebe `400` no campo `responsavel_id` ("Escolha alguém ativo da equipe com o cargo Encarregado."). O atendente com cargo de chamados atribui em qualquer chamado aberto que vê, sem depender de fila ou carteira (desde 18/12/2026; antes valia `403` com "Este chamado não é da sua fila nem da sua carteira de clientes.", mensagem que saiu). Operador e token da conta atribuem a qualquer pessoa com cargo de chamados. A lista de quem pode ser escolhido vem em `designaveis`, em `GET /tickets/{id}`. O banco também confere (gatilho): se o chamado já tinha responsável sem o cargo, ele continua até alguém passar adiante |
| `motivo` | Até 2000 caracteres |

Campos que não estão na tabela são ignorados. Em especial, `expectativa_cliente_em` e as datas do SLA não mudam por aqui.

- Requisição: `curl -X PATCH $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001 -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "status": "aguardando_cliente" }'`
- Resposta `200`: objeto chamado. Passar para `aguardando_cliente` pausa o SLA e notifica o cliente. Fechar notifica o cliente (`fechado`).
- Erros: `400 validacao` (campo, `motivo` ausente, responsável sem cargo de chamados ou inválido, nível igual ao atual), `403 sem_permissao` (atendente sem cargo de chamados, ou fechando sem a permissão `chamados.encerrar`), `404`, `409 transicao_invalida`, `409 configuracao_incompleta`.

Outras transições (resolver, confirmar, encerrar pelo cliente) têm rota própria. Chamado não reabre. Veja `docs/ciclo-de-vida.md`.

### POST /tickets/{id}/assumir

- Perfis: atendente e gestor **com cargo de chamados** (Encarregado); quem não tem recebe `403 sem_permissao` ("Só quem tem o cargo Encarregado assume chamados."). Quem tem o cargo assume qualquer chamado aberto que vê, mesmo com outro responsável; a fila e a carteira não limitam (desde 18/12/2026, decisão 0021; a mensagem "Este chamado não é da sua fila nem da sua carteira de clientes." saiu). Token da conta não pode (precisa de usuário): `403`.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/assumir -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: objeto chamado, com o usuário como responsável. Se estava Novo, vai para Em atendimento.
- Erros: `403 sem_permissao`, `404`, `409 transicao_invalida` (chamado resolvido ou fechado).

### POST /tickets/{id}/escalar

- Perfis: atendente (com cargo de chamados), gestor, sistema. Operador e token da conta escalam sem o cargo; o atendente sem cargo recebe `403`.
- Corpo: `nivel` (`N1`, `N2` ou `N3`, obrigatório), `motivo` (obrigatório, até 2000).
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/escalar -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nivel": "N2", "motivo": "Depende de ajuste na integração" }'`
- Resposta `200`: objeto chamado.
- Efeitos: só em Novo ou Em atendimento. Vai para a primeira fila ativa do nível (ordem de nome), limpa o responsável, reinicia o SLA com o prazo do novo nível, grava uma nota interna com o motivo e o evento `nivel`. Se a conta ligou a distribuição automática (e `ao_escalar`), já entrega o chamado a alguém da nova fila (evento `responsavel`, regra `fila`, notificação `atribuido`). Se ninguém da nova fila pode receber (distribuição desligada, `ao_escalar` desligado ou ninguém apto) e há alguém com cargo de chamados na carteira do cliente, o chamado vai para essa pessoa (regra `carteira`). Só quando também não há ninguém, notifica os membros da fila que respondem chamados (`escalado`) ou, se nenhum responde, todas as pessoas da conta com cargo de chamados. O status não muda.
- Erros: `400 validacao` (sem motivo, mesmo nível), `404`, `409 transicao_invalida`, `409 configuracao_incompleta` (sem fila ativa do nível).

### POST /tickets/{id}/prorrogar

Desde 17/12/2026. Muda o prazo do chamado para uma data maior, guardando o prazo original e o motivo. Não confunda com `expectativa_cliente_em`, que é o desejo do cliente e não muda.

- Perfis: o **responsável** pelo chamado, o Operador (papel `Dono`) e o token da conta. Outro colaborador e o cliente recebem `403 sem_permissao`. Quem não vê o chamado recebe `404`.
- Corpo:

| Campo | Obrigatório | Regra |
| --- | --- | --- |
| `vence_em` | Sim | Data e hora ISO 8601. Precisa ser depois do prazo atual e de agora, e no máximo daqui a 1 ano |
| `justificativa` | Sim | 15 a 1000 caracteres. Senhas e chaves são mascaradas (a resposta traz `aviso`) |

- Requisição:
  ```
  curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/prorrogar -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
    -d '{ "vence_em": "2026-12-22T21:00:00Z", "justificativa": "O fornecedor pediu mais dois dias para liberar o acesso." }'
  ```
- Resposta `200`: objeto chamado, como o time vê (`sla.vence_em` é a data nova, `sla.vence_original_em` o prazo de antes e `sla.prorrogacoes` a contagem):
  ```json
  { "id": "6f1c0a52-0000-4000-8000-000000000001", "numero": 12, "status": "em_atendimento",
    "sla": { "vence_em": "2026-12-22T21:00:00Z", "pausado": false, "alerta": false, "vencido": false,
             "vence_original_em": "2026-12-03T16:00:00Z", "prorrogacoes": 1 } }
  ```
  (o objeto completo tem todos os campos de "Objeto chamado").
- Efeitos:
  - Grava `sla_vence_original_em` na primeira prorrogação (as seguintes não o trocam), soma 1 na contagem, guarda a mudança (prazo antes, prazo depois, justificativa e autor) e grava o evento `prazo_prorrogado`.
  - Refaz o alerta na janela entre agora e o prazo novo e zera a marca de alerta enviado: o alerta pode sair de novo.
  - **Prorrogar depois do vencimento mantém `sla.vencido` verdadeiro.** O atraso não some das listas (`GET /tickets?sla=vencido`) nem dos relatórios. Prorrogar antes do vencimento deixa `sla.vencido` falso. Com o chamado em Aguardando cliente (relógio pausado) e sem marca de vencido, também fica falso.
  - Funciona com o chamado em Aguardando cliente (o relógio está pausado). A pausa continua valendo sobre a data nova.
  - Se a conta deixa o cliente ver a prorrogação (`prorrogacao_visivel_cliente`, padrão ligado) e mostra o prazo (`cliente.ver_prazo`), notifica o cliente do chamado (`prazo_prorrogado`), que também recebe e-mail: "Prazo de entrega alterado para <data>. Motivo: <justificativa>". Desligado, ninguém é avisado.
  - Escalar depois começa um prazo novo: limpa `vence_original_em`, mas a contagem `prorrogacoes` fica.
- Erros: `400 validacao` (`vence_em` ausente, inválido, anterior ao prazo atual ou a agora, ou além de 1 ano; `justificativa` ausente, com menos de 15 ou mais de 1000 caracteres), `403 sem_permissao`, `404`, `409 transicao_invalida` (chamado Resolvido ou Fechado: só se prorroga chamado aberto).

### POST /tickets/{id}/mensagens

- Perfis: cliente (só pública), atendente, gestor, sistema. **Resposta pública do time exige cargo de chamados** (Encarregado, seja qual for o papel; token da conta responde): sem o cargo, `403 sem_permissao`. Nota interna: qualquer pessoa do time escreve.
- Corpo: `corpo` (obrigatório, 1 a 20000), `tipo` (`publica` padrão, ou `nota_interna`; só time), `aguardar_cliente` (booleano; só resposta pública do time), `anexo_ids` (lista de até 10 ids de anexos já enviados).
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/mensagens -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "corpo": "Pode me enviar uma captura de tela?", "aguardar_cliente": true }'`
- Resposta `201`: `{ "mensagem": { "id", "tipo", "corpo", "corpo_mascarado", "autor_id", "origem", "criado_em" }, "status_ticket": "aguardando_cliente" }`. `origem` é `tela` (usuário) ou `api` (token da conta)
- Efeitos:
  - Cliente respondendo em Aguardando cliente: volta a Em atendimento e o SLA retoma. Notifica responsável (ou fila): `mensagem_cliente`.
  - Time, resposta pública: grava `primeira_resposta_em` (só com usuário), passa Novo para Em atendimento e notifica o cliente (`mensagem_publica`). Com `aguardar_cliente` o chamado vai para Aguardando cliente, o SLA pausa e o cliente recebe `aguardando_cliente`.
  - Nota interna não notifica ninguém e não muda status.
- Erros: `400 validacao` (campos, `anexo_ids` inválidos ou já usados), `403 sem_permissao` (cliente com nota interna; time sem cargo de chamados em resposta pública), `404`, `409 transicao_invalida` (chamado fechado; `aguardar_cliente` fora de Em atendimento), `409 reabertura_desativada` (cliente escrevendo em chamado Resolvido: ele confirma a solução ou abre um novo contato). O banco repete a regra: o gatilho `ticket_mensagens_cargo` recusa (`23514`) resposta pública de autor da equipe sem o cargo.

### POST /tickets/{id}/anexos

- Perfis: cliente, atendente, gestor, sistema (quem vê o chamado).
- Corpo: `multipart/form-data`, campo `arquivo` (de 1 a 10 arquivos).
- Limites: tamanho máximo por arquivo em `tamanho_max_anexo_mb` da conta (padrão 20 MB). Aceitos: imagens (png, jpeg, gif, webp, bmp, heic, heif, avif), vídeos (mp4, mov, webm, mkv, avi), PDF, texto e CSV, documentos Office (`.doc`, `.xls`, `.ppt`, `openxmlformats`) e OpenDocument. Extensões bloqueadas: exe, bat, cmd, com, msi, scr, dll, ps1, vbs, js, jar, sh, apk, app, reg, lnk. Também são sempre recusados SVG, HTML e extensões de página (html, htm, xhtml, shtml, svg, svgz, xml, xsl, mht, mhtml, hta).
- Conferência do conteúdo: o tipo informado pelo navegador pode ser falso. Por isso a API lê os primeiros 512 bytes e confere a assinatura do arquivo com o tipo declarado (`conteudoConfere`, em `compartilhado/arquivos.js`). Texto e CSV não podem ter marcação HTML nem bytes nulos. Arquivo cujo conteúdo não bate com o tipo é recusado.
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/anexos -H "Authorization: Bearer $TOKEN" -F "arquivo=@captura.png"`
- Resposta `201`: `{ "dados": [{ "id": "…", "nome_arquivo": "captura.png", "tamanho_bytes": 20480, "tipo_mime": "image/png", "criado_em": "…" }] }`
- O anexo fica solto até ser ligado a uma mensagem com `anexo_ids` em `POST /tickets/{id}/mensagens`. Só quem enviou liga o anexo.
- Erros: `400 validacao` (sem arquivo, mais de 10, tipo não aceito, conteúdo que não confere com o tipo), `404`, `409 transicao_invalida` (chamado fechado), `413 anexo_grande_demais` (arquivo acima do limite), `413 muito_grande` (envio inteiro acima do aceito), `429 limite_requisicoes` (muitos arquivos sendo enviados agora), `502 erro_storage`.

> Divergência do planejado: o escopo previa o arquivo junto da mensagem. O envio é separado e depois ligado por `anexo_ids`.

### GET /anexos/{id}

- Perfis: quem pode ver o chamado. Cliente não acessa anexo de nota interna nem anexo solto de outra pessoa.
- Requisição: `curl $BASE/anexos/9a2b3c4d-0000-4000-8000-000000000009 -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "url": "<TICKETS_URL_PUBLICA>/storage/v1/object/sign/ticket-anexos/…?token=<assinatura>", "expira_em": "2026-12-01T12:05:00.000Z", "nome_arquivo": "captura.png" }`. A URL vale 5 minutos e força o download (parâmetro `download=` com o nome do arquivo), para o navegador não abrir o arquivo como página.
- Erros: `404`, `502 erro_storage`.

### POST /tickets/{id}/resolver

- Perfis: atendente, gestor e sistema, todos com cargo de chamados (token da conta passa). Sem o cargo: `403 sem_permissao`.
- Corpo: `mensagem` (obrigatório, 1 a 20000): solução, gravada como mensagem pública. `justificativa` (opcional, até 1000): o porquê de resolver com o prazo vencido (desde 18/12/2026).
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/resolver -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "mensagem": "Relatório liberado. Pode conferir?" }'`
- Resposta `200`: objeto chamado com `status: "resolvido"` e `resolvido_em`. Notifica o cliente (`resolvido`).
- Justificativa (política `atendente.justificar_prazo_vencido`, padrão ligada, desde 18/12/2026): com o prazo do chamado vencido e a política ligada, a pessoa da equipe precisa mandar `justificativa`, senão `400 validacao` com `campo: "justificativa"`. O texto vira uma **nota interna** ("Resolvido fora do prazo. Justificativa: ...") e o motivo `Fora do prazo: ...` entra no evento de status. O cliente não vê. Não vale para o token da conta (integração não tem como justificar) e, com o prazo em dia, a `justificativa` enviada é ignorada.
- Erros: `400 validacao` (inclui `justificativa` ausente com o prazo vencido), `403 sem_permissao` (sem cargo de chamados), `404`, `409 transicao_invalida` (só de Em atendimento).

### POST /tickets/{id}/confirmar

- Perfis: cliente.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/confirmar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: objeto chamado com `status: "fechado"` e `motivo_fechamento: "confirmado_pelo_cliente"`. Notifica responsável ou fila (`confirmado`).
- Erros: `403 sem_permissao`, `404`, `409 transicao_invalida` (só de Resolvido).

### POST /tickets/{id}/encerrar

Desde 18/12/2026. O cliente desiste de um chamado aberto, se a conta deixa.

- Perfis: cliente. A equipe usa `PATCH /tickets/{id}` com `status: "fechado"`. Outro perfil recebe `403 sem_permissao`.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/encerrar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: objeto chamado com `status: "fechado"` e `motivo_fechamento: "encerrado_pelo_cliente"`. Grava o evento de status com o motivo "Encerrado pelo cliente, sem resolução" e notifica o responsável (ou a fila) com `encerrado_pelo_cliente`.
- Política: `cliente.pode_encerrar`, desligada por padrão. Desligada, responde `409 desativado`.
- Erros: `403 sem_permissao`, `404`, `409 desativado`, `409 transicao_invalida` (só chamado aberto: Novo, Em atendimento ou Aguardando cliente).

### POST /tickets/{id}/reabrir

Rota mantida só para quem já integrou. Desde 18/12/2026 nada reabre (decisão 0027).

- Perfis: qualquer perfil que enxergue o chamado.
- Corpo: nenhum (o que vier é ignorado).
- Requisição: `curl -X POST $BASE/tickets/6f1c0a52-0000-4000-8000-000000000001/reabrir -H "Authorization: Bearer $TOKEN"`
- Resposta: sempre `409 reabertura_desativada` ("Um atendimento encerrado não reabre. Abra um novo contato."). Nada é gravado.
- Erros: `404` (chamado que o perfil não vê), `409 reabertura_desativada`.

> Divergência do planejado: o escopo previa reabertura pelo cliente, com prazo e política. O usuário decidiu que nada reabre. As políticas `reabertura.permitida`, `reabertura.dias` e `geral.remover_avaliacao_ao_reabrir` foram retiradas, e `prazo_reabertura_expirado` não é mais devolvido.

## Resposta por e-mail

Desde 17/12/2026 (decisão `docs/decisoes/0020-tramites-prazos-e-resposta-por-email.md`). O cliente responde o e-mail de aviso do chamado e a resposta vira mensagem pública. Vem **desligada**: sem `EMAIL_ENTRADA_PROVEDOR` e `EMAIL_ENTRADA_DOMINIO` a rota responde `404` e os e-mails saem sem endereço de resposta. Como ligar: `docs/como-rodar.md`, seção "Resposta por e-mail".

Como funciona:

1. O e-mail enviado ao cliente leva `Reply-To: chamado+<token>@<domínio de entrada>`. O token identifica a conta e o chamado. Só o cliente tem esse endereço; e-mail para o time sai sem ele.
2. O cliente responde. O provedor (Resend) recebe e chama `POST /webhooks/email`.
3. A API processa uma vez cada e-mail e grava o resultado em `emails_recebidos`.

O assunto dos e-mails do chamado é sempre `Chamado #<número>: <assunto do chamado>`, e todos saem com `Auto-Submitted: auto-generated`. Os e-mails do mesmo chamado para a mesma pessoa apontam para o primeiro (`In-Reply-To` e `References`). Exceção: no chamado aberto por e-mail o assunto é `[#<número>] <assunto do chamado>`, e os e-mails apontam também para o e-mail do cliente que abriu o chamado (o `Message-ID` dele fica em `tickets.email_message_id`), para a conversa continuar na mesma linha no programa de e-mail do cliente.

### Abertura de chamado por e-mail

Desde 20/12/2026 (decisão `docs/decisoes/0028-abertura-de-chamado-por-email-e-helum.md`). Além de responder, o e-mail abre chamado: o cliente escreve para um endereço de abertura e o sistema cria o chamado, confirma e segue a conversa por e-mail nos dois sentidos. Usa o mesmo webhook (`POST /webhooks/email`) e a mesma entrada de e-mail (`EMAIL_ENTRADA_PROVEDOR`, `EMAIL_ENTRADA_DOMINIO` e `EMAIL_WEBHOOK_SEGREDO`); desligada, a rota responde `404`.

- **Endereço de abertura.** A tabela `tickets.enderecos_abertura` liga cada endereço a uma conta e a uma categoria (o assunto do chamado). Hoje há um endereço e uma categoria, Cancelamento. Ele entra pelo script `scripts/configurar-abertura-email.mjs` (veja `docs/como-rodar.md`), não pela API. O servidor procura o endereço no Para, no Cc e em `received_for` (o e-mail chega encaminhado do Gmail para o domínio de recebimento do provedor).
- **O que vira o quê.**
  - Assunto do e-mail = motivo do chamado (`assunto`): sem `Re:`, `Fwd:`, `Enc:`, `RES:` e sem `[#N]`, até 150 caracteres. Assunto vazio ou com menos de 5 caracteres vira `(sem assunto)` seguido do começo do texto.
  - Corpo, sem citação e sem assinatura = `descricao`. Se só havia citação (um encaminhamento), vale o texto inteiro. Senhas e chaves são mascaradas; o texto vai até 20000 caracteres. Sem texto, a descrição diz que o e-mail veio só com anexos ou só com o assunto.
  - Anexos = anexos do chamado (mesmas regras e limites da resposta por e-mail; o que não passa fica no texto como "Anexos não aceitos: ...").
  - `origem` = `email`; `email_origem` = quem escreveu; `aberto_por` = o cliente. Evento `criado` com o motivo "Criado por e-mail enviado para {endereço}".
  - Categoria, nível, fila, SLA, prioridade, distribuição e avisos: os mesmos de `POST /tickets` (a categoria do endereço define a prioridade, inclusive a de cliente top).
- **Quem pode abrir.** Só cliente ativo, de empresa ativa, na conta do endereço. Detalhes e saída de cada caso estão na tabela de motivos abaixo: não cadastrado (não abre; recebe o aviso "Não conseguimos abrir seu chamado", no máximo um por endereço em 24 horas), cadastrado em mais de uma empresa (não abre, não responde e avisa os Operadores com `email_remetente_ambiguo`), DMARC com falha, resposta automática, devolução (`mailer-daemon`, `postmaster`, "não responda") e lista de e-mails (`List-Id`, `List-Unsubscribe`) (não abre e não responde, para não conversar com um robô).
- **Confirmação.** Assim que o chamado é aberto, sai o e-mail "Chamado #N aberto", pelo `EMAIL_REMETENTE`, sem esperar a rotina de envio. Falha aqui só atrasa até a próxima rodada.
- **Conversa.** No chamado aberto por e-mail, cada resposta pública do time e a solução levam o texto no corpo do e-mail e saem mesmo que a conta tenha desligado "Quando o time responder" (`email.notificar_resposta`) ou `email.notificar_resolvido`. Nota interna nunca vira e-mail. A resposta vai para o e-mail cadastrado da pessoa que abriu.
- **Resposta do cliente sem o token.** Além do token do endereço de resposta (`chamado+<token>@...`), o e-mail achou o chamado por `In-Reply-To` ou `References` que citam um e-mail do sistema, ou pelo `[#N]` no assunto de um e-mail enviado ao endereço de abertura. Quem pode responder segue a regra de sempre (quem abriu ou, se a equipe abriu, qualquer cliente da empresa). Num e-mail ao endereço de abertura, se o chamado citado está Resolvido ou Fechado, ou se quem escreveu não pode responder nele (outra empresa, por exemplo), o e-mail abre um chamado novo em vez de ser recusado.

> Segurança: sem o token, quem garante o remetente é o DMARC do e-mail; o e-mail encaminhado pelo Gmail costuma manter o DKIM. Remetente sem DMARC pode ser imitado, como em qualquer e-mail: o risco é abrir chamado ou responder num chamado em nome do cliente, nunca ler um.

### POST /webhooks/email

- Perfis: nenhum. Rota pública, chamada só pelo provedor de e-mail. Não usa token: a assinatura do aviso é a prova.
- Cabeçalhos: `svix-id`, `svix-timestamp` (segundos; tolerância de 5 minutos) e `svix-signature` (`v1,<base64>`), no padrão Svix. A assinatura é o HMAC-SHA256 de `<svix-id>.<svix-timestamp>.<corpo>` com `EMAIL_WEBHOOK_SEGREDO`.
- Corpo: o aviso do provedor, de tipo `email.received`, `email.bounced` ou `email.suppressed` (os dois últimos desde 23/12/2026). No `email.received`, só estes campos importam: `data.email_id` (id do e-mail no provedor), `data.message_id`, `data.from`, `data.to`, `data.cc`, `data.received_for` (o endereço de recebimento do provedor, quando o e-mail chega encaminhado), `data.subject` e `data.attachments`. O texto, os cabeçalhos e os anexos são lidos depois, pela API do provedor.
- Devolução de convite: valem `type`, `data.tags.convite_id` (tag que o envio põe nos convites de equipe e de cliente), `data.to` e, no `email.bounced`, `data.bounce.type` e `data.bounce.subType`. `email.suppressed` grava `bloqueado`; `email.bounced` grava `recusado`; devolução `Transient` só conta com `subType` `MailboxFull` (`caixa_cheia`). Só o primeiro aviso de um convite pendente vale. Exemplo: `{ "type": "email.bounced", "data": { "to": ["maria@exemplo.com"], "tags": { "convite_id": "5c2d0000-0000-4000-8000-000000000009" }, "bounce": { "type": "Permanent", "subType": "General" } } }`.
- A rota responde `404` com a entrada de e-mail desligada, então a devolução também depende de `EMAIL_ENTRADA_PROVEDOR`, `EMAIL_ENTRADA_DOMINIO` e `EMAIL_WEBHOOK_SEGREDO`.
- Requisição (fictícia):
  ```
  curl -X POST $BASE/webhooks/email -H "Content-Type: application/json" \
    -H "svix-id: msg_exemplo" -H "svix-timestamp: 1797500000" -H "svix-signature: v1,<assinatura>" \
    -d '{ "type": "email.received", "data": { "email_id": "e1d0c5c2-0000-4000-8000-000000000001", "message_id": "<abc@mail.exemplo.com>",
          "from": "Maria Cliente <maria@exemplo.com.br>", "to": ["chamado+<token>@entrada.exemplo.com"], "subject": "Re: Chamado #12: Não consigo ver o relatório", "attachments": [] } }'
  ```
- Resposta `200`: `{ "status": "processado" }`, `{ "status": "ignorado", "motivo": "..." }` ou `{ "status": "recusado", "motivo": "..." }`. Os motivos estão na tabela abaixo.
- Erros: `401 nao_autenticado` (assinatura ausente, errada ou fora do prazo), `404 nao_encontrado` (entrada de e-mail desligada), `500 erro_interno` (falha ao processar: o provedor deve mandar de novo, e o reenvio continua de onde parou).

Ordem das conferências (a primeira que falhar decide):

1. Assinatura do webhook.
2. Token do endereço. A API refaz o token do chamado com o segredo do servidor e compara. Token desconhecido ou que não confere responde `{ "status": "recusado", "motivo": "token_invalido" }`, **só escreve no log do servidor** (`email_recusado token_invalido`) e não grava nada no banco: `emails_recebidos` exige `conta_id`, e esse e-mail não tem conta.
2b. Sem token (desde 20/12/2026): a API procura o endereço de abertura no Para, no Cc e em `received_for` (função `tickets.endereco_de_abertura`) e o chamado citado (função `tickets.chamado_do_email_enviado`, por `In-Reply-To` e `References`, ou o `[#N]` do assunto). Chamado citado que serve recebe o e-mail como resposta (passos 3 a 6). Senão, se há endereço de abertura, o e-mail abre chamado (veja "Abertura de chamado por e-mail"). Senão, `{ "status": "recusado", "motivo": "destino_desconhecido" }`, só no log, pelo mesmo motivo do token. Sem remetente, `recusado` com `sem_remetente`, também só no log.
3. Cada e-mail é registrado uma vez (pelo id do provedor e pelo `Message-ID`). A cópia de um e-mail já tratado responde `ignorado` com `repetido`.
4. Remetente. Precisa ser cliente ativo da mesma empresa do chamado e ter acesso a ele: quem abriu o chamado ou, se o time ou a API abriu em nome da empresa, qualquer cliente ativo dela. O colega de um chamado aberto por outro cliente é recusado (desde 18/12/2026). O e-mail do remetente da conta e o de qualquer endereço do domínio de entrada são ignorados. Mais de 20 e-mails da mesma pessoa em 10 minutos também.
5. Conteúdo: se o provedor informar que o DMARC do remetente falhou, o e-mail é recusado. Resposta automática (`Auto-Submitted` diferente de `no`, `X-Autoreply`, `X-Autorespond` ou `Precedence` `bulk`, `junk`, `list` ou `auto_reply`) é ignorada. Fica só o que a pessoa escreveu agora, sem a conversa citada e sem assinatura; se não sobrar texto nem anexo, é ignorado.
6. Trâmite, com as mesmas regras da resposta pela tela.

| `status` | `motivo` | Significado |
| --- | --- | --- |
| `processado` | | Virou mensagem pública do chamado, com `origem: "email"`; ou, num e-mail ao endereço de abertura, abriu um chamado (a resposta traz `ticket: { "id", "numero" }`) |
| `recusado` | `token_invalido` | Token que não aponta chamado. Só no log |
| `recusado` | `destino_desconhecido` | Não foi para um endereço de abertura nem respondia a um chamado. Só no log |
| `recusado` | `sem_remetente` | O aviso veio sem remetente. Só no log |
| `recusado` | `remetente_nao_cadastrado` | Num e-mail de abertura: quem escreveu não é cliente ativo. A pessoa recebe o aviso "Não conseguimos abrir seu chamado" (no máximo um por endereço em 24 horas) |
| `recusado` | `remetente_ambiguo` | Num e-mail de abertura: o mesmo e-mail é cliente de mais de uma empresa. Não abre e não responde; avisa os Operadores (`email_remetente_ambiguo`) |
| `recusado` | `remetente_desconhecido` | Quem escreveu não é cliente ativo com acesso ao chamado. Notifica o responsável (ou a fila) com `email_recusado` |
| `recusado` | `remetente_nao_confirmado` | O servidor de e-mail do remetente reportou DMARC com falha. Notifica como acima |
| `ignorado` | `repetido` | Cópia de um e-mail já tratado |
| `ignorado` | `remetente_do_sistema` | O e-mail saiu do próprio sistema |
| `ignorado` | `resposta_automatica` | Aviso de férias, robô ou lista. Na abertura, vale também o endereço de devolução ou "não responda" e os cabeçalhos `List-Id` e `List-Unsubscribe` |
| `ignorado` | `sem_texto` | Só havia conversa anterior ou assinatura |
| `ignorado` | `limite_remetente` | Mais de 20 e-mails da mesma pessoa em 10 minutos |
| `ignorado` | `chamado_fechado` | Chamado Resolvido ou Fechado (nada reabre). Nada é gravado no chamado e a pessoa recebe um e-mail automático com o link das telas para abrir outro, no máximo um a cada 24 horas por chamado. Vale também para quem só manda anexo |
| `processado` | | Também: `email.bounced` ou `email.suppressed` que marcou um convite pendente (`data.tags.convite_id` e `data.to` precisam ser os do convite) |
| `ignorado` | `outro_aviso` | Aviso de outro tipo, ou devolução que não é de um convite pendente |

O que vira trâmite:

- O texto vira mensagem pública do autor (o cliente que escreveu), com `origem: "email"`, até 20000 caracteres. Senhas e chaves são mascaradas. Se só vieram anexos, o texto é "Enviou anexos por e-mail.".
- Chamado em Aguardando cliente volta a Em atendimento e o SLA retoma. Quem atende é notificado (`mensagem_cliente`).
- Chamado Resolvido ou Fechado **não recebe** a resposta (desde 18/12/2026, nada reabre): vira `ignorado` com `chamado_fechado` e a pessoa recebe o e-mail automático que manda abrir um novo contato. Os anexos dessa resposta também são descartados.
- Anexos: valem as regras e os limites dos anexos da tela (tipo, conteúdo e `tamanho_max_anexo_mb`), até 10 por e-mail. Imagem embutida com menos de 20 KB (logotipo de assinatura) é descartada. O anexo que não passa **não barra** a resposta: o nome dele entra no fim do texto ("Anexos não aceitos: ...").

### GET /emails-recebidos

- Perfis: Operador (papel `Dono`) e token da conta. Os demais recebem `403 sem_permissao`.
- Parâmetros: `pagina`, `por_pagina`.
- Requisição: `curl $BASE/emails-recebidos -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: os e-mails `recusado` e `ignorado` dos últimos 30 dias, do mais novo ao mais antigo. Os processados não entram (viraram mensagem ou chamado), nem o `token_invalido` e o `destino_desconhecido` (só no log). Motivos novos desde 20/12/2026: `remetente_nao_cadastrado` e `remetente_ambiguo`. Em e-mail de abertura recusado, `ticket` é `null`.
  ```json
  { "dados": [{ "id": "…", "de": "estranho@exemplo.com", "assunto": "Re: Chamado #12: Não consigo ver o relatório",
                "status": "recusado", "motivo": "remetente_desconhecido",
                "motivo_texto": "Quem escreveu não é cliente ativo da empresa deste chamado.",
                "recebido_em": "2026-12-17T14:00:00.000Z",
                "ticket": { "id": "6f1c0a52-0000-4000-8000-000000000001", "numero": 12, "assunto": "Não consigo ver o relatório" } }],
    "pagina": 1, "por_pagina": 25, "total": 1 }
  ```
- Erros: `403 sem_permissao`.
- Retenção: o banco apaga os registros com mais de 90 dias.

## Cliente top no Helum

Desde 20/12/2026 (decisão `docs/decisoes/0028-abertura-de-chamado-por-email-e-helum.md`). O Helum, outro sistema do grupo, diz se uma empresa é cliente top (algum card não cancelado do CNPJ marcado como Black ou com uma venda VIP não cancelada; a venda VIP vale desde 21/12/2026). O ClivDesk só consulta, nunca grava no Helum, e guarda só o sim ou não. Código em `servidor/helum.js`.

- **Quando liga.** Variáveis `HELUM_API_URL` e `HELUM_API_CHAVE` preenchidas (sem elas, nada é consultado) e a conta com `configuracoes_conta.helum_ativo` ligado (desligado por padrão: o CNPJ dos clientes das outras contas não sai do ClivDesk). Só a categoria com `prioridade_cliente_top` usa o resultado.
- **A consulta.** `GET <HELUM_API_URL>/integracoes/clivdesk/clientes/{cnpj}` com `Authorization: Bearer <HELUM_API_CHAVE>`. Espera no máximo 3 segundos e não segue redirecionamento. Resposta esperada: `{ "data": { "cnpj": "11222333000181", "cliente_top": true, "atualizado_em": "2026-12-20T12:00:00Z" } }`. `404` vale como "não é top". A chave nunca vai para log.
- **O que fica gravado.** `empresas_clientes.helum_top` (sim, não ou nulo = nunca consultada) e `helum_consultado_em`. Trocar o CNPJ volta a empresa a "nunca consultada". Quem consulta de novo: a abertura de um chamado (se faz mais de 24 horas) e a rotina `POST /interno/helum/sincronizar`.
- **Sem resposta.** Vale o último valor. Empresa nunca consultada abre com a prioridade padrão da categoria e a rotina tenta de novo a cada 15 minutos. O Helum nunca atrasa mais de 3 segundos nem impede um chamado.
- **Quando a empresa é top.** Os chamados abertos dela (Novo, Em atendimento ou Aguardando cliente) sobem para a `prioridade_cliente_top` da categoria, se ela for maior que a atual. A API grava o evento `prioridade` (de, para e `dados.motivo` "Cliente top no Helum") e avisa o responsável ou a fila (`prioridade_cliente_top`). Fica como está o chamado cuja prioridade alguém já mudou, ou que a equipe ou a API abriu com prioridade escolhida (evento `criado` com `prioridade_escolhida`).
- **Recusas do Helum.** Resposta 4xx (menos 401, 403 e 429) ou sem `cliente_top` boolean e sem o mesmo CNPJ: a tentativa fica marcada e a empresa volta só em 24 horas, e a rotina segue para a próxima. 401, 403, 429, 5xx e falta de resposta contam como falha geral: três seguidas param a rodada, que recomeça na próxima.
