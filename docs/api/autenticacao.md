# API: autenticação e login

Parte de `docs/api.md` (índice e convenções gerais).

## Autenticação

Toda rota exige o cabeçalho `Authorization: Bearer <token>`, menos `GET /saude`, `POST /auth/sso`, `POST /interno/emails` e `POST /interno/cnpj/revalidar` (as duas rotas internas têm segredo próprio), as rotas públicas do login próprio (`POST /auth/login`, `escolher`, `esqueci-senha`, `redefinir-senha` e `convite/*`) e as rotas do painel da plataforma e `POST /cnpj/consultar`, que conferem a própria sessão dentro da rota (seção "Painel da plataforma"). Não há cadastro público: nenhuma rota cria empresa ou pessoa sem convite ou sem a sessão do painel. Há três tipos de token. A API decide pelo formato: três partes separadas por ponto é sessão (de usuário ou da plataforma); qualquer outro valor é token da conta.

1. **Token da conta (perfil "sistema").** Servidor a servidor. A conta guarda só o hash SHA-256 do token. Cria e atualiza empresas e usuários, e tem acesso de Operador (perfil `gestor`). Não tem usuário: não recebe notificações e, ao abrir chamado, o autor fica vazio e a origem é `api`.
2. **Sessão de usuário.** Há dois caminhos para obtê-la. **SSO:** o usuário faz login na plataforma de origem, a plataforma gera um JWT SSO e a tela troca por um token de sessão em `POST /auth/sso`. **Login próprio** (desde 12/12/2026): o usuário entra com e-mail e senha no Supabase Auth, pelas rotas `/auth/login` e vizinhas (seção "Login autônomo e equipe"), e a API devolve a mesma sessão. A sessão dura 60 minutos (o login próprio pode renová-la em `POST /auth/renovar`), é assinada com `TICKETS_SESSAO_SEGREDO` e traz a conta e o usuário. A cada chamada a API confere se o usuário e a conta continuam ativos e se a sessão não foi encerrada (Sair ou troca de senha). A renovação só funciona até 12 horas depois do login.
3. **Sessão da plataforma** (desde 13/12/2026). Do gestor do produto, no painel da plataforma. JWT HS256 de 60 minutos com emissor `tickets-api:plataforma` e `plataforma: true`, **sem conta**. Só abre as rotas `/plataforma/*` e `POST /cnpj/consultar`. As demais rotas a recusam (`401`), e a sessão de usuário não abre as rotas da plataforma. A cada chamada a API confere se o gestor continua ativo.

A conta (`conta_id`) vem sempre do token, nunca do corpo. Dado de outra conta não aparece: responde 404. A sessão da plataforma é a única que não tem conta.

### JWT do SSO

Algoritmo HS256, assinado com o segredo SSO da conta (guardado no Vault). Claims:

| Claim | Obrigatória | Descrição |
| --- | --- | --- |
| `iss` | Sim | Slug da conta (ex.: `grupo-silva`). Identifica a conta e o segredo |
| `sub` | Sim | `id_externo` do usuário na plataforma de origem |
| `nome` | Sim | Nome do usuário |
| `email` | Sim | E-mail do usuário |
| `perfil` | Sim | `cliente`, `atendente` ou `gestor`. Desde 18/12/2026 (decisão 0022) o `gestor` continua aceito, mas cria um **Colaborador** (papel `Atendente`), e a resposta traz perfil `atendente`: o Operador não nasce por sincronização, só por convite do painel da plataforma ou por transferência |
| `empresa_id_externo` | Só cliente | `id_externo` da empresa cliente (já sincronizada) |
| `exp` | Sim | Expiração (segundos Unix) |

No login o usuário é criado ou atualizado pelo `id_externo` (nome, e-mail, perfil e empresa seguem o token).

> Divergência do planejado: o escopo não dizia como identificar a conta no SSO. Foi adicionada a claim `iss` com o slug da conta. Veja `docs/decisoes/0005-autenticacao-da-api.md`.

## Públicos

### POST /auth/sso

- Perfis: público (a segurança é a assinatura do JWT).
- Corpo: `token` (obrigatório): o JWT SSO.
- Requisição:
  ```
  curl -X POST $BASE/auth/sso -H "Content-Type: application/json" \
    -d '{ "token": "<jwt-sso-assinado-pela-plataforma>" }'
  ```
