# 0020 – Trâmites: data esperada, prorrogação do prazo e resposta por e-mail

- Data: 2026-12-17
- Status: Aceita. Completa a decisão 0019 (cargos, carteira e PM): a PM recebe o chamado e daqui em diante também pode mover o prazo e atender o cliente por e-mail. Só a parte de back-end (Parte B). As telas (Parte C) esperam a aprovação da prévia `docs/designs/previas/chamado-tramites.html` e não existem ainda.

## Contexto

Com a PM recebendo o chamado (decisão 0019), faltavam três coisas para o trâmite funcionar no dia a dia:

1. O cliente sabe para quando precisa da entrega, mas o SLA da conta é o prazo do nível. Os dois não são a mesma coisa.
2. A PM às vezes precisa dar mais prazo ao cliente (fornecedor atrasou, depende de terceiro). Até aqui o SLA só andava com pausa, escalação ou reabertura, e não havia registro do motivo.
3. O cliente responde o e-mail de aviso como se fosse uma conversa. Hoje essa resposta se perde, e ele precisa abrir o sistema.

## Decisão

**A data esperada é informação, não prazo.** `tickets.expectativa_cliente_em` é uma data (sem hora), opcional, gravada só na abertura. Vale de hoje até 1 ano à frente, no fuso da conta (`compartilhado/prazos.js` e um gatilho no banco). Ninguém edita depois: o `PATCH /tickets/{id}` ignora o campo. Ela não entra no cálculo do SLA, não pausa nem mexe em alerta. O time filtra e ordena por ela.

**A prorrogação guarda o prazo original e a contagem.** `POST /tickets/{id}/prorrogar` troca `sla_vence_em` por uma data maior, com justificativa de 15 a 1000 caracteres. Só o responsável pelo chamado ou o Operador (e o token da conta) prorrogam, e só em chamado aberto (Novo, Em atendimento ou Aguardando cliente). A função `tickets.sla_prorrogar`:

- guarda o prazo do nível em `sla_vence_original_em` na primeira prorrogação e não o troca nas seguintes;
- soma 1 em `prorrogacoes_qtd`;
- grava cada mudança em `tickets.prazo_prorrogacoes` (só aceita inserção) e o evento `prazo_prorrogado`;
- refaz o alerta, com o mesmo percentual da política, na janela entre agora e o prazo novo, e zera `sla_alerta_enviado`, para o aviso de prazo próximo poder sair de novo;
- **não apaga o atraso**: se o prazo já tinha vencido, `sla_vencido` continua verdadeiro depois da prorrogação, nas listas e nos relatórios (decisão do usuário, 17/12/2026: "Continua vencido");
- grava `sla_prazo_min` e `sla_alerta_min` (minutos úteis do início até o prazo novo e até o alerta), para a pausa de "Aguardando cliente" continuar valendo sobre a data nova. `sla_retomar` usa esses valores no lugar dos da política e nunca devolve uma data anterior à prometida.

**Escalar ou reabrir começa um prazo novo.** `tickets.sla_iniciar` (que serve à abertura, à escalação e à reabertura) limpa `sla_vence_original_em`, `sla_prazo_min` e `sla_alerta_min`: o prazo volta a ser o integral do nível. `prorrogacoes_qtd` **não** é zerado e as linhas de `prazo_prorrogacoes` ficam. Quem lê a contagem vê que o chamado já foi prorrogado alguma vez, mesmo sem prazo original guardado.

**O cliente vê o motivo, a conta decide.** `configuracoes_conta.prorrogacao_visivel_cliente` (padrão ligado). Ligado, o cliente vê a lista de prorrogações com a justificativa e recebe o e-mail "Prazo de entrega alterado para ... Motivo: ...". Desligado, ele vê só a previsão nova em `sla.vence_em`, não recebe o e-mail e não vê `prorrogacoes`. O prazo original e a contagem (`sla.vence_original_em` e `sla.prorrogacoes`) são só do time. A justificativa passa pelo mascaramento de segredos.

