# Telas

As telas das etapas 6 e 7 estão em `web/` (React 19, JavaScript e Vite; arquivos `.jsx`, sem `tsconfig`). Elas só falam com a API (`docs/api.md`) e nunca com o banco. Decisão em `docs/decisoes/0007-telas-react-embutiveis.md`.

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

## Telas públicas (login próprio)

Desde 12/12/2026 (decisão `docs/decisoes/0015-login-autonomo.md`). Em 13/12/2026 o sistema passou a se chamar **ClivDesk** e as telas públicas ganharam o visual novo (decisão `docs/decisoes/0016-nome-clivdesk-e-design-system.md`). Ainda em 13/12/2026, o **cadastro interno** (decisão `docs/decisoes/0018-cadastro-interno-sem-administrador.md`) tirou o cadastro público e o código de cliente: as telas `CadastroEmpresa.jsx`, `CadastroCliente.jsx` e `EntrarComCodigo.jsx` e a tela "Confirmando o e-mail" foram apagadas. Hoje a pessoa entra só por **convite por e-mail**. Código em `web/src/publico/`; a página `web/src/main.jsx` mostra essas telas quando não há sessão. Falam só com a API (rotas `/auth/*`, em `docs/api.md`).

> Verificação (13/12/2026): o login e os convites que estas telas chamam passaram na integração contra banco real local (API: `npm run test:api` 88/88 e `login.test.mjs`); o build das telas e o `build:demo` passam. Não há teste automático de tela de ponta a ponta nem conferência no navegador do fluxo novo (painel e convites). Os textos dos termos de uso e da política de privacidade ainda não existem: a tela diz que estão em aprovação.

| Tela | Arquivo | O que faz |
| --- | --- | --- |
| Landing page (`/`) | `Landing.jsx` | Página do ClivDesk, refeita em 13/12/2026 com a Taste Skill 2.5.1 (veja "Landing page" abaixo). Abre com o título "Sistema de chamados para equipes de suporte" e a fila do ClivDesk sobre um efeito de vidro. Botão principal "Entrar como empresa" e secundários "Entrar como colaborador" e "Entrar como cliente". Sem botão de cadastro: o texto diz que o acesso é por convite |
| Entrar como empresa | `EntrarEmpresa.jsx` | E-mail e senha para o Operador, e também para o **gestor do produto** (o login dele abre o painel da plataforma). Link "Esqueci a senha"; o rodapé diz "Sua empresa ainda não usa o ClivDesk? O acesso é por convite: fale com o Grupo Silva." Chama `POST /auth/login` com `tipo: "empresa"` |
| Entrar como colaborador | `EntrarColaborador.jsx` | E-mail e senha para a equipe que atende (Colaborador; o texto do arquivo citava também Supervisor e Gestor até 18/12/2026, quando esses papéis saíram). Criada em 16/12/2026, a pedido do usuário. Usa o mesmo login da tela da empresa: `POST /auth/login` com `tipo: "empresa"`. O papel vem do vínculo da pessoa, então quem entra pela tela "errada" das duas também consegue entrar. O rodapé manda pedir o convite ao Operador |
| Entrar como cliente | `EntrarCliente.jsx` | E-mail e senha. Sem "Criar conta": o rodapé diz que o acesso é por convite, pelo link que a empresa mandou por e-mail. Chama `POST /auth/login` com `tipo: "cliente"` |
| Escolha a empresa | `EscolherEmpresa.jsx` | Aparece depois do login quando a pessoa tem 2 ou mais vínculos do tipo escolhido (na prática, o cliente de várias empresas). Lista as empresas, com o papel (equipe) ou a empresa cliente. Chama `POST /auth/escolher` |
| Convite | `AceitarConvite.jsx` | Abre pelo link `/?convite=<token>` e vale para os dois tipos (`POST /auth/convite/consultar`). **Equipe** (inclusive o Operador da empresa nova): título "Equipe de <empresa>" e "Você foi convidado como <papel>" (Operador ou Colaborador; o convite de equipe do Operador só vem do painel da plataforma). **Cliente**: título "Convite de <empresa>" e a empresa cliente. Um formulário só, com o e-mail do convite (somente leitura). Se o e-mail **não tem login**: seu nome, "Crie uma senha", **confirmar senha** e aceite dos termos. Se **já tem login** (`tem_login`): só a senha, com "Esqueci a senha". Convite inválido, usado, revogado ou vencido mostra "Convite indisponível" com os botões de entrar. Chama `POST /auth/convite/aceitar` |
| Esqueci a senha e Nova senha | `EsqueciSenha.jsx` | Pede o e-mail (resposta sempre igual) e, pelo link do e-mail (`/?redefinir=1`, token no fragmento da URL), define a nova senha, com **confirmar senha** |
| Termos de uso e privacidade (`/termos`) | `Landing.jsx` (`Termos`) | Texto ainda em aprovação (pergunta em aberto nº 6 do memo) |

- O endereço lê só `?convite=`, `?redefinir=` e os caminhos `/entrar` (entrar como cliente), `/entrar/colaborador`, `/entrar/empresa` e `/termos` (os links da landing apontam para eles, e o clique troca a tela sem recarregar), mais o fragmento `#access_token=` (nova senha). Os caminhos `/cadastro` e `/codigo` e os parâmetros `?codigo=` e `?confirmado=` deixaram de existir em 13/12/2026. Depois de ler, a barra de endereço é limpa. A navegação entre as telas é por estado, como no resto do sistema.
- **Sem confirmação de e-mail por link e sem cliente "sem empresa".** A identidade nasce já confirmada no aceite do convite (o link chegou no e-mail da pessoa), então não há tela de confirmação. Quem entra sem nenhum vínculo do tipo pedido vê o aviso amarelo da API (`403 sem_vinculo`): "Peça um convite…". O perfil no topo da landing e o botão "Entrar em uma empresa" saíram.
- O **token de identidade** (30 minutos) só aparece quando a pessoa tem 2 ou mais empresas: a tela "Escolha a empresa" o guarda na memória da aba e o devolve em `POST /auth/escolher`. A chave `suporte-identidade` do `sessionStorage` deixou de existir.
- **Visual do ClivDesk.** As telas públicas seguem o design system em `docs/designs/clivdesk-design-system.md` (fundo claro, verde-limão e preto, títulos em Manrope e texto em Open Sans, ícones `lucide-react` com traço de 1,5 px). O logo provisório é "Cliv" e "Desk" em texto. O rodapé das telas públicas (menos a landing, que tem rodapé próprio) diz "ClivDesk · um produto GS Grupo Silva". Desde 13/12/2026 o mesmo design system vale também nas telas internas (veja "Visual das telas internas" em "Sistema completo").
- A sessão fica no `sessionStorage` da aba (`suporte-sessao`): fechar a aba sai. A sessão vencida volta para a landing, e o aviso "Sua sessão terminou. Entre de novo." aparece dentro dela, acima do título (`main.jsx`).
- Se a resposta de login trouxer um `aviso`, a tela mostra "Atenção" e um botão "Continuar" (o código existe; a API de hoje não manda `aviso` no login).
- No ambiente local (modo de desenvolvimento), o rodapé tem "Ambiente local: entrar com JWT SSO", o segundo caminho de login.
- Estilos das telas públicas, menos a landing, em `publico.css` (design system do ClivDesk, só sob `.suporte.publico`). A landing tem estilo próprio (veja "Landing page"). As regras de senha e convite são as de `compartilhado/acesso.js`, as mesmas da API.
- **Layout dividido (passe "bolder", 13/12/2026).** `CartaoEntrada` (`web/src/publico/comum.jsx`) agora renderiza `<main class="publico-centro publico-dividido">`: o painel da marca (`PainelMarca`) à esquerda e o formulário à direita, sem moldura de cartão e com o título em 40px (`.publico-coluna-form`). Vale para todas as telas que usam `CartaoEntrada`: entrar como cliente, entrar como empresa, convite, esqueci a senha, nova senha e escolher empresa.
  - `PainelMarca` é um painel preto com canto de 28px e uma mancha verde-limão orgânica no canto superior direito (240 x 220 px). Traz a frase "Cada chamado com dono, prazo e histórico." (a palavra "prazo" com o marca-texto `.cd-marca-texto`) e a lista `.cd-card-chave` com "24h Básico", "48h Intermediário" e "72h Avançado". A nota abaixo da lista diz "Horas úteis: o prazo pausa em Aguardando cliente e pula os feriados."
  - Abaixo de 960px vira uma coluna: o painel fica compacto (frase em 28px e lista de prazos escondida) em cima do formulário.
  - Também no `publico.css`: o aceite dos termos do convite (`.publico-aceite`) foi corrigido, e o seletor `.cd-card-chave li span:not(.cd-card-chave-numero)` evita que a regra geral do `span` pinte os números do card-chave de branco e pequenos. Eles saem em verde-limão com 40px, como manda o design system.

### CNPJ nas telas

Cadastro com CNPJ, Etapa 1 (13/12/2026; desenho em `docs/designs/cadastro-cnpj.md`). Peças em `web/src/componentes/cnpj.jsx` (usadas pelo painel da plataforma e pelas telas internas); as regras (formato, dígitos, situação) vêm de `compartilhado/cnpj.js`, as mesmas da API. As telas só falam com a API: a consulta passa por `POST /cnpj/consultar` (painel da plataforma e telas da equipe, que exigem sessão desde 13/12/2026) ou pelas rotas de empresa (internas). O navegador nunca chama a Receita nem a BrasilAPI.

- **Campo com máscara.** `00.000.000/0000-00`, que também aceita letras (CNPJ alfanumérico, IN RFB 2.229/2024). Enquanto a pessoa digita, a tela formata e passa para maiúsculas.
- **Consulta ao completar 14 caracteres** (`useCampoCnpj`). Estados: digitando; inválido ("CNPJ inválido. Confira os números.", sem chamar a API); consultando ("Consultando a Receita…"); ok, com os **dados da Receita** que serão gravados (razão social, nome fantasia, situação, atividade, porte, capital social, natureza jurídica, endereço, telefone e e-mail da Receita; MEI e empresário individual sem telefone, e-mail e endereço completo); fora (a Receita não respondeu: `502 servico_cnpj`); e erro, com o botão "Tentar de novo".
- **Situação.** Etiqueta verde-sálvia para ATIVA, amarela para baixada, inapta, suspensa ou nula (irregular), e neutra quando não há dado. CNPJ irregular mostra um **aviso amarelo** ("A Receita mostra este CNPJ como baixada. Você pode continuar, mas confira se o número está certo."). O aviso não bloqueia o cadastro da empresa assinante no painel.
- **Receita fora do ar.** No painel ("Nova empresa") e em "Nova empresa cliente", a tela pede o **nome da empresa** digitado e segue. A empresa nasce só com o CNPJ, e a rotina de preenchimento completa os dados depois.
- **Nome de usuário e razão social.** O campo `nome` da empresa se chama "Nome de usuário" no painel ("Nova empresa") e em "Nova empresa cliente". Os perfis mostram o nome de usuário em destaque e a razão social embaixo (`GET /me` traz `conta.razao_social` e `empresa_cliente.razao_social`).
- **Um formulário só.** O cadastro de empresa e o do cliente final (com os dois passos "Passo 1 de 2" e "Passo 2 de 2") saíram. O CNPJ é o primeiro campo dos formulários internos "Nova empresa" (painel) e "Nova empresa cliente".
- **Senha.** As telas que criam senha (convite com "Crie uma senha" e "Nova senha") pedem **confirmar senha** ("As senhas não conferem."). A confirmação fica só na tela e não vai para a API. A dica diz "Pelo menos 8 caracteres, com letras, números e um caractere especial (ex.: ! @ # $ %)." A regra é `validarSenha` de `compartilhado/acesso.js`, a mesma da API.

