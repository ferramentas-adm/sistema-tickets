# Prompt completo para o Claude Code: cargos, carteira e chamado em trâmites

Para usar: no Claude Code, na branch `rascunho/cadastro-interno`, peça "Leia e execute docs/prompts/cargos-e-tramites.md".

---

Você vai construir, em ordem, a mudança "cargos, carteira e chamado em trâmites" do ClivDesk. Leia o `CLAUDE.md` inteiro antes de começar e siga as regras dele: multiempresa com `conta_id` e RLS em todas as tabelas, API primeiro, nomes em português, nota interna nunca vai para o cliente e documentação obrigatória.

## Onde trabalhar

- Parta da branch `rascunho/cadastro-interno`, e não da `main`. Só essa branch tem as migrations que já estão no banco (`20261213000100_login_autonomo`, `20261214000100_cnpj`, `20261214000200_cadastro_interno` e `20261215000100_documentos`) e a API em Node + Express (`servidor/` e `compartilhado/`).
- Crie a branch `feature/cargos-e-tramites` a partir dela. Faça um commit por parte (A, B e C).
- **Referência visual aprovada:** `docs/designs/previas/chamado-tramites.html` (tela do chamado, já aprovada) e `docs/designs/previas/fluxograma-cargos-atendentes.html` (desenho do banco). Abra os dois antes de começar.
- O projeto Supabase de homologação é o `sistema-tickets` (ref `tacijmnykceoseapwojb`, schema `tickets`). **Não aplique nada nele.** Teste só no banco local (`supabase db reset`). Eu aprovo a aplicação na nuvem depois.
- **Regra fixa:** antes de mexer em qualquer tela de verdade (Parte C), gere **uma prévia em HTML com todas as telas novas** (estática ou `build:demo`, sem commit) e espere meu ok. A tela de trâmites já está aprovada: siga a prévia `chamado-tramites.html`.

## Objetivo

Cada colaborador cuida das suas empresas, recebendo os chamados certos. Quem decide tudo é o **Operador** (papel `Dono` no banco e na API, "Operador" nas telas):

1. Toda empresa assinante já nasce com **4 cargos fixos**: **Project Manager**, **Auditoria**, **TI** e **Analista de CRM**. Ninguém cria, renomeia nem apaga cargo pela API.
2. O Operador cria os assuntos (tabela `categorias`) e, na mesma tela, escolhe **o cargo que responde** aquele assunto. É um cargo por assunto.
3. Ao criar o acesso de um colaborador (convite de equipe), o Operador marca **um ou mais cargos**.
4. Na aba Clientes, o Operador escolhe **quais colaboradores atendem cada empresa cliente** (carteira). Pode ser mais de um por empresa.
5. Quando um chamado é aberto, ele vai para o colaborador certo: o assunto define o cargo, e a empresa define a carteira.

O papel de acesso (Dono, Gestor, Supervisor, Atendente e os personalizados) **continua como está**. Ele diz o que a pessoa pode ver e fazer. O cargo diz o que ela atende.

Além disso, o chamado passa a funcionar em **trâmites** (troca de e-mails, estilo Onvio), com a data que o cliente espera, a prorrogação de prazo com justificativa para pedidos longos e a resposta ao chamado direto pelo e-mail.

# Parte A: cargos e carteira (banco, API e testes)

### Migration

Crie `supabase/migrations/20261217000100_cargos_e_carteira.sql` com um comentário no topo explicando a mudança, no mesmo estilo das migrations anteriores.