**Relatórios.** `situacaoPrazo` (`compartilhado/metricas.js`) separa o chamado resolvido em "original" (dentro do prazo do nível), "prorrogado" (resolvido depois do prazo original, dentro do prazo novo) e "vencido". O relatório `sla-atendentes` mostra as três colunas e as prorrogações feitas por cada pessoa.

**O assunto do e-mail ficou fixo.** Todo e-mail do chamado tem o assunto `Chamado #<número>: <assunto do chamado>`. O título de cada aviso (ex.: "Chamado #12 resolvido") passou para a primeira linha do corpo. Quem recebe vê um assunto só, e o programa de e-mail junta a conversa. Os e-mails do mesmo chamado para a mesma pessoa apontam para o primeiro (`Message-ID`, `In-Reply-To` e `References`, com `conversa_id`). Todos saem com `Auto-Submitted: auto-generated`.

**Resposta por e-mail.** O e-mail enviado ao cliente leva `Reply-To: chamado+<token>@<domínio de entrada>`. O provedor (Resend) recebe a resposta e chama `POST /webhooks/email`. A API confere, nesta ordem:

1. A **assinatura** do webhook (padrão Svix, `EMAIL_WEBHOOK_SEGREDO`, tolerância de 5 minutos).
2. O **token**. É um HMAC-SHA256 da conta e do chamado, com `TICKETS_SESSAO_SEGREDO`, em base32 minúsculo (26 caracteres, 130 bits). O servidor grava o token no chamado no primeiro envio, mas **refaz** o HMAC ao receber e compara: um valor gravado no banco por outro caminho não abre nada. Trocar o segredo invalida os endereços já enviados.
3. O **remetente**. Precisa ser cliente ativo da mesma empresa do chamado (não só quem abriu), e não pode ser o remetente do sistema nem do domínio de entrada. Se o servidor de quem envia reportou `dmarc` com falha, o e-mail é recusado: o token no endereço não basta, porque ele pode ter vazado numa conversa encaminhada.
4. Resposta automática (`Auto-Submitted`, `X-Autoreply`, `Precedence: bulk`), texto novo (sem citação e sem assinatura), limite de 20 e-mails por remetente em 10 minutos e anexos (as mesmas regras e limites dos anexos da tela; o que não passa não barra a resposta e o nome entra no trâmite).

O texto aceito vira mensagem pública do chamado (`origem: "email"`), com as mesmas regras da resposta pela tela: tira de "Aguardando cliente", retoma o SLA e avisa quem atende. Cada e-mail é gravado uma vez em `tickets.emails_recebidos` (sem o conteúdo bruto) e processado uma vez, mesmo que o provedor repita o aviso.

**Token inválido só vai para o log.** `emails_recebidos` exige `conta_id` (princípio 3), e um token desconhecido não aponta conta nenhuma. A API responde `200` com `{ "status": "recusado", "motivo": "token_invalido" }` e escreve `email_recusado token_invalido <id do e-mail>` no log do servidor. Não grava nada no banco e não avisa ninguém. O Operador não vê esse caso em `GET /emails-recebidos`.

**E-mail com falha devolve erro.** Se algo falhar no meio do processamento (provedor fora do ar ao ler o e-mail, Storage, banco), a API responde erro (`500 erro_interno`) para o provedor mandar de novo. A linha de `emails_recebidos` fica em `recebido` e o reenvio continua dali. O que tem destino definitivo (processado, recusado ou ignorado) responde `200`, para o provedor não repetir à toa.

**Chamado fechado não reabre.** Resposta por e-mail a um chamado Resolvido, dentro do prazo e se a conta permite reabertura, reabre o chamado (motivo "Resposta por e-mail"). Em chamado Fechado, ou Resolvido fora do prazo, ou com reabertura desligada, nada é gravado no chamado: a linha vira `ignorado` com motivo `chamado_fechado` e a pessoa recebe um e-mail automático com o link das telas para abrir outro chamado. Esse aviso sai no máximo uma vez a cada 24 horas para cada pessoa e chamado: uma resposta automática sem os cabeçalhos do padrão responderia a ele, e os dois lados não parariam.