Telas internas:

| Tela | Arquivo | O que faz |
| --- | --- | --- |
| Clientes › Empresas | `Clientes.jsx` (`Empresas`) | Coluna **CNPJ** (formatado, ou "Sem CNPJ") com a etiqueta "Irregular na Receita" quando for o caso. O nome da empresa abre a ficha. Quem tem `clientes.editar` vê "Nova empresa cliente" |
| Administração › Acessos de clientes | `Clientes.jsx` (`AcessosClientes`) | Só o Operador (Dono) usa; para os outros a tela diz "Só o Operador da conta convida clientes e cadastra empresas clientes." Lista as empresas clientes (CNPJ com a etiqueta de irregular, clientes com acesso, convites pendentes, "Convidar cliente") e os convites enviados (com "Revogar" nos pendentes). Botões "Convidar cliente" e "Nova empresa cliente". No convite, E-mail e Nome são obrigatórios na tela (desde 18/12/2026). Ao convidar, mostra o link para copiar quando o e-mail não saiu. Chama `GET`, `POST /convites-clientes` e `DELETE /convites-clientes/{id}` |
| Nova empresa cliente | `FichaEmpresa.jsx` (`NovaEmpresaCliente`) | O CNPJ vem primeiro e é obrigatório. Ao completar, mostra os dados da Receita e o aviso de irregular ("Se o bloqueio de CNPJ irregular estiver ligado nas configurações, a empresa não será salva."). O campo "Nome de usuário" é opcional: em branco, vale a razão social. Com a Receita fora do ar, o nome vira obrigatório. Contato do cliente opcional (rótulo mudou de "Contato do responsável" em 14/12/2026). Chama `POST /empresas-clientes/nova` |
| Ficha da empresa cliente (`{ nome: "empresa-cliente", id }`) | `FichaEmpresa.jsx` (`FichaEmpresaCliente`) | Exige `clientes.ver`. Com acesso a documentos, tem duas abas: **Dados da empresa** e **Documentos** (abaixo). Bloco "Dados da empresa" (nome, CNPJ e o bloco **Contato do cliente**: nome, e-mail e telefone da pessoa do lado do cliente) com "Editar" (`clientes.editar`), bloco **Colaborador responsável** (abaixo) e bloco "Dados da Receita": CNPJ, razão social, nome fantasia, situação (com a data), atividade principal (CNAE), porte, capital social, natureza jurídica, endereço, telefone e e-mail da Receita, a data da última consulta e "Informado por" (administrador, integração ou cliente). O botão **"Atualizar da Receita"** aparece só para o Operador (Dono; até 5 por hora por conta). Se o CNPJ foi informado pelo cliente (`cnpj_origem` = cliente, só em dados antigos), a ficha mostra o aviso "Este CNPJ foi informado pelo cliente ao entrar com o código. Confira se está certo." Com CNPJ e sem dados da Receita, diz que a consulta fica pendente e é completada sozinha |
| Administração › Sua empresa › Conta | `FichaEmpresa.jsx` (`FichaConta`) | Ficha da conta assinante: nome, **nicho**, CNPJ, contato do responsável e os mesmos "Dados da Receita". Só o Operador (Dono) vê; os outros leem "Só o Operador da conta vê os dados da conta." Só o Operador informa ou troca o CNPJ. Conta sem CNPJ mostra um aviso amarelo. "Atualizar da Receita" como na empresa cliente. A seção exige `admin.conta` e o módulo `conta` |
| Administração › Configurações gerais | `Configuracoes.jsx` | Chave **"Bloquear CNPJ irregular"** (`bloquear_cnpj_irregular`). Só aparece quando a API devolve o campo |
| Sininho de notificações | `componentes/notificacoes.jsx` | Mostra os avisos "CNPJ informado pelo cliente, confira" (só notificações antigas) e "Cliente com CNPJ irregular na Receita", com o nome da empresa cliente. Clicar abre a ficha da empresa (com `clientes.ver`) |

> Atenção (pendência antiga, não deste trabalho): a tela Clientes › Empresas (e `Clientes`) usa `GET /empresas` e `GET /clientes`, rotas que só existem na demonstração. Com a API real, a coluna CNPJ dessa tela fica sem dados; a tela "Acessos de clientes" usa `GET /convites-clientes` (com o CNPJ de cada empresa cliente) e funciona com a API real. Isso já valia para a coluna "Produtos" (veja a nota em "Sistema completo").

> A confirmar: a data "desde" da situação cadastral na ficha usa `dataCurta`, que formata no fuso de São Paulo. A API devolve `situacao_em` como ISO com hora (`2020-01-15T00:00:00.000Z`), então a tela pode mostrar o dia anterior. Não foi conferido no navegador.

**Demonstração.** A API em memória (`web/src/demo/apiDemo.js`) tem as mesmas regras com consulta falsa e sem rede: um CNPJ cuja raiz começa com **99** volta BAIXADA (irregular), com **98** é MEI (CPF mascarado, sem telefone nem e-mail) e com **97** simula a Receita fora do ar (`502 servico_cnpj`; o 97 existe **só na demonstração**). O resto volta ATIVA com uma empresa de exemplo. Os dados de exemplo ganharam CNPJ nas empresas clientes (uma baixada, uma alfanumérica, uma sem CNPJ e uma com CNPJ informado pelo cliente e sem dados), a ficha da conta, dois avisos de CNPJ no sininho da Gabriela e a chave "Bloquear CNPJ irregular". O roteiro "Como testar" da demonstração ganhou o item CNPJ. A versão dos dados da demonstração (`VERSAO`) subiu para 5: quem já tinha a demonstração aberta recomeça com os dados novos. A demonstração tem os convites de clientes em memória, sem e-mail; não tem convites de equipe nem o painel da plataforma.

### Landing page

Refeita em 13/12/2026 com a Taste Skill 2.5.1, a pedido do dono do produto. Código em `web/src/publico/Landing.jsx`, que exporta `Logo`, `Landing` e `Termos`.

- **Seções, em ordem:** hero (título, os três botões e a fila do ClivDesk sobre um efeito de vidro, com o resumo do chamado 1042); "A fila e o chamado aberto na mesma tela"; "Prazos que contam só o horário comercial" (calendário); "Recursos para a equipe de suporte" (distribuição de chamados em rodízio, chat com chatbot (já fora das telas; veja Pendências), satisfação e anexos); "Nota interna fica na equipe"; "Perguntas frequentes"; e o rodapé, com o convite final, os links de produto e de acesso e "Termos de uso e privacidade".
- **Botões.** Principal "Entrar como empresa" (`/entrar/empresa`) e secundários "Entrar como colaborador" (`/entrar/colaborador`) e "Entrar como cliente" (`/entrar`). No topo: "Recursos" (menu com atalhos para as seções), "Entrar como cliente", "Entrar como colaborador" e "Entrar como empresa". Não há botão de cadastro nem de código (decisão 0018). O convite final do rodapé se chama "Acesso por convite" e a pergunta "Como a minha empresa começa a usar?" explica que o Grupo Silva cadastra a empresa. No celular, o topo vira um botão de menu.
- **Sem o topo e o rodapé das outras telas.** A landing traz topo e rodapé próprios. `Publico.jsx` devolve a `Landing` sozinha, sem o `header.publico-topo` e o `footer.publico-rodape` de `.suporte.publico`. As outras telas públicas mantêm os dois.
- **Aviso.** O `aviso` (por exemplo, sessão vencida) aparece numa linha acima do título do hero.
- **Kit da skill, carregado sob demanda.** O kit da Taste Skill está copiado, sem mudanças, em `web/public/taste/` (cerca de 811 KB). O CSS da página fica em `web/public/landing/landing.css`. `web/public/landing/share.jpg` é a imagem de compartilhamento (`og:image`) e `web/public/favicon.svg` é o ícone da aba.
- **`useKitTaste()`** (em `Landing.jsx`) carrega o kit **só enquanto a landing está montada**. Ao montar, põe atributos em `<html>` (`data-type="software"`, `data-radius`, `data-ground`, `data-buttons`, `data-motion`), as metas `site-kind` e `page-type` e o título "ClivDesk: sistema de chamados para equipes de suporte", injeta os CSS e importa os scripts de `/taste/`. Ao desmontar, remove tudo e restaura os atributos e o título. As outras telas, públicas e internas, não recebem nada do kit.
- **`web/index.html`.** `lang="pt-BR"`, descrição, metas `og:` e `twitter:`, favicon, `theme-color` e Google Fonts (Manrope, Open Sans e JetBrains Mono; a última só nos trechos de interface da landing).
- **Demonstração e biblioteca.** `web/vite.demo.config.js` e `web/vite.lib.config.js` usam `publicDir: false`: o kit e o resto de `web/public/` não entram na demonstração em HTML nem na biblioteca embutível. Só o build normal (`web/dist/`) leva essa pasta.
- **Verificação da skill.** O gate terminou em OPEN, com 1 falha aberta e 4 exceções registradas em `web/.taste-skill/waivers.json`. A falha: o diagrama de rodízio acende ao aparecer na tela, em 1440 px. A pasta `web/.taste-skill/` (histórico, gate, fotos e perfis do Chrome) está no `.gitignore`.
- > Divergência do planejado: exceção ao design da skill. Manrope e Open Sans foram mantidas por serem do design system do cliente (`docs/designs/clivdesk-design-system.md`).
- > Atenção: limitação conhecida. Os contextos WebGL do efeito de vidro não são liberados de forma explícita quando a pessoa sai da landing.
- > A confirmar: o `canonical` da página só entra quando o domínio de produção existir (comentário em `web/index.html`).

### Painel da plataforma

Desde 13/12/2026 (decisão `docs/decisoes/0018-cadastro-interno-sem-administrador.md`). Código em `web/src/painel/PainelPlataforma.jsx`, usado por `web/src/main.jsx` quando a sessão tem `plataforma: true` (o gestor do produto entrou em "Entrar como empresa"). Fala só com a API (`/plataforma/*` e `POST /cnpj/consultar`, em `docs/api.md`) por `plataformaApi` e `cnpjApi` de `web/src/api/cliente.js`. Renova a sessão por `POST /plataforma/renovar` e, se ela vencer, volta à landing com "Sua sessão terminou. Entre de novo."

