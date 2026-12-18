# Perfis e permissões

As regras abaixo estão em `servidor/permissoes.js` e nas rotas. Há quatro perfis na API: cliente, atendente, gestor e **sistema** (token da conta, sem usuário). Nesta tabela, "time" é atendente, gestor ou sistema. Há ainda o **gestor do produto** (Grupo Silva): ele não é um perfil de uma conta, não tem `conta_id` e só usa o painel da plataforma (seção "Painel da plataforma" abaixo).

Desde a fase 1 do sistema completo, parte das ações depende também do **papel** do usuário (seção "Papéis e permissões" abaixo). Onde a tabela diz "gestor", leia "papel com a permissão indicada"; os papéis padrão mantêm o comportamento de antes.

| Ação | Cliente | Atendente | Gestor | Sistema |
| --- | --- | --- | --- | --- |
| Abrir chamado | Sim (própria empresa; prioridade normal, a não ser que a política `cliente.pode_definir_prioridade` esteja ligada) | Sim (informa a empresa) | Sim | Sim (informa a empresa) |
| Ver chamados | Só da própria empresa | Os atribuídos a ele e os sem responsável das filas de que é membro e das empresas da carteira dele; se tem cargo de chamados, também todos os das empresas da carteira dele e os sem responsável em que nem a carteira nem a fila têm quem responda; a não ser que o papel tenha `chamados.ver_todos`. Não vê chamado de outro atendente fora disso, mesmo da mesma fila (veja "Visibilidade de chamados") | Todos da conta (papéis Dono, Gestor e Supervisor têm `chamados.ver_todos`) | Todos da conta |
| Responder (mensagem pública) | Sim | Só com cargo de chamados (Encarregado); sem ele, `403` | Só com cargo de chamados; sem ele, `403` (nem o Operador responde sem o cargo) | Sim |
| Nota interna (criar e ver) | Não, nem vê | Sim, mesmo sem cargo de chamados | Sim | Sim |
| Ver eventos (histórico) do chamado | Não | Sim | Sim | Sim |
| Enviar e baixar anexos | Sim, só de chamados que vê; não vê anexo de nota interna | Sim | Sim | Sim |
| Assumir chamado | Não | Só com cargo de chamados (senão `403`). Se o chamado tem outro responsável, só se for membro da fila do chamado ou da carteira do cliente; chamado dele ou sem responsável, assume | Só com cargo de chamados (senão `403`) | Não (precisa de usuário) |
| Atribuir responsável (PATCH) | Não | Só com cargo de chamados, a qualquer pessoa com cargo de chamados (`400` se a pessoa escolhida não tem o cargo), e só em chamado dele, sem responsável, ou da fila ou da carteira do cliente (senão `403`) | Sim, a qualquer pessoa com cargo de chamados (mesmo sem ter o cargo) | Sim |
| Ver os cargos da conta (`GET /cargos`) e a carteira de uma empresa cliente (`GET /empresas-clientes/{id}/atendentes`, com `clientes.ver`) | Não | Sim (a carteira, só com `clientes.ver`) | Sim | Sim |
| Definir os cargos de uma pessoa (`PUT /equipe/{id}/cargos`) e a carteira de uma empresa cliente (`PUT /empresas-clientes/{id}/atendentes`) | Não | Não | Só o Dono (Operador). O Gestor recebe `403` | Sim |
| Mudar status Novo para Em atendimento e Em atendimento para Aguardando cliente | Não | Só com cargo de chamados | Só com cargo de chamados | Sim |
| Resolver | Não | Só com cargo de chamados | Só com cargo de chamados | Sim |
| Escalar nível e mudar prioridade | Não | Só com cargo de chamados | Sim, sem precisar do cargo | Sim |
| Prorrogar o prazo (`POST /tickets/{id}/prorrogar`), só em chamado aberto | Não (`403`) | Só se for o responsável pelo chamado. Outro atendente que vê o chamado recebe `403`; quem não o vê, `404` | Só o Operador (papel `Dono`) ou o próprio responsável pelo chamado. O Gestor que não é o responsável recebe `403` | Sim |
| Informar a data esperada ao abrir o chamado (`expectativa_cliente_em`) | Sim | Sim | Sim | Sim. Ninguém edita depois |
| Ver o prazo original e a contagem de prorrogações (`sla.vence_original_em`, `sla.prorrogacoes`) | Não | Sim | Sim | Sim |
| Ver a lista de prorrogações com o motivo (`prorrogacoes` no detalhe) | Só se a conta deixar (`prorrogacao_visivel_cliente`, padrão ligado) | Sim | Sim | Sim |
| Ver os cargos do autor de cada mensagem e do responsável (`autor_cargos`, `responsavel.cargos`) | Não | Sim | Sim | Sim |
| Ver os e-mails de resposta recusados ou ignorados (`GET /emails-recebidos`) | Não | Não | Só o Dono (Operador). O Gestor recebe `403` | Sim |
| Responder o chamado por e-mail (`POST /webhooks/email`, chamado pelo provedor) | Sim, o cliente ativo da mesma empresa do chamado, não só quem o abriu | Não | Não | Não |
| Fechar manualmente (exige motivo) | Não | Só com cargo de chamados e `chamados.encerrar` no papel | Só com `chamados.encerrar` no papel (Dono e Gestor têm); não precisa do cargo | Sim |
| Confirmar solução | Sim | Não | Não | Não |
| Reabrir | Sim, dentro do prazo e se a conta permitir (`reabertura.permitida`) | Não | Não | Não |
| Avaliar o atendimento (`POST /tickets/{id}/avaliar`) | Sim, em chamado Resolvido ou Fechado | Não | Não | Não |
| Ver avaliações (`GET /avaliacoes`) | Não | Só com `satisfacao.ver` | Só com `satisfacao.ver` | Sim |
| Mudar o próprio status (online, pausa, offline) | Não | Sim | Sim | Não (precisa de usuário) |
| Ver status da equipe (`GET /equipe/status`) | Não | Sim | Sim | Sim |
| Ver pausas (`GET /pausas`) | Não | Só com `chat.supervisionar` | Só com `chat.supervisionar` | Sim |
| Conversar no chat como cliente (`/chat/*`) | Sim, só nas próprias conversas | Não | Não | Não |
| Atender no chat (`/chats/*`: ver, aceitar, responder, transferir, encerrar, abrir chamado) | Não | Só com `chat.atender`. Vê a fila de espera só das filas de que é membro e as conversas dele | Só com `chat.atender`. Com `chat.supervisionar`, vê todas as conversas | Não (precisa de usuário) |
| Gerenciar chatbots (`/chatbots`) | Não | Só com `chatbot.editar` | Só com `chatbot.editar` | Sim |
| Gerenciar papéis e equipe (`/admin/papeis`, `/admin/equipe`) | Não | Só com `admin.equipe` | Só com `admin.equipe` | Sim |
| Políticas, dados da conta e segurança (`/admin/politicas`, `/admin/conta`, `/admin/seguranca`) | Não | Só com `admin.conta` | Só com `admin.conta` | Sim |
| Chat e chamados inativos (`/admin/chat-config`, `/admin/inativos`) | Não | Só com `admin.estrutura` | Só com `admin.estrutura` | Sim |
| Log de acessos e auditoria | Não | Só com `admin.logs` | Só com `admin.logs` | Sim |
| Ver a atividade de um atendente (`GET /equipe/{id}/atividade`) | Não | Só a própria, a não ser que o papel tenha `chamados.ver_todos` ou `chat.supervisionar` | Igual ao atendente: vê qualquer um com `chamados.ver_todos` ou `chat.supervisionar` | Não (precisa de usuário) |
| Distribuição automática (`/admin/distribuicao`: ver, mudar e distribuir agora) | Não | Só com `admin.estrutura` | Só com `admin.estrutura` | Sim |
| Aba Cliente do chamado (`GET /tickets/{id}/cliente`) | Não | Sim, em chamado que vê | Sim | Sim |
| Início do time (`/inicio`, `/inicio/contadores`) | Não | Sim. Sem `chamados.ver_todos`, só os próprios números | Sim | Sim |
| Painel, catálogo e relatórios (`/painel`, `/relatorios/*`, `/relatorios-personalizados/*`) | Não | Só com `relatorios.ver`. Relatórios `ace-*` pedem também `admin.logs` | Só com `relatorios.ver` (e `admin.logs` nos `ace-*`) | Sim |
| Exportar dados (`/exportar/*`) | Não | Só com `relatorios.exportar` | Só com `relatorios.exportar` | Sim |
| Backup da conta (`/exportar/backup`) | Não | Só com `relatorios.exportar` e `admin.conta` | Só com `relatorios.exportar` e `admin.conta` | Sim |
| Ler filas, políticas de SLA e respostas padrão (só pela API; as telas não usam respostas padrão desde 10/12/2026) | Não | Sim | Sim | Sim |
| Configurar filas, categorias, SLA, calendários, feriados, turnos, membros, respostas padrão e configurações da conta | Não | Não | Sim | Sim |
| Listar usuários (`GET /usuarios`) | Não | Sim | Sim | Sim |
| Exportar e anonimizar dados de um usuário (LGPD) | Não | Não | Sim | Sim |
| Sincronizar empresas e usuários | Não | Não | Não | Sim |
| Convites de equipe (`/equipe/convites`: ver, convidar e revogar). Convidar exige pelo menos um cargo (`cargo_ids`) | Não | Não | Só o Dono (Operador), com `admin.equipe` (veja "Hierarquia da equipe"). O Gestor tem `admin.equipe` e vê a lista, mas recebe `403` ao convidar ou revogar | Sim, menos para o papel Dono |
| Desvincular alguém da equipe (`POST /equipe/{id}/desvincular`) | Não | Não | Só o Dono, com `admin.equipe`, e só quem está abaixo. O Gestor recebe `403` | Sim, menos o Dono |
| Transferir o papel de Dono (`POST /equipe/transferir-dono`) | Não | Não | Só o Dono | Sim |
| Acessos de clientes (`GET`, `POST /convites-clientes` e `DELETE /convites-clientes/{id}`) | Não | Não | Só o Dono (Operador) | Sim |
| Cadastrar empresa cliente local (`POST /empresas-clientes/nova`, com CNPJ) | Não | Só com `clientes.editar` | Só com `clientes.editar` (o Gestor tem) | Sim |
| Consultar o CNPJ (`POST /cnpj/consultar`, ficha da Receita) | Não: precisa de sessão | Só com `clientes.editar` | Só com `clientes.editar` | Sim, e o gestor do produto (sessão da plataforma) |
| Painel da plataforma (`/plataforma/*`: ver a lista e a ficha, cadastrar empresas assinantes, convidar o Operador) | Não | Não | Não | Não. **Só o gestor do produto**, com a sessão da plataforma |
| Ver a ficha da empresa cliente, com os dados da Receita (`GET /empresas-clientes/{id}`) | Não | Só com `clientes.ver` | Só com `clientes.ver` | Sim |
| Editar a empresa cliente: nome, CNPJ e contato do responsável (`PATCH /empresas-clientes/{id}`) | Não | Só com `clientes.editar` | Só com `clientes.editar` | Sim |
| "Atualizar da Receita" da empresa cliente (`POST /empresas-clientes/{id}/cnpj/atualizar`) e da conta (`POST /conta/cnpj/atualizar`) | Não | Não | Só o Dono | Sim |
| Ver a ficha da conta (`GET /conta`) e editar nome, nicho, contato do responsável e CNPJ (`PATCH /conta`) | Não | Não | Só o Dono | Sim |
| Ligar o bloqueio de CNPJ irregular e mostrar a prorrogação ao cliente (`PUT /configuracoes`, `bloquear_cnpj_irregular` e `prorrogacao_visivel_cliente`) | Não | Só com `admin.estrutura` | Só com `admin.estrutura` | Sim |
| Receber os avisos de CNPJ do sininho (`cnpj_irregular_cliente`; `cnpj_informado_cliente` só em notificações antigas) | Não | Não | Só o Dono | Não tem |
| Trocar de empresa (`/auth/vinculos`, `/auth/trocar-empresa`) e renovar a sessão | Sim, só com login próprio | Sim, só com login próprio | Sim, só com login próprio | Não |
| Notificações | Próprias | Próprias | Próprias | Não tem |
| Listar categorias | Sim | Sim | Sim (e inativas) | Sim (e inativas) |

