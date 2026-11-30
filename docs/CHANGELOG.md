# Changelog

## [Não publicado]

- Etapa 5: notificações por e-mail.
  - Migration `20261130000900_emails.sql`: extensão `pg_net`, coluna `configuracoes_conta.url_chamado_modelo`, tabela `email_envios` (com `conta_id` e RLS) e funções `montar_email`, `enfileirar_email` (gatilho em `notificacoes`), `reservar_emails`, `registrar_envio_email` e `disparar_envio_emails`. Job `tickets-enviar-emails` no `pg_cron`, a cada minuto.
  - Rota interna `POST /interno/emails` (`rotas/emails.ts`), só para o `pg_cron`, com cabeçalho `X-Tickets-Cron`. Não é para as telas.
  - Variáveis novas da function: `TICKETS_CRON_SEGREDO`, `EMAIL_PROVEDOR` (`desligado` padrão, `mailpit`, `resend`), `EMAIL_REMETENTE` e `EMAIL_API_KEY`. Segredos do Vault `tickets_api_url` e `tickets_cron_segredo`; o seed cria os dois só para uso local, além do `url_chamado_modelo` de teste.
  - E-mail para `chamado_aberto`, `mensagem_publica`, `aguardando_cliente`, `lembrete_resposta`, `sla_alerta`, `sla_vencido`, `resolvido` e `fechado_automaticamente`. Sem e-mail: `mensagem_cliente`, `escalado`, `atribuido`, `reaberto`, `confirmado` e `fechado` manual. Usuário inativo não recebe. O e-mail não leva conteúdo de mensagem nem de nota interna.
  - Reenvio com espera de 1, 5, 30 e 120 minutos; na 5ª tentativa o status vira `falhou`. E-mail preso em `enviando` há mais de 10 minutos volta para a fila.
  - Testes: `supabase/tests/database/03_emails.test.sql` (10) e um teste de e-mails no Mailpit em `tests/api/api.test.mjs`. Total: 45 pgTAP, 4 unitários e 11 de API, todos passando. Verificado localmente: chamado aberto, e-mail enfileirado, `pg_cron` disparou sozinho em cerca de 30 s (HTTP 200) e o status `enviado` apareceu no Mailpit.
  - Documentados `docs/arquitetura.md`, `docs/modelo-de-dados.md`, `docs/api.md`, `docs/como-rodar.md` e `docs/funcionalidades.md` (M11 com e-mail; M4 e M10 prontos no back-end, corrigindo o status que estava desatualizado desde a etapa 3). Decisão em `docs/decisoes/0006-emails-por-fila.md`.
  - > Divergência do planejado: o escopo falava em e-mail para "nova mensagem do cliente" ao time. Fica [A DEFINIR]; hoje só vai para a plataforma.
  - > Divergência do planejado: sem modelos de texto editáveis por conta (fase 2) e sem marca ou logo (texto puro).
  - > A confirmar: serviço de e-mail em homologação e produção [A DEFINIR]. O padrão `desligado` acumula os e-mails na fila.
  - `GET` e `PUT /configuracoes` leem e gravam `url_chamado_modelo` (URL http(s) com `{id}`; `null` remove).
  - > A confirmar: não há alerta se e-mails ficarem como `falhou`.
  - O job também dispara quando há e-mail preso em `enviando` há mais de 10 minutos, para devolvê-lo à fila.