| Parte | O que faz |
| --- | --- |
| Barra do topo | "Painel da plataforma", o nome e o e-mail do gestor ("Gestor do produto") e "Sair" |
| Empresas assinantes | Tabela com Empresa (nome, razão social e nicho), CNPJ, Situação (etiqueta da Receita), **Operador** (nome e e-mail de quem aceitou, ou "Convite pendente" / "Convite vencido" com o e-mail, ou "Sem Operador"), Equipe, Clientes e Criada em. Sem Operador, mostra "Reenviar convite" (`POST /plataforma/contas/{id}/convite-dono`) |
| Nova empresa | Formulário com o CNPJ (máscara e dados da Receita, como em "CNPJ nas telas"), "Nome de usuário" da empresa (opcional: em branco, vale a razão social; obrigatório com a Receita fora do ar), **nome e e-mail do Operador** (recebe o convite) e dados opcionais (nicho e contato: nome, e-mail e telefone). Botão "Cadastrar e convidar o operador" (`POST /plataforma/contas`). CNPJ irregular só mostra aviso |
| Resultado do convite | Cartão "<empresa> cadastrada." com o link do convite, "Copiar link" e se o e-mail saiu. Com o envio de e-mail desligado, diz para mandar o link ao Operador. O link vale 7 dias |

> Atenção: o painel não mostra chamados, clientes nem configuração das empresas. Só cadastra e acompanha quem aceitou o convite. Não há desativar empresa nem editar dados dela por aqui.

> A confirmar: o painel não foi aberto no navegador com a API real nesta mudança. O build do Vite passa; o fluxo da API é coberto por `tests/api/login.test.mjs`.

## Telas do cliente

Desde 14/12/2026 a área do cliente final tem **menu lateral** (`web/src/telas/cliente/ShellCliente.jsx`), no lugar da antiga barra superior (`BarraTopo`, que saiu de `SuporteTickets.jsx`). A estrutura usa as mesmas classes do `<Shell>` do time (`sistema.css` e `clivdesk.css`). A barra lateral mostra o logo do ClivDesk e o nome e logo da empresa assinante (a que presta o suporte). O topo tem o menu (só no celular), a troca de empresa, o sininho, o perfil da empresa cliente (nome de usuário em destaque, razão social embaixo e o nome da pessoa) e "Sair". A tela inicial do cliente passou a ser o Início (antes era a Central de ajuda).

| Item do menu | Tela (nome no contexto) | O que mostra |
| --- | --- | --- |
| Início | `inicio` (`InicioCliente.jsx`) | Boas-vindas com o nome de usuário da empresa cliente (definido pelo Operador; sem ele, a razão social) e a razão social embaixo, mais atalhos para as outras seções |
| Solicitar serviço | `servico` (`TelasGenericas.jsx`) | Tela genérica por enquanto: "Em breve você vai poder solicitar serviços por aqui." Pedido do usuário em 14/12/2026 |
| Solicitar chamado | `meus`, `abrir` e `detalhe` | Os chamados que já existiam: Meus chamados, Abrir chamado e Detalhe do chamado (abaixo). O item fica ativo nas três telas |
| Contatos | `contatos` (`ContatosCliente.jsx`) | **Só na demonstração** (o item usa `soDemo` e some quando `me.demonstracao` é falso; no sistema real a tela `contatos` do cliente cai na Central de ajuda). Fica no grupo "Pedidos", depois de Solicitar chamado. Veja "Contatos do cliente (só na demonstração)" |
| Meus documentos | `documentos` (`MeusDocumentos.jsx`) | As pastas da empresa cliente e os arquivos de cada uma (veja abaixo) |
| FAQ | `central` (`CentralAjuda.jsx`) | A Central de ajuda (abaixo), com o nome de FAQ no menu |

> Divergência do planejado: o desenho previa "Solicitar chamado" como tela genérica. No código ele leva aos chamados que já existiam.

O `<MenuSuporte>` embutível continua usando `TelasCliente`; só o menu lateral é novo. `TelasCliente` mostra `ContatosCliente` só quando `me.demonstracao` é verdadeiro.

### Meus documentos

Fase 1 (desenho: `docs/designs/meus-documentos.md`). A tela usa o componente `NavegadorDocumentos` (`web/src/componentes/documentos.jsx`), o mesmo da ficha da empresa cliente para a equipe. Rotas em `docs/api.md` ("Meus documentos").

- **Explorador em tabela**, no estilo do Onvio: uma tabela só, com as pastas e os arquivos da pasta aberta (pastas primeiro). Clicar na linha de uma pasta abre ela na mesma tabela. Na raiz aparecem só as pastas, porque todo documento mora numa pasta.
- **Caminho e Voltar:** na barra do topo do quadro fica o caminho clicável "Documentos › pasta › subpasta", com uma seta de voltar ao lado. O rodapé mostra a quantidade de pastas e arquivos e o último envio.
- **Colunas:** Nome, Modificado em, Enviado por, Tamanho e Ações. Na linha de pasta, Tamanho mostra a quantidade de arquivos (contando as subpastas). Até 640 px de largura, só Nome e Ações ficam na tabela; data e tamanho aparecem embaixo do nome.
- **Envio:** botão de envio (até 10 arquivos por vez). Não há mais área fixa de soltar: ao **arrastar arquivos** sobre a pasta aberta, um aviso aparece por cima da tabela. Estado vazio: "Nenhum arquivo nesta pasta ainda". Baixar usa o link assinado de 5 minutos.
- **Nova pasta** cria dentro da pasta aberta (ou na raiz). Renomear, mover e lixeira de pasta extra aparecem na linha da pasta e, com ela aberta, no topo.
- **Ações por arquivo:** renomear, mover (para outra pasta da mesma empresa) e mandar para a lixeira. Para o cliente, a confirmação avisa que "só a equipe consegue restaurar".
- **O que aparece depende de `permissoes`**, devolvido junto com a árvore. A pessoa da empresa cliente vê, baixa, envia, renomeia, move e manda arquivos para a lixeira. Não cria pasta, não vê a aba Lixeira e não restaura. Todas as pessoas da empresa veem os mesmos arquivos.
- **Equipe** (ficha da empresa cliente): além disso, cria pastas extras e renomeia, move ou manda para a lixeira as pastas extras (a pasta do modelo não tem essas ações; a API responde `409 pasta_do_modelo`), e tem a aba **Lixeira** (restaurar e, só o Operador, apagar de vez).

**Telas da equipe para Meus documentos:**

| Tela | Arquivo | O que mostra |
| --- | --- | --- |
| Administração › Documentos › Modelo de pastas | `web/src/sistema/ModeloPastas.jsx` (`Administracao`, em `Admin.jsx`, grupo "Documentos") | Só o Operador (papel Dono; a seção pede `admin.conta` e tem a marca `soDono`). Os outros leem "Só o Operador da conta cuida do modelo de pastas." Árvore editável: nova subpasta, renomear, mover e arquivar. Mostra o alcance ("Vale para todas as N empresas clientes e para as que forem cadastradas depois") e confirma o arquivamento. Chama `GET /documentos/modelo` e as rotas `/documentos/modelo/pastas*` |
| Clientes › empresa › aba Documentos | `FichaEmpresa.jsx` (`FichaEmpresaCliente`) com `NavegadorDocumentos` | Aparece para quem tem `documentos.ver`, `documentos.gerenciar`, para o Operador ou para o colaborador responsável da empresa. Mesma tela de pastas do cliente, com as ações que a API permitir (`permissoes`) e a aba **Lixeira** |
| Clientes › empresa › Colaborador responsável | `FichaEmpresa.jsx` | Lista da equipe ativa (`GET /usuarios?por_pagina=100`) e "Salvar" (`PATCH /empresas-clientes/{id}` com `colaborador_responsavel_id`). Só troca quem tem `clientes.editar` e (`documentos.gerenciar` ou é o Operador); os outros só leem o nome. O texto explica que ele envia e organiza os documentos mesmo sem a permissão de gerenciar |

> Atenção: a tela de Modelo de pastas diz "Configurações › Modelo de pastas" no estado vazio da empresa; no menu, a seção está em Administração › Documentos.

> Atenção: a lista do Colaborador responsável usa `GET /usuarios?por_pagina=100`. Não escala para mais de 100 usuários (a mesma pendência de responsáveis e membros de fila).

Outras telas do cliente:

| Tela | O que mostra |
| --- | --- |
| Central de ajuda | Busca nas perguntas frequentes do produto da empresa do cliente (`GET /artigos`) e nos links sugeridos das categorias, bloco "Perguntas frequentes" por seção, atalhos por categoria, até 3 chamados abertos mais recentes e botão "Abrir chamado". Cada pergunta abre e mostra a resposta, o link do tutorial (se houver) e "Isso ajudou?" (Sim/Não). Abrir a pergunta conta uma visualização |
| Abrir chamado | 3 passos: categoria (com artigos sugeridos e até 5 perguntas do FAQ ligadas à categoria), assunto e descrição (com artigos relacionados e até 5 perguntas do FAQ parecidas com o assunto, enquanto digita), campos extras e anexos (até 10). A mensagem de deflexão aparece acima de "Enviar chamado". A confirmação mostra o número e "Previsão de retorno até ..." |
| Meus chamados | Lista com número, assunto, status e última atualização, com abas Abertos e Fechados, paginada (20 por página) |
| Detalhe do chamado | Status, previsão, trâmites com anexos (veja "Trâmites do chamado", em "Mudanças nas telas existentes"), caixa "Escrever um trâmite para a equipe" acima da lista. Em Resolvido: "Confirmar solução" e "Reabrir" (com motivo). Em Fechado: "Abrir novo chamado" |

Regras vistas pelo cliente:

- O status usa linguagem própria: "Aguardando cliente" aparece como "Aguardando sua resposta".
- Nota interna, histórico e eventos nunca aparecem.
- O cliente não escolhe prioridade.
- Em Resolvido não há caixa de resposta: ele confirma ou reabre.

## Telas do time (atendente e gestor)

Desde 18/12/2026 (decisão 0022) "atendente" é o Colaborador e "gestor" é o Operador: não há outro papel na equipe.

Os níveis aparecem com o nome (Básico, Intermediário e Avançado). Veja `docs/arquitetura.md`.

> Divergência do planejado: a antiga "Fila de atendimento", com abas por fila, foi substituída pela tela Chamados (decisão 0012).

| Tela | O que mostra |
| --- | --- |
| Chamados (`Fila.jsx`) | Um bloco só, com todos os chamados que a pessoa pode ver. Visualização Lista ou Quadro (veja "Sistema completo"). Quatro cartões de resumo no topo (só na Lista) e tabela com colunas que ordenam (veja "Chamados" em "Sistema completo"). Filtros dentro da tela: busca, situação (Em aberto, Todos ou cada status), fila, prioridade, prazo (SLA) e responsável; em "Mais filtros": nível, categoria, empresa e criado de/até. "Limpar filtros" zera tudo. Ordenada pelo vencimento mais próximo e paginada (50). Por padrão mostra só abertos. Não há mais abas por fila |
| Detalhe do chamado | Resumo (empresa, status, nível e fila, prioridade e responsável editáveis, SLA). Ações: Assumir, Escalar (nível e motivo), Resolver (mensagem de solução) e, só para quem tem a permissão `chamados.encerrar` (`pode()`), Encerrar (motivo). Aba "Trâmites" (veja "Trâmites do chamado", em "Mudanças nas telas existentes"), com a caixa de escrever nos modos "Resposta ao cliente" e "Nota interna" (sem seletor de resposta padrão desde 10/12/2026), opção "Aguardar resposta do cliente" e anexos. Lateral: cliente, outros chamados da empresa e histórico de eventos. O histórico traduz nível e status para os nomes, e o cabeçalho não repete o nome quando a fila tem o mesmo nome do nível |