- Resposta `200`:
  ```json
  {
    "token_sessao": "<jwt-de-sessao>",
    "expira_em": "2026-12-01T13:00:00.000Z",
    "usuario": { "id": "…", "nome": "Maria Cliente", "email": "maria@exemplo.com", "perfil": "cliente", "empresa_cliente_id": "…" }
  }
  ```
- Efeito: cada login com sucesso e cada recusa (assinatura ou `exp` inválidos, usuário desativado) entra no log de acessos (`GET /admin/log-acessos`), com IP (`X-Forwarded-For`) e dispositivo (`User-Agent`). Falha ao gravar o log não impede o login.
- Perfil: o SSO só diz se a pessoa é cliente ou do time. Para quem já é do time, o perfil e o papel definidos no Ticket são mantidos (o SSO não promove ninguém a Operador). Perfil `gestor` no SSO é aceito, mas cria Colaborador. Cliente que passa a ser do time entra como atendente (Colaborador, papel `Atendente` pelo gatilho). Quem vira cliente perde o papel e sai de todas as filas.
- E-mail: a claim `email` é validada e gravada sem espaços e em minúsculas (seção "Validação de e-mail").
- Proteção do Operador (18/12/2026): token com `perfil: "cliente"` para quem é o Operador ativo da conta (mesmo `id_externo`) responde `409 dono_protegido` ("O Operador não pode ser removido nem trocar de papel. Transfira o papel de Operador antes."). É preciso transferir o papel antes (`POST /equipe/transferir-dono`).
- Erros: `400 validacao` (`token` ausente, `perfil` inválido, `email` inválido, cliente sem `empresa_id_externo`), `400 empresa_nao_sincronizada`, `401 nao_autenticado` (JWT malformado, sem `iss`, conta sem SSO, assinatura ou `exp` inválidos), `403 usuario_inativo`, `409 dono_protegido`, `500 configuracao_ausente`.

> Divergência do planejado: cliente cuja empresa não foi sincronizada recebe `400 empresa_nao_sincronizada`. A API não cria a empresa sozinha.

## Login autônomo e equipe

Decisões em `docs/decisoes/0015-login-autonomo.md` (login próprio) e `docs/decisoes/0018-cadastro-interno-sem-administrador.md` (cadastro interno, sem Administrador, sem código de cliente). Código em `servidor/rotas/acesso.js` (parte pública e de sessão), `servidor/rotas/equipe-acesso.js` (lado da empresa), `servidor/rotas/plataforma.js` (painel da plataforma) e `servidor/supabaseAuth.js` (Supabase Auth). Regras de papéis e convites em `compartilhado/acesso.js`. Banco em `docs/modelo-de-dados.md` (migrations `20261213000100_login_autonomo.sql` e `20261214000200_cadastro_interno.sql`). Exemplos com dados fictícios.

> Verificação (13/12/2026): o fluxo completo (gestor do produto cadastra a empresa; Operador, equipe e cliente entram por convite; desvincular; segunda empresa do mesmo cliente) passa em `tests/api/login.test.mjs` contra o Supabase local, junto com a checagem de que as rotas antigas de cadastro e de código respondem `404`. Os formatos de erro abaixo vêm da leitura do código; os testes conferem os fluxos principais, não cada resposta de erro.

Como funciona, em resumo:

1. **Não há cadastro público.** A hierarquia é: gestor do produto (Grupo Silva, painel da plataforma) cadastra a empresa assinante e convida o **Operador** (papel `Dono` no banco e na API); o Operador convida a equipe e os clientes finais por e-mail. O cadastro aberto do Supabase Auth está desligado (`enable_signup = false` no local; na nuvem, desligue "Allow new users to sign up"). As identidades nascem só pelo aceite de convite (chave de serviço) e pelo script `scripts/criar-gestor.mjs`.
2. A identidade (e-mail e senha) fica no Supabase Auth. Só o servidor fala com ele.
3. `POST /auth/login` confere a identidade e devolve **a mesma sessão do SSO** (`token_sessao`, 60 minutos). Com duas ou mais empresas do tipo pedido, devolve antes um **token de identidade** (30 minutos), que só serve em `/auth/escolher`. O token de identidade não é aceito como sessão nas outras rotas. O gestor do produto recebe outra sessão, sem conta (seção "Painel da plataforma").
4. As rotas `/auth/*` abaixo, menos `vinculos`, `trocar-empresa`, `renovar` e `sair`, são **públicas**: não pedem `Authorization` e não contam no limite de requisições da conta.
5. Os limites por IP (login 20 em 5 minutos, "esqueci a senha" 5 por hora, convite 20 em 15 minutos) respondem `429 limite_tentativas` com `Retry-After`. O contador fica na memória do servidor.
6. Há também um limite por e-mail: 20 senhas erradas em 15 minutos para o mesmo e-mail, de qualquer IP, dão `429 limite_tentativas`. Senha certa zera. Vale no login e no aceite de convite de quem já tem login. Efeito conhecido: alguém pode travar o login de um e-mail por 15 minutos errando a senha de propósito.

