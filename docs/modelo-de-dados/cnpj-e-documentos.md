# Modelo de dados: CNPJ e Meus documentos

Parte de `docs/modelo-de-dados.md` (índice e convenções gerais).

## CNPJ (cache global e rotina de preenchimento)

Migration `20261214000100_cnpj.sql`. Desenho em `docs/designs/cadastro-cnpj.md`; decisão em `docs/decisoes/0017-cache-global-de-cnpj-sem-conta-id.md`. As colunas novas de `contas`, `empresas_clientes`, `usuarios`, `configuracoes_conta` e `notificacoes` estão nas tabelas acima. Teste pgTAP: `supabase/tests/database/08_cnpj.test.sql` (14 testes).

> Aplicada no Supabase local e na homologação na nuvem em 13/12/2026 (`npm run test:db:nuvem` passou, com `08_cnpj.test.sql` 14 ok).

### cnpj_consultas

Cache global das consultas à Receita. Guarda só dado público, e só os campos da lista fixa (`compartilhado/cnpj.js`, `camposDaReceita`). Nunca guarda o quadro de sócios, nem quem consultou.

> Atenção: tabela sem conta_id. É de propósito (exceção ao princípio multiempresa, aprovada pelo dono do produto em 13/12/2026): a consulta é compartilhada entre as contas para não repetir chamadas ao provedor.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| cnpj | text | PK. Normalizado (check `^[0-9A-Z]{12}[0-9]{2}$`) |
| dados | jsonb | Obrigatório. Só os campos da lista fixa, já com a regra de MEI e empresário individual aplicada |
| fonte | text | Obrigatório. Quem respondeu: `brasilapi` ou `falso` (testes) |
| consultado_em | timestamptz | Padrão `now()`. O cache vale por 30 dias; depois a API consulta de novo |

- RLS ligada, **sem nenhuma política e sem nenhum grant** para `tickets_api`: a API não lê nem grava direto (`42501`). O acesso é só pelas funções `security definer` abaixo.
- Não tem `criado_em`, `atualizado_em` nem `unique (conta_id, id)`.

### Funções do CNPJ

Todas `security definer`, com `search_path` vazio e `revoke` de `public`.

| Função | Quem executa | O que faz |
| --- | --- | --- |
| `tickets.cnpj_cache_ler(p_cnpj)` | `tickets_api` | Devolve `dados`, `fonte` e `consultado_em` do CNPJ, ou nada |
| `tickets.cnpj_cache_gravar(p_cnpj, p_dados, p_fonte)` | `tickets_api` | Grava ou substitui a consulta (`on conflict` atualiza) |
| `tickets.cnpj_cache_limpar()` | Só o dono (`pg_cron`). A API não executa | LGPD: apaga a consulta com mais de 30 dias cujo CNPJ **não** está em nenhuma conta nem empresa cliente. Devolve quantas apagou |
| `tickets.cnpj_pendentes(p_limite)` | `tickets_api` | Contas ativas e empresas clientes ativas (de contas ativas) com CNPJ e `dados_receita_em` nulo, de todas as contas. Devolve `tipo`, `conta_id`, `id`, `cnpj` e `cnpj_origem`. Limite de 1 a 500 (padrão 50) |
| `tickets.cnpj_aplicar(p_tipo, p_id, p_cnpj, p_dados)` | `tickets_api` | Grava os campos da Receita numa conta (`p_tipo = 'conta'`, e `nicho` se estiver vazio) ou empresa cliente (`'empresa'`), **só se o CNPJ da linha ainda é `p_cnpj`**. Devolve se gravou. Tipo diferente dá `22023` |

Job do `pg_cron`: `tickets-limpar-cache-cnpj`, todo dia às 04:17 (`17 4 * * *`), chama `tickets.cnpj_cache_limpar()`.

> Atenção: `cnpj_pendentes` e `cnpj_aplicar` rodam como dono, leem e gravam linhas de várias contas e não filtram por `conta_id`. É exceção deliberada, como as funções do login. Quem chama (`servidor/rotas/cnpj.js`) só passa o que acabou de sair de `cnpj_pendentes` e da consulta à Receita.

## Meus documentos

Migration `20261215000100_documentos.sql`. Desenho em `docs/designs/meus-documentos.md` (fase 1; as colunas `drive_id` ficam nulas até a fase 2, que não foi construída). Teste pgTAP: `supabase/tests/database/09_documentos.test.sql` (27 testes). Todas as tabelas abaixo têm `conta_id`, RLS ligada e a política `isolamento_conta` (comparando com `tickets.conta_atual()`), como as demais. Rotas em `docs/api.md` (seção "Meus documentos").

### pastas_modelo