> Verificação (13/12/2026): o fluxo de convites (Dono, Colaborador e cliente), desvincular e a recusa do Dono em ser desvinculado passam em `tests/api/login.test.mjs` contra o Supabase local. As recusas do Gestor (`403` em convidar, desvincular, acessos de clientes e ficha da conta) vêm da leitura do código (`compartilhado/acesso.js`, `servidor/rotas/equipe-acesso.js`, `servidor/rotas/cnpj.js`).

> Divergência do planejado: a tabela inicial dizia que atendente e gestor reabrem. No código só o cliente reabre e confirma.

> Divergência do planejado: a tabela inicial dizia "da sua fila". Até 09/12/2026 o atendente via todos os chamados das filas dele e os atribuídos a ele. Desde 10/12/2026 vê os atribuídos a ele e só os **sem responsável** das filas dele. Quando outro atendente assume, o chamado some da lista dos demais (decisão 0013). Desde 17/12/2026, a carteira e o cargo de chamados ampliam o que ele vê (decisões 0019 e 0021).

## Papéis e permissões

Cada usuário do time (atendente ou gestor) tem um **papel**, e cada papel tem uma lista de permissões. A lista de chaves está em `compartilhado/permissoes.js` (18 chaves). A API confere com `tem` e `exigirPerm` (`servidor/permissoes.js`). O token da conta tem todas as permissões. Cliente não tem papel nem permissões.

