# API: clientes e CNPJ

Parte de `docs/api.md` (índice e convenções gerais).

## Públicos

### POST /cnpj/consultar

Cadastro com CNPJ, Etapa 1 (desenho em `docs/designs/cadastro-cnpj.md`, decisão `docs/decisoes/0017-cache-global-de-cnpj-sem-conta-id.md`). Código em `servidor/rotas/cnpj.js`, `servidor/cnpj.js` e `compartilhado/cnpj.js`.

- Perfis: **sessão da plataforma** (gestor do produto, no painel) ou **sessão de usuário com a permissão `clientes.editar`** (formulário "Nova empresa cliente"). Sem sessão: `401`. Desde 13/12/2026 (decisão 0018) a rota deixou de ser pública, porque não há mais cadastro aberto. Limite: 30 a cada 15 minutos, por gestor (sessão da plataforma) ou por conta (sessão de usuário); `429 limite_tentativas`, com `Retry-After`; o contador fica na memória do servidor.
- Corpo: `cnpj` (obrigatório). Aceita pontuação, minúsculas e o CNPJ alfanumérico (IN RFB 2.229/2024): 12 caracteres `0-9A-Z` mais 2 dígitos verificadores. A API confere os dígitos antes de consultar.
- Requisição: `curl -X POST $BASE/cnpj/consultar -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "cnpj": "11.222.333/0001-81" }'`
- Resposta `200`: a **ficha da Receita**, com os mesmos campos que o cadastro grava na empresa (`fichaDaConsulta`, em `compartilhado/cnpj.js`). Nunca traz sócios.
  ```json
  { "cnpj": "11222333000181", "razao_social": "EMPRESA EXEMPLO 11222333 LTDA", "nome_fantasia": "Exemplo 1122",
    "situacao_cadastral": "ATIVA", "situacao_em": "2015-03-10",
    "cnae_principal": "Desenvolvimento de programas de computador sob encomenda", "porte": "EMPRESA DE PEQUENO PORTE",
    "capital_social": 50000, "natureza_juridica": "Sociedade Empresária Limitada",
    "endereco": { "logradouro": "Rua Exemplo", "numero": "100", "complemento": null, "bairro": "Centro", "municipio": "São Paulo", "uf": "SP", "cep": "01000000" },
    "telefone_receita": "1130000000", "email_receita": "contato@exemplo.com",
    "situacao": "regular" }
  ```
  O `endereco` traz `logradouro`, `numero`, `complemento`, `bairro`, `municipio`, `uf` e `cep`. Em MEI e empresário individual, só `municipio`, `uf` e `cep`.
  `situacao` é `regular` (ATIVA), `irregular` (BAIXADA, INAPTA, SUSPENSA ou NULA) ou `null` (situação que o sistema não classifica).
- MEI e empresário individual (LGPD): o CPF que aparece na razão social vem mascarado (`***.***.***-**`), e a ficha vem **sem telefone, e-mail e endereço completo** (só município, UF e CEP).
- Como consulta: usa o cache global de 30 dias; sem cache, chama a BrasilAPI (sem chave, limite de 3 segundos) e grava o resultado. O navegador nunca chama o provedor. Provedor e endereço mudam por `CNPJ_PROVEDOR` e `CNPJ_BRASILAPI_URL` (`docs/como-rodar.md`).
- Erros: `400 validacao` (campo `cnpj` ausente), `400 cnpj_invalido` (dígitos errados, ou CNPJ que a Receita não conhece), `401 nao_autenticado`, `403 sem_permissao` (sessão de usuário sem `clientes.editar`), `429 limite_tentativas`, `502 servico_cnpj` (provedor fora do ar ou lento; a tela libera o preenchimento à mão).
- Estado: coberta por `tests/api/cnpj.test.mjs`, que roda com `CNPJ_PROVEDOR=falso` (dados fictícios, sem rede). Nenhum teste usa a BrasilAPI de verdade.

> Divergência do planejado: o desenho prevê um segundo provedor de reserva (Etapa 2). Hoje só existe a BrasilAPI. "Os provedores falharam" significa "a BrasilAPI falhou".

> Divergência do planejado: até 13/12/2026 a rota devolvia só um resumo público (`resumoPublico`: razão social, nome fantasia, situação, atividade, porte, município e UF). Como agora exige sessão, ela devolve a ficha inteira (`fichaDaConsulta`), para os formulários "Nova empresa" e "Nova empresa cliente" mostrarem o que será gravado.

> Divergência do planejado: o desenho (`docs/designs/cadastro-cnpj.md`) previa esta consulta pública, para o cadastro de empresa e de cliente. Com o cadastro interno (decisão 0018) ela exige sessão. O risco de "consulta gratuita da BrasilAPI" da decisão 0017 deixou de existir para quem não tem login.

> Atenção: o limite é por processo (memória do servidor). Com vários processos, cada um conta separado.

## Login autônomo e equipe

### POST /empresas-clientes/nova

- Perfis: permissão `clientes.editar` (e token da conta). Substitui o antigo `POST /codigos-clientes/empresas`.
- Corpo: `cnpj` e `responsavel_email` (obrigatórios; o e-mail do contato, desde 23/12/2026) e, opcionais, `nome` (2 a 300 caracteres), `responsavel_nome` e `responsavel_telefone`.
- Requisição: `curl -X POST $BASE/empresas-clientes/nova -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "cnpj": "11222333000181", "nome": "Padaria Exemplo", "responsavel_email": "contato@exemplo.com" }'`
- Resposta `201`: `{ "id": "…", "nome": "Padaria Exemplo", "ativa": true, "cnpj": "11222333000181", "situacao": "regular", "dados_receita": true }`. Cria uma empresa cliente sem plataforma de origem (`id_externo` no formato `local:<uuid>`), com `cnpj_origem = administrador`.
- Como preenche: consulta a Receita (com cache) e grava os dados da lista fixa. Sem `nome`, o nome da empresa vira a razão social (ou o nome fantasia). Com `nome`, vale o que foi digitado e a razão social fica em `razao_social`. `dados_receita` é `false` quando a Receita estava fora do ar e a empresa foi criada só com o CNPJ e o nome digitado; a rotina de preenchimento completa depois.
- Com a Receita fora do ar e sem `nome`: `502 servico_cnpj` no campo `nome` ("Informe o nome de usuário para cadastrar assim mesmo.").
- Bloqueio: com `bloquear_cnpj_irregular` ligado em `PUT /configuracoes`, CNPJ irregular na Receita dá `409 cnpj_irregular` e a empresa não é criada. Com o bloqueio desligado (padrão), a empresa é criada e `situacao` vem `irregular`.
- Erros: `400 validacao` (`cnpj` ou `responsavel_email` ausente, `nome`, `responsavel_*`), `400 cnpj_invalido`, `403 sem_permissao`, `409 cnpj_ja_cadastrado` (já existe empresa cliente com esse CNPJ nesta conta), `409 cnpj_irregular`, `502 servico_cnpj`.

## Dados da empresa e CNPJ

Cadastro com CNPJ, Etapa 1 (desenho: `docs/designs/cadastro-cnpj.md`; código: `servidor/rotas/cnpj.js`). Duas fichas com os mesmos campos da Receita: a da **empresa cliente** (a empresa que o time atende) e a da **conta assinante** (a empresa que usa o sistema). A consulta do resumo do CNPJ está em "Públicos" (`POST /cnpj/consultar`, que agora exige sessão).

**Lista fixa de campos.** Só estes campos da Receita são guardados e devolvidos. O quadro de sócios nunca é guardado. Em MEI e empresário individual (natureza jurídica 213-5), o CPF no nome vem mascarado, `telefone_receita` e `email_receita` ficam `null` e o endereço traz só `municipio`, `uf` e `cep`, porque os dados costumam ser da pessoa.

