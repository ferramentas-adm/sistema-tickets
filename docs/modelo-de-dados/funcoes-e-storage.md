# Modelo de dados: funções da API e Storage

Parte de `docs/modelo-de-dados.md` (índice e convenções gerais).

## Funções de apoio à API

Migration `20261130000800_api_autenticacao_e_anexos.sql`. As funções do motor de SLA estão em `docs/sla.md`.

| Função | Quem executa | O que faz |
| --- | --- | --- |
| `tickets.autenticar_token_conta(p_hash text)` | `tickets_api` | Recebe o hash SHA-256 (hex) do token e devolve o `conta_id` da conta ativa, ou nada |
| `tickets.sso_da_conta(p_slug text)` | `tickets_api` | Devolve `conta_id` e o segredo HS256 do SSO (lido do Vault) da conta ativa com esse `slug` |
| `tickets.criar_conta(p_nome, p_slug, p_token, p_segredo_sso)` | Só o dono (SQL Editor). A API não executa | Cria a conta e a configuração inicial. Devolve o `conta_id` |

Funções de e-mail (migration `20261130000900_emails.sql`):

| Função | Quem executa | O que faz |
| --- | --- | --- |
| `tickets.montar_email(p_tipo, p_usuario, p_ticket)` | `tickets_api` | Devolve assunto e corpo para o tipo de notificação. Nada para tipos que não vão por e-mail |
| `tickets.enfileirar_email()` | Gatilho `notificacoes_enfileirar_email` | Depois de cada notificação com chamado, grava em `email_envios` se o usuário estiver ativo e o tipo pedir e-mail |
| `tickets.reservar_emails(p_limite)` | `tickets_api` (`security definer`) | Marca até 50 e-mails vencidos como `enviando`, de todas as contas, e devolve as linhas. Recupera os presos em `enviando` há mais de 10 minutos |
| `tickets.registrar_envio_email(p_id, p_ok, p_erro)` | `tickets_api` (`security definer`) | Marca `enviado`, ou agenda nova tentativa em 1, 5, 30 e 120 minutos. Na 5ª tentativa, `falhou` |
| `tickets.disparar_envio_emails()` | Só o dono (pg_cron) | Se há e-mail pendente, chama a rota interna da API por `pg_net`. URL e segredo vêm do Vault (`tickets_api_url`, `tickets_cron_segredo`) |

Funções do fechamento do MVP (migration `20261130001000_lgpd_limite_saude.sql`):

| Função | Quem executa | O que faz |
| --- | --- | --- |
| `tickets.consumir_requisicao(p_conta)` | `tickets_api` (`security definer`) | Soma 1 na janela do minuto. Devolve os segundos até a próxima janela se a conta passou de `limite_requisicoes_min`, ou nulo. Chamada em `auth.js` depois que a conta é conhecida |
| `tickets.saude_jobs()` | `tickets_api` (`security definer`) | Última execução e último status dos jobs `tickets-processar-sla` e `tickets-enviar-emails` (lê `cron.job_run_details`) |
| `tickets.saude_emails()` | `tickets_api` (`security definer`) | E-mails pendentes há mais de 15 minutos e e-mails `falhou` nas últimas 24 horas, de todas as contas |

> Atenção: `saude_emails` e `saude_jobs` rodam como dono e não filtram por `conta_id`. Devolvem só números agregados e estados, para o `GET /saude` público.

O job `tickets-enviar-emails` roda a cada minuto e chama `disparar_envio_emails`. A migration liga a extensão `pg_net`.

> Atenção: `reservar_emails` e `registrar_envio_email` rodam como dono e não filtram por `conta_id`. Só a rota interna os chama.

As duas primeiras funções de apoio à API são `security definer`, com `search_path` vazio. Existem porque, antes de saber a conta, o RLS esconde tudo. Devolvem só o mínimo para autenticar.

