# Perfis e permissões

As regras abaixo estão em `servidor/permissoes.js` e nas rotas. Há quatro perfis na API: cliente, atendente, gestor e **sistema** (token da conta, sem usuário). Desde 18/12/2026 (decisão `docs/decisoes/0022-so-operador-e-colaborador.md`) a equipe de cada conta tem só dois papéis: o **Operador** (papel `Dono`, perfil `gestor`), que faz a gestão, e o **Colaborador** (papel `Atendente`, perfil `atendente`), com os cargos. O perfil `gestor` é só o nome técnico de quem administra a conta, e hoje só o Operador o tem. Nesta tabela, "time" é Colaborador, Operador ou sistema. Há ainda o **gestor do produto** (Grupo Silva): ele não é um perfil de uma conta, não tem `conta_id` e só usa o painel da plataforma (seção "Painel da plataforma" abaixo). Não confunda os dois.

Parte das ações depende também das **permissões do papel** (seção "Papéis e permissões" abaixo). O Operador tem as 18 permissões e elas não mudam. As do Colaborador valem para **todos** os colaboradores e o Operador as escolhe. Onde a coluna do Colaborador diz "só com" uma chave, leia "só se o Operador ligou essa permissão para os colaboradores".

| Ação | Cliente | Colaborador (perfil `atendente`) | Operador (perfil `gestor`) | Sistema |
| --- | --- | --- | --- | --- |
| Abrir chamado | Sim (própria empresa; nunca escolhe a prioridade: ela vem da categoria, ou da de cliente top no Helum; decisão 0028) | Sim (informa a empresa) | Sim | Sim (informa a empresa) |
| Ver chamados | Só os que ele abriu, mais os que o time ou a API abriram em nome da empresa dele (esses todos os clientes da empresa veem). Não vê o chamado de um colega (desde 18/12/2026, decisão 0027) | Com o cargo de chamados (Encarregado): todos os da conta, sem depender de carteira ou fila (desde 18/12/2026, decisão 0021). Sem o cargo: os atribuídos a ele e os sem responsável das filas de que é membro e das empresas da carteira dele; a não ser que o papel tenha `chamados.ver_todos` (padrão desligado). Sem o cargo, não vê chamado de outro colaborador fora disso, mesmo da mesma fila (veja "Visibilidade de chamados") | Todos da conta (`chamados.ver_todos`) | Todos da conta |
| Responder (mensagem pública) | Sim | Só com cargo de chamados (Encarregado); sem ele, `403`. Sem o cargo, a tela mostra só a nota interna | Só com cargo de chamados; sem ele, `403` (nem o Operador responde sem o cargo) | Sim |
| Nota interna (criar e ver) | Não, nem vê | Sim, mesmo sem cargo de chamados | Sim | Sim |
| Ver eventos (histórico) do chamado | Não | Sim | Sim | Sim |
| Enviar e baixar anexos | Sim, só de chamados que vê; não vê anexo de nota interna | Sim | Sim | Sim |
| Assumir chamado | Não | Só com cargo de chamados (senão `403`). Qualquer chamado aberto que ele vê, mesmo com outro responsável; a fila e a carteira não limitam (desde 18/12/2026) | Só com cargo de chamados (senão `403`) | Não (precisa de usuário) |
| Atribuir responsável (PATCH) | Não | Só com cargo de chamados, a qualquer pessoa com cargo de chamados (`400` se a pessoa escolhida não tem o cargo), em qualquer chamado aberto que vê; a fila e a carteira não limitam (desde 18/12/2026) | Sim, a qualquer pessoa com cargo de chamados (mesmo sem ter o cargo) | Sim |
| Ver os cargos da conta (`GET /cargos`) e a carteira de uma empresa cliente (`GET /empresas-clientes/{id}/atendentes`, com `clientes.ver`) | Não | Sim (a carteira, só com `clientes.ver`) | Sim | Sim |
| Definir os cargos de uma pessoa (`PUT /equipe/{id}/cargos`) e a carteira de uma empresa cliente (`PUT /empresas-clientes/{id}/atendentes`) | Não | Não | Sim | Sim |
| Mudar status Novo para Em atendimento e Em atendimento para Aguardando cliente | Não | Só com cargo de chamados | Só com cargo de chamados | Sim |
| Resolver | Não | Só com cargo de chamados | Só com cargo de chamados | Sim |
| Escalar nível e mudar prioridade | Não | Só com cargo de chamados | Sim, sem precisar do cargo | Sim |
| Prorrogar o prazo (`POST /tickets/{id}/prorrogar`), só em chamado aberto | Não (`403`) | Só se for o responsável pelo chamado. Outro colaborador que vê o chamado recebe `403`; quem não o vê, `404` | Sim: o Operador (papel `Dono`) prorroga qualquer chamado | Sim |
| Informar a data esperada ao abrir o chamado (`expectativa_cliente_em`) | Sim | Sim | Sim | Sim. Ninguém edita depois |
| Ver a previsão de retorno (`sla.vence_em`) | Sim, se a conta deixar (`cliente.ver_prazo`, padrão ligado) | Sim | Sim | Sim |
| Ver o histórico de situação (`historico_status`: de, para e quando; sem autor nem motivo) | Só se a conta deixar (`cliente.ver_historico_status`, padrão ligado) | Não (vê os `eventos` completos) | Não (vê os `eventos` completos) | Não (vê os `eventos` completos) |
| Ver o prazo original e a contagem de prorrogações (`sla.vence_original_em`, `sla.prorrogacoes`) | Não | Sim | Sim | Sim |
| Ver a lista de prorrogações com o motivo (`prorrogacoes` no detalhe) | Só se a conta deixar (`prorrogacao_visivel_cliente`, padrão ligado) e mostrar o prazo (`cliente.ver_prazo`) | Sim | Sim | Sim |
| Ver os cargos do autor de cada mensagem e do responsável (`autor_cargos`, `responsavel.cargos`) | Não | Sim | Sim | Sim |
| Ver os e-mails de resposta recusados ou ignorados (`GET /emails-recebidos`) | Não | Não | Sim | Sim |
| Responder o chamado por e-mail (`POST /webhooks/email`, chamado pelo provedor) | Sim, o cliente ativo que tem acesso ao chamado (quem o abriu ou, se o time ou a API abriu em nome da empresa, qualquer cliente ativo dela). Em chamado Resolvido ou Fechado a resposta é recusada | Não | Não | Não |
| Fechar manualmente (exige motivo) | Não | Só com cargo de chamados e `chamados.encerrar` no papel (padrão desligado) | Sim (tem `chamados.encerrar`); não precisa do cargo | Sim |
| Confirmar solução | Sim | Não | Não | Não |
| Reabrir | Não (nada reabre; `POST /tickets/{id}/reabrir` responde sempre `409 reabertura_desativada`) | Não | Não | Não |
| Encerrar o próprio chamado aberto (`POST /tickets/{id}/encerrar`) | Só se a conta deixar (`cliente.pode_encerrar`, padrão desligado); senão `409 desativado` | Não | Não | Não |
| Resolver com o prazo vencido | Não | Precisa de `justificativa` (nota interna) se `atendente.justificar_prazo_vencido` estiver ligada (padrão) | Idem | Não precisa (token da conta) |
| Avaliar o atendimento (`POST /tickets/{id}/avaliar`) | Sim, em chamado Resolvido ou Fechado | Não | Não | Não |
| Ver avaliações (`GET /avaliacoes`) | Não | Só com `satisfacao.ver` (padrão desligado) | Sim | Sim |
| Mudar o próprio status (online, pausa, offline) | Não | Sim | Sim | Não (precisa de usuário) |
| Ver status da equipe (`GET /equipe/status`) | Não | Sim | Sim | Sim |
| Ver pausas (`GET /pausas`) | Não | Só com `chat.supervisionar` | Sim | Sim |
| Conversar no chat como cliente (`/chat/*`) | Sim, só nas próprias conversas | Não | Não | Não |
| Atender no chat (`/chats/*`: ver, aceitar, responder, transferir, encerrar, abrir chamado) | Não | Só com `chat.atender`. Vê a fila de espera só das filas de que é membro e as conversas dele | Sim. Com `chat.supervisionar`, vê todas as conversas | Não (precisa de usuário) |
| Gerenciar chatbots (`/chatbots`) | Não | Só com `chatbot.editar` | Sim | Sim |
| Ver e editar as permissões dos papéis (`GET`, `PUT /admin/papeis`) e a equipe (`/admin/equipe`) | Não | Não: as chaves `admin.*` são só do Operador | Sim | Sim |
| Políticas, dados da conta e segurança (`/admin/politicas`, `/admin/conta`, `/admin/seguranca`) | Não | Não | Sim | Sim |
| Chat e chamados inativos (`/admin/chat-config`, `/admin/inativos`) | Não | Não | Sim | Sim |
| Log de acessos e auditoria | Não | Não | Sim | Sim |
| Ver a atividade de um colaborador (`GET /equipe/{id}/atividade`) | Não | Só a própria, a não ser que o papel tenha `chamados.ver_todos` ou `chat.supervisionar` | Sim, qualquer um | Não (precisa de usuário) |
| Distribuição automática (`/admin/distribuicao`: ver, mudar e distribuir agora) | Não | Não | Sim | Sim |
| Aba Cliente do chamado (`GET /tickets/{id}/cliente`) | Não | Sim, em chamado que vê | Sim | Sim |
| Início do time (`/inicio`, `/inicio/contadores`) | Não | Sim. Sem `chamados.ver_todos`, só os próprios números | Sim | Sim |
| Painel, catálogo e relatórios (`/painel`, `/relatorios/*`, `/relatorios-personalizados/*`) | Não | Só com `relatorios.ver` (padrão desligado). Os relatórios `ace-*` pedem também `admin.logs`, que o Colaborador nunca tem | Sim | Sim |
| Exportar dados (`/exportar/*`) | Não | Só com `relatorios.exportar` (padrão desligado) | Sim | Sim |
| Backup da conta (`/exportar/backup`) | Não | Não (pede `admin.conta`) | Sim | Sim |
| Ler filas, políticas de SLA e respostas padrão (só pela API; as telas não usam respostas padrão desde 10/12/2026) | Não | Sim | Sim | Sim |
| Configurar filas, categorias, SLA, calendários, feriados, turnos, membros, respostas padrão e configurações da conta | Não | Não | Sim | Sim |
| Listar usuários (`GET /usuarios`) | Não | Sim | Sim | Sim |
| Exportar e anonimizar dados de um usuário (LGPD) | Não | Não | Sim | Sim |
| Sincronizar empresas e usuários | Não | Não | Não | Sim |
| Convites de equipe (`/equipe/convites`: ver, convidar e revogar). Convidar exige pelo menos um cargo (`cargo_ids`) e sempre convida Colaborador | Não | Não | Sim, com `admin.equipe` (veja "Hierarquia da equipe") | Sim, só para Colaborador |
| Desvincular alguém da equipe (`POST /equipe/{id}/desvincular`) | Não | Não | Sim, com `admin.equipe` | Sim, menos o Operador |
| Transferir o papel de Operador (`POST /equipe/transferir-dono`) | Não | Não | Sim | Sim |
| Acessos de clientes (`GET`, `POST /convites-clientes` e `DELETE /convites-clientes/{id}`). Desde 18/12/2026 o convite pode sair sem empresa, e a empresa cliente nasce no aceite (decisão 0025); quem aceita é o cliente, por link público, e não ganha permissão nova | Não | Não | Sim | Sim |
| Cadastrar empresa cliente local (`POST /empresas-clientes/nova`, com CNPJ) | Não | Só com `clientes.editar` (padrão desligado) | Sim | Sim |
| Consultar o CNPJ (`POST /cnpj/consultar`, ficha da Receita) | Não: precisa de sessão | Só com `clientes.editar` | Sim | Sim, e o gestor do produto (sessão da plataforma) |
| Painel da plataforma (`/plataforma/*`: ver a lista e a ficha, cadastrar empresas assinantes, convidar o Operador) | Não | Não | Não | Não. **Só o gestor do produto**, com a sessão da plataforma |
| Ver a ficha da empresa cliente, com os dados da Receita (`GET /empresas-clientes/{id}`) | Não | Sim, com `clientes.ver` (padrão ligado) | Sim | Sim |
| Ver a aba Clientes: tabela (`GET /empresas-clientes/painel`) e ficha (`GET /empresas-clientes/{id}/ficha`), com a linha do tempo | Não | Sim, com `clientes.ver` (padrão ligado); sem as linhas de convite ainda não aceito | Sim | Sim |
| Editar as informações do time e marcar o checklist de entrada de uma empresa cliente (`PATCH .../informacoes`, `PUT .../checklist`) | Não | Só se for a **PM dessa empresa**; os outros recebem `403` | Sim | Sim |
| Definir a PM de uma empresa cliente (`PUT /empresas-clientes/{id}/pm`), na linha da tabela ou na ficha | Não | Não | Sim | Sim |
| Editar a empresa cliente: nome, CNPJ e contato do responsável (`PATCH /empresas-clientes/{id}`) | Não | Só com `clientes.editar` | Sim | Sim |
| "Atualizar da Receita" da empresa cliente (`POST /empresas-clientes/{id}/cnpj/atualizar`) e da conta (`POST /conta/cnpj/atualizar`) | Não | Não | Sim | Sim |
| Ver a ficha da conta (`GET /conta`) e editar nome, nicho, contato do responsável e CNPJ (`PATCH /conta`) | Não | Não | Sim | Sim |
| Ligar o bloqueio de CNPJ irregular e mostrar a prorrogação ao cliente (`PUT /configuracoes`, `bloquear_cnpj_irregular` e `prorrogacao_visivel_cliente`) | Não | Não | Sim | Sim |
| Receber os avisos de CNPJ do sininho (`cnpj_irregular_cliente`; `cnpj_informado_cliente` só em notificações antigas) | Não | Não | Sim | Não tem |
| Trocar de empresa (`/auth/vinculos`, `/auth/trocar-empresa`), renovar e sair (`/auth/sair`) | Sim, só com login próprio | Sim, só com login próprio | Sim, só com login próprio | Não |
| Notificações | Próprias | Próprias | Próprias | Não tem |
| Listar categorias | Sim | Sim | Sim (e inativas) | Sim (e inativas) |