Ficha da **empresa cliente** (`GET /empresas-clientes/{id}`):

```json
{
  "id": "…", "id_externo": "local:3d4e5f60-0000-4000-8000-000000000003", "nome": "Padaria Exemplo", "ativa": true,
  "cnpj_origem": "administrador", "cnpj": "11222333000181",
  "razao_social": "EMPRESA EXEMPLO 11222333 LTDA", "nome_fantasia": "Exemplo 1122",
  "situacao_cadastral": "ATIVA", "situacao_em": "2020-01-15T00:00:00.000Z", "situacao": "regular",
  "cnae_principal": { "codigo": "6201501", "descricao": "Desenvolvimento de programas de computador sob encomenda" },
  "porte": "EMPRESA DE PEQUENO PORTE", "capital_social": 50000, "natureza_juridica": "206-2 - Sociedade Empresária Limitada",
  "endereco": { "logradouro": "Avenida Paulista", "numero": "1000", "complemento": "Sala 1", "bairro": "Bela Vista", "municipio": "São Paulo", "uf": "SP", "cep": "01310100" },
  "telefone_receita": "1130000000", "email_receita": "contato@exemplo.com.br", "dados_receita_em": "2026-12-13T15:00:00.000Z",
  "responsavel_nome": "Rita Responsável", "responsavel_email": "rita@exemplo.com", "responsavel_telefone": "(11) 90000-0000",
  "colaborador_responsavel_id": "7c1d2e3f-0000-4000-8000-0000000000a1", "colaborador_responsavel_nome": "Ana Atendente"
}
```

- `cnpj_origem`: quem informou o CNPJ da empresa cliente: `administrador` (tela), `integracao` (sincronização em lote) ou `cliente` (o cliente que informou o CNPJ: dados antigos, do tempo do código de acesso, e, desde 18/12/2026, a empresa que nasce no aceite de convite de cliente sem empresa). `null` sem CNPJ.
- `situacao`: `regular` (ATIVA), `irregular` (BAIXADA, INAPTA, SUSPENSA ou NULA) ou `null`.
- `dados_receita_em`: data da consulta que gerou os dados. `null` com CNPJ preenchido quer dizer "dados pendentes": a rotina de preenchimento (`POST /interno/cnpj/revalidar`) ou o botão "Atualizar da Receita" completa.
- Os campos da Receita (`razao_social` até `email_receita`) vêm `null` enquanto não houver consulta.
- `responsavel_nome`, `responsavel_email` e `responsavel_telefone` são o **contato do cliente** (a pessoa do lado da empresa cliente; nas telas, "Contato do cliente"). Não confunda com `colaborador_responsavel_id` e `colaborador_responsavel_nome`: a pessoa **da equipe** que cuida dos documentos desta empresa (veja "Meus documentos"). Ficam `null` sem colaborador responsável.
- A ficha da **conta** (`GET /conta`) tem os mesmos campos, sem `id_externo`, `ativa` e `cnpj_origem`, e com `nicho` (ramo da empresa).

> A confirmar: `situacao_em` é uma coluna de data. O servidor não converte datas (`postgres.js`), então a resposta sai como ISO com hora (`2020-01-15T00:00:00.000Z`). A tela `dataCurta` formata no fuso de São Paulo, o que pode mostrar o dia anterior. Não foi conferido no navegador.

### GET /empresas-clientes/{id}

- Perfis: permissão `clientes.ver` (e token da conta).
- Requisição: `curl $BASE/empresas-clientes/<id> -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: a ficha da empresa cliente (acima).
- Erros: `403 sem_permissao`, `404 nao_encontrado` (não existe ou é de outra conta).

### PATCH /empresas-clientes/{id}

- Perfis: permissão `clientes.editar` (e token da conta). Para mexer em `colaborador_responsavel_id`, também é preciso `documentos.gerenciar` ou ser o Dono (só `clientes.editar` não basta, para ninguém se nomear responsável e ganhar acesso aos documentos). O token da conta também pode.
- Corpo (envie só o que muda, ao menos um): `nome` (2 a 300 caracteres), `cnpj` (informa ou troca), `responsavel_nome` (até 200), `responsavel_email`, `responsavel_telefone`. `null` apaga o contato. `colaborador_responsavel_id`: UUID de um usuário **da equipe e ativo** da conta; `null` tira o colaborador responsável.
- Requisição: `curl -X PATCH $BASE/empresas-clientes/<id> -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nome": "Matriz", "responsavel_email": "compras@exemplo.com" }'`
- Resposta `200`: a ficha da empresa cliente, já com as mudanças.
- Efeito: ao informar ou trocar o `cnpj`, a API consulta a Receita (com cache), grava os dados novos, põe `cnpj_origem = administrador` e zera `dados_receita_em` até gravar a consulta. Com a Receita fora do ar, o CNPJ é salvo e os dados ficam pendentes. Mandar o mesmo CNPJ que a empresa já tem não altera os dados da Receita gravados. Mandar o `nome` não troca a razão social, que continua em `razao_social`.
- Bloqueio: com `bloquear_cnpj_irregular` ligado, trocar para um CNPJ irregular dá `409 cnpj_irregular`.
- Efeito do colaborador responsável: ele sobe e organiza os documentos da empresa mesmo sem a permissão `documentos.gerenciar`. O campo volta a `null` sozinho, por gatilho no banco, quando a pessoa é desativada ou vira cliente.
- Erros: `400 validacao` (campo inválido, nada para alterar, ou `colaborador_responsavel_id` que não é de alguém ativo da equipe), `400 cnpj_invalido`, `403 sem_permissao` (inclui mexer no colaborador responsável sem `documentos.gerenciar`), `404 nao_encontrado`, `409 cnpj_ja_cadastrado`, `409 cnpj_irregular`.

> Atenção: a consulta à Receita e o `POST /empresas-clientes/nova` não têm limite próprio. Valem só o limite de requisições da conta e o tempo máximo de 3 segundos por consulta.

> Atenção: ao trocar o CNPJ com a Receita fora do ar (em `PATCH /empresas-clientes/{id}` e em `PATCH /conta`), o código zera só `dados_receita_em`. Razão social, situação e endereço do CNPJ antigo continuam gravados até a rotina de preenchimento ou o botão "Atualizar da Receita" gravar os do novo. O código não limpa esses campos.

### POST /empresas-clientes/{id}/cnpj/atualizar

- Perfis: só o Operador (papel `Dono`) ou token da conta. Quem tem só `clientes.editar`, como o Colaborador com essa permissão ligada, recebe `403`. Limite: 5 por hora por conta, somados com `POST /conta/cnpj/atualizar` (`429 limite_tentativas`).
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/empresas-clientes/<id>/cnpj/atualizar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: a ficha da empresa cliente com os dados novos.
- Efeito: consulta a Receita **sem usar o cache** e grava os campos da lista fixa. O bloqueio de CNPJ irregular não vale aqui: a situação só é atualizada.
- Erros: `400 validacao` (a empresa ainda não tem CNPJ; `campo: "cnpj"`), `403 sem_permissao`, `404 nao_encontrado`, `429 limite_tentativas`, `502 servico_cnpj`.

### GET /conta

- Perfis: só o Operador (papel `Dono`) ou token da conta. Não confunda com `GET /admin/conta` (dados e marca da conta, permissão `admin.conta`): este traz a ficha com o CNPJ e os dados da Receita.
- Requisição: `curl $BASE/conta -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  { "id": "…", "nome": "Empresa Exemplo", "nicho": "Suporte de TI", "cnpj": "11222333000181", "razao_social": "EMPRESA EXEMPLO 11222333 LTDA",
    "situacao_cadastral": "ATIVA", "situacao": "regular", "dados_receita_em": "2026-12-13T15:00:00.000Z",
    "responsavel_nome": "Ana Dona", "…": "demais campos da ficha" }
  ```
