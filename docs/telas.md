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
| Central de ajuda | Busca nos artigos sugeridos, atalhos por categoria, até 3 chamados abertos mais recentes e botão "Abrir chamado" |
| Abrir chamado | 3 passos: categoria (com artigos sugeridos), assunto e descrição (com artigos relacionados enquanto digita), campos extras e anexos (até 10). A mensagem de deflexão aparece acima de "Enviar chamado". A confirmação mostra o número e "Previsão de retorno até ..." |
| Meus chamados | Lista com número, assunto, status e última atualização, com abas Abertos e Fechados, paginada (20 por página) |
| Detalhe do chamado | Status, previsão, conversa com anexos, caixa de resposta. Em Resolvido: "Confirmar solução" e "Reabrir" (com motivo). Em Fechado: "Abrir novo chamado" |

Regras vistas pelo cliente:

- O status usa linguagem própria: "Aguardando cliente" aparece como "Aguardando sua resposta".
- Nota interna, histórico e eventos nunca aparecem.
- O cliente não escolhe prioridade.
- Em Resolvido não há caixa de resposta: ele confirma ou reabre.

## Telas do time (atendente e gestor)

Os níveis aparecem com o nome (Básico, Intermediário e Avançado). Veja `docs/arquitetura.md`.

| Tela | O que mostra |
| --- | --- |
| Fila de atendimento | Abas "Meus chamados", uma por fila ativa e, só para o gestor, "Todos". Colunas: número, empresa, assunto, categoria, status, prioridade, responsável e SLA. Filtros: busca, status, prioridade, categoria, empresa, responsável (fora de "Meus chamados") e SLA. Ordenada pelo vencimento mais próximo, paginada (50) e atualizada a cada 60 segundos. Por padrão mostra só abertos |
| Detalhe do chamado | Resumo (empresa, status, nível e fila, prioridade e responsável editáveis, SLA). Ações: Assumir, Escalar (nível e motivo), Resolver (mensagem de solução) e, só para o gestor, Encerrar (motivo). Conversa com abas "Resposta ao cliente" e "Nota interna", resposta padrão (com `{{cliente_nome}}` e `{{numero}}` substituídos), opção "Aguardar resposta do cliente" e anexos. Lateral: cliente, outros chamados da empresa e histórico de eventos. O histórico traduz nível e status para os nomes, e o cabeçalho não repete o nome quando a fila tem o mesmo nome do nível |

SLA na fila: a cor vem com ícone e texto (no prazo, perto de vencer, vencido ou pausado). O "tempo restante" é a diferença em horas corridas até o vencimento, como aproximação. O vencimento em si é calculado em horas úteis pelo banco.

## Tela do gestor: Configurações

Abas, todas pela API (veja "Configuração" em `docs/api.md`):

| Aba | O que faz |
| --- | --- |
| Geral | Dias de encerramento automático e de reabertura, tamanho máximo de anexo, mensagem de deflexão e link do chamado nos e-mails (`url_chamado_modelo`) |
| Categorias | Cria e edita categorias, nível e fila padrão, campos extras, artigos sugeridos e ativa/desativa |
| Filas | Cria filas, ativa/desativa e gerencia membros |
| SLA | Edita as políticas de SLA por nível |
| Calendários | Turnos e feriados |
| Respostas padrão | Cria, edita e apaga |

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
- O `index.ts` também exporta `ApiTickets`, `ErroApi` e os tipos da API.

## Build como biblioteca

`npm --prefix web run build:lib` confere os tipos e gera, em `web/dist-lib/`, o `suporte-tickets.js` (ES module, cerca de 91 KB) e o CSS. O React e o `react-dom` ficam de fora: o Silva Connect fornece os dele. A configuração está em `web/vite.lib.config.ts` e a pasta `dist-lib/` está no `.gitignore`.

> A confirmar: o formato de entrega ao Silva Connect (pacote npm privado, CDN interno etc.) ainda não foi definido.

## Demonstração

