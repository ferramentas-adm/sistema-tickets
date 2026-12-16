# Fluxo do ClivDesk – suporte

O ClivDesk junta num lugar só tudo o que o cliente conversa com o Grupo Silva: chamados, solicitações de contato, FAQ e documentos. O sistema atende a quatro objetivos (CV1 a CV4). Todo atendimento encerrado vira estatística para o cliente e para o atendente, e essa estatística alimenta as métricas de SLA.

Fontes: quadros "ClivDesk – suporte" (escopo geral) e "Contato – Our side" (tela de contatos do time), no Confluence. Versão visual: [fluxograma no quadro](https://claude.ai/artifact/8162YNHJjLJZjV3tLoD42i).

Legenda: **lado do cliente** é o que o cliente faz; **nosso lado** é o que o time faz.

## Visão geral

```mermaid
flowchart LR
    C((ClivDesk))
    C --> CV1["CV1 · Centralizar o cliente em um lugar só"]
    C --> CV2["CV2 · Métricas de SLA e estatísticas"]
    C --> CV3["CV3 · Comunicação e suporte com prioridade"]
    C --> CV4["CV4 · Menos dependência da PM e demandas por setor"]

    CV1 --> DOC["Meus documentos<br/>(cliente e time)"]
    CV1 --> CON["Contatos (time)"]
    CV1 --> CHA["Chamados (time)"]

    CV3 --> SC1["Solicitar contato<br/>(cliente)"]
    CV3 --> SC2["Solicitar contato<br/>(time)"]
    CV3 --> FAQ["FAQ (time)"]
    CV3 --> SCH["Solicitar chamado<br/>(cliente)"]

    CV4 --> SET["Cada setor responde uma aba"]
    SET --> CART["Cada colaborador de serviço tem seus clientes"]
    SET --> SORT["Chamados sorteados entre os atendentes cadastrados"]
```

## CV3 · Comunicação e suporte com prioridade

Os quatro caminhos terminam no mesmo ponto: o que foi resolvido vira estatística, entra no histórico do cliente (CV1) e alimenta as métricas (CV2).

```mermaid
flowchart LR
    subgraph A["Solicitar contato · pedido pelo cliente"]
        A1[Novo contato] --> A2["Cliente preenche nome, assunto<br/>(define a prioridade) e valor (o texto)"]
        A2 --> A3["Atendente responde em trâmites,<br/>como troca de e-mail"]
    end
    subgraph B["Solicitar contato · pedido pelo time"]
        B1[Novo contato] --> B2["Time preenche atendente,<br/>assunto e valor (o texto)"]
        B2 --> B3["E-mail ao cliente: 'Você tem uma<br/>nova solicitação de contato'"]
        B3 --> B4["Cliente responde em trâmites"]
    end
    subgraph F["FAQ · nosso lado"]
        F1[Operador cadastra um assunto] --> F2["Dentro do assunto, cadastra<br/>dúvidas com respostas"]
    end
    subgraph H["Solicitar chamado · lado do cliente"]
        H1["Abre a aba com os<br/>motivos do chamado"] --> H2["Chat com o dono<br/>designado do chamado"]
        H2 --> H3[Chamado encerra]
    end
    A3 --> E(["Resolvido: vira estatística para<br/>o cliente e para o atendente"])
    B4 --> E
    F2 --> E
    H3 --> E
    E --> V1["CV1 · histórico do cliente"]
    E --> V2["CV2 · métricas"]
```

## Tela Contato · nosso lado (aba Contatos)

```mermaid
flowchart LR
    N[Novo contato] --> R["Resolvido vira estatística"]
    R --> T[Tabela de contatos]
    T --> O["Ordenar: mais novo → mais antigo,<br/>mais antigo → mais novo, A → Z, Z → A"]
    T --> K["Colunas: nome, assunto, data do contato,<br/>data do último trâmite, responsável"]
```

Como isso está na tela hoje (protótipo da demonstração): veja "Contatos" em [telas.md](telas.md) e as rotas em [api.md](api.md), seção "Contatos (protótipo)".

## Decisões e pontos em aberto

- O "valor" do novo contato é **o texto escrito** (a mensagem), não um valor em reais. Confirmado pelo usuário em 16/12/2026.
- > A confirmar: "DO + N + V" e "DO + V + N" no quadro foram lidos como "do mais novo ao mais velho" e o contrário.
- > A confirmar: a lista de assuntos e a prioridade de cada um (configurável por conta).
- Ainda não construído: tela do cliente para solicitar contato, "Meus documentos", setores com abas próprias e carteira de clientes por colaborador. O sorteio de chamados já existe como distribuição automática (rodízio).