- Erros: `403 sem_permissao`.

### PATCH /conta

- Perfis: só o Operador (papel `Dono`) e o token da conta. O Colaborador recebe `403`.
- Corpo (envie só o que muda, ao menos um): `nome` (2 a 120 caracteres), `nicho` (até 200; `null` apaga), `responsavel_nome`, `responsavel_email`, `responsavel_telefone` e `cnpj`.
- Requisição: `curl -X PATCH $BASE/conta -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nicho": "Suporte de TI", "cnpj": "11222333000181" }'`
- Resposta `200`: a ficha da conta.
- Efeito: ao informar ou trocar o `cnpj`, consulta a Receita (com cache) e grava os dados. Sem `nicho` no corpo e sem `nicho` gravado, ele recebe a descrição do CNPJ principal (CNAE). **Não confere se outra conta já usa o CNPJ.** Não há bloqueio por CNPJ irregular na conta.
- É assim que as contas criadas antes do CNPJ (como a do Grupo Silva) recebem o CNPJ.
- Erros: `400 validacao`, `400 cnpj_invalido`, `403 sem_permissao`.

### POST /conta/cnpj/atualizar

- Perfis: só o Operador (papel `Dono`) ou token da conta. Limite: 5 por hora por conta, somados com a atualização das empresas clientes.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/conta/cnpj/atualizar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: a ficha da conta com os dados novos. Consulta a Receita sem usar o cache.
- Erros: `400 validacao` (a conta ainda não tem CNPJ: o Dono informa primeiro), `403 sem_permissao`, `429 limite_tentativas`, `502 servico_cnpj`.

> Estado: coberto por `tests/api/cnpj.test.mjs` (provedor `falso`). Falta rodar com a BrasilAPI de verdade e contra a homologação na nuvem: a migration do CNPJ só foi aplicada no Supabase local.

## Meus documentos

Fase 1 (desenho: `docs/designs/meus-documentos.md`; código: `servidor/rotas/documentos.js` e `compartilhado/documentos.js`). Cada empresa cliente tem uma árvore de pastas e os documentos dela. O Operador (papel `Dono`) monta um **modelo de pastas** que vale para todas as empresas clientes da conta. A pasta que vem do modelo ("pasta do modelo") não se renomeia, não se move e não vai para a lixeira dentro da empresa. A pasta criada só para uma empresa é a "pasta extra". A fase 2 (espelho no Google Drive) não existe: só está no desenho.

Regras que valem para todas as rotas desta seção:

- **Token da conta:** recusado em todas (`403 sem_permissao`). Só sessão de usuário.
- **Quem pode o quê.** Pessoa da empresa cliente: só na própria empresa. Vê, baixa, envia, renomeia, move e manda documentos para a lixeira. Não cria pasta, não vê a lixeira e não restaura. Equipe: `documentos.gerenciar`, o papel `Dono` ou ser o **colaborador responsável** da empresa dá todos os poderes, menos apagar de vez. `documentos.gerenciar` implica ver. `documentos.ver` só vê (inclusive a lixeira). Apagar de vez é só do Dono. O colaborador responsável vê e gerencia a árvore e a lixeira da empresa dele, mas não apaga de vez.
- **Conferência da empresa em toda rota por item.** A API carrega a pasta ou o documento e confere a empresa. Para a pessoa da empresa cliente, item de outra empresa, ou item que está na lixeira, responde `404` (nunca `403`). Para a equipe sem permissão, `403 sem_permissao`.
- **Mover** só aceita destino da mesma empresa e fora da lixeira; senão `404`.
- **Nomes.** Pasta: de 1 a 120 caracteres. Documento: de 1 a 255. Espaços das pontas saem e espaços repetidos viram um. Não aceita `.` nem `..`, barras (`/` e `\`) nem caracteres de controle (`400 validacao`, com o `campo`). O nome da pasta é único entre as pastas irmãs fora da lixeira, sem diferenciar maiúsculas (`409 nome_em_uso`). Documentos da mesma pasta podem ter o mesmo nome.
- **Toda escrita grava um evento** em `tickets.documentos_eventos`, na mesma transação (fila de saída da fase 2; hoje ninguém a consome).
- **Armazenamento.** No banco, comprimido sem perda (`tickets.documentos_arquivos`, desde 22/12/2026). Os antigos podem estar só no bucket `documentos-clientes`, até rodar `scripts/comprimir-documentos.mjs`. Download por link de 5 minutos.

Objetos devolvidos:

```json
{ "id": "…", "pasta_id": "…", "nome": "contrato.pdf", "tamanho_bytes": 20480, "tipo_mime": "application/pdf", "origem": "sistema",
  "criado_em": "2026-12-14T12:00:00.000Z", "enviado_por": { "id": "…", "nome": "Maria Cliente" } }
```

`enviado_por` é `null` quando não há autor. `origem` é sempre `sistema`. Pasta (criar, renomear, mover): `{ "id", "empresa_cliente_id", "pai_id", "nome", "modelo_id", "do_modelo", "criado_em", "lixeira_em" }`, em que `do_modelo` é `true` quando `modelo_id` não é nulo.

### GET /documentos/modelo

- Perfis: só o Operador (papel `Dono`).
- Requisição: `curl $BASE/documentos/modelo -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: a árvore do modelo (sem as pastas arquivadas) e quantas empresas clientes ele alcança. Irmãs saem por `ordem` e depois por nome.
  ```json
  { "pastas": [{ "id": "…", "pai_id": null, "nome": "Contratos", "ordem": 1, "criado_em": "…", "subpastas": [{ "id": "…", "pai_id": "…", "nome": "Assinados", "ordem": 1, "criado_em": "…", "subpastas": [] }] }],
    "empresas_clientes": 12 }
  ```
- Erros: `403 sem_permissao`.

### POST /documentos/modelo/pastas

- Perfis: só o Operador.
- Corpo: `nome`* (até 120), `pai_id` (pasta do modelo; ausente ou `null` = raiz), `ordem` (inteiro; padrão: a próxima entre as irmãs).
- Requisição: `curl -X POST $BASE/documentos/modelo/pastas -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nome": "Contratos" }'`
- Resposta `201`: `{ "id", "pai_id", "nome", "ordem", "criado_em", "pastas_criadas": 12 }`. `pastas_criadas` é quantas pastas reais nasceram, uma por empresa cliente.
- Efeito: a pasta nasce em todas as empresas clientes da conta, inclusive nas que já existiam (função `tickets.materializar_modelo`). Se a empresa já tem uma pasta extra com o mesmo nome no mesmo lugar, essa pasta é **adotada** (ganha o vínculo com o modelo) em vez de criar outra.
- Erros: `400 validacao`, `403 sem_permissao`, `404 nao_encontrado` (`pai_id` que não existe no modelo), `409 nome_em_uso` (já existe pasta irmã com esse nome no modelo).

### PATCH /documentos/modelo/pastas/{id}

- Perfis: só o Operador.
- Corpo (ao menos um): `nome`, `pai_id` (`null` leva para a raiz), `ordem`.
- Requisição: `curl -X PATCH $BASE/documentos/modelo/pastas/<id> -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nome": "Contratos assinados" }'`
- Resposta `200`: `{ "id", "pai_id", "nome", "ordem", "criado_em" }`.
- Efeito: renomear ou mover vale em todas as empresas clientes. Antes de aplicar, a API confere se o novo nome ou lugar colide com outra pasta (extra) em alguma empresa. Se colidir, recusa tudo.
- Erros: `400 validacao`, `403 sem_permissao`, `404 nao_encontrado` (pasta ou novo pai fora do modelo), `409 nome_em_uso` (a mensagem lista as empresas onde o nome colide, até 5 e "e mais N"), `409 movimento_invalido` (mover para dentro dela mesma ou de uma subpasta).

### POST /documentos/modelo/pastas/{id}/arquivar

- Perfis: só o Operador.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/documentos/modelo/pastas/<id>/arquivar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "pastas_modelo": 2, "para_lixeira": 9, "viraram_extras": 3 }`.
- Efeito: tira do modelo a pasta e as subpastas dele. Em cada empresa, de baixo para cima: a pasta sem documento e sem subpasta fora da lixeira vai para a lixeira e vira pasta extra (pode ser restaurada); as outras ficam e viram pastas extras. Um único `lixeira_lote` por operação. Não apaga documento. **Não há "desarquivar"** na fase 1.
- Erros: `403 sem_permissao`, `404 nao_encontrado` (já arquivada ou inexistente).

### GET /meus-documentos

- Perfis: só a pessoa da empresa cliente (a empresa vem da sessão; a rota não recebe id).
- Requisição: `curl $BASE/meus-documentos -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  { "empresa": { "id": "…", "nome": "Padaria Exemplo" },
    "pastas": [{ "id": "…", "pai_id": null, "nome": "Contratos", "modelo_id": "…", "do_modelo": true, "criado_em": "…",
                 "arquivos": 3, "ultimo_envio_em": "2026-12-14T12:00:00.000Z",
                 "documentos": [ { "id": "…", "pasta_id": "…", "nome": "contrato.pdf", "tamanho_bytes": 20480, "tipo_mime": "application/pdf", "origem": "sistema", "criado_em": "…", "enviado_por": { "id": "…", "nome": "Maria Cliente" } } ],
                 "subpastas": [] }],
    "permissoes": { "enviar": true, "organizar": true, "criar_pasta": false, "ver_lixeira": false, "restaurar": false, "apagar_de_vez": false, "responsavel": false } }
  ```
  - `pastas` é a árvore fora da lixeira. As pastas do modelo vêm primeiro, pela ordem do modelo; as extras vêm no fim, por nome. Documentos saem por nome.
  - `arquivos` e `ultimo_envio_em` contam a pasta e **todas as subpastas** (recursivo). Pasta vazia: `0` e `null`.
  - `permissoes` diz o que a sessão pode fazer; as telas mostram as ações por ela.
- Erros: `403 sem_permissao` (token da conta, ou sessão que não é de cliente: a equipe usa a rota abaixo).

### GET /empresas-clientes/{id}/documentos

- Perfis: equipe com `documentos.ver` ou `documentos.gerenciar`, o Dono ou o colaborador responsável da empresa. A pessoa da empresa cliente também pode, só na própria empresa (outra empresa: `404`).
- Requisição: `curl $BASE/empresas-clientes/<id>/documentos -H "Authorization: Bearer $TOKEN"`
- Usada pelo botão "Ver pastas" da aba Clientes (18/12/2026): a tela é a mesma de Meus documentos, para a empresa escolhida, e as pastas valem os mesmos poderes de `permissoes` (a equipe também envia e organiza, se tiver `documentos.gerenciar`, for o Operador ou o responsável).
- Resposta `200`: o mesmo formato de `GET /meus-documentos`. Para a equipe, `empresa` traz também `colaborador_responsavel_id`, e `permissoes.responsavel` diz se a sessão é a responsável.
- Erros: `403 sem_permissao`, `404 nao_encontrado`.

### GET /empresas-clientes/{id}/documentos/lixeira

- Perfis: equipe com `documentos.ver` ou `documentos.gerenciar`, o Dono ou o colaborador responsável. A pessoa da empresa cliente recebe `403` (a lixeira fica com a equipe).
- Requisição: `curl $BASE/empresas-clientes/<id>/documentos/lixeira -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  { "pastas": [{ "id": "…", "pai_id": "…", "nome": "Rascunhos", "lixeira_em": "…", "lixeira_lote": "…", "pai_na_lixeira": false, "arquivos": 2 }],
    "documentos": [{ "id": "…", "pasta_id": "…", "nome": "contrato.pdf", "tamanho_bytes": 20480, "tipo_mime": "application/pdf", "origem": "sistema", "criado_em": "…",
                     "enviado_por": { "id": "…", "nome": "Maria Cliente" }, "pasta_nome": "Contratos", "pasta_na_lixeira": false,
                     "lixeira_em": "…", "lixeira_lote": "…", "lixeira_por": { "id": "…", "nome": "Rita Equipe" } }],
    "permissoes": { "enviar": true, "organizar": true, "criar_pasta": true, "ver_lixeira": true, "restaurar": true, "apagar_de_vez": false, "responsavel": false } }
  ```
  Lista do mais recente para o mais antigo. Itens do mesmo `lixeira_lote` foram juntos para a lixeira.
- Erros: `403 sem_permissao`, `404 nao_encontrado`.

### POST /empresas-clientes/{id}/pastas

- Perfis: equipe com `documentos.gerenciar`, o Dono ou o colaborador responsável da empresa.
- Corpo: `nome`* (até 120), `pai_id` (pasta da mesma empresa, fora da lixeira; ausente ou `null` = raiz). Pode ficar dentro de uma pasta do modelo.
- Requisição: `curl -X POST $BASE/empresas-clientes/<id>/pastas -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nome": "Fotos da obra", "pai_id": "<id-da-pasta>" }'`
- Resposta `201`: o objeto pasta (`do_modelo: false`).
- Erros: `400 validacao`, `403 sem_permissao`, `404 nao_encontrado` (empresa ou `pai_id`), `409 nome_em_uso`.

### POST /pastas-documentos/{id}/arquivos

- Perfis: pessoa da empresa cliente (só da própria empresa), equipe com `documentos.gerenciar`, o Dono ou o colaborador responsável.
- Corpo: `multipart/form-data`, campo `arquivo` (de 1 a 10 arquivos). Mesmos limites, tipos aceitos e conferência de conteúdo de `POST /tickets/{id}/anexos`: o tamanho máximo por arquivo é o `tamanho_max_anexo_mb` da conta (padrão 20 MB; o bucket aceita até 50 MB).
- Requisição: `curl -X POST $BASE/pastas-documentos/<id>/arquivos -H "Authorization: Bearer $TOKEN" -F "arquivo=@contrato.pdf"`
- Resposta `201`: `{ "dados": [ <objeto documento> ] }`.
- Efeito: o nome do arquivo vira o nome do documento (se tiver barras ou caracteres de controle, a API troca por `_`). Pasta na lixeira: `404`.
- Erros: `400 validacao` (sem arquivo, mais de 10, tipo não aceito, conteúdo que não confere), `403 sem_permissao`, `404 nao_encontrado`, `413 anexo_grande_demais`.

O arquivo e a linha do documento entram na mesma transação: se falhar, nada fica gravado.

### PATCH /pastas-documentos/{id}

- Perfis: equipe com `documentos.gerenciar`, o Dono ou o colaborador responsável. Só pasta extra. A pessoa da empresa cliente recebe `403`.
- Corpo (ao menos um): `nome`, `pai_id` (`null` leva para a raiz).
- Requisição: `curl -X PATCH $BASE/pastas-documentos/<id> -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "nome": "Fotos da obra 2026" }'`
- Resposta `200`: o objeto pasta.
- Erros: `400 validacao`, `403 sem_permissao`, `404 nao_encontrado` (pasta, pasta na lixeira ou destino), `409 pasta_do_modelo`, `409 nome_em_uso`, `409 movimento_invalido`.

### POST /pastas-documentos/{id}/lixeira