| Chave | O que libera |
| --- | --- |
| `chamados.ver_todos` | Ver chamados de todas as filas |
| `chamados.atender` | Responder e assumir chamados |
| `chamados.encerrar` | Encerrar chamados manualmente |
| `chat.atender` | Atender no chat (ver a fila, aceitar, responder, encerrar e abrir chamado) |
| `chat.supervisionar` | Ver status da equipe e pausas; ver, transferir e encerrar qualquer conversa do chat |
| `clientes.ver` | Ver clientes e empresas |
| `clientes.editar` | Cadastrar, editar e importar clientes |
| `satisfacao.ver` | Ver avaliações |
| `chatbot.editar` | Criar, editar, simular e publicar chatbots |
| `relatorios.ver` | Ver indicadores e relatórios |
| `relatorios.exportar` | Exportar dados e backup |
| `artigos.editar` | Criar, editar, apagar e importar artigos da base de conhecimento |
| `documentos.ver` | Ver os documentos de todas as empresas clientes (inclusive a lixeira) |
| `documentos.gerenciar` | Em qualquer empresa cliente: subir, renomear, mover, mandar para a lixeira, restaurar e criar pastas extras. Implica ver. Não apaga de vez |
| `admin.equipe` | Gerenciar usuários e papéis; exportar e anonimizar dados de usuário (LGPD) |
| `admin.estrutura` | Filas, categorias, prazos, horários, calendários, turnos e membros de fila; ver categorias inativas |
| `admin.conta` | Dados da conta, aparência, políticas e segurança |
| `admin.logs` | Ver log de acessos e auditoria |

