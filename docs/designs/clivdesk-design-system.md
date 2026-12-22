# Design system do ClivDesk

O sistema de tickets passa a se chamar **ClivDesk**, um produto da linha **GS** (Grupo Silva). Decisão do dono do produto em 13/12/2026.

Fonte: o arquivo `ClivDesk.pdf` e o prompt de design enviados pelo dono do produto. Este documento guarda só o design system. O prompt também descrevia um monitor de grupos de WhatsApp; isso **não** é o ClivDesk. O ClivDesk é este sistema de chamados (decisão 0016).

**Onde está aplicado (desde 13/12/2026): todas as telas.**

- Telas públicas (entrar, escolha de empresa, convite, nova senha; o cadastro público e o código saíram em 13/12/2026, decisão 0018): `web/src/publico/publico.css`, sob `.suporte.publico`.
- **Landing page (`/`), desde 13/12/2026:** feita com a Taste Skill 2.5.1 (`web/src/publico/Landing.jsx`). Ela não usa `publico.css`. Usa o kit da skill, copiado sem mudanças em `web/public/taste/`, e o CSS próprio `web/public/landing/landing.css`. O hook `useKitTaste()` carrega esses arquivos só enquanto a landing está montada e os retira ao sair. Do design system do ClivDesk a landing mantém as cores da marca, o logo (`Logo`), o marca-texto no título do hero (`cd-marca-texto`), os ícones Lucide, o tom das mensagens e as fontes **Manrope e Open Sans**, mais JetBrains Mono nos trechos de interface. As fontes são exceção ao design da skill: ficaram as do design system do cliente. Os efeitos, o layout, o movimento e os fundos (vidro no hero, fundos em CSS e a animação das letras da nota interna) vêm do kit. Detalhes em `docs/telas.md` ("Landing page").
  - `web/public/landing/landing.css` redeclara os tokens do ClivDesk como `--cd-*` (lime, black, surface, surface-alt, ink, ink-muted, highlight, olive, border, green-deep, a sombra dos cards e a fonte dos títulos) e aplica o botão primário preto com texto verde-limão (`#D2D93D` sobre `#0D0D0D`). O kit recebe a marca pela configuração da skill: fundo `#FFFFFF`, texto `#0A1008`, destaque `#0D0D0D`, `data-radius="soft"` e `data-ground="sage"`.
  > Se a tabela de cores abaixo mudar, atualize também os `--cd-*` de `web/public/landing/landing.css`: eles são uma cópia, não uma referência.
- Telas internas (`<SuporteTickets>`): `web/src/clivdesk.css`, importado em `SuporteTickets.jsx` depois de `sistema/sistema.css` (e também em `publico/Publico.jsx`). Traz os tokens sob `.suporte`, remapeia as variáveis antigas (`--cor-marca` passa a ser o green-deep `#075101`) e sobrepõe botões, campos, abas, etiquetas de status e de SLA, cartões (canto de 16px e sombra), barra lateral preta com item ativo em verde-limão, topo, tabelas, quadro, chat, administração e regras de celular. `estilos.css` e `sistema.css` continuam como base.
- A cor da marca da conta (`conta.marca_cor`) **não** pinta as telas internas. Ela vale só no `<MenuSuporte>` (o widget de chat saiu das telas em 18/12/2026).
- E-mails de convite (desde 18/12/2026): `compartilhado/emailConvite.js` monta o HTML do convite do colaborador, do Operador e do cliente, com as cores, o logo, o marca-texto e o rodapé "ClivDesk, um produto GS Grupo Silva". Só tabelas, estilo na própria tag e nenhuma imagem, para abrir igual no Gmail, no Outlook e no celular. Prévias com dados fictícios em `docs/designs/previas/email-convite-*.html`. Os e-mails de chamados da fila continuam só em texto.
- Demonstração (`web/demo.html`): carrega Manrope e Open Sans pelo Google Fonts; título "ClivDesk · demonstração".