- Perfis: equipe com `documentos.gerenciar`, o Dono ou o colaborador responsável. Só pasta extra.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/pastas-documentos/<id>/lixeira -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "lote": "…", "pastas": 2, "documentos": 5 }` (quantas pastas e documentos foram para a lixeira).
- Efeito: em cascata. A pasta, as subpastas e os documentos fora da lixeira recebem o mesmo `lixeira_em` e o mesmo `lixeira_lote`. Nada é apagado.
- Erros: `403 sem_permissao`, `404 nao_encontrado` (inclui pasta que já está na lixeira), `409 pasta_do_modelo` (a pasta, ou alguma subpasta, é do modelo).

### POST /pastas-documentos/{id}/restaurar

- Perfis: equipe com `documentos.gerenciar`, o Dono ou o colaborador responsável. A pessoa da empresa cliente recebe `404` (o item na lixeira não existe para ela).
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/pastas-documentos/<id>/restaurar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "pastas": 3, "documentos": 5 }`.
- Efeito: restaura o lote inteiro da pasta e também as pastas acima dela que estiverem na lixeira.
- Erros: `403 sem_permissao`, `404 nao_encontrado`, `409 fora_da_lixeira`, `409 nome_em_uso` (já existe pasta irmã com esse nome fora da lixeira).

### DELETE /pastas-documentos/{id}

- Perfis: só o Operador (papel `Dono`). Só pasta que está na lixeira.
- Requisição: `curl -X DELETE $BASE/pastas-documentos/<id> -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "pastas": 2, "documentos": 5 }`.
- Efeito: apaga de vez, em cascata: a pasta, as subpastas, os documentos (linhas, arquivos no banco e, nos antigos, objetos do Storage) e grava um evento por item. A remoção no Storage roda dentro da transação: se falhar, nada é apagado do banco e dá para tentar de novo. Só vale se **toda** a subárvore já está na lixeira.
- Erros: `403 sem_permissao`, `404 nao_encontrado`, `409 fora_da_lixeira` (a pasta, ou alguma subpasta, não está na lixeira), `502 erro_storage`.

### GET /documentos/{id}/link

- Perfis: quem vê a empresa do documento (pessoa da empresa cliente, equipe com `documentos.ver`/`gerenciar`, o Dono ou o colaborador responsável).
- Requisição: `curl $BASE/documentos/<id>/link -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "url": "https://<seu-servidor>/api/v1/documentos/<id>/arquivo?token=<token>", "expira_em": "2026-12-14T12:05:00.000Z", "nome": "contrato.pdf" }`. A URL vale 5 minutos e força o download.
- Documento ainda só no Storage: a `url` é a assinada do Supabase (`…/storage/v1/object/sign/documentos-clientes/…`), também de 5 minutos.
- Erros: `403 sem_permissao`, `404 nao_encontrado` (inclui documento na lixeira, para a pessoa da empresa cliente), `502 erro_storage` (só arquivo no Storage).

### GET /documentos/{id}/arquivo

- Perfis: rota pública, sem `Authorization`. Quem tem a URL de `GET /documentos/{id}/link` baixa.
- Parâmetro: `token`* (assinado, 5 minutos, só daquele documento e daquela conta). Não serve como sessão, e a sessão não serve como token.
- Requisição: `curl -OJ "$BASE/documentos/<id>/arquivo?token=<token>"`
- Resposta `200`: os bytes originais, com `Content-Type` do documento, `Content-Disposition: attachment; filename*=UTF-8''contrato.pdf`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox; default-src 'none'`, `Cache-Control: private, no-store` e `Referrer-Policy: no-referrer`.
- Erros: `401` (sem token, vencido, de outro documento ou de outro tipo), `404 nao_encontrado` (apagado de vez ou sem arquivo no banco), `500 erro_interno` (conteúdo não confere com o SHA-256).

> Atenção: a rota não confere a lixeira de novo. Um link já emitido vale até vencer.

### PATCH /documentos/{id}

- Perfis: pessoa da empresa cliente (só da própria empresa), equipe com `documentos.gerenciar`, o Dono ou o colaborador responsável.
- Corpo (ao menos um): `nome`, `pasta_id` (pasta de destino da mesma empresa, fora da lixeira; todo documento fica numa pasta, então `null` dá `400`).
- Requisição: `curl -X PATCH $BASE/documentos/<id> -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "pasta_id": "<id-da-pasta>" }'`
- Resposta `200`: o objeto documento.
- Erros: `400 validacao`, `403 sem_permissao`, `404 nao_encontrado` (documento, documento na lixeira ou pasta de destino).

### POST /documentos/{id}/lixeira

- Perfis: os mesmos de `PATCH /documentos/{id}`.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/documentos/<id>/lixeira -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "lote": "…" }`.
- Erros: `403 sem_permissao`, `404 nao_encontrado` (inclui documento que já está na lixeira).

### POST /documentos/{id}/restaurar

- Perfis: equipe com `documentos.gerenciar`, o Dono ou o colaborador responsável. A pessoa da empresa cliente recebe `404`.
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/documentos/<id>/restaurar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "pastas_restauradas": 1 }`.
- Efeito: restaura o documento e **só a cadeia de pastas** acima dele que estiver na lixeira (não o lote inteiro da pasta).
- Erros: `403 sem_permissao`, `404 nao_encontrado`, `409 fora_da_lixeira`, `409 nome_em_uso` (a pasta a restaurar colide com uma irmã).

### DELETE /documentos/{id}

- Perfis: só o Operador (papel `Dono`). Só documento que está na lixeira.
- Requisição: `curl -X DELETE $BASE/documentos/<id> -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "apagado": true }`.
- Efeito: apaga a linha, o arquivo (no banco e, nos antigos, no Storage) e grava o evento `documento_apagado`. É o jeito de atender um pedido de exclusão (LGPD).
- Erros: `403 sem_permissao`, `404 nao_encontrado`, `409 fora_da_lixeira`, `502 erro_storage`.

> Atenção: `documentos_eventos` não tem prazo de retenção. Cresce sem limpeza e, na fase 1, ninguém lê a fila (pendência de engenharia).

> Verificação (14/12/2026): `npm run test:unit` 92/92 (14 testes em `tests/unit/documentos.test.js`). pgTAP `09_documentos.test.sql` (27 testes) na homologação: 138/138 no total, rodando a migration dentro de uma transação desfeita, antes da aplicação definitiva. `tests/api/documentos.test.mjs` contra a homologação: o teste principal (modelo, envio, isolamento, lixeira, apagar de vez e eventos) passou. A recusa do token da conta deu `401` na homologação, porque o token de teste só existe no banco local: a recusa `403` não foi provada lá. O resto da suíte de API e os testes no Docker local não rodaram (falta de memória).

## Aba Clientes

Desde 18/12/2026 (decisão `docs/decisoes/0026-aba-clientes-e-uma-pm-por-empresa.md`; código em `servidor/rotas/clientes.js` e `servidor/pmDaEmpresa.js`; contas puras em `compartilhado/clientes.js` e `compartilhado/saudeCliente.js`). A tela Clientes mostra uma linha por empresa cliente, com a PM, o cadastro e a situação, e abre a ficha numa gaveta. As cinco rotas abaixo servem essa tela. O cliente (perfil `cliente`) recebe `403` em todas.

> A migration `20261224000100_aba_clientes.sql` foi aplicada na homologação em 18/12/2026.

Regras que valem para as cinco:

- **Uma PM por empresa.** A PM é quem está na carteira da empresa e tem o cargo Project Manager. A tela mostra uma só. Quem dá a segunda PM à empresa (pela carteira ou pelo cargo) recebe `409 pm_unica`; veja "PUT /empresas-clientes/{id}/atendentes" em `docs/api/cargos-e-carteira.md`.
- **Situação do cliente** (`situacao` e `motivos`): `em_dia`, `atencao`, `em_risco` ou `inativa` (empresa desativada). Em risco: chamado com prazo vencido, ou o dobro da cadência de contato sem falar com o cliente. Atenção: sem PM, cadastro abaixo de 70% ou cadência passada. `motivos` diz o porquê em texto. O convite que ainda não virou empresa vem com `situacao: "convite"`.
- **Cadastro** (`cadastro_pct`): percentual de 14 campos preenchidos (CNPJ, dados da Receita, nome, e-mail e telefone do contato, produto, função contratada, início e renovação do contrato, WhatsApp comercial, link do grupo, canal e horário preferidos e próxima reunião).