> Verificação (13/12/2026): o fluxo de convites (Operador, Colaborador e cliente), desvincular e a recusa do Operador em ser desvinculado passam em `tests/api/login.test.mjs` contra o Supabase local. Em 18/12/2026, depois da decisão 0022, os testes unitários (149/149), o pgTAP na homologação (12 arquivos, sem falha) e a integração na homologação (120 testes: 108 passaram, 11 pulados, 1 falha por nome desatualizado no próprio teste, corrigido; `fase1.test.mjs` passou 11/11 ao rodar de novo) cobrem os dois papéis. Os 8 testes de resposta por e-mail, que precisam do segredo do cron, não rodaram na homologação.

> Divergência do planejado: a tabela inicial dizia que atendente e gestor reabrem e, depois, que só o cliente reabre. Desde 18/12/2026 (decisão 0027) ninguém reabre: o cliente só confirma ou abre um novo contato.

> Divergência do planejado: a tabela inicial dizia "da sua fila". Até 09/12/2026 o colaborador via todos os chamados das filas dele e os atribuídos a ele. Desde 10/12/2026 vê os atribuídos a ele e só os **sem responsável** das filas dele. Quando outro colaborador assume, o chamado some da lista dos demais (decisão 0013). Desde 17/12/2026, a carteira e o cargo de chamados ampliam o que ele vê (decisões 0019 e 0021). Desde 18/12/2026, quem tem o cargo de chamados vê todos os chamados da conta (alteração da decisão 0021).