A migration `20261130001100_nomes_dos_niveis.sql` renomeou as filas que ainda tinham os nomes padrão antigos ("N1 – Uso", "N2 – Integrações" e "N3 – Engenharia"), recriou a `criar_conta` com os nomes novos e criou `tickets.nome_nivel(p_nivel)` (N1 vira Básico, N2 Intermediário e N3 Avançado; executável pela API). Nenhum outro código usa a `nome_nivel` ainda. O enum e as colunas não mudaram. Filas com outros nomes não são alteradas.

`criar_conta` exige token e segredo com 32 ou mais caracteres. Guarda só o hash do token, põe o segredo no Vault (`sso_<slug>`) e cria: linha em `configuracoes_conta`, calendário padrão "Horário comercial" com turnos seg–sex 9h–18h, filas Básico (N1), Intermediário (N2) e Avançado (N3) e políticas de SLA de 1440, 2880 e 4320 minutos (alerta em 80%).

Funções e gatilhos da fase 1 (migration `20261201000100_papeis_politicas_avaliacoes.sql`):

| Função | Quem executa | O que faz |
| --- | --- | --- |
| `tickets.criar_papeis_padrao(p_conta)` | Só o dono (`security definer`; `revoke` de `public`). A API não executa | Cria Dono e Atendente (sem repetir) e dá o papel Atendente a quem é da equipe e está sem papel. Recriada na migration `20261214000200` (que apagou o papel Administrador) e de novo na `20261221000100`, que deixou só os dois papéis: quem tinha Gestor, Supervisor ou papel da conta virou Atendente, convites pendentes desses papéis foram revogados e os antigos passaram a apontar para o Atendente |
| `tickets.depois_criar_conta()` | Gatilho `contas_papeis_padrao` | Conta nova já nasce com os papéis padrão e, desde a migration `20261217000100`, com os cinco cargos (veja "Cargos e carteira de clientes") |
| `tickets.papel_padrao_usuario()` | Gatilho `usuarios_papel_padrao` | Roda em `insert` e em `update of papel_id, perfil`. Quem não é cliente e está sem papel recebe o Atendente; o perfil sai do papel (Dono dá `gestor`, qualquer outro dá `atendente`). Desde a migration `20261221000100` |
| `tickets.registrar_acesso(p_conta, p_usuario, p_nome, p_perfil, p_acao, p_ip, p_dispositivo, p_sucesso)` | `tickets_api` (`security definer`) | Grava em `log_acessos`. Roda como dono porque o SSO recusado acontece antes de a conta estar no contexto da transação |

Os dois papéis (permissões em `docs/permissoes.md`): Dono (Operador nas telas) tem as 18; Atendente (Colaborador nas telas) tem o conjunto menor que o Operador escolhe, sem nenhuma `admin.*`. Quem pode convidar, desvincular e cuidar dos acessos de clientes é decidido pela API pelo **nome** do papel (só o Dono), não pelas chaves de permissão.

> Atenção: `registrar_acesso` roda como dono e aceita qualquer `conta_id` recebido. Quem chama (`servidor/auth.js` e `servidor/rotas/acesso.js`) passa a conta já resolvida pelo SSO ou pelo login próprio.

Funções do login autônomo (migration `20261213000100_login_autonomo.sql`). Todas `security definer`, com `search_path` vazio, `revoke` de `public` e `grant execute` só para `tickets_api`. Existem porque, antes de escolher a empresa, o RLS esconde tudo. São exceção deliberada à regra de filtrar por `conta_id`: rodam como dono e devolvem só o mínimo.

