# Telas

As telas das etapas 6 e 7 estão em `web/` (React 19, TypeScript e Vite). Elas só falam com a API (`docs/api.md`) e nunca com o banco. Decisão em `docs/decisoes/0007-telas-react-embutiveis.md`.

## Como as telas funcionam

- O componente raiz `SuporteTickets` escolhe as telas pelo perfil do usuário (`GET /me`): cliente vê a central de ajuda; atendente e gestor veem a fila. Só o gestor vê "Configurações".
- A navegação é por estado, sem rotas de URL. Isso evita conflito com o roteador da plataforma que embute as telas. Consequência: o botão Voltar do navegador não navega entre as telas; o "← Voltar" da própria tela volta uma tela. Para link direto e URL, a plataforma usa `chamadoInicial` e `aoMudarTela` (veja "Como embutir").
- O login vem da plataforma de origem. O componente troca o JWT SSO por uma sessão (`POST /auth/sso`) e renova a sessão sozinho quando ela expira, enquanto o JWT SSO ainda for válido.
- A cor da marca vem de `contas.marca_cor` e o logo de `marca_logo_url` (`GET /me`).
- Horários aparecem no fuso da conta. Mensagens de erro vêm da API em português; falha de rede mostra "Sem conexão com o suporte".
- Quando a API mascara uma senha ou chave, a tela mostra o aviso devolvido (`aviso`).
- A barra superior tem os atalhos do perfil, o nome do usuário e o sininho de notificações. O sininho busca as não lidas a cada 60 segundos; ao clicar, marca como lida e abre o chamado.

## Telas do cliente

| Tela | O que mostra |
| --- | --- |
| Central de ajuda | Busca nas perguntas frequentes do produto da empresa do cliente (`GET /artigos`) e nos links sugeridos das categorias, bloco "Perguntas frequentes" por seção, atalhos por categoria, até 3 chamados abertos mais recentes e botão "Abrir chamado". Cada pergunta abre e mostra a resposta, o link do tutorial (se houver) e "Isso ajudou?" (Sim/Não). Abrir a pergunta conta uma visualização |
| Abrir chamado | 3 passos: categoria (com artigos sugeridos e até 5 perguntas do FAQ ligadas à categoria), assunto e descrição (com artigos relacionados e até 5 perguntas do FAQ parecidas com o assunto, enquanto digita), campos extras e anexos (até 10). A mensagem de deflexão aparece acima de "Enviar chamado". A confirmação mostra o número e "Previsão de retorno até ..." |
| Meus chamados | Lista com número, assunto, status e última atualização, com abas Abertos e Fechados, paginada (20 por página) |
| Detalhe do chamado | Status, previsão, conversa com anexos, caixa de resposta. Em Resolvido: "Confirmar solução" e "Reabrir" (com motivo). Em Fechado: "Abrir novo chamado" |

Regras vistas pelo cliente:

- O status usa linguagem própria: "Aguardando cliente" aparece como "Aguardando sua resposta".
- Nota interna, histórico e eventos nunca aparecem.
- O cliente não escolhe prioridade.
- Em Resolvido não há caixa de resposta: ele confirma ou reabre.

## Telas do time (atendente e gestor)

Os níveis aparecem com o nome (Básico, Intermediário e Avançado). Veja `docs/arquitetura.md`.

> Divergência do planejado: a antiga "Fila de atendimento", com abas por fila, foi substituída pela tela Chamados (decisão 0012).

| Tela | O que mostra |
| --- | --- |
| Chamados (`Fila.tsx`) | Um bloco só, com todos os chamados que a pessoa pode ver. Visualização Lista ou Quadro (veja "Sistema completo"). Colunas da lista: número, empresa, assunto, categoria, status, prioridade, responsável e SLA. Filtros dentro da tela: busca, situação (Em aberto, Todos ou cada status), fila, prioridade, prazo (SLA) e responsável; em "Mais filtros": nível, categoria, empresa e criado de/até. "Limpar filtros" zera tudo. Ordenada pelo vencimento mais próximo e paginada (50). Por padrão mostra só abertos. Não há mais abas por fila |
| Detalhe do chamado | Resumo (empresa, status, nível e fila, prioridade e responsável editáveis, SLA). Ações: Assumir, Escalar (nível e motivo), Resolver (mensagem de solução) e, só para quem tem a permissão `chamados.encerrar` (`pode()`), Encerrar (motivo). Conversa com abas "Resposta ao cliente" e "Nota interna" (sem seletor de resposta padrão desde 10/12/2026), opção "Aguardar resposta do cliente" e anexos. Lateral: cliente, outros chamados da empresa e histórico de eventos. O histórico traduz nível e status para os nomes, e o cabeçalho não repete o nome quando a fila tem o mesmo nome do nível |

SLA na lista de chamados: a cor vem com ícone e texto (no prazo, perto de vencer, vencido ou pausado). O "tempo restante" é a diferença em horas corridas até o vencimento, como aproximação. O vencimento em si é calculado em horas úteis pelo banco.

## Tela do gestor: Configurações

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