1. **`tickets.cargos`**: `id` uuid, `conta_id`, `nome`, `descricao`, `ordem`, `ativo`, `criado_em` e `atualizado_em`. Únicos em `(conta_id, nome)` e `(conta_id, id)`. Gatilho de `atualizado_em`.
2. **Função `tickets.criar_cargos_padrao(p_conta uuid)`**, idempotente (`on conflict do nothing`), que cria os 4 cargos na ordem acima. Chame essa função no mesmo caminho que cria os papéis de uma conta nova (gatilho `contas_papeis_padrao` / `criar_papeis_padrao`) e rode para todas as contas que já existem.
3. **`tickets.categorias`**: acrescente `cargo_id uuid` **anulável**, com FK composta `(conta_id, cargo_id)` → `cargos (conta_id, id)`. Os assuntos que já existem ficam sem cargo até o Operador escolher. Não invente um mapeamento.
4. **`tickets.convite_cargos`**: `conta_id`, `convite_id`, `cargo_id` e `criado_em`. PK `(convite_id, cargo_id)` e FKs compostas para `convites_equipe` e `cargos`. Só convite de equipe (com `papel_id`) pode ter cargo; convite de cliente (com `empresa_cliente_id`) nunca. Garanta isso no banco com um gatilho.
5. **`tickets.usuario_cargos`**: `conta_id`, `usuario_id`, `cargo_id`, `atribuido_por_id` (anulável) e `criado_em`. PK `(usuario_id, cargo_id)`, FKs compostas e índice `(conta_id, cargo_id)`. Usuário com perfil `cliente` não pode ter cargo (gatilho).
6. **`tickets.carteira_clientes`**: `conta_id`, `empresa_cliente_id`, `usuario_id`, `atribuido_por_id` (anulável) e `criado_em`. PK `(empresa_cliente_id, usuario_id)`, FKs compostas e índice `(conta_id, usuario_id)`. Só colaborador ativo (perfil diferente de `cliente`).
7. **Limpeza automática:** quando um colaborador é desvinculado, desativado ou vira cliente, ele sai de `usuario_cargos` e de `carteira_clientes` na mesma transação. Faça como a função `limpar_colaborador_responsavel` já faz.
8. **Dado que já existe:** copie para `carteira_clientes` toda empresa que tenha `colaborador_responsavel_id` preenchido. A coluna continua existindo (Documentos usa).
9. **RLS** com a política `isolamento_conta` nas 4 tabelas novas. Grants para `tickets_api`:
   - `cargos`: só `select`.
   - `convite_cargos`, `usuario_cargos` e `carteira_clientes`: `select`, `insert` e `delete`.

### API (Express)

1. **Só o Operador** grava `categorias.cargo_id`, cargos de convite, cargos de usuário e carteira. Confira pelo nome do papel, como já é feito em `compartilhado/acesso.js`. Qualquer outro papel recebe 403. Para leitura, use as permissões atuais.
2. **`GET /cargos`**: lista os cargos ativos da conta.
3. **Assuntos:** o CRUD de categorias aceita e devolve `cargo_id`. Um cargo de outra conta devolve 404 ou 400, sem revelar que existe.
4. **Convite de equipe:** aceita `cargo_ids` (lista, mínimo 1). Ao aceitar o convite (`aceitarConvite` em `servidor/rotas/acesso.js`), copie `convite_cargos` para `usuario_cargos` na mesma transação. A listagem de convites e de equipe passa a mostrar os cargos.
5. **`PUT /equipe/:id/cargos`** (Operador): troca a lista de cargos do colaborador.
6. **Carteira:** `GET` e `PUT /empresas-clientes/:id/atendentes` (Operador para gravar). Recusa cliente, inativo e usuário de outra conta.
7. **Distribuição** (`compartilhado/distribuicao.js` e `servidor/distribuicao.js`). Quando o chamado é aberto ou muda de assunto, monte os candidatos nesta ordem:
   1. colaboradores com o cargo do assunto **e** na carteira da empresa do chamado;
   2. se não houver ninguém, qualquer colaborador com o cargo do assunto;
   3. se ainda não houver ninguém, ou se o assunto não tiver cargo, a fila do nível, como hoje.

   Dentro do grupo escolhido continuam valendo o modo (rodízio ou "menos ocupado"), o "somente online" e o limite por pessoa. Registre em `ticket_eventos` qual regra escolheu o responsável. A regra pura fica em `compartilhado/` para a demo usar a mesma.
8. O SLA não muda. Escalação de nível continua como hoje.

### Testes