| Função | O que faz |
| --- | --- |
| `tickets.vinculos_da_identidade(p_auth)` | Vínculos ativos de uma identidade em contas ativas (para clientes, só de empresas cliente ativas): conta, papel, empresa cliente. Alimenta "Escolha a empresa" e a troca de empresa |
| `tickets.equipe_em_outra_conta(p_email, p_auth, p_conta)` | A pessoa (por identidade ou por e-mail) já é equipe ativa em OUTRA conta ativa? A API usa ao convidar, para recusar antes de mandar o e-mail. O índice `usuarios_um_vinculo_equipe` é a garantia final |
| `tickets.convite_por_hash(p_hash)` | Convite pelo hash do token, com conta, e-mail, nome, papel, empresa cliente (`empresa_cliente_id`, `empresa_nome`) e se já foi aceito ou revogado. Devolve também os vencidos, para a tela explicar o motivo. Convite de cliente só aparece se a empresa cliente está ativa. Quem decide se vale é a API. Recriada na migration `20261214000200` (colunas novas) e de novo na `20261223000100`: agora devolve também `tipo`, e o convite de cliente aparece mesmo sem empresa (com empresa, só se ela está ativa) |

Apagadas na migration `20261214000200_cadastro_interno.sql`: `tickets.criar_conta_autonoma` (a empresa não nasce mais no primeiro login de quem se cadastrou) e `tickets.codigo_cliente_por_hash` (sem código de cliente).

Funções do cadastro interno (migration `20261214000200_cadastro_interno.sql`). Todas `security definer`, com `search_path` vazio, `revoke` de `public` e `grant execute` só para `tickets_api`:

| Função | O que faz |
| --- | --- |
| `tickets.gestor_produto(p_auth, p_id)` | Gestor do produto **ativo**, pela identidade (login) ou pelo id (sessão da plataforma). Devolve `id`, `auth_id`, `email` e `nome` |
| `tickets.plataforma_contas(p_gestor)` | Lista das empresas assinantes para o painel: dados da conta, o Operador (nome e e-mail) ou o convite pendente dele, e as contagens de equipe e de clientes ativos. Confere de novo que o gestor está ativo; sem gestor ativo, devolve nada |
| `tickets.plataforma_criar_conta(p_gestor, p_nome, p_slug, p_cnpj)` | Cria a empresa assinante com a configuração padrão (a mesma que o login autônomo criava): `configuracoes_conta`, calendário seg–sex 9h–18h, feriados nacionais, filas Básico (N1), Intermediário (N2) e Avançado (N3), SLA de 1440, 2880 e 4320 minutos (alerta em 80%) e duas categorias (Dúvida de uso e Outros). Os papéis, com o Dono, vêm do gatilho `contas_papeis_padrao`. Grava `criada_por_gestor_id`. Gestor inativo dá `42501`. CNPJ já usado por outra conta dá erro `P0001` com `hint = cnpj_ja_cadastrado` (a API traduz em `409`), com trava `pg_advisory_xact_lock` por CNPJ |
| `tickets.identidade_existe(p_email)` | Devolve só verdadeiro ou falso: o e-mail já tem login em `auth.users`? A tela de convite usa para pedir só a senha. Nunca devolve dados da pessoa |

> Atenção: `plataforma_criar_conta` roda como dono e cria uma conta inteira. Quem chama (`servidor/rotas/plataforma.js`) só passa o `id` de um gestor já conferido pela sessão da plataforma, e a função confere de novo que ele está ativo. Carnaval e Corpus Christi não são cadastrados como feriado (> A confirmar: [A DEFINIR], como no seed).

> Atenção: `plataforma_contas` e `identidade_existe` leem linhas de várias contas (e `auth.users`). O primeiro só devolve algo a gestor ativo; o segundo só devolve verdadeiro ou falso.

> Atenção: `vinculos_da_identidade`, `equipe_em_outra_conta` e `convite_por_hash` leem linhas de várias contas. Quem chama precisa passar uma identidade ou um hash já em mãos.

Funções de trâmites, prazos e resposta por e-mail (migration `20261218000100_tramites_prazos_email.sql`):

