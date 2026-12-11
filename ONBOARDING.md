# Boas-vindas ao Sistema de Tickets – Grupo Silva

Guia para quem chega para ajudar a cuidar do projeto. Leia inteiro antes de mexer no código.

## O que é

Módulo de chamados de suporte (help desk) do Grupo Silva. Começa dentro do Silva Connect, mas é um produto separado e multiempresa, feito para ser vendido a outras empresas.

O que já funciona:

- **Chamados:** abrir, atender, escalar, resolver, reabrir, notas internas, anexos e e-mails.
- **SLA:** conta só o horário comercial e pausa em "Aguardando cliente".
- **Chat ao vivo:** fila, chatbot e avaliação.
- **Gestão:** indicadores, relatórios e distribuição automática de chamados.
- **Integração:** menu flutuante (`MenuSuporte`) para a plataforma do cliente, e busca de chamados pela API (por número ou `id_externo`).

**Situação hoje:** roda só no computador (Supabase local). Ainda não existe homologação nem produção publicada.

## Acessos de que você precisa

| O quê | Quem libera | Observação |
|---|---|---|
| Repositório no GitHub `ferramentas-adm/sistema-tickets` | Dono do repositório (Settings › Collaborators) | É privado. Sem convite você não vê o código. |
| Valores do `supabase/functions/.env` local | Você mesmo gera, seguindo `docs/como-rodar.md` | São valores de teste locais. Nunca vão para o Git nem para o chat. |
| Supabase de homologação e produção | Ainda não existem | Não publique nada sem ordem expressa do responsável. |

## Primeiro dia: rodar no seu computador

Requisitos: Node.js 20.12 ou mais novo, Git e Docker Desktop (no Windows, com WSL2). O passo a passo completo está em [docs/como-rodar.md](docs/como-rodar.md).

```
git clone https://github.com/ferramentas-adm/sistema-tickets.git
cd sistema-tickets
npm install
npm run web:install
npm run db:start
npx supabase db reset
```

Depois:

1. Copie `supabase/functions/.env.example` para `supabase/functions/.env` e preencha os valores de teste. A explicação de cada variável está em `docs/como-rodar.md`, seção "Variáveis de ambiente".
2. Deixe a API rodando num terminal: `npm run functions:serve`.
3. Confira se a API respondeu: `curl http://127.0.0.1:44321/functions/v1/api/v1/saude`
4. Abra o simulador do Silva Connect (`npm run local:connect`) em http://localhost:5180. Nele você entra como gestor, atendente ou cliente, sem senha, só no ambiente local.
5. Rode os testes:
   - `npm run test:unit`
   - `npm run test:api`
   - `npm run test:db`

Portas locais: API 44321, banco 44322, Studio 44323, Mailpit (e-mails) 44324, telas 5173 e simulador 5180.

## Onde está cada coisa

| Pasta | Conteúdo |
|---|---|
| `supabase/migrations` | Banco: tabelas, RLS e motor de SLA |
| `supabase/functions/api` | API (Edge Function); as rotas ficam em `rotas/` |
| `supabase/functions/_shared` | Código usado pela API e pela demonstração (erros, chatbot, métricas, distribuição) |
| `web/src` | Telas em React; `<SuporteTickets>` e `<MenuSuporte>` são o que o Silva Connect embute |
| `tests/` | Testes unitários, de API, de banco (pgTAP) e de desempenho |
| `scripts/` | Simulador do Silva Connect e scripts de homologação |
| `docs/` | Documentação, que precisa refletir o código de hoje |

Leia primeiro:

- [CLAUDE.md](CLAUDE.md): princípios e regras de negócio.
- [docs/arquitetura.md](docs/arquitetura.md)
- [docs/api.md](docs/api.md)
- [docs/CHANGELOG.md](docs/CHANGELOG.md): o que mudou e o que está pendente.
- [docs/guia-integracao.html](docs/guia-integracao.html): o guia para quem integra. A seção 23 tem a tabela de códigos de erro.

## Regras que não se quebram

1. **API primeiro:** as telas só falam com a API, nunca direto com as tabelas.
2. **Multiempresa:** toda tabela tem `conta_id` e RLS, e toda consulta filtra por conta.
3. **Nota interna nunca aparece para o cliente**, nem na tela nem na API.
4. **Segredos:**
   - Nunca commite `.env`, tokens, senhas ou chaves.
   - O token da conta fica só no servidor, nunca no navegador.
5. **Nada vai para homologação ou produção** sem ordem expressa do responsável.
6. **Textos de tela:**
   - Sempre em português do Brasil.
   - Níveis aparecem como Básico, Intermediário e Avançado. No código, continuam N1, N2 e N3.
7. **Erro novo na API:** use `ErroApi(status, "codigo", "mensagem")` e coloque o código na tabela de erros do guia. O teste `tests/unit/codigos-erro.test.ts` falha se faltar.
8. **No Windows**, não edite arquivos com `Get-Content`/`Set-Content` do PowerShell: eles corrompem os acentos.

## Como trabalhar

- Crie uma branch para cada mudança e abra um pull request para `main`.
- **Antes de commitar:**
  - Rode os testes.
  - Atualize a documentação em `docs/` (com Claude Code: subagente `documentador` ou `/documentar`).
  - No pull request, o workflow `docs.yml` confere se a documentação ficou completa.
- **Para continuar com o Claude Code:** [CONTINUAR.md](CONTINUAR.md) tem um texto pronto para colar numa conversa nova. As contagens de testes nele são antigas; os números atuais estão em `docs/como-rodar.md`.

## Pendências conhecidas

Veja o fim de [CONTINUAR.md](CONTINUAR.md) e as notas "A confirmar" do [CHANGELOG](docs/CHANGELOG.md). Resumo:

- A API ainda não cobra as regras de abertura de chamado: mínimo de 200 caracteres e foto ou vídeo do cliente.
- **Fase 4:** clientes, empresas e importação; artigos da base de conhecimento.
- **Fase 5:**
  - Receber chamados por e-mail.
  - Webhooks com histórico.
  - Vários tokens de API.
  - Lista de bloqueio e IPs permitidos.
- **Para produção:**
  - Criar os projetos Supabase.
  - Escolher o provedor de e-mail.
  - Definir com a equipe do Silva Connect o SSO (JWT) e o formato de entrega da biblioteca (npm ou CDN).
