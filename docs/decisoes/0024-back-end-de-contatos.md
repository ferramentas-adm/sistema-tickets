# 0024 – Back-end de Contatos: conversa no banco, entrega na PM e arquivos no Storage

- Data: 2026-12-18
- Status: Aceita. Dá back-end ao que a decisão 0023 (e a parte de contatos da 0021) deixou só no front. Desenho em `docs/designs/contatos-atendimento.md` (seção "Back-end").

## Contexto

Contatos existia só nas telas: a demonstração e os dados de exemplo no navegador (`web/src/demo/rotasContatos.js`) aplicavam as regras. O usuário pediu, em 18/12/2026, que todos os dados de Contatos fiquem no banco e que a conversa seja guardada depois de finalizada. A migration `20261222000100_contatos.sql` foi aplicada na homologação no mesmo dia, por ordem do usuário. Produção não existe.

## Decisão

1. **Cinco tabelas novas**, todas com `conta_id`, RLS e a política `isolamento_conta`: `assuntos_contato`, `contato_contadores`, `contatos`, `contato_tramites` e `contato_anexos`. Mais a coluna `notificacoes.contato_id`. Detalhes em `docs/modelo-de-dados.md`, seção "Contatos".
2. **A conversa é gravada na hora, a cada mensagem, e nunca muda.** A API só faz `insert` em mensagens e arquivos (a única coluna que muda é `avisado_email`). Encerrar só troca a situação; a conversa inteira continua no banco. Assunto se desativa, não se apaga.
3. **A entrega na PM é feita pelo banco** (`tickets.entregar_contatos`), num lugar só: ao abrir o contato, quando a carteira do cliente ganha uma pessoa, quando alguém recebe o cargo Project Manager e quando o responsável sai da equipe.
4. **O banco confere a regra de novo**, depois da API: gatilhos recusam responsável sem cargo de contatos (menos o Operador), resposta de quem não cuida do cliente e não é o responsável, e mensagem em atendimento encerrado.
5. **Arquivos no bucket privado `contatos-anexos`** (nova dependência de Storage, mesmo modelo dos anexos de chamado e dos documentos): link assinado de 5 minutos, até 5 por mensagem, 10 MB cada, e o servidor confere o conteúdo, não só a extensão.
6. **E-mail ao cliente fora da fila**: sai na hora (`enviarAgora`), só quando o time escreve, o contato pede e o cliente não tinha aviso por ler. Com o envio desligado nada se acumula.
7. **Só o Operador edita os assuntos.** O contrato da demonstração dizia "quem administra"; no servidor a conferência é pelo papel (`exigirOperador`).
8. **A demonstração continua com a implementação em memória**, que passa a ser a segunda implementação das mesmas rotas. Os dados de exemplo no navegador (`contatosExemplo.js`) foram apagados.

## Consequências

- **Isolamento por conta mantido.** Nenhuma tabela sem `conta_id`; toda consulta passa por `comConta`. Nenhum princípio de arquitetura foi quebrado.
- **O cliente real passa a ver Contatos** no menu (módulo `contatos` em `GET /me`). As telas de Contatos já não mostram aviso de "dados de exemplo".
- **A exportação LGPD** inclui contatos, mensagens e arquivos da pessoa. Como o texto dos avisos de sistema é montado na leitura, anonimizar uma pessoa vale também para eles.
- **Pendências:** nenhuma retenção para `contato_tramites` e `contato_anexos`; arquivo órfão no Storage se o servidor cair entre o envio e a gravação; não há resposta do cliente por e-mail em Contatos. Os testes (`tests/api/contatos.test.mjs` e `13_contatos.test.sql`) estão escritos, e o resultado deles não está registrado na documentação (a confirmar).
- **Caminhos recusados:** guardar uma cópia fechada no encerramento (o mesmo texto duas vezes, e mais trabalho num pedido de exclusão da LGPD) e gravar só no encerramento (exige um canal ao vivo à parte, e a conversa some se o servidor reiniciar).