Papéis padrão de toda conta (`sistema = true`, não podem ser apagados; o nome não muda, mas as permissões podem; o Dono mantém as 18):

| Papel | Permissões |
| --- | --- |
| Dono (Operador nas telas) | As 18. É quem o gestor do produto convida ao cadastrar a empresa. Só muda por transferência |
| Gestor | As 18 (as 16 de 13/12/2026, mais `documentos.ver` e `documentos.gerenciar` de 14/12/2026; antes não tinha `admin.conta`). Mas só o Dono convida, desvincula, cuida dos acessos de clientes e da ficha da conta: a API confere pelo **nome** do papel |
| Supervisor | `chamados.ver_todos`, `chamados.atender`, `chat.atender`, `chat.supervisionar`, `clientes.ver`, `satisfacao.ver`, `relatorios.ver`, `admin.logs`, `documentos.ver` |
| Atendente (Colaborador nas telas) | `chamados.atender`, `chat.atender`, `clientes.ver` |

- Conta nova nasce com os quatro papéis (o Dono veio com o login próprio, em 12/12/2026). Contas que já existiam ganharam o papel Dono **sem ninguém nele**; o token da conta nomeia o primeiro Dono por `POST /equipe/transferir-dono`. A migration `20261214000200` (13/12/2026) **apagou o papel Administrador**: quem o tinha virou Gestor, e os convites pendentes dele foram revogados.
- Usuário novo sem papel recebe Gestor (se for gestor) ou Atendente (se for atendente). O SSO não define papel (o perfil `gestor` do SSO vira o papel Gestor). Quem aceita o convite entra com o papel do convite; o Operador da empresa nova entra como Dono, pelo convite que o gestor do produto manda ao cadastrar a empresa.
- Perfil vindo do SSO e de `POST /usuarios`: a plataforma de origem só define se a pessoa é cliente ou do time. Para quem já é do time, o perfil e o papel definidos no Ticket são mantidos (o SSO não promove a gestor). Cliente que passa a ser do time entra como atendente, sem papel. Quem vira cliente perde o papel e sai de todas as filas.
- Usuário sem papel (caso raro) cai nas permissões do perfil: gestor tem todas; atendente tem `chamados.atender`, `chat.atender` e `clientes.ver`.
- Em `POST` e `PATCH /admin/equipe`, o perfil do usuário muda junto com o papel: `gestor` se o papel tem `admin.equipe`, `admin.estrutura` ou `admin.conta`; senão `atendente`.
- O Dono não perde nenhuma das 18 permissões. Papel com usuários não é apagado. Ninguém desativa o próprio acesso.
- O papel Dono (Operador) não se atribui por `POST` nem `PATCH /admin/equipe` (`409 conflito`). Desativar o Dono ou trocar o papel dele dá `409 dono_protegido`.
- Limites de quem tem `admin.equipe` (o token da conta pode tudo): só concede permissões que o próprio papel tem (`403` caso contrário); não edita nem apaga papel que tenha permissões que ele não tem; não ativa, desativa nem troca o papel de usuário que tenha permissões que ele não tem; ninguém troca o próprio papel. Sem isso, quem só tinha `admin.equipe` podia se dar todas as outras permissões.

