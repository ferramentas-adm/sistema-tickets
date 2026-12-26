# Modelo de dados

Banco: PostgreSQL (Supabase), schema `tickets`. Migrations em `supabase/migrations/` (de `20261130000100` a `20261230000100`).

> A migration `20261230000100_encerrar_sessoes.sql` (26/12/2026) acrescenta `sessoes_desde` e `sessoes_encerradas` a `usuarios` e `gestores_produto` e cria as funções `encerrar_sessao`, `encerrar_sessoes_da_identidade` e `sessoes_do_gestor`. Nenhuma tabela nova. **Ainda não aplicada** na homologação nem na produção. Teste pgTAP: `supabase/tests/database/20_encerrar_sessoes.test.sql`.

> A migration `20261228000100_convite_devolvido.sql` (23/12/2026) acrescenta `email_devolvido_em` e `email_devolvido_motivo` a `convites_equipe` e cria a função `registrar_convite_devolvido`. Aplicada na homologação (conferido) e no clivdesk-producao (informado pelo usuário em 23/12/2026).

> As migrations `20261227000100_prioridade_critica.sql` e `20261227000200_abertura_por_email_e_helum.sql` (decisão `docs/decisoes/0028-abertura-de-chamado-por-email-e-helum.md`, pedido do usuário em 20/12/2026) acrescentam a prioridade `critica` ao enum `prioridade_ticket` (sozinha na primeira, porque o Postgres não deixa usar valor novo de enum na transação que o cria), a tabela `enderecos_abertura`, colunas de prioridade em `categorias`, de cliente top em `empresas_clientes` e `configuracoes_conta`, de e-mail de origem em `tickets` e de mensagem, conversa e aviso em `email_envios`, seis funções e dois jobs do `pg_cron`. Detalhes em `docs/modelo-de-dados/chamados.md`, `contas-e-configuracao.md` e `funcoes-e-storage.md`. **Aplicadas na homologação em 21/12/2026** (`supabase db push`), por ordem do usuário. `enderecos_abertura` tem `conta_id`, RLS e `isolamento_conta`; nenhuma tabela sem `conta_id`.

> A migration `20261224000100_aba_clientes.sql` (decisão `docs/decisoes/0026-aba-clientes-e-uma-pm-por-empresa.md`, pedido do usuário em 18/12/2026) acrescenta 12 colunas de "informações do time" em `empresas_clientes` (produto, função contratada, datas do contrato, WhatsApp comercial, link do grupo, canal e horário preferidos, cadência de contato, próxima reunião, anotações internas e `boas_vindas_enviadas_em`), cria as tabelas `empresas_eventos` e `empresas_checklist` (as duas com `conta_id`, RLS e `isolamento_conta`) e a coluna `notificacoes.texto`. Veja "Contas, empresas e usuários". **Não foi aplicada na homologação**: espera ordem do usuário. Teste pgTAP: `supabase/tests/database/15_aba_clientes.test.sql`. Nenhuma tabela sem `conta_id`.

> A migration `20261223000100_cnpj_no_aceite.sql` (decisão `docs/decisoes/0025-cnpj-no-aceite-do-cliente.md`, pedido do usuário em 18/12/2026) deixa o convite de cliente existir sem empresa e a empresa nascer no aceite. Acrescenta `convites_equipe.tipo`, `empresas_clientes.convite_aceito_em` e `ficha_vista_em`, `usuarios.telefone` e `cargo_na_empresa`, dois gatilhos e recria `convite_por_hash`. Nenhuma tabela nova, então nenhuma tabela sem `conta_id`. **Não foi aplicada na homologação**: espera ordem do usuário. Teste pgTAP: `supabase/tests/database/14_cnpj_no_aceite.test.sql`.

> A migration `20261222000100_contatos.sql` (decisões 0021 e 0023; desenho em `docs/designs/contatos-atendimento.md`) cria `assuntos_contato`, `contato_contadores`, `contatos`, `contato_tramites` e `contato_anexos`, a coluna `notificacoes.contato_id`, as funções de entrega na PM e de quem responde, os gatilhos que conferem isso no banco e o bucket privado `contatos-anexos`. Veja a seção "Contatos". **Foi aplicada na homologação em 18/12/2026**, por ordem do usuário. Produção não existe.