Um arquivo HTML único (cerca de 550 KB com o sistema completo) que mostra as telas reais sem servidor, sem banco e sem internet. Gere com `npm --prefix web run build:demo` (sai em `web/dist-demo/sistema-tickets-demonstracao.html`, pasta no `.gitignore`) e abra com dois cliques. Para desenvolver, `npm --prefix web run dev:demo`.

- Usa a prop `api` do `SuporteTickets` com uma API em memória (`web/src/demo/apiDemo.ts`) que imita a real: perfis e visibilidade, transições de status, SLA em horas úteis (fuso fixo -03:00), pausa em "Aguardando cliente", escalação, reabertura, nota interna escondida do cliente, mascaramento de senhas e chaves, notificações e um job de SLA que roda a cada chamada.
- Dados fictícios (`web/src/demo/dados.ts`): Carla e Bruno são clientes de empresas diferentes; André atende as filas Básico e Intermediário; Gabriela é gestora. Há 5 chamados de exemplo e 2 respostas padrão.
- A demonstração abre como Gabriela (administradora), para o sistema completo aparecer de cara. Na barra do topo aparece "Versão de teste · data e hora do build" (valor definido em `web/vite.demo.config.ts`, horário de Brasília), para conferir se o arquivo aberto é o mais novo.
- A barra do topo troca de perfil, tem "Como testar" (roteiro curto) e "Recomeçar" (apaga os dados e volta ao início).
- Os dados ficam no `localStorage` do navegador. Anexos só valem na mesma sessão.
- O código de máscara de senhas é o mesmo da API (`supabase/functions/_shared/mascarar.ts`, importado pela demo; por isso o `tsconfig` tem `allowImportingTsExtensions`).
- Verificado no navegador, abrindo o arquivo local: a fila do André tem as abas Básico, Intermediário e Avançado; escalar gerou a nota "Escalado de Básico para Intermediário" e o histórico "Nível Básico → Intermediário"; a Carla abriu o chamado #6 com previsão de 48 h úteis e o aviso de senha mascarada.

> Atenção: a demonstração **não substitui a homologação** nem os testes da API real. É uma réplica das regras principais, para navegar e entender as telas. Não há banco, autenticação (SSO), limite de requisições nem LGPD.

> Atenção: as regras do job não são simuladas: encerramento automático de chamado parado, lembrete, alertas de prazo na plataforma e e-mails. O "job de SLA" da demo só recalcula o que acontece a cada chamada.

> A confirmar: a demo é uma segunda implementação das regras. Se a API mudar, a `apiDemo.ts` pode ficar diferente do comportamento real.

## Sistema completo (protótipo)

> Atenção: protótipo navegável. A **fase 1 do back-end já existe** (papéis, equipe, status e pausas, políticas e dados da conta, avaliação do chamado, log de acessos e auditoria). A **fase 2 também existe** (chat ao vivo com fila, chatbots e avaliação do chat). A **fase 3 também existe** (Início, Indicadores, relatórios, relatórios personalizados e exportação). O resto (clientes, artigos, e-mail recebido, tokens e webhooks) continua só na demonstração. Decisão em `docs/decisoes/0009-sistema-completo-prototipo.md`. No modo real, as telas aparecem conforme o campo `modulos` de `GET /me`; na demonstração, todas aparecem.

Pedido do Felipe em 01/12/2026: um sistema de atendimento completo, com referências de outro help desk, sem copiar. Como abrir: `docs/como-rodar.md` (demonstração).

### Estrutura

- **Menu lateral** (`web/src/sistema/Shell.tsx`) com grupos, e cada item só aparece se o papel do usuário tem a permissão. Na barra superior: busca global (menus e `#número` do chamado), status do atendente (online, pausa com motivo ou offline), contador da fila do chat e sininho.
- Menu, seções de Configurações e telas aparecem conforme `me.modulos` (`temModulo(modulo)` no contexto, em `web/src/contexto.tsx`) e conforme a permissão do papel (`pode`). Item sem módulo associado aparece sempre. Módulos do back-end de hoje: `chamados`, `kanban`, `papeis`, `equipe`, `status`, `politicas`, `conta`, `avaliacoes`, `auditoria`, `chat`, `chatbots`, `inicio` e `relatorios`. Com a API real, o time abre no Início.
- A tela atual no contexto virou `{ nome, id?, preset?, secao? }`, com `navegar()` e `pode(permissao)`. `GET /me` ganhou `papel`, `permissoes_sistema`, `status` e `demonstracao`.