| Função | Quem executa | O que faz |
| --- | --- | --- |
| `tickets.validar_expectativa_cliente()` | Gatilho `tickets_validar_expectativa` (antes do `insert`, só com a data preenchida) | Recusa data esperada anterior a hoje (no fuso da conta) ou além de 1 ano (`23514`) |
| `tickets.sla_prorrogar(p_ticket, p_vence, p_justificativa, p_autor, p_agora)` | `tickets_api` | Troca o prazo por uma data maior (`23514` se não for maior que o atual e que `p_agora`). Guarda o original na primeira vez, soma a contagem, grava `sla_prazo_min` e `sla_alerta_min`, refaz o alerta, zera `sla_alerta_enviado` e **mantém** `sla_vencido` (fica `true` se já estava, ou se o prazo antigo já tinha passado com o relógio andando; prorrogar depois do vencimento não apaga o atraso), e grava em `prazo_prorrogacoes` e o evento `prazo_prorrogado`. Devolve o id da prorrogação. Quem pode e em que situação é conferido pela API |
| `tickets.sla_iniciar(...)` | `tickets_api` | Recriada: além do que já fazia, limpa `sla_vence_original_em`, `sla_prazo_min` e `sla_alerta_min` (prazo novo na escalação e na reabertura). Não zera `prorrogacoes_qtd` |
| `tickets.sla_retomar(...)` | `tickets_api` | Recriada: com `sla_prazo_min` preenchido, o novo prazo usa os minutos da prorrogação, e nunca fica antes da data prometida. Desconta a pausa também do prazo original, a não ser que ele já tivesse vencido antes da pausa. O alerta usa `sla_alerta_min` |
| `tickets.conversa_do_email(p_ticket, p_usuario)` | `tickets_api` | Devolve o id da conversa (o primeiro e-mail do chamado para essa pessoa), ou nulo se não houve |
| `tickets.montar_email(...)` | `tickets_api` | Recriada: tipo novo `prazo_prorrogado` ("Prazo de entrega alterado para <data>. Motivo: <justificativa>") e assunto fixo `Chamado #<número>: <assunto>` em todos os tipos; o título do aviso foi para a primeira linha do corpo |
| `tickets.enfileirar_email()` | Gatilho `notificacoes_enfileirar_email` | Recriada: grava `para_cliente` e `conversa_id` |
| `tickets.montar_email(...)`, `tickets.enfileirar_email()` e `tickets.processar_sla(...)` | Mesmas de antes | Recriadas pela migration `20261225000100_politicas_de_chamados.sql` (18/12/2026, aplicada na homologação por ordem do usuário). Nenhuma tabela mudou. `montar_email`: os e-mails de "resolvido" e "encerrado" mandam abrir um novo contato (não oferecem mais reabrir); tipo novo `atribuido` ("Chamado #N com você"); o aviso de chamado aberto diz que "o nosso time abriu o chamado" quando quem recebe não foi quem abriu; sem a frase da previsão quando `cliente.ver_prazo` está desligada; o texto de "resolvido" só fala do fechamento automático se `inativos.ativo` está ligado. `enfileirar_email`: não grava o e-mail quando a chave de `configuracoes_conta.politicas` do tipo está `false` (`email.notificar_resposta`, `email.notificar_resolvido`, `email.notificar_status`, `email.notificar_criacao` e, para a equipe, `atendente.email_ao_ser_atribuido`); chave que a conta nunca salvou vale como ligada; o aviso no sino não depende disso. `processar_sla`: com `inativos.ativo` desligado, não manda lembrete nem fecha (aguardando cliente e resolvido). `configuracoes_conta.dias_reabertura` continua sendo o prazo para fechar sozinho o chamado resolvido sem confirmação |
| `tickets.definir_email_token(p_ticket, p_token)` | `tickets_api` (`security definer`; `revoke` de `public`) | Grava `tickets.email_token`. Roda como dono porque o envio não tem conta na sessão |
| `tickets.chamado_do_email_token(p_token)` | `tickets_api` (`security definer`; `revoke` de `public`) | Devolve `conta_id` e `ticket_id` do chamado com esse token, ou nada. Alimenta `POST /webhooks/email` |
| `tickets.registrar_convite_devolvido(p_convite uuid, p_emails text[], p_motivo text)` | `tickets_api` (`security definer`; `revoke` de `public`) | Migration `20261228000100`. Grava `email_devolvido_em` e `email_devolvido_motivo` no convite pendente (não aceito, não revogado, ainda não marcado) cujo e-mail está na lista. Devolve `true` se marcou. Alimenta `POST /webhooks/email` |