- **pgTAP** em `supabase/tests/database/10_cargos_e_carteira.test.sql`:
  - conta nova nasce com os 4 cargos;
  - `tickets_api` não consegue inserir, alterar nem apagar cargo;
  - convite de cliente com cargo é recusado;
  - cliente não pode ter cargo nem estar em carteira;
  - desvincular o colaborador limpa cargos e carteira;
  - isolamento entre contas nas 4 tabelas.
- **Unitários** da regra de distribuição: os 3 níveis de reserva, assunto sem cargo, carteira sem ninguém do cargo, pessoa com 2 cargos e "somente online".
- **API** (`tests/api/`): 403 para quem não é Operador, convite com cargos seguido de aceite gerando `usuario_cargos`, PUT da carteira e um chamado novo caindo na pessoa certa.
- Rode tudo e mostre o resultado. Não desative nem pule teste.

# Parte B: trâmites, prazos e e-mail (banco, API e testes)

Crie `supabase/migrations/20261218000100_tramites_prazos_email.sql`, com um comentário no topo. O e-mail sai hoje por `servidor/rotas/emails.js` (provedor `resend`, `mailpit` ou `desligado`) e pela fila `tickets.email_envios`.

### Data que o cliente espera

- **Banco:** `tickets.tickets` ganha `expectativa_cliente_em date` (anulável).
- **Abertura:** campo opcional "Para quando você precisa?". Aceita só datas a partir de hoje (fuso da conta) e no máximo 1 ano à frente.
- **Uso:** a data **não muda o SLA**. Ela aparece para a equipe no cabeçalho ("Cliente espera até 20/12"), na fila (coluna opcional e filtro) e em vermelho quando já passou e o chamado está aberto. O cliente vê a data que pediu.
- **Edição:** o cliente não edita depois de aberto, só por trâmite.
- **API:** `POST /tickets` aceita `expectativa_cliente_em`, e `GET /tickets` e o detalhe devolvem o campo.

### Prorrogação de prazo para pedidos longos

Quando o pedido vai demorar mais que o prazo, o responsável informa **uma nova data de entrega** e uma **justificativa obrigatória**.

- **Quem pode:** o responsável pelo chamado ou o Operador (papel `Dono`). Qualquer outro recebe 403.
- **Quando pode:** só com o chamado em Novo, Em atendimento ou Aguardando cliente.
- **Regras:**
  - a nova data e hora precisa ser depois do prazo atual e no futuro;
  - a justificativa tem de 15 a 1.000 caracteres e passa pela proteção de credenciais (`compartilhado/mascarar.js`).
- **Banco:**
  - `tickets.tickets` ganha `sla_vence_original_em timestamptz` (preenchida uma vez, na primeira prorrogação) e `prorrogacoes_qtd int not null default 0`;
  - tabela nova `tickets.prazo_prorrogacoes`: `id`, `conta_id`, `ticket_id`, `autor_id`, `vence_antes_em`, `vence_depois_em`, `justificativa` e `criado_em`. Só inserção, nunca edição nem exclusão. RLS `isolamento_conta` e FKs compostas;
  - novo tipo `prazo_prorrogado` em `ticket_eventos`.
- **Efeito:**
  - `sla_vence_em` passa a ser a nova data;
  - os alertas de SLA (`sla_alerta_enviado` e `sla_vencido`) são recalculados para a nova data, sem alerta duplicado (o job continua idempotente);
  - pausa em "Aguardando cliente" continua valendo em cima da nova data.
- **Cliente:** vê no próprio trâmite uma linha "Prazo de entrega alterado para 23/12, 18h. Motivo: ..." e recebe e-mail. **Decisão que assumi:** a justificativa é visível ao cliente, como no Onvio. Deixe isso como configuração por conta (`configuracoes_conta.prorrogacao_visivel_cliente`, padrão `true`).
- **Relatórios:** o SLA continua sendo medido também contra o prazo original. Mostre "cumprido no prazo original", "cumprido após prorrogação" e "vencido", e a quantidade de prorrogações por atendente.
- **API:** `POST /tickets/:id/prorrogar { vence_em, justificativa }`, que responde 409 em status fechado e 400 em data inválida. O detalhe do chamado lista as prorrogações.
- **Tela:** botão "Prorrogar prazo" nas ações da equipe, que abre um painel no próprio cabeçalho (sem modal) com data, hora e justificativa.

