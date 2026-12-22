# Telas: como embutir, demonstração e ambiente

Parte de `docs/telas.md` (índice e convenções gerais).

## Como embutir no Silva Connect

O componente é a página do suporte. O botão flutuante ou item de menu que leva até ela fica a cargo do Silva Connect.

```jsx
import { SuporteTickets } from "sistema-tickets-web"; // nome do pacote: ver a pendência abaixo

<SuporteTickets
  apiUrl="https://<seu-servidor>/api/v1"
  obterTokenSso={() => tokenSsoDoUsuario}
/>
```

- `apiUrl`: base da API, terminando em `/api/v1`.
- `obterTokenSso`: devolve o JWT SSO atual (texto ou promessa). É chamada no login e sempre que a sessão expira.
- `sessao`, `aoSessaoNova`, `aoSair` e `aoTrocarSessao` (opcionais, login próprio): no lugar de `obterTokenSso`, a página recebe a sessão emitida pela API (`{ token_sessao, expira_em }`). `aoSessaoNova(sessao)` é chamada quando a sessão é renovada, `aoSair(motivo)` ao sair (`"sair"`) ou quando a sessão vence (`"expirou"`) e `aoTrocarSessao(sessao)` ao trocar de empresa. Quem usa é a página `web/src/main.jsx`. (`aoEntrarComCodigo` saiu com o código de cliente.)
- `api` (opcional): um cliente de API pronto (interface `ClienteApi`), no lugar de `apiUrl` e `obterTokenSso`. É o que a demonstração usa.
- `chamadoInicial` (opcional): id de um chamado. O componente abre direto no detalhe dele (ex.: o link do e-mail, montado de `url_chamado_modelo`). O botão "Voltar" leva à tela inicial do perfil (central para o cliente, fila para o time).
- `aoMudarTela(tela)` (opcional): chamada a cada troca de tela, com a tela atual (`{ nome: "detalhe", id }`, `{ nome: "fila" }` etc.). A plataforma pode usar para sincronizar a URL dela. O tipo `Tela` é exportado.
- O **JWT SSO é gerado no servidor do Silva Connect**, com o segredo SSO da conta, e entregue ao navegador do usuário já assinado. Nunca gere o JWT no navegador: o segredo não pode sair do servidor. Formato do JWT em `docs/api.md` (seção Autenticação).
- O componente importa o próprio CSS: `estilos.css` e `sistema/sistema.css` como base e, por cima, `clivdesk.css` (visual do ClivDesk).
- O `index.js` também exporta `ApiTickets`, `ErroApi` e o `MenuSuporte` (próxima seção). Sem TypeScript, os tipos da API deixaram de ser exportados.

### Menu flutuante do cliente: `<MenuSuporte>`

Botão redondo para o **cliente** ficar em qualquer página da plataforma, sem levar o cliente para a página do suporte (`web/src/MenuSuporte.jsx`).

```jsx
import { MenuSuporte } from "sistema-tickets-web";

<MenuSuporte
  apiUrl="https://<seu-servidor>/api/v1"
  obterTokenSso={() => tokenSsoDoUsuario}
  posicao="direita"
  aoCriarChamado={(c) => guardarNaPlataforma(c)} // { id, numero, assunto, status }
/>
```

- Props: `apiUrl` e `obterTokenSso` (como no `SuporteTickets`), `api` (cliente pronto, alternativa às duas), `posicao` (`"direita"`, padrão, ou `"esquerda"`) e `aoCriarChamado(chamado)`.
- `aoCriarChamado` é chamado logo depois que o cliente abre um chamado pelo menu, com `{ id, numero, assunto, status }`. Se a função da plataforma lançar erro, o suporte não quebra (o erro é ignorado). A plataforma guarda o id e o número para achar o chamado depois (`GET /tickets?numero=…`, veja `docs/api.md`).
- O menu tem: **Abrir chamado** e **Meus chamados** (abrem um painel lateral sobre a página, com navegação própria: lista, detalhe e novo chamado). O item **Chat ao vivo** saiu em 18/12/2026: a conversa com o cliente é em Contatos.
- O código do item Chat ao vivo e da consulta a `GET /chat/config` continua em `MenuSuporte.jsx`, atrás de `moduloLigado(me, "chat")`, que hoje é sempre falso.
- Esc fecha o painel e o menu. Clique na sombra fecha o painel. Clique fora fecha o menu.
- Só renderiza para o perfil **cliente**. Sem login válido (falha em `GET /me`) ou para o time, não mostra nada. O time usa `<SuporteTickets>`.
- Usa a cor da marca da conta (`marca_cor` de `GET /me`), aplicada inline em `--cor-marca` só neste componente. O CSS vem no mesmo arquivo de estilo da biblioteca (`dist-lib/sistema-tickets-web.css`).
- Por baixo usa `TelasCliente` (agora exportado de `SuporteTickets.jsx`) e o `WidgetChat` (hoje sem uso nas telas, atrás de `moduloLigado`), que ganhou a prop opcional `controle { aberto, definir, posicao }` para ser aberto pelo menu, sem o botão próprio. Novo ícone `ajuda` em `icones.jsx`.
- A demonstração em HTML não usa o `MenuSuporte`. Para ver no ambiente local, use o botão "Plataforma" do simulador (`docs/como-rodar.md`).

## Build como biblioteca