Modelo de pastas da conta, feito pelo Operador (papel `Dono`). Vale para todas as empresas clientes e é "materializado" em `pastas_documentos`.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id | uuid | FK `contas` |
| pai_id | uuid | FK composta `(conta_id, pai_id)` para `pastas_modelo`. Nulo = raiz |
| nome | text | De 1 a 120 caracteres (sem contar espaços das pontas) |
| ordem | integer | Padrão 0. Ordem entre as irmãs; as pastas reais herdam essa ordem |
| criado_em | timestamptz | |
| arquivada_em | timestamptz | Arquivar tira a pasta (e as subpastas) do modelo. Não há desarquivar na fase 1 |

Únicos: `(conta_id, id)` e o índice `pastas_modelo_nome_unico`: nome único entre irmãs ativas, sem diferenciar maiúsculas (`lower(nome)`). Índice: `pastas_modelo_pai_idx (conta_id, pai_id)`. Permissões de `tickets_api`: `select`, `insert` e `update` (sem `delete`: a pasta é arquivada, nunca apagada). Esta tabela não tem `atualizado_em`.

### pastas_documentos

As pastas reais de cada empresa cliente: as que vêm do modelo (`modelo_id` preenchido) e as extras, só daquela empresa.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id, empresa_cliente_id | uuid | FK composta para `empresas_clientes` |
| pai_id | uuid | FK composta `(conta_id, empresa_cliente_id, pai_id)` para `pastas_documentos`: a pasta só fica dentro de outra pasta **da mesma empresa**. Nulo = raiz |
| nome | text | De 1 a 120 caracteres |
| modelo_id | uuid | FK composta `(conta_id, modelo_id)` para `pastas_modelo`. Nulo = pasta extra. Pasta do modelo não é editada na empresa |
| criado_em | timestamptz | |
| lixeira_em | timestamptz | Nulo = fora da lixeira |
| lixeira_lote | uuid | Itens que foram juntos para a lixeira na mesma operação têm o mesmo lote. Check: `lixeira_em` e `lixeira_lote` são nulos ou preenchidos juntos |
| drive_id | text | Reservado para uma integração com o Google Drive (sem desenho desde 14/12/2026). Sempre nulo |

Únicos: `(conta_id, id)`, `(conta_id, empresa_cliente_id, id)` e os índices parciais `pastas_documentos_nome_unico` (nome único entre irmãs **fora da lixeira**, sem diferenciar maiúsculas), `pastas_documentos_modelo_unico (conta_id, empresa_cliente_id, modelo_id)` (uma pasta real por pasta do modelo em cada empresa) e `pastas_documentos_drive_unico (conta_id, drive_id)`. Check `pastas_documentos_modelo_fora_da_lixeira`: pasta do modelo nunca fica na lixeira (ao arquivar no modelo, ela perde o `modelo_id` antes). Índices de apoio: pai, modelo e lote. Permissões de `tickets_api`: `select`, `insert`, `update` e `delete` (só "apagar de vez", pela API, a partir da lixeira).

### documentos

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | uuid | PK |
| conta_id, empresa_cliente_id | uuid | FK composta para `empresas_clientes` |
| pasta_id | uuid | FK composta `(conta_id, empresa_cliente_id, pasta_id)` para `pastas_documentos`: o documento só fica numa pasta da própria empresa |
| nome | text | De 1 a 255 caracteres. Pode repetir na mesma pasta |
| chave_storage | text | Opcional desde 22/12/2026. Caminho no bucket `documentos-clientes` (documentos antigos). Nulo = o arquivo está só em `documentos_arquivos` |
| tamanho_bytes | bigint | 0 ou mais |
| tipo_mime | text | |
| enviado_por_id | uuid | FK composta para `usuarios`. Opcional |
| origem | text | `sistema` (padrão). `drive` é aceito pelo banco, mas nada grava |
| criado_em | timestamptz | |
| lixeira_em, lixeira_por_id, lixeira_lote | | Como em `pastas_documentos`; `lixeira_por_id` é FK composta para `usuarios` |
| drive_id | text | Reservado, sempre nulo. Índice único parcial `documentos_drive_unico (conta_id, drive_id)` |

Único: `(conta_id, id)`. Índices: pasta, empresa, `enviado_por_id` e lote. Permissões de `tickets_api`: `select`, `insert`, `update` e `delete`. Esta tabela não tem `atualizado_em`.

### documentos_arquivos

Conteúdo do arquivo, à parte para a listagem não ler os bytes. Uma linha por documento. Migration `20261226000100_documentos_no_banco.sql` (na homologação; conferido em 22/12/2026). Teste pgTAP: `16_documentos_no_banco.test.sql` (13 verificações).

