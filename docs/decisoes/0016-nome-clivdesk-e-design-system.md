# 0016 – Nome ClivDesk e design system das telas

- Data: 2026-12-13
- Status: Aceita

## Contexto

O sistema de tickets não tinha nome de produto. O dono do produto escolheu **ClivDesk**, uma marca da linha **GS** (Grupo Silva), com um design system próprio. O desenho completo está em `docs/designs/clivdesk-design-system.md`.

## Decisão

- O produto se chama **ClivDesk**, produto da linha GS (Grupo Silva). **ClivDesk é este sistema de chamados** (confirmado pelo dono do produto em 13/12/2026). O prompt de design que acompanhou o design system descrevia outro produto: monitor de grupos de WhatsApp, integração com Google Agenda, telas Painel, Grupos e Responsáveis. Dele vale só o design system; essas funções não fazem parte do escopo.
- O título da página (`web/index.html`) e o rodapé das telas públicas usam o nome.
- O design system vale para **todas as telas** (atualizado em 13/12/2026; antes valia só para as públicas).
  - Telas públicas: `web/src/publico/publico.css`, sob `.suporte.publico`, e `Landing.jsx`.
  - Telas internas (`<SuporteTickets>`): `web/src/clivdesk.css`, importado em `SuporteTickets.jsx` depois de `sistema/sistema.css`. Ele traz os tokens do ClivDesk sob `.suporte`, remapeia as variáveis antigas (`--cor-marca` passa a ser o green-deep `#075101`) e sobrepõe botões, campos, abas, etiquetas, cartões, barra lateral, topo, tabelas, quadro, chat, administração e regras de celular. `estilos.css` e `sistema.css` continuam como base.
- A cor da marca da conta (`contas.marca_cor`) **não pinta mais as telas internas**: `SuporteTickets.jsx` deixou de aplicar `--cor-marca` inline. Ela continua valendo no `<MenuSuporte>` e no widget de chat do cliente, que ficam dentro do site da própria empresa. As telas internas usam o logo ClivDesk, com o nome e o logo da conta ao lado.
  > Divergência do planejado: o texto antigo desta decisão previa que o design system respeitaria a cor da marca de cada conta nas telas internas. O código de hoje usa a identidade do ClivDesk nelas.
- Sem emojis nem símbolos de texto nas telas: todos viraram ícones Lucide (`sistema/icones.jsx`, tamanho 18, traço 1,5) ou foram removidos.
- Nova dependência das telas: `lucide-react` (ícones, em `web/package.json`).
- As fontes Manrope (títulos) e Open Sans (texto) são carregadas do Google Fonts por `web/index.html`.
- O logo é provisório: "Cliv" e "Desk" escritos em texto, com marca-texto verde-limão.
- Nomes de pacote, variáveis, rotas e arquivos não mudam.

## Consequências

- O navegador do visitante pede as fontes a servidores do Google. O endereço IP dele chega ao Google. Se isso for um problema (LGPD ou rede fechada), é preciso hospedar as fontes junto com as telas. [A DEFINIR]
- Sem internet, as telas usam a fonte padrão do sistema. Desde 13/12/2026 a demonstração em HTML único (`build:demo`) parte de `web/demo.html`, que também carrega Manrope e Open Sans pelo Google Fonts; o título dela é "ClivDesk · demonstração".
- As telas internas já têm o visual novo. O `<MenuSuporte>` e o widget de chat do cliente mantêm a cor da marca da conta. Quem embute as telas no site de outra empresa passa a ver o visual do ClivDesk (preto, verde e verde-limão) na página do suporte, e não mais a cor da empresa.
- Clientes que quiserem a cor deles nas telas internas precisam de uma nova decisão: hoje a cor da conta (`marca_cor`) só aparece no menu flutuante e no widget. [A DEFINIR]
- O nome dos documentos antigos (`CLAUDE.md`, decisões, memos) ainda fala em "Sistema de Tickets". Os dois nomes valem até o nome novo entrar no resto do material.