As rotas antigas que exigiam o perfil "gestor" agora exigem a permissão do papel: cadastros de estrutura (filas, categorias, políticas de SLA, calendários, feriados, turnos, membros de fila, respostas padrão, `GET` e `PUT /configuracoes`) pedem `admin.estrutura`; exportação e anonimização LGPD pedem `admin.equipe`. Também dependem de `admin.estrutura` o parâmetro `incluir_inativas` de `GET /categorias` e a flag `configurar` de `GET /me`. Nos papéis padrão o acesso continua igual ao de antes.

> Divergência do planejado: a tabela de ações acima ainda usa a coluna "Gestor". Na API, a regra é a permissão do papel, não o perfil.

> A confirmar: as chaves `clientes.ver` e `clientes.editar` ainda não protegem as rotas de clientes (`/clientes` e `/empresas`), porque esse módulo não existe no back-end. `clientes.editar` já protege `PUT /empresas-clientes/{id}/produtos`, `POST /empresas-clientes/nova`, `POST /cnpj/consultar` (para a equipe) e, desde o CNPJ (13/12/2026), `PATCH /empresas-clientes/{id}`; `clientes.ver` protege `GET /empresas-clientes/{id}`. Desde a base de conhecimento, `artigos.editar` protege `POST`, `PATCH`, `DELETE /artigos` e `POST /artigos/importar`, e `admin.estrutura` protege `POST` e `PATCH /produtos` (a importação com produtos exige as duas). Desde a fase 2, `chat.atender`, `chat.supervisionar` e `chatbot.editar` protegem as rotas do chat e dos chatbots. Desde a fase 3, `relatorios.ver` e `relatorios.exportar` protegem indicadores, relatórios e exportação.

Regras dos indicadores (fase 3):

- Quem não tem `chamados.ver_todos` vê no Início só os próprios números (a API filtra por `atendente_id` do próprio usuário). O Painel, os relatórios e a exportação não têm esse filtro automático: quem tem `relatorios.ver` vê os dados da conta inteira.
- Relatórios do log de acessos (`ace-equipe` e `ace-clientes`) pedem `relatorios.ver` e `admin.logs`.
- O backup em JSON inclui notas internas dos chamados; por isso pede também `admin.conta`.
- Na tela, Chamados é um item único do menu para todo o time (desde 10/12/2026 não há mais submenus que dependam de `chamados.ver_todos`; "Meus chamados" saiu). A tela tem as abas "Sem responsável" e "Com responsável"; para quem não tem `chamados.ver_todos` a segunda se chama "Comigo" e o filtro Responsável não aparece. A seção Distribuição da Administração exige `admin.estrutura`. O que o atendente vê vem da API, como na seção "Visibilidade de chamados". Em Relatórios, a aba Satisfação exige `satisfacao.ver`, o botão de exportar exige `relatorios.exportar` e o backup em JSON exige `admin.conta`.
- A tela "Acompanhamento do atendente" usa `GET /equipe/{id}/atividade`: a API só responde para quem tem `chamados.ver_todos` ou `chat.supervisionar`, ou para o próprio atendente.

Regras do chat (fase 2):

- Cliente só vê e age nas próprias conversas. Conversa de outro cliente responde 404.
- O atendente com `chat.atender` aceita conversas até o `limite_chats_por_atendente` da conta (de 1 a 20; padrão 3). Passou do limite: `409 limite_chats`.
- Só quem está na conversa responde, encerra ou abre chamado a partir dela. Quem tem `chat.supervisionar` pode também transferir e encerrar qualquer conversa.
- Atendente sem `chat.supervisionar` só transfere se a política `atendente.pode_transferir_chat` da conta estiver ligada (padrão: ligada).
- O token da conta não usa o console do chat (`/chats/*`), porque não tem usuário. Ele gerencia chatbots.

Regras de Meus documentos (14/12/2026; código em `compartilhado/documentos.js`, função `acessoDocumentos`; rotas em `docs/api.md`):

| Ação | Pessoa da empresa cliente | Equipe com `documentos.ver` | Equipe com `documentos.gerenciar`, colaborador responsável da empresa ou Operador | Só o Operador (Dono) |
| --- | --- | --- | --- | --- |
| Ver e baixar documentos | Só da própria empresa (outra empresa: `404`) | Sim, de todas | Sim | Sim |
| Enviar, renomear e mover documentos, mandar para a lixeira | Sim, na própria empresa | Não | Sim | Sim |
| Criar, renomear, mover pasta extra e mandá-la para a lixeira | Não | Não | Sim | Sim |
| Ver a lixeira | Não | Sim | Sim | Sim |
| Restaurar da lixeira | Não | Não | Sim | Sim |
| Apagar de vez (só o que está na lixeira) | Não | Não | Não | Sim |
| Modelo de pastas (`/documentos/modelo*`) | Não | Não | Não | Sim |

