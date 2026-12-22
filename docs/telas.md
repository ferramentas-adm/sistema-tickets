# Telas

As telas das etapas 6 e 7 estão em `web/` (React 19, JavaScript e Vite; arquivos `.jsx`, sem `tsconfig`). Elas só falam com a API (`docs/api.md`) e nunca com o banco. Decisão em `docs/decisoes/0007-telas-react-embutiveis.md`.

## Onde está cada assunto

| Arquivo | Seções |
| --- | --- |
| [telas/publicas-e-plataforma.md](telas/publicas-e-plataforma.md) | Telas públicas (login próprio) |
| [telas/cliente.md](telas/cliente.md) | Telas do cliente |
| [telas/time.md](telas/time.md) | Telas do time (atendente e gestor); Tela do gestor: Configurações |
| [telas/sistema-completo.md](telas/sistema-completo.md) | Sistema completo (protótipo) |
| [telas/embutir-e-demonstracao.md](telas/embutir-e-demonstracao.md) | Como embutir no Silva Connect; Build como biblioteca; Demonstração; Ambiente de desenvolvimento |

## Como as telas funcionam

- O componente raiz `SuporteTickets` escolhe as telas pelo perfil do usuário (`GET /me`): cliente vê a área do cliente, com menu lateral (veja "Telas do cliente"); Colaborador (perfil `atendente`) e Operador (perfil `gestor`) veem a fila. Só o Operador vê "Configurações". (Desde 18/12/2026 só existem esses dois papéis na equipe; decisão 0022.) O gestor do produto (Grupo Silva) não usa esse componente: tem o painel da plataforma.
- A navegação é por estado, sem rotas de URL. Isso evita conflito com o roteador da plataforma que embute as telas. Consequência: o botão Voltar do navegador não navega entre as telas; o botão "Voltar" da própria tela volta uma tela. Para link direto e URL, a plataforma usa `chamadoInicial` e `aoMudarTela` (veja "Como embutir").
- O login tem dois caminhos. **Login próprio** (desde 12/12/2026, veja "Telas públicas" abaixo): a página das telas pede e-mail e senha, a API devolve a sessão e o componente a recebe na prop `sessao`; ele renova pela API (`POST /auth/renovar`) quando faltam menos de 10 minutos e chama `aoSair("expirou")` se a sessão vencer. **SSO**: o componente troca o JWT SSO da plataforma de origem por uma sessão (`POST /auth/sso`) e renova sozinho enquanto o JWT SSO ainda for válido.
- Desde 13/12/2026 todas as telas seguem o design system do ClivDesk (`docs/designs/clivdesk-design-system.md`, decisão 0016). A cor da marca da conta (`contas.marca_cor`, de `GET /me`) **não** pinta mais as telas internas: ela vale só no `<MenuSuporte>`. O logo e o nome da conta (`marca_logo_url`) aparecem ao lado do logo ClivDesk, na barra lateral (do time e do cliente).
- Horários aparecem no fuso da conta. Mensagens de erro vêm da API em português; falha de rede mostra "Sem conexão com o suporte".
- Quando a API mascara uma senha ou chave, a tela mostra o aviso devolvido (`aviso`).
- Com login próprio, a barra superior ganha o seletor de empresa (`TrocaEmpresa`, só aparece com duas ou mais empresas) e o botão "Sair". No SSO e na demonstração eles não aparecem. A empresa nova de um cliente chega só por convite (decisão 0018), então não há mais "Entrar em outra empresa com código".
- A barra superior tem o nome do usuário e o sininho de notificações (no time, também os atalhos do perfil; no cliente, os atalhos ficam no menu lateral). O sininho busca as não lidas a cada 60 segundos; ao clicar, marca como lida e abre o chamado.
- Correção (17/12/2026, `web/src/clivdesk.css`): a barra superior do time passava da largura da tela no celular, porque a busca global não encolhia. A busca e o campo dela agora têm `min-width: 0`. A correção vale para todas as telas do time, não só para Contatos.
- **Largura do monitor** (17/12/2026, pedido do usuário; bloco "Telas na largura do monitor" no fim de `web/src/clivdesk.css`, que vence `estilos.css` e `sistema.css`): em monitor grande as telas ficavam pequenas e centralizadas. `.tela`, `.tela-larga`, `.pagina` e `.tela-documentos` perderam a largura máxima e ocupam toda a largura disponível, com margem lateral de `clamp(16px, 3vw, 48px)`. `.ficha-empresa` e `.resumo-lista` também perderam a largura máxima. Textos corridos (`.solicitacao-texto`, os parágrafos de `.cabecalho-tela` e o texto de cada trâmite) ficam em 75 caracteres por linha. Tela dentro de tela (por exemplo o detalhe do chamado dentro da página) usa uma margem só, a da página. Vale para o time e para o cliente. Conferido no navegador em 1920×1080, 1366×768 e 390×844, sem rolagem horizontal.

## Pendências

- O visual "padrão do Silva Connect" não foi aplicado. As telas têm o visual do ClivDesk (desde 13/12/2026). A cor da marca da conta só vale no `<MenuSuporte>`.
- Os links sugeridos das categorias (`artigos_sugeridos`) continuam sendo buscados só no título. A busca de perguntas do FAQ usa `GET /artigos`.
- A deflexão (autoatendimento) conta só conversas resolvidas pelo chatbot (que saiu das telas em 18/12/2026); abrir ou votar em artigo ainda não entra na métrica.
- As perguntas "a validar" (32) precisam de validação interna antes de publicar. Estão como rascunho, e o cliente não vê.
- Os tutoriais WIKI-001 a WIKI-026 citados no FAQ ainda não têm link, porque os vídeos não foram gravados. As respostas aparecem sem o link do tutorial.
- O produto da empresa ainda não é gravado no chamado.
- Início personalizável salvo só no navegador (não acompanha a pessoa em outro computador).
- Não há testes automatizados de componentes. A verificação foi manual no navegador.
- Falta definir o formato de entrega do pacote ao Silva Connect (pacote npm privado, CDN interno etc.). O build como biblioteca já existe (`build:lib`).
- A lista de responsáveis e de membros usa `GET /usuarios?por_pagina=100`. Não escala para mais de 100 usuários.
- Botão flutuante ou item de menu no Silva Connect: a cargo da plataforma.
- Chat sem tempo real: as telas usam polling (consulta periódica), sem Supabase Realtime (o chat saiu das telas em 18/12/2026).
- Contatos tem back-end desde 18/12/2026. Com o chat fora das telas, a conversa com o cliente é em Contatos; o cliente do sistema real vê o menu Contatos quando o módulo `contatos` está na lista de `GET /me`.
- A landing (`Landing.jsx`) ainda anuncia chat com chatbot, que saiu das telas.
- Conversa esquecida na fila não é marcada como abandonada: não há job para isso (veja `docs/arquitetura.md`).
