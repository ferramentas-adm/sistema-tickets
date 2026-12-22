# 0007 – Telas em React, como componente embutível

- Data: 2026-11-30
- Status: Aceita

## Contexto

As etapas 6 e 7 do plano (seção 16 do escopo) criam as telas de cliente, atendente e gestor. O `CLAUDE.md` pedia "o mesmo framework do Silva Connect [CONFIRMAR COM O LUCAS]". Em 30/11/2026 o usuário confirmou que o Silva Connect usa React. O sistema nasce dentro do Silva Connect, mas é um produto separado (princípio 2), e as telas só podem falar com a API (princípio 1).

## Decisão

- **React 19 com TypeScript 7 e Vite 8**, na pasta `web/`, com `package.json` próprio.
- **Componente embutível, não app com rotas.** O produto é `<SuporteTickets apiUrl obterTokenSso>`: a plataforma de origem renderiza o componente dentro dela. A página `main.tsx` existe só para desenvolvimento local.
- **Navegação por estado**, sem rotas de URL, para não brigar com o roteador do host.
- **Telas pelo perfil.** O componente lê `GET /me` e mostra as telas do cliente ou do time. Só o gestor vê as configurações.
- **JWT SSO gerado no servidor da plataforma**, nunca no navegador. O componente recebe o JWT por `obterTokenSso`, troca por uma sessão (`POST /auth/sso`) e renova sozinho.
- **Só a API.** Todo dado vem de `api/cliente.ts`. Nada acessa tabelas.
- **Estilo próprio**, com a cor da marca da conta (`contas.marca_cor`).
  > Divergência do planejado: desde 13/12/2026 as telas internas usam o visual do ClivDesk (decisão 0016). A cor da conta vale só no `<MenuSuporte>` e no widget de chat.
- **Pequenos ajustes de API** para as telas: `aberto_por`, filtros `categoria_id` e `situacao` em `GET /tickets` e `GET /empresas-clientes`.

## Consequências

- O Silva Connect usa as telas como uma página, sem adaptar rotas. Outras plataformas com React também podem usar.
- Plataformas sem React precisariam de iframe ou de um build próprio (não definido).
- Sem URL por chamado: não há link direto nem botão Voltar do navegador entre telas.
- O visual não segue o padrão do Silva Connect. Quem adaptar muda `estilos.css`.
- Falta definir a publicação do pacote (npm, build como biblioteca ou iframe).
- Sem testes automatizados de componentes; a verificação foi manual no navegador.
- A busca de artigos é só nos títulos das categorias, porque não existe API de busca do FAQ.
- A lista de responsáveis usa `GET /usuarios?por_pagina=100`; passa de 100 usuários exige paginação ou busca na tela.