> A migration `20261221000100_operador_e_colaborador.sql` (decisão `docs/decisoes/0022-so-operador-e-colaborador.md`, pedido do usuário em 18/12/2026) deixa só dois papéis em `papeis`: Dono (Operador) e Atendente (Colaborador). Recria `criar_papeis_padrao` (conta nova nasce com os dois) e o gatilho `usuarios_papel_padrao` (agora também em `update`, e o perfil sai do papel), passa quem tinha Gestor, Supervisor ou papel criado pela conta para Atendente (os cargos ficam), revoga os convites pendentes desses papéis e aponta os encerrados para o Atendente, apaga os papéis que sobraram, tira as chaves `admin.*` do Atendente e cria as constraints `papeis_operador_ou_colaborador` e `papeis_gestao_so_do_operador`. Tira `insert` e `delete` de `papeis` do papel `tickets_api`. Foi aplicada na homologação em 18/12/2026, por ordem do usuário. Não existe produção. Nenhuma tabela nova, nenhuma sem `conta_id`.

> A migration `20261219000100_quem_responde.sql` (decisão `docs/decisoes/0021-quem-responde-contatos-e-chamados.md`) acrescenta `atende_contatos` e `atende_chamados` em `cargos`, o cargo Responsável (renomeado Encarregado pela migration `20261220000100`), a função `responde_chamados` e três gatilhos que só deixam responder chamados (e ser o responsável por um) quem tem cargo de chamados. Veja "Cargos e carteira de clientes". **Foi aplicada na homologação em 17/12/2026**, por ordem do usuário (`supabase db push`, sem erro; todas as contas ficaram com os 5 cargos). O teste pgTAP `12_quem_responde.test.sql` planeja 14 testes e **não rodou na homologação**. > A confirmar: o resultado da execução; este documento não registra nenhuma rodada.

> A migration `20261220000100_encarregado.sql` (17/12/2026, decisões 0019 e 0021) só muda **dados** de `cargos`, sem coluna, tabela nem índice novo: renomeia o cargo "Responsável" para "Encarregado" (`update … where nome = 'Responsável'`), põe `atende_chamados` falso na Auditoria e recria `tickets.criar_cargos_padrao` com os valores novos. Os gatilhos de `20261219000100` não mudaram: conferem o cargo só na troca do responsável e na resposta pública, então o chamado que já está com alguém da Auditoria continua com ela até alguém transferir. **Foi aplicada na homologação em 17/12/2026**, por ordem do usuário. Os testes `10_cargos_e_carteira`, `11_tramites_prazos_email` e `12_quem_responde` foram ajustados para o nome novo. > A confirmar: o resultado deles, que este documento não registra.

> A migration `20261218000100_tramites_prazos_email.sql` (decisão `docs/decisoes/0020-tramites-prazos-e-resposta-por-email.md`) acrescenta a data esperada pelo cliente, a prorrogação do prazo e a resposta por e-mail: colunas novas em `tickets`, `ticket_mensagens`, `email_envios` e `configuracoes_conta`; tabelas `prazo_prorrogacoes` e `emails_recebidos`; o valor `prazo_prorrogado` em `tipo_evento`; e o job `tickets-limpar-emails-recebidos`. **Foi aplicada na homologação em 17/12/2026**, por ordem do usuário (`supabase db push`, sem erro). O teste pgTAP `11_tramites_prazos_email.test.sql` planeja 36 testes e **não rodou na homologação**. Em 17/12/2026 a função `sla_prorrogar` mudou: prorrogar depois do vencimento mantém `sla_vencido` verdadeiro (veja `docs/sla.md`). > A confirmar: o resultado da execução; este documento não registra nenhuma rodada.