```tsx
import { SuporteTickets } from "sistema-tickets-web"; // nome do pacote: ver a pendência abaixo

<SuporteTickets
  apiUrl="https://<projeto>.supabase.co/functions/v1/api/v1"
  obterTokenSso={() => tokenSsoDoUsuario}
/>
```

- `apiUrl`: base da API, terminando em `/api/v1`.
- `obterTokenSso`: devolve o JWT SSO atual (texto ou promessa). É chamada no login e sempre que a sessão expira.
- `api` (opcional): um cliente de API pronto (interface `ClienteApi`), no lugar de `apiUrl` e `obterTokenSso`. É o que a demonstração usa.
- `chamadoInicial` (opcional): id de um chamado. O componente abre direto no detalhe dele (ex.: o link do e-mail, montado de `url_chamado_modelo`). O "← Voltar" leva à tela inicial do perfil (central para o cliente, fila para o time).
- `aoMudarTela(tela)` (opcional): chamada a cada troca de tela, com a tela atual (`{ nome: "detalhe", id }`, `{ nome: "fila" }` etc.). A plataforma pode usar para sincronizar a URL dela. O tipo `Tela` é exportado.
- O **JWT SSO é gerado no servidor do Silva Connect**, com o segredo SSO da conta, e entregue ao navegador do usuário já assinado. Nunca gere o JWT no navegador: o segredo não pode sair do servidor. Formato do JWT em `docs/api.md` (seção Autenticação).
- O componente importa o próprio CSS (`estilos.css`).
- O `index.ts` também exporta `ApiTickets`, `ErroApi`, os tipos da API e o `MenuSuporte` (próxima seção).

### Menu flutuante do cliente: `<MenuSuporte>`

Botão redondo para o **cliente** ficar em qualquer página da plataforma, sem levar o cliente para a página do suporte (`web/src/MenuSuporte.tsx`). Exporta também os tipos `PropsMenuSuporte` e `ChamadoCriado`.

```tsx
import { MenuSuporte } from "sistema-tickets-web";

<MenuSuporte
  apiUrl="https://<projeto>.supabase.co/functions/v1/api/v1"
  obterTokenSso={() => tokenSsoDoUsuario}
  posicao="direita"
  aoCriarChamado={(c) => guardarNaPlataforma(c)} // { id, numero, assunto, status }
/>
```

- Props: `apiUrl` e `obterTokenSso` (como no `SuporteTickets`), `api` (cliente pronto, alternativa às duas), `posicao` (`"direita"`, padrão, ou `"esquerda"`) e `aoCriarChamado(chamado)`.
- `aoCriarChamado` é chamado logo depois que o cliente abre um chamado pelo menu, com `{ id, numero, assunto, status }`. Se a função da plataforma lançar erro, o suporte não quebra (o erro é ignorado). A plataforma guarda o id e o número para achar o chamado depois (`GET /tickets?numero=…`, veja `docs/api.md`).
- O menu tem: **Abrir chamado** e **Meus chamados** (abrem um painel lateral sobre a página, com navegação própria: lista, detalhe e novo chamado) e **Chat ao vivo** (abre a janela de chat de sempre).
- Chat ao vivo só aparece se o usuário tem o módulo `chat` e `GET /chat/config` diz que o chat está ativo na conta.
- Esc fecha o painel e o menu. Clique na sombra fecha o painel. Clique fora fecha o menu.
- Só renderiza para o perfil **cliente**. Sem login válido (falha em `GET /me`) ou para o time, não mostra nada. O time usa `<SuporteTickets>`.
- Usa a cor da marca da conta (`marca_cor` de `GET /me`). O CSS vem no mesmo arquivo de estilo da biblioteca (`dist-lib/sistema-tickets-web.css`).
- Por baixo usa `TelasCliente` (agora exportado de `SuporteTickets.tsx`) e o `WidgetChat`, que ganhou a prop opcional `controle { aberto, definir, posicao }` para ser aberto pelo menu, sem o botão próprio. Novo ícone `ajuda` em `icones.tsx`.
- A demonstração em HTML não usa o `MenuSuporte`. Para ver no ambiente local, use o botão "Plataforma" do simulador (`docs/como-rodar.md`).

## Build como biblioteca

`npm --prefix web run build:lib` confere os tipos e gera, em `web/dist-lib/`, o `suporte-tickets.js` (ES module, cerca de 91 KB) e o CSS. O React e o `react-dom` ficam de fora: o Silva Connect fornece os dele. A configuração está em `web/vite.lib.config.ts` e a pasta `dist-lib/` está no `.gitignore`.

> A confirmar: o formato de entrega ao Silva Connect (pacote npm privado, CDN interno etc.) ainda não foi definido.

## Demonstração

Um arquivo HTML único (cerca de 550 KB com o sistema completo) que mostra as telas reais sem servidor, sem banco e sem internet. Gere com `npm --prefix web run build:demo` (sai em `web/dist-demo/sistema-tickets-demonstracao.html`, pasta no `.gitignore`) e abra com dois cliques. Para desenvolver, `npm --prefix web run dev:demo`.

