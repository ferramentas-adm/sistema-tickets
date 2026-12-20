# Telas: time

Parte de `docs/telas.md` (índice e convenções gerais).

## Telas do time (atendente e gestor)

Desde 18/12/2026 (decisão 0022) "atendente" é o Colaborador e "gestor" é o Operador: não há outro papel na equipe.

Os níveis aparecem com o nome (Básico, Intermediário e Avançado). Veja `docs/arquitetura.md`.

> Divergência do planejado: a antiga "Fila de atendimento", com abas por fila, foi substituída pela tela Chamados (decisão 0012).

| Tela | O que mostra |
| --- | --- |
| Chamados (`Fila.jsx`) | Um bloco só, com todos os chamados que a pessoa pode ver. Visualização Lista ou Quadro (veja "Sistema completo"). Quatro cartões de resumo no topo (só na Lista) e tabela com colunas que ordenam (veja "Chamados" em "Sistema completo"). Filtros dentro da tela: busca, situação (Em aberto, Todos ou cada status), fila, prazo (SLA) e responsável (sem filtro nem etiqueta de prioridade desde 18/12/2026); em "Mais filtros": nível, categoria, empresa e criado de/até. "Limpar filtros" zera tudo. Ordenada pelo vencimento mais próximo e paginada (50). Por padrão mostra só abertos. Não há mais abas por fila |
| Detalhe do chamado | Resumo (empresa, status, nível e fila, responsável, SLA; sem prioridade). Ações: Assumir, Escalar (nível e motivo), Resolver (mensagem de solução, que já vem escrita com a "Mensagem que já vem escrita ao resolver" da conta; com o prazo vencido e `me.justificar_prazo_vencido`, pede "Por que passou do prazo? (só a equipe vê)") e, só para quem tem a permissão `chamados.encerrar` (`pode()`), Encerrar (motivo). Aba "Trâmites" (veja "Trâmites do chamado", em "Mudanças nas telas existentes"), com a caixa de escrever nos modos "Resposta ao cliente" e "Nota interna" (sem seletor de resposta padrão desde 10/12/2026), opção "Aguardar resposta do cliente" e anexos. Lateral: cliente, outros chamados da empresa e histórico de eventos. O histórico traduz nível e status para os nomes, e o cabeçalho não repete o nome quando a fila tem o mesmo nome do nível |

SLA na lista de chamados: a cor vem com ícone e texto (no prazo, perto de vencer, vencido ou pausado). O "tempo restante" é a diferença em horas corridas até o vencimento, como aproximação. O vencimento em si é calculado em horas úteis pelo banco.

### Cargos, carteira e chamado: o que as telas já fazem e o que ainda não

Desde 17/12/2026 a API tem cargos, carteira de clientes e a regra de quem responde chamados (decisões `docs/decisoes/0019-cargos-carteira-e-pm.md` e `docs/decisoes/0021-quem-responde-contatos-e-chamados.md`). O que existe nas telas:

- **Equipe e convites com cargos** (`Admin.jsx`): veja "Equipe" na Administração, abaixo. A tela de Convites já envia `cargo_ids`, então convidar equipe pela tela deixou de devolver `400`.
- **Contatos**: veja "Contatos" abaixo (tem back-end desde 18/12/2026).

O que **ainda não** existe:

- Não há tela para a carteira de uma empresa cliente (`PUT /empresas-clientes/{id}/atendentes`). A ficha da empresa cliente continua só com o bloco "Colaborador responsável" (Meus documentos), que não é a carteira.
- As telas de **Chamados só usam `pode_responder` na caixa de escrever dos trâmites** (`soNota` em `web/src/componentes/conversa.jsx`, desde 18/12/2026): quem não tem o cargo Encarregado vê só "Escrever nota interna", sem o seletor "Resposta ao cliente", com o aviso "Só quem tem o cargo Encarregado responde ao cliente." Elas ainda **não usam `pode_designar`, `designaveis` nem `responde` de `GET /me`**: os botões de assumir e resolver e a lista de responsáveis aparecem para quem não tem cargo de chamados, e a API responde `403` (ou `400` na troca de responsável) com a explicação. > A confirmar: se o botão Assumir e a lista de responsáveis do detalhe já escondem o que o cargo não permite; o código lido só mostra `pode_responder` na caixa de escrever.
- A tela de abrir chamado do cliente ainda pede a categoria no primeiro passo (a API já aceita chamado sem categoria). O assunto livre vem na Parte C.
- A seção Distribuição não mostra a regra `carteira` nem o campo `atende_chamados` dos membros.
- A API de trâmites (Parte B, 17/12/2026: data esperada, prorrogação do prazo e resposta por e-mail) **ainda não tem tela**. Nenhum arquivo de `web/src` usa `expectativa_cliente_em`, `prorrogacoes`, `POST /tickets/{id}/prorrogar` nem `GET /emails-recebidos`. O formulário de abrir chamado não envia a data esperada, o detalhe do chamado não mostra prazo original, prorrogações nem a origem das mensagens, e a configuração `prorrogacao_visivel_cliente` não tem controle. O sino mostra o código do tipo (`prazo_prorrogado`, `email_recusado`) por falta de texto. A prévia `docs/designs/previas/chamado-tramites.html` foi aprovada e só a lista de trâmites e a caixa de escrever foram construídas (17/12/2026, veja "Trâmites do chamado"): o resto da Parte C ainda não existe.
- A aba Contatos **não** será substituída pelo chamado em trâmites. Contato e chamado são dois canais, cada um com os seus responsáveis (decisão 0021). O back-end de Contatos existe desde 18/12/2026 (veja a seção Contatos de `docs/api.md`); o back-end antigo ficou guardado na branch `guardado/contatos-pm` e não foi usado.

> Divergência do planejado: o texto de 16/12/2026 dizia que a aba Contatos seria substituída pelo chamado em trâmites (Parte C). Não vale mais.

> Correção (17/12/2026): `Fila.jsx`, `DetalheTime.jsx` (mostra "Sem categoria") e `DetalheCliente.jsx` agora conferem se a categoria é nula, então um chamado aberto pela API sem categoria (`categoria: null`) não deixa mais a tela em branco. O botão "Abrir novo chamado" do cliente também usa `categoria?.id`. A tela de abrir chamado ainda exige categoria.

> Atualização de 18/12/2026: a demonstração (`web/src/demo/apiDemo.js`) tem os cargos e a regra de quem responde chamados (`responde`, `pode_responder`, `pode_designar`, `designaveis`) e agora lê a carteira (`estado.sistema.carteira`) para `na_carteira` e para a visibilidade de quem não tem o cargo. Quem tem o cargo Encarregado vê todos os chamados, como na API (decisão 0021). Na tela Chamados o Encarregado tem as abas "Meus chamados", "Sem responsável" e "Todos" (`Fila.jsx`).

## Tela do gestor: Configurações

É a tela do Operador. O arquivo mudou de `web/src/telas/gestor/Configuracoes.jsx` para `web/src/telas/operador/Configuracoes.jsx` em 18/12/2026.

Abas, todas pela API (veja "Configuração" em `docs/api.md`):

| Aba | O que faz |
| --- | --- |
| Geral | Dias de encerramento automático e de reabertura, tamanho máximo de anexo, mensagem de deflexão e link do chamado nos e-mails (`url_chamado_modelo`) |
| Categorias | Cria e edita categorias, nível e fila padrão, campos extras, artigos sugeridos e ativa/desativa |
| Filas | Cria filas, ativa/desativa e gerencia membros |
| SLA | Edita as políticas de SLA por nível |
| Calendários | Turnos e feriados |

> Desde 10/12/2026 a aba "Respostas padrão" não existe mais nesta tela. As rotas `/respostas-padrao` e a tabela continuam na API e no banco, sem uso pelas telas.