### Mapa do menu

| Grupo | Itens | Permissão |
| --- | --- | --- |
| Início | Atalhos, indicadores e meus chamados (personalizável) | Time (módulo `inicio`) |
| Chamados | Por situação (todos os abertos, aguardando atendente, em atendimento, aguardando cliente, resolvidos, fechados), prazos (vencido, perto de vencer), prioridade (urgente, alta) e visões (filas de atendimento, quadro kanban) | Existem no real |
| Meus chamados | Em aberto, aguardando cliente, resolvidos | Existem no real |
| Chat ao vivo | Atendimento, Histórico, Equipe e pausas | `chat.atender`; equipe: `chat.supervisionar` |
| Clientes | Clientes, Empresas, Importar clientes | `clientes.ver`; importar: `clientes.editar` |
| Satisfação | Avaliações, Chatbots | `satisfacao.ver`, `chatbot.editar` |
| Relatórios | Indicadores (KPIs), Relatórios, Relatórios personalizados, Exportar dados | `relatorios.ver`; exportar: `relatorios.exportar`. Existem no real (módulo `relatorios`) |
| Base de conhecimento | Artigos | Só demonstração |
| Administração | Equipe (usuários e acessos, papéis e permissões), Estrutura (filas, categorias, prazos, horários e feriados, respostas padrão), Conta e sistema (configurações da conta e gerais) | `admin.equipe`, `admin.estrutura`, `admin.conta` |

### Módulos

- **Início e Indicadores** (`Painel.tsx`): Início com atalhos, indicadores, gráfico e meus chamados. Indicadores com 16 KPIs (cada um com definição e comparação com o período anterior), gráficos (criados × resolvidos, SLA por nível, idade do backlog, horário de pico, satisfação, categorias) e a tabela da equipe. Com a API real, usam `GET /inicio` e `GET /painel`. As definições ficam em `supabase/functions/_shared/metricas.ts`; veja `docs/arquitetura.md`.
  - **Início personalizável.** O botão "⚙ Personalizar" deixa cada pessoa escolher atalhos, indicadores (qualquer um dos 16) e blocos (gráfico e meus chamados). A escolha fica salva no navegador (`localStorage`, chave por conta e usuário), não na conta: troca de computador ou navegador volta ao padrão.
  - **Padrão do atendente** (sem `chamados.ver_todos`): primeira fileira de atalhos, TMR, SLA, gráfico e meus chamados. **Padrão da supervisão:** 8 indicadores (criados, resolvidos, backlog, SLA, TMR, TMPR, CSAT e FCR).
  - "Meus chamados em aberto" mostra só Novo, Em atendimento e Aguardando cliente.
  - O contador do menu (meus abertos, aguardando, sem responsável, vencidos e chats em espera) consulta `GET /inicio/contadores` a cada 10 segundos.