O objeto **sessão** que as rotas devolvem:

```json
{
  "token_sessao": "<jwt-de-sessao>",
  "expira_em": "2026-12-14T13:00:00.000Z",
  "usuario": { "id": "…", "nome": "Ana Operadora", "email": "ana@exemplo.com", "perfil": "gestor", "empresa_cliente_id": null },
  "conta": { "id": "…", "nome": "Empresa Exemplo" }
}
```

O objeto **vínculo** (item de `vinculos` e de `GET /auth/vinculos`):

```json
{ "usuario_id": "…", "conta_id": "…", "conta_nome": "Empresa Exemplo", "marca_cor": null, "perfil": "cliente", "papel": null, "empresa_cliente_id": "…", "empresa_nome": "Padaria Exemplo" }
```

`papel` é o nome mostrado: o papel `Dono` aparece como `Operador` e o `Atendente`, como `Colaborador`. Para cliente é `null`. Na API e no banco os papéis continuam `Dono` e `Atendente`.

### POST /auth/login

- Perfis: público. Limite: 20 por 5 minutos por IP e 20 senhas erradas por 15 minutos por e-mail.
- Corpo: `tipo` (`empresa` ou `cliente`), `email` e `senha`.
- Requisição:
  ```
  curl -X POST $BASE/auth/login -H "Content-Type: application/json" \
    -d '{ "tipo": "empresa", "email": "ana@exemplo.com", "senha": "senha-exemplo-123!" }'
  ```
- Resposta `200`, em um de dois formatos:
  - `{ "resultado": "sessao", "sessao": { … } }`: entrou. É o caso de quem tem um vínculo do tipo pedido e do gestor do produto. Para o gestor do produto, `sessao` não tem `conta`, traz `"plataforma": true` e `usuario.perfil` é `"plataforma"`.
  - `{ "resultado": "escolher", "token_identidade": "<jwt>", "nome": "Maria Cliente", "vinculos": [ … ] }`: dois ou mais vínculos do tipo pedido. A tela mostra "Escolha a empresa" e chama `POST /auth/escolher`. Na prática só o cliente chega aqui, porque a equipe tem no máximo um vínculo ativo.
- Regras:
  - `tipo: "empresa"` confere primeiro se o e-mail é de um gestor do produto ativo (`tickets.gestores_produto`); se for, devolve a sessão da plataforma. Senão, só considera vínculos de equipe. `tipo: "cliente"` só considera vínculos de cliente.
  - Sem nenhum vínculo do tipo pedido: `403 sem_vinculo`. A mensagem manda pedir um convite (equipe: "Peça um convite ao Operador da sua empresa."; cliente: "Peça um convite à empresa que atende você."). Não existe mais o resultado `precisa_codigo`.
  - Cada entrada em uma empresa vai para `log_acessos` (`Login`). Entrada recusada por usuário desativado também. A sessão da plataforma não tem conta e não entra nesse log.
- Erros: `400 validacao` (`tipo`, `email`, `senha`), `401 credenciais_invalidas`, `403 email_nao_confirmado`, `403 sem_vinculo`, `403 usuario_inativo`, `429 limite_tentativas`, `500 configuracao_ausente`, `502 servico_autenticacao`.

> Divergência do planejado: a senha só tem a regra de letra, número e caractere especial no aceite de convite com "criar senha" e em `POST /auth/redefinir-senha`. O login só confere se a senha veio preenchida, então quem já tinha senha mais simples continua entrando.

### POST /auth/escolher

