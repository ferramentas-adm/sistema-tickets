# Cargos, carteira e chamado que chega na PM

> Atualização de 18/12/2026 (decisão `docs/decisoes/0022-so-operador-e-colaborador.md`): Gestor, Supervisor e papéis criados pela conta não existem mais. A equipe tem só Operador (Dono) e Colaborador (Atendente). Onde este desenho cita esses papéis, vale a decisão 0022; o texto fica como foi escrito.

Parte A, 17/12/2026. Descreve o que o código do back-end faz. Decisão: `docs/decisoes/0019-cargos-carteira-e-pm.md`. Origem: `docs/memos/cargos-e-carteira.md`.

> A Parte B (trâmites do chamado) e a Parte C (telas) ainda não foram feitas. Este desenho cobre só a API e o banco. As telas atuais não mandam `cargo_ids` no convite de equipe, e a aba Contatos continua só front. (Nota de 18/12/2026: Contatos ganhou back-end; veja `docs/decisoes/0024-back-end-de-contatos.md`.)

## Peças

| Peça | O que é | Quem define |
| --- | --- | --- |
| Cargo | Um de quatro, fixos por conta: Project Manager, Auditoria, TI e Analista de CRM. Diz o que a pessoa atende | Só o Operador, por pessoa. A API não cria nem apaga cargo |
| Carteira | Lista de colaboradores que atendem cada empresa cliente | Só o Operador, por empresa cliente |
| PM do cliente | Pessoa com o cargo Project Manager que está na carteira da empresa. Sem PM na carteira, qualquer PM da conta faz esse papel | Sai das duas peças acima |
| Papel | Operador, Gestor, Supervisor ou Colaborador. Diz o que a pessoa pode fazer | Como antes. O cargo não muda permissão |

## Fluxo hoje (antes da Parte A)

O cliente escolhia a categoria. A categoria decidia nível, fila e prazo. O chamado ia para os membros da fila.

```mermaid
flowchart TD
    A["Cliente abre o chamado<br/>escolhe a categoria"] --> B["A categoria define nível, fila e prazo"]
    B --> C{"Distribuição<br/>da fila ligada?"}
    C -- "Sim" --> D["Escolhe um membro da fila<br/>(rodízio ou menos ocupado,<br/>online e limite se a conta pediu)"]
    C -- "Não" --> E["Chamado sem responsável<br/>e a fila inteira é avisada"]
    D --> F["Responsável definido"]
    E --> G["Um membro da fila assume"]
    F --> H["Atende<br/>só atribui a membro da fila"]
    G --> H
    H --> I{"Precisa de outro nível?"}
    I -- "Sim" --> J["Escala: vai para a fila do novo nível<br/>sem responsável"]
    I -- "Não" --> K["Resolve"]
    J --> C
```

Quem atendia via só os chamados atribuídos a ele e os sem responsável das filas dele.

## Fluxo depois (Parte A)

O cliente escreve o assunto. A categoria é opcional. O chamado chega na PM do cliente, e ela designa.

```mermaid
flowchart TD
    A["Cliente abre o chamado<br/>escreve o assunto (categoria opcional)"] --> B{"Enviou categoria?"}
    B -- "Sim" --> C["Nível, fila e prazo da categoria"]
    B -- "Não" --> D["Nível Básico (N1)<br/>primeira fila ativa do nível<br/>prazo de 24 horas úteis"]
    C --> E{"Há PM na carteira<br/>da empresa?"}
    D --> E
    E -- "Sim" --> F["Escolhe entre as PMs da carteira<br/>regra pm_da_carteira"]
    E -- "Não" --> G{"Há outra PM na conta?"}
    G -- "Sim" --> H["Escolhe entre as PMs da conta<br/>regra pm"]
    G -- "Não" --> I{"Distribuição da fila ligada<br/>e alguém pode receber?"}
    I -- "Sim" --> J["Escolhe um membro da fila<br/>regra fila"]
    I -- "Não" --> K["Chamado sem responsável<br/>e a fila inteira é avisada"]
    F --> L["A PM fica com o chamado<br/>ou designa um colaborador da carteira"]
    H --> L
    L --> M["Quem foi designado assume e atende"]
    J --> M
    K --> N["Um membro da fila ou da carteira assume"]
    N --> M
    M --> O{"Precisa de outro nível?"}
    O -- "Sim" --> P["Escala: tenta a fila do novo nível"]
    O -- "Não" --> Q["Resolve"]
    P --> R{"Alguém da fila<br/>pode receber?"}
    R -- "Sim" --> M
    R -- "Não" --> S["Volta para a PM do cliente"]
    S --> L
```

## Regras de escolha

- A PM recebe **mesmo com a distribuição da fila desligada**.
- Entre duas ou mais PMs do mesmo grupo, vale o modo da conta: `menos_ocupado` escolhe a menos ocupada; qualquer outro valor, inclusive `desativada`, usa o rodízio.
- "Somente online" e o limite por pessoa são só preferência entre PMs do mesmo grupo. Se nenhuma passa, a escolha segue entre todas do grupo.
- A PM da carteira nunca é trocada por PM de outro cliente porque está offline.
- Na escalação, a fila do novo nível vem antes da PM (a fila só entra se a distribuição está ligada e `ao_escalar` é verdadeiro).
- A regra usada aparece no evento `responsavel`, em `dados.regra`: `pm_da_carteira`, `pm` ou `fila`.

## Quem designa e quem vê

- **Designar.** A PM do cliente escolhe entre os colaboradores da carteira, ou fica com o chamado. Gestor, Operador e o token da conta atribuem a qualquer pessoa da equipe, como antes. `GET /tickets/{id}` devolve `pode_designar` e `carteira`.
- **Ver.** O colaborador sem `chamados.ver_todos` vê os atribuídos a ele, os sem responsável das filas e das carteiras dele e, se for PM do cliente, todos os chamados do cliente.
- **Assumir.** Quem foi designado assume mesmo sem ser da fila. Quem é da carteira assume o chamado que ainda está sem responsável.
- **Cliente final.** Nunca vê cargo, carteira, regra de distribuição nem eventos.

## O que falta

- Parte B: o chamado em trâmites.
- Parte C: telas de cargos na equipe, carteira na ficha da empresa cliente, designar no chamado, `cargo_ids` no convite e o fim da aba Contatos atual.
- A demonstração (`web/src/demo/apiDemo.js`) não tem estas regras.