- Usa a prop `api` do `SuporteTickets` com uma API em memória (`web/src/demo/apiDemo.ts`) que imita a real: perfis e visibilidade, transições de status, SLA em horas úteis (fuso fixo -03:00), pausa em "Aguardando cliente", escalação, reabertura, nota interna escondida do cliente, mascaramento de senhas e chaves, notificações e um job de SLA que roda a cada chamada.
- Dados fictícios (`web/src/demo/dados.ts`): Carla e Bruno são clientes de empresas diferentes; André atende as filas Básico e Intermediário; Gabriela é gestora. Há 5 chamados de exemplo e 2 respostas padrão (guardadas na API da demonstração, mas sem uso pelas telas). O FAQ da demonstração é o mesmo arquivo importado no banco (`dados/faq-grupo-silva.json`, 146 perguntas e 2 produtos). Carla (Empresa Demonstração) tem só Terceirização Comercial e vê 90 perguntas; Bruno (Loja Exemplo) tem Terceirização + Marketing e vê 113. A versão dos dados da demonstração (`VERSAO`) subiu para 4: quem já tinha a demonstração aberta recomeça com os dados novos.
- A demonstração abre como Gabriela (administradora), para o sistema completo aparecer de cara. Na barra do topo aparece "Versão de teste · data e hora do build" (valor definido em `web/vite.demo.config.ts`, horário de Brasília), para conferir se o arquivo aberto é o mais novo.
- A barra do topo troca de perfil, tem "Como testar" (roteiro curto) e "Recomeçar" (apaga os dados e volta ao início).
- Os dados ficam no `localStorage` do navegador. Anexos só valem na mesma sessão.
- O código de máscara de senhas é o mesmo da API (`supabase/functions/_shared/mascarar.ts`, importado pela demo; por isso o `tsconfig` tem `allowImportingTsExtensions`).
- Verificado no navegador, abrindo o arquivo local: a fila do André tem as abas Básico, Intermediário e Avançado; escalar gerou a nota "Escalado de Básico para Intermediário" e o histórico "Nível Básico → Intermediário"; a Carla abriu o chamado #6 com previsão de 48 h úteis e o aviso de senha mascarada.

> Atenção: a demonstração **não substitui a homologação** nem os testes da API real. É uma réplica das regras principais, para navegar e entender as telas. Não há banco, autenticação (SSO), limite de requisições nem LGPD.

> Atenção: as regras do job não são simuladas: encerramento automático de chamado parado, lembrete, alertas de prazo na plataforma e e-mails. O "job de SLA" da demo só recalcula o que acontece a cada chamada.

> A confirmar: a demo é uma segunda implementação das regras. Se a API mudar, a `apiDemo.ts` pode ficar diferente do comportamento real.

## Sistema completo (protótipo)

> Atenção: protótipo navegável. A **fase 1 do back-end já existe** (papéis, equipe, status e pausas, políticas e dados da conta, avaliação do chamado, log de acessos e auditoria). A **fase 2 também existe** (chat ao vivo com fila, chatbots e avaliação do chat). A **fase 3 também existe** (Início, indicadores e relatórios na mesma tela, e exportação). A **base de conhecimento (FAQ por produto) também existe** no back-end. O resto (clientes, e-mail recebido, tokens e webhooks) continua só na demonstração. Decisão em `docs/decisoes/0009-sistema-completo-prototipo.md`. No modo real, as telas aparecem conforme o campo `modulos` de `GET /me`; na demonstração, todas aparecem.

Pedido do Felipe em 01/12/2026: um sistema de atendimento completo, com referências de outro help desk, sem copiar. Como abrir: `docs/como-rodar.md` (demonstração).

### Estrutura

- **Menu lateral** (`web/src/sistema/Shell.tsx`) com grupos, e cada item só aparece se o papel do usuário tem a permissão. Na barra superior: busca global (menus e `#número` do chamado), status do atendente (online, pausa com motivo ou offline), contador da fila do chat e sininho.
- Menu, seções de Configurações e telas aparecem conforme `me.modulos` (`temModulo(modulo)` no contexto, em `web/src/contexto.tsx`) e conforme a permissão do papel (`pode`). Item sem módulo associado aparece sempre. Módulos do back-end de hoje: `chamados`, `kanban`, `papeis`, `equipe`, `status`, `politicas`, `conta`, `avaliacoes`, `auditoria`, `chat`, `chatbots`, `inicio`, `relatorios`, `artigos` e `distribuicao`. Com a API real, o time abre no Início.
- A tela atual no contexto virou `{ nome, id?, preset?, secao? }`, com `navegar()` e `pode(permissao)`. `GET /me` ganhou `papel`, `permissoes_sistema`, `status` e `demonstracao`.

### Mapa do menu