- Perfis: público (a prova é o `token_identidade`, de 30 minutos). Sem limite por IP.
- Corpo: `token_identidade` e `usuario_id` (o `usuario_id` de um item de `vinculos`).
- Requisição: `curl -X POST $BASE/auth/escolher -H "Content-Type: application/json" -d '{ "token_identidade": "<jwt>", "usuario_id": "6f1c0a52-0000-4000-8000-000000000001" }'`
- Resposta `200`: `{ "resultado": "sessao", "sessao": { … } }`
- Erros: `400 validacao` (`usuario_id`), `401 nao_autenticado` (token de identidade ausente, inválido ou vencido), `403 usuario_inativo`, `404 nao_encontrado` (esse vínculo não é da identidade).

### POST /auth/esqueci-senha

- Perfis: público. Limite: 5 por hora por IP.
- Corpo: `email`.
- Requisição: `curl -X POST $BASE/auth/esqueci-senha -H "Content-Type: application/json" -d '{ "email": "maria@exemplo.com" }'`
- Resposta `200`: `{ "mensagem": "Se este e-mail tiver cadastro, enviamos um link para criar uma nova senha." }`. Sempre igual, exista o e-mail ou não.
- Efeito: o Supabase Auth manda o link, que volta para `TICKETS_URL_TELAS/?redefinir=1` com o token de recuperação no fragmento da URL (`#access_token=…&type=recovery`).
- Erros: `400 validacao` (`email`), `429 limite_tentativas`, `500 configuracao_ausente`.

### POST /auth/redefinir-senha

- Perfis: público. Limite: 5 por hora por IP (junto com `esqueci-senha`).
- Corpo: `token_recuperacao` (o `access_token` do link do e-mail) e `senha` (8 a 72 bytes, com letra, número e um caractere especial).
- Requisição: `curl -X POST $BASE/auth/redefinir-senha -H "Content-Type: application/json" -d '{ "token_recuperacao": "<token-do-link>", "senha": "nova-senha-123!" }'`
- Resposta `200`: `{ "mensagem": "Senha alterada. Entre com a nova senha." }`
- Efeito: encerra todas as sessões abertas da pessoa, em todas as empresas e aparelhos. Precisa da migration `20261230000100`.
- Erros: `400 validacao` (`token_recuperacao`, `senha`), `401 nao_autenticado` (link vencido ou já usado), `429 limite_tentativas`, `500 configuracao_ausente`, `502 servico_autenticacao`.

### POST /auth/convite/consultar

- Perfis: público. Limite: 20 por 15 minutos por IP.
- Corpo: `token` (o do link `/?convite=<token>`).
- Requisição: `curl -X POST $BASE/auth/convite/consultar -H "Content-Type: application/json" -d '{ "token": "<token-do-convite>" }'`
- Resposta `200`:
  ```json
  { "tipo": "equipe", "conta": "Empresa Exemplo", "papel": "Colaborador", "empresa": null,
    "email": "joao@exemplo.com", "nome": "João Colaborador", "expira_em": "2026-12-20T12:00:00.000Z", "tem_login": false }
  ```
  - `tipo`: `equipe` (convite com papel, inclusive o do Operador de uma empresa nova, que chega com `"papel": "Operador"`) ou `cliente` (convite de um cliente final: `papel` é `null`). Desde 18/12/2026 o tipo vem de o convite não ter papel, e não mais de ter empresa.
  - `pede_cnpj`: `true` no convite de cliente **sem empresa** (decisão `docs/decisoes/0025-cnpj-no-aceite-do-cliente.md`). Nesse caso `empresa` é `null` e a tela pede o CNPJ antes da senha. Nos outros convites é `false`; no de cliente pela empresa, `empresa` traz o nome da empresa cliente.
  - `tem_login`: o e-mail já tem senha no sistema. Se for `true`, a tela pede só a senha; se for `false`, a pessoa cria a senha. É a única informação sobre o e-mail que a rota revela, e só para quem tem o token do convite.
- Erros: `400 convite_invalido` (formato errado, não existe, já aceito ou revogado, ou de conta ou empresa cliente inativa), `410 convite_expirado` (mais de 7 dias), `429 limite_tentativas`.

### POST /auth/convite/aceitar

