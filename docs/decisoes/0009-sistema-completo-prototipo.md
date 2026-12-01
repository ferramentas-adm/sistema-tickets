# 0009 – Sistema completo: protótipo primeiro

- Data: 2026-12-01
- Status: Proposta (fase 1 do back-end implementada em 01/12/2026)

## Contexto

O escopo aprovado (`docs/ESCOPO_Sistema_de_Tickets.md`, seção 2.2) deixava o chat ao vivo fora do projeto. Avaliação do atendimento e dashboard eram da fase 2. Em 01/12/2026 o Felipe, dono da área, pediu um sistema de atendimento completo, com referências de outro help desk, sem copiar. O pedido incluiu:

- chat ao vivo com fila e botão flutuante no canto inferior direito;
- chatbot e nota ao final de cada atendimento;
- administração com acessos (papéis);
- relatórios em tabela e gráfico no mesmo relatório, e KPIs (SLA, TMR etc.);
- integração por e-mail (abrir e responder chamados, notificações, acompanhamento);
- kanban;
- API (tokens e webhooks).

## Decisão

- **Mudança de escopo.** Chat ao vivo, chatbot, avaliação (CSAT e NPS), dashboard e KPIs, relatórios, kanban, papéis e permissões, tokens de API e webhooks passam a fazer parte do que se quer entregar. O `ESCOPO_Sistema_de_Tickets.md` **não** é editado: continua como foi aprovado. Esta decisão registra a mudança.
- **Protótipo navegável primeiro.** Só no front-end (`web/src/sistema/`) e na API de demonstração em memória (`web/src/demo/`). O back-end real desses módulos vem depois da aprovação.
- **A demonstração define o contrato.** As rotas de `web/src/demo/rotasSistema.ts` são o contrato proposto para o back-end. As definições de `web/src/demo/metricas.ts` (16 KPIs, gráficos e 30 relatórios) são as que o back-end deve seguir. Os tipos estão em `web/src/api/tiposSistema.ts`.
- **Modo real mostra só o que existe.** Com a API de hoje, o menu mostra só chamados, filas, kanban e configurações. Os módulos novos aparecem só na demonstração.
- **Papéis e permissões.** Quatro papéis (Administrador, Gestor, Supervisor, Atendente) e uma matriz de 16 permissões, que controla menu e rotas do protótipo.

## Consequências

- O Felipe e a equipe podem ver e aprovar o desenho antes de gastar tempo no back-end.
- Nada do protótipo é persistente nem seguro: não há banco, SSO real nem autorização no servidor. Não deve ir para produção como está.
- O escopo aprovado e o produto passam a divergir. Quem ler só o escopo não verá chat, relatórios e outros módulos.
- Cada módulo precisará de tabelas com `conta_id` e RLS, rotas na API, testes e documentação ao ser construído de verdade.
- Os princípios continuam valendo: API primeiro, multiempresa por `conta_id`, usuários por referência, configuração por conta.
- A demonstração é uma segunda implementação das regras e pode divergir do back-end real.

## Andamento

**Fase 1 do back-end implementada (01/12/2026).** Migration `20261201000100_papeis_politicas_avaliacoes.sql` e `supabase/functions/api/rotas/fase1.ts`:

- papéis e permissões (16 chaves, 4 papéis padrão por conta) conferidos no servidor;
- status do atendente e pausas;
- políticas, dados da conta, configuração do chat, segurança e chamados inativos (salvos em `configuracoes_conta`; 4 políticas já são aplicadas);
- avaliação do chamado, com CSAT, nota média e NPS;
- log de acessos do SSO e auditoria dos eventos dos chamados;
- `GET /me` com `papel`, `permissoes_sistema`, `status` e `modulos`, para as telas mostrarem só o que o back-end oferece.

Testes: 55 pgTAP, 4 unitários e 22 de API passando. Detalhes: `docs/api.md`, `docs/modelo-de-dados.md` e `docs/permissoes.md`.

A decisão continua como **Proposta**: chat, chatbot, relatórios, clientes, artigos, e-mail recebido, tokens e webhooks ainda não têm back-end.

Pendências para o back-end real:

- tabelas de chat, mensagens de chat, chatbots, tokens de API com escopos, webhooks e entregas, e-mails recebidos (avaliações do chamado e papéis: feitos na fase 1; falta a avaliação de chat);
- provedor de e-mail com webhook de entrada (a definir);
- tempo real do chat (Supabase Realtime ou consulta periódica, a decidir);
- relatórios em SQL;
- aplicar as demais políticas (hoje só 4 são aplicadas);
- atribuição automática;
- cronômetro;
- testes dos módulos que faltam.