| Grupo | Itens | Permissão |
| --- | --- | --- |
| Início | Atalhos, indicadores e meus chamados (personalizável) | Time (módulo `inicio`) |
| Chamados | Item único, sem submenus. Duas abas, "Sem responsável" e "Com responsável" ("Comigo" para quem não tem `chamados.ver_todos`), com filtros dentro da tela e visualização Lista ou Quadro. O item "Meus chamados" saiu do menu em 10/12/2026 | Existe no real |
| Chat ao vivo | Atendimento, Histórico | `chat.atender` |
| Contatos | Item único (módulo `contatos`, sem permissão própria; só o time). Solicitações de contato: resumo, abas Em aberto, Resolvidos e Todos, filtros, tabela, botão "Novo contato" e gaveta de detalhe com trâmites. Só na demonstração | Time. Protótipo |
| Clientes | Clientes, Empresas, Importar clientes | `clientes.ver`; importar: `clientes.editar` |
| Relatórios | Item único. Indicadores e relatórios na mesma tela, com abas (Chamados, Satisfação, Chat ao vivo, Canais e acessos) e "Exportar dados" dentro de cada aba | `relatorios.ver`; aba Satisfação: `satisfacao.ver`; exportar: `relatorios.exportar`. Existe no real (módulo `relatorios`) |
| Base de conhecimento | Artigos (perguntas e respostas por produto) | `artigos.editar` para criar, editar e apagar; quem não tem só lê. Existe no real (módulo `artigos`) |
| Administração | Item único, sem submenu na lateral (tela `{ nome: "admin" }`). Abre a tela de configurações, que tem o menu interno dela (`admin-nav`, em `Admin.tsx`): Equipe (usuários e acessos, papéis e permissões, equipe e pausas), Estrutura (filas, categorias, prazos, horários e feriados), Atendimento online (personalizar chat, chatbots), Sistema (políticas de chamados, configurações gerais). Em Chamados também fica a seção **Distribuição** (`admin.estrutura`, módulo `distribuicao`) | O item aparece com pelo menos uma destas: `admin.equipe`, `admin.estrutura`, `admin.conta`, `admin.logs`, `chatbot.editar`, `chat.supervisionar` (campo `algumaPerm` do grupo). Dentro da tela, cada seção segue a permissão dela |

O grupo "Satisfação" saiu do menu: as avaliações estão na aba Satisfação de Relatórios e os chatbots estão na Administração. As telas antigas (`indicadores`, `personalizados`, `exportar`, `avaliacoes`, `relatorio`, `kanban`, `chatbots`, `chat-equipe`) ainda abrem, mas redirecionam para os novos lugares (`SuporteTickets.tsx`).

### Módulos

- **Início** (`Painel.tsx`): atalhos, indicadores, gráfico e meus chamados. Os 16 KPIs (cada um com definição e comparação com o período anterior) também aparecem em Relatórios. Com a API real, usam `GET /inicio` e `GET /painel`. As definições ficam em `supabase/functions/_shared/metricas.ts`; veja `docs/arquitetura.md`.
  - **Início personalizável.** O botão "⚙ Personalizar" deixa cada pessoa escolher atalhos, indicadores (qualquer um dos 16) e blocos (gráfico e meus chamados). A escolha fica salva no navegador (`localStorage`, chave por conta e usuário), não na conta: troca de computador ou navegador volta ao padrão.
  - **Padrão do atendente** (sem `chamados.ver_todos`): primeira fileira de atalhos, TMR, SLA, gráfico e meus chamados. **Padrão da supervisão:** 8 indicadores (criados, resolvidos, backlog, SLA, TMR, TMPR, CSAT e FCR).
  - "Meus chamados em aberto" mostra só Novo, Em atendimento e Aguardando cliente.
  - O contador do menu (meus abertos, aguardando, sem responsável, vencidos e chats em espera) consulta `GET /inicio/contadores` a cada 10 segundos.
- **Chamados** (`telas/time/Fila.tsx`): um bloco só, separado em duas abas, cada uma com o número de chamados que cabem nos filtros atuais.
  - **Sem responsável**: chamados abertos esperando alguém assumir, nas filas que a pessoa atende (a API só devolve esses ao atendente). Usa `GET /tickets?atribuicao=sem_responsavel`.
  - **Com responsável** (`atribuicao=com_responsavel`): quem tem `chamados.ver_todos` vê todos e filtra por **Responsável** (o filtro só aparece nesta aba). Para o atendente sem essa permissão a aba se chama **Comigo** e mostra só os dele; o filtro Responsável não aparece.
  - A aba escolhida fica salva no navegador (`suporte-chamados-aba`; padrão "Sem responsável"). Os atalhos "meus…" do Início abrem a aba Com responsável (para quem vê todos, já filtrada por quem está logado). O atalho "sem responsável" abre a aba Sem responsável.
  - Mesmos filtros e alternador Lista ⇄ Quadro de antes. O Quadro respeita a aba escolhida.
  - Situação "Novo (sem atendente)": é só o status Novo. Com a distribuição automática, um chamado Novo pode já ter responsável (ele continua Novo até o atendimento começar).