| Coluna | Tipo | Observação |
| --- | --- | --- |
| conta_id | uuid | FK para `contas`. Parte da PK |
| documento_id | uuid | Parte da PK. FK composta `(conta_id, documento_id)` para `documentos`, com `on delete cascade` |
| conteudo | bytea | Comprimido ou como veio. `storage external` (o Postgres não comprime de novo) |
| compressao | text | `brotli` ou `nenhuma` |
| tamanho_original | bigint | 0 ou mais. Com `nenhuma`, igual ao tamanho do conteúdo |
| tamanho_guardado | bigint | Gerada: `octet_length(conteudo)` |
| sha256 | bytea | 32 bytes, do arquivo original |
| criado_em | timestamptz | |

RLS com `isolamento_conta`. `tickets_api` só tem `select` e `insert`: o arquivo não muda e sai junto com o documento. Sem `id` próprio e sem `atualizado_em`.

### documentos_eventos

Registro de tudo que muda em pastas e documentos. Era a fila de saída para o robô do Drive da fase 2, que foi retirada em 14/12/2026; hoje só se grava, e ninguém lê.

| Coluna | Tipo | Observação |
| --- | --- | --- |
| id | bigint | PK, `generated always as identity` |
| conta_id, empresa_cliente_id | uuid | FK composta para `empresas_clientes` |
| tipo | text | Check: `pasta_criada`, `pasta_renomeada`, `pasta_movida`, `pasta_lixeira`, `pasta_restaurada`, `pasta_apagada`, `documento_criado`, `documento_renomeado`, `documento_movido`, `documento_lixeira`, `documento_restaurado`, `documento_apagado` |
| alvo_id | uuid | Pasta ou documento. Sem FK: o item pode ter sido apagado de vez |
| autor_id | uuid | FK composta para `usuarios`. Nulo = sistema (ex.: materialização do modelo numa empresa nova pela integração) |
| dados | jsonb | Detalhes do evento (nome, nome anterior, pasta de origem e destino, lote...). Padrão `{}` |
| criado_em | timestamptz | |
| aplicado_em | timestamptz | Sempre nulo (não há robô que aplique) |

Índices: `(conta_id, empresa_cliente_id, id)` e `(conta_id, alvo_id)`. Permissões de `tickets_api`: `select` e `insert` (mais o uso da sequência). Não tem `delete` nem `update` na fase 1.

> Atenção: `documentos_eventos` não tem `atualizado_em`, não tem prazo de retenção (cresce sem limpeza) e ninguém a consome na fase 1. É pendência de engenharia.

### Gatilhos e funções de Meus documentos

| Item | O que faz |
| --- | --- |
| `tickets.materializar_modelo(p_conta, p_empresa, p_autor)` | Único ponto que transforma o modelo em pastas reais. Cria, de cima para baixo, as pastas do modelo que faltam em cada empresa cliente da conta (ou só em `p_empresa`). Pasta extra com o mesmo nome no mesmo lugar é **adotada** (ganha o `modelo_id`). Cada pasta criada grava um evento `pasta_criada`. Devolve quantas criou. Roda com os direitos de quem chama (a RLS vale). `tickets_api` executa |
| `empresas_clientes_modelo_documentos` (gatilho `after insert` em `empresas_clientes`, função `tickets.empresa_recebe_modelo`) | Empresa cliente nova recebe a árvore inteira do modelo. Cobre todos os caminhos de criação: tela, sincronização pela integração e SQL |
| `tickets.arquivar_pasta_modelo(p_conta, p_modelo, p_autor)` | Arquiva a pasta e as subpastas do modelo. Em cada empresa, de baixo para cima: a pasta sem documento e sem subpasta fora da lixeira vai para a lixeira e perde o `modelo_id`; as demais só perdem o `modelo_id`. Um único `lixeira_lote` por operação. Devolve `pastas_modelo`, `para_lixeira` e `viraram_extras`, ou nulo se a pasta não existe ou já foi arquivada. `tickets_api` executa |
| `usuarios_limpar_colaborador_responsavel` (gatilho `after update of ativo, perfil` em `usuarios`, função `tickets.limpar_colaborador_responsavel`) | Pessoa desativada ou que virou cliente deixa de ser colaborador responsável, na mesma transação |
| `tickets.criar_papeis_padrao(p_conta)` | Recriada: Dono nasce com `documentos.ver` e `documentos.gerenciar`; Atendente (Colaborador) sem nenhuma. A migration também acrescentou as chaves nos papéis do sistema que já existiam. (Gestor e Supervisor saíram em 18/12/2026.) |

> Atenção: a coluna `empresas_clientes.colaborador_responsavel_id` tem índice parcial `empresas_clientes_colaborador_idx (conta_id, colaborador_responsavel_id)`. Não há mais papéis personalizados (decisão 0022): o Operador liga as chaves de documentos para todos os colaboradores pela tela de papéis.