- Perfis: público. Limite: 20 por 15 minutos por IP. Quem já tem login conta também no limite de senhas erradas por e-mail.
- Corpo: `token`, `senha` e, para quem **ainda não tem login**, `criar_conta: true`, `nome` (obrigatório se o convite não trouxe o nome) e `aceite_termos: true`. Quem já tem login manda só `token` e `senha`. A senha nova (`criar_conta`) exige letra, número e um caractere especial.
- Corpo extra, só no convite de cliente **sem empresa** (`pede_cnpj: true`). Nos outros convites estes campos são ignorados:
  - `cnpj` (obrigatório): numérico ou alfanumérico, com ou sem máscara.
  - `telefone` (opcional): 8 a 40 caracteres, só números, espaços, parênteses, `+` e hífen.
  - `cargo_na_empresa` (opcional): texto livre de até 120 caracteres. Não é o cargo da equipe.
  - `empresa_nome` (2 a 300 caracteres): só vale quando a Receita está fora do ar. Com a Receita no ar, a razão social vence o nome digitado.
- Requisição (quem não tem login):
  ```
  curl -X POST $BASE/auth/convite/aceitar -H "Content-Type: application/json" \
    -d '{ "token": "<token-do-convite>", "criar_conta": true, "nome": "João Colaborador", "senha": "senha-exemplo-123!", "aceite_termos": true }'
  ```
- Resposta `200`: `{ "resultado": "sessao", "sessao": { … } }`
- Efeito: com `criar_conta`, a identidade é criada já confirmada (o link chegou no e-mail do convite). O convite fica aceito e a pessoa entra na hora. O e-mail é sempre o do convite.
  - **Convite de equipe** (inclusive o do Operador): nasce o vínculo de equipe com o papel do convite. Recusa quem já é equipe ativa de outra empresa. Os cargos do convite (`convite_cargos`) são copiados para a pessoa (`usuario_cargos`, com `atribuido_por_id` = quem convidou). Entrada em `log_acessos`: `Login (convite aceito)`.
  - **Convite de cliente**: nasce o vínculo de cliente com a empresa cliente do convite. O cliente pode ter vínculos em várias empresas, então não há a recusa acima. Se havia um acesso desativado da mesma empresa, ele é reativado. Entrada em `log_acessos`: `Login (convite de cliente aceito)`. Se a pessoa é a primeira da empresa, o Operador recebe o aviso `cliente_aceitou` (a empresa já tem PM na carteira) ou `cliente_aceitou_sem_pm` (não tem; ele precisa definir a PM). Vale também no convite pela empresa. Desde 18/12/2026 (decisão 0026), se a empresa já tem PM e a pessoa que aceita é a primeira com acesso, ela recebe as boas-vindas "Sua PM é ..." (sino `boas_vindas_pm` e e-mail), uma vez por empresa. O e-mail sai depois do aceite: se falhar, o aceite vale.
  - **Convite de cliente sem empresa** (decisão 0025): a API confere tudo **antes de criar o login**, para uma recusa não deixar identidade para trás. Ordem: dados do corpo (`cnpj`, `telefone`), CNPJ já cadastrado na conta, consulta à Receita e bloqueio de irregular. Depois, na mesma transação do aceite:
    - nasce a empresa cliente: `nome` = razão social da Receita (ou nome fantasia, ou o `empresa_nome` digitado), `cnpj`, `cnpj_origem = 'cliente'`, dados da Receita gravados e a pessoa que aceitou como contato (`responsavel_nome`, `responsavel_email` e `responsavel_telefone` = `telefone`);
    - o vínculo de cliente nasce nessa empresa, com `telefone` e `cargo_na_empresa` gravados em `usuarios`;
    - o convite passa a apontar para a empresa criada, e `GET /convites-clientes` mostra o nome dela;
    - **CNPJ que a conta já tem**: não vincula. Responde `409 cnpj_ja_cadastrado`, e o Operador recebe o aviso `cliente_cnpj_repetido` (um só enquanto não for lido). O convite continua valendo. O mesmo vale se outra pessoa cadastrar o CNPJ no meio do caminho;
    - **Receita fora do ar**: responde `502 servico_cnpj` com `campo: "empresa_nome"`. A pessoa envia de novo com `empresa_nome`, e o aceite segue sem os dados da Receita, que a rotina de preenchimento completa depois;
    - **CNPJ irregular**: com `bloquear_cnpj_irregular` ligado, `409 cnpj_irregular` e nada é criado. Desligado, a empresa nasce e o Operador recebe o aviso `cnpj_irregular_cliente`.
