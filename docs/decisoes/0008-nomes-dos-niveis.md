# 0008 – Nomes dos níveis: Básico, Intermediário e Avançado

- Data: 2026-11-30
- Status: Aceita

## Contexto

O escopo aprovado (`docs/ESCOPO_Sistema_de_Tickets.md`) chama os níveis de suporte de N1, N2 e N3. Em 30/11/2026 o Felipe pediu nomes mais claros para quem usa o sistema: N1 = Básico, N2 = Intermediário e N3 = Avançado.

## Decisão

- **Nas telas, nos e-mails e na documentação para o usuário**, os níveis aparecem como Básico, Intermediário e Avançado.
- **No código, no banco e na API** continuam N1, N2 e N3. O enum `nivel_suporte` e todos os valores da API não mudam, então o contrato da API é o mesmo.
- **Migration `20261130001100_nomes_dos_niveis.sql`**: renomeia as filas que ainda tinham os nomes padrão antigos ("N1 – Uso", "N2 – Integrações", "N3 – Engenharia"), cria `tickets.nome_nivel` e recria `criar_conta` com as filas Básico, Intermediário e Avançado. O `seed.sql` também usa os nomes novos.
- **API:** a nota interna de escalação e o erro "sem fila ativa" usam os nomes.
- **Telas:** `NIVEL_TEXTO`, `NIVEIS` e `nomeNivel` em `web/src/util/formato.ts`. O histórico traduz nível e status. O cabeçalho do chamado não repete o nome quando a fila tem o mesmo nome do nível.
- **Escopo original não é editado.** Ele fica como foi aprovado. Esta decisão registra a mudança. O mapeamento está explicado uma vez em `docs/arquitetura.md`.

## Consequências

- Quem lê as telas e os e-mails vê nomes claros, sem precisar saber o que é N1.
- Quem integra pela API continua com N1, N2 e N3. Nada quebra.
- Há dois vocabulários: o do código e o do usuário. Todo texto novo para o usuário precisa traduzir (`nomeNivel` nas telas, `nome_nivel` no banco).
- Contas existentes com filas renomeadas à mão não são alteradas pela migration.
- O nome da fila é livre: o gestor pode dar outro nome a uma fila. Os textos que mostram o nível (e não a fila) continuam com Básico, Intermediário e Avançado.
- A função `tickets.nome_nivel` existe para textos gerados pelo banco, mas nenhum código a usa hoje (os e-mails atuais não citam o nível).
- O escopo aprovado e a documentação passam a divergir no vocabulário (N1/N2/N3 versus nomes).
