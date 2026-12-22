# 0023 – Atendimento de contatos: tela cheia, quem responde e anexos

- Data: 2026-12-18
- Status: Aceita. Altera a parte de contatos da decisão 0021 (antes, só a PM do cliente transferia e o Operador não). O resto da 0021 (chamados, cargos) continua valendo. Desenho em `docs/designs/contatos-atendimento.md`.

> Atualização de 18/12/2026: o back-end de Contatos foi construído no mesmo dia (decisão `docs/decisoes/0024-back-end-de-contatos.md`). Na seção Consequências, os itens "Continua só front" e "Anexos de exemplo vivem só na aba" **deixaram de valer**: as rotas, as tabelas e o bucket existem, o servidor confere o conteúdo do arquivo e os dados de exemplo no navegador foram apagados. O texto abaixo fica como foi escrito.

## Contexto

A conversa de um contato abria numa gaveta lateral, por cima da lista. Quem atendia dividia a atenção com a tabela, não mandava arquivos e via um botão "Resolver" que não dizia o que acontecia. A regra de resposta também deixava o Operador de fora e deixava outros setores (TI, Auditoria, Analista de CRM) abrirem contato sem passar pela PM do cliente. Pedido do usuário em 18/12/2026, com a tela A e a regra "PM e Operador; o resto só liberado" aprovadas.

## Decisão

1. **Atendimento em tela cheia.** Abrir um contato troca a lista por uma tela só dele: a conversa no centro e, ao lado, uma ficha com dados só daquela pessoa (cliente, quem cuida, dados do atendimento e arquivos). Abaixo de 1280 px a ficha abre pelo botão Detalhes. A gaveta continua só no formulário "Novo contato".
2. **A PM do cliente e o Operador cuidam do cliente.** Os dois respondem, transferem, encerram, reabrem e abrem contato novo. O Operador faz isso em qualquer cliente, mesmo sem cargo de contatos; a PM, nos clientes da carteira dela.
3. **Transferir é liberar.** Quem não é a PM do cliente nem o Operador só responde o atendimento que recebeu por transferência, e não abre contato. A PM do cliente continua podendo responder depois de transferir. **Responder não muda o responsável.**
4. **"Encerrar atendimento"** entra no lugar de "Resolver" e só o time vê. Nas telas a situação passa a ser "Encerrado". **Na API nada muda de nome:** o status continua `resolvido` e as rotas continuam `/resolver` e `/reabrir`.
5. **Anexos leves**, do time e do cliente: até 5 por mensagem, 10 MB cada (se a conta aceita menos, vale o menor; nunca passa de 10 MB), em imagem (PNG, JPG, GIF, WebP), PDF, Word, Excel, CSV e texto. A mensagem pode ser só o arquivo. A regra fica em `compartilhado/anexosContato.js`, usada pela tela e pelo contrato.
6. **Contrato novo (só leitura para as telas).** `GET /contatos/clientes` devolve só os clientes com quem a pessoa pode abrir contato. O contato traz `pms` (só para o time) e os responsáveis trazem `cargos`.

## Alternativas recusadas

| Caminho | Por que não |
|---|---|
| Tela cheia só com a conversa | Menor mudança, mas sobra espaço vazio no monitor grande e os dados da pessoa somem |
| Lista de conversas ao lado da conversa | Troca rápida de conversa, mas foge do pedido de focar numa pessoa só |
| Liberar o Operador só para transferir, sem responder | O Operador teria de transferir para si mesmo só para escrever |
| Manter a regra de 17/12/2026 (só a PM transferia) | Deixava o Operador sem ação quando o cliente não tinha PM, e deixava TI, Auditoria e CRM abrirem contato sozinhos |

## Consequências

- **Quebra de compatibilidade do contrato.** Quem abria contato com cargo de contatos mas sem ser PM do cliente passa a receber `403`. O Operador, que recebia `403` ao transferir, passa a poder. As mensagens de erro mudaram (veja `docs/api.md`, seção Contatos). Nenhum código de erro novo.
- **Continua só front.** Não há rota, tabela nem e-mail de contatos no servidor; quem aplica a regra é a demonstração e os dados de exemplo no navegador (`web/src/demo/rotasContatos.js`). Quando o servidor existir, precisa repetir a regra, ler a carteira de `carteira_clientes` (que já tem `conta_id`, RLS e `isolamento_conta`) e conferir o **conteúdo** do arquivo (`conteudoConfere`, em `compartilhado/arquivos.js`), não só a extensão. Nenhum princípio de arquitetura foi quebrado: não há tabela nem consulta nova.
- **Anexos de exemplo vivem só na aba.** No sistema real, os dados de exemplo guardam o nome do arquivo no `sessionStorage`, mas o arquivo em si só abre enquanto a página não é recarregada. A chave do `sessionStorage` passou a `clivdesk-contatos-exemplo-5`, então os exemplos de antes são descartados.
- **Como saber que deu certo (critérios do desenho):** TI, Auditoria e CRM não escrevem antes da transferência e escrevem logo depois; o Operador responde e transfere em qualquer cliente; nenhuma tela de Contatos mostra "Resolver" nem a gaveta da conversa; um arquivo de 11 MB, um sexto arquivo ou um `.exe` é recusado com o motivo, sem perder o texto escrito.

## Alteração de 18/12/2026: nada reabre

Decisão `docs/decisoes/0027-nada-reabre-sem-prioridade-e-cliente-ve-so-os-seus.md`. O item 2 acima já não vale para "reabrem": a PM do cliente e o Operador respondem, transferem, encerram e abrem contato novo, mas **ninguém reabre** um atendimento encerrado. `POST /contatos/{id}/reabrir` responde sempre `409 reabertura_desativada`, o botão "Reabrir atendimento" saiu e no lugar há "Abrir novo contato" (já com o cliente escolhido). No item 4, a rota `/reabrir` ficou só por compatibilidade.
