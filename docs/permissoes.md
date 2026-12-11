# Perfis e permissões

As regras abaixo estão em `supabase/functions/api/permissoes.ts` e nas rotas. Há quatro perfis na API: cliente, atendente, gestor e **sistema** (token da conta, sem usuário). Nesta tabela, "time" é atendente, gestor ou sistema.

Desde a fase 1 do sistema completo, parte das ações depende também do **papel** do usuário (seção "Papéis e permissões" abaixo). Onde a tabela diz "gestor", leia "papel com a permissão indicada"; os papéis padrão mantêm o comportamento de antes.

| Ação | Cliente | Atendente | Gestor | Sistema |
| --- | --- | --- | --- | --- |
| Abrir chamado | Sim (própria empresa; prioridade normal, a não ser que a política `cliente.pode_definir_prioridade` esteja ligada) | Sim (informa a empresa) | Sim | Sim (informa a empresa) |
| Ver chamados | Só da própria empresa | Os atribuídos a ele e os sem responsável das filas de que é membro, a não ser que o papel tenha `chamados.ver_todos`. Não vê chamado de outro atendente, mesmo da mesma fila | Todos da conta (papel Administrador, Gestor e Supervisor têm `chamados.ver_todos`) | Todos da conta |
| Responder (mensagem pública) | Sim | Sim | Sim | Sim |
| Nota interna (criar e ver) | Não, nem vê | Sim | Sim | Sim |
| Ver eventos (histórico) do chamado | Não | Sim | Sim | Sim |
| Enviar e baixar anexos | Sim, só de chamados que vê; não vê anexo de nota interna | Sim | Sim | Sim |
| Assumir chamado | Não | Só da fila de que é membro | Sim | Não (precisa de usuário) |
| Atribuir responsável (PATCH) | Não | A si ou a membro da fila do chamado, se for membro | Sim | Sim |
| Mudar status Novo para Em atendimento e Em atendimento para Aguardando cliente | Não | Sim | Sim | Sim |
| Resolver | Não | Sim | Sim | Sim |
| Escalar nível e mudar prioridade | Não | Sim | Sim | Sim |
| Fechar manualmente (exige motivo) | Não | Só com `chamados.encerrar` no papel | Só com `chamados.encerrar` no papel (Administrador e Gestor têm) | Sim |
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
| Notificações | Próprias | Próprias | Próprias | Não tem |
| Listar categorias | Sim | Sim | Sim (e inativas) | Sim (e inativas) |

> Divergência do planejado: a tabela inicial dizia que atendente e gestor reabrem. No código só o cliente reabre e confirma.

> Divergência do planejado: a tabela inicial dizia "da sua fila". Até 09/12/2026 o atendente via todos os chamados das filas dele e os atribuídos a ele. Desde 10/12/2026 vê os atribuídos a ele e só os **sem responsável** das filas dele. Quando outro atendente assume, o chamado some da lista dos demais (decisão 0013).

## Papéis e permissões

Cada usuário do time (atendente ou gestor) tem um **papel**, e cada papel tem uma lista de permissões. A lista de chaves está em `supabase/functions/_shared/permissoes.ts` (16 chaves). A API confere com `tem` e `exigirPerm` (`api/permissoes.ts`). O token da conta tem todas as permissões. Cliente não tem papel nem permissões.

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
| `admin.equipe` | Gerenciar usuários e papéis; exportar e anonimizar dados de usuário (LGPD) |
| `admin.estrutura` | Filas, categorias, prazos, horários, calendários, turnos e membros de fila; ver categorias inativas |
| `admin.conta` | Dados da conta, aparência, políticas e segurança |
| `admin.logs` | Ver log de acessos e auditoria |

Papéis padrão de toda conta (`sistema = true`, não podem ser apagados; o nome não muda, mas as permissões podem):

| Papel | Permissões |
| --- | --- |
| Administrador | As 16 |
| Gestor | As 16, menos `admin.conta` |
| Supervisor | `chamados.ver_todos`, `chamados.atender`, `chat.atender`, `chat.supervisionar`, `clientes.ver`, `satisfacao.ver`, `relatorios.ver`, `admin.logs` |
| Atendente | `chamados.atender`, `chat.atender`, `clientes.ver` |