## Regra geral

- A base é clara e calma: fundo branco, verdes naturais e muito espaço.
- Os destaques são o verde-limão e o preto.
- Proporção: 70% claro, 20% preto, 10% verde-limão.

## Cores

| Token | Valor | Uso |
|---|---|---|
| lime | `#D2D93D` | Cor da marca. Só como fundo (com texto `#0A1008`) ou como texto e ícone dentro de blocos pretos. **Nunca como texto sobre branco.** |
| black | `#0D0D0D` | Barra lateral, cards de destaque e botão primário |
| surface | `#FFFFFF` | Fundo principal |
| surface-alt | `#FAFAFA` | Faixas, linhas alternadas e painéis |
| ink | `#0A1008` | Texto principal |
| ink-muted | `#666960` | Texto secundário |
| ink-on-black | `#FAFAFA` | Texto dentro de blocos pretos |
| green-deep | `#075101` | Links, ícones ativos e status "em dia" |
| highlight | `#B5C7AC` | Marca-texto, linha selecionada e chip "em dia" |
| olive | `#72884B` | Ícones e série secundária dos gráficos |
| neutral | `#A1A69F` | Desabilitado e placeholder |
| border | `#E3E6DF` | Bordas finas |
| earth | `#53402B` | Acento quente; usar pouco |
| danger | `#B42318` | Só para indicar estado |
| warning | `#B54708` | Só para indicar estado |

**Tema escuro:**

| Token | Valor |
|---|---|
| Fundo | `#121610` |
| Painéis | `#1A2017` |
| Texto | `#F2F4EE` |
| Texto secundário | `#A1A69F` |
| Bordas | `#2A3127` |
| highlight | `#34452C` |
| green-deep | `#B5C7AC` |

## Tipografia (Google Fonts)

**Títulos:** Manrope 800.

| Estilo | Tamanho / altura da linha |
|---|---|
| display | 56/60 |
| h1 | 40/48, espaçamento -.02em (celular 26/32) |
| h2 | 22/28, peso 700 |
| números dos atalhos e do card-chave | 40/44 |
| números dos indicadores (`.kpi-valor`) | 36/40, espaçamento -.02em |

O h1 era 32/40 no design original e passou para 40/48 no passe "bolder" de 13/12/2026 (`web/src/clivdesk.css`).

**Rótulos e etiquetas:** Manrope 700, 12/16, caixa alta, espaçamento entre letras de 0.08em.

**Texto:** Open Sans.

| Estilo | Tamanho / altura da linha |
|---|---|
| corpo | 15/24 |
| destaque | 15/24, peso 600 |
| pequeno | 13/20 |

## Espaçamento, cantos e sombra

- **Espaçamento:** 4, 8, 12, 16, 24, 32, 48 e 64 px.
- **Cantos:**
  - 4px: botões, campos e marca-texto;
  - 16px: cards;
  - 28px: blocos grandes e modais;
  - 999px: etiquetas, chips e avatares.
- **Sombra:** só em cards claros. Cards pretos não têm sombra.
  - Valor: `0 1px 2px rgba(10,16,8,.06), 0 8px 24px rgba(10,16,8,.06)`.

## Assinaturas visuais

1. **Marca-texto:** só nas telas públicas (landing e telas de entrada), na palavra-chave da frase, com fundo `#B5C7AC` e canto de 4px. As telas internas não usam marca-texto no título desde 15/12/2026, a pedido do usuário.
2. **Etiqueta em pílula com seta:** fundo preto, texto verde-limão em caixa alta e "↗" no fim. Use para nomes de seção e filtros ativos.
3. **Card do número-chave:** fundo preto, canto de 16px, número grande em verde-limão e legenda em `#FAFAFA`.

## Componentes