SLA na lista de chamados: a cor vem com ícone e texto (no prazo, perto de vencer, vencido ou pausado). O "tempo restante" é a diferença em horas corridas até o vencimento, como aproximação. O vencimento em si é calculado em horas úteis pelo banco.

### Cargos, carteira e chamado: o que as telas já fazem e o que ainda não

Desde 17/12/2026 a API tem cargos, carteira de clientes e a regra de quem responde chamados (decisões `docs/decisoes/0019-cargos-carteira-e-pm.md` e `docs/decisoes/0021-quem-responde-contatos-e-chamados.md`). O que existe nas telas:

- **Equipe e convites com cargos** (`Admin.jsx`): veja "Equipe" na Administração, abaixo. A tela de Convites já envia `cargo_ids`, então convidar equipe pela tela deixou de devolver `400`.
- **Contatos** (só front): veja "Contatos" abaixo.

O que **ainda não** existe:

- Não há tela para a carteira de uma empresa cliente (`PUT /empresas-clientes/{id}/atendentes`). A ficha da empresa cliente continua só com o bloco "Colaborador responsável" (Meus documentos), que não é a carteira.
- As telas de **Chamados só usam `pode_responder` na caixa de escrever dos trâmites** (`soNota` em `web/src/componentes/conversa.jsx`, desde 18/12/2026): quem não tem o cargo Encarregado vê só "Escrever nota interna", sem o seletor "Resposta ao cliente", com o aviso "Só quem tem o cargo Encarregado responde ao cliente." Elas ainda **não usam `pode_designar`, `designaveis` nem `responde` de `GET /me`**: os botões de assumir e resolver e a lista de responsáveis aparecem para quem não tem cargo de chamados, e a API responde `403` (ou `400` na troca de responsável) com a explicação. > A confirmar: se o botão Assumir e a lista de responsáveis do detalhe já escondem o que o cargo não permite; o código lido só mostra `pode_responder` na caixa de escrever.
- A tela de abrir chamado do cliente ainda pede a categoria no primeiro passo (a API já aceita chamado sem categoria). O assunto livre vem na Parte C.
- A seção Distribuição não mostra a regra `carteira` nem o campo `atende_chamados` dos membros.
- A API de trâmites (Parte B, 17/12/2026: data esperada, prorrogação do prazo e resposta por e-mail) **ainda não tem tela**. Nenhum arquivo de `web/src` usa `expectativa_cliente_em`, `prorrogacoes`, `POST /tickets/{id}/prorrogar` nem `GET /emails-recebidos`. O formulário de abrir chamado não envia a data esperada, o detalhe do chamado não mostra prazo original, prorrogações nem a origem das mensagens, e a configuração `prorrogacao_visivel_cliente` não tem controle. O sino mostra o código do tipo (`prazo_prorrogado`, `email_recusado`) por falta de texto. A prévia `docs/designs/previas/chamado-tramites.html` foi aprovada e só a lista de trâmites e a caixa de escrever foram construídas (17/12/2026, veja "Trâmites do chamado"): o resto da Parte C ainda não existe.
- A aba Contatos **não** será substituída pelo chamado em trâmites. Contato e chamado são dois canais, cada um com os seus responsáveis (decisão 0021). O back-end de Contatos não existe (veja "Contatos (contrato, ainda não implementado no servidor)" em `docs/api.md`); o back-end antigo ficou guardado na branch `guardado/contatos-pm`.

> Divergência do planejado: o texto de 16/12/2026 dizia que a aba Contatos seria substituída pelo chamado em trâmites (Parte C). Não vale mais.

> Correção (17/12/2026): `Fila.jsx`, `DetalheTime.jsx` (mostra "Sem categoria") e `DetalheCliente.jsx` agora conferem se a categoria é nula, então um chamado aberto pela API sem categoria (`categoria: null`) não deixa mais a tela em branco. O botão "Abrir novo chamado" do cliente também usa `categoria?.id`. A tela de abrir chamado ainda exige categoria.

> A confirmar: a demonstração (`web/src/demo/apiDemo.js`) tem os cargos e a regra de quem responde chamados (`responde`, `pode_responder`, `pode_designar`, `designaveis`), mas **não tem carteira de clientes**: `na_carteira` é sempre falso e a visibilidade do atendente só usa as filas.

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

- Usa a prop `api` do `SuporteTickets` com uma API em memória (`web/src/demo/apiDemo.js`) que imita a real: perfis e visibilidade, transições de status, SLA em horas úteis (fuso fixo -03:00), pausa em "Aguardando cliente", escalação, reabertura, nota interna escondida do cliente, mascaramento de senhas e chaves, notificações e um job de SLA que roda a cada chamada.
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

## Sistema completo (protótipo)

> Atenção: protótipo navegável. A **fase 1 do back-end já existe** (papéis, equipe, status e pausas, políticas e dados da conta, avaliação do chamado, log de acessos e auditoria). A **fase 2 também existe** (chat ao vivo com fila, chatbots e avaliação do chat). A **fase 3 também existe** (Início, indicadores e relatórios na mesma tela, e exportação). A **base de conhecimento (FAQ por produto) também existe** no back-end. O resto (clientes, e-mail recebido, tokens e webhooks) continua só na demonstração. Decisão em `docs/decisoes/0009-sistema-completo-prototipo.md`. No modo real, as telas aparecem conforme o campo `modulos` de `GET /me`; na demonstração, todas aparecem.

Pedido do Felipe em 01/12/2026: um sistema de atendimento completo, com referências de outro help desk, sem copiar. Como abrir: `docs/como-rodar.md` (demonstração).

### Estrutura

- **Menu lateral** (`web/src/sistema/Shell.jsx`), com o mesmo desenho do menu do cliente desde 16/12/2026: Início; "Suporte" (Chamados e Contatos; o item Chat ao vivo saiu em 18/12/2026); "Gestão" (Clientes, Relatórios); e, preso no pé, Base de conhecimento e Administração. O grupo da tela atual já vem aberto. Cada item só aparece se o papel do usuário tem a permissão. Na barra superior: busca global (menus e `#número` do chamado), status do atendente (online, pausa com motivo ou offline) e sininho.
- Menu, seções de Configurações e telas aparecem conforme `me.modulos` (`temModulo(modulo)` no contexto, em `web/src/contexto.jsx`) e conforme a permissão do papel (`pode`). Item sem módulo associado aparece sempre. Desde 18/12/2026 os módulos `chat` e `chatbots` estão desligados nas telas, mesmo na demonstração: `MODULOS_FORA_DAS_TELAS` e `moduloLigado`, em `web/src/contexto.jsx`, são o único ponto que liga e desliga. A API, as tabelas e o código de `sistema/Chat.jsx` e `sistema/ChatsFlutuantes.jsx` continuam. Módulos do back-end de hoje: `chamados`, `kanban`, `papeis`, `equipe`, `status`, `politicas`, `conta`, `avaliacoes`, `auditoria`, `chat`, `chatbots`, `inicio`, `relatorios`, `artigos`, `distribuicao`, `acesso` (login próprio: convites, desvincular, Dono e códigos de clientes) e `cargos` (cargos e carteira, desde 17/12/2026; nenhuma tela confere esse módulo em `me.modulos`: a Equipe chama `GET /cargos` direto). Com a API real, o time abre no Início. Meus documentos não tem módulo em `modulos` (a confirmar: veja `GET /me` em `docs/api.md`); as telas dele se guiam pelas chaves `documentos.*` e pelas `permissoes` da própria API de documentos.
- A tela atual no contexto virou `{ nome, id?, preset?, secao? }`, com `navegar()` e `pode(permissao)`. `GET /me` ganhou `papel`, `permissoes_sistema`, `status` e `demonstracao`.

### Visual das telas internas

Desde 13/12/2026 as telas internas seguem o design system do ClivDesk (decisão 0016; `docs/designs/clivdesk-design-system.md`).

- **Estilos.** `web/src/clivdesk.css` é importado em `SuporteTickets.jsx` depois de `sistema/sistema.css` (e também em `publico/Publico.jsx`). Ele traz os tokens do ClivDesk sob `.suporte`, remapeia as variáveis antigas (`--cor-marca` passa a ser o green-deep `#075101`) e sobrepõe botões, campos, abas, etiquetas de status e de SLA, cartões (canto de 16 px e sombra), barra lateral preta com item ativo em verde-limão, topo, tabelas, quadro, chat, administração e regras de celular. `estilos.css` e `sistema.css` continuam como base.
- **Cor da conta.** `SuporteTickets.jsx` não aplica mais `--cor-marca` inline. A cor `marca_cor` vale só no `<MenuSuporte>`.
- **Logo.** `Logo` e `Etiqueta` (`componentes/marca.jsx`) aparecem na barra lateral (`sistema/Shell.jsx`) e no topo do cliente, com o nome e o logo da conta ao lado (`.marca-conta`).
- **Títulos.** `Cabecalho` (`componentes/comuns.jsx`) mostra o título da tela sem marca-texto (mudança de 15/12/2026, a pedido do usuário). O marca-texto fica só nas telas públicas.
- **Ícones.** `sistema/icones.jsx` mapeia os nomes para componentes `lucide-react` (tamanho 18, traço 1,5). Emojis e símbolos de texto foram trocados por ícones Lucide ou removidos. Os ícones de status e de SLA ficam em `componentes/comuns.jsx` (`IconeStatus`); `STATUS_ICONE` saiu de `util/formato.js`. As estrelas da avaliação são o ícone `Star`.
- **Demonstração.** `web/demo.html` carrega Manrope e Open Sans pelo Google Fonts; o título é "ClivDesk · demonstração".
- **Tamanhos maiores (passe "bolder", 13/12/2026).** Em `web/src/clivdesk.css`, o título de página (`.suporte h1`) passou de 32/40 para 40/48, com espaçamento entre letras de -.02em; no celular continua 26/32. O número dos indicadores (`.suporte .kpi-valor`) passou de 28/36 para 36/40, também com -.02em.
- Nenhum emoji nos botões: o "Voltar" do `Cabecalho` usa o ícone `ArrowLeft` e a janela flutuante do chat (fora das telas desde 18/12/2026) usa `Maximize2` para abrir o Chat ao vivo (13/12/2026).

### Mapa do menu

