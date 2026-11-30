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

Um arquivo HTML único (cerca de 317 KB) que mostra as telas reais sem servidor, sem banco e sem internet. Gere com `npm --prefix web run build:demo` (sai em `web/dist-demo/sistema-tickets-demonstracao.html`, pasta no `.gitignore`) e abra com dois cliques. Para desenvolver, `npm --prefix web run dev:demo`.

- Usa a prop `api` do `SuporteTickets` com uma API em memória (`web/src/demo/apiDemo.ts`) que imita a real: perfis e visibilidade, transições de status, SLA em horas úteis (fuso fixo -03:00), pausa em "Aguardando cliente", escalação, reabertura, nota interna escondida do cliente, mascaramento de senhas e chaves, notificações e um job de SLA que roda a cada chamada.
- Dados fictícios (`web/src/demo/dados.ts`): Carla e Bruno são clientes de empresas diferentes; André atende as filas Básico e Intermediário; Gabriela é gestora. Há 5 chamados de exemplo e 2 respostas padrão.
- A barra do topo troca de perfil, tem "Como testar" (roteiro curto) e "Recomeçar" (apaga os dados e volta ao início).
- Os dados ficam no `localStorage` do navegador. Anexos só valem na mesma sessão.
- O código de máscara de senhas é o mesmo da API (`supabase/functions/_shared/mascarar.ts`, importado pela demo; por isso o `tsconfig` tem `allowImportingTsExtensions`).
- Verificado no navegador, abrindo o arquivo local: a fila do André tem as abas Básico, Intermediário e Avançado; escalar gerou a nota "Escalado de Básico para Intermediário" e o histórico "Nível Básico → Intermediário"; a Carla abriu o chamado #6 com previsão de 48 h úteis e o aviso de senha mascarada.

> Atenção: a demonstração **não substitui a homologação** nem os testes da API real. É uma réplica das regras principais, para navegar e entender as telas. Não há banco, autenticação (SSO), limite de requisições nem LGPD.

> Atenção: as regras do job não são simuladas: encerramento automático de chamado parado, lembrete, alertas de prazo na plataforma e e-mails. O "job de SLA" da demo só recalcula o que acontece a cada chamada.

> A confirmar: a demo é uma segunda implementação das regras. Se a API mudar, a `apiDemo.ts` pode ficar diferente do comportamento real.

## Ambiente de desenvolvimento

`web/src/main.tsx` é uma página só para desenvolvimento local: lê o JWT SSO do parâmetro `?sso=` da URL (guarda em `sessionStorage` da aba e limpa a barra de endereço) ou de um campo para colar. O parâmetro `?chamado=<id>` abre direto num chamado. Como gerar o link: `docs/como-rodar.md`. Em produção, quem renderiza o componente é a plataforma.

## Pendências

- O visual "padrão do Silva Connect" não foi aplicado. As telas têm estilo próprio, com a cor da marca da conta.
- Busca de artigos só nos títulos dos `artigos_sugeridos` das categorias, porque não existe API de busca do FAQ.
- Métrica de deflexão (fase 2) não implementada.
- Não há testes automatizados de componentes. A verificação foi manual no navegador.
- Falta definir o formato de entrega do pacote ao Silva Connect (pacote npm privado, CDN interno etc.). O build como biblioteca já existe (`build:lib`).
- A lista de responsáveis e de membros usa `GET /usuarios?por_pagina=100`. Não escala para mais de 100 usuários.
- Botão flutuante ou item de menu no Silva Connect: a cargo da plataforma.