> Mudança de 18/12/2026 (decisão 0022): não há mais papel intermediário. Relatórios, satisfação, documentos de todas as empresas, ver todos os chamados e a atividade de qualquer colaborador são do Operador, a não ser que ele ligue a permissão correspondente para todos os colaboradores.

## Papéis e permissões

Cada pessoa da equipe tem um **papel** (só existem dois: Operador e Colaborador), e cada papel tem uma lista de permissões. A lista de chaves está em `compartilhado/permissoes.js` (18 chaves). A API confere com `tem` e `exigirPerm` (`servidor/permissoes.js`). O token da conta tem todas as permissões. Cliente não tem papel nem permissões.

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
| `admin.equipe` | Gerenciar usuários e as permissões dos papéis; exportar e anonimizar dados de usuário (LGPD) |
| `admin.estrutura` | Filas, categorias, prazos, horários, calendários, turnos e membros de fila; ver categorias inativas |
| `admin.conta` | Dados da conta, aparência, políticas e segurança |
| `admin.logs` | Ver log de acessos e auditoria |

Os dois papéis de toda conta (`sistema = true`; a API não cria, renomeia nem apaga papel). Desde 18/12/2026 (decisão 0022) o banco só aceita estes dois nomes (`papeis_operador_ou_colaborador`) e não deixa o Colaborador ter nenhuma chave `admin.*` (`papeis_gestao_so_do_operador`):