### GET /empresas-clientes/painel

- Perfis: o time com `clientes.ver` (Colaborador com a permissão, Operador e token da conta). Cliente: `403`.
- Parâmetros (todos opcionais): `aba` (`todos`, `carteira` [as empresas em que quem pede está na carteira], `novos`, `sem_pm`, `convite_pendente`), `indicador` (`aceitaram`, `sem_pm`, `atencao`, `convite_pendente`, `ativos`), `busca` (empresa, razão social, CNPJ com ou sem máscara, nome ou e-mail do contato), `pm_id` (id da PM ou `sem`), `produto` (`terceirizacao_comercial` ou `terceirizacao_marketing`), `situacao` (`em_dia`, `atencao`, `em_risco` ou `inativa`), `ordenar` (`aceite`, o padrão, `sem_contato`, `nome` ou `-nome`), `pagina` e `por_pagina`.
- Requisição: `curl "$BASE/empresas-clientes/painel?aba=sem_pm&ordenar=nome" -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  { "dados": [{
      "id": "c1500000-0000-4000-8000-0000000000e1", "tipo": "empresa", "nome": "Padaria Exemplo", "razao_social": "PADARIA EXEMPLO LTDA", "cnpj": "11222333000181",
      "ativa": true, "novo": true, "contato": { "nome": "Maria Souza", "email": "maria@exemplo.com" },
      "pm": null, "encarregados": [{ "id": "c1500000-0000-4000-8000-0000000000a2", "nome": "Carlos Lima" }], "na_minha_carteira": false,
      "produto": "terceirizacao_comercial", "cadastro_pct": 43, "convite_aceito_em": "2026-12-18T12:00:00.000Z", "pessoas_com_acesso": 1, "convite_pendente": false,
      "chamados_abertos": 2, "contatos_abertos": 0, "ultimo_contato_em": null, "ve_documentos": true,
      "situacao": "atencao", "motivos": ["Sem PM", "Cadastro em 43%"] }],
    "total": 1, "convites": 0, "pagina": 1, "por_pagina": 25,
    "indicadores": { "aceitaram": 1, "sem_pm": 1, "atencao": 1, "convite_pendente": 0, "ativos": 1 },
    "pms": [{ "id": "c1500000-0000-4000-8000-0000000000a1", "nome": "Ana Prado" }], "pode_definir_pm": true }
  ```
- `dados` traz uma linha por empresa **e**, só para o Operador (desde 18/12/2026), uma linha por convite de cliente que ainda não virou empresa (`tipo: "convite"`, `id` no formato `convite:<id>`, `convite_enviado_em`, `convite_expira_em`, sem `pm` nem contagens). `novo` é verdadeiro quando a empresa aceitou o convite e o Operador ainda não abriu a ficha nem definiu a PM. `encarregados` são as pessoas da carteira com o cargo Encarregado. `ultimo_contato_em` é a última mensagem pública do time num chamado ou num contato da empresa. `ve_documentos` (desde 18/12/2026) diz se quem pede pode abrir as pastas daquela empresa: o Operador, o colaborador responsável por ela ou quem tem `documentos.ver` ou `documentos.gerenciar` (mesma regra de `GET /empresas-clientes/{id}/documentos`). A tela usa o campo para mostrar o botão "Ver pastas". Só as linhas de empresa trazem o campo. A linha de convite traz `email_devolvido_motivo` (desde 23/12/2026: `recusado`, `caixa_cheia`, `bloqueado` ou `null`); quando preenchido, `motivos` explica a devolução no lugar de "Aguardando o aceite do convite". `convites` conta, dentro de `total`, as linhas `tipo: "convite"` do resultado filtrado; a tela escreve "3 clientes e 1 convite". Para o Colaborador, `convites_pendentes` e a situação de convite vêm zerados: convite é assunto só do Operador.
- `indicadores` contam a conta inteira, sem os filtros. `pms` lista quem pode ser PM (ativos, da equipe, com o cargo Project Manager). `pode_definir_pm` é verdadeiro só para o Operador e o token da conta.
- Erros: `400 validacao` (`aba`, `indicador`, `produto`, `situacao` ou `ordenar` fora da lista; `pm_id` que não é id nem `sem`), `403 sem_permissao`.

### GET /empresas-clientes/{id}/ficha

- Perfis: o time com `clientes.ver`. Cliente: `403`. Quando o Operador abre a ficha de uma empresa que aceitou o convite, a API grava `ficha_vista_em` e a etiqueta "Novo" some. Os convites pendentes da empresa só vêm para o Operador (desde 18/12/2026); para o Colaborador a lista é vazia. Cada item de `convites` traz `id`, `nome`, `email`, `criado_em`, `expira_em` e, desde 23/12/2026, `email_devolvido_motivo` (`recusado`, `caixa_cheia`, `bloqueado` ou `null`).
- Parâmetros: `id` da empresa cliente, na rota.
- Requisição: `curl $BASE/empresas-clientes/<id>/ficha -H "Authorization: Bearer $TOKEN"`
- Resposta `200` (resumida; `cliente` tem o mesmo formato de uma linha do painel):
  ```json
  { "cliente": { "id": "c1500000-0000-4000-8000-0000000000e1", "nome": "Padaria Exemplo", "pm": { "id": "c1500000-0000-4000-8000-0000000000a1", "nome": "Ana Prado" }, "situacao": "em_dia", "motivos": ["Último contato há 2 dias"] },
    "cadastro": { "pct": 71, "faltam": ["Produto", "Função contratada", "Link do grupo do projeto", "Horário preferido"] },
    "empresa": { "id": "c1500000-0000-4000-8000-0000000000e1", "nome": "Padaria Exemplo", "cnpj_origem": "cliente", "cnpj": "11222333000181", "razao_social": "PADARIA EXEMPLO LTDA" },
    "informacoes": { "produto": null, "funcao_contratada": null, "contrato_inicio_em": "2026-11-01", "contrato_renovacao_em": "2027-11-01", "whatsapp_comercial": "(11) 99999-0000",
      "link_grupo_projeto": null, "canal_preferido": "whatsapp", "horario_preferido": null, "cadencia_contato_dias": 7, "proxima_reuniao_em": null, "anotacoes_internas": null },
    "checklist": [{ "item": "convite_aceito", "rotulo": "Convite aceito", "automatico": true, "feito": true, "feito_por": null, "feito_em": null },
                  { "item": "reuniao_boas_vindas", "rotulo": "Reunião de boas-vindas", "automatico": false, "feito": true, "feito_por": "Ana Prado", "feito_em": "2026-12-18T15:00:00.000Z" }],
    "linha_do_tempo": [{ "tipo": "pm", "em": "2026-12-18T14:00:00.000Z", "texto": "Joana Alves definiu Ana Prado como PM", "chamado_id": null, "contato_id": null }],
    "pessoas": [{ "id": "c1500000-0000-4000-8000-0000000000b1", "nome": "Maria Souza", "email": "maria@exemplo.com", "telefone": "11999990000", "cargo_na_empresa": "Sócia", "ativo": true, "criado_em": "2026-12-18T12:00:00.000Z", "ultimo_acesso_em": null }],
    "convites": [], "pode_editar": true, "pode_definir_pm": true, "pms": [{ "id": "c1500000-0000-4000-8000-0000000000a1", "nome": "Ana Prado" }] }
  ```