| Componente | Como é |
|---|---|
| Botão primário | Fundo preto, texto verde-limão, canto de 4px, padding 12×24 |
| Botão secundário | Fundo verde-limão, texto `#0A1008` |
| Botão terciário | Só texto `#075101` |
| Campo | Fundo branco, borda `#E3E6DF`, canto de 4px. No foco, borda `#72884B` de 2px. Campo + botão ficam colados lado a lado |
| Chip "em dia" | Pílula com fundo `#B5C7AC` e texto escuro |
| Chip "atenção" | Pílula com texto `#B54708` |
| Chip "sem resposta" | Pílula com texto `#B42318` |
| Ícones | Lucide (`lucide-react`), traço de 1.5px. Cor padrão `#72884B`, ativo `#075101`, verde-limão dentro de blocos pretos. Sem emojis |

- **Ícones no código:** `web/src/sistema/icones.jsx` mapeia cada nome para um componente Lucide (tamanho 18, traço 1.5). Os ícones de status e de SLA ficam em `web/src/componentes/comuns.jsx` (`IconeStatus` e componentes Lucide). Todos os emojis e símbolos de texto (clipe, sino, estrela, check, X, pausa, setas, engrenagem e semelhantes) foram trocados por ícones Lucide ou removidos. As estrelas da avaliação são o ícone `Star`.
- **Logo provisório:** "Cliv" em Manrope 800, cor `#0A1008`, seguido de "Desk" com marca-texto verde-limão atrás. No código: `Logo` e `Etiqueta`, em `web/src/componentes/marca.jsx`. Aparece na barra lateral (`sistema/Shell.jsx`) e no topo do cliente, com o nome e o logo da conta ao lado (`.marca-conta`).
- **Título das telas internas:** `Cabecalho` (`web/src/componentes/comuns.jsx`) mostra o título sem marca-texto desde 15/12/2026; a prop `destaque` é ignorada. `TituloMarcado` continua exportado, sem uso.
- **Forma orgânica decorativa** (verde-limão ou verde-sálvia): só nas telas de entrada (login).
- **Telas de entrada, layout dividido (aplicado, 13/12/2026):** `PainelMarca` (`web/src/publico/comum.jsx`) é um painel preto com canto de 28px e a mancha verde-limão orgânica (240 x 220 px) no canto superior direito. Mostra a frase "Cada chamado com dono, prazo e histórico." e o card do número-chave (`.cd-card-chave`) com os prazos 24h, 48h e 72h, que saem em verde-limão com 40px. À direita fica o formulário, sem moldura de cartão. Abaixo de 960px, uma coluna só, com o painel compacto. Estilos `.publico-dividido`, `.publico-painel`, `.publico-painel-frase`, `.publico-painel-prazos` e `.publico-coluna-form` em `web/src/publico/publico.css`.
- **Layout das telas internas (aplicado):**
  - barra lateral fixa preta (`#0D0D0D`) com o logo e o menu, igual para o time e o cliente: áreas em grupos com rótulo, pé separado por uma linha, itens de 44px com canto de 8px. O verde-limão cheio marca só o item da tela atual; ícone parado fica em neutral (16/12/2026). Não há botão de ação na barra: "Novo chamado" é só do cliente, na tela Meus chamados (18/12/2026);
  - item ativo em verde-limão com texto preto;
  - área de trabalho branca;
  - no celular, a barra lateral vira um menu.

## Gráficos

Em `web/src/sistema/graficos.jsx` (desde 13/12/2026).

- **Paleta categórica** (a primeira série é o verde da marca): `#2f8a1f`, `#2a78d6`, `#eb6834`, `#1baf7a`, `#6250d6`, `#eda100`, `#e87ba4`, `#9a6324`.
- **Escala sequencial** (mapa de calor): verde, de `#eef3ea` a `#075101`.
- A paleta foi conferida com o validador da skill de visualização de dados. Todas as checagens passam. Há aviso de contraste em 3 cores, coberto pela legenda e pela opção de ver como tabela.

## Regras de acessibilidade

- Contraste mínimo de 4.5:1 em todo texto.
- As telas são responsivas.