| Papel | Permissões |
| --- | --- |
| Dono (Operador nas telas) | As 18, sempre. É quem o gestor do produto convida ao cadastrar a empresa. Só muda por transferência |
| Atendente (Colaborador nas telas) | Padrão: `chamados.atender`, `chat.atender` e `clientes.ver`. O Operador liga ou desliga as outras, menos as quatro `admin.*` (`admin.equipe`, `admin.estrutura`, `admin.conta` e `admin.logs`). O que ele escolhe vale para todos os colaboradores |

- Conta nova nasce com os dois papéis (o Dono veio com o login próprio, em 12/12/2026). Contas que já existiam ganharam o papel Dono **sem ninguém nele**; o token da conta nomeia o primeiro Dono por `POST /equipe/transferir-dono`.
- **O que a migration `20261221000100` fez** (aplicada na homologação em 18/12/2026): quem tinha Gestor, Supervisor ou papel criado pela conta virou Colaborador, com os cargos que já tinha; os convites pendentes para esses papéis foram revogados; os papéis foram apagados; o Colaborador perdeu as chaves `admin.*`. Antes, a migration `20261214000200` (13/12/2026) já tinha apagado o papel Administrador.
- Pessoa nova da equipe sem papel (SSO, sincronização, `POST /admin/equipe`) recebe sempre o papel Atendente (Colaborador). O gatilho `usuarios_papel_padrao` calcula o perfil pelo papel, em `insert` e em `update`: Dono dá perfil `gestor`; qualquer outro, `atendente`. Quem aceita o convite entra com o papel do convite; o Operador da empresa nova entra como Dono, pelo convite que o gestor do produto manda ao cadastrar a empresa.
- Perfil vindo do SSO e de `POST /usuarios`: a plataforma de origem só define se a pessoa é cliente ou do time. O perfil `gestor` continua aceito nesses dois caminhos, mas **cria Colaborador** (a resposta traz perfil `atendente`). Para quem já é da equipe, o perfil e o papel definidos no Ticket são mantidos. Cliente que passa a ser do time entra como atendente. Quem vira cliente perde o papel e sai de todas as filas.
- Usuário sem papel (hoje só pode existir em dados antigos) cai nas permissões do perfil: `gestor` tem todas; `atendente` tem `chamados.atender`, `chat.atender` e `clientes.ver`.
- O perfil do usuário segue o papel: `gestor` só para o Dono (Operador); o resto é `atendente`.
- O Dono não perde nenhuma das 18 permissões (`409 conflito` ao tentar). `PUT /admin/papeis/{id}` muda só as permissões e a descrição; mandar uma chave `admin.*` para o Colaborador dá `400` no campo `permissoes`. Ninguém desativa o próprio acesso.
- O papel Dono (Operador) não se atribui por `POST` nem `PATCH /admin/equipe` (`409 conflito`). Desativar o Dono ou trocar o papel dele dá `409 dono_protegido`.
- Quem tem `admin.equipe` hoje é só o Operador (ou o token da conta). Por isso saiu a regra antiga de "só concede o que o próprio papel tem". Ninguém troca o próprio papel.

As rotas antigas que exigiam o perfil "gestor" agora exigem a permissão do papel: cadastros de estrutura (filas, categorias, políticas de SLA, calendários, feriados, turnos, membros de fila, respostas padrão, `GET` e `PUT /configuracoes`) pedem `admin.estrutura`; exportação e anonimização LGPD pedem `admin.equipe`. Também dependem de `admin.estrutura` o parâmetro `incluir_inativas` de `GET /categorias` e a flag `configurar` de `GET /me`. O acesso do Operador continua igual ao de antes.