- Etapa 4: a API.
  - Migration `20261130000800_api_autenticacao_e_anexos.sql`: funções `autenticar_token_conta`, `sso_da_conta` e `criar_conta` (esta só pelo dono) e bucket privado `ticket-anexos`. `seed.sql` ganha a "Conta de Teste" (`conta-teste`) criada com `criar_conta`, para testar o isolamento entre contas.
  - API em `supabase/functions/api/`, com todas as rotas em `docs/api.md`: autenticação (token da conta e SSO com JWT HS256, sessão de 60 minutos), chamados (abrir, listar, detalhar, alterar, assumir, escalar, mensagens, resolver, confirmar, reabrir), anexos com URL assinada de 5 minutos, notificações na plataforma, sincronização de empresas e usuários, configurações do gestor, `GET /me` e `GET /categorias`.
  - Visibilidade por perfil e 404 para chamado invisível (`docs/permissoes.md`). Transições manuais de status (`docs/ciclo-de-vida.md`). Máscara de senhas e chaves em textos (`_shared/mascarar.ts`).
  - Variáveis novas da função: `TICKETS_SESSAO_SEGREDO`, `TICKETS_URL_PUBLICA` e `TICKETS_DB_URL`. Para usar a API localmente é preciso `npm run functions:serve`; o `db:start` sozinho não carrega o `.env`.
  - Scripts `test:unit` (4 testes) e `test:api` (10 testes de integração: casos 10, 11, 12, 13, 14, 17 e 18, fluxo completo, permissões e ordenação). Os 35 testes pgTAP continuam passando. Verificado que nenhum token ou segredo aparece nos logs da função.
  - Decisão em `docs/decisoes/0005-autenticacao-da-api.md`.
  - Documentados `docs/api.md`, `docs/permissoes.md`, `docs/ciclo-de-vida.md`, `docs/funcionalidades.md`, `docs/arquitetura.md`, `docs/como-rodar.md` e `docs/modelo-de-dados.md`.
  - > Divergência do planejado: claim `iss` (slug da conta) no JWT do SSO. O escopo não dizia como identificar a conta.
  - > Divergência do planejado: cliente cuja empresa não foi sincronizada recebe `400 empresa_nao_sincronizada` no SSO. A empresa não é criada sozinha.
  - > Divergência do planejado: o cliente não escolhe prioridade (sempre `normal`).
  - > Divergência do planejado: eventos do chamado só aparecem para o time. O cliente vê mensagens públicas e os anexos delas.
  - > Divergência do planejado: anexo enviado à parte (`POST /tickets/{id}/anexos`, até 10 arquivos) e ligado à mensagem por `anexo_ids`.
  - > Divergência do planejado: `PATCH` com `nivel` exige `motivo`, como `/escalar`. Escalar só em Novo e Em atendimento; vai para a primeira fila ativa do nível, limpa o responsável, reinicia o SLA e grava nota interna com o motivo.
  - > Divergência do planejado: resolver só a partir de Em atendimento. O gestor encerra manualmente também chamados Resolvidos. Só o cliente confirma e reabre.
  - > Divergência do planejado: `DELETE` só para membros de fila, turnos, feriados e respostas padrão. Os demais recursos desativam com `ativa=false`.
  - > Divergência do planejado: rotas extras além do escopo: `GET /usuarios`, `GET /filas/{id}/membros`, `GET/POST/DELETE /calendarios/{id}/turnos` e `GET /saude`.
  - > Divergência do planejado: ids malformados na URL respondem 404.
  - > Divergência do planejado: M2 parcial (`artigos_sugeridos` por categoria e `mensagem_deflexao`). M11 só na plataforma. Respostas padrão só têm CRUD.
  - > A confirmar: o limite de 600 requisições por minuto não está implementado (pendência).
  - > A confirmar: o prazo de primeira resposta não é aplicado. A API só grava `primeira_resposta_em`.
  - > Alerta de arquitetura (princípio 3): o bucket `ticket-anexos` (`storage.buckets`) não tem `conta_id` nem RLS próprio. O isolamento vem do caminho `<conta_id>/...` e da API, que só assina URL de anexo que o RLS permite ler.

- Etapa 3: motor de SLA e jobs.
  - Migration `20261130000600_motor_sla.sql`: funções `eh_feriado`, `eh_dia_util`, `calcular_vencimento`, `minutos_uteis_entre`, `somar_dias_uteis`, `politica_vigente`, `minutos_alerta`, `sla_iniciar`, `sla_pausar`, `sla_retomar`, `notificar`, `notificar_gestores` e `processar_sla`. `processar_sla` não é executável pela API; as outras são.
  - Migration `20261130000700_jobs_pg_cron.sql`: liga o `pg_cron` e agenda `tickets-processar-sla` a cada 1 minuto, como dono.
  - Job: alerta no percentual da política, marcação de vencido, lembrete e encerramento automático em "Aguardando cliente" (dias úteis), fechamento de "Resolvido" após `dias_reabertura` dias corridos. Notificações `sla_alerta`, `sla_vencido`, `lembrete_resposta` e `fechado_automaticamente` (só na plataforma; e-mail na etapa 5).
  - Testes pgTAP em `supabase/tests/database/02_motor_sla.test.sql` (23 testes, casos 1–9, 15 e 16 do escopo). Total: 35 testes em 2 arquivos.
  - Documentados `docs/sla.md`, `docs/ciclo-de-vida.md`, `docs/arquitetura.md` e `docs/como-rodar.md`. Decisão em `docs/decisoes/0004-motor-sla-no-postgres.md`.
  - > Divergência do planejado: `sla_inicio_em` é o início do trecho de contagem atual e `sla_minutos_consumidos` são os minutos úteis antes desse trecho. O escopo não define isso.
  - > A confirmar: "metade" do prazo de encerramento automático arredonda para baixo (mínimo 1 dia útil; 5 dias dão lembrete em 2). Deve arredondar para cima?
  - > A confirmar: não há alerta se o job `tickets-processar-sla` parar de rodar (escopo, seção 12).
  - > A confirmar: as transições manuais de status e o uso do SLA pela API ainda não estão implementados (etapa 4). Resolvido na etapa 4.