- **Gerenciar implica ver.** Quem tem só `documentos.gerenciar` (ou é o responsável da empresa) vê a árvore e a lixeira, mesmo sem `documentos.ver`.
- **Colaborador responsável:** o colaborador definido em `empresas_clientes.colaborador_responsavel_id` tem, na empresa dele, os mesmos poderes de `documentos.gerenciar`, mesmo sem a chave (por exemplo, um Colaborador/Atendente, que não tem nenhuma chave de documentos). Ele não apaga de vez. Fora da empresa dele, não tem poder nenhum.
- **Quem define o colaborador responsável:** `PATCH /empresas-clientes/{id}` com `colaborador_responsavel_id` exige `clientes.editar` **e** (`documentos.gerenciar` ou ser o Dono). Só `clientes.editar` não basta: assim ninguém se nomeia responsável para ganhar acesso aos documentos.
- **Modelo de pastas e apagar de vez** são conferidos pelo **nome** do papel (`Dono`), como as outras ações exclusivas do Operador. O Gestor, mesmo com as duas chaves, não os faz.
- **Token da conta:** recusado em todas as rotas de documentos (`403`).
- **Papéis personalizados** da conta não ganham as chaves sozinhos: o Operador as concede pela tela de papéis.

## Hierarquia da equipe (login próprio)

Desde 12/12/2026 (decisão `docs/decisoes/0015-login-autonomo.md`), simplificada em 13/12/2026 (decisão `docs/decisoes/0018-cadastro-interno-sem-administrador.md`: sem Administrador). Vale para convidar, revogar convite, desvincular, acessos de clientes e a ficha da conta. Código em `compartilhado/acesso.js` (`nivelPapel`, `podeConvidar`, `podeDesvincular`, `podeGerirClientes`).

| Nível | Papéis | Convida | Desvincula | Convida clientes e cadastra empresas clientes | Ficha da conta | Transfere o Dono |
| --- | --- | --- | --- | --- | --- | --- |
| 3 | Token da conta (sistema) | Qualquer papel, menos Dono | Quem não é Dono | Sim | Sim | Sim |
| 2 | Dono (Operador) | Colaborador, Gestor, Supervisor e papéis da conta | Os mesmos papéis | Sim | Sim | Sim |
| 1 | Colaborador (Atendente), Gestor, Supervisor e papéis da conta | Ninguém | Ninguém | Não | Não | Não |

- Ninguém convida para o papel Dono. Ele só muda por transferência.
- O Dono nunca é desvinculado, e ninguém desvincula a si mesmo.
- Além do nível, convidar exige `admin.equipe` e só concede papel cujas permissões o próprio papel já tem.
- O nível vem do **nome** do papel (`Dono`). Um papel criado pela conta, e o Gestor, ficam sempre no nível 1, mesmo com as 18 permissões.
- Cadastrar empresa cliente (`POST /empresas-clientes/nova`) pede só `clientes.editar`, não o nível 2: o Gestor também cadastra. Já convidar clientes pede o nível 2.
- **Um vínculo de equipe por vez.** Quem é equipe ativa de uma empresa não pode ser convidado nem entrar na equipe de outra, até ser desvinculado (índice `usuarios_um_vinculo_equipe`). O cliente pode ter vários vínculos.

> Divergência do planejado: o Gestor tem as 18 permissões, inclusive `admin.equipe`, mas a API recusa os convites, o desvincular, os acessos de clientes e a ficha da conta (`403`), porque pedem nível 2. As telas já escondem o que a API recusa (Convites, Transferir papel, Acessos de clientes), menos o item "Desvincular da empresa" do menu da equipe, que aparece para quem tem `admin.equipe` e dá `403` para o Gestor.

> A confirmar: não há saída para o colaborador "preso" se o Operador da empresa antiga sumir (pergunta em aberto nº 1 do memo `docs/memos/login-autonomo.md`). Hoje o gestor do produto pode convidar outro Operador só enquanto a empresa não tem Operador ativo (`POST /plataforma/contas/{id}/convite-dono`).

## Cargos e carteira