### Responder o chamado pelo e-mail

O cliente responde o e-mail de aviso do ClivDesk e a resposta vira um trâmite. **Isso precisa ser à prova de duplicidade, de perda e de vazamento.**

- **Provedor:** Resend Inbound (webhook `email.received`). Valide a assinatura do webhook com o segredo em variável de ambiente (`EMAIL_WEBHOOK_SEGREDO`) e recuse sem assinatura válida. Sem o provedor configurado, a função fica desligada.
- **Endereço de resposta:** todo e-mail de chamado sai com `Reply-To: chamado+<token>@<dominio de entrada>`, em que `<token>` é um HMAC curto de `(conta_id, ticket_id)` com o segredo do servidor. Nunca use o id puro.
- **Encadeamento:** o e-mail que sai leva `Message-ID` próprio, e todos os e-mails do mesmo chamado levam `In-Reply-To` e `References` do primeiro, para ficarem na mesma conversa no Gmail e no Outlook.
- **Tabela nova `tickets.emails_recebidos`:**
  - colunas: `id`, `conta_id`, `ticket_id` (anulável), `provedor_id`, `message_id`, `de`, `assunto`, `status` (`recebido`, `processado`, `ignorado` ou `recusado`), `motivo`, `mensagem_id` (o trâmite criado), `recebido_em` e `processado_em`;
  - índices únicos em `(provedor_id)` e em `(conta_id, message_id)`: **o mesmo e-mail nunca vira dois trâmites**, mesmo que o webhook chegue duas vezes ou fora de ordem;
  - o corpo bruto não fica guardado depois de processado (LGPD); fica só o trâmite.
- **Processamento,** numa transação, com o mesmo resultado se rodar duas vezes:
  1. confere o token e acha conta e chamado (token inválido: `recusado`);
  2. o remetente precisa ser o solicitante ou um usuário cliente ativo da mesma empresa cliente; senão, `recusado`, com aviso ao responsável e sem criar trâmite;
  3. ignora resposta automática (`Auto-Submitted`, `X-Autoreply`, `Precedence: bulk`) e o próprio remetente do ClivDesk, para evitar loop;
  4. tira o texto citado e a assinatura (linhas com `>`, "Em ... escreveu:", "On ... wrote:" e `--`); se sobrar texto vazio, `ignorado`;
  5. aplica a proteção de credenciais e os limites de anexo da conta (tipos permitidos, tamanho e no máximo 10), e salva os anexos no Storage privado;
  6. cria o trâmite público com `origem = 'email'` e aplica as mesmas regras de uma resposta pela tela: Aguardando cliente volta para Em atendimento, notifica o responsável, etc.;
  7. chamado Resolvido dentro do prazo de reabertura: reabre com o motivo "Resposta por e-mail". Chamado Fechado: não reabre; responde ao cliente com um e-mail automático e o link para abrir um novo chamado.
- **Limite:** no máximo 20 e-mails por remetente a cada 10 minutos; o excedente fica `ignorado`.
- **Painel do Operador:** lista simples dos e-mails `recusado` e `ignorado` dos últimos 30 dias, com o motivo, para conferência.

### Testes

- **pgTAP:**
  - prorrogação só insere, nunca edita;
  - `emails_recebidos` não aceita o mesmo `provedor_id` duas vezes;
  - isolamento entre contas nas tabelas novas;
  - `expectativa_cliente_em` não aceita data passada na abertura.
- **Unitários:**
  - corte de texto citado (Gmail, Outlook e Apple Mail, em português e em inglês);
  - token HMAC (válido, adulterado e de outra conta);
  - detecção de resposta automática;
  - recálculo de alerta após prorrogação.
- **API:**
  - webhook duplicado gera 1 trâmite só;
  - remetente estranho é recusado;
  - resposta em Aguardando cliente volta para Em atendimento;
  - prorrogar como não responsável dá 403;
  - prorrogar chamado fechado dá 409;
  - o cliente nunca recebe nota interna por e-mail nem pela API.
