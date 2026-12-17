# Funcionalidades

Status: **Planejado**, **Em desenvolvimento** ou **Pronto**. O documentador atualiza esta lista quando uma função é concluída.

## MVP

| Função | Status |
| --- | --- |
| Abertura de chamado no Silva Connect (categoria, assunto, descrição, anexos, campos por categoria) | Pronto: API e telas (falta embutir no Silva Connect). A tela exige descrição de 200 caracteres e, do cliente, uma foto ou vídeo; a API ainda não cobra essa regra. Desde 17/12/2026 a API aceita chamado sem categoria (o chamado nasce no Básico); a tela ainda pede a categoria |
| Sugestão de FAQ e tutoriais antes de abrir o chamado | Em desenvolvimento (parcial: o FAQ por produto está pronto no back-end e nas telas, com busca na Central de ajuda e perguntas sugeridas ao abrir o chamado, por categoria e pelo assunto digitado. Faltam a métrica de deflexão por artigo, os links dos tutoriais WIKI-001 a WIKI-026 e a validação das 32 perguntas "a validar") |
| Níveis Básico (N1), Intermediário (N2) e Avançado (N3) com filas próprias | Em desenvolvimento (API pronta, tela pendente) |
| SLA em horas úteis com turnos e feriados | Pronto no back-end (motor no banco desde a etapa 3; tela pendente) |
| Pausa do SLA em "Aguardando cliente" | Em desenvolvimento (API pronta, tela pendente) |
| Escalonamento de nível e alertas de prazo | Em desenvolvimento (API pronta, tela pendente). Escalonamento na API; alertas pelo job de SLA |
| Fila do atendente ordenada pelo SLA | Pronto: API e tela (falta embutir no Silva Connect) |
| Notas internas, histórico e respostas padrão | Pronto: API e telas de notas, histórico, escalar e resolver. Respostas padrão: só API e banco (CRUD em `/respostas-padrao`). Desde 10/12/2026 as telas não usam mais (sem cadastro, seletor no chamado nem resposta rápida no chat) |
| Painel do cliente: acompanhar, responder e reabrir | Pronto: API e telas (acompanhar, responder, confirmar e reabrir) (falta embutir no Silva Connect) |
| Encerramento automático de chamado parado aguardando o cliente | Pronto no back-end (job de SLA desde a etapa 3) |
| Notificações por e-mail e na plataforma | Em desenvolvimento (e-mail e API prontos; sininho na plataforma pronto nas telas. Pendente: e-mail de nova mensagem do cliente [A DEFINIR], modelos de texto por conta e marca no e-mail) |
| API REST | Em desenvolvimento (revalidação). Inclui limite de requisições por conta, 600 por minuto por padrão. Desde 12/12/2026 roda como servidor Node + Express em JavaScript (`servidor/`), no lugar da Edge Function em TypeScript. Em 13/12/2026 (cadastro interno, contra o Supabase local): `npm run test:unit` 78/78, `npm run test:api` 88/88, pgTAP 111/111 e os builds das telas (`build` e `build:demo`) ok. A migration do cadastro interno foi aplicada na homologação em 13/12/2026 |
| Botão flutuante de suporte para o cliente em qualquer página da plataforma (`<MenuSuporte>`: Abrir chamado, Meus chamados e Chat ao vivo, com aviso `aoCriarChamado`) | Pronto (telas e biblioteca). Falta embutir no Silva Connect |
| Plataforma localizar o chamado pelo número ou pelo `id_externo` do cliente ou da empresa (`GET /tickets`) | Pronto (API) |
| Perfis e permissões | Pronto: API e telas por perfil |
| Multiempresa (`conta_id`) | Pronto |
| Configurações do gestor (filas, categorias, SLA, calendários, feriados, membros) | Pronto: API e tela de Configurações |
| Proteção de credenciais em mensagens | Pronto (a API mascara chaves e senhas e devolve aviso) |
| Login autônomo: landing page, "Entrar como cliente" e "Entrar como empresa", e-mail e senha no Supabase Auth e "esqueci a senha" | Em desenvolvimento (12/12/2026). API e telas escritas. Em 13/12/2026, os testes de API e o pgTAP passaram contra o Supabase local; não há teste automático de tela |
| ~~Entrar pelo link de confirmação do e-mail (`POST /auth/confirmacao`)~~ | **Removido** em 13/12/2026 (decisão 0018). A identidade nasce já confirmada no aceite do convite |
| ~~Cliente logado sem empresa: landing com perfil e botão "Entrar em uma empresa"~~ | **Removido** em 13/12/2026 (decisão 0018). Sem vínculo, o login responde `403 sem_vinculo` e a pessoa pede um convite |
| Landing page nova, feita com a Taste Skill 2.5.1 (hero com a fila do ClivDesk, prazos, nota interna, rodízio, perguntas frequentes e rodapé) e os caminhos `/entrar`, `/entrar/empresa` e `/termos` (`/cadastro` e `/codigo` saíram em 13/12/2026) | Em desenvolvimento (13/12/2026). O gate da skill terminou em OPEN, com 1 falha aberta (o diagrama de rodízio acende ao aparecer na tela, em 1440 px) e 4 exceções registradas. Não há testes automatizados de componentes. Os contextos WebGL do efeito não são liberados ao sair da landing |
| Nome ClivDesk (linha GS, Grupo Silva) e design system em todas as telas (públicas e internas) | Em desenvolvimento (13/12/2026). Não há testes automatizados de componentes. A cor da conta vale só no menu flutuante e no widget de chat |
| ~~Cadastro aberto de empresa e de cliente (a conta nascia no primeiro login)~~ | **Removido** em 13/12/2026 (decisão 0018): não há cadastro público |
| Painel da plataforma: o gestor do produto (Grupo Silva) cadastra a empresa assinante pelo CNPJ, com a configuração padrão (filas, SLA 24/48/72 horas, horário e feriados), convida o Operador por e-mail, vê a lista, abre a ficha da empresa (`GET /plataforma/contas/{id}`) e reenvia o convite. Gestor do produto criado só por `scripts/criar-gestor.mjs` | Pronto (13/12/2026), testado no Supabase local (`tests/api/login.test.mjs`, pgTAP). Não foi aplicado na homologação na nuvem nem aberto no navegador com a API real. Falta criar o primeiro gestor (ferramentas@ogruposilva.com.br) na nuvem e desligar "Allow new users to sign up" no painel do Supabase |
| Papéis Operador (Dono) > Colaborador, Gestor e Supervisor; convites de equipe por e-mail (7 dias), desvincular, transferir o papel de Operador e um vínculo de equipe por pessoa. O papel Administrador foi removido | Pronto (13/12/2026), testado no Supabase local. Só o Operador convida e desvincula; o Gestor tem as 16 permissões mas não convida |
| Convite de cliente final por e-mail (7 dias), por empresa cliente, pelo Operador (Clientes › Acessos de clientes); cadastro de empresa cliente local com CNPJ | Pronto (13/12/2026), testado no Supabase local. Substitui o código de cliente |
| ~~Código de cliente por empresa cliente e link `/entrar?codigo=`~~ | **Removido** em 13/12/2026 (decisão 0018). A tabela `codigos_clientes` ficou como histórico, sem acesso da API |
| Troca de empresa para o cliente com várias empresas, "Escolha a empresa" e renovação da sessão | Pronto (13/12/2026): a segunda empresa do mesmo cliente é coberta por `tests/api/login.test.mjs`; a troca de empresa pela tela não foi aberta no navegador |
| Cadastro com CNPJ, Etapa 1: CNPJ obrigatório no cadastro da empresa assinante (painel da plataforma) e da empresa cliente (criada pela tela); CNPJ numérico e alfanumérico (IN RFB 2.229/2024); consulta à Receita pela BrasilAPI com cache global de 30 dias; dados da Receita antes do cadastro (a consulta devolve a ficha inteira, agora só com sessão: painel ou equipe com `clientes.editar`); ficha com os dados completos da Receita na empresa cliente e na conta; edição e "Atualizar da Receita" (5 por hora por conta); contato do responsável e nicho | Pronto (13/12/2026), testado no Supabase local com a consulta falsa (`CNPJ_PROVEDOR=falso`). A migration está aplicada na homologação na nuvem e a consulta real à BrasilAPI foi testada (um CNPJ de teste devolveu BANCO DO BRASIL SA, ATIVA). Desenho em `docs/designs/cadastro-cnpj.md` |
| ~~Conferência do CNPJ do cliente final ao entrar com o código~~ | **Removido** em 13/12/2026 (decisão 0018): sem código de cliente, o cliente não informa CNPJ ao entrar |
| Bloqueio opcional de CNPJ irregular por conta (`bloquear_cnpj_irregular`, padrão desligado) | Pronto (13/12/2026), mesmas condições |
| Rotina de preenchimento dos dados da Receita (linhas com CNPJ e sem dados), pelo Node a cada N horas (`CNPJ_REVALIDAR_NODE_HORAS`) | Pronto (13/12/2026). Agendamento diário pelo `pg_cron` ainda não existe (depende de endereço público da API) |
| Limpeza do cache de CNPJ em 30 dias (LGPD) | Pronto (13/12/2026): job `tickets-limpar-cache-cnpj` do `pg_cron`, no Supabase local |
| CNPJ, Etapa 2: provedor de reserva, revalidação dos dados com mais de 30 dias e aviso (notificação e e-mail) quando a empresa vira irregular | Planejado. Não será construída se, em 15/01/2027, menos de 5 clientes reais tiverem aberto chamado pelo sistema em vez do WhatsApp (linha de corte do desenho, ligada ao memo do login autônomo) |
| Senha com letra, número e caractere especial e campo "Confirmar senha" nas telas que criam senha | Pronto (13/12/2026). A regra vale para senhas novas; quem já tem senha mais simples continua entrando |
| SSO do Silva Connect (JWT) como segundo caminho de login | Pronto (existia antes; segue valendo ao lado do login próprio) |
| Termos de uso e política de privacidade (texto) | Planejado. A tela diz "em aprovação"; falta quem escreva e aprove (pergunta em aberto nº 6 do memo) |
| Login pelo Google, verificação em duas etapas, endereço próprio por empresa e pagamento por plano | Planejado (ficam para depois, decisão 0015) |
| Meus documentos, fase 1: modelo de pastas do Operador, pastas e documentos por empresa cliente (envio, download por link de 5 minutos, renomear, mover), lixeira e apagar de vez (só o Operador), colaborador responsável, registro de eventos (`documentos_eventos`) e exportação LGPD dos documentos enviados | Pronto (14/12/2026), API e telas. Migration `20261215000100_documentos.sql` aplicada na homologação em 14/12/2026. Testado: unit 92/92 e pgTAP 138/138 na homologação; `tests/api/documentos.test.mjs` passou o teste principal na homologação (a recusa do token da conta não foi provada lá); o resto da suíte de API e o Docker local não rodaram. Pendências: objetos órfãos no Storage se a transação falhar após o envio; sem retenção de `documentos_eventos`; `documentos` fora de `modulos` de `GET /me` (a confirmar). Desenho: `docs/designs/meus-documentos.md` |
| Meus documentos, fase 2: espelho no Google Drive por robô (Apps Script) e entrada de arquivos pelo Drive | Retirada do desenho em 14/12/2026, por decisão do usuário. Nada foi construído e nada depende dela. Uma integração com o Drive, se vier, começa por desenho novo (espelho de mão única por OAuth `drive.file`) |
| Menu lateral da área do cliente final (Início, Solicitar serviço, Solicitar chamado, Meus documentos, FAQ) | Pronto (14/12/2026), tela. "Solicitar serviço" é genérica por enquanto ("Em breve"); "Solicitar chamado" leva aos chamados que já existiam; "FAQ" é a Central de ajuda |