> A migration `20261217000100_cargos_e_carteira.sql` (cargos, carteira de clientes e chamado sem categoria; decisão `docs/decisoes/0019-cargos-carteira-e-pm.md`) cria `cargos`, `convite_cargos`, `usuario_cargos` e `carteira_clientes` e tira o `not null` de `tickets.categoria_id`. **Foi aplicada na homologação em 17/12/2026**, por ordem do usuário (`supabase db push`, sem erro; todas as contas ficaram com os 5 cargos). Os testes pgTAP não rodaram lá. Antes disso foi aplicada só em um banco local de teste (Postgres 17 nativo, sem Docker), onde o teste pgTAP `10_cargos_e_carteira.test.sql` (25 testes) passou. No total, pgTAP 163 ok em 10 arquivos.

> A migration `20261213000100_login_autonomo.sql` (colunas novas em `contas` e `usuarios`, tabelas `convites_equipe` e `codigos_clientes`, papel Dono e cinco funções de login) foi aplicada na homologação e no Supabase local em 13/12/2026, e o teste pgTAP `07_login_autonomo.test.sql` passa nos dois. Decisão em `docs/decisoes/0003-schema-tickets-e-rls.md`.

> A migration `20261214000100_cnpj.sql` (cadastro com CNPJ) está aplicada no Supabase local e na homologação na nuvem (`tacijmnykceoseapwojb`), desde 13/12/2026. O nome do arquivo tem a data 14/12, mas ela foi escrita em 13/12/2026.

> A migration `20261214000200_cadastro_interno.sql` (decisão `docs/decisoes/0018-cadastro-interno-sem-administrador.md`) cria `gestores_produto`, generaliza `convites_equipe`, tira o papel Administrador e remove `criar_conta_autonoma` e `codigo_cliente_por_hash`. Está aplicada e testada (pgTAP 111/111) no Supabase local. Aplicada na homologação em 13/12/2026.

> A migration `20261215000100_documentos.sql` (Meus documentos, fase 1; desenho em `docs/designs/meus-documentos.md`) cria `pastas_modelo`, `pastas_documentos`, `documentos` e `documentos_eventos`, a coluna `empresas_clientes.colaborador_responsavel_id`, o bucket `documentos-clientes` e as chaves `documentos.ver` e `documentos.gerenciar`. Foi aplicada na homologação em 14/12/2026, por ordem do usuário. O teste pgTAP `09_documentos.test.sql` (27 testes) passou na homologação (138/138 no total). Ainda não foi rodada no Supabase local (Docker).

> A migration `20261226000100_documentos_no_banco.sql` cria `documentos_arquivos` (conteúdo dos documentos, comprimido; só `criado_em`, chave `(conta_id, documento_id)`) e torna `documentos.chave_storage` opcional. Aplicada na homologação (conferido em 22/12/2026).

## Onde está cada assunto

| Arquivo | Seções |
| --- | --- |
| [modelo-de-dados/contas-e-configuracao.md](modelo-de-dados/contas-e-configuracao.md) | Contas, empresas e usuários (inclui as informações do time, o histórico da aba Clientes e o cliente top do Helum); Configuração por conta (inclui as prioridades da categoria) |
| [modelo-de-dados/chamados.md](modelo-de-dados/chamados.md) | Chamados (inclui os endereços de abertura por e-mail) |
| [modelo-de-dados/equipe-cargos-e-convites.md](modelo-de-dados/equipe-cargos-e-convites.md) | Papéis, atendimento e avaliações (fase 1 do sistema completo); Login autônomo (convites e códigos de cliente); Cargos e carteira de clientes |
| [modelo-de-dados/cnpj-e-documentos.md](modelo-de-dados/cnpj-e-documentos.md) | CNPJ (cache global e rotina de preenchimento); Meus documentos |
| [modelo-de-dados/contatos.md](modelo-de-dados/contatos.md) | Contatos |
| [modelo-de-dados/chat-faq-e-relatorios.md](modelo-de-dados/chat-faq-e-relatorios.md) | Chat e chatbots (fase 2 do sistema completo); Relatórios (fase 3 do sistema completo); Base de conhecimento (FAQ) por produto |
| [modelo-de-dados/funcoes-e-storage.md](modelo-de-dados/funcoes-e-storage.md) | Funções de apoio à API; Storage |

## Regras gerais