> Divergência do planejado: a tabela inicial usava a coluna "Gestor". Na API, a regra é a permissão do papel, não o perfil. Desde a decisão 0022 a coluna é a do Operador.

> Atualização de 18/12/2026 (decisão 0026): o módulo `clientes` existe no back-end. `clientes.ver` protege as rotas da aba Clientes (`GET /empresas-clientes/painel` e `GET /empresas-clientes/{id}/ficha`; quem edita as informações do time e o checklist também precisa dela). As informações do time e as anotações internas nunca vão para o cliente.

> A confirmar (texto de antes de 18/12/2026, que ainda vale para as rotas `/clientes` e `/empresas`, que só existem na demonstração): as chaves `clientes.ver` e `clientes.editar` ainda não protegem essas rotas. `clientes.editar` já protege `PUT /empresas-clientes/{id}/produtos`, `POST /empresas-clientes/nova`, `POST /cnpj/consultar` (para a equipe) e, desde o CNPJ (13/12/2026), `PATCH /empresas-clientes/{id}`; `clientes.ver` protege `GET /empresas-clientes/{id}`. Desde a base de conhecimento, `artigos.editar` protege `POST`, `PATCH`, `DELETE /artigos` e `POST /artigos/importar`, e `admin.estrutura` protege `POST` e `PATCH /produtos` (a importação com produtos exige as duas). Desde a fase 2, `chat.atender`, `chat.supervisionar` e `chatbot.editar` protegem as rotas do chat e dos chatbots. Desde a fase 3, `relatorios.ver` e `relatorios.exportar` protegem indicadores, relatórios e exportação.

Regras dos indicadores (fase 3):

- Quem não tem `chamados.ver_todos` vê no Início só os próprios números (a API filtra por `atendente_id` do próprio usuário). O Painel, os relatórios e a exportação não têm esse filtro automático: quem tem `relatorios.ver` vê os dados da conta inteira.
- Relatórios do log de acessos (`ace-equipe` e `ace-clientes`) pedem `relatorios.ver` e `admin.logs`.
- O backup em JSON inclui notas internas dos chamados; por isso pede também `admin.conta`.
- Na tela, Chamados é um item único do menu para todo o time (desde 10/12/2026 não há mais submenus que dependam de `chamados.ver_todos`; "Meus chamados" saiu). A tela tem as abas "Sem responsável" e "Com responsável"; para quem não tem `chamados.ver_todos` a segunda se chama "Comigo" e o filtro Responsável não aparece. O Encarregado (cargo de chamados, sem `chamados.ver_todos`) vê as abas "Meus chamados", "Sem responsável" e "Todos", nessa ordem, e abre em "Meus chamados"; o filtro Responsável aparece só em "Todos" (desde 18/12/2026). A seção Distribuição das Configurações exige `admin.estrutura`. O que o atendente vê vem da API, como na seção "Visibilidade de chamados". Em Relatórios, a aba Satisfação exige `satisfacao.ver`, o botão de exportar exige `relatorios.exportar` e o backup em JSON exige `admin.conta`.
- A tela "Acompanhamento do atendente" usa `GET /equipe/{id}/atividade`: a API só responde para quem tem `chamados.ver_todos` ou `chat.supervisionar`, ou para o próprio atendente.

> Telas (18/12/2026): chat ao vivo e chatbots saíram de todas as telas. A API (`/chat/*`, `/chats/*`, `/chatbots`) e as regras abaixo continuam valendo. Na matriz de "Papéis e permissões", `chat.atender` e `chatbot.editar` não aparecem, então o Operador não liga nem desliga essas duas pela tela. `chat.supervisionar` aparece como "Ver o status e as pausas da equipe" (grupo Equipe), porque ainda abre "Equipe e pausas" em Configurações › Chamados. A política `atendente.pode_transferir_chat` também saiu da tela de Políticas.

Regras do chat (fase 2):

- Cliente só vê e age nas próprias conversas. Conversa de outro cliente responde 404.
- O atendente com `chat.atender` aceita conversas até o `limite_chats_por_atendente` da conta (de 1 a 20; padrão 3). Passou do limite: `409 limite_chats`.
- Só quem está na conversa responde, encerra ou abre chamado a partir dela. Quem tem `chat.supervisionar` pode também transferir e encerrar qualquer conversa.
- Atendente sem `chat.supervisionar` só transfere se a política `atendente.pode_transferir_chat` da conta estiver ligada (padrão: ligada).
- O token da conta não usa o console do chat (`/chats/*`), porque não tem usuário. Ele gerencia chatbots.

Regras de Meus documentos (14/12/2026; código em `compartilhado/documentos.js`, função `acessoDocumentos`; rotas em `docs/api.md`):