- Conta nova nasce com os quatro papéis. Gestores que já existiam viraram Administrador e atendentes viraram Atendente, para manter o acesso de antes.
- Usuário novo sem papel recebe Administrador (se for gestor) ou Atendente (se for atendente). O SSO não define papel.
- Perfil vindo do SSO e de `POST /usuarios`: a plataforma de origem só define se a pessoa é cliente ou do time. Para quem já é do time, o perfil e o papel definidos no Ticket são mantidos (o SSO não promove a gestor). Cliente que passa a ser do time entra como atendente, sem papel. Quem vira cliente perde o papel e sai de todas as filas.
- Usuário sem papel (caso raro) cai nas permissões do perfil: gestor tem todas; atendente tem `chamados.atender`, `chat.atender` e `clientes.ver`.
- Em `POST` e `PATCH /admin/equipe`, o perfil do usuário muda junto com o papel: `gestor` se o papel tem `admin.equipe`, `admin.estrutura` ou `admin.conta`; senão `atendente`.
- O Administrador não pode perder `admin.equipe`. Papel com usuários não é apagado. Ninguém desativa o próprio acesso.
- Limites de quem tem `admin.equipe` (o token da conta pode tudo): só concede permissões que o próprio papel tem (`403` caso contrário); não edita nem apaga papel que tenha permissões que ele não tem; não ativa, desativa nem troca o papel de usuário que tenha permissões que ele não tem; ninguém troca o próprio papel. Sem isso, quem só tinha `admin.equipe` podia se dar todas as outras permissões.

As rotas antigas que exigiam o perfil "gestor" agora exigem a permissão do papel: cadastros de estrutura (filas, categorias, políticas de SLA, calendários, feriados, turnos, membros de fila, respostas padrão, `GET` e `PUT /configuracoes`) pedem `admin.estrutura`; exportação e anonimização LGPD pedem `admin.equipe`. Também dependem de `admin.estrutura` o parâmetro `incluir_inativas` de `GET /categorias` e a flag `configurar` de `GET /me`. Nos papéis padrão o acesso continua igual ao de antes.

> Divergência do planejado: a tabela de ações acima ainda usa a coluna "Gestor". Na API, a regra é a permissão do papel, não o perfil.

> A confirmar: as chaves `clientes.ver` e `clientes.editar` ainda não protegem as rotas de clientes, porque esse módulo não existe no back-end. `clientes.editar` já protege `PUT /empresas-clientes/{id}/produtos`. Desde a base de conhecimento, `artigos.editar` protege `POST`, `PATCH`, `DELETE /artigos` e `POST /artigos/importar`, e `admin.estrutura` protege `POST` e `PATCH /produtos` (a importação com produtos exige as duas). Desde a fase 2, `chat.atender`, `chat.supervisionar` e `chatbot.editar` protegem as rotas do chat e dos chatbots. Desde a fase 3, `relatorios.ver` e `relatorios.exportar` protegem indicadores, relatórios e exportação.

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

## Visibilidade de chamados

- A API aplica o filtro em toda leitura e ação sobre um chamado (`filtroVisibilidade`). Quem tem `chamados.ver_todos` (ou o token da conta) vê todos os chamados da conta. Cliente vê os da empresa. Os demais (atendente sem `chamados.ver_todos`) veem os chamados em que são o responsável e os que estão **sem responsável** nas filas de que são membros. Chamado de outro atendente, mesmo da mesma fila, só aparece com `chamados.ver_todos`.
- Chamado que o perfil não vê responde **404**, nunca 403. A API não revela que ele existe. O mesmo vale para chamado de outra conta e para id malformado.
- 403 (`sem_permissao`) aparece só quando o usuário vê o chamado mas não pode fazer a ação (ex.: atendente que vê o chamado por ser o responsável, mas não é membro da fila, tentando assumir; ou cliente enviando nota interna).
- Nota interna nunca sai para o cliente, nem na tela nem na API: filtrada no detalhe e nos anexos.

## Nível de banco

A API aplica a tabela acima. O banco garante o isolamento entre contas e os limites do papel `tickets_api`:

- Toda linha é filtrada por `conta_id` (RLS, política `isolamento_conta`). A API roda cada transação como `tickets_api` com `app.conta_id` vindo do token.
- Chamados, mensagens e anexos não podem ser apagados.
- Eventos (`ticket_eventos`) só podem ser lidos e inseridos. Nem o dono altera ou apaga.
- Um usuário com perfil `cliente` precisa ter empresa cliente. Atendente e gestor não têm.
- Em `contas`, a API só altera nome, marca e fuso.
- As funções `autenticar_token_conta` e `sso_da_conta` são as únicas que a API chama sem conta definida. `criar_conta` e `criar_papeis_padrao` não são executáveis pela API.
- `relatorios_personalizados`: a API lê, grava e apaga (não altera). Com RLS por conta.
- `papeis` e `avaliacoes`: a API lê, grava e apaga. `pausas`: lê, grava e altera. `log_acessos`: só lê (quem grava é `registrar_acesso`). Todas com RLS por conta.

Limite de requisições: vale por conta, igual para todos os perfis (`docs/api.md`).

O banco não separa nota interna de mensagem pública por perfil. Esse filtro é da API.