- Toda tabela tem `conta_id`, exceto `contas`, que é a própria conta, `cnpj_consultas` (cache global de CNPJ, exceção aprovada em 13/12/2026; veja a seção "CNPJ" e a decisão `docs/decisoes/0017-cache-global-de-cnpj-sem-conta-id.md`) e `gestores_produto` (quem usa o painel da plataforma, segunda exceção aprovada em 13/12/2026; veja "Login autônomo" e a decisão `docs/decisoes/0018-cadastro-interno-sem-administrador.md`). Em `configuracoes_conta` e `ticket_contadores`, `conta_id` é a chave primária.
- Chave primária `id` do tipo `uuid` (`gen_random_uuid()`), salvo onde indicado.
- Datas em `timestamptz` (UTC). Fuso padrão `America/Sao_Paulo`.
- Todas as tabelas têm `criado_em` e `atualizado_em` (gatilho `definir_atualizado_em`), exceto `ticket_eventos`, `pausas`, `avaliacoes`, `log_acessos`, `relatorios_personalizados` e `prazo_prorrogacoes`, que são registros e não têm `atualizado_em`. `emails_recebidos` também não tem `atualizado_em` e usa `recebido_em` no lugar de `criado_em`. As tabelas de Meus documentos (`pastas_modelo`, `pastas_documentos`, `documentos` e `documentos_eventos`) também não têm `atualizado_em`, e `documentos_eventos` tem `id` `bigint` e não tem `unique (conta_id, id)` (`pausas` nem tem `criado_em`: usa `inicio` e `fim`). As tabelas de ligação `empresa_produtos` e `artigo_produtos` também não têm `atualizado_em`, nem `id` próprio: a chave primária é o par de ids (`artigo_produtos` não tem `criado_em`). O mesmo vale para `convite_cargos`, `usuario_cargos` e `carteira_clientes` (com `criado_em`). `contato_tramites` e `contato_anexos` também não têm `atualizado_em` (a mensagem não muda) e não têm `unique (conta_id, id)`: `contato_tramites` tem `unique (conta_id, contato_id, id)`, alvo da FK dos arquivos. `contato_contadores` tem só `conta_id` como chave, como `ticket_contadores`. `empresas_eventos` (tem `id`) e `empresas_checklist` (chave `(empresa_cliente_id, item)`, sem `id`) também não têm `atualizado_em` nem `unique (conta_id, id)`.
- Cada tabela com `conta_id` tem `unique (conta_id, id)`. Ele serve de alvo para chaves estrangeiras compostas `(conta_id, x_id)`. Assim o banco recusa referência a registro de outra conta (erro `23503`).
- Índices únicos sempre incluem `conta_id`.
- Row Level Security (RLS) ativa em todas as tabelas, com a política `isolamento_conta`. Veja `docs/arquitetura.md`.
- Chamados nunca são apagados: o papel da API não tem `DELETE` em `tickets`, `ticket_mensagens` e `ticket_anexos`.

## Tipos (enums)

| Tipo | Valores |
| --- | --- |
| nivel_suporte | N1, N2, N3 (para o usuário: Básico, Intermediário e Avançado; veja `docs/arquitetura.md`) |
| status_ticket | novo, em_atendimento, aguardando_cliente, resolvido, fechado |
| prioridade_ticket | baixa, normal, alta, urgente, critica (nesta ordem; `critica` entrou na migration `20261227000100`) |
| perfil_usuario | cliente, atendente, gestor |
| tipo_mensagem | publica, nota_interna, sistema |
| origem_ticket | tela, api, email, chat |
| tipo_evento | criado, status, nivel, responsavel, prioridade, sla_recalculado, sla_alerta, sla_vencido, reaberto, mensagem, prazo_prorrogado |

> `reaberto` não é mais gravado desde 18/12/2026 (nada reabre, decisão 0027); o valor fica no tipo por causa dos eventos antigos.

## Pendentes de fases futuras

Fase 2: webhooks e webhook_entregas. Ainda não existem no banco. A tabela `avaliacoes` já existe (fase 1 do sistema completo).

Sistema completo (decisão 0009), ainda sem tabelas: tokens de API com escopos e e-mails recebidos. Os artigos ganharam tabelas (veja "Base de conhecimento (FAQ) por produto"). Relatórios personalizados ganharam tabela na fase 3.
