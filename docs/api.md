# API

A API é um servidor Node + Express, em `servidor/` (`servidor/index.js` tem a lista de rotas). Desde 12/12/2026 não é mais uma Supabase Edge Function (decisão `docs/decisoes/0014-js-node-express-no-lugar-de-ts-edge-functions.md`). Webhooks de saída (a API avisando a sua plataforma) ainda não existem (fase 2). A única rota de webhook que existe é de entrada: `POST /webhooks/email`, chamada pelo provedor de e-mail (veja "Resposta por e-mail").

Base: `https://<seu-servidor>/api/v1`. Local: `http://127.0.0.1:3000/api/v1`. Todos os exemplos abaixo usam dados fictícios e `$BASE` para a base.

> Verificação (13/12/2026, cadastro interno): contra o Supabase local, `npm run test:unit` 78/78, `npm run test:api` 88/88 (com `CNPJ_PROVEDOR=falso`, `TICKETS_PROXY_CONFIAVEL=1`, Mailpit e as variáveis `TESTE_*` de `docs/como-rodar.md`) e pgTAP 111/111. A migration `20261214000200_cadastro_interno.sql` foi aplicada na homologação na nuvem em 13/12/2026, e o gestor do produto foi criado lá. A migration `20261215000100_documentos.sql` (Meus documentos) foi aplicada na homologação em 14/12/2026 (veja "Meus documentos").

## Onde está cada assunto

| Arquivo | Seções |
| --- | --- |
| [api/autenticacao.md](api/autenticacao.md) | Autenticação; Públicos; Login autônomo e equipe |
| [api/chamados.md](api/chamados.md) | Objeto chamado; Chamados; Resposta por e-mail (inclui a abertura de chamado por e-mail); Cliente top no Helum |
| [api/equipe-e-convites.md](api/equipe-e-convites.md) | Login autônomo e equipe |
| [api/clientes-e-cnpj.md](api/clientes-e-cnpj.md) | Públicos; Login autônomo e equipe; Dados da empresa e CNPJ; Meus documentos; Aba Clientes; Sincronização com a plataforma de origem |
| [api/cargos-e-carteira.md](api/cargos-e-carteira.md) | Cargos e carteira de clientes |
| [api/configuracoes.md](api/configuracoes.md) | Usuário e categorias; Configuração; Papéis, equipe, políticas e avaliações |
| [api/outros.md](api/outros.md) | Públicos; Painel da plataforma; Contatos; Notificações; Chat ao vivo e chatbots; Base de conhecimento (FAQ) por produto; Indicadores e relatórios; Rotas internas; Contrato proposto (protótipo); Webhooks (fase 2) |

## Convenções

- Corpo e resposta em JSON (UTF-8), exceto o envio de anexo (`multipart/form-data`). Datas em ISO 8601, UTC.
- Ids são UUID. Id malformado na URL responde `404 nao_encontrado`, como um id que não existe.
- `OPTIONS` responde `204` com CORS aberto.
- Toda resposta leva `X-Content-Type-Options: nosniff`.
- `GET /documentos/{id}/arquivo` responde o arquivo (não JSON) e não usa sessão: vale o token do link (veja [api/clientes-e-cnpj.md](api/clientes-e-cnpj.md)).
- Rota ou método inexistente responde `404 nao_encontrado`.

### Paginação

Vale para `GET /tickets`, `GET /notificacoes` e `GET /usuarios`. Parâmetros: `pagina` (padrão 1) e `por_pagina` (padrão 25, máximo 100). Valor inválido volta ao padrão. Resposta:

```json
{ "dados": [], "pagina": 1, "por_pagina": 25, "total": 0 }
```

As demais listas (filas, categorias, etc.) respondem `{ "dados": [...] }` sem paginação.

### Nomes dos níveis

Os valores da API continuam `N1`, `N2` e `N3` (filtro `nivel`, campo `nivel`, `nivel_padrao`, `POST .../escalar`). Para o usuário final: N1 = Básico, N2 = Intermediário, N3 = Avançado. Quem monta telas ou e-mails deve mostrar o nome. O contrato da API não mudou. Dois textos gerados pela API já usam o nome: a nota interna de escalação ("Escalado de Básico para Intermediário. Motivo: ...") e o erro `409 configuracao_incompleta` sem fila ativa ("Não há fila ativa para o nível Intermediário."). Veja `docs/arquitetura.md`.

### Ordenação

Só `GET /tickets`: parâmetro `ordenar`. Valores: `sla_vence_em` (padrão), `criado_em`, `atualizado_em`, `numero`, `prioridade`, `cliente` (nome de quem abriu o chamado), `assunto`, `responsavel` (nome do responsável) e `expectativa_cliente_em` (data que o cliente espera; chamado sem data vai por último). Os três textuais (`cliente`, `assunto` e `responsavel`) ordenam sem diferenciar maiúsculas de minúsculas. Prefixo `-` inverte (ex.: `-criado_em`). Nulos vão por último. Empate: prioridade maior primeiro, depois número. Outro valor responde `400 validacao`.

