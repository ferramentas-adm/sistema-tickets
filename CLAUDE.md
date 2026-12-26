# ClivDesk (Sistema de Tickets) – Grupo Silva

Sistema de chamados de suporte (help desk) autônomo e multiempresa, da linha GS. O Grupo Silva é a primeira empresa e valida o sistema antes de ele ser vendido.

Stack: JavaScript (ESM) e JSX, **sem TypeScript**. Node + Express em `servidor/`, regras puras em `compartilhado/`, React + Vite em `web/`. Banco Supabase, schema `tickets`, com RLS e `conta_id` em tudo.

## Não quebrar

- **API primeiro:** as telas só falam com a API Express, nunca com o Supabase.
- **Multiempresa:** toda tabela nova tem `conta_id`, RLS, política `isolamento_conta`, grants mínimos e teste pgTAP.
- Nota interna nunca aparece para o cliente, nem na tela nem na API.
- Segredos só em `servidor/.env`, nunca no código nem no Git.
- Código de erro novo entra na seção 23 de `docs/guia-integracao.html`.
- Mudou a API? Confira a demonstração (`web/src/demo/`), que repete as regras em memória.
- Regra marcada **[A DEFINIR]** no escopo vira configuração por conta: não invente.

## Regras de negócio

- **Papéis:** Operador (`Dono` no banco) faz a gestão; Colaborador (`Atendente`) trabalha pelos cargos. Não há outros. Todos entram por convite.
- **Cargos:** Project Manager, Auditoria, TI e Analista de CRM respondem só contatos; Encarregado, só chamados.
- **Carteira:** quem atende cada empresa cliente; só o Operador define. Uma PM por empresa. O contato chega na PM do cliente; ela e o Operador respondem e transferem. O chamado novo chega no Encarregado da carteira ou da fila; todo Encarregado vê e age em qualquer chamado da conta.
- **Cliente vê só os próprios chamados**, não os dos colegas. Chamado que a equipe ou a API abre em nome da empresa aparece para todos os clientes dela.
- **Quem sai da equipe ou perde o cargo** devolve o que estava aberto para a distribuição (`servidor/redistribuir.js`).
- **Níveis e SLA** (horas úteis): Básico (N1) 24h, Intermediário (N2) 48h, Avançado (N3) 72h. Nas telas, só os nomes.
- **Status:** Novo → Em atendimento ⇄ Aguardando cliente (pausa o SLA) → Resolvido → Fechado. Nem chamado nem contato encerrado reabre: abre-se um novo contato. Prioridade do chamado vem da categoria: a padrão, ou a de cliente top quando o Helum diz que o CNPJ é top (Crítica, acima de Urgente). O cliente nunca escolhe (decisão 0028).

## Como trabalhar

- Pedido pequeno ou médio: execute direto. Não abra brainstorm, plano nem revisão automática.
- Revisão só quando o usuário pedir (`/review`) ou no fim de uma entrega grande, uma vez, antes do commit final. Use só a do gstack.
- Rode só os testes da parte que mudou; a suíte inteira só antes do commit final.
- Chame o subagente `documentador` uma vez, antes do commit final de cada entrega, ou quando o usuário pedir `/documentar`.
- Tela nova ou mudada: mostre em HTML antes de mexer no código.
- Nada vai para homologação ou produção (nem migration) sem ordem do usuário.
- Commit só quando o usuário pedir ou ao fechar uma entrega combinada. No fim, um relatório curto.
- Textos em português do Brasil. Ícones só do `lucide-react`, sem emoji.
- A máquina tem 8 GB de RAM: um processo pesado por vez. Não edite arquivos com `Set-Content` do PowerShell (corrompe acentos).
- Mudou stack, comando ou regra? Atualize este arquivo no mesmo trabalho, em uma linha. Detalhe e histórico vão para `docs/contexto-do-projeto.md`.

## Comandos

```bash
npm run dev            # API em :3000, banco da homologação
npm run web:dev        # telas em :5173
npm run test:unit      # sem banco
npm run test:api       # exige API e banco no ar
npm run test:db:local  # pgTAP sem Docker (test:db usa o Docker)
npm run test:e2e       # telas e e-mails no Playwright, com banco temporário (cerca de 5 min)
npm run docs:comprimir # documentos do Storage para o banco (-- --simular só conta)
npm --prefix web run build        # ou build:demo (HTML único), build:lib
```

## Para detalhes (só leia quando a tarefa precisar)

- `docs/contexto-do-projeto.md`: histórico, arquitetura e migrations aplicadas
- `docs/designs/clivdesk-design-system.md`: design system
- `docs/api.md`, `docs/telas.md`, `docs/modelo-de-dados.md`: índices; abra só o arquivo do assunto
- `docs/deploy.md`: como publicar (Dockerfile ou `npm run build` + `npm start`), variáveis e o que falta
- `docs/permissoes.md`, `docs/sla.md`, `docs/como-rodar.md`, `docs/decisoes/`