Desde 17/12/2026 (decisões `docs/decisoes/0019-cargos-carteira-e-pm.md` e `docs/decisoes/0021-quem-responde-contatos-e-chamados.md`; desenho em `docs/designs/cargos-e-carteira.md`). O **cargo** diz o que a pessoa atende e em qual canal responde ao cliente; o **papel** diz o que ela pode fazer e ver. O cargo não dá nem tira permissão por chave, mas **nenhum papel dispensa o cargo de chamados**. Código em `servidor/rotas/cargos.js`, `servidor/permissoes.js` (`respondeChamados`), `servidor/distribuicao.js` e `compartilhado/distribuicao.js` (`escolherDaCarteira`).

- Cargos fixos da conta: Project Manager, Auditoria, TI, Analista de CRM e Encarregado (o cargo se chamou Responsável até 17/12/2026). Ninguém cria, renomeia ou apaga cargo pela API.
- **Quem responde o quê:** Project Manager, Auditoria, TI e Analista de CRM respondem contatos; Encarregado responde chamados. `GET /me` devolve isso em `responde`.
- **Chamados:** só quem tem cargo de chamados (Encarregado) responde ao cliente, assume, resolve, muda o status para Em atendimento ou Aguardando cliente, e pode ser o responsável por um chamado. Vale para atendente, Gestor e Operador. O token da conta responde. Nota interna qualquer pessoa do time escreve. Quem administra (Gestor, Operador, token da conta) continua mudando nível, prioridade e responsável, e encerrando o chamado, sem ter o cargo. O atendente sem o cargo recebe `403` em qualquer `PATCH` de chamado e em `escalar`. O banco repete a regra (gatilhos `tickets_responsavel_com_cargo` e `ticket_mensagens_cargo`).
- **Contatos (só na demonstração e nos dados de exemplo):** o contato do cliente chega na PM da carteira dele. Responde quem tem cargo de contatos e é o responsável pelo contato ou a PM do cliente. Transfere o contato **só a PM do cliente**: Operador, Gestor, outra PM e o próprio responsável recebem `403`. O contato aberto pelo time fica com quem abriu, e só a PM do cliente escolhe outra pessoa. Quem não tem cargo de contatos não abre contato. Cliente sem PM: contato sem responsável, até a carteira ganhar uma PM.
- Só o **Operador** (papel `Dono`, conferido pelo nome do papel) ou o token da conta define os cargos de uma pessoa e a carteira de uma empresa cliente. O Gestor, mesmo com `admin.equipe`, recebe `403`.
- Todo o time lê a lista de cargos. A carteira de uma empresa pede `clientes.ver`. O cliente final recebe `403` nas duas.
- Cargo e carteira são só da equipe ativa. Quem é desativado, desvinculado ou vira cliente perde os dois.
- A **carteira** da empresa diz quem cuida dela: o chamado novo vai primeiro para quem tem cargo de chamados na carteira (regra `carteira`), e a pessoa vê todos os chamados da carteira dela. **Para chamados não existe mais "PM do cliente"** (decisão 0021): a PM não recebe o chamado novo nem designa por causa do cargo. Para contatos a PM do cliente existe: é ela quem recebe e transfere o contato (veja acima).
- Quem designa o responsável de um chamado: Gestor, Operador e token da conta (a qualquer pessoa com cargo de chamados) e o atendente com cargo de chamados, em chamado dele, sem responsável, ou da fila ou da carteira do cliente. A lista de quem pode ser escolhido vem em `designaveis` (`GET /tickets/{id}`).
- Quem foi designado assume por `POST /tickets/{id}/assumir` se tiver cargo de chamados e o chamado for dele, estiver sem responsável, ou for da fila ou da carteira do cliente.
- Quem é o responsável pelo chamado também prorroga o prazo (desde 17/12/2026, decisão `docs/decisoes/0020-tramites-prazos-e-resposta-por-email.md`): só o responsável e o Operador. Conferido pelo nome do papel (`Dono`) e por `responsavel_id`, e não por chave de permissão nem por cargo.
- Chamado de outro cliente, sem relação com a pessoa: `404`, como sempre.

> Atenção: `POST` e `PATCH /admin/equipe` (equipe do SSO) não pedem nem definem cargo. Quem entra por esse caminho fica sem cargo até o Operador definir por `PUT /equipe/{id}/cargos`.

## Painel da plataforma

Desde 13/12/2026 (decisão 0018). O **gestor do produto** é quem cadastra as empresas assinantes. Ele não é papel de nenhuma conta: fica em `tickets.gestores_produto` (sem `conta_id`) e é criado só pelo script `scripts/criar-gestor.mjs`.

