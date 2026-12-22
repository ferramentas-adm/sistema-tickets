# Telas: área do cliente

Parte de `docs/telas.md` (índice e convenções gerais).

## Telas do cliente

Desde 14/12/2026 a área do cliente final tem **menu lateral** (`web/src/telas/cliente/ShellCliente.jsx`), no lugar da antiga barra superior (`BarraTopo`, que saiu de `SuporteTickets.jsx`). A estrutura usa as mesmas classes do `<Shell>` do time (`sistema.css` e `clivdesk.css`). A barra lateral mostra o logo do ClivDesk e o nome e logo da empresa assinante (a que presta o suporte). O topo tem o menu (só no celular), a troca de empresa, o sininho, o perfil da empresa cliente (nome de usuário em destaque, razão social embaixo e o nome da pessoa) e "Sair". A tela inicial do cliente passou a ser o Início (antes era a Central de ajuda).

| Item do menu | Tela (nome no contexto) | O que mostra |
| --- | --- | --- |
| Início | `inicio` (`InicioCliente.jsx`) | Boas-vindas com o nome de usuário da empresa cliente (definido pelo Operador; sem ele, a razão social) e a razão social embaixo, mais atalhos para as outras seções |
| Solicitar serviço | `servico` (`TelasGenericas.jsx`) | Tela genérica por enquanto: "Em breve você vai poder solicitar serviços por aqui." Pedido do usuário em 14/12/2026 |
| Solicitar chamado | `meus`, `abrir` e `detalhe` | Os chamados que já existiam: Meus chamados (com o botão "Novo chamado", que desde 18/12/2026 só o cliente tem), Abrir chamado e Detalhe do chamado (abaixo). O item fica ativo nas três telas |
| Contatos | `contatos` (`ContatosCliente.jsx`) | Aparece quando o módulo `contatos` está na lista de `GET /me` (`moduloLigado`; na demonstração, sempre). Fica no grupo "Pedidos", depois de Solicitar chamado. Desde 18/12/2026 usa a API de Contatos também no sistema real. Veja "Contatos do cliente" |
| Meus documentos | `documentos` (`MeusDocumentos.jsx`) | As pastas da empresa cliente e os arquivos de cada uma (veja abaixo) |
| FAQ | `central` (`CentralAjuda.jsx`) | A Central de ajuda (abaixo), com o nome de FAQ no menu |

> Divergência do planejado: o desenho previa "Solicitar chamado" como tela genérica. No código ele leva aos chamados que já existiam.

O `<MenuSuporte>` embutível continua usando `TelasCliente`; só o menu lateral é novo. `TelasCliente` mostra `ContatosCliente` quando o módulo `contatos` está ligado (`moduloLigado(me, "contatos")`); sem ele, a tela `contatos` cai na Central de ajuda.

### Novo contato

O formulário "Novo contato" (`ContatosCliente.jsx`) ganhou novo visual em 18/12/2026, a pedido do usuário. Só mudou a aparência: as regras e a API são as mesmas. Os assuntos são botões em duas colunas (o escolhido fica preto com verde-limão). A mensagem fica na mesma caixa de escrever da conversa, com "Anexar arquivos" dentro dela (só o cliente anexa aqui). Assunto sem briefing mostra "Este assunto começa direto no chat. É só iniciar." O rodapé diz o que falta ao lado do botão. As peças são de `web/src/sistema/ContatoFormulario.jsx`, as mesmas do formulário do time (veja "Contatos" em `docs/telas/sistema-completo.md`). Prévia: `docs/designs/previas/novo-contato.html`. Quando o cliente vem de "Não, abrir novo contato" no chamado resolvido, o formulário já abre.

### Meus documentos

Fase 1 (desenho: `docs/designs/meus-documentos.md`). A tela usa o componente `NavegadorDocumentos` (`web/src/componentes/documentos.jsx`), o mesmo da ficha da empresa cliente para a equipe. Rotas em `docs/api.md` ("Meus documentos").

- **Explorador em tabela**, no estilo do Onvio: uma tabela só, com as pastas e os arquivos da pasta aberta (pastas primeiro). Clicar na linha de uma pasta abre ela na mesma tabela. Na raiz aparecem só as pastas, porque todo documento mora numa pasta.
- **Caminho e Voltar:** na barra do topo do quadro fica o caminho clicável "Documentos › pasta › subpasta", com uma seta de voltar ao lado. O rodapé mostra a quantidade de pastas e arquivos e o último envio.
- **Colunas:** Nome, Modificado em, Enviado por, Tamanho e Ações. Na linha de pasta, Tamanho mostra a quantidade de arquivos (contando as subpastas). Até 640 px de largura, só Nome e Ações ficam na tabela; data e tamanho aparecem embaixo do nome.
- **Envio:** botão de envio (até 10 arquivos por vez). Não há mais área fixa de soltar: ao **arrastar arquivos** sobre a pasta aberta, um aviso aparece por cima da tabela. Estado vazio: "Nenhum arquivo nesta pasta ainda". Baixar usa o link assinado de 5 minutos.
- **Nova pasta** cria dentro da pasta aberta (ou na raiz). Renomear, mover e lixeira de pasta extra aparecem na linha da pasta e, com ela aberta, no topo.
- **Ações por arquivo:** renomear, mover (para outra pasta da mesma empresa) e mandar para a lixeira. Para o cliente, a confirmação avisa que "só a equipe consegue restaurar".
- **O que aparece depende de `permissoes`**, devolvido junto com a árvore. A pessoa da empresa cliente vê, baixa, envia, renomeia, move e manda arquivos para a lixeira. Não cria pasta, não vê a aba Lixeira e não restaura. Todas as pessoas da empresa veem os mesmos arquivos.
- **Equipe** (ficha da empresa cliente): além disso, cria pastas extras e renomeia, move ou manda para a lixeira as pastas extras (a pasta do modelo não tem essas ações; a API responde `409 pasta_do_modelo`), e tem o botão **Lixeira** na barra da raiz das pastas (desde 18/12/2026; antes era a aba "Lixeira" ao lado de "Pastas"), que abre a lixeira (restaurar e, só o Operador, apagar de vez) com "Voltar para as pastas".