**Recusados e ignorados ficam à vista do Operador.** `GET /emails-recebidos` (só o Operador e o token da conta) lista os últimos 30 dias de `recusado` e `ignorado`, com o motivo em palavras. Um e-mail recusado por remetente desconhecido ou não confirmado também notifica o responsável (ou a fila) com `email_recusado`. Os registros saem do banco depois de 90 dias (`pg_cron`), porque têm o e-mail de quem escreveu. A exportação e a anonimização de LGPD cobrem a tabela.

## Alternativas recusadas

- **Data esperada como prazo do SLA.** Misturaria o que o cliente deseja com o que a conta promete. O SLA da conta é por nível e por política (princípio 5), e o cliente pode pedir uma data impossível.
- **Editar a data esperada depois.** Daria um jeito de empurrar o prazo "esperado" sem rastro. Quem precisa de mais tempo usa a prorrogação, que tem justificativa e histórico.
- **Prorrogar só trocando `sla_vence_em`.** A pausa de "Aguardando cliente" recalcularia o prazo pela política e perderia a data nova. Por isso a prorrogação guarda os minutos úteis (`sla_prazo_min` e `sla_alerta_min`).
- **Zerar a contagem ao escalar ou reabrir.** Apagaria do relatório a informação de que o chamado já foi prorrogado. A contagem fica; o prazo é que recomeça.
- **Assunto com o título de cada aviso.** Era o assunto de antes ("Chamado #12 aberto: ..."). Quebrava a conversa em vários assuntos no programa de e-mail.
- **Token aleatório só no banco.** Quem tivesse acesso de escrita à tabela fabricaria um endereço válido. Com o HMAC refeito pelo servidor, o banco sozinho não basta.
- **Aceitar a resposta de qualquer pessoa com o token.** O endereço pode ser encaminhado. A conferência do remetente e do DMARC fecha essa porta.
- **Gravar o token inválido em `emails_recebidos`.** A tabela exige `conta_id`, e o token inválido não tem conta. Uma conta "lixo" quebraria o isolamento. Fica só o log.
- **Responder `200` mesmo com falha interna.** O e-mail do cliente se perderia sem aviso. Com erro, o provedor tenta de novo.
- **Reabrir o chamado fechado pela resposta de e-mail.** Chamado Fechado é encerrado (confirmado pelo cliente, ou pelo prazo). Quem quer retomar abre outro chamado.

## Consequências