| Grupo | Itens | Permissão |
| --- | --- | --- |
| Início | Atalhos, indicadores e meus chamados (personalizável) | Time (módulo `inicio`) |
| Chamados | Item único, sem submenus. Três abas, "Sem responsável", "Com responsável" ("Comigo" para quem não tem `chamados.ver_todos`) e "Todos", com filtros dentro da tela e visualização Lista ou Quadro. O item "Meus chamados" saiu do menu em 10/12/2026 | Existe no real |
| Chat ao vivo | Saiu das telas em 18/12/2026: a conversa com o cliente é em Contatos. O item continua em `Shell.jsx`, atrás do módulo `chat`, desligado em `web/src/contexto.jsx` | `chat.atender` (sem efeito nas telas) |
| Clientes | Clientes, Empresas, Importar clientes. A ficha da empresa cliente tem a aba Documentos (Meus documentos) e o bloco Colaborador responsável | `clientes.ver`; importar: `clientes.editar`; aba Documentos: `documentos.ver`, `documentos.gerenciar`, Operador ou colaborador responsável da empresa |
| Contatos | Item único (tela `contatos`). Conversas do dia a dia entre o cliente e o time. **Só front, com dados de exemplo** (ícone de balão de conversa) | Todo o time vê (sem permissão própria); responde o responsável e a PM do cliente (cargo de contatos) |
| Relatórios | Item único. Indicadores e relatórios na mesma tela, com abas (Chamados, Satisfação e Canais e acessos; a aba Chat ao vivo está oculta desde 18/12/2026) e "Exportar dados" dentro de cada aba | `relatorios.ver`; aba Satisfação: `satisfacao.ver`; exportar: `relatorios.exportar`. Existe no real (módulo `relatorios`) |
| Base de conhecimento | Artigos (perguntas e respostas por produto) | `artigos.editar` para criar, editar e apagar; quem não tem só lê. Existe no real (módulo `artigos`) |
| Administração | Item único, sem submenu na lateral (tela `{ nome: "admin" }`). Abre a tela de configurações, que tem o menu interno dela (`admin-nav`, em `Admin.jsx`): Equipe (usuários e acessos, papéis e permissões), Estrutura (filas, categorias, prazos, horários e feriados), Sistema (políticas de chamados, configurações gerais), Documentos (Modelo de pastas, só o Operador). Em Chamados também ficam as seções **Distribuição** (`admin.estrutura`, módulo `distribuicao`) e **Equipe e pausas** (`chat.supervisionar`; desde 18/12/2026 não depende do módulo `chat`). Personalizar chat e Chatbots (grupo Atendimento online) saíram das telas com os módulos `chat` e `chatbots` | O item aparece com pelo menos uma destas: `admin.equipe`, `admin.estrutura`, `admin.conta`, `admin.logs`, `chatbot.editar`, `chat.supervisionar` (campo `algumaPerm` do grupo). Dentro da tela, cada seção segue a permissão dela |

O grupo "Satisfação" saiu do menu: as avaliações estão na aba Satisfação de Relatórios e os chatbots saíram das telas (18/12/2026). As telas antigas (`indicadores`, `personalizados`, `exportar`, `avaliacoes`, `relatorio`, `kanban`, `chatbots`, `chat-equipe`) ainda abrem, mas redirecionam para os novos lugares (`SuporteTickets.jsx`).

### Módulos

- **Início** (`Painel.jsx`): atalhos, indicadores, gráfico e meus chamados. Os 16 KPIs (cada um com definição e comparação com o período anterior) também aparecem em Relatórios. Com a API real, usam `GET /inicio` e `GET /painel`. As definições ficam em `compartilhado/metricas.js`; veja `docs/arquitetura.md`.
  - **Início personalizável.** O botão "Personalizar" (com o ícone de ajustes) deixa cada pessoa escolher atalhos, indicadores (qualquer um dos 16) e blocos (gráfico e meus chamados). A escolha fica salva no navegador (`localStorage`, chave por conta e usuário), não na conta: troca de computador ou navegador volta ao padrão.
  - **Padrão do atendente** (sem `chamados.ver_todos`): primeira fileira de atalhos, TMR, SLA, gráfico e meus chamados. **Padrão da supervisão:** 8 indicadores (criados, resolvidos, backlog, SLA, TMR, TMPR, CSAT e FCR).
  - "Meus chamados em aberto" mostra só Novo, Em atendimento e Aguardando cliente.
  - O contador do menu (meus abertos, aguardando, sem responsável e vencidos) consulta `GET /inicio/contadores` a cada 10 segundos.
  - Sem o módulo `chat` (desligado em 18/12/2026), somem o atalho "Fila do chat" e os indicadores só do chat (TME, TMA e abandono).
