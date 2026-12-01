# Sistema de Tickets – Grupo Silva

Módulo de chamados de suporte. Começa dentro do Silva Connect, mas é construído como produto separado, para ser vendido a outras empresas.

## Princípios (não quebrar)

1. **API primeiro:** as telas do Silva Connect chamam a API de tickets. Nada acessa as tabelas do módulo diretamente.
2. **Código e banco isolados:** pasta, tabelas (ou schema) e deploy próprios. Sem dependência de tabelas do Silva Connect.
3. **Multiempresa:** toda tabela tem `conta_id`, e toda consulta é filtrada por ele. O Grupo Silva é a primeira conta.
4. **Usuários por referência:** guardamos nome, e-mail, perfil e `id_externo`. O login vem da plataforma de origem (SSO via JWT).
5. **Configuração por conta:** SLA, horário comercial, feriados, categorias, filas e marca.
6. **Integração por eventos:** a plataforma de origem recebe mudanças por webhooks.

## Regras de negócio principais

- Níveis: N1 (uso), N2 (integração e automação), N3 (engenharia). Nas telas, e-mails e documentação para o usuário, os nomes são **Básico** (N1), **Intermediário** (N2) e **Avançado** (N3); no código, banco e API continuam N1/N2/N3.
- SLA de resolução: Básico 24h, Intermediário 48h, Avançado 72h, contando só horas do horário comercial e pulando feriados.
- Em "Aguardando cliente" o relógio do SLA pausa.
- Status: Novo → Em atendimento ⇄ Aguardando cliente → Resolvido → Fechado. Resolvido pode ser reaberto.
- Nota interna nunca aparece para o cliente, nem na tela nem na API.

## Documentação é obrigatória

- A documentação fica em `/docs` e precisa refletir o código de hoje.
- **Ao terminar qualquer funcionalidade, endpoint, migration, regra de SLA ou tela, chame o subagente `documentador` antes do commit.**
- Para documentar manualmente: `/documentar`.
- No GitHub, o workflow `docs.yml` confere cada pull request e completa a documentação que faltar.

## Convenções

- Idioma dos nomes no código: português (tabelas, campos e variáveis), como no escopo. Textos de interface em português do Brasil.
- Stack: TypeScript em todo o projeto (banco, API, jobs e telas).
  - Banco: Supabase (PostgreSQL). Migrations versionadas em `supabase/migrations`.
  - Multiempresa: `conta_id` em todas as tabelas, com Row Level Security (RLS) ativa em todas elas.
  - API: Supabase Edge Functions em TypeScript. As telas só falam com a API, nunca direto com as tabelas.
  - Anexos: Supabase Storage, em bucket privado, com URLs assinadas e expiráveis.
  - Jobs de SLA (alertas, vencidos, encerramento automático): pg_cron no Supabase, a cada 1 minuto.
  - Front-end: React + TypeScript (mesmo framework do Silva Connect, confirmado em 30/11/2026), em `web/`, como componente embutível `<SuporteTickets>`.
  - E-mail transacional: [A DEFINIR, ex.: Resend].
- Ambientes: projeto Supabase separado para homologação e para produção, independente do projeto do Silva Connect.
- Fuso padrão: America/Sao_Paulo. Datas gravadas em UTC.
- Nunca commitar tokens, senhas ou chaves de API (nem o arquivo `.env`). Use variáveis de ambiente.