- **Compatibilidade da API.** Todos os campos novos são acréscimos: `expectativa_cliente_em` no objeto chamado; `sla.vence_original_em` e `sla.prorrogacoes` só para o time; `prorrogacoes` no detalhe; `origem` em cada mensagem; `autor_cargos` e `responsavel.cargos` só para o time; `prorrogacao_visivel_cliente` em `GET` e `PUT /configuracoes`. Rotas novas: `POST /tickets/{id}/prorrogar`, `POST /webhooks/email` e `GET /emails-recebidos`. Nenhum código de erro novo. O **assunto dos e-mails mudou** para todos os tipos: quem filtra e-mail do sistema pelo assunto antigo precisa trocar a regra. Não há quebra de contrato de resposta.
- **Nova dependência externa.** A entrada de e-mail depende do Resend (webhook `email.received` e API de leitura de e-mails recebidos) e de um domínio com o MX apontado para ele. Fica desligada por padrão: sem `EMAIL_ENTRADA_PROVEDOR` e `EMAIL_ENTRADA_DOMINIO`, a rota responde `404` e os e-mails saem sem `Reply-To`.
- **O segredo de sessão passa a assinar também os endereços de e-mail.** Trocar `TICKETS_SESSAO_SEGREDO` derruba as sessões, invalida convites e agora também os endereços de resposta dos e-mails já enviados. Esse último efeito, no começo, vai parecer "a resposta sumiu" (cai em `token_invalido` no log).
- **Quem responde "obrigado" a um chamado Resolvido reabre o chamado.** Foi aceito: é a mesma regra da tela, e o prazo de reabertura da conta limita.
- **O e-mail de aviso de chamado fechado também leva `Reply-To`.** Responder a ele não gera outro aviso nas 24 horas seguintes; a resposta aparece em `GET /emails-recebidos` como `chamado_fechado`.
- **Retenção.** `emails_recebidos` guarda o e-mail de quem escreveu: 90 dias, apagado pelo `pg_cron` (`tickets-limpar-emails-recebidos`). `prazo_prorrogacoes` não tem retenção, porque faz parte do histórico do chamado.
- **O envio e a chegada de e-mail não têm conta na sessão.** As funções `tickets.definir_email_token` e `tickets.chamado_do_email_token` são `security definer` e são a única passagem. É uma exceção ao princípio 3 do `CLAUDE.md` (toda consulta filtrada por `conta_id`), **aprovada pelo usuário em 17/12/2026**: as duas só gravam ou leem o token de um chamado e devolvem a conta dele; daí em diante tudo roda com a conta na sessão. `emails_recebidos` e `prazo_prorrogacoes` têm `conta_id`, RLS e a política `isolamento_conta`.
- **A migration `20261218000100_tramites_prazos_email.sql` foi aplicada na homologação em 17/12/2026**, por ordem do usuário (`supabase db push`, sem erro). Os testes pgTAP e de API dela não rodaram na homologação. Código e testes (`tests/api/tramites.test.mjs`, `tests/unit/prazos.test.js`, `tests/unit/email-entrada.test.js`, `supabase/tests/database/11_tramites_prazos_email.test.sql`) estão escritos.
- A demonstração (`web/src/demo/apiDemo.js`) não implementa estas regras.
- As telas (Parte C) ainda não mostram nada disso. O sino ainda não tem texto próprio para `prazo_prorrogado` e `email_recusado` (mostra o código do tipo).

## Não confirmado

> A confirmar: a **política de reenvio do webhook** do Resend (quantas tentativas, em que intervalos e por quanto tempo) **não foi confirmada pela documentação**. O desenho presume que um erro `5xx` leva a nova tentativa e que `200` encerra; se a regra for outra, a garantia de "falha devolve erro para o provedor mandar de novo" muda.

> A confirmar: se o Resend **mantém o `Message-ID` próprio** enviado em `headers` (`<id@domínio>`) ou o troca pelo dele **não foi confirmado pela documentação**. A junção da conversa (`In-Reply-To` e `References`) depende disso: se ele trocar, a conversa continua agrupada pelo assunto fixo, mas a referência ao primeiro e-mail deixa de apontar para o `Message-ID` real.

> A confirmar: o formato de `authentication.dmarc` (e de `headers`) na resposta da API de e-mail recebido do Resend, que a API lê para recusar remetente falso, é o que o código supõe. Também não foi conferido na documentação do provedor. Sem esse campo, a conferência de DMARC não recusa nada, e sobram o token e o remetente.

## Alteração de 18/12/2026: nada reabre

Decisão `docs/decisoes/0027-nada-reabre-sem-prioridade-e-cliente-ve-so-os-seus.md`. A resposta por e-mail a um chamado Resolvido **não reabre mais**: como no Fechado, nada é gravado no chamado e a pessoa recebe o e-mail que manda abrir um novo contato. Valem a regra e o motivo `chamado_fechado` para os dois status. Saem a política `reabertura.permitida`, o prazo de reabertura e o erro `prazo_reabertura_expirado` na API. A regra de quem pode responder por e-mail passa a ser: quem abriu o chamado ou, se o time ou a API abriu em nome da empresa, qualquer cliente ativo dela. Escalar continua começando um prazo novo; reabrir não existe mais.