- Etapa 2: banco de dados e configuração.
  - Migrations `20261130000100` a `20261130000500` (base, contas e pessoas, configuração, chamados e RLS) no schema `tickets`. Removido `supabase/migrations/.gitkeep`.
  - 7 enums: `nivel_suporte`, `status_ticket`, `prioridade_ticket`, `perfil_usuario`, `tipo_mensagem`, `origem_ticket`, `tipo_evento`. `dia_semana`: 0 = domingo.
  - Schema `tickets` fora do PostgREST e papel `tickets_api`. RLS com a política `isolamento_conta` em todas as tabelas, via `app.conta_id`. Chaves estrangeiras compostas `(conta_id, x_id)`.
  - `ticket_eventos` imutável (gatilhos recusam `UPDATE`, `DELETE` e `TRUNCATE`).
  - `supabase/seed.sql` com dados locais: conta Grupo Silva, calendário seg–sex 9h–18h, feriados, filas N1/N2/N3, políticas de 24/48/72h com alerta em 80%, 8 categorias e configurações padrão. Só roda localmente.
  - Testes pgTAP em `supabase/tests/database/01_multiempresa.test.sql` (12 testes) e script `npm run test:db`.
  - Documentados `docs/modelo-de-dados.md`, `docs/arquitetura.md`, `docs/como-rodar.md` e `docs/permissoes.md`.
  - Decisão registrada em `docs/decisoes/0003-schema-tickets-e-rls.md`.
  - > Divergência do planejado: `contas.sso_segredo_id`, tabela `ticket_contadores`, colunas `sla_alerta_em` e `lembrete_enviado` em `tickets`, `ticket_id` e `enviado_por_id` em `ticket_anexos` (com `mensagem_id` opcional), `ticket_eventos` sem `atualizado_em`. Detalhes em `docs/modelo-de-dados.md`.
  - > A confirmar: Carnaval e Corpus Christi não estão cadastrados como feriado ([A DEFINIR]). Os seeds só rodam localmente, e o caminho para homologação está pendente.
  - > A confirmar: o `set local role tickets_api` e o `app.conta_id` ainda não estão no código da API (etapa 4).

- Etapa 1: estrutura do projeto com Supabase.
  - Supabase CLI 3.4.0 como devDependency; configuração em `supabase/config.jsonc` (função `api` com `verify_jwt: false`).
  - Edge Function única `api`, com roteador em `/api/v1`. Primeira rota: `GET /api/v1/saude`. Rota inexistente responde 404 no formato `{erro:{codigo,mensagem}}`. Helpers em `supabase/functions/_shared/http.ts`.
  - `supabase/migrations/` vazia e `supabase/seed.sql` só com comentário. Tabelas ficam para a etapa 2.
  - Scripts npm: `db:start`, `db:stop`, `db:status`, `db:reset`, `functions:serve`, `homolog:link`, `homolog:deploy` (os dois últimos via `scripts/homolog.mjs`).
  - Modelos de variáveis: `.env.example` e `supabase/functions/.env.example`. `.gitignore` ignora `.env` e `.env.*`, menos `.env.example`.
  - Documentados `docs/arquitetura.md` e `docs/como-rodar.md`.
  - Decisão registrada em `docs/decisoes/0002-stack-supabase.md`.
  - > Divergência do planejado: a API ainda não tem autenticação (prevista para a etapa 4) nem filtro por `conta_id`. Só existe a rota pública `/saude`.
  - Verificado localmente: `GET /api/v1/saude` responde 200, rotas inexistentes respondem 404 no formato padrão e `OPTIONS` responde 204.
  - > A confirmar: o projeto de homologação ainda não foi ligado.
- Estrutura inicial da documentação, com base na especificação de 27/11/2026.