- `empresa` traz os dados da Receita no mesmo formato de `GET /empresas-clientes/{id}`. `informacoes` é a parte que o time preenche e o cliente nunca vê. `checklist` tem seis itens: `convite_aceito`, `cnpj_conferido` e `pm_definida` (o sistema calcula, `automatico: true`) e `reuniao_boas_vindas`, `whatsapp_conectado` e `primeiro_relatorio` (a pessoa marca). `linha_do_tempo` traz até 60 acontecimentos, do mais novo para o mais velho: `aceite`, `pm`, `checklist`, `chamado_aberto`, `chamado_encerrado`, `contato_aberto` e `contato_encerrado`. **Os chamados seguem a visibilidade de quem pede** (a mesma regra de `GET /tickets`); os contatos aparecem para todo o time. `pode_editar` é verdadeiro para o Operador, o token da conta e a PM da empresa. `pms` só vem preenchida para quem pode definir a PM.
- Erros: `403 sem_permissao`, `404 nao_encontrado` (não existe ou é de outra conta).

### PATCH /empresas-clientes/{id}/informacoes

- Perfis: o Operador, o token da conta e a PM da empresa. Os outros do time recebem `403` ("Só o Operador e a PM desta empresa mudam estas informações.").
- Corpo: só os campos que mudam; `null` ou texto vazio apaga. `produto` (`terceirizacao_comercial` ou `terceirizacao_marketing`), `funcao_contratada` (`sdr`, `closer` ou `vendedor`), `contrato_inicio_em` e `contrato_renovacao_em` (`AAAA-MM-DD`; a renovação não pode ser antes do início), `whatsapp_comercial` (telefone), `link_grupo_projeto` (começa com `https://` ou `http://`, até 500 caracteres), `canal_preferido` (`whatsapp`, `email`, `ligacao` ou `reuniao`), `horario_preferido` (até 120), `cadencia_contato_dias` (inteiro de 1 a 90), `proxima_reuniao_em` (data e hora ISO 8601) e `anotacoes_internas` (até 5000).
- Requisição:
  ```
  curl -X PATCH $BASE/empresas-clientes/<id>/informacoes -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
    -d '{ "produto": "terceirizacao_marketing", "cadencia_contato_dias": 15 }'
  ```
- Resposta `200`: a ficha inteira, no formato de `GET /empresas-clientes/{id}/ficha`.
- Erros: `400 validacao` (`campo` com o nome do campo; corpo sem nenhum campo: `campo: "corpo"`, "Nada para alterar."), `403 sem_permissao`, `404 nao_encontrado`.

### PUT /empresas-clientes/{id}/checklist

- Perfis: o Operador, o token da conta e a PM da empresa. Os outros do time recebem `403`.
- Corpo: `item` (`reuniao_boas_vindas`, `whatsapp_conectado` ou `primeiro_relatorio`) e `feito` (`true` ou `false`). Os itens que o sistema calcula não se marcam.
- Requisição: `curl -X PUT $BASE/empresas-clientes/<id>/checklist -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "item": "reuniao_boas_vindas", "feito": true }'`
- Resposta `200`: a ficha inteira. Marcar e desmarcar ficam no histórico da empresa (linha do tempo). Repetir o mesmo valor não grava de novo.
- Erros: `400 validacao` (`item` fora da lista ou `feito` que não é booleano), `403 sem_permissao`, `404 nao_encontrado`.

### PUT /empresas-clientes/{id}/pm

- Perfis: só o Operador (papel `Dono`) e o token da conta. O Colaborador recebe `403` ("Só o Operador define a PM do cliente.").
- Corpo: `usuario_id`, o id da nova PM, ou `null` para deixar a empresa sem PM. Troca só a PM: o resto da carteira continua, e a PM anterior sai da carteira.
- Requisição: `curl -X PUT $BASE/empresas-clientes/<id>/pm -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "usuario_id": "c1500000-0000-4000-8000-0000000000a1" }'`
- Resposta `200`: a linha da empresa, no formato do painel, com o campo `pm` novo.
- Efeitos: grava a troca no histórico da empresa. Na **primeira vez** que a empresa tem PM e alguém do cliente com acesso, o cliente recebe "Sua PM é <nome>. Ela vai entrar em contato <canal>." no sino (`boas_vindas_pm`) e por e-mail; trocar a PM depois não manda de novo. O e-mail sai depois de gravar: se falhar, a troca vale. Desde 18/12/2026 os contatos abertos da PM anterior passam para a PM nova (antes continuavam com a antiga). Sem PM nova, voltam sem responsável e os Operadores recebem `contato_sem_pm`.
- Erros: `400 validacao` (`usuario_id`: "Escolha alguém ativo da equipe com o cargo Project Manager."), `403 sem_permissao`, `404 nao_encontrado` (empresa).

> Divergência do planejado: a importação de clientes por CSV e a edição dos produtos do FAQ por empresa deixaram de ter tela. As rotas da API que existem (`POST /empresas-clientes` e `PUT /empresas-clientes/{id}/produtos`) não mudaram.

## Sincronização com a plataforma de origem

`POST` só com o token da conta. Aceitam um objeto ou `{ "dados": [ ... ] }` com 1 a 500 itens. Criam ou atualizam pelo `id_externo`.

### POST /empresas-clientes

- Perfis: sistema.
- Corpo, por item: `id_externo` (obrigatório), `nome` (obrigatório), `ativa` (padrão `true`), `cnpj` (opcional) e `produtos` (opcional: lista de códigos de produto, o `id_externo` de `POST /produtos`).
  - `produtos` enviado **substitui** a lista de produtos da empresa (`[]` tira todos). `produtos` omitido **mantém** a lista que já existe.
  - Os produtos definem quais perguntas do FAQ os clientes da empresa veem.
  - `cnpj` enviado é gravado com `cnpj_origem = integracao`. Omitido (ou vazio), **mantém** o CNPJ que a empresa já tem. A API só confere os dígitos e a unicidade na conta; **não consulta a Receita no lote**. Quando o CNPJ é novo ou muda, `dados_receita_em` fica nulo e a rotina de preenchimento completa os dados depois.
  - O `nome` enviado continua sobrescrevendo o nome a cada envio. A razão social, quando existe, fica em `razao_social`.
- Requisição: `curl -X POST $BASE/empresas-clientes -H "Authorization: Bearer $TOKEN_CONTA" -H "Content-Type: application/json" -d '{ "dados": [{ "id_externo": "emp-001", "nome": "Empresa Exemplo", "cnpj": "11.222.333/0001-81", "produtos": ["terceirizacao"] }] }'`
- Resposta `200`: `{ "dados": [{ "id": "…", "id_externo": "emp-001", "nome": "Empresa Exemplo", "ativa": true, "cnpj": "11222333000181", "produtos": ["terceirizacao"] }] }`. `produtos` traz os códigos (`id_externo`) dos produtos da empresa. `cnpj` é `null` em empresa sem CNPJ.
- CNPJ inválido ou repetido **recusa o lote inteiro** (nada é gravado) e o `campo` do erro traz a posição do item, no formato `dados[3].cnpj`. Os erros de `nome` e `id_externo` continuam sem posição.
- Erros: `400 validacao` (inclui `produtos` que não é lista de textos), `400 cnpj_invalido` (`campo: "dados[N].cnpj"`), `400 produto_nao_encontrado` (código de produto não cadastrado), `403 sem_permissao`, `409 cnpj_ja_cadastrado` (`campo: "dados[N].cnpj"`: CNPJ repetido no lote ou já usado por outra empresa cliente da conta).

### GET /empresas-clientes