Funções da abertura por e-mail e do cliente top (migration `20261227000200_abertura_por_email_e_helum.sql`, decisão 0028). Todas com `revoke` de `public` e `grant` para `tickets_api`, menos `disparar_helum`, que só o `pg_cron` chama.

| Função | Quem executa | O que faz |
| --- | --- | --- |
| `tickets.endereco_de_abertura(p_enderecos text[])` | `tickets_api` (`security definer`) | Devolve `conta_id`, `endereco` e `categoria_id` do primeiro endereço da lista (na ordem dada) que está ativo, de conta ativa e com categoria ativa, ou nada. Alimenta `POST /webhooks/email`, que não tem conta na sessão |
| `tickets.chamado_do_email_enviado(p_ids uuid[])` | `tickets_api` (`security definer`) | Devolve `conta_id` e `ticket_id` do e-mail do sistema (para cliente, com chamado) mais novo da lista de ids: é como a resposta sem token acha o chamado pelo `In-Reply-To` e pelo `References` |
| `tickets.helum_pendentes(p_limite integer)` | `tickets_api` (`security definer`) | Empresas ativas, com CNPJ e chamado aberto, de conta ativa com `helum_ativo`, nunca consultadas ou consultadas há mais de 24 horas, as nunca consultadas primeiro. Limite de 1 a 500 (padrão 50) |
| `tickets.disparar_helum()` | Só o `pg_cron` (`security definer`) | Se `helum_pendentes(1)` tem alguém, chama `POST /v1/interno/helum/sincronizar` por `pg_net`, com o segredo do Vault (`tickets_api_url`, `tickets_cron_segredo`). Sem o que consultar, não chama |
| `tickets.ultima_resposta_do_time(p_ticket uuid)` | `tickets_api` | Última mensagem pública da equipe do chamado (id e corpo). Nota interna nunca entra |
| `tickets.limpar_helum_do_cnpj()` | Gatilho `empresas_clientes_helum_cnpj` | Zera `helum_top` e `helum_consultado_em` quando o CNPJ da empresa muda |
| `tickets.montar_email(...)` e `tickets.enfileirar_email()` | Mesmas de antes | Recriadas. `montar_email`: no chamado aberto por e-mail, o assunto é `[#<número>] <assunto>` e a resposta do time e a solução levam o texto da última resposta pública no corpo (só para o cliente). `enfileirar_email`: grava `mensagem_id` e `em_resposta_a` (o `Message-ID` do e-mail do cliente que abriu), e no chamado aberto por e-mail a resposta pública e a solução saem mesmo com as políticas `email.notificar_resposta` e `email.notificar_resolvido` desligadas |

Jobs do `pg_cron` da mesma migration: `tickets-sincronizar-helum` (a cada 15 minutos, chama `disparar_helum`) e `tickets-limpar-avisos-email` (todo dia às 04:32, apaga de `email_envios` o aviso com mais de 90 dias).

> Atenção: `definir_email_token` e `chamado_do_email_token` rodam como dono e não filtram por `conta_id`: o token é a prova. A API confere o token de novo com o HMAC do servidor antes de aceitar (`servidor/rotas/email-entrada.js`), então um valor gravado no banco por outro caminho não abre nada.

> Atenção: `definir_email_token` grava o token que a API calcula, e a função não valida o formato nem que o token é o do chamado. Quem chama é só o servidor.

Funções dos avisos de prazo (migration `20261229000100_prazo_avisa_o_cliente.sql`, aplicada na homologação, conferido em 23/12/2026; na produção, falta confirmar). Nenhuma tabela muda.