## Fase 2

| Função | Status |
| --- | --- |
| Avaliação do atendimento | Planejado |
| Atribuição automática em rodízio | Pronto (10/12/2026): modos Desligada, Rodízio e Menos ocupado, com filtro de quem está online, limite de chamados abertos por pessoa e opção de distribuir ao escalar. Roda ao abrir chamado (tela, API e chat), ao escalar e no botão "Distribuir agora". Tela em Administração › Distribuição. Não há distribuição por habilidade (fase 3). Desde 17/12/2026 quem tem cargo de chamados na carteira do cliente vem antes da fila (veja "Cargos, carteira de clientes e chamado", abaixo) |
| Cargos, carteira de clientes e quem responde chamados (Parte A, refeita pela decisão 0021): cinco cargos fixos por conta (Project Manager, Auditoria, TI, Analista de CRM e Responsável), cada um com o canal em que responde (contatos, chamados ou os dois); cargos de cada pessoa e carteira de cada empresa cliente definidos pelo Operador; só quem tem cargo de chamados (Auditoria ou Responsável) responde, assume, resolve e é responsável por chamado, seja qual for o papel; chamado novo para quem tem o cargo na carteira do cliente (sem ninguém, a fila); chamado sem categoria obrigatória (nasce no Básico); visibilidade ampliada para a carteira | Em desenvolvimento (17/12/2026): **back-end** (API, banco e testes) e, nas telas, só a tela Equipe (cargos de cada pessoa, convite com cargos e aviso de que ninguém responde chamados). As telas de **Chamados não usam** `pode_responder` e ainda leem `categoria.nome` sem conferir nulo. Migrations `20261217000100_cargos_e_carteira.sql` e `20261219000100_quem_responde.sql` **não aplicadas na homologação** (esperam aprovação do usuário). Testadas em banco local de teste (Postgres 17 nativo). A demonstração tem os cargos e a regra de quem responde chamados, mas não tem carteira. Decisões: `docs/decisoes/0019-cargos-carteira-e-pm.md` e `docs/decisoes/0021-quem-responde-contatos-e-chamados.md`; desenho: `docs/designs/cargos-e-carteira.md` |
| Chamado em trâmites, Parte B: data esperada pelo cliente (`expectativa_cliente_em`, só informação; filtro e ordenação para o time), prorrogação do prazo com justificativa (`POST /tickets/{id}/prorrogar`, só o responsável ou o Operador; guarda o prazo original e a contagem; o cliente vê o motivo se a conta deixar), relatório de SLA com "no prazo original", "após prorrogação" e "vencidos", e cargos do autor e do responsável no detalhe | Em desenvolvimento (17/12/2026): **só back-end** (API, banco e testes). Sem telas (Parte C, espera a aprovação da prévia). Migration `20261218000100_tramites_prazos_email.sql` **não aplicada em nenhum banco compartilhado** (espera aprovação do usuário). A demonstração não tem estas regras. Decisão: `docs/decisoes/0020-tramites-prazos-e-resposta-por-email.md` |
| Resposta do cliente por e-mail ao chamado (endereço `chamado+<token>@<domínio>`, webhook do Resend, assunto fixo `Chamado #N: <assunto>`, conversa única por pessoa, anexos, mascaramento e painel de recusados do Operador) | Em desenvolvimento (17/12/2026): **só back-end**, **desligada por padrão** (`EMAIL_ENTRADA_PROVEDOR` e `EMAIL_ENTRADA_DOMINIO`). Depende de um domínio com o MX apontado ao provedor (veja `docs/como-rodar.md`). Sem telas (Parte C). Mesma migration da linha acima. > A confirmar: política de reenvio do webhook e `Message-ID` próprio no Resend (veja a decisão 0020) |
| Justificativa de SLA não cumprido | Planejado |
| Dashboard do gestor | Planejado |
| Webhooks | Planejado |