**Telas da equipe para Meus documentos:**

| Tela | Arquivo | O que mostra |
| --- | --- | --- |
| Administração › Documentos › Modelo de pastas | `web/src/sistema/ModeloPastas.jsx` (`Administracao`, em `Admin.jsx`, grupo "Documentos") | Só o Operador (papel Dono; a seção pede `admin.conta` e tem a marca `soDono`). Os outros leem "Só o Operador da conta cuida do modelo de pastas." Árvore editável: nova subpasta, renomear, mover e arquivar. Mostra o alcance ("Vale para todas as N empresas clientes e para as que forem cadastradas depois") e confirma o arquivamento. Chama `GET /documentos/modelo` e as rotas `/documentos/modelo/pastas*` |
| Clientes › botão "Ver pastas" (18/12/2026) | `web/src/sistema/PastasClientes.jsx` (tela `pastas-clientes`) com `NavegadorDocumentos` | Aparece em cada cliente cujas pastas a pessoa abre (`ve_documentos` em `GET /empresas-clientes/painel`). É a mesma tela de Meus documentos, para o cliente escolhido, com seletor para trocar de cliente. Detalhes em `docs/telas/sistema-completo.md` (Clientes) |
| Clientes › ficha › Ficha completa e documentos › aba Documentos (antes "Clientes › empresa") | `FichaEmpresa.jsx` (`FichaEmpresaCliente`) com `NavegadorDocumentos` | Aparece para quem tem `documentos.ver`, `documentos.gerenciar`, para o Operador ou para o colaborador responsável da empresa. Mesma tela de pastas do cliente, com as ações que a API permitir (`permissoes`) e a aba **Lixeira** |
| Clientes › ficha › Ficha completa e documentos › Colaborador responsável (antes "Clientes › empresa") | `FichaEmpresa.jsx` | Lista da equipe ativa (`GET /usuarios?por_pagina=100`) e "Salvar" (`PATCH /empresas-clientes/{id}` com `colaborador_responsavel_id`). Só troca quem tem `clientes.editar` e (`documentos.gerenciar` ou é o Operador); os outros só leem o nome. O texto explica que ele envia e organiza os documentos mesmo sem a permissão de gerenciar |

> Atenção: a tela de Modelo de pastas diz "Configurações › Modelo de pastas" no estado vazio da empresa; no menu, a seção está em Administração › Documentos.

> Atenção: a lista do Colaborador responsável usa `GET /usuarios?por_pagina=100`. Não escala para mais de 100 usuários (a mesma pendência de responsáveis e membros de fila).

Outras telas do cliente:

| Tela | O que mostra |
| --- | --- |
| Central de ajuda | Busca nas perguntas frequentes do produto da empresa do cliente (`GET /artigos`) e nos links sugeridos das categorias, bloco "Perguntas frequentes" por seção, atalhos por categoria, até 3 chamados abertos mais recentes e botão "Abrir chamado". Cada pergunta abre e mostra a resposta, o link do tutorial (se houver) e "Isso ajudou?" (Sim/Não). Abrir a pergunta conta uma visualização |
| Abrir chamado | 3 passos: categoria (com artigos sugeridos e até 5 perguntas do FAQ ligadas à categoria), assunto e descrição (com artigos relacionados e até 5 perguntas do FAQ parecidas com o assunto, enquanto digita), campos extras e anexos (até 10). A mensagem de deflexão aparece acima de "Enviar chamado". A confirmação mostra o número e "Previsão de retorno até ..." |
| Meus chamados | Lista com número, assunto, status e última atualização, com abas Abertos e Fechados, paginada (20 por página) |
| Detalhe do chamado | Status, previsão, trâmites com anexos (veja "Trâmites do chamado", em "Mudanças nas telas existentes"), caixa "Escrever um trâmite para a equipe" acima da lista. Em Resolvido: "Sim, confirmar solução" e "Não, abrir novo contato" (abre a tela Contatos com o formulário; sem o módulo de contatos, "Não, abrir novo chamado"). Em chamado aberto, com a política `cliente.pode_encerrar` ligada: "Encerrar chamado", com confirmação. Em Fechado: "Abrir novo chamado". A previsão (prazo) some se a conta esconde o prazo, e o histórico de situação (de, para e quando) aparece na linha do tempo se a conta deixa. A avaliação (estrelas, NPS e comentário) só aparece quando `avaliacao.pode` é verdadeiro, e a pergunta de 0 a 10 só com `avaliacao.nps` |

Regras vistas pelo cliente:

- O status usa linguagem própria: "Aguardando cliente" aparece como "Aguardando sua resposta".
- Nota interna, histórico e eventos nunca aparecem.
- O cliente não escolhe prioridade, e a tela de chamado não mostra prioridade para ninguém (desde 18/12/2026).
- Em Resolvido não há caixa de resposta: ele confirma ou abre um novo contato. Nada reabre (decisão 0027).
- Cada cliente vê só os próprios chamados; o que o time ou a API abriu em nome da empresa aparece para todos os clientes dela, e eles recebem o aviso no sino e por e-mail (se `email.notificar_criacao` está ligada).