| Função | Quem executa | O que faz |
| --- | --- | --- |
| `tickets.notificar_cliente(p_ticket uuid, p_tipo text)` | Só a rotina de prazos (`revoke` de `tickets_api` e de `public`) | Grava a notificação para o cliente que abriu o chamado. Se foi a equipe que abriu, grava para todos os clientes ativos da empresa. Chamado sem pessoa não avisa ninguém |
| `tickets.processar_sla(p_agora)` | Mesma de antes | Recriada: o lembrete (`lembrete_resposta`) e o encerramento automático (`fechado_automaticamente`) usam `notificar_cliente`, e não avisam mais quem abriu. Detalhes em `docs/sla.md` |

Funções da sessão (migration `20261230000100_encerrar_sessoes.sql`, **ainda não aplicada** na homologação nem na produção). Todas `security definer`, com `revoke` de `public` e `grant` para `tickets_api`.

| Função | Quem executa | O que faz |
| --- | --- | --- |
| `tickets.encerrar_sessao(p_pessoa uuid, p_sessao uuid)` | `tickets_api` | Sair: guarda o id da sessão em `sessoes_encerradas` de todos os vínculos da pessoa (mesmo `auth_id`) ou do gestor do produto. Mantém os 50 ids mais novos |
| `tickets.encerrar_sessoes_da_identidade(p_auth uuid)` | `tickets_api` | Troca de senha: põe `sessoes_desde = now()` em `usuarios` e `gestores_produto` com esse `auth_id` |
| `tickets.sessoes_do_gestor(p_id uuid)` | `tickets_api` | Devolve `sessoes_desde` e `sessoes_encerradas` do gestor do produto |

> Atenção: as três funções não filtram por `conta_id`. É de propósito: a sessão é da pessoa e vale em todas as empresas dela.

## Storage

Bucket `ticket-anexos`, criado pela mesma migration. É privado (`public = false`), com limite de 50 MB por arquivo e sem políticas de acesso. Só a API grava, com a chave de serviço, no caminho `<conta_id>/<ticket_id>/<uuid>-<nome>` (guardado em `ticket_anexos.chave_storage`). Anexo que chega por e-mail usa o caminho `<conta_id>/<ticket_id>/email-<id em emails_recebidos>-<posição>-<nome>`, e repetir o processamento do mesmo e-mail sobrescreve o objeto em vez de duplicar. O download é por URL assinada de 5 minutos.

Bucket `documentos-clientes` (migration `20261215000100_documentos.sql`, Meus documentos). Também privado, com limite de 50 MB por arquivo e sem políticas de acesso. Desde 22/12/2026 documento novo não vai para o bucket: fica em `tickets.documentos_arquivos`. O bucket guarda só os antigos, no caminho `<conta_id>/<empresa_cliente_id>/<documento_id>` (em `documentos.chave_storage`), até `scripts/comprimir-documentos.mjs --apagar-originais`. O download deles é por URL assinada de 5 minutos.

Bucket `contatos-anexos` (migration `20261222000100_contatos.sql`, Contatos). Também privado, com limite de 10 MB por arquivo (`file_size_limit` 10485760) e sem políticas de acesso. Só a API grava, com a chave de serviço, no caminho `<conta_id>/<contato_id>/<uuid>-<nome>` (guardado em `contato_anexos.chave_storage`). A API ainda confere o limite da conta (`tamanho_max_anexo_mb`) e fica com o menor. O download é por URL assinada de 5 minutos.

> Atenção: `storage.buckets` é do Supabase e não tem `conta_id`. O isolamento por conta vem do caminho do arquivo e da API, que só assina URL de anexo ou de documento que o RLS deixa ler.

> Atenção: o envio grava o arquivo no Storage antes de a transação do banco terminar. Se a transação falhar depois, o objeto fica órfão no bucket (vale para anexos de chamado; documentos não sobem mais para o Storage). Em Contatos o servidor tenta apagar os arquivos quando a gravação falha, então só sobra órfão se ele cair entre o envio e a gravação. Não há limpeza de órfãos.