- **Contatos** (`sistema/Contatos.jsx`, `sistema/ContatoConversa.jsx` e `sistema/AssuntosContato.jsx`; 16/12/2026, refeito em 17/12/2026 a pedido do usuário): conversa leve do dia a dia entre o cliente e o time. O chamado é documento (nível, prazo, SLA); o contato é conversa. Decisão 0021.
  - **Só front.** Não há rota, tabela nem e-mail no servidor (contrato em `docs/api.md`, "Contatos (contrato, ainda não implementado no servidor)"). No sistema real, `sistema/contatosExemplo.js` responde às rotas `/contatos` no navegador, com clientes e colegas fictícios, e guarda as mudanças no `sessionStorage` da aba (chave `clivdesk-contatos-exemplo-4:<id>`). A tela avisa: "Dados de exemplo. O que você fizer aqui não é salvo no sistema nem enviado a ninguém." Na demonstração, as rotas vêm de `web/src/demo/rotasContatos.js`. As regras são as mesmas, nos dois lugares.
  - **Entrega e carteira (17/12/2026).** O contato do cliente chega na **PM da carteira do cliente**. Com duas PMs, na que tem menos contatos abertos (empate: a ordem da carteira). Cliente sem PM: contato sem responsável, com a etiqueta "Cliente sem PM" na tabela; quando a carteira ganha uma PM, o contato vai para ela na próxima leitura, com o aviso "<Nome curto> entrou na conversa". Na demonstração a carteira vem de `carteiraPorIndice` (`rotasContatos.js`: as empresas se dividem entre as PMs pelo índice e a última fica sem PM). Nos dados de exemplo do sistema real (`contatosExemplo.js`), se a pessoa é PM os 4 primeiros clientes são dela, a Juliana Souza fica com os outros e o Gustavo Reis fica sem PM. A chave do `sessionStorage` passou a `clivdesk-contatos-exemplo-4:<id>`.
  - **Tabela do time.** A tela abre na aba **Meus contatos** (contatos em aberto em que a pessoa é a responsável); a aba "Todos" fica a um clique. Abas: Meus contatos, Em aberto, Resolvidos e Todos. Cartões: Em aberto e Resolvidos (30 dias) filtram ao clique; Aguardando nós e Tempo médio até resolver só informam. Filtros: busca (nome, empresa, assunto ou #número), assunto, responsável (inclui "Sem responsável"), quem pediu (cliente ou time) e o seletor "Ordenar". Colunas: Nº, Nome (cliente e empresa), Assunto (com a etiqueta de prioridade e "Pedido pelo cliente" ou "Pedido pelo time"), Mensagem, Data do contato, Última mensagem (tempo relativo e quantas mensagens), Responsável e Situação. Quando o cliente não tem PM, no lugar do nome do responsável a tabela mostra a etiqueta "Cliente sem PM" (`sem_pm`; dica: "O Operador põe uma PM na carteira deste cliente."). Ordena pelo cabeçalho. Linhas novas ou que esperam o time ficam destacadas. Clicar na linha abre a conversa.
  - **Conversa em balões, na gaveta.** Painel lateral que parece um chat: topo fixo (assunto, número, cliente e empresa, responsável e data) e caixa de resposta fixa no pé. As mensagens do **time ficam à direita** (verde-claro) e as do cliente à esquerda, agrupadas por pessoa (até 5 minutos entre elas) e separadas por dia ("Hoje", "Ontem", "16 de dezembro"). Enter envia; Shift + Enter quebra a linha; a caixa cresce até 6 linhas. O botão de três pontos tem "Enviar e resolver". O envio aparece na hora ("enviando…"); se falhar, mostra "Não enviado" e "Tentar de novo". O texto escrito e ainda não enviado fica guardado por pessoa e contato enquanto a página está aberta. A conversa se atualiza a cada 10 segundos (só com a aba visível); com a rolagem acima do fim, aparece "Novas mensagens". Senha ou chave digitada é avisada e ocultada ao enviar. No pé de cada mensagem do time, um ícone diz se o cliente foi avisado por e-mail. Anexos aparecem como link com o nome do arquivo.
  - **Avisos de sistema** entram na conversa, em linha pequena com ícone e hora: "<Nome curto> entrou na conversa" (quando o contato chega na PM do cliente, ao ser transferido ou quando a carteira ganha uma PM), "<Quem> transferiu este contato de <A> para <B>", "Contato resolvido" e "Contato reaberto". Nome curto é "Felipe S.". O aviso "saiu da conversa" deixou de existir: o contato não fica mais sem responsável por escolha.
  - **Ações no topo da conversa:** **Designar** (menu suspenso com a equipe que responde contatos; só quando `pode_designar`, isto é, só para a PM do cliente; "Deixar sem responsável" saiu em 17/12/2026), **Resolver** e, depois de resolvido, **Reabrir** (só quando `pode_responder`). Responde o responsável e a PM do cliente; Operador, Gestor e outra PM não transferem (a API de exemplo devolve "Só a PM do cliente transfere este contato."). Sem poder responder, a caixa é trocada por um texto: "<Nome> responde este contato." ou "Seu cargo não responde contatos. O Operador define os cargos em Administração, Usuários e acessos."
  - **Novo contato** (botão no topo, só para quem tem cargo de contatos): gaveta com "Com quem" (busca o cliente por nome, e-mail ou empresa), "Sobre o quê" (assunto e responsável; quem abre fica com o contato, e só a PM do cliente escolhe outra pessoa: para os demais o campo fica travado, com a dica "Quem abre fica com o contato. Só a PM do cliente passa para outra pessoa.") e a mensagem (mínimo de 10 caracteres), com a opção "Avisar o cliente por e-mail". O assunto define a prioridade.
  - **Administração › Contatos › Assuntos de contato** (`AssuntosContato.jsx`; grupo "Contatos" da Administração, sem permissão própria: aparece para quem já acessa a Administração): a lista de assuntos que o cliente vê ao abrir um contato. **A ordem é a prioridade** (o primeiro vem antes na ordenação "Prioridade" da tela Contatos). Reordena arrastando pela alça (mouse ou toque; Esc cancela) ou pelos botões Subir e Descer (teclado, com aviso de posição para leitor de tela). Cada assunto tem nome (3 a 60 caracteres), etiqueta de prioridade (Urgente, Alta, Normal, Baixa) e a chave **Pede briefing**. Dá para criar (entra no fim), editar, desativar (os contatos que já usam o assunto não mudam; o último assunto ativo não pode ser desativado) e reativar (volta ao fim). O assunto não muda quem atende.
  - > A confirmar: a lista final de assuntos e prioridades e o back-end (tabelas com `conta_id` e RLS, e-mail). Os seis assuntos de exemplo (Alinhamento da operação, Resultados e relatórios, Reuniões, Dúvida de uso, Treinamento da equipe e Outros) são fictícios.
- **Contatos do cliente (só na demonstração)** (`telas/cliente/ContatosCliente.jsx`, menu "Contatos" da área do cliente): usa o mesmo `ContatoConversa`, com os textos do cliente. Só aparece na demonstração: sem back-end, um cliente de verdade acharia que falou com alguém. A tela lista os contatos dele (Assunto, com o começo da conversa; Data do contato; Último contato; Situação, em palavras do cliente: "Aguardando atendente", "Aguardando você" e "Resolvido"). Sem contatos, mostra um estado vazio com o botão "Novo contato".
  - **Fluxo do cliente:** em "Novo contato" ele escolhe o **assunto** ("Sobre o que você quer falar?"). Se o assunto pede **briefing**, aparece "Conte o que você precisa" (mínimo de 10 caracteres) e "Anexar arquivo (opcional)"; o briefing vira a primeira mensagem. Se não pede, ele não escreve nada antes. O botão é "Iniciar chat" e abre a conversa.
  - **Chat com espera:** na conversa do cliente, as **mensagens dele ficam à direita** e as do time à esquerda. Enquanto ninguém do time respondeu, a conversa mostra a espera: "O atendente já foi notificado sobre esse contato. Aguarde, a conversa começa aqui. Você também recebe um aviso por e-mail quando ele responder." O topo diz "Atendente: <nome>" ou "Aguardando atendente". Contato resolvido não aceita mensagem: a conversa mostra "Abrir novo contato".
- **Chamados** (`telas/time/Fila.jsx`): um bloco só, separado em três abas, cada uma com o número de chamados que cabem nos filtros atuais.
  - **Sem responsável**: chamados abertos esperando alguém assumir, nas filas que a pessoa atende (a API só devolve esses ao atendente). Usa `GET /tickets?atribuicao=sem_responsavel`.
  - **Com responsável** (`atribuicao=com_responsavel`): quem tem `chamados.ver_todos` vê todos e filtra por **Responsável** (o filtro aparece nesta aba e em Todos). Para o atendente sem essa permissão a aba se chama **Comigo** e mostra só os dele; o filtro Responsável não aparece.
  - **Todos** (sem o parâmetro `atribuicao`): com e sem responsável na mesma lista. O filtro Responsável também aparece aqui, para quem vê todos.
  - A aba escolhida fica salva no navegador (`suporte-chamados-aba`; padrão "Sem responsável"). Os atalhos "meus…" do Início abrem a aba Com responsável (para quem vê todos, já filtrada por quem está logado). O atalho "sem responsável" abre a aba Sem responsável.
  - Mesmos filtros e alternador Lista ⇄ Quadro de antes. O Quadro respeita a aba escolhida.
  - **Busca** (18/12/2026): o campo diz "Buscar motivo ou #número" (antes, "Buscar assunto ou #número"). Muda só o texto da tela; na API o campo continua `assunto`.
  - **Cartões de resumo** (só na Lista; CSS `.resumo-lista`): Em aberto, Sem responsável, Aguardando cliente e Prazo vencido. Clicar num cartão aplica o recorte e troca a aba (Em aberto, Aguardando cliente e Prazo vencido abrem Todos; Sem responsável abre a aba Sem responsável). Os totais vêm de `GET /tickets` com `por_pagina=1` e não mudam com os filtros da tela. Atualizam a cada 60 segundos, junto com a lista.
  - **Colunas da Lista** (`.tabela-lista`): Nº, Cliente (pessoa e, embaixo, a empresa), **Motivo do chamado** (desde 18/12/2026; antes "Assunto". É o assunto que o cliente escreveu, com a categoria, se houver, e, se a prioridade for alta ou urgente, a etiqueta de prioridade), Mensagem (trecho da descrição; some abaixo de 1500 px), Aberto em, Atualizado (some abaixo de 900 px), Responsável ("Ninguém ainda" se vazio), Prazo e Situação. Clicar na linha abre o chamado. Chamado novo ou com prazo vencido ganha marca na primeira coluna (`.linha-pendente`).
  - **Ordenação**: todas as colunas ordenam pelo cabeçalho, menos Mensagem e Situação (componente `ThOrdenar`, em `componentes/comuns.jsx`: clicar na coluna ativa inverte; Nº, Aberto em e Atualizado começam do mais novo). Há também o seletor "Ordenar". Padrão: `sla_vence_em` (prazo mais próximo). Usa os valores de `ordenar` de `GET /tickets`, inclusive `cliente`, `assunto` (a coluna "Motivo do chamado") e `responsavel`.
  - A demonstração (`demo/apiDemo.js`) aceita os mesmos valores, ordena prioridade por peso (antes era alfabética) e recusa valor inválido, como a API.
  - Situação "Novo (sem atendente)": é só o status Novo. Com a distribuição automática, um chamado Novo pode já ter responsável (ele continua Novo até o atendimento começar).
- **Relatórios** (`Relatorios.jsx`): uma tela só, que junta indicadores (KPIs) e relatórios. Abas: Chamados, Satisfação (exige `satisfacao.ver`) e Canais e acessos. A aba Chat ao vivo (módulo `chat`) está oculta desde 18/12/2026, e a coluna "Chats agora" da produtividade some junto. Filtros: período (7, 15, 30, 60 ou 90 dias), fila e atendente.
  - Cada aba mostra os cartões de indicador dela. Clicar num cartão abre ali mesmo o relatório que o explica (mapa `RELATORIO_DO_KPI`), com Gráfico ⇄ Tabela e botão CSV. Abaixo ficam chips com todos os relatórios da área.
  - A aba Chamados mostra também "Produtividade da equipe". A aba Satisfação mostra as avaliações dos clientes (componente `Avaliacoes` embutido). As avaliações antigas de chat continuam na lista; o filtro "Origem" e a dica da nota ao encerrar o chat somem com o módulo desligado.
  - Ficam ocultos na tela os relatórios `op-diario` (criados × resolvidos), `sla-niveis` (SLA por nível) e `chat-pico` (horários de pico), além dos gráficos de idade do backlog e horários de pico. Continuam existindo na API (lista `OCULTOS`).
  - "Relatórios personalizados" não aparece mais na tela. A rota `/relatorios-personalizados` continua na API.
  - **Exportar dados** é um botão dentro de cada aba. A pessoa escolhe a base da aba e marca as colunas na hora. Bases: Chamados (chamados e clientes), Satisfação (avaliações) e Canais e acessos (backup em JSON, só com `admin.conta`). O CSV é filtrado no navegador a partir de `GET /exportar/{tipo}` e exige `relatorios.exportar`.
  - Com a API real, usa `GET /painel`, os relatórios e `GET /exportar/{tipo}`. O relatório de e-mails recebidos vem vazio até a fase 5.
- **Janelas de chat flutuantes** (`ChatsFlutuantes.jsx`, montado no `Shell.jsx`; **fora das telas desde 18/12/2026**, porque o módulo `chat` está desligado): para quem tem o módulo `chat` e `chat.atender`. As conversas **em atendimento com a pessoa logada** aparecem no canto inferior direito, em qualquer tela, cada uma com o nome do cliente, a empresa e o número.
  - Minimizar ou abrir clicando na barra (até 3 janelas abertas ao mesmo tempo; abrir uma quarta minimiza a mais antiga). Contador de mensagens não lidas na janela fechada ou minimizada. Responder direto dali (Enter envia). O botão com o ícone de expandir abre o Chat ao vivo.
  - Fechar (×) esconde a janela até o cliente escrever de novo (quando as não lidas aumentam).
  - Somem na tela Chat ao vivo, porque o console já mostra tudo. Consultam `GET /chats?situacao=ativos` a cada 3 segundos e a conversa aberta a cada 2,5 segundos (polling).
  - O estado (quais estão abertas e quais foram fechadas) fica salvo no navegador (`localStorage`, chave `suporte-chats-flutuantes`), não na conta.
- **Chat ao vivo** (`Chat.jsx`; **fora das telas desde 18/12/2026**, veja abaixo): console do consultor com abas Em atendimento e Em espera. Ações: aceitar, responder, transferir, abrir chamado a partir da conversa e encerrar. Ao trocar de conversa, o detalhe e o painel são limpos e a resposta atrasada da conversa anterior é descartada. O erro das consultas periódicas some quando a consulta volta a funcionar; o erro de uma ação fica até a próxima ação. Horários das mensagens, "Na fila desde" e "Pausas recentes" usam o fuso da conta. Histórico. A tela "Equipe e pausas" (status de cada atendente, capacidade e pausas) é a seção Equipe e pausas, em Administração › Chamados (`chat.supervisionar`); sem o módulo `chat`, ela não mostra a fila do chat nem os chats de cada pessoa. **Widget flutuante do cliente** (canto inferior direito): chatbot, fila com posição e tempo estimado, e nota de 1 a 5 ao final do atendimento. "Encerrar conversa" mostra erro se a API falhar.
  - **Retirado das telas (18/12/2026, a pedido do usuário).** Chat ao vivo e chatbots saíram de todas as telas: menu do time, janelas flutuantes, widget do cliente, item do `<MenuSuporte>`, aba de Relatórios e as seções Personalizar chat e Chatbots da Administração. A conversa com o cliente é em Contatos. Um ponto só liga e desliga: `MODULOS_FORA_DAS_TELAS` e `moduloLigado`, em `web/src/contexto.jsx`. API (`/chats/*`, `/chat/*`, `/chatbots`), tabelas e o código de `Chat.jsx` e `ChatsFlutuantes.jsx` continuam; o texto abaixo descreve esse código parado.
  > Atenção: Contatos ainda não tem back-end. No sistema real, o cliente fica só com chamados até ele existir.
  - Antes dessa mudança, com a API real (fase 2), o console e o widget usavam as rotas `/chats/*` e `/chat/*` (veja `docs/api.md`); o menu mostrava "Chat ao vivo" quando `me.modulos` trazia `chat`, e a seção Chatbots da Administração aparecia com `chatbots`.
  - O widget recarrega a configuração (`GET /chat/config`) cada vez que é aberto. No horário de atendimento, sem ninguém online, mostra "Consultores ocupados: você entra na fila". Fora do horário, mostra "Fora do horário de atendimento".
  - Console vazio no modo real: "Ninguém esperando. Novas conversas aparecem aqui sozinhas."
  - As telas **consultam a API de tempos em tempos (polling)**. Não há tempo real (Realtime): a mensagem pode demorar alguns segundos para aparecer.
- **Satisfação** (`Satisfacao.jsx`, sem item próprio no menu): avaliações (CSAT, NPS, distribuição das notas, comentários), usadas na aba Satisfação de Relatórios; construtor de chatbot (seção Chatbots da Administração, oculta desde 18/12/2026) com 7 tipos de bloco e simulador, e base de conhecimento (FAQ por produto, descrita abaixo). O motor do chatbot é o mesmo da API: a demonstração importa `compartilhado/chatbot.js` (por isso `web/vite.config.js` libera `fs.allow: [".."]`).
- **Base de conhecimento (FAQ)** (`Satisfacao.jsx`, componente de artigos). Mostra o total de perguntas, quantas estão publicadas e quantas estão "a validar" (rascunho: o cliente não vê). Filtros: busca (a partir de 3 letras, mesma regra da API), produto, seção e situação (publicadas, rascunhos, a validar). A tabela traz código, pergunta com trecho da resposta, seção, produtos ("Todos" quando não há produto), visualizações, "achou útil" (%) e situação. Quem tem `artigos.editar` vê "Nova pergunta" e "editar". O formulário tem código, pergunta, resposta, seção do FAQ (com sugestão das seções que já existem), link opcional, categoria em que a pergunta é sugerida ao abrir chamado, produtos (nenhum marcado = todos os clientes), palavras-chave, "Publicada (o cliente vê)" e "Resposta a validar". Se a pergunta está publicada e a validar ao mesmo tempo, a tela avisa que o cliente vai ver. "Apagar" pede confirmação.
- **Perguntas frequentes do cliente** (`telas/cliente/Faq.jsx`, novo, usado por `CentralAjuda.jsx` e `AbrirChamado.jsx`): carrega `GET /artigos` (a API já devolve só o que o cliente pode ver). Se a consulta falhar, a tela segue sem FAQ. Agrupa por seção; sem seção, vai para "Outras perguntas".
- **Clientes** (`Clientes.jsx`): clientes, empresas e importação por CSV em 3 passos (na demonstração, o e-mail de cada linha passa pela mesma validação da API; linha com e-mail inválido entra na lista de erros). Em Empresas, a coluna "Produtos" mostra os produtos contratados; quem tem `clientes.editar` marca e desmarca (`PUT /empresas-clientes/{id}/produtos`). Empresa sem produto mostra "Nenhum produto: os clientes só veem perguntas gerais". Normalmente os produtos chegam do Silva Connect na sincronização (`POST /empresas-clientes`).

> Atenção: o módulo `clientes` ainda não existe no back-end real, então a coluna "Produtos" de Empresas só aparece na demonstração. > A confirmar: com a API real, `GET /empresas-clientes` devolve os produtos como códigos (`id_externo`) e `GET /produtos` devolve os ids; a tela compara com os ids. Isso precisa ser ajustado quando o módulo existir no back-end.
- **Quadro** (`Kanban.jsx`): deixou de ser tela própria. É a visualização "Quadro" da tela Chamados e usa os mesmos filtros (o filtro de situação só aparece na Lista). Cartões por status; arrastar um cartão segue as regras de transição da API. O alternador Lista ⇄ Quadro fica no topo e a escolha é salva no navegador (`localStorage`, chave `suporte-chamados-visao`).
- **Administração** (`Admin.jsx`), Configurações com menu interno (`admin-nav`) e busca. Na lateral, é um item único:
  - políticas, em 8 abas: Clientes, Atendentes, Chamados por e-mail, Respostas por e-mail, Notificações por e-mail, Avaliação, Reabertura e Geral. O campo "Atribuição automática de atendentes" saiu daqui: agora é a seção Distribuição. A política `atendente.pode_transferir_chat` ("Colaboradores podem transferir conversas do chat") também saiu da aba Atendentes em 18/12/2026, mas continua na API;
  - **Equipe** (`Admin.jsx`, função `Equipe`; cargos desde 17/12/2026): a tabela ganhou a coluna **Cargos** ("Sem cargo" quando a pessoa não tem). No menu **Mais** de cada pessoa ativa, só para o Operador, há **Mudar cargos**: abre o cartão "Cargos de <nome>" com uma caixa por cargo e o que ele responde ("responde contatos", "responde chamados", "responde contatos e chamados" ou "responde nada"), e "Salvar cargos" (`PUT /equipe/{id}/cargos`, exige pelo menos um cargo). O bloco **Convites** também mostra as caixas de cargos ("Cargos (o que a pessoa responde)") e uma coluna Cargos nos convites pendentes; O campo **Nome** é obrigatório desde 18/12/2026 (espaços não valem); "Enviar convite" só habilita com nome e pelo menos um cargo. A regra do nome é só da tela: na API `nome` continua opcional. Se ninguém ativo da equipe tem cargo de chamados, aparece o aviso "Ninguém da equipe responde chamados" (desde 17/12/2026 o texto manda dar o cargo Encarregado), com a orientação para o Operador (Mais, Mudar cargos) ou para os outros (pedir ao Operador);
  - **Distribuição** (`Distribuicao.jsx`, grupo Chamados, `admin.estrutura`): ver abaixo;
  - chamados inativos;
  - filas, categorias, SLA e turnos (reaproveita as telas que já existem);
  - **Equipe e pausas** (grupo Chamados, `chat.supervisionar`): status de cada pessoa, capacidade e pausas. Personalizar chat e Chatbots saíram das telas em 18/12/2026;
  - **Contatos › Assuntos de contato** (`AssuntosContato.jsx`, sem permissão própria; só front): a lista de assuntos do cliente e a ordem de prioridade (veja "Contatos" acima);
  - e-mail: caixa de entrada, simular recebimento, modelos, logs de recebidos e enviados;
  - API e tokens (o token aparece uma única vez) e webhooks (testar e ver entregas);
  - usuários e acessos e papéis e permissões (matriz de 18 permissões no banco; desde 18/12/2026 a tela esconde `chat.atender` e `chatbot.editar`, e `chat.supervisionar` aparece como "Ver o status e as pausas da equipe", no grupo Equipe). Com o módulo `acesso` (API real), **Usuários e acessos** ganha o bloco **Convites** (botão "Convidar colaborador", sem escolha de papel: o convite é sempre de Colaborador; tabela com e-mail, cargos, quem convidou, validade e situação pendente, aceito, revogado ou vencido, e "Revogar"; ao convidar, a tela mostra o link para copiar quando o e-mail não saiu; o e-mail do convite é em HTML, no design do ClivDesk, veja `docs/designs/clivdesk-design-system.md`), o botão "Novo usuário (SSO)" e, no menu de cada pessoa, **Transferir papel de Operador** (só o Operador) e **Desvincular da empresa** (com confirmação). O bloco Convites só aparece para o Operador (Dono). O Operador aparece em destaque e os colaboradores mostram o papel só como texto, sem seletor; o formulário "Novo usuário" (SSO) também não pede papel. A confirmação de transferir diz que a pessoa passa a ser Colaborador e deixa de fazer a gestão;
  - **Acessos de clientes** (grupo Segurança e acessos, `clientes.editar`, módulo `acesso`; `Clientes.jsx`, componente `AcessosClientes`; veja a tabela de CNPJ acima): o Operador cadastra empresa cliente local e convida os clientes por e-mail (link de 7 dias, mostrado uma vez para copiar; o e-mail é em HTML, e o **Nome** da pessoa é obrigatório na tela desde 18/12/2026, mas opcional na API). Revogar um convite pendente invalida o link; quem já entrou continua com acesso. A API só aceita o Operador. Substitui os antigos "Códigos de clientes", que saíram em 13/12/2026;
  - lista de bloqueio e IPs permitidos;
  - auditoria e log de acessos.
- **Distribuição** (Administração › Chamados › Distribuição, `Distribuicao.jsx`, usa `/admin/distribuicao`): define como os chamados novos ganham responsável sozinhos.
  - **Como distribuir**: Desligada (o chamado fica em "Sem responsável" até alguém assumir), Rodízio (um para cada pessoa da fila, em ordem; recebe quem pegou chamado há mais tempo) ou Menos ocupado (quem tem menos chamados abertos; empate segue o rodízio).
  - Filtros (desativados com a distribuição desligada): "Só para quem está online" (pausa e offline ficam de fora), "Ao escalar, entregar para alguém da nova fila" e "Limite de chamados abertos por pessoa" (0 a 500; 0 = sem limite). Botões Salvar e Cancelar; valem para os próximos chamados.
  - **Filas agora** (atualiza a cada 15 segundos): para cada fila ativa, quantos chamados estão sem responsável, quem é o próximo a receber e a tabela de membros com status, chamados abertos, último recebido ("nunca" se for o caso) e se recebe ("Não (não está online)" ou "Não (no limite)").
  - **Distribuir agora** (por fila) e **Distribuir todos agora** entregam os chamados que já estão sem responsável. Ficam desabilitados com a distribuição desligada, sem chamados pendentes ou com alterações não salvas. A tela diz quantos foram distribuídos e quantos seguem sem responsável porque ninguém pode receber.
- **Acompanhamento do atendente** (`Atendente.jsx`, tela `atendente`): abre ao clicar no nome do atendente em Relatórios, Equipe e pausas e Usuários e acessos. Usa `GET /equipe/{id}/atividade`. Mostra:
  - resumo (abertos, aguardando cliente, vencidos, resolvidos em 30 dias, TMR e nota média; chats ativos só com o módulo `chat`, desligado em 18/12/2026);
  - chamados em aberto, do mais antigo para o mais novo, com o tempo correndo, o prazo e o último envio ao cliente;
  - as últimas 30 tratativas enviadas;
  - as últimas 10 conversas do chat (só com o módulo `chat`, desligado em 18/12/2026).
  - Supervisão (`chamados.ver_todos` ou `chat.supervisionar`) abre qualquer atendente; o atendente abre só o próprio.
- **Gráficos** (`graficos.jsx`): linha, barras, barras horizontais e mapa de calor, com tooltip e paleta de cores validada. Desde 13/12/2026 a paleta categórica é `#2f8a1f`, `#2a78d6`, `#eb6834`, `#1baf7a`, `#6250d6`, `#eda100`, `#e87ba4` e `#9a6324` (a primeira série é o verde da marca) e a escala sequencial vai de `#eef3ea` a `#075101`. A validação passa em todas as checagens; o aviso de contraste em 3 cores é coberto pela legenda e pela opção de ver como tabela.
- O código da demonstração que simula clientes na fila do chat continua, mas nenhuma tela o mostra desde 18/12/2026.

### Mudanças nas telas existentes

- **Menu enxuto (10/12/2026).** Chamados e Relatórios são itens únicos, sem submenus. "Meus chamados" saiu do menu: virou a aba "Com responsável" ("Comigo" para o atendente) da tela Chamados. Os filtros que eram submenus (situação, prazos, prioridade, visões) ficam dentro da tela Chamados. As seções "Dados da empresa", "Logotipo e cores" e "Sessão e login" saíram da Administração; as rotas `/admin/conta` e `/admin/seguranca` continuam na API. O fuso fica no padrão America/Sao_Paulo e não é mais editável pela tela.
- **Administração sem submenu na lateral (10/12/2026).** Virou um item único (`{ nome: "admin" }`), que abre a tela de configurações com o menu interno dela. O item aparece para quem tem ao menos uma destas permissões: `admin.equipe`, `admin.estrutura`, `admin.conta`, `admin.logs`, `chatbot.editar`, `chat.supervisionar`.
- **Respostas padrão saíram das telas (10/12/2026).** Saíram a seção da Administração, a aba "respostas" de `Configuracoes.jsx`, o seletor "Resposta padrão" da caixa de resposta do chamado (`conversa.jsx`, `DetalheTime.jsx`), a "Resposta rápida" do console do chat (`Chat.jsx`) e a função `aplicarVariaveis` (`util/formato.js`). As rotas `/respostas-padrao` e a tabela continuam na API e no banco.
- **Topo do chamado, para o time** (`DetalheTime.jsx`; refeito em 18/12/2026, a pedido do usuário). O título da tela é "Chamado #N" (antes, "#N · assunto"). A faixa com Status, Nível, Prioridade, Responsável e SLA saiu: ninguém muda a prioridade por esta tela. O bloco, agora chamado "Resumo do chamado", é maior e tem duas colunas (uma só abaixo de 1100 px):
  - **Coluna principal.** "Motivo do chamado" é o assunto que o cliente escreveu (`assunto`, o mesmo da coluna "Motivo do chamado" da lista de Chamados), em título grande (32 px). Não é mais a categoria. Abaixo vêm a descrição inteira em letra maior (18 px), as informações preenchidas (campos extras da categoria, com o rótulo do campo), as provas (prints e vídeos do cliente) e a última resposta enviada ao cliente.
  - **Coluna ao lado, só para ler.** O relógio "Em aberto há…" ("Tempo total" se o chamado já foi encerrado; atualiza a cada 30 segundos; amarelo em alerta de prazo e vermelho com prazo vencido) e os fatos: **Situação**, **Prazo** (etiqueta de SLA e, com o chamado aberto e sem pausa, "vence <data>"; "—" se já concluído), **Responsável** ("Ninguém ainda" se vazio), **Quem pediu** (pessoa e empresa; "Sistema (API)" se não houve pessoa), **Quando**, **Por onde** (origem em palavras: Portal de suporte, Chat ao vivo, E-mail ou Integração (API)), **Nível e prioridade** (com Básico, Intermediário e Avançado; mostra "· fila <nome>" se a fila não tem o nome do nível) e **Categoria** (só se houver: o cliente pode abrir sem categoria).
  - **Passar o chamado.** Trocar o responsável deixou de ser uma lista na faixa e virou o botão **"Passar para outra pessoa"** (ou **"Escolher responsável"**, se não há responsável), entre as ações. Aparece só com `pode_designar` e se há alguém para receber ou já há responsável. Abre o campo "Novo responsável", que lista só `designaveis` (a API já devolve só quem tem o cargo de chamados; o responsável de hoje fica de fora) e a opção "Ninguém (volta para a fila)", que tira o responsável. O botão de confirmar é "Passar chamado" ou "Definir responsável" (`PATCH /tickets/{id}` com `responsavel_id`).
  > Divergência do planejado: a tela não muda mais a prioridade, mas a API (`PATCH /tickets/{id}` com `prioridade`) continua aceitando a mudança do Encarregado e do Operador. A regra é só de tela.
  - Nos trâmites (veja "Trâmites do chamado", abaixo), a resposta do time mostra o ícone de e-mail com a dica "Enviado ao cliente · portal e e-mail". A marca "Recebido do cliente" saiu em 17/12/2026: o cliente aparece como autor, com "Para: Equipe".
- **Abas do chamado, para o time** (`DetalheTime.jsx`), abaixo do bloco acima:
  - **Trâmites** (com contador): a lista de trâmites do chamado e a caixa de escrever (veja "Trâmites do chamado"). Substituiu a aba "Conversa" em 17/12/2026.
  - **Cliente**: usa `GET /tickets/{id}/cliente`. Mostra quem é (nome, e-mail, desde quando, último acesso), a empresa e os produtos contratados, números (chamados no total, em aberto, resolvidos e nota média; chats só com o módulo `chat`), "Outros chamados desta pessoa" (ou da empresa, se o chamado não foi aberto por um cliente) e, com o módulo `chat`, os chats recentes. Os outros chamados respeitam a visibilidade de quem olha.
  - **Histórico** (com contador): eventos do chamado. A troca de responsável mostra "de → para" pelo **nome**. A atribuição automática aparece como "sistema · Distribuição automática".
- **Trâmites do chamado** (17/12/2026, a pedido do usuário; `web/src/componentes/conversa.jsx`, ordem e filtro em `compartilhado/tramites.js`; prévia aprovada em `docs/designs/previas/chamado-tramites.html`). Trocou o bloco "Conversa" (`Conversa` e `CaixaResposta` saíram) por uma lista em estilo troca de e-mails, no detalhe do time (`DetalheTime.jsx`) e do cliente (`DetalheCliente.jsx`). **Só tela**: usa as rotas de sempre (`GET /tickets/{id}`, `POST /tickets/{id}/mensagens` e `/anexos`), sem rota, banco ou migration novos.
  - **Lista.** Cabeçalho "Trâmites" com o total ("3 trâmites, do mais recente") e o botão "Mais antigo primeiro" ou "Mais recente primeiro", que inverte a ordem. O padrão é o mais recente primeiro, com a abertura do chamado por último. Cada trâmite tem avatar com as iniciais (cliente em tom claro, equipe em preto com letras verde-limão), nome, data e hora no fuso da conta, texto, anexos como botões (abrem pelo link assinado) e, se a API mascarou uma senha ou chave, o aviso "Um dado sensível foi ocultado por segurança.". Sem resposta do time, o cliente lê "Ainda não há respostas. Avisaremos você por e-mail e aqui na plataforma."
  - **Abertura.** É o primeiro item da linha do tempo: "<Nome> abriu o chamado", com Assunto, Categoria (só se houver) e os campos extras da categoria com o rótulo do campo, depois a descrição e os anexos que não são de mensagem. Chamado aberto pela API sem pessoa tem o autor "Sistema".
  - **Para.** Na visão do time, a resposta do time traz "Para: <cliente (empresa)>" e o ícone de e-mail; a mensagem do cliente traz "Para: Equipe". O cliente também vê a linha "Para", sem o ícone.
  - **Nota interna.** Só o time vê: caixa creme com borda, selo "Nota interna" com cadeado e sem linha "Para". Na visão do cliente a nota não entra na lista, em nenhum caso.
  - **Eventos (só o time).** Linhas pequenas com a hora: "Responsável: <de> → <para>" (pelo nome; "ninguém" ou "outra pessoa" quando não acha), "Nível: … → …", "Status: … → …" e "Chamado reaberto". Mensagens do sistema aparecem para os dois. Eventos não entram na contagem. Prioridade, prazo e outros eventos não aparecem na lista (ficam no Histórico).
  - **Aba "Trâmites N".** No detalhe do time, a aba mostra o número de trâmites (a abertura e as mensagens; eventos não contam).
  - **Escrever trâmite** (`EscreverTramite`, **acima** da lista). Fechada, é uma linha ("Escrever trâmite ao cliente ou nota interna" para o time; "Escrever um trâmite para a equipe" para o cliente) que abre ao clicar ou ao receber o foco. Aberta: no time, as opções "Resposta ao cliente" e "Nota interna" (a nota deixa a caixa creme e avisa "Visível só para o time. O cliente nunca vê."); "Para: …"; texto de até 20.000 caracteres; "Anexar" (até 10 arquivos, cada um com "remover"); no time, "Aguardar resposta do cliente" (só em resposta pública com o chamado Novo ou Em atendimento); Cancelar e Enviar ("Salvar nota" na nota). Cancelar com texto ou anexo pergunta, dentro da própria caixa, "Descartar o que você escreveu?" (Continuar escrevendo ou Descartar). Esc fecha a caixa só se ela estiver vazia. O aviso de segredo mascarado que a API devolve aparece sob a caixa. O time vê a caixa enquanto o chamado não está Fechado; o cliente, enquanto o chamado está aberto.
  - Quem não tem o cargo Encarregado (`pode_responder` falso) vê só "Escrever nota interna", com o aviso "Só quem tem o cargo Encarregado responde ao cliente." (desde 18/12/2026; antes a caixa aparecia igual para todos e a API respondia `403`).
- **Abrir chamado** (`AbrirChamado.jsx`): a descrição precisa de no mínimo 200 caracteres (há contador e um exemplo de texto) e, para o cliente, pelo menos uma foto ou vídeo. O time pode anexar depois (ex.: chamado recebido por telefone).

- A tela Chamados ainda aceita presets (situação, prazos, prioridade, meus, sem-responsavel), por exemplo os vindos dos atalhos do Início: ela abre com os filtros já aplicados e na aba certa (`meus`, `meus-aguardando` e `meus-resolvidos` abrem Com responsável; `sem-responsavel` abre Sem responsável).
- `Configuracoes` aceita `abaInicial` e `semAbas`.
- Em "Abrir chamado", o time escolhe a empresa e a prioridade.
- No detalhe do chamado do cliente há a avaliação (estrelas, NPS e comentário) quando o chamado está Resolvido ou Fechado e o módulo `avaliacoes` existe (back-end real ou demonstração).
- O widget flutuante de chat do cliente saiu das telas em 18/12/2026, junto com o módulo `chat` (`moduloLigado(me, "chat")` é sempre falso).
- Em modo real, a tela de Configurações mostra as seções com módulo disponível: usuários e acessos, papéis e permissões, políticas, chamados inativos e auditoria, além das de estrutura (filas, categorias, SLA, calendários, respostas, geral). Seções de e-mail, API, webhooks, bloqueios e IPs ficam só na demonstração.

### Papéis

Só dois papéis (decisão 0022, 18/12/2026): Dono (mostrado como **Operador** nas telas: tudo, e quem o gestor do produto convida ao cadastrar a empresa) e Atendente (mostrado como **Colaborador**). Os papéis Administrador (13/12/2026), Gestor, Supervisor e os criados pela conta saíram. Na tela "Papéis e permissões" (Administração › Usuários e acessos): lista os dois papéis com quantas pessoas cada um tem; o do Operador abre só para leitura ("O Operador tem todas as permissões, inclusive a administração. Elas não mudam."); o do Colaborador abre com as permissões agrupadas, sem as quatro `admin.*`, e um único botão "Salvar permissões", que vale para todos os colaboradores. Não há mais "Novo papel", nome editável nem "Apagar papel". As permissões são as 18 da matriz de papéis, por exemplo `chamados.encerrar`, `relatorios.exportar`, `admin.equipe`. Na API real, o papel e as permissões do usuário vêm em `GET /me` (`papel`, `permissoes_sistema`) e são conferidos no servidor. Veja `docs/permissoes.md`.

> Atenção: no back-end real, as políticas são salvas, mas só quatro são aplicadas (`cliente.pode_definir_prioridade`, `reabertura.permitida`, `geral.remover_avaliacao_ao_reabrir` e `avaliacao.chamado_ao_finalizar`). Cronômetros não rodam. A atribuição automática roda (seção Distribuição, tela e `/admin/distribuicao`). Veja `docs/api.md`.

> A confirmar: o desenho final dos módulos depende da aprovação do protótipo.

> Atenção: a regra de 200 caracteres e de foto ou vídeo é cobrada só na tela. A API ainda aceita chamado fora dessa regra (pendência).

> Atenção: não há integração com WhatsApp. As respostas do time saem pelo portal e por e-mail (pendência).

## Ambiente de desenvolvimento

`web/src/main.jsx` é a página das telas (`npm run web:dev`, ou `web/dist` servido pelo servidor Express). Sem sessão, mostra as telas públicas do login próprio (veja acima); com a sessão emitida pela API, mostra o `SuporteTickets`, ou o `PainelPlataforma` quando a sessão é do gestor do produto. A API vem de `VITE_API_URL` (padrão `http://127.0.0.1:3000/api/v1`). Para o SSO local, lê o JWT do parâmetro `?sso=` da URL (guarda em `sessionStorage` da aba e limpa a barra de endereço) ou de um campo para colar (rodapé, só em modo de desenvolvimento). O parâmetro `?chamado=<id>` abre direto num chamado. Como gerar o link: `docs/como-rodar.md`. Em produção, quem renderiza o componente é a plataforma.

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
- Contatos ainda não tem back-end. Com o chat fora das telas, o cliente do sistema real fica só com chamados até ele existir (o menu Contatos do cliente só aparece na demonstração).
- A landing (`Landing.jsx`) ainda anuncia chat com chatbot, que saiu das telas.
- Conversa esquecida na fila não é marcada como abandonada: não há job para isso (veja `docs/arquitetura.md`).
