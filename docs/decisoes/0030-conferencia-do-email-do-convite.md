# 0030 – Conferência do e-mail do convite

- Data: 2026-12-23
- Status: Aceita

## Contexto

Convite com e-mail errado não chegava e ninguém ficava sabendo. Domínios com erro de digitação (`gmial.com`) existem, são de terceiros e receberiam o link.

## Decisão

- Antes do envio, a API recusa erro de digitação conhecido e, com `EMAIL_PROVEDOR=resend`, confere o domínio pelo DNS sobre HTTPS do Cloudflare. Só o domínio sai do servidor. Consulta sem resposta não impede o convite.
- Depois do envio, o webhook `POST /webhooks/email` recebe `email.bounced` e `email.suppressed` e marca o convite (`convites_equipe`), achado pela tag `convite_id`.

## Consequências

- O Operador vê "E-mail voltou" nos convites de equipe e de cliente. O convite do Operador, do painel da plataforma, não mostra.
- Serviço externo novo (DNS do Cloudflare), sem contrato.
- A devolução depende da entrada de e-mail ligada (o webhook responde `404` sem ela) e da migration `20261228000100_convite_devolvido.sql`.
- Ainda não testado com devolução real do Resend.
