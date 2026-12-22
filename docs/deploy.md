# Deploy

Um servidor só atende tudo: a API em `/api/v1` e as telas no restante. O banco, o login e os anexos ficam no Supabase.

Nada vai para homologação ou produção sem ordem do dono do produto.

## O que falta (22/12/2026)

Risque o item quando ele for resolvido.

### Decisões

- [ ] Hospedagem do servidor (veja "Requisitos da hospedagem").
- [ ] Domínio público, por exemplo `clivdesk.<domínio da empresa>`.
- [ ] Texto dos termos de uso e da política de privacidade. A tela `/termos` ainda diz "em aprovação".
- [ ] Plano do Supabase de produção e frequência do backup do banco.

### Homologação

- [ ] Desligar o cadastro público no Supabase: Authentication › "Allow new users to sign up". Em 22/12/2026 estava ligado.
- [ ] Incluir o endereço público em Authentication › URL Configuration (Site URL e Redirect URLs).
- [ ] Configurar o SMTP do Supabase Auth, usado só pelo e-mail de nova senha.
- [ ] Criar `tickets_api_url` e `tickets_cron_segredo` no Vault (veja "Rotinas automáticas"). Em 22/12/2026 não existiam.
- [ ] Conferir os 9 e-mails parados na fila antes de ligar o servidor com o Resend: eles podem sair assim que a fila rodar.
- [ ] Preencher as variáveis na hospedagem (veja "Variáveis").
- [ ] Apontar o webhook `email.received` do Resend para `https://<endereço>/api/v1/webhooks/email`.
- [ ] Testar de ponta a ponta com e-mail real: convite, abertura por e-mail, resposta por e-mail, nova senha e cliente top do Helum.

### Produção

- [ ] Criar o projeto Supabase de produção em São Paulo e aplicar todas as migrations.
- [ ] Gerar segredos novos. Nenhum segredo da homologação é reaproveitado.
- [ ] Repetir os itens da homologação acima no projeto novo.
- [ ] Criar o gestor do produto (`scripts/criar-gestor.mjs`) e, por ele, a empresa Grupo Silva.
- [ ] Cadastrar o endereço de abertura por e-mail e ligar o Helum na conta (`scripts/configurar-abertura-email.mjs`).
- [ ] Ligar um monitor externo em `/api/v1/saude`.

## Requisitos da hospedagem

- Node 20.12 ou mais novo, ou Docker (há um `Dockerfile` na raiz).
- **Sempre ligada.** Um plano que dorme sem acesso atrasa e-mails e perde o webhook do Resend.
- **Uma instância só.** O limite de tentativas de login fica na memória do servidor. Com duas instâncias, o limite dobra.
- HTTPS com o domínio próprio.
- De preferência em São Paulo, perto do banco: cada pedido faz várias consultas.

## Publicar

Com Docker:

```bash
docker build -t clivdesk .
docker run --env-file <arquivo com as variáveis> -p 3000:3000 clivdesk
```

Sem Docker (Render, Railway ou VPS com Node):

| Etapa | Comando |
|---|---|
| Build | `npm ci --omit=dev && npm run build` |
| Início | `npm start` |

O build das telas usa `/api/v1` no mesmo endereço (`web/src/api/endereco.js`). `VITE_API_URL` só é necessária se a API ficar em outro domínio; nesse caso, acrescente o domínio em `connect-src`, em `servidor/cabecalhos.js`.

Se a hospedagem pedir um caminho de verificação para reiniciar o servidor, use `/`. Não use `/api/v1/saude`: ela responde `503` quando o job de SLA do banco para, e reiniciar o servidor não resolve isso. Deixe essa rota para o monitor externo.

## Variáveis

A descrição de cada uma está em `servidor/.env.example`. Para publicar, confira estas:

| Variável | Valor ao publicar |
|---|---|
| `TICKETS_URL_TELAS` | Endereço público, com `https://`. Com `localhost`, os links dos e-mails saem quebrados |
| `TICKETS_PROXY_CONFIAVEL` | `1` quando há um proxy na frente (Render, Railway, Nginx). Sem ela, o limite por IP bloqueia todos juntos e o link de baixar documento sai com `http://` |
| `TICKETS_SESSAO_SEGREDO` | Novo, com 32 caracteres ou mais. Trocá-lo depois derruba as sessões e invalida o endereço de resposta dos e-mails já enviados |
| `TICKETS_CRON_SEGREDO` | Novo, com 32 caracteres ou mais, igual ao do Vault |
| `SUPABASE_DB_URL` | A do "Session pooler", se a hospedagem não tiver IPv6 |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | As do projeto do ambiente |
| `EMAIL_PROVEDOR`, `EMAIL_REMETENTE`, `EMAIL_API_KEY` | `resend`, o remetente do domínio verificado e a chave |
| `EMAIL_ENTRADA_PROVEDOR`, `EMAIL_ENTRADA_DOMINIO`, `EMAIL_WEBHOOK_SEGREDO` | `resend`, o domínio de recebimento e o segredo do webhook |
| `HELUM_API_URL`, `HELUM_API_CHAVE` | As do Helum. Vazias desligam o cliente top |
| `CNPJ_REVALIDAR_NODE_HORAS` | `24`. Ainda não há job no banco para isso |

## Rotinas automáticas

O SLA roda dentro do banco e não depende do servidor. O envio de e-mails e a consulta ao Helum dependem. Escolha **um** dos caminhos:

1. **Pelo banco (recomendado).** No SQL Editor do projeto, crie os dois segredos. Deixe `EMAIL_ENVIO_NODE_SEGUNDOS` e `HELUM_SINCRONIZAR_NODE_MINUTOS` em `0`.

   ```sql
   select vault.create_secret('https://<endereço>/api', 'tickets_api_url');
   select vault.create_secret('<o mesmo TICKETS_CRON_SEGREDO>', 'tickets_cron_segredo');
   ```

2. **Pelo servidor.** Use `EMAIL_ENVIO_NODE_SEGUNDOS=60` e `HELUM_SINCRONIZAR_NODE_MINUTOS=15`, sem criar os segredos no Vault.

## Migrations em um projeto novo

Primeiro só a lista, depois o envio. Confira o endereço do banco antes do segundo comando.

```bash
npx supabase db push --remote="<SUPABASE_DB_URL do projeto>" --dry-run
npx supabase db push --remote="<SUPABASE_DB_URL do projeto>"
```

## Conferir depois de publicar

- `https://<endereço>/api/v1/saude` responde `200` com `"status":"ok"`.
- A página inicial abre, e "Entrar como cliente" chega ao formulário.
- O convite recebido por e-mail abre no endereço público.
- Um documento enviado em Meus documentos baixa por um link `https://`.
