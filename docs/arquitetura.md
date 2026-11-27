# Arquitetura

> Planejado. O documentador completa com a stack, os serviços e o deploy reais.

O sistema roda primeiro dentro do Silva Connect, mas é construído como produto separado: tudo passa pela API, para que outras empresas possam usar o mesmo sistema como contas próprias.

```
Silva Connect (telas e login) ──┐
                                ├──► API de tickets ──► Banco do módulo (conta_id em tudo)
Outras plataformas (futuro) ────┘         │
                                          └──► Webhooks para a plataforma de origem
```

## Princípios

1. API primeiro: telas só falam com o sistema pela API.
2. Código e banco isolados do Silva Connect.
3. Multiempresa: toda tabela e toda consulta filtrada por `conta_id`.
4. Usuários por referência (`id_externo`); login pela plataforma de origem (SSO via JWT).
5. Configuração por conta: SLA, horário comercial, feriados, categorias, filas e marca.
6. Integração por eventos (webhooks).
7. Telas de central de ajuda e abertura de chamado reaproveitáveis em outras plataformas.

## Serviços externos

- Envio de e-mail das notificações: [A DEFINIR]
- Armazenamento de anexos: [A DEFINIR]

## Ambientes

- Homologação: Cloud de homologação do Silva Connect.
- Produção: [A DEFINIR]