| Ação | Pessoa da empresa cliente | Equipe com `documentos.ver` | Equipe com `documentos.gerenciar`, colaborador responsável da empresa ou Operador | Só o Operador (Dono) |
| --- | --- | --- | --- | --- |
| Ver e baixar documentos | Só da própria empresa (outra empresa: `404`) | Sim, de todas (na aba Clientes, pelo botão "Ver pastas") | Sim | Sim |
| Enviar, renomear e mover documentos, mandar para a lixeira | Sim, na própria empresa | Não | Sim | Sim |
| Criar, renomear, mover pasta extra e mandá-la para a lixeira | Não | Não | Sim | Sim |
| Ver a lixeira | Não | Sim | Sim | Sim |
| Restaurar da lixeira | Não | Não | Sim | Sim |
| Apagar de vez (só o que está na lixeira) | Não | Não | Não | Sim |
| Modelo de pastas (`/documentos/modelo*`) | Não | Não | Não | Sim |

- **Gerenciar implica ver.** Quem tem só `documentos.gerenciar` (ou é o responsável da empresa) vê a árvore e a lixeira, mesmo sem `documentos.ver`.
- **Colaborador responsável:** o colaborador definido em `empresas_clientes.colaborador_responsavel_id` tem, na empresa dele, os mesmos poderes de `documentos.gerenciar`, mesmo sem a chave (por exemplo, um Colaborador/Atendente, que não tem nenhuma chave de documentos). Ele não apaga de vez. Fora da empresa dele, não tem poder nenhum.
- **Quem define o colaborador responsável:** `PATCH /empresas-clientes/{id}` com `colaborador_responsavel_id` exige `clientes.editar` **e** (`documentos.gerenciar` ou ser o Dono). Só `clientes.editar` não basta: assim ninguém se nomeia responsável para ganhar acesso aos documentos.
- **Modelo de pastas e apagar de vez** são conferidos pelo **nome** do papel (`Dono`), como as outras ações exclusivas do Operador. O Colaborador nunca os faz, mesmo com as duas chaves de documentos.
- **Token da conta:** recusado em todas as rotas de documentos (`403`).
- **Permissões do Colaborador:** o Colaborador não ganha as chaves de documentos sozinho: o Operador as liga para todos os colaboradores na tela "Papéis e permissões". Não há mais papéis criados pela conta (decisão 0022).

## Hierarquia da equipe (login próprio)

Desde 12/12/2026 (decisão `docs/decisoes/0015-login-autonomo.md`), simplificada em 13/12/2026 (decisão `docs/decisoes/0018-cadastro-interno-sem-administrador.md`: sem Administrador) e em 18/12/2026 (decisão `docs/decisoes/0022-so-operador-e-colaborador.md`: só Operador e Colaborador). Vale para convidar, revogar convite, desvincular, acessos de clientes e a ficha da conta. Código em `compartilhado/acesso.js` (`nivelPapel`, `podeConvidar`, `podeDesvincular`, `podeGerirClientes`).

| Nível | Papéis | Convida | Desvincula | Convida clientes e cadastra empresas clientes | Ficha da conta | Transfere o Dono |
| --- | --- | --- | --- | --- | --- | --- |
| 3 | Token da conta (sistema) | Colaborador | Quem não é Dono | Sim | Sim | Sim |
| 2 | Dono (Operador) | Colaborador | Colaborador | Sim | Sim | Sim |
| 1 | Colaborador (Atendente) | Ninguém | Ninguém | Não | Não | Não |

- Ninguém convida para o papel Dono. Ele só muda por transferência.
- O Dono nunca é desvinculado, e ninguém desvincula a si mesmo.
- Além do nível, convidar exige `admin.equipe`, que só o Operador tem. O convite é sempre para Colaborador: `papel_id` é opcional e, se vier, tem de ser o do Colaborador.
- O nível vem do **nome** do papel (`Dono`).
- Cadastrar empresa cliente (`POST /empresas-clientes/nova`) pede só `clientes.editar`, não o nível 2: o Colaborador com essa permissão ligada também cadastra. Já convidar clientes pede o nível 2.
- **Um vínculo de equipe por vez.** Quem é equipe ativa de uma empresa não pode ser convidado nem entrar na equipe de outra, até ser desvinculado (índice `usuarios_um_vinculo_equipe`). O cliente pode ter vários vínculos.

> Divergência do planejado: antes da decisão 0022 o Gestor tinha as 18 permissões, mas a API recusava convites, desvincular, acessos de clientes e ficha da conta (`403`), porque pedem nível 2. Com o Gestor fora do sistema, só o Operador tem `admin.equipe`, e a diferença entre a permissão e o nível deixou de aparecer.

> A confirmar: não há saída para o colaborador "preso" se o Operador da empresa antiga sumir (pergunta em aberto nº 1 do memo `docs/memos/login-autonomo.md`). Hoje o gestor do produto pode convidar outro Operador só enquanto a empresa não tem Operador ativo (`POST /plataforma/contas/{id}/convite-dono`).

## Cargos e carteira

Desde 17/12/2026 (decisões `docs/decisoes/0019-cargos-carteira-e-pm.md` e `docs/decisoes/0021-quem-responde-contatos-e-chamados.md`; desenho em `docs/designs/cargos-e-carteira.md`). O **cargo** diz o que a pessoa atende e em qual canal responde ao cliente; o **papel** diz o que ela pode fazer e ver. O cargo não dá nem tira permissão por chave, mas **nenhum papel dispensa o cargo de chamados**. Código em `servidor/rotas/cargos.js`, `servidor/permissoes.js` (`respondeChamados`), `servidor/distribuicao.js` e `compartilhado/distribuicao.js` (`escolherDaCarteira`).