- **Relatórios** (`Relatorios.tsx`): uma tela só, que junta indicadores (KPIs) e relatórios. Abas: Chamados, Satisfação (exige `satisfacao.ver`), Chat ao vivo (módulo `chat`) e Canais e acessos. Filtros: período (7, 15, 30, 60 ou 90 dias), fila e atendente.
  - Cada aba mostra os cartões de indicador dela. Clicar num cartão abre ali mesmo o relatório que o explica (mapa `RELATORIO_DO_KPI`), com Gráfico ⇄ Tabela e botão CSV. Abaixo ficam chips com todos os relatórios da área.
  - A aba Chamados mostra também "Produtividade da equipe". A aba Satisfação mostra as avaliações dos clientes (componente `Avaliacoes` embutido).
  - Ficam ocultos na tela os relatórios `op-diario` (criados × resolvidos), `sla-niveis` (SLA por nível) e `chat-pico` (horários de pico), além dos gráficos de idade do backlog e horários de pico. Continuam existindo na API (lista `OCULTOS`).
  - "Relatórios personalizados" não aparece mais na tela. A rota `/relatorios-personalizados` continua na API.
  - **Exportar dados** é um botão dentro de cada aba. A pessoa escolhe a base da aba e marca as colunas na hora. Bases: Chamados (chamados e clientes), Satisfação (avaliações), Chat ao vivo (conversas) e Canais e acessos (backup em JSON, só com `admin.conta`). O CSV é filtrado no navegador a partir de `GET /exportar/{tipo}` e exige `relatorios.exportar`.
  - Com a API real, usa `GET /painel`, os relatórios e `GET /exportar/{tipo}`. O relatório de e-mails recebidos vem vazio até a fase 5.
- **Janelas de chat flutuantes** (`ChatsFlutuantes.tsx`, montado no `Shell.tsx`): para quem tem o módulo `chat` e `chat.atender`. As conversas **em atendimento com a pessoa logada** aparecem no canto inferior direito, em qualquer tela, cada uma com o nome do cliente, a empresa e o número.
  - Minimizar ou abrir clicando na barra (até 3 janelas abertas ao mesmo tempo; abrir uma quarta minimiza a mais antiga). Contador de mensagens não lidas na janela fechada ou minimizada. Responder direto dali (Enter envia). O botão "⤢" abre o Chat ao vivo.
  - Fechar (×) esconde a janela até o cliente escrever de novo (quando as não lidas aumentam).
  - Somem na tela Chat ao vivo, porque o console já mostra tudo. Consultam `GET /chats?situacao=ativos` a cada 3 segundos e a conversa aberta a cada 2,5 segundos (polling).
  - O estado (quais estão abertas e quais foram fechadas) fica salvo no navegador (`localStorage`, chave `suporte-chats-flutuantes`), não na conta.
- **Chat ao vivo** (`Chat.tsx`): console do consultor com abas Em atendimento e Em espera. Ações: aceitar, responder, transferir, abrir chamado a partir da conversa e encerrar. Ao trocar de conversa, o detalhe e o painel são limpos e a resposta atrasada da conversa anterior é descartada. O erro das consultas periódicas some quando a consulta volta a funcionar; o erro de uma ação fica até a próxima ação. Horários das mensagens, "Na fila desde" e "Pausas recentes" usam o fuso da conta. Histórico. A tela "Equipe e pausas" (status de cada atendente, capacidade e pausas) agora é seção da Administração. **Widget flutuante do cliente** (canto inferior direito): chatbot, fila com posição e tempo estimado, e nota de 1 a 5 ao final do atendimento. "Encerrar conversa" mostra erro se a API falhar.
  - Com a API real (fase 2), o console e o widget usam as rotas `/chats/*` e `/chat/*` (veja `docs/api.md`). O menu mostra "Chat ao vivo" quando `me.modulos` traz `chat`; a seção Chatbots da Administração aparece com `chatbots`.
  - O widget recarrega a configuração (`GET /chat/config`) cada vez que é aberto. No horário de atendimento, sem ninguém online, mostra "Consultores ocupados: você entra na fila". Fora do horário, mostra "Fora do horário de atendimento".
  - Console vazio no modo real: "Ninguém esperando. Novas conversas aparecem aqui sozinhas."
  - As telas **consultam a API de tempos em tempos (polling)**. Não há tempo real (Realtime): a mensagem pode demorar alguns segundos para aparecer.
- **Satisfação** (`Satisfacao.tsx`, sem item próprio no menu): avaliações (CSAT, NPS, distribuição das notas, comentários), usadas na aba Satisfação de Relatórios; construtor de chatbot (seção Chatbots da Administração) com 7 tipos de bloco e simulador, e base de conhecimento (FAQ por produto, descrita abaixo). O motor do chatbot é o mesmo da API: a demonstração importa `supabase/functions/_shared/chatbot.ts` (por isso `web/vite.config.ts` libera `fs.allow: [".."]`).
- **Base de conhecimento (FAQ)** (`Satisfacao.tsx`, componente de artigos). Mostra o total de perguntas, quantas estão publicadas e quantas estão "a validar" (rascunho: o cliente não vê). Filtros: busca (a partir de 3 letras, mesma regra da API), produto, seção e situação (publicadas, rascunhos, a validar). A tabela traz código, pergunta com trecho da resposta, seção, produtos ("Todos" quando não há produto), visualizações, "achou útil" (%) e situação. Quem tem `artigos.editar` vê "Nova pergunta" e "editar". O formulário tem código, pergunta, resposta, seção do FAQ (com sugestão das seções que já existem), link opcional, categoria em que a pergunta é sugerida ao abrir chamado, produtos (nenhum marcado = todos os clientes), palavras-chave, "Publicada (o cliente vê)" e "Resposta a validar". Se a pergunta está publicada e a validar ao mesmo tempo, a tela avisa que o cliente vai ver. "Apagar" pede confirmação.
- **Perguntas frequentes do cliente** (`telas/cliente/Faq.tsx`, novo, usado por `CentralAjuda.tsx` e `AbrirChamado.tsx`): carrega `GET /artigos` (a API já devolve só o que o cliente pode ver). Se a consulta falhar, a tela segue sem FAQ. Agrupa por seção; sem seção, vai para "Outras perguntas".
- **Clientes** (`Clientes.tsx`): clientes, empresas e importação por CSV em 3 passos (na demonstração, o e-mail de cada linha passa pela mesma validação da API; linha com e-mail inválido entra na lista de erros). Em Empresas, a coluna "Produtos" mostra os produtos contratados; quem tem `clientes.editar` marca e desmarca (`PUT /empresas-clientes/{id}/produtos`). Empresa sem produto mostra "Nenhum produto: os clientes só veem perguntas gerais". Normalmente os produtos chegam do Silva Connect na sincronização (`POST /empresas-clientes`).