## Fase 3

| Função | Status |
| --- | --- |
| Mesclar chamados duplicados | Planejado |
| Chamados recorrentes e respostas agendadas | Planejado |
| Fluxos de aprovação | Planejado |
| Atribuição por habilidade | Planejado |

## Sistema completo (protótipo)

Pedido do Felipe em 01/12/2026. Status **Protótipo (demonstração)**: só no front-end e na API de demonstração em memória, com back-end real pendente. A **fase 1 do back-end** está pronta (status **Pronto (back-end, fase 1)**): papéis e permissões, status do atendente e pausas, políticas e dados da conta, avaliação do chamado, log de acessos e auditoria. A **fase 2** está pronta (status **Pronto (back-end, fase 2)**): chat ao vivo com fila, chatbots, avaliação do chat e abertura de chamado a partir do chat. A **fase 3** está pronta (status **Pronto (back-end, fase 3)**): indicadores, relatórios, relatórios personalizados e exportação. Veja `docs/decisoes/0009-sistema-completo-prototipo.md` e `docs/telas.md`.

| Função | Status |
| --- | --- |
| Chat ao vivo com fila, botão flutuante, posição e tempo estimado | Pronto (back-end, fase 2). Telas sem tempo real (polling); conversa esquecida na fila não vira abandonada sozinha |
| Chatbot (construtor com 7 tipos de bloco e simulador) | Pronto (back-end, fase 2). O bloco `artigo` mostra a pergunta, a resposta e o link do FAQ, só se o cliente da conversa pode ver o artigo |
| Avaliação do chamado (nota, NPS, comentário; CSAT, nota média e NPS em `GET /avaliacoes`) | Pronto (back-end, fase 1) |
| Nota ao final de cada atendimento de chat | Pronto (back-end, fase 2). Respeita a política `avaliacao.chat_ao_finalizar` e `chat_config.avaliacao_ao_final` |
| Abrir chamado a partir do chat (pelo consultor ou pelo chatbot) | Pronto (back-end, fase 2). O chamado nasce com origem `chat` |
| KPIs (16 indicadores: SLA, TMR, TMPR, FCR, CSAT, NPS, TME, TMA e outros), painel e início do time | Pronto (back-end, fase 3). Período de até 90 dias. Autoatendimento só conta conversas resolvidas pelo chatbot |
| Início personalizável (atalhos, indicadores e blocos por pessoa) | Pronto (tela). Escolha salva no navegador |
| Acompanhamento do atendente (resumo, chamados em aberto, tratativas e chats) | Pronto (back-end, fase 3, `GET /equipe/{id}/atividade`, e tela) |
| Relatórios (30 relatórios, tabela e gráfico) | Pronto (back-end, fase 3). O relatório de e-mails recebidos vem vazio até a fase 5 |
| Relatórios personalizados (fonte, agrupamento, métrica e período) | Pronto (back-end, fase 3). Fora das telas desde 10/12/2026; a rota continua na API |
| Exportação em CSV (clientes, chamados, chats, avaliações) e backup em JSON | Pronto (back-end, fase 3). Limite de 50 mil linhas; backup só com `admin.conta` |
| WhatsApp | Planejado. Não há integração: as respostas saem pelo portal e por e-mail |
| Aba Cliente do chamado (quem é, empresa e produtos, resumo, chamados e chats recentes) | Pronto (back-end e tela, 10/12/2026, `GET /tickets/{id}/cliente`) |
| Janelas de chat flutuantes para o atendente (conversas em atendimento, em qualquer tela) | Pronto (tela, 10/12/2026). Usa polling; o estado fica salvo no navegador |
| Kanban de chamados | Protótipo (demonstração). O quadro usa as regras da API; falta aplicar no modo real |
| Integração por e-mail (abrir e responder chamados por e-mail, modelos, logs) | Em parte: responder o chamado por e-mail tem back-end desde 17/12/2026 (veja a linha "Resposta do cliente por e-mail" na Fase 2). Abrir chamado por e-mail, modelos e logs continuam só protótipo (demonstração). Notificações por e-mail já existem (M11) |
| API: tokens com escopos | Protótipo (demonstração), back-end pendente. Hoje existe só o token da conta |
| Webhooks (cadastro, teste e entregas) | Protótipo (demonstração), back-end pendente |
| Papéis e permissões (18 permissões, 4 papéis padrão: Dono [Operador nas telas], Gestor, Supervisor e Atendente [Colaborador]) | Pronto (back-end, fase 1). O papel Dono veio com o login próprio; o Administrador saiu em 13/12/2026 e o Gestor passou a ter todas as permissões (18 desde as chaves de documentos, em 14/12/2026) |
| Usuários e acessos (equipe, papel, filas, ativar e desativar) | Pronto (back-end, fase 1) |
| Status do atendente (online, pausa, offline) e pausas | Pronto (back-end, fase 1). `chats_ativos` e `fila_espera` são reais desde a fase 2 |
| Contatos: conversa leve do dia a dia entre o cliente e o time, em balões, com assuntos (lista do Operador, com ordem de prioridade e briefing) e avisos de transferência | Só front (refeito em 17/12/2026), com dados de exemplo no navegador; **back-end não existe** (contrato em `docs/api.md`). Tela do time (Meus contatos como aba padrão, gaveta com a conversa, Administração › Contatos › Assuntos de contato) em todo o time; tela do cliente (assunto, briefing e espera) **só na demonstração**. Responde quem tem cargo de contatos (decisão 0021). O texto de 16/12/2026, que trocava a aba pelo chamado em trâmites, não vale mais. O back-end antigo de Contatos ficou guardado na branch `guardado/contatos-pm` |
| Clientes e empresas (cadastro e importação CSV) | Protótipo (demonstração), back-end pendente |
| Base de conhecimento (FAQ) por produto: produtos da conta e da empresa, artigos com seção, busca, votos "isso ajudou?", rascunho e "a validar", importação por código | Pronto (back-end e telas). Pendências: 32 perguntas "a validar" são rascunho e precisam de validação interna antes de publicar; os tutoriais WIKI-001 a WIKI-026 ainda não têm link (não foram gravados); o produto ainda não é gravado no chamado |
| Log de acessos (login SSO e login próprio, com recusas) e auditoria de eventos dos chamados | Pronto (back-end, fase 1). O registro do login próprio entra no teste de fluxo de `tests/api/login.test.mjs` só indiretamente (não confere as linhas do log) |
| Lista de bloqueio e IPs permitidos | Protótipo (demonstração), back-end pendente |
| Políticas da administração (8 abas), dados da conta, chat e segurança | Pronto em parte (back-end, fase 1): tudo é salvo; só 4 políticas são aplicadas (prioridade do cliente, reabertura, remoção da avaliação ao reabrir, avaliação do chamado) |