### Formato de erro

```json
{ "erro": { "codigo": "validacao", "mensagem": "O campo assunto é obrigatório.", "campo": "assunto" } }
```

`campo` só aparece quando o erro é de um campo.

### Validação de e-mail

Todo e-mail recebido pela API passa por `validarEmail` (`compartilhado/email.js`, helper `email()` em `servidor/util.js`). Vale em `POST /usuarios`, no SSO (`POST /auth/sso`), em `POST /admin/equipe` e no login próprio (cadastro, login, convite e "esqueci a senha"). A importação CSV de clientes da demonstração usa a mesma regra.

- O e-mail é gravado sem espaços nas pontas e em minúsculas.
- Recusa (`400 validacao`, `campo: "email"`): vazio, sem `@`, mais de um `@`, espaço no meio, domínio sem ponto, ponto no começo, no fim ou repetido na parte local, rótulo de domínio inválido, final do domínio com menos de 2 letras, e caracteres como `<`, `>`, vírgula, ponto e vírgula e aspas.
- Limites: parte local até 64 caracteres e total até 254.
- Só confere o formato. Não consulta DNS nem confirma que a caixa existe.

### Códigos HTTP

| Status | Código | Quando |
| --- | --- | --- |
| 200 | | Sucesso |
| 201 | | Criado |
| 204 | | Apagado, sem corpo |
| 400 | `validacao` | Campo ausente ou inválido, ou valor recusado pelo banco |
| 400 | `json_invalido` | Corpo não é um objeto JSON |
| 400 | `referencia_invalida` | Referência a registro que não existe |
| 400 | `empresa_nao_sincronizada` | Empresa do usuário ainda não foi enviada em `POST /empresas-clientes` |
| 400 | `cnpj_invalido` | CNPJ com formato ou dígitos verificadores errados, ou que a Receita não conhece. Na sincronização em lote, o `campo` traz o índice do item (`dados[3].cnpj`). Em `POST /plataforma/contas`, CNPJ errado dá `400 validacao` com `campo: "cnpj"` |
| 400 | `convite_invalido` | Convite com formato errado, que não existe, já usado ou revogado |
| 401 | `nao_autenticado` | Token ausente, inválido ou expirado; usuário ou conta inativos |
| 401 | `credenciais_invalidas` | Login próprio: e-mail ou senha incorretos |
| 403 | `sem_permissao` | Perfil ou papel sem permissão para a ação |
| 403 | `usuario_inativo` | Usuário desativado (no SSO e no login próprio) |
| 403 | `email_nao_confirmado` | Login próprio: o e-mail ainda não foi confirmado |
| 403 | `sem_vinculo` | Login certo, mas o e-mail não tem acesso do tipo pedido (equipe, em "Entrar como empresa"; cliente, em "Entrar como cliente"). A pessoa precisa de um convite |
| 403 | `email_diferente` | Convite aceito com login de outro e-mail (o código existe, mas a rota sempre usa o e-mail do convite, então hoje não aparece) |
| 404 | `nao_encontrado` | Não existe, é de outra conta ou o perfil não pode ver |
| 409 | `transicao_invalida` | Status não permite a ação |
| 409 | `conflito` | Registro duplicado |
| 409 | `pm_unica` | A carteira (`PUT /empresas-clientes/{id}/atendentes`) ou o cargo (`PUT /equipe/{id}/cargos`) deixaria a empresa cliente com duas pessoas Project Manager. Troque a PM em `PUT /empresas-clientes/{id}/pm` |
| 409 | `equipe_em_outra_empresa` | Login próprio: a pessoa já é equipe ativa de outra empresa (um vínculo de equipe por vez) |
| 409 | `cnpj_ja_cadastrado` | Já existe outra empresa cliente com este CNPJ na conta (criar, editar, sincronização em lote e aceite de convite de cliente sem empresa, que não vincula a pessoa; entre contas diferentes o mesmo CNPJ é aceito) ou, em `POST /plataforma/contas`, já existe uma empresa assinante com este CNPJ |
| 409 | `cnpj_irregular` | Com `bloquear_cnpj_irregular` ligado: criar ou editar empresa cliente, convidar cliente de uma empresa cliente, ou aceitar convite de cliente sem empresa, com CNPJ baixado, inapto, suspenso ou nulo na Receita |
| 409 | `dono_protegido` | Tentou desativar, desvincular, anonimizar, trocar o papel do Dono (Operador) ou, por `POST /usuarios` ou SSO, desativá-lo ou torná-lo cliente |
| 409 | `identidade_existente` | Aceite de convite com "criar senha" para um e-mail que já tem login |
| 409 | `prazo_reabertura_expirado` | Não é mais devolvido pela API (desde 18/12/2026). Continua só como `motivo_fechamento` do chamado Resolvido que fechou sozinho |
| 409 | `configuracao_incompleta` | Falta política de SLA ou fila ativa do nível |
| 409 | `reabertura_desativada` | Nada reabre (desde 18/12/2026, decisão 0027): `POST /tickets/{id}/reabrir`, `POST /contatos/{id}/reabrir`, resposta do cliente em chamado Resolvido e resposta por e-mail a chamado Resolvido |
| 409 | `desativado` | Recurso desligado por política da conta (ex.: avaliação de chamados ou do chat; encerrar o próprio chamado, `cliente.pode_encerrar`) |
| 409 | `chat_desativado` | O chat está desligado na conta (`chat_config.ativo`) |
| 409 | `sem_fila` | A conta não tem fila ativa para receber a conversa |
| 409 | `limite_chats` | O atendente já está no limite de conversas simultâneas |
| 409 | `nome_em_uso` | Meus documentos: já existe pasta com esse nome no mesmo lugar (criar, renomear, mover ou restaurar). No modelo de pastas, a mensagem lista as empresas clientes onde o nome colide |
| 409 | `pasta_do_modelo` | Meus documentos: tentou renomear, mover ou mandar para a lixeira, dentro da empresa cliente, uma pasta que vem do modelo de pastas |
| 409 | `movimento_invalido` | Meus documentos: mover uma pasta (do modelo ou extra) para dentro dela mesma ou de uma subpasta dela |
| 409 | `fora_da_lixeira` | Meus documentos: restaurar ou apagar de vez um item que não está na lixeira |
| 409 | `distribuicao_desativada` | `POST /admin/distribuicao/executar` com a distribuição automática desligada e sem ninguém que responde chamados (cargo Encarregado) em alguma carteira de clientes |
| 410 | `convite_expirado` | Link de convite com mais de 7 dias |
| 429 | `limite_requisicoes` | Conta passou do limite de requisições por minuto, ou há muitos arquivos sendo enviados agora. Vem com `Retry-After` |
| 429 | `limite_tentativas` | Login próprio: muitas tentativas de login, senha ou convite vindas do mesmo IP, ou 20 senhas erradas em 15 minutos para o mesmo e-mail. Também: consulta de CNPJ (30 a cada 15 minutos por sessão do painel ou por conta) e "Atualizar da Receita" (5 por hora por conta). Vem com `Retry-After` |
| 413 | `anexo_grande_demais` | Arquivo acima do limite da conta (anexo de chamado e documento) |
| 413 | `muito_grande` | Corpo do pedido (JSON até 2 MB), envio de arquivos ou exportação acima do limite |
| 500 | `erro_interno` | Erro não tratado (o log não guarda corpo nem cabeçalhos) |
| 500 | `configuracao_ausente` | Falta variável de ambiente (ex.: `TICKETS_SESSAO_SEGREDO`, `SUPABASE_URL` ou as chaves do Supabase) |
| 502 | `erro_storage` | Falha no armazenamento de anexos e de documentos |
| 502 | `servico_autenticacao` | Login próprio: o Supabase Auth não respondeu ou recusou o pedido |
| 502 | `servico_cnpj` | A consulta à Receita (BrasilAPI) falhou ou passou de 3 segundos. As telas liberam o preenchimento à mão. No aceite de convite de cliente sem empresa, vem com `campo: "empresa_nome"` e a tela pede o nome da empresa |

