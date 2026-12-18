# Contatos: tela de atendimento

Data: 18/12/2026. Situação: aprovado pelo usuário em 18/12/2026 (tela A e regra "PM e Operador; o resto só liberado"). Construído em 18/12/2026, com telas e back-end; a migration `20261222000100_contatos.sql` foi aplicada na homologação no mesmo dia, por ordem do usuário. Decisão: `docs/decisoes/0024-back-end-de-contatos.md`. Rotas em `docs/api.md`, tabelas em `docs/modelo-de-dados.md`.

## Problema

A conversa de um contato abria numa gaveta lateral, por cima da lista. Quem atendia dividia a atenção com a tabela, não conseguia mandar arquivos e via um botão "Resolver" que não dizia o que acontecia. A regra de resposta também deixava o Operador de fora e deixava outros setores abrirem contato sem passar pela PM.

## O que foi decidido

1. **Uma pessoa por vez.** Abrir um contato troca a lista por uma tela cheia de atendimento. A conversa é o centro; ao lado fica uma ficha só com dados daquela pessoa. "Contatos" volta para a lista, com os filtros como estavam.
2. **A PM do cliente cuida do cliente.** O contato chega nela. Ela responde e transfere para outra PM ou para alguém de outro setor (Auditoria, TI, Analista de CRM).
3. **Transferir é liberar.** Quem não é a PM do cliente nem o Operador só responde o atendimento que recebeu por transferência. A PM do cliente continua podendo responder depois de transferir.
4. **O Operador faz o mesmo que a PM, em qualquer cliente:** responde, transfere e abre contato, mesmo sem cargo de contatos.
5. **Abrir contato novo:** só a PM do cliente (para os clientes dela) e o Operador. Os outros setores não abrem sozinhos.
6. **"Encerrar atendimento"** entra no lugar de "Resolver" e só o time vê. Nas telas a situação passa a ser "Encerrado"; na API o valor continua `resolvido`.
7. **Anexos leves**, do time e do cliente: até 5 por mensagem, até 10 MB cada um. Tipos: imagem (PNG, JPG, GIF, WebP), PDF, Word, Excel, CSV e texto. Pelo clipe, colando ou arrastando. A mensagem pode ser só o arquivo.

## Back-end (aprovado pelo usuário em 18/12/2026)

Pedido: todos os dados de Contatos no banco, e a conversa guardada depois de finalizada.

1. **Grava na hora e guarda tudo.** Cada mensagem e cada arquivo vão para o banco no envio, porque é pelo banco que chegam ao outro lado. Encerrar só muda a situação: a conversa inteira continua lá, para consulta ou reabertura. A tela aberta busca mensagem nova a cada 5 segundos.
2. **Mensagem não se altera nem se apaga.** A API só insere. Os avisos ("entrou na conversa", "transferiu o atendimento") são linhas da mesma conversa e guardam quem, de quem e para quem; o texto é montado na leitura, então anonimizar uma pessoa vale também para eles.
3. **Entrega na PM pelo banco.** A função `tickets.entregar_contatos` escolhe a PM (carteira do cliente, a que tem menos contatos abertos). Roda ao abrir o contato, quando a carteira ganha uma pessoa, quando alguém recebe o cargo Project Manager e quando o responsável sai da equipe.
4. **O banco confere a regra de novo.** Gatilhos recusam responsável sem cargo de contatos (menos o Operador), resposta de quem não foi liberado e mensagem em atendimento encerrado.
5. **Arquivos** no bucket privado `contatos-anexos`, com link assinado de 5 minutos. O servidor confere também o conteúdo, não só a extensão.
6. **Avisos no sino** para quem recebe o atendimento, para o responsável (mensagem do cliente) e para o cliente (resposta, encerramento e reabertura). Um aviso não lido do mesmo tipo e do mesmo contato não se repete; abrir a conversa marca os dela como lidos.
7. **E-mail ao cliente** só quando o contato pede ("avisar por e-mail"), só na primeira mensagem ainda não lida e só com o envio de e-mails ligado. Sai na hora, sem passar pela fila: nada se acumula enquanto o envio estiver desligado.
8. **Assuntos** por empresa, com os 6 padrão em toda conta nova e nas que já existem. Assunto se desativa, não se apaga.

Caminhos recusados: guardar também uma cópia fechada no encerramento (o mesmo texto duas vezes, e mais trabalho num pedido de exclusão da LGPD) e gravar só no encerramento (exige um canal ao vivo à parte, e a conversa some se o servidor reiniciar).

Fora do escopo: prazo da primeira resposta com alerta, resposta do cliente a Contatos por e-mail e relatórios de Contatos.

## Caminhos considerados para a tela

| Caminho | Por que sim ou não |
|---|---|
| A. Tela cheia com ficha ao lado | **Escolhido.** Foca numa pessoa e mostra quem ela é sem sair da conversa |
| B. Tela cheia só com a conversa | Menor mudança, mas sobra espaço vazio no monitor grande e os dados da pessoa somem |
| C. Lista de conversas ao lado | Troca rápida de conversa, mas foge do pedido de focar numa pessoa só |

## Como saber que deu certo

- TI, Auditoria e CRM não conseguem escrever antes da transferência e conseguem logo depois dela.
- O Operador responde e transfere em qualquer cliente.
- Nenhuma tela de Contatos mostra "Resolver" ou a gaveta da conversa.
- Um arquivo de 11 MB, um sexto arquivo ou um `.exe` é recusado com o motivo, sem perder o texto escrito.
- A tela funciona em 390 px, 1366 px e 1920 px de largura.
