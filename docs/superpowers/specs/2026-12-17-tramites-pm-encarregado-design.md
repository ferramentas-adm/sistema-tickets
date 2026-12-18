# Trâmites no chamado, PM nos contatos, cargo Encarregado e telas largas

Desenho aprovado pelo usuário em 17/12/2026. Quatro entregas, nesta ordem.

## Por quê

- **Contato** é a conversa do dia a dia com o cliente. A PM precisa saber de tudo o que acontece no projeto dela: o contato novo chega nela, ela responde o que souber (dúvidas de CRM, por exemplo) e transfere o resto para quem sabe.
- **Chamado** é o suporte com nível e prazo. Quem responde é outra equipe: o cargo **Encarregado** (hoje chamado "Responsável"). Nenhum dos cargos de contato responde chamado.
- O detalhe do chamado passa a ser lido como uma troca de e-mails (trâmites), seguindo a prévia aprovada `docs/designs/previas/chamado-tramites.html`.
- Em monitor grande as telas ficam estreitas, com o conteúdo pequeno no meio.

## 1. Trâmites no detalhe do chamado (só front)

Segue o prompt colado pelo usuário em 17/12/2026 (prévia `docs/designs/previas/chamado-tramites.html`, design system `docs/designs/clivdesk-design-system.md`). Resumo:

- Aba "Conversa" vira "Trâmites", com contador (abertura + mensagens), ordem padrão do mais recente para o mais antigo e botão para inverter.
- Cada mensagem é um trâmite sem cartão: avatar de 40 px com iniciais (cliente em `#B5C7AC`, equipe preta com texto lime), nome, chip de cargo quando o dado existir, data à direita com `tabular-nums`, linha "Para:", texto com `pre-wrap` e até 75 caracteres, anexos em chips com `Paperclip`.
- Nota interna: fundo `#FFF8E8`, borda `#F0DDB0`, selo com `Lock`. Nunca aparece para o cliente.
- Mensagem do sistema e eventos (responsável, nível, status, reabertura; só para a equipe) viram linhas finas de evento, com recuo de 56 px.
- A abertura é o último trâmite, com "abriu o chamado", lista de definições e a descrição.
- A caixa "Escrever trâmite" vai para cima da lista; fechada é uma linha, aberta tem pílulas (equipe), "Para:", textarea, Anexar, "Aguardar resposta do cliente", Cancelar e Enviar. Nota interna deixa a caixa amarela. Cancelar com texto pede confirmação dentro da caixa. Esc fecha quando vazia.
- Visão do cliente: mesmo componente, sem notas, sem eventos internos e sem selos de canal.

**Decisão do usuário (17/12/2026), diferente do prompt:** os chamados novos nascem sem categoria. Na abertura, **Assunto** mostra `ticket.assunto` (o que o cliente escreveu) e **Categoria** só aparece quando existir. Não há "Objeto".

Não muda: API, banco, permissões, status, SLA, ações do topo e seus painéis, abas Cliente e Histórico, aba Contatos.

## 2. Cargo Encarregado e Auditoria só nos contatos (migration)

- Migration nova: o cargo "Responsável" passa a se chamar **Encarregado**; **Auditoria** passa a `atende_chamados = false`; `tickets.criar_cargos_padrao` cria os cinco cargos com os nomes e flags novos.
- Resultado: PM, Auditoria, TI e Analista de CRM só contatos; Encarregado só chamados.
- Efeito: quem respondia chamado só por ter Auditoria deixa de responder até receber Encarregado. Chamados já com responsável da Auditoria continuam com ele até alguém transferir (os gatilhos só conferem na troca).
- Código, demo, testes e documentação que usam o nome "Responsável" do cargo passam a usar "Encarregado".
- Aplicar na homologação (autorizado pelo usuário). Na empresa fictícia, a operadora e o supervisor recebem Encarregado.

## 3. Contatos chegam na PM (só front: contrato da demonstração)

Contrato em `web/src/demo/rotasContatos.js`, usado pela demonstração e pelos dados de exemplo do sistema real.

- O contexto ganha as PMs de cada cliente (a carteira).
- **Contato novo do cliente** chega na PM da carteira do cliente. Com duas ou mais PMs, vai para a que tem menos contatos abertos.
- **Cliente sem PM:** o contato fica sem responsável, com o aviso "Cliente sem PM" na lista. Quando a carteira ganhar uma PM, o contato vai para ela na próxima leitura.
- **Só a PM do cliente transfere** (designa). Operador e Gestor deixam de transferir. Quem não é PM não passa adiante nem o próprio contato.
- **Responde:** o responsável pelo contato e a PM do cliente.
- Contato aberto pelo time: quem abre fica como responsável; a PM do cliente pode escolher outra pessoa.

## 4. Telas na largura do monitor

- As telas do sistema e do cliente deixam de ter largura máxima fixa (`.tela` 860 px, `.tela-larga` 1280 px, `.pagina` 1440 px) e ocupam a largura disponível, com margem lateral.
- Textos longos continuam limitados a cerca de 75 caracteres por linha (descrição, trâmites, mensagens).

## Abordagens consideradas

- **Chamado chegar na PM, que transfere (recusada):** o usuário esclareceu que chamado e contato são lugares diferentes e que a PM não entra nos chamados.
- **PM como dona fixa do contato em campo próprio (não escolhida):** a carteira já diz quem é a PM do cliente; basta ela ser a responsável de entrada.
- **Escolhida:** a PM é a responsável de entrada do contato e a única que transfere; nos chamados, só o Encarregado responde.

## Entrega

- Testes unitários do contrato de contatos e de uma função pura da ordem dos trâmites; testes de API e pgTAP dos cargos atualizados.
- Build da demonstração e conferência no navegador das duas visões do chamado.
- Documentador antes do commit. Commit e push para `rascunho/cadastro-interno` (autorizado pelo usuário).