### Limite de envio de arquivos

Os arquivos passam pela memória do servidor. Todos os envios em andamento, somados, ocupam no máximo 250 MB (`TICKETS_MEMORIA_ENVIOS_MB`). Acima disso: `429 limite_requisicoes`, "Muitos arquivos sendo enviados agora", com `Retry-After`. Um envio sozinho também não passa desse valor (`413 muito_grande`).

### Limite de requisições

O limite vale por conta: todos os usuários e o token da conta somam na mesma contagem, por minuto corrido. O padrão é 600 por minuto e o gestor muda em `PUT /configuracoes` (`limite_requisicoes_min`). Ao passar do limite a API responde `429 limite_requisicoes` com o cabeçalho `Retry-After` (segundos até o próximo minuto). A contagem começa depois que a conta é conhecida pelo token; `GET /saude`, `POST /auth/sso`, as rotas públicas do login próprio e tokens inválidos não contam. O login próprio tem limites por IP à parte (`429 limite_tentativas`, seção "Login autônomo e equipe").

Nos endpoints abaixo, os erros 401 e 404 de rota/id valem para todos e só aparecem quando há algo específico. "Perfis": cliente, atendente, gestor, sistema (token da conta). Desde 18/12/2026 (decisão 0022) `atendente` é o **Colaborador** (papel `Atendente`) e `gestor` é o **Operador** (papel `Dono`): a equipe só tem esses dois papéis. Em chamados, "time" é atendente, gestor ou sistema. O "gestor do produto" (painel da plataforma) é outra coisa e não tem perfil de conta.