> Atenção: o módulo `clientes` ainda não existe no back-end real, então a coluna "Produtos" de Empresas só aparece na demonstração. > A confirmar: com a API real, `GET /empresas-clientes` devolve os produtos como códigos (`id_externo`) e `GET /produtos` devolve os ids; a tela compara com os ids. Isso precisa ser ajustado quando o módulo existir no back-end.
- **Quadro** (`Kanban.tsx`): deixou de ser tela própria. É a visualização "Quadro" da tela Chamados e usa os mesmos filtros (o filtro de situação só aparece na Lista). Cartões por status; arrastar um cartão segue as regras de transição da API. O alternador Lista ⇄ Quadro fica no topo e a escolha é salva no navegador (`localStorage`, chave `suporte-chamados-visao`).
- **Administração** (`Admin.tsx`), Configurações com menu interno (`admin-nav`) e busca. Na lateral, é um item único:
  - políticas, em 8 abas: Clientes, Atendentes, Chamados por e-mail, Respostas por e-mail, Notificações por e-mail, Avaliação, Reabertura e Geral. O campo "Atribuição automática de atendentes" saiu daqui: agora é a seção Distribuição;
  - **Distribuição** (`Distribuicao.tsx`, grupo Chamados, `admin.estrutura`): ver abaixo;
  - chamados inativos;
  - filas, categorias, SLA e turnos (reaproveita as telas que já existem);
  - personalizar o chat, chatbots e equipe e pausas (esta com `chat.supervisionar`);
  - e-mail: caixa de entrada, simular recebimento, modelos, logs de recebidos e enviados;
  - API e tokens (o token aparece uma única vez) e webhooks (testar e ver entregas);
  - usuários e acessos e papéis e permissões (matriz de 16 permissões);
  - lista de bloqueio e IPs permitidos;
  - auditoria e log de acessos.
- **Distribuição** (Administração › Chamados › Distribuição, `Distribuicao.tsx`, usa `/admin/distribuicao`): define como os chamados novos ganham responsável sozinhos.
  - **Como distribuir**: Desligada (o chamado fica em "Sem responsável" até alguém assumir), Rodízio (um para cada pessoa da fila, em ordem; recebe quem pegou chamado há mais tempo) ou Menos ocupado (quem tem menos chamados abertos; empate segue o rodízio).
  - Filtros (desativados com a distribuição desligada): "Só para quem está online" (pausa e offline ficam de fora), "Ao escalar, entregar para alguém da nova fila" e "Limite de chamados abertos por pessoa" (0 a 500; 0 = sem limite). Botões Salvar e Cancelar; valem para os próximos chamados.
  - **Filas agora** (atualiza a cada 15 segundos): para cada fila ativa, quantos chamados estão sem responsável, quem é o próximo a receber e a tabela de membros com status, chamados abertos, último recebido ("nunca" se for o caso) e se recebe ("Não (não está online)" ou "Não (no limite)").
  - **Distribuir agora** (por fila) e **Distribuir todos agora** entregam os chamados que já estão sem responsável. Ficam desabilitados com a distribuição desligada, sem chamados pendentes ou com alterações não salvas. A tela diz quantos foram distribuídos e quantos seguem sem responsável porque ninguém pode receber.