- O login é o de empresa (`POST /auth/login` com `tipo: "empresa"`); a API devolve uma sessão sem conta (emissor `tickets-api:plataforma`).
- A sessão da plataforma só abre as rotas `/plataforma/*` e `POST /cnpj/consultar`. Não abre nenhuma rota de uma conta, e as sessões de uma conta não abrem as da plataforma (`401`).
- O gestor do produto não lê chamados, clientes nem configuração de nenhuma empresa. Só cadastra a empresa, vê a lista (com contagens) e convida o Operador.
- Todas as empresas, de todos os gestores, aparecem na lista de qualquer gestor do produto.

## Visibilidade de chamados

- A API aplica o filtro em toda leitura e ação sobre um chamado (`filtroVisibilidade`). Quem tem `chamados.ver_todos` (ou o token da conta) vê todos os chamados da conta. Cliente vê os da empresa. Os demais (atendente sem `chamados.ver_todos`) veem:
  - os chamados em que são o responsável;
  - os que estão **sem responsável** nas filas de que são membros;
  - os que estão **sem responsável** e são de empresa cliente da carteira deles (desde 17/12/2026);
  - quem tem cargo de chamados (decisão 0021, 17/12/2026) vê também **todos os chamados** das empresas da carteira dele (acompanha quem recebeu) e os **sem responsável** em que nem a carteira do cliente nem a fila têm quem responda (senão o chamado ficaria parado sem ninguém ver).

  Chamado de outro atendente fora desses casos só aparece com `chamados.ver_todos`.
- Chamado que o perfil não vê responde **404**, nunca 403. A API não revela que ele existe. O mesmo vale para chamado de outra conta e para id malformado.
- 403 (`sem_permissao`) aparece só quando o usuário vê o chamado mas não pode fazer a ação (ex.: atendente que vê o chamado por ser o responsável, mas não é membro da fila, tentando repassá-lo a outra pessoa; ou cliente enviando nota interna).
- Nota interna nunca sai para o cliente, nem na tela nem na API: filtrada no detalhe e nos anexos.

## Nível de banco

A API aplica a tabela acima. O banco garante o isolamento entre contas e os limites do papel `tickets_api`:

- Toda linha é filtrada por `conta_id` (RLS, política `isolamento_conta`). A API roda cada transação como `tickets_api` com `app.conta_id` vindo do token.
- Chamados, mensagens e anexos não podem ser apagados.
- Eventos (`ticket_eventos`) só podem ser lidos e inseridos. Nem o dono altera ou apaga.
- Um usuário com perfil `cliente` precisa ter empresa cliente. Atendente e gestor não têm.
- Em `contas`, a API só altera nome, marca e fuso e, desde o CNPJ, as colunas de CNPJ, da Receita, de responsável e `nicho`.
- As funções `autenticar_token_conta` e `sso_da_conta`, mais as do login próprio e do cadastro interno (`vinculos_da_identidade`, `equipe_em_outra_conta`, `convite_por_hash`, `identidade_existe`, `gestor_produto`, `plataforma_contas` e `plataforma_criar_conta`) e as quatro do CNPJ (`cnpj_cache_ler`, `cnpj_cache_gravar`, `cnpj_pendentes` e `cnpj_aplicar`), são as únicas que a API chama sem conta definida. `criar_conta` e `criar_papeis_padrao` não são executáveis pela API, e `cnpj_cache_limpar` só roda no `pg_cron`.
- `cnpj_consultas` (cache global de CNPJ, sem `conta_id`) e `gestores_produto` (gestores do produto, sem `conta_id`): a API não tem nenhum acesso direto às tabelas, só pelas funções acima.
- `relatorios_personalizados`: a API lê, grava e apaga (não altera). Com RLS por conta.
- `convites_equipe`: a API lê, grava e altera (não apaga). Com RLS por conta. `codigos_clientes` (histórico): a API não tem acesso desde 13/12/2026.
- `cargos`: a API só lê (criar, renomear e apagar dão `42501`). `convite_cargos`, `usuario_cargos` e `carteira_clientes`: a API lê, grava e apaga (não altera). Todas com RLS por conta.
- `prazo_prorrogacoes`: a API só lê e grava (alterar ou apagar dá `42501`). `emails_recebidos`: a API lê, grava e altera (não apaga; quem apaga é o job de retenção de 90 dias). Ambas com RLS por conta. `definir_email_token` e `chamado_do_email_token` são `security definer` e não filtram por conta: o token é a prova, e a API o confere de novo com o HMAC do servidor.
- `papeis` e `avaliacoes`: a API lê, grava e apaga. `pausas`: lê, grava e altera. `log_acessos`: só lê (quem grava é `registrar_acesso`). Todas com RLS por conta.

Limite de requisições: vale por conta, igual para todos os perfis (`docs/api.md`).

O banco não separa nota interna de mensagem pública por perfil. Esse filtro é da API.