- Cargos fixos da conta: Project Manager, Auditoria, TI, Analista de CRM e Encarregado (o cargo se chamou Responsável até 17/12/2026). Ninguém cria, renomeia ou apaga cargo pela API.
- **Quem responde o quê:** Project Manager, Auditoria, TI e Analista de CRM respondem contatos; Encarregado responde chamados. `GET /me` devolve isso em `responde`. Em contatos, o cargo sozinho não basta para responder: veja a regra de 18/12/2026 abaixo (PM do cliente e Operador; os outros só depois de transferir).
- **Chamados:** só quem tem cargo de chamados (Encarregado) responde ao cliente, assume, resolve, muda o status para Em atendimento ou Aguardando cliente, e pode ser o responsável por um chamado. Vale para Colaborador e Operador. O token da conta responde. Nota interna qualquer pessoa do time escreve. Quem administra (Operador, token da conta) continua mudando nível, prioridade e responsável, e encerrando o chamado, sem ter o cargo. O atendente sem o cargo recebe `403` em qualquer `PATCH` de chamado e em `escalar`. O banco repete a regra (gatilhos `tickets_responsavel_com_cargo` e `ticket_mensagens_cargo`).
- **Contatos (com back-end desde 18/12/2026; rotas em `docs/api.md`, seção Contatos):** o contato do cliente chega na PM da carteira dele. Desde 18/12/2026 (decisão 0023, que altera a parte de contatos da 0021): **a PM do cliente e o Operador** respondem, transferem, encerram e abrem contato novo (reabrir não existe mais, decisão 0027). O Operador faz isso em qualquer cliente, mesmo sem cargo de contatos; a PM, nos clientes da carteira dela. Os outros (Auditoria, TI, Analista de CRM e uma PM de outro cliente) só **respondem o atendimento que receberam por transferência** e **não abrem contato**: a resposta fica bloqueada até a transferência, com `403`. A PM do cliente continua respondendo depois de transferir. Responder não muda o responsável. Cliente sem PM: contato sem responsável, até a carteira ganhar uma PM; enquanto isso o Operador responde. O cliente só vê e escreve nos contatos dele, e não encerra. Todo o time vê a lista de contatos da conta; a restrição é para escrever, transferir e encerrar. Só o **Operador** (papel `Dono`) e o token da conta editam a lista de assuntos de contato (`403` para os outros). O servidor confere cada regra e o banco confere de novo: os gatilhos `contatos_responsavel_com_cargo` e `contato_tramites_quem_responde` recusam responsável sem cargo de contatos e resposta de quem não cuida do cliente e não é o responsável (`23514`). O token da conta responde como Operador.
- Só o **Operador** (papel `Dono`, conferido pelo nome do papel) ou o token da conta define os cargos de uma pessoa e a carteira de uma empresa cliente. O Colaborador recebe `403`.
- **Uma PM por empresa** (decisão 0026, 18/12/2026): a empresa cliente tem no máximo uma PM (quem está na carteira dela e tem o cargo Project Manager). Dar a segunda PM, pela carteira ou pelo cargo, responde `409 pm_unica`. **Só o Operador define a PM**, pela aba Clientes (`PUT /empresas-clientes/{id}/pm`, também na própria linha da tabela). O Operador e a **PM da empresa** editam as informações do time e o checklist de entrada dela; os outros do time só leem. Quando a PM muda ou sai da equipe, os contatos abertos dela passam para a PM nova (desde 18/12/2026).
- Todo o time lê a lista de cargos. A carteira de uma empresa pede `clientes.ver`. O cliente final recebe `403` nas duas.
- Cargo e carteira são só da equipe ativa. Quem é desativado, desvinculado ou vira cliente perde os dois, e o que estava aberto no nome dele volta para a distribuição (chamados) e para a PM do cliente (contatos), por `servidor/redistribuir.js` (desde 18/12/2026, decisão 0027). O mesmo vale para quem perde o cargo Encarregado ou o cargo de contatos.
- A **carteira** da empresa diz quem cuida dela: o chamado novo vai primeiro para quem tem cargo de chamados na carteira (regra `carteira`) e quem recebe o aviso. Desde 18/12/2026 a carteira e a fila **não limitam mais** o que o Encarregado vê e faz: qualquer Encarregado vê, assume, responde, repassa e resolve qualquer chamado da conta (alteração da decisão 0021). A carteira ainda limita o Colaborador sem o cargo, que só vê os dele e os sem responsável das filas e da carteira dele. **Para chamados não existe mais "PM do cliente"** (decisão 0021): a PM não recebe o chamado novo nem designa por causa do cargo. Para contatos a PM do cliente existe: é ela quem recebe o contato, e ela e o Operador transferem (veja a regra de contatos acima).
- Quem designa o responsável de um chamado: Operador e token da conta (a qualquer pessoa com cargo de chamados) e o atendente com cargo de chamados, em qualquer chamado aberto que vê (desde 18/12/2026; antes só em chamado dele, sem responsável, ou da fila ou da carteira do cliente). A lista de quem pode ser escolhido vem em `designaveis` (`GET /tickets/{id}`).
- Quem tem cargo de chamados assume por `POST /tickets/{id}/assumir` qualquer chamado aberto que vê, mesmo com outro responsável (desde 18/12/2026; antes só se fosse dele, sem responsável, ou da fila ou da carteira do cliente).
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