- **Contatos** (`Contatos.tsx`, tela `contatos`, protótipo de 16/12/2026): solicitações de contato do cliente ou do time. Fonte: quadros "Contato – Our side" e "ClivDesk – suporte" do Confluence. Só aparece para o time; o cliente recebe `403 sem_permissao` nas rotas. Usa as rotas `/contatos` da API de demonstração (`web/src/demo/rotasContatos.ts`). Não existe back-end real.
  - **Resumo** no topo: em aberto, aguardando nós (novos ou com resposta do cliente), resolvidos nos últimos 30 dias e tempo médio até resolver (em horas, últimos 30 dias).
  - **Abas:** Em aberto (padrão), Resolvidos e Todos.
  - **Filtros:** busca por nome, empresa, assunto ou `#número`; assunto; responsável (inclui "sem responsável"); quem pediu (cliente ou time). A tabela ordena por número, cliente, assunto, último trâmite, responsável e prioridade.
  - **Novo contato** (gaveta): escolher o cliente (busca por nome, e-mail ou empresa), assunto, responsável (padrão: quem está criando) e o que será escrito (a mensagem, o "valor" do quadro do Confluence, com pelo menos 10 caracteres). A opção "avisar por e-mail" vem marcada. O contato nasce com origem "time" e status "aguardando cliente".
  - **Detalhe** (gaveta): trocar o responsável ou o assunto, ver os trâmites (cada um mostra se o aviso saiu por e-mail), responder ao cliente (com a opção de já resolver), resolver e reabrir. Não dá para responder a contato resolvido: reabra antes.
  - **Regras:** o assunto define a prioridade (baixa, normal, alta ou urgente). Status: novo (ninguém respondeu), aguardando cliente (o time respondeu por último), aguardando time (o cliente respondeu por último) e resolvido. Resolvido vira estatística. O e-mail ao cliente tem o título "Você tem uma nova solicitação de contato".
  - > A confirmar: a tela do lado do cliente (solicitar contato) ainda não existe nem tem desenho.
  - O "valor" do quadro do Confluence é o texto escrito no contato (confirmado pelo usuário em 16/12/2026). A tabela mostra um trecho dele na coluna Mensagem.
  - > A confirmar: a lista final de assuntos e prioridades, que deve ser configurável por conta. Hoje há 7 assuntos fixos na demonstração.
- **Acompanhamento do atendente** (`Atendente.tsx`, tela `atendente`): abre ao clicar no nome do atendente em Relatórios, Equipe e pausas e Usuários e acessos. Usa `GET /equipe/{id}/atividade`. Mostra:
  - resumo (abertos, aguardando cliente, vencidos, resolvidos em 30 dias, TMR, nota média e chats ativos);
  - chamados em aberto, do mais antigo para o mais novo, com o tempo correndo, o prazo e o último envio ao cliente;
  - as últimas 30 tratativas enviadas;
  - as últimas 10 conversas do chat.
  - Supervisão (`chamados.ver_todos` ou `chat.supervisionar`) abre qualquer atendente; o atendente abre só o próprio.
- **Gráficos** (`graficos.tsx`): linha, barras, barras horizontais e mapa de calor, com tooltip e paleta de cores validada.
- A demonstração também simula clientes entrando na fila do chat e respondendo.

### Mudanças nas telas existentes

- **Menu enxuto (10/12/2026).** Chamados e Relatórios são itens únicos, sem submenus. "Meus chamados" saiu do menu: virou a aba "Com responsável" ("Comigo" para o atendente) da tela Chamados. Os filtros que eram submenus (situação, prazos, prioridade, visões) ficam dentro da tela Chamados. As seções "Dados da empresa", "Logotipo e cores" e "Sessão e login" saíram da Administração; as rotas `/admin/conta` e `/admin/seguranca` continuam na API. O fuso fica no padrão America/Sao_Paulo e não é mais editável pela tela.
- **Administração sem submenu na lateral (10/12/2026).** Virou um item único (`{ nome: "admin" }`), que abre a tela de configurações com o menu interno dela. O item aparece para quem tem ao menos uma destas permissões: `admin.equipe`, `admin.estrutura`, `admin.conta`, `admin.logs`, `chatbot.editar`, `chat.supervisionar`.
- **Respostas padrão saíram das telas (10/12/2026).** Saíram a seção da Administração, a aba "respostas" de `Configuracoes.tsx`, o seletor "Resposta padrão" da caixa de resposta do chamado (`conversa.tsx`, `DetalheTime.tsx`), a "Resposta rápida" do console do chat (`Chat.tsx`) e a função `aplicarVariaveis` (`util/formato.ts`). As rotas `/respostas-padrao` e a tabela continuam na API e no banco.
- **Topo do chamado, para o time** (`DetalheTime.tsx`): o bloco, que se chamava "Solicitação do cliente", agora é **"O que o cliente está pedindo"**. Traz:
  - **Motivo do chamado** (a categoria e a descrição da categoria), **Quem pediu** (pessoa e empresa; "Sistema (API)" se não houve pessoa), **Por onde** (origem em palavras: Portal de suporte, Chat ao vivo, E-mail ou Integração (API)), **Quando** e **Nível e prioridade** (com Básico, Intermediário e Avançado);
  - a descrição inteira e as informações preenchidas (campos extras da categoria, com o rótulo do campo);
  - as provas (prints e vídeos do cliente), o relógio "Em aberto há…" (atualiza a cada 30 segundos; amarelo em alerta de prazo e vermelho com prazo vencido) e a última resposta enviada ao cliente.
  - Na conversa, cada mensagem do time sai marcada "Enviado ao cliente · portal e e-mail" e a do cliente "Recebido do cliente".