- Rode tudo e mostre o resultado. Não desative nem pule teste.

# Parte C: telas (só depois da minha aprovação da prévia)

Monte uma prévia em HTML com todas estas telas, me mostre e espere meu ok:

1. **Assuntos:** campo "Cargo que responde" no formulário de criar e editar assunto.
2. **Equipe → Criar acesso:** caixas para marcar os cargos, além do papel. Na lista da equipe, uma coluna "Cargos".
3. **Aba Clientes → ficha da empresa:** seção "Atendentes" para o Operador escolher os colaboradores.

4. **Chamado em trâmites:** siga a prévia já aprovada (`docs/designs/previas/chamado-tramites.html`), com estas regras:

   Cada mensagem pública é um trâmite (já existe em `ticket_mensagens`).

- **Cabeçalho:**
  - número e assunto;
  - na mesma linha discreta: status, cargo, empresa, solicitante, responsável e prazo (para o cliente, "Previsão de retorno até sexta, 13h");
  - **sem card escuro de prazo** e sem coluna lateral; as ações da equipe (Transferir, Escalar, Resolver) ficam ao lado do título.
- **Caixa "Novo trâmite" no alto,** fechada numa linha só ("Responder a Fulano..."), que abre ao clicar. Para a equipe, ela tem as opções "Resposta ao cliente" e "Nota interna" (fundo amarelo e aviso "Só a equipe vê esta nota"), Anexar, Resposta padrão, "Aguardar resposta do cliente" e Enviar.
- **Lista de trâmites em largura total,** a mais recente em cima, com a ordem alternável. Cada trâmite mostra avatar, nome, etiqueta do cargo (equipe), "Para ...", data e hora, texto (até 75 caracteres por linha) e anexos. Os trâmites são separados por linhas finas, e não por cards com sombra.
- **Nota interna:** bloco com fundo amarelo e borda inteira. Nunca aparece na visão do cliente nem na API do cliente.
- **Mudanças de status, distribuição e prorrogação:** aparecem como linhas pequenas com ícone dentro do trâmite em que aconteceram.
- **Abertura:** o trâmite 1 mostra **Assunto** e **Objeto** (o resumo que o cliente escreveu) e, abaixo, a descrição.

5. **Abrir chamado:** campos Assunto, Objeto e descrição, mais "Para quando você precisa?" (opcional). Nas telas, **Assunto** é a categoria (`categoria_id`) e **Objeto** é o campo de texto que hoje se chama `assunto` na tabela `tickets`. Não crie coluna nova para isso; só mude os rótulos.
6. **Prorrogar prazo:** painel no cabeçalho do chamado com data, hora e justificativa.
7. **Painel do Operador:** lista dos e-mails recusados e ignorados.

Em todas as telas, siga o design system (`docs/designs/clivdesk-design-system.md`): ícones só do `lucide-react`, sem emoji e textos em português do Brasil.

# Parte D: documentação e entrega

- Antes de cada commit, chame o subagente `documentador`. Ele deve atualizar `docs/modelo-de-dados.md`, `docs/permissoes.md`, `docs/api.md`, `docs/sla.md` (prorrogação e prazo original), `docs/telas.md`, `docs/funcionalidades.md` e o `CHANGELOG.md`.
- Registre em `docs/decisoes/` (próximos números) duas decisões:
  1. cargos fixos, assunto com um cargo, colaborador com vários cargos, carteira definida pelo Operador e a ordem da distribuição;
  2. trâmites, data esperada pelo cliente, prorrogação com justificativa e resposta por e-mail.
- Inclua o fluxograma em Mermaid (como é hoje e como fica) em `docs/designs/cargos-e-carteira.md`.
- Variáveis novas só no `servidor/.env.example`, sem valores reais. Não commite `.env`, tokens nem chaves.
- Rode todos os testes no fim e mostre o resultado. Não desative nem pule teste.
- Abra um PR de `feature/cargos-e-tramites` para `rascunho/cadastro-interno`. Na descrição, liste o que foi feito e o que ficou para depois (por exemplo, abrir chamado novo por e-mail, sem resposta). Não aplique as migrations na nuvem.