- A API aplica o filtro em toda leitura e ação sobre um chamado (`filtroVisibilidade`). Cliente vê só os que ele abriu e os que o time ou a API abriram em nome da empresa dele (desde 18/12/2026, decisão 0027; o chamado do colega não aparece). Quem tem cargo de chamados (Encarregado), quem tem `chamados.ver_todos` e o token da conta veem todos os chamados da conta (o Encarregado, desde 18/12/2026; antes o cargo só ampliava a carteira). Os demais (atendente sem o cargo e sem `chamados.ver_todos`) veem:
  - os chamados em que são o responsável;
  - os que estão **sem responsável** nas filas de que são membros;
  - os que estão **sem responsável** e são de empresa cliente da carteira deles (desde 17/12/2026);

  Chamado de outro atendente fora desses casos só aparece com `chamados.ver_todos` ou com o cargo de chamados.

  > Alteração de 18/12/2026 (decisão 0021): a regra de 17/12/2026 dava ao Encarregado só os chamados da carteira dele e os sem responsável sem ninguém que responda. Agora todo Encarregado vê, assume, responde, repassa e resolve qualquer chamado da conta, sem depender de carteira ou fila. A carteira e a fila decidem só para quem vai o chamado **novo** e quem é avisado. O código tirou `exigirMeuOuDaFila`, `naCarteira` e `ehMembroDaFila`. Sem migration.
- Chamado que o perfil não vê responde **404**, nunca 403. A API não revela que ele existe. O mesmo vale para chamado de outra conta e para id malformado.
- 403 (`sem_permissao`) aparece só quando o usuário vê o chamado mas não pode fazer a ação (ex.: atendente sem o cargo de chamados tentando repassar o chamado a outra pessoa; ou cliente enviando nota interna).
- Nota interna nunca sai para o cliente, nem na tela nem na API: filtrada no detalhe e nos anexos.

## Nível de banco

A API aplica a tabela acima. O banco garante o isolamento entre contas e os limites do papel `tickets_api`:

- Toda linha é filtrada por `conta_id` (RLS, política `isolamento_conta`). A API roda cada transação como `tickets_api` com `app.conta_id` vindo do token.
- Chamados, mensagens e anexos não podem ser apagados.
- Eventos (`ticket_eventos`) só podem ser lidos e inseridos. Nem o dono altera ou apaga.
- Um usuário com perfil `cliente` precisa ter empresa cliente. Colaborador e Operador não têm.
- Em `contas`, a API só altera nome, marca e fuso e, desde o CNPJ, as colunas de CNPJ, da Receita, de responsável e `nicho`.
- As funções `autenticar_token_conta` e `sso_da_conta`, mais as do login próprio e do cadastro interno (`vinculos_da_identidade`, `equipe_em_outra_conta`, `convite_por_hash`, `identidade_existe`, `gestor_produto`, `plataforma_contas` e `plataforma_criar_conta`) e as quatro do CNPJ (`cnpj_cache_ler`, `cnpj_cache_gravar`, `cnpj_pendentes` e `cnpj_aplicar`), são as únicas que a API chama sem conta definida. `criar_conta` e `criar_papeis_padrao` não são executáveis pela API, e `cnpj_cache_limpar` só roda no `pg_cron`.
- `cnpj_consultas` (cache global de CNPJ, sem `conta_id`) e `gestores_produto` (gestores do produto, sem `conta_id`): a API não tem nenhum acesso direto às tabelas, só pelas funções acima.
- `relatorios_personalizados`: a API lê, grava e apaga (não altera). Com RLS por conta.
- `convites_equipe`: a API lê, grava e altera (não apaga). Com RLS por conta. `codigos_clientes` (histórico): a API não tem acesso desde 13/12/2026.
- `cargos`: a API só lê (criar, renomear e apagar dão `42501`). `convite_cargos`, `usuario_cargos` e `carteira_clientes`: a API lê, grava e apaga (não altera). Todas com RLS por conta.
- `prazo_prorrogacoes`: a API só lê e grava (alterar ou apagar dá `42501`). `emails_recebidos`: a API lê, grava e altera (não apaga; quem apaga é o job de retenção de 90 dias). Ambas com RLS por conta. `definir_email_token` e `chamado_do_email_token` são `security definer` e não filtram por conta: o token é a prova, e a API o confere de novo com o HMAC do servidor.
- `papeis`: a API lê e altera (não grava nem apaga: o Colaborador e o Dono nascem com a conta; desde a migration `20261221000100`). `avaliacoes`: a API lê, grava e apaga. `pausas`: lê, grava e altera. `log_acessos`: só lê (quem grava é `registrar_acesso`). Todas com RLS por conta.

Limite de requisições: vale por conta, igual para todos os perfis (`docs/api.md`).

O banco não separa nota interna de mensagem pública por perfil. Esse filtro é da API.