- Erros: `400 validacao` (`senha`, `nome`, `aceite_termos`; no convite sem empresa, também `cnpj` ausente, `telefone` inválido e `cargo_na_empresa` ou `empresa_nome` fora do tamanho), `400 cnpj_invalido`, `400 convite_invalido`, `401 credenciais_invalidas` (quem já tem login errou a senha), `403 email_nao_confirmado`, `403 usuario_inativo`, `403 email_diferente`, `409 conflito` (a pessoa já faz parte da equipe desta empresa), `409 cnpj_ja_cadastrado` e `409 cnpj_irregular` (só convite de cliente sem empresa), `409 equipe_em_outra_empresa` (só convite de equipe: "Esta pessoa já faz parte de outra empresa. Ela precisa ser desvinculada lá primeiro."), `409 identidade_existente` (`criar_conta` para um e-mail que já tem login: use a senha dele), `410 convite_expirado`, `429 limite_tentativas`, `500 configuracao_ausente`, `502 servico_autenticacao`, `502 servico_cnpj` (só convite de cliente sem empresa, com a Receita fora do ar e sem `empresa_nome`).

> A migration `20261223000100_cnpj_no_aceite.sql` foi aplicada na homologação em 18/12/2026.

> Divergência do planejado: o código define `403 email_diferente` (convite aceito com login de outro e-mail), mas a rota sempre confere a senha do e-mail do convite, então esse erro não aparece hoje. Ele está na tabela do guia de integração.

### GET /auth/vinculos

- Perfis: qualquer usuário com sessão. Quem não tem login próprio (SSO) e o token da conta recebem a lista vazia.
- Requisição: `curl $BASE/auth/vinculos -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "dados": [ { vínculo }, … ], "atual": "<usuario_id da sessão>" }`. Traz **todos** os vínculos ativos da identidade (equipe e cliente), em contas ativas. Alimenta o seletor de empresa do menu.
- Erros: `401`.

### POST /auth/trocar-empresa

- Perfis: usuário com sessão de login próprio.
- Corpo: `usuario_id` (de um item de `GET /auth/vinculos`).
- Requisição: `curl -X POST $BASE/auth/trocar-empresa -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{ "usuario_id": "6f1c0a52-0000-4000-8000-000000000001" }'`
- Resposta `200`: `{ "resultado": "sessao", "sessao": { … } }`. A tela guarda a nova sessão e recarrega.
- Efeito: grava `Troca de empresa` em `log_acessos`. A nova sessão mantém o id e a hora do login da anterior.
- Erros: `400 validacao` (`usuario_id`), `401` (também quando passaram 12 horas do login), `403 sem_permissao` (acesso sem login próprio), `403 usuario_inativo`, `404 nao_encontrado`.

### POST /auth/renovar

- Perfis: qualquer usuário com sessão (não serve para o token da conta nem para a sessão da plataforma, que tem `POST /plataforma/renovar`).
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/auth/renovar -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: a sessão nova, **sem** `resultado` nem `conta`: `{ "token_sessao": "…", "expira_em": "…", "usuario": { … } }`. Vale mais 60 minutos. A tela chama quando faltam menos de 10 minutos. Só funciona até 12 horas depois do login.
- Erros: `401 nao_autenticado` (sessão vencida ou encerrada, usuário desativado ou 12 horas depois do login), `403 sem_permissao` (token da conta).

### POST /auth/sair

- Perfis: qualquer usuário com sessão (a sessão da plataforma usa `POST /plataforma/sair`).
- Corpo: nenhum.
- Requisição: `curl -X POST $BASE/auth/sair -H "Authorization: Bearer $TOKEN"`
- Resposta `200`: `{ "ok": true }`
- Efeito: este token e os renovados dele param de valer. Outros aparelhos continuam. Sem a migration `20261230000100`, a rota responde `ok`, mas o token segue valendo até vencer.
- Erros: `401 nao_autenticado`, `403 sem_permissao` (token da conta).

> Divergência do planejado: o memo não previa `renovar`, `vinculos` nem `trocar-empresa` como rotas separadas. Elas existem para o seletor de empresa e para a sessão não cair no meio do uso.
