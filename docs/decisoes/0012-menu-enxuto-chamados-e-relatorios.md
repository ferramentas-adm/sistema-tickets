# 0012 – Menu enxuto: Chamados e Relatórios em telas únicas

- Data: 2026-12-10
- Status: Aceita

## Contexto

O menu lateral do time tinha muitos itens: submenus de Chamados e Meus chamados (situação, prazos, prioridade e visões), o grupo Satisfação, quatro itens em Relatórios e telas separadas para Quadro, Chatbots e Equipe e pausas. O dono do produto pediu um menu mais curto.

## Decisão

- Chamados e Meus chamados são itens únicos. Os filtros ficam dentro da tela, e a visualização alterna entre Lista e Quadro (escolha salva no navegador). "Meus chamados" é a mesma tela com o responsável fixo em quem está logado.
- Relatórios é um item único, com indicadores e relatórios juntos, em abas (Chamados, Satisfação, Chat ao vivo, Canais e acessos). "Exportar dados" fica dentro de cada aba.
- O grupo Satisfação sai do menu. Avaliações vão para a aba Satisfação de Relatórios. Chatbots e Equipe e pausas viram seções da Administração.
- As seções Dados da empresa, Logotipo e cores e Sessão e login saem da Administração. O fuso fica no padrão America/Sao_Paulo.
- Relatórios personalizados e alguns gráficos (idade do backlog, horários de pico, criados × resolvidos, SLA por nível) saem das telas.
- Administração deixa de ter submenu na lateral. Vira um item único (tela `{ nome: "admin" }`) que abre a tela de configurações com o menu interno dela. O item aparece para quem tem ao menos uma destas permissões: `admin.equipe`, `admin.estrutura`, `admin.conta`, `admin.logs`, `chatbot.editar`, `chat.supervisionar`.
- Respostas padrão saem das telas: seção da Administração, aba em Configurações, seletor na caixa de resposta do chamado e resposta rápida do console do chat (e a função `aplicarVariaveis`).
- As telas antigas continuam existindo como nome de tela e redirecionam para os novos lugares.

## Consequências

- Muda só o front-end. A API, o banco e as migrations não mudam: as rotas `/relatorios-personalizados`, `/admin/conta` e `/admin/seguranca` continuam, e os relatórios ocultos continuam no catálogo.
- Por enquanto, não há tela para editar dados da empresa, marca e política de sessão. Quem precisar usa a API.
- Relatórios personalizados já salvos na conta continuam no banco, mas não aparecem na tela.
- As rotas `/respostas-padrao` e a tabela continuam, sem uso pelas telas. O atendente não tem mais atalho para inserir texto pronto. > A confirmar: se a funcionalidade volta em outro formato ou se as rotas serão retiradas.
- Os atalhos do Início continuam funcionando, porque a tela Chamados ainda aceita os presets antigos.
- Atualização de 10/12/2026: o item "Meus chamados" saiu do menu. A tela Chamados passou a ter as abas "Sem responsável" e "Com responsável" ("Comigo" para o atendente sem `chamados.ver_todos`). Veja a decisão 0013.