- **Relatórios** (`Relatorios.tsx`): catálogo de 30 relatórios por grupo (Chamados: operação, clientes e empresas, SLA, produtividade; Satisfação; Chat ao vivo: volume e horários, tempos e pausas; Canais e integrações; Outros: acessos). Cada relatório alterna Tabela ⇄ Gráfico e exporta CSV. Relatórios personalizados (fonte chamados, chats ou avaliações; agrupamento; métrica; período), com prévia e salvos na conta. Exportação de dados (clientes, chamados, chats e avaliações em CSV) e backup em JSON (só com `admin.conta`). O período vai até 90 dias. O relatório de e-mails recebidos vem vazio até a fase 5.
- **Chat ao vivo** (`Chat.tsx`): console do consultor com abas Em atendimento e Em espera. Ações: aceitar, responder, respostas rápidas, transferir, abrir chamado a partir da conversa e encerrar. Histórico e a tela Equipe e pausas (status de cada atendente, capacidade e pausas). **Widget flutuante do cliente** (canto inferior direito): chatbot, fila com posição e tempo estimado, e nota de 1 a 5 ao final do atendimento.
  - Com a API real (fase 2), o console e o widget usam as rotas `/chats/*` e `/chat/*` (veja `docs/api.md`). O menu mostra "Chat ao vivo" e "Chatbots" quando `me.modulos` traz `chat` e `chatbots`.
  - O widget recarrega a configuração (`GET /chat/config`) cada vez que é aberto. No horário de atendimento, sem ninguém online, mostra "Consultores ocupados: você entra na fila". Fora do horário, mostra "Fora do horário de atendimento".
  - Console vazio no modo real: "Ninguém esperando. Novas conversas aparecem aqui sozinhas."
  - As telas **consultam a API de tempos em tempos (polling)**. Não há tempo real (Realtime): a mensagem pode demorar alguns segundos para aparecer.
- **Satisfação** (`Satisfacao.tsx`): avaliações (CSAT, NPS, distribuição das notas, comentários), construtor de chatbot com 7 tipos de bloco e simulador, e base de conhecimento (artigos). O motor do chatbot é o mesmo da API: a demonstração importa `supabase/functions/_shared/chatbot.ts` (por isso `web/vite.config.ts` libera `fs.allow: [".."]`).
- **Clientes** (`Clientes.tsx`): clientes, empresas e importação por CSV em 3 passos.
- **Kanban** (`Kanban.tsx`): quadro por status. Arrastar um cartão segue as regras de transição da API.
- **Administração** (`Admin.tsx`), Configurações com submenu e busca:
  - dados da empresa, logotipo e cores;
  - políticas, em 8 abas: Clientes, Atendentes, Chamados por e-mail, Respostas por e-mail, Notificações por e-mail, Avaliação, Reabertura e Geral;
  - chamados inativos;
  - filas, categorias, respostas padrão, SLA e turnos (reaproveita as telas que já existem);
  - personalizar o chat;
  - e-mail: caixa de entrada, simular recebimento, modelos, logs de recebidos e enviados;
  - API e tokens (o token aparece uma única vez) e webhooks (testar e ver entregas);
  - usuários e acessos e papéis e permissões (matriz de 16 permissões);
  - sessão, lista de bloqueio e IPs permitidos;
  - auditoria e log de acessos.
- **Acompanhamento do atendente** (`Atendente.tsx`, tela `atendente`): abre ao clicar no nome do atendente em Indicadores, Equipe e pausas e Usuários e acessos. Usa `GET /equipe/{id}/atividade`. Mostra:
  - resumo (abertos, aguardando cliente, vencidos, resolvidos em 30 dias, TMR, nota média e chats ativos);
  - chamados em aberto, do mais antigo para o mais novo, com o tempo correndo, o prazo e o último envio ao cliente;
  - as últimas 30 tratativas enviadas;
  - as últimas 10 conversas do chat.
  - Supervisão (`chamados.ver_todos` ou `chat.supervisionar`) abre qualquer atendente; o atendente abre só o próprio.
- **Gráficos** (`graficos.tsx`): linha, barras, barras horizontais e mapa de calor, com tooltip e paleta de cores validada.
- A demonstração também simula clientes entrando na fila do chat e respondendo.

### Mudanças nas telas existentes

- **Menu enxuto para o atendente.** Quem não tem `chamados.ver_todos` não vê no menu Resolvidos, Fechados, Perto de vencer, Urgente, Alta e Quadro (kanban).
- **Topo do chamado, para o time** (`DetalheTime.tsx`): bloco "Solicitação do cliente" com quem pediu, empresa, categoria, assunto, descrição completa, prints e vídeos do cliente, o relógio "Em aberto há…" (atualiza a cada 30 segundos; amarelo em alerta de prazo e vermelho com prazo vencido) e a última resposta enviada ao cliente. Na conversa, cada mensagem do time sai marcada "Enviado ao cliente · portal e e-mail" e a do cliente "Recebido do cliente".
- **Abrir chamado** (`AbrirChamado.tsx`): a descrição precisa de no mínimo 200 caracteres (há contador e um exemplo de texto) e, para o cliente, pelo menos uma foto ou vídeo. O time pode anexar depois (ex.: chamado recebido por telefone).