- **Abas do chamado, para o time** (`DetalheTime.tsx`), abaixo do bloco acima:
  - **Conversa**: respostas ao cliente e notas internas.
  - **Cliente**: usa `GET /tickets/{id}/cliente`. Mostra quem é (nome, e-mail, desde quando, último acesso), a empresa e os produtos contratados, números (chamados no total, em aberto, resolvidos, chats e nota média), "Outros chamados desta pessoa" (ou da empresa, se o chamado não foi aberto por um cliente) e os chats recentes. Os outros chamados respeitam a visibilidade de quem olha.
  - **Histórico** (com contador): eventos do chamado. A troca de responsável mostra "de → para" pelo **nome**. A atribuição automática aparece como "sistema · Distribuição automática".
- **Abrir chamado** (`AbrirChamado.tsx`): a descrição precisa de no mínimo 200 caracteres (há contador e um exemplo de texto) e, para o cliente, pelo menos uma foto ou vídeo. O time pode anexar depois (ex.: chamado recebido por telefone).

- A tela Chamados ainda aceita presets (situação, prazos, prioridade, meus, sem-responsavel), por exemplo os vindos dos atalhos do Início: ela abre com os filtros já aplicados e na aba certa (`meus`, `meus-aguardando` e `meus-resolvidos` abrem Com responsável; `sem-responsavel` abre Sem responsável).
- `Configuracoes` aceita `abaInicial` e `semAbas`.
- Em "Abrir chamado", o time escolhe a empresa e a prioridade.
- No detalhe do chamado do cliente há a avaliação (estrelas, NPS e comentário) quando o chamado está Resolvido ou Fechado e o módulo `avaliacoes` existe (back-end real ou demonstração).
- O widget flutuante de chat só aparece com o módulo `chat` (back-end real desde a fase 2, e demonstração).
- Em modo real, a tela de Configurações mostra as seções com módulo disponível: usuários e acessos, papéis e permissões, políticas, chamados inativos e auditoria, além das de estrutura (filas, categorias, SLA, calendários, respostas, geral). Seções de e-mail, API, webhooks, bloqueios e IPs ficam só na demonstração.

### Papéis

Quatro papéis padrão: Administrador (tudo), Gestor, Supervisor e Atendente. As permissões são as 16 da matriz de papéis, por exemplo `chamados.encerrar`, `chat.atender`, `relatorios.exportar`, `admin.equipe`. Na API real, o papel e as permissões do usuário vêm em `GET /me` (`papel`, `permissoes_sistema`) e são conferidos no servidor. Veja `docs/permissoes.md`.

> Atenção: no back-end real, as políticas são salvas, mas só quatro são aplicadas (`cliente.pode_definir_prioridade`, `reabertura.permitida`, `geral.remover_avaliacao_ao_reabrir` e `avaliacao.chamado_ao_finalizar`). Cronômetros não rodam. A atribuição automática roda (seção Distribuição, tela e `/admin/distribuicao`). Veja `docs/api.md`.

> A confirmar: o desenho final dos módulos depende da aprovação do protótipo.

> Atenção: a regra de 200 caracteres e de foto ou vídeo é cobrada só na tela. A API ainda aceita chamado fora dessa regra (pendência).

> Atenção: não há integração com WhatsApp. As respostas do time saem pelo portal e por e-mail (pendência).

## Ambiente de desenvolvimento

`web/src/main.tsx` é uma página só para desenvolvimento local: lê o JWT SSO do parâmetro `?sso=` da URL (guarda em `sessionStorage` da aba e limpa a barra de endereço) ou de um campo para colar. O parâmetro `?chamado=<id>` abre direto num chamado. Como gerar o link: `docs/como-rodar.md`. Em produção, quem renderiza o componente é a plataforma.

## Pendências

- O visual "padrão do Silva Connect" não foi aplicado. As telas têm estilo próprio, com a cor da marca da conta.
- Os links sugeridos das categorias (`artigos_sugeridos`) continuam sendo buscados só no título. A busca de perguntas do FAQ usa `GET /artigos`.
- A deflexão (autoatendimento) conta só conversas resolvidas pelo chatbot; abrir ou votar em artigo ainda não entra na métrica.
- As perguntas "a validar" (32) precisam de validação interna antes de publicar. Estão como rascunho, e o cliente não vê.
- Os tutoriais WIKI-001 a WIKI-026 citados no FAQ ainda não têm link, porque os vídeos não foram gravados. As respostas aparecem sem o link do tutorial.
- O produto da empresa ainda não é gravado no chamado.
- Início personalizável salvo só no navegador (não acompanha a pessoa em outro computador).
- Não há testes automatizados de componentes. A verificação foi manual no navegador.
- Falta definir o formato de entrega do pacote ao Silva Connect (pacote npm privado, CDN interno etc.). O build como biblioteca já existe (`build:lib`).
- A lista de responsáveis e de membros usa `GET /usuarios?por_pagina=100`. Não escala para mais de 100 usuários.
- Botão flutuante ou item de menu no Silva Connect: a cargo da plataforma.
- Chat sem tempo real: as telas usam polling (consulta periódica), sem Supabase Realtime.
- Conversa esquecida na fila não é marcada como abandonada: não há job para isso (veja `docs/arquitetura.md`).