- Perfis: atendente, gestor, sistema.
- Parâmetros: nenhum. Lista todas as empresas da conta, ordenadas por nome (sem paginação).
- Requisição: `curl $BASE/empresas-clientes -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id": "…", "id_externo": "emp-001", "nome": "Empresa Exemplo", "ativa": true, "cnpj": "11222333000181", "situacao_cadastral": "ATIVA", "produtos": ["terceirizacao"] }] }`. `produtos` traz os códigos dos produtos da empresa (lista vazia se não tem nenhum). `cnpj` e `situacao_cadastral` são `null` quando a empresa não tem CNPJ ou ainda não tem dados da Receita. A ficha completa está em `GET /empresas-clientes/{id}`.
- Erros: `403 sem_permissao` (cliente).

> Divergência do planejado: rota não prevista no escopo. Criada para o filtro de empresa da fila de atendimento.

### POST /usuarios

- Perfis: sistema.
- Corpo, por item: `id_externo`, `nome`, `email`, `perfil` (`cliente`, `atendente`, `gestor`), `empresa_id_externo` (obrigatório para cliente; a empresa já precisa estar sincronizada), `ativo` (padrão `true`).
- E-mail: validado e gravado sem espaços e em minúsculas. Perfil: a plataforma de origem só define se a pessoa é cliente ou do time. Para quem já é do time, o perfil e o papel do Ticket são mantidos; cliente que passa a ser do time entra como atendente (Colaborador); quem vira cliente perde o papel e sai de todas as filas. O perfil `gestor` é aceito, mas cria Colaborador (a resposta traz perfil `atendente`; decisão 0022).
- Proteção do Operador (18/12/2026): item com `ativo: false` ou `perfil: "cliente"` para o Operador ativo da conta (mesmo `id_externo`) responde `409 dono_protegido`. Na sincronização em lote, esse erro recusa o **lote inteiro**. Sincronizar nome e e-mail do Operador continua valendo. Para desativar ou rebaixar o Operador, transfira o papel antes (`POST /equipe/transferir-dono`).
- Requisição: `curl -X POST $BASE/usuarios -H "Authorization: Bearer $TOKEN_CONTA" -H "Content-Type: application/json" -d '{ "id_externo": "u-100", "nome": "Maria Cliente", "email": "maria@exemplo.com", "perfil": "cliente", "empresa_id_externo": "emp-001" }'`
- Resposta `200`: `{ "dados": [{ "id": "…", "id_externo": "u-100", "nome": "Maria Cliente", "email": "maria@exemplo.com", "perfil": "cliente", "empresa_cliente_id": "…", "ativo": true }] }`
- Erros: `400 validacao` (inclui `email` inválido), `400 empresa_nao_sincronizada`, `403 sem_permissao`, `409 dono_protegido` (o item desativaria ou viraria cliente o Operador ativo).

### GET /usuarios/{id}/exportacao

- Perfis: permissão `admin.equipe` (e token da conta). LGPD, escopo seção 12.
- Parâmetros: `id` do usuário na rota.
- Requisição: `curl $BASE/usuarios/2b7e1c3a-0000-4000-8000-000000000002/exportacao -H "Authorization: Bearer $TOKEN"`
- Resposta `200`:
  ```json
  { "gerado_em": "2026-12-01T12:00:00.000Z",
    "usuario": { "id": "…", "id_externo": "u-100", "nome": "Maria Cliente", "email": "maria@exemplo.com", "perfil": "cliente", "ativo": true, "ultimo_acesso_em": null, "criado_em": "…", "telefone": "(11) 90000-0000", "cargo_na_empresa": "Sócio", "empresa_cliente": "Empresa Exemplo" },
    "chamados_abertos": [{ "id": "…", "numero": 12, "assunto": "…", "descricao": "…", "status": "novo", "campos_extras": {}, "criado_em": "…", "fechado_em": null }],
    "mensagens_escritas": [{ "id": "…", "chamado": 12, "tipo": "publica", "corpo": "…", "criado_em": "…" }],
    "anexos_enviados": [{ "id": "…", "chamado": 12, "nome_arquivo": "captura.png", "tamanho_bytes": 20480, "tipo_mime": "image/png", "criado_em": "…" }],
    "documentos_enviados": [{ "id": "…", "nome": "contrato.pdf", "pasta": "Contratos", "empresa_cliente": "Empresa Exemplo", "tamanho_bytes": 20480, "tipo_mime": "application/pdf", "origem": "sistema", "criado_em": "…", "lixeira_em": null }],
    "contatos_abertos": [{ "id": "…", "numero": 7, "assunto": "Resultados e relatórios", "origem": "cliente", "status": "aguardando_time", "criado_em": "…", "resolvido_em": null }],
    "contato_mensagens": [{ "id": "…", "contato": 7, "corpo": "…", "criado_em": "…" }],
    "contato_anexos": [{ "id": "…", "contato": 7, "nome_arquivo": "relatorio.pdf", "tamanho_bytes": 20480, "tipo_mime": "application/pdf", "criado_em": "…" }],
    "notificacoes": [{ "tipo": "mensagem_publica", "lida": false, "criado_em": "…" }],
    "emails": [{ "para": "maria@exemplo.com", "assunto": "…", "status": "enviado", "criado_em": "…", "enviado_em": "…" }],
    "emails_recebidos": [{ "de": "maria@exemplo.com", "assunto": "Re: Chamado #12: …", "status": "processado", "recebido_em": "…" }],
    "observacao": "Os arquivos anexados podem ser baixados pelo time em GET /anexos/{id} e, os de Contatos, em GET /contatos/{id}/anexos/{anexo_id}. Os documentos enviados pertencem à empresa cliente: o arquivo sai por GET /documentos/{id}/link e o pedido de exclusão é atendido pelo Operador com \"apagar de vez\"." }
  ```
- Erros: `403 sem_permissao`, `404`.

### POST /usuarios/{id}/anonimizar

- Perfis: permissão `admin.equipe` (e token da conta).
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/usuarios/2b7e1c3a-0000-4000-8000-000000000002/anonimizar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "id": "…", "nome": "Usuário anonimizado 2b7e1c3a", "email": "anonimizado+2b7e1c3a@anonimizado.invalid", "ativo": false, "observacao": "…" }`. Se a pessoa era da equipe, o que estava aberto com ela é devolvido (chamados para a distribuição, contatos para a PM do cliente), como ao desvincular (desde 18/12/2026).
- O que faz: troca nome, e-mail e `id_externo`, apaga `telefone` e `cargo_na_empresa` (desde 18/12/2026) e desativa o usuário. Se o contato de alguma empresa cliente (`responsavel_nome`, `responsavel_email` e `responsavel_telefone`) tem o mesmo e-mail, esse contato também é apagado. Troca também o destinatário (`para`) em `email_envios` e o remetente (`de`) em `emails_recebidos`. O texto das mensagens e dos chamados **não** muda, e os chamados continuam no histórico. O log registra só conta, usuário e quem pediu, sem dados pessoais.
- Proteção do Operador (18/12/2026): anonimizar o Operador ativo responde `409 dono_protegido`. Transfira o papel de Operador antes.
- Erros: `403 sem_permissao`, `404`, `409 transicao_invalida` (usuário já anonimizado), `409 dono_protegido` (o usuário é o Operador ativo).

> A confirmar: o texto das mensagens e dos chamados do usuário pode conter dados pessoais, e a anonimização não os remove. Falta decidir se isso basta para a LGPD.

### GET /usuarios

- Perfis: atendente, gestor, sistema.
- Parâmetros: `perfil`, `pagina`, `por_pagina`. Ordenado por nome.
- Requisição: `curl "$BASE/usuarios?perfil=atendente" -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [{ "id", "id_externo", "nome", "email", "perfil", "empresa_cliente_id", "ativo", "ultimo_acesso_em" }], "pagina": 1, "por_pagina": 25, "total": 1 }`
- Erros: `400 validacao`, `403 sem_permissao`.

> Divergência do planejado: `GET /usuarios` não estava no escopo. Foi criado para o time escolher o responsável.
