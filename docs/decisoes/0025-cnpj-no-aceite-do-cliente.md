# 0025 – CNPJ pedido ao cliente no aceite do convite

- Data: 2026-12-18
- Status: Aceita. Muda a decisão 0018 no ponto "o Operador cadastra a empresa cliente antes de convidar o cliente". Pedida pelo usuário em 18/12/2026. O número pedido era 0023, mas 0023 e 0024 já estavam em uso.

## Contexto

Pela decisão 0018, o Operador cadastrava a empresa cliente (com CNPJ) e só então convidava as pessoas dela. O convite sempre apontava para uma empresa que já existia.

O usuário pediu que o Operador possa convidar o cliente só pelo e-mail. A pessoa informa o CNPJ da empresa dela ao aceitar o convite, e a empresa cliente nasce nesse momento.

Isso cria três riscos:

- Qualquer pessoa com um link de convite poderia digitar o CNPJ de uma empresa que já é cliente e entrar nela, vendo os chamados de outras pessoas.
- Se o login for criado antes de a empresa ser conferida, uma recusa deixaria uma identidade solta no Supabase Auth.
- A Receita pode estar fora do ar na hora do aceite, e o cliente não pode ficar travado por isso.

## Decisão

1. **O convite de cliente pode sair sem empresa.** `POST /convites-clientes` aceita só `email` (e `nome`). `empresa_cliente_id` continua valendo e o convite pela empresa funciona como antes. `POST /auth/convite/consultar` devolve `pede_cnpj: true` quando o convite é de cliente e não tem empresa.
2. **A empresa cliente nasce no aceite.** `POST /auth/convite/aceitar` recebe `cnpj` (obrigatório nesse caso), `telefone`, `cargo_na_empresa` e `empresa_nome`. A razão social vem da Receita. A empresa nasce com `cnpj_origem = 'cliente'`, e a pessoa que aceitou vira o contato do responsável (`responsavel_*`).
3. **CNPJ que a conta já tem não vincula sozinho.** A resposta é `409 cnpj_ja_cadastrado`, ninguém entra na empresa, e o Operador recebe o aviso `cliente_cnpj_repetido`. O convite continua valendo. Motivo: o CNPJ é um dado público. Quem tem só o link de um convite não pode entrar na empresa de outra pessoa por saber o número. O Operador, que conhece as pessoas, convida pela empresa que já existe.
4. **A conferência vem antes de criar o login.** CNPJ, telefone, repetição, Receita e bloqueio de irregular são conferidos antes de a identidade ser criada. Uma recusa não deixa login para trás.
5. **Receita fora do ar aceita com o nome digitado.** A API responde `502 servico_cnpj` com `campo: "empresa_nome"`. A tela passa a pedir o nome da empresa, e o segundo envio segue sem os dados da Receita. A rotina de preenchimento (`CNPJ_REVALIDAR_NODE_HORAS`) completa depois. Sem Receita fora do ar, a razão social vence o nome digitado.
6. **As regras de CNPJ irregular continuam as da conta.** Com `bloquear_cnpj_irregular` ligado, o aceite é recusado (`409 cnpj_irregular`). Desligado, a empresa nasce e o Operador recebe `cnpj_irregular_cliente`.
7. **O Operador é avisado do primeiro aceite da empresa** (`cliente_aceitou_sem_pm` se ela não tem PM na carteira, `cliente_aceitou` se tem). Aviso igual ainda não lido não se repete.
8. **A pessoa guarda o telefone e o cargo que informou** (`usuarios.telefone` e `usuarios.cargo_na_empresa`). A exportação e a anonimização da LGPD passam a tratá-los.

## Consequências

- **Migration nova:** `supabase/migrations/20261223000100_cnpj_no_aceite.sql` (coluna `convites_equipe.tipo`, colunas `empresas_clientes.convite_aceito_em` e `ficha_vista_em`, colunas `usuarios.telefone` e `cargo_na_empresa`, e `convite_por_hash` recriada). Toda tabela continua com `conta_id`. **Não foi aplicada na homologação**: espera ordem do usuário. Até lá, convidar cliente, exportar e anonimizar pessoa falham na API ligada à homologação.
- **Princípios:** nenhum quebrado. As consultas passam por `comConta`; só a leitura do convite pelo hash usa `semConta`, como antes.
- **Compatibilidade da API:** só acrescenta campos e deixa `empresa_cliente_id` opcional. As telas antigas continuam funcionando.
- **A tela do Operador ainda convida por empresa.** O formulário "Convidar cliente" não foi mudado (fica para a Parte 2, aba Clientes). A tela de aceite já pede o CNPJ. Atualização de 18/12/2026 (decisão 0026): o formulário passou a oferecer "Empresa nova: o cliente informa o CNPJ", e a aba Clientes tem o botão "Enviar convite" sem empresa.
- **Corrida:** se duas pessoas aceitam ao mesmo tempo com o mesmo CNPJ, a segunda recebe `409 cnpj_ja_cadastrado`. Nesse caso raro, o login dela pode já ter sido criado. Ela volta a aceitar o convite só com a senha.
- **Caminho recusado:** vincular a pessoa à empresa que já existe quando o CNPJ coincide. Seria o mais simples para o cliente, mas qualquer portador de um link entraria em empresas de terceiros.
- **Testes:** `supabase/tests/database/14_cnpj_no_aceite.test.sql` (14), `tests/api/cnpj-aceite.test.mjs` (6) e um teste novo em `tests/unit/email-convite.test.js`.
