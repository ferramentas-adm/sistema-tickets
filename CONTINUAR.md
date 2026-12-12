# Para continuar em outra conversa com o Claude

Copie o bloco abaixo e cole como primeira mensagem na nova conversa, com o repositório já aberto
na pasta do projeto. Ele resume o que foi feito, como rodar e o que falta.

---

```text
Vamos continuar o projeto "Sistema de Tickets – Grupo Silva". Leia antes, por inteiro:
CLAUDE.md, docs/README.md, docs/arquitetura.md, docs/como-rodar.md, docs/api.md,
docs/funcionalidades.md, docs/CHANGELOG.md e docs/decisoes/0009-sistema-completo-prototipo.md.

## O que é
Módulo de chamados de suporte (help desk/CRM de atendimento) que começa dentro do Silva Connect,
mas é um produto separado, multiempresa, para vender a outras empresas. Princípios: API primeiro
(as telas só falam com a API), banco e código isolados, conta_id + RLS em todas as tabelas,
usuários por referência (login via SSO/JWT da plataforma de origem), configuração por conta,
integração por eventos. Níveis N1/N2/N3 no código; na tela aparecem como Básico, Intermediário
e Avançado.

## Stack
TypeScript em tudo. Supabase local (CLI, Docker/WSL2): Postgres com schema "tickets" (não exposto
ao PostgREST), papel tickets_api, RLS por conta (app.conta_id), motor de SLA em PL/pgSQL e
pg_cron; uma Edge Function "api" (supabase/functions/api, roteador em /api/v1, postgres.js
direto no banco, jose para JWT); Storage privado para anexos. Front-end React 19 + Vite em web/,
como componente embutível <SuporteTickets>, mais uma demonstração em memória que vira um HTML
único (npm --prefix web run build:demo → web/dist-demo/sistema-tickets-demonstracao.html).
Módulos compartilhados entre API e demonstração: supabase/functions/_shared/chatbot.ts
(motor do chatbot) e supabase/functions/_shared/metricas.ts (16 KPIs, gráficos e 30 relatórios).

## Estado atual
- MVP de chamados completo: abrir, atender, escalar, SLA em horário comercial com feriados,
  pausa em "Aguardando cliente", resolver, reabrir, notas internas, anexos com URL assinada,
  e-mails por fila (Mailpit local), LGPD (exportar/anonimizar), limite de requisições, /saude.
- Fase 1: papéis e permissões (16 chaves, 4 papéis padrão), equipe, status e pausas do atendente,
  políticas e configurações da conta, avaliação do chamado (nota + NPS), log de acessos, auditoria.
- Fase 2: chat ao vivo com fila de espera, limite por atendente, transferência, conversão em
  chamado, chatbot (criar, validar, simular, usar no widget) e avaliação do chat.
- Fase 3: painel de indicadores, Início do time, catálogo de 30 relatórios (tabela ou gráfico),
  relatórios personalizados e exportação CSV/JSON.
- Ajustes de tela pedidos pelo usuário: Início personalizável (⚙ Personalizar), atendente com
  Início e menu enxutos, "Solicitação do cliente" no topo do chamado com relógio "Em aberto há",
  tela de acompanhamento do atendente (clicar no nome: chamados em aberto com tempo correndo,
  tratativas enviadas, conversas do chat; rota GET /equipe/:id/atividade) e abertura de chamado
  com no mínimo 200 caracteres + pelo menos uma foto ou vídeo (só na tela por enquanto).
- Depois disso (dez/2026): FAQ por produto, correções do pentest e validação de e-mail,
  menu enxuto (Admin num item só), distribuição automática de chamados (Administração ›
  Distribuição), abas Sem/Com responsável, aba Cliente no chamado, janelas de chat flutuantes,
  MenuSuporte (botão flutuante do cliente na plataforma) e busca de chamados por número ou
  id_externo em GET /tickets. Simulador local do Silva Connect: npm run local:connect (porta 5180).
  Códigos de erro: tabela na seção 23 de docs/guia-integracao.html, protegida pelo teste
  tests/unit/codigos-erro.test.ts.
- Testes passando (11/12/2026): 48 unitários e 77 de API. Contagens atualizadas e pgTAP em
  docs/como-rodar.md. Desempenho com 10 mil chamados (listas < 100 ms, painel ~200 ms).
- Quem chega ao projeto: leia ONBOARDING.md.

## Como rodar (Windows)
1. Docker Desktop aberto. `npm run db:start` (portas locais 443xx: API 44321, banco 44322,
   Studio 44323, Mailpit 44324 — mudadas de 543xx porque o Hyper-V reserva essas faixas).
2. `npx supabase db reset` (aplica migrations e seed).
3. Copie supabase/functions/.env.example para supabase/functions/.env e preencha com valores
   de TESTE locais: TICKETS_SESSAO_SEGREDO (gere 32 bytes hex), TICKETS_URL_PUBLICA=http://127.0.0.1:44321,
   TICKETS_DB_URL=postgresql://postgres:postgres@db:5432/postgres, TICKETS_CRON_SEGREDO igual ao
   valor de teste do supabase/seed.sql, EMAIL_PROVEDOR=mailpit. Esse arquivo nunca vai para o git.
4. `npx supabase functions serve` em segundo plano (só ele lê o .env).
5. Testes: `npm run test:db`, `npm run test:unit`, `npm run test:api`, `npm run test:desempenho`.
6. Telas com a API real: `npm run web:sso -- gestor` (gera link) e `npm run web:dev`.
   Demonstração: `npm --prefix web run dev:demo` ou o HTML gerado por build:demo.
A máquina tem 8 GB de RAM: com Docker + Chrome ela fica sem memória. Se travar, pare os
serviços extras (docker stop supabase_studio_… supabase_analytics_… supabase_vector_…
supabase_realtime_… supabase_pg_meta_…) e feche abas.

## Regras de trabalho (o usuário pediu)
- Tudo é para o usuário TESTAR; não publicar em homologação/produção nem mandar para clientes
  até ele mandar explicitamente.
- Trabalhar sem pausas e trazer as pendências no fim; quando ele pedir HTML, gerar o
  build:demo e mandar o arquivo (a barra mostra "Versão de teste · data e hora").
- Chamar o subagente documentador antes de todo commit; docs em /docs refletem o código.
- Commit só quando ele pedir ou ao fechar uma fase combinada. Nunca commitar .env, tokens ou senhas.
- No Windows, não editar arquivos com PowerShell Get-Content/Set-Content (corrompe acentos);
  usar as ferramentas de edição. Mensagens de commit via heredoc no bash.
- Textos de tela em português do Brasil; nomes de código, tabelas e campos em português.

## O que falta
Código:
1. Cobrar na API as regras de abertura (200 caracteres; foto ou vídeo do cliente).
2. Fase 4: clientes, empresas e importação (back-end real) e artigos da base de conhecimento.
3. Fase 5: receber chamados por e-mail, modelos de e-mail, vários tokens de API com escopos,
   webhooks com histórico de entregas, lista de bloqueio, IPs permitidos e regras de sessão.
4. Integração de WhatsApp (não existe; hoje as respostas saem pelo portal e e-mail).
5. Pendências registradas no CHANGELOG (ex.: telas usam polling em vez de Realtime; nenhum job
   marca como abandonada uma conversa esquecida na fila; transferência para um atendente não
   confere o limite dele; rotas antigas de configuração ainda checam o perfil gestor).
Para produção (dependem do usuário):
- Projetos Supabase de homologação e produção; provedor de e-mail e domínio de envio.
- Com o Lucas: formato de embutir no Silva Connect, assinatura do JWT do SSO no servidor
  (iss e sub), sincronização de empresas e usuários, feriados (Carnaval, Corpus Christi).
- Teste em homologação com usuários reais antes de subir.

Comece confirmando que leu os arquivos e dizendo o estado em 5 linhas. Depois pergunte qual
item da lista eu quero fazer primeiro.
```
