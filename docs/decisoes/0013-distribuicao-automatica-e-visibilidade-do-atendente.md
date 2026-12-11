# 0013 – Distribuição automática de chamados e visibilidade do atendente

- Data: 2026-12-10
- Status: Aceita

## Contexto

Todo chamado novo ficava na fila, e o atendente tinha de assumir. A API já guardava a política `geral.atribuicao_automatica` (rodízio ou menos ocupado), mas só a salvava: nada a aplicava. O atendente também via todos os chamados das filas dele, inclusive os que outro atendente já estava tratando, o que poluía a lista e dava a impressão de que qualquer um podia pegar o chamado do colega.

## Decisão

- **Distribuição automática, por conta.** Três modos: desativada (padrão), rodízio e menos ocupado. Filtros: só quem está online, limite de chamados abertos por pessoa (0 a 500; 0 = sem limite) e distribuir ao escalar. A regra é uma função pura em `supabase/functions/_shared/distribuicao.ts`, usada pela API e pela demonstração.
- **Quando roda:** ao abrir o chamado (tela, API e chat), ao escalar (se `ao_escalar`) e pelos botões "Distribuir agora" (`POST /admin/distribuicao/executar`). Um bloqueio (advisory lock) por fila evita que dois chamados abertos juntos caiam na mesma vez.
- **Configuração sem tabela nova:** nas chaves `geral.atribuicao_automatica` e `distribuicao.*` de `configuracoes_conta.politicas`. Rotas `GET` e `PUT /admin/distribuicao` e `POST /admin/distribuicao/executar`, todas com `admin.estrutura`. Módulo `distribuicao` em `GET /me`.
- **Rastro:** evento `responsavel` sem autor, com `dados.automatico = true`, e notificação `atribuido` só para quem recebeu. O status não muda.
- **Visibilidade do atendente (sem `chamados.ver_todos`) mudou:** vê os chamados em que é o responsável e os **sem responsável** das filas de que é membro. Não vê mais chamado de outro atendente da mesma fila. Quem tem `chamados.ver_todos` e o token da conta continuam vendo tudo.
- Telas do time reorganizadas em torno disso: Chamados com as abas "Sem responsável" e "Com responsável" ("Comigo" para o atendente) e filtro `atribuicao` em `GET /tickets`. Aba Cliente no chamado (`GET /tickets/{id}/cliente`) e janelas de chat flutuantes não dependem da decisão, mas saíram junto.

## Consequências

- **Quebra de comportamento da API para o atendente.** `GET /tickets`, `GET /tickets/{id}` e as ações sobre chamado passam a responder `404` para chamado de outro atendente que antes ele via. Quem integra e usa token de atendente precisa saber disso. O formato das respostas não mudou.
- O que um atendente vê muda com o tempo: o chamado some da lista dos colegas quando alguém assume ou quando a distribuição o entrega. Quem precisa acompanhar o trabalho dos outros deve ter `chamados.ver_todos` (por exemplo, o papel Supervisor).
- `POST /tickets` agora devolve `responsavel` (`{ id, nome }` ou `null`). Campo novo, sem quebra para quem já integra.
- Com a distribuição ligada, quem abre chamado pode ter o chamado entregue a alguém que está de folga ou sem olhar a tela, se `somente_online` estiver desligado. A conta decide.
- A notificação "chamado aberto" deixa de ir para a fila toda quando alguém é escolhido: só o escolhido é avisado (`atribuido`).
- O rodízio usa o último evento `responsavel` de cada pessoa, e o painel calcula isso a cada consulta. > A confirmar: o custo com filas grandes (não medido).
- Chamado com responsável escolhido pela distribuição continua com status Novo até o atendimento começar.
- Não há distribuição por habilidade nem por carga ponderada por prioridade (previstas em fases futuras).
- Princípios: nenhum quebrado. Tudo roda por conta (`conta_id` e RLS), a configuração é por conta e a tela só usa a API.
