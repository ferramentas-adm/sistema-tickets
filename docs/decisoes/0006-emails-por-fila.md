# 0006 – E-mails por fila no banco, enviados pela API

- Data: 2026-11-30
- Status: Aceita

## Contexto

A etapa 5 do plano (seção 16 do escopo) envia e-mails das notificações (seção 10). O envio não pode atrasar nem derrubar a abertura ou a resposta do chamado. O provedor de e-mail ainda é [A DEFINIR], então o código precisa trocar de provedor sem mudar o resto. O e-mail não pode vazar conteúdo de nota interna.

## Decisão

- **Fila no banco.** Um gatilho (`enfileirar_email`) grava em `tickets.email_envios` a cada notificação cujo tipo pede e-mail e cujo usuário está ativo. O texto é montado no banco por `montar_email`. A transação do chamado só grava a linha; o envio é separado.
- **Job do pg_cron a cada minuto** (`tickets-enviar-emails`). `disparar_envio_emails` chama a API por `pg_net`, só se houver e-mail pendente. A URL da API e o segredo do cron ficam no Vault (`tickets_api_url`, `tickets_cron_segredo`).
- **Rota interna `POST /interno/emails`.** Quem envia é a API, que fala com o provedor. Autenticação por cabeçalho `X-Tickets-Cron`, comparado em tempo constante com `TICKETS_CRON_SEGREDO`.
- **Reenvio com espera** de 1, 5, 30 e 120 minutos. Na 5ª tentativa o status vira `falhou`. E-mail preso em `enviando` há mais de 10 minutos volta para a fila.
- **Provedor por variável.** `EMAIL_PROVEDOR`: `desligado` (padrão; nada é enviado e a fila acumula), `mailpit` (local) e `resend` (sugestão do escopo).
- **Só aviso, sem conteúdo.** O e-mail leva o aviso, o assunto do chamado, a previsão do SLA no fuso da conta e o link de `url_chamado_modelo`. Nunca o texto de mensagem nem de nota interna. O remetente usa o nome da conta.
- **Tipos com e-mail:** `chamado_aberto`, `mensagem_publica`, `aguardando_cliente`, `lembrete_resposta`, `sla_alerta`, `sla_vencido`, `resolvido` e `fechado_automaticamente`. Sem e-mail: `mensagem_cliente` ([A DEFINIR] no escopo), `escalado`, `atribuido`, `reaberto`, `confirmado` e `fechado` manual.

## Consequências

- Abrir ou responder um chamado não depende do provedor de e-mail estar no ar.
- Trocar de provedor é mudar `EMAIL_PROVEDOR` e as chaves, sem migration. Um novo provedor exige código em `rotas/emails.ts`.
- A migration liga a extensão `pg_net`. O envio local foi verificado: o `pg_cron` disparou sozinho em cerca de 30 segundos.
- O atraso do e-mail é de até 1 minuto, mais o tempo do provedor.
- Em homologação e produção é preciso criar os dois segredos no Vault e `TICKETS_CRON_SEGREDO` na function. Sem eles, o job não faz nada e a fila acumula sem aviso.
- As funções `reservar_emails` e `registrar_envio_email` rodam como dono e processam todas as contas. Só a rota interna as usa.
- O texto é fixo e puro, igual para todas as contas.

Pendências:

- E-mail de "nova mensagem do cliente" para o time: [A DEFINIR].
- Modelos de texto editáveis por conta (fase 2).
- Marca e logo no e-mail (hoje é texto puro).
- Alerta quando e-mails ficarem como `falhou`.
- Serviço de e-mail de homologação e produção: [A DEFINIR].