`npm --prefix web run build:lib` gera, em `web/dist-lib/`, o `suporte-tickets.js` (ES module, cerca de 91 KB) e o CSS. O React e o `react-dom` ficam de fora: o Silva Connect fornece os dele. A configuração está em `web/vite.lib.config.js` e a pasta `dist-lib/` está no `.gitignore`.

> A confirmar: o formato de entrega ao Silva Connect (pacote npm privado, CDN interno etc.) ainda não foi definido.

## Demonstração

Um arquivo HTML único (cerca de 550 KB com o sistema completo) que mostra as telas reais sem servidor, sem banco e sem internet. Gere com `npm --prefix web run build:demo` (sai em `web/dist-demo/sistema-tickets-demonstracao.html`, pasta no `.gitignore`) e abra com dois cliques. Para desenvolver, `npm --prefix web run dev:demo`.

- Usa a prop `api` do `SuporteTickets` com uma API em memória (`web/src/demo/apiDemo.js`) que imita a real: perfis e visibilidade, transições de status, SLA em horas úteis (fuso fixo -03:00), pausa em "Aguardando cliente", escalação, "nada reabre" (as rotas `/reabrir` respondem 409), as políticas de chamados, nota interna escondida do cliente, mascaramento de senhas e chaves, notificações e um job de SLA que roda a cada chamada.
- Dados fictícios (`web/src/demo/dados.js`): Carla e Bruno são clientes de empresas diferentes; André atende as filas Básico e Intermediário; Gabriela é a Operadora (e Patrícia, Colaboradora com o cargo Auditoria, desde 18/12/2026: antes era Supervisora). Há 5 chamados de exemplo e 2 respostas padrão (guardadas na API da demonstração, mas sem uso pelas telas). O FAQ da demonstração é o mesmo arquivo importado no banco (`dados/faq-grupo-silva.json`, 146 perguntas e 2 produtos). Carla (Empresa Demonstração) tem só Terceirização Comercial e vê 90 perguntas; Bruno (Loja Exemplo) tem Terceirização + Marketing e vê 113. A versão dos dados da demonstração (`VERSAO`) subiu para 4: quem já tinha a demonstração aberta recomeça com os dados novos.
- A demonstração abre como Gabriela (operadora), para o sistema completo aparecer de cara. Na barra do topo aparece "Versão de teste · data e hora do build" (valor definido em `web/vite.demo.config.js`, horário de Brasília), para conferir se o arquivo aberto é o mais novo.
- Meus documentos na demonstração (14/12/2026; `VERSAO` dos dados subiu para 7: quem já tinha a demonstração aberta recomeça com os dados novos): as rotas de documentos têm as mesmas regras da API real (modelo materializado em cada empresa, pasta do modelo não editável, lixeira em lote, permissões e `404` para item de outra empresa; os mesmos códigos de erro). **Não há envio real**: a demo guarda nome, tamanho e tipo, e o link de download é um `blob:` do navegador. A empresa "Empresa Demonstração" já vem com um modelo de pastas, documentos de exemplo e o André (Colaborador, sem as chaves de documentos) como colaborador responsável.
- A barra do topo troca de perfil, tem "Como testar" (roteiro curto) e "Recomeçar" (apaga os dados e volta ao início).
- Os dados ficam no `localStorage` do navegador. Anexos só valem na mesma sessão.
- O código de máscara de senhas é o mesmo da API (`compartilhado/mascarar.js`, importado pela demo).
- Verificado no navegador, abrindo o arquivo local: a fila do André tem as abas Básico, Intermediário e Avançado; escalar gerou a nota "Escalado de Básico para Intermediário" e o histórico "Nível Básico → Intermediário"; a Carla abriu o chamado #6 com previsão de 48 h úteis e o aviso de senha mascarada.

> Atenção: a demonstração **não substitui a homologação** nem os testes da API real. É uma réplica das regras principais, para navegar e entender as telas. Não há banco, autenticação (SSO ou login próprio), limite de requisições nem LGPD. A tela "Acessos de clientes" funciona em memória (convites de cliente sem e-mail, com link de mentira), mas os convites de equipe e o painel da plataforma não existem na demonstração.

> Atenção: as regras do job não são simuladas: encerramento automático de chamado parado, lembrete, alertas de prazo na plataforma e e-mails. O "job de SLA" da demo só recalcula o que acontece a cada chamada.

> A confirmar: a demo é uma segunda implementação das regras. Se a API mudar, a `apiDemo.js` pode ficar diferente do comportamento real.

## Ambiente de desenvolvimento

`web/src/main.jsx` é a página das telas (`npm run web:dev`, ou `web/dist` servido pelo servidor Express). Sem sessão, mostra as telas públicas do login próprio (veja acima); com a sessão emitida pela API, mostra o `SuporteTickets`, ou o `PainelPlataforma` quando a sessão é do gestor do produto. A API vem de `VITE_API_URL` (padrão `http://127.0.0.1:3000/api/v1`). Para o SSO local, lê o JWT do parâmetro `?sso=` da URL (guarda em `sessionStorage` da aba e limpa a barra de endereço) ou de um campo para colar (rodapé, só em modo de desenvolvimento). O parâmetro `?chamado=<id>` abre direto num chamado. Como gerar o link: `docs/como-rodar.md`. Em produção, quem renderiza o componente é a plataforma.