- A fila aceita presets vindos do menu (situação, prazos, prioridade, meus).
- `Configuracoes` aceita `abaInicial` e `semAbas`.
- Em "Abrir chamado", o time escolhe a empresa e a prioridade.
- No detalhe do chamado do cliente há a avaliação (estrelas, NPS e comentário) quando o chamado está Resolvido ou Fechado e o módulo `avaliacoes` existe (back-end real ou demonstração).
- O widget flutuante de chat só aparece com o módulo `chat` (back-end real desde a fase 2, e demonstração).
- Em modo real, a tela de Configurações mostra as seções com módulo disponível: usuários e acessos, papéis e permissões, políticas, dados da conta, aparência, segurança, chamados inativos e auditoria, além das de estrutura (filas, categorias, SLA, calendários, respostas, geral). Seções de e-mail, API, webhooks, bloqueios e IPs ficam só na demonstração.

### Papéis

Quatro papéis padrão: Administrador (tudo), Gestor, Supervisor e Atendente. As permissões são as 16 da matriz de papéis, por exemplo `chamados.encerrar`, `chat.atender`, `relatorios.exportar`, `admin.equipe`. Na API real, o papel e as permissões do usuário vêm em `GET /me` (`papel`, `permissoes_sistema`) e são conferidos no servidor. Veja `docs/permissoes.md`.

> Atenção: no back-end real, as políticas são salvas, mas só quatro são aplicadas (`cliente.pode_definir_prioridade`, `reabertura.permitida`, `geral.remover_avaliacao_ao_reabrir` e `avaliacao.chamado_ao_finalizar`). Atribuição automática e cronômetros não rodam. Veja `docs/api.md`.

> A confirmar: o desenho final dos módulos depende da aprovação do protótipo.

> Atenção: a regra de 200 caracteres e de foto ou vídeo é cobrada só na tela. A API ainda aceita chamado fora dessa regra (pendência).

> Atenção: não há integração com WhatsApp. As respostas do time saem pelo portal e por e-mail (pendência).

## Ambiente de desenvolvimento

`web/src/main.tsx` é uma página só para desenvolvimento local: lê o JWT SSO do parâmetro `?sso=` da URL (guarda em `sessionStorage` da aba e limpa a barra de endereço) ou de um campo para colar. O parâmetro `?chamado=<id>` abre direto num chamado. Como gerar o link: `docs/como-rodar.md`. Em produção, quem renderiza o componente é a plataforma.

## Pendências

- O visual "padrão do Silva Connect" não foi aplicado. As telas têm estilo próprio, com a cor da marca da conta.
- Busca de artigos só nos títulos dos `artigos_sugeridos` das categorias, porque não existe API de busca do FAQ.
- A deflexão (autoatendimento) conta só conversas resolvidas pelo chatbot; não há artigos no back-end.
- Início personalizável salvo só no navegador (não acompanha a pessoa em outro computador).
- Não há testes automatizados de componentes. A verificação foi manual no navegador.
- Falta definir o formato de entrega do pacote ao Silva Connect (pacote npm privado, CDN interno etc.). O build como biblioteca já existe (`build:lib`).
- A lista de responsáveis e de membros usa `GET /usuarios?por_pagina=100`. Não escala para mais de 100 usuários.
- Botão flutuante ou item de menu no Silva Connect: a cargo da plataforma.
- Chat sem tempo real: as telas usam polling (consulta periódica), sem Supabase Realtime.
- Conversa esquecida na fila não é marcada como abandonada: não há job para isso (veja `docs/arquitetura.md`).
