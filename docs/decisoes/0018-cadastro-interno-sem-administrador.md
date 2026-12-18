# 0018 – Cadastro interno: gestor do produto, Operador e sem Administrador

- Data: 2026-12-13
- Status: Aceita. Troca em parte a decisão 0015 (cadastro aberto e código de cliente) e a decisão 0017 (rota pública de consulta de CNPJ). O resto da 0015 continua valendo. **Em 18/12/2026, a decisão 0022 a substitui onde ela fala em Gestor, Supervisor ou papéis criados pela conta:** a equipe tem só Operador (Dono) e Colaborador (Atendente). O texto abaixo fica como foi escrito. **Em 18/12/2026, a decisão 0025 muda o convite de cliente:** o Operador pode convidar só pelo e-mail, e a empresa cliente nasce no aceite, com o CNPJ que a pessoa informa.

## Contexto

A decisão 0015 abriu o cadastro: qualquer empresa criava a conta sozinha, e o cliente final entrava numa empresa com um código de acesso. A Etapa 1 do cadastro com CNPJ foi construída sobre isso (`docs/designs/cadastro-cnpj.md`).

Na conversa com o usuário em 13/12/2026, o desenho mudou:

- O cadastro aberto deixa qualquer pessoa criar empresa e identidade sem controle. O produto ainda é validado na operação do Grupo Silva e não será vendido assim.
- O código de cliente obrigava a conferir o CNPJ do cliente final (`conferirCnpjCliente`, `cnpj_diferente`). Ficou complexo e dependia de dado que o cliente informa sozinho.
- O papel Administrador ficava entre o Dono e o Colaborador e duplicava o papel Gestor.

## Decisão

**Sem cadastro público.** Nenhuma tela ou rota cria empresa ou identidade por conta própria. A entrada é sempre por convite.

**Hierarquia nova:**

1. **Gestor do produto.** Quem opera o ClivDesk. Tabela `tickets.gestores_produto`. Só o script `scripts/criar-gestor.mjs` cria um (o primeiro é o e-mail de ferramentas do Grupo Silva). Usa o painel da plataforma.
2. **Operador da empresa assinante.** O gestor do produto cadastra a empresa em `POST /plataforma/contas` e manda um convite por e-mail ao Operador. No banco e na API o papel continua `Dono`; nas telas e e-mails aparece como "Operador" (`rotuloPapel`).
3. **Equipe e clientes.** O Operador convida a equipe (`POST /equipe/convites`) e os clientes finais por e-mail (`POST /convites-clientes`). Cliente novo também pode ser convidado ao criar a empresa cliente (`POST /empresas-clientes/nova`).

**Papel Administrador removido.** A migration converte os Administradores existentes em Gestor. O Gestor ganhou as 16 permissões. O que ele não faz, por regra do nome do papel: convidar, desvincular, gerir acessos de clientes e ver a ficha da conta. Isso é só do Dono (Operador). A transferência de dono rebaixa o antigo Dono para Gestor. O perfil `gestor` do SSO vira Gestor.

**Código de cliente removido.** Saem as rotas `/auth/codigo*`, `/codigos-clientes*`, `/empresas-clientes/:id/codigo`, `/auth/cadastro/*` e `/auth/confirmacao`, a conferência do CNPJ do cliente e o erro `cnpj_diferente`. A tabela `codigos_clientes` fica só como histórico, sem acesso para `tickets_api`.

**Convite único.** `tickets.convites_equipe` passa a ter `papel_id` ou `empresa_cliente_id` (nunca os dois), e a mesma rota `/auth/convite/*` serve aos três tipos (Operador, equipe e cliente). O token tem 43 caracteres, só o hash SHA-256 é guardado e vale 7 dias.

**Sessão da plataforma.** O gestor do produto não tem empresa. O login devolve uma sessão com emissor `tickets-api:plataforma` e `plataforma: true`, aceita só nas rotas `/plataforma/*` e em `POST /cnpj/consultar`. Quem não tem vínculo e não é gestor recebe `403 sem_vinculo` ("peça um convite").

**Consulta de CNPJ fechada.** `POST /cnpj/consultar` deixa de ser pública. Exige sessão da plataforma ou sessão de equipe com `clientes.editar`.

**Supabase Auth sem cadastro.** `enable_signup` fica `false` no `supabase/config.jsonc`. Na nuvem, "Allow new users to sign up" precisa ser desligado no painel. As identidades nascem só pela chave de serviço: no aceite do convite e no `criar-gestor.mjs`.

### Exceção ao princípio 3

`tickets.gestores_produto` **não tem `conta_id`**. Ela não pertence a nenhuma empresa: o gestor do produto está acima das contas. É a segunda exceção aprovada, junto com `tickets.cnpj_consultas` (decisão 0017). O usuário aprovou em 13/12/2026.

Regras que fazem a exceção ser segura:

- A tabela tem RLS ligada e `revoke all` para `tickets_api`. Nenhuma consulta de negócio lê ou grava nela.
- O acesso é só por funções `security definer`: `gestor_produto`, `plataforma_contas` e `plataforma_criar_conta`.
- A rota só aceita a sessão da plataforma, e `autenticarPlataforma` confere o gestor em `tickets.gestor_produto` a cada chamada.
- A criação do gestor não passa pela API.

## Consequências

- O cadastro de empresa fica sob controle do gestor do produto. Não há mais empresa criada por desconhecido.
- A tela e o fluxo do cliente final ficam mais simples: entrar por convite, sem código e sem conferir CNPJ.
- Todo cliente novo exige um convite por e-mail. O cliente que já tem login entra em outra empresa pelo mesmo convite.
- Quem tinha só um código de cliente perde o acesso. O sistema ainda não tem usuário real, então nada se perde na prática.
- Risco aceito: o limite de tentativas por IP e o limite das consultas de CNPJ ficam na memória do processo. Não valem entre instâncias.
- `POST /equipe/convites` revoga todo convite pendente do mesmo e-mail na conta, inclusive o de cliente. > A confirmar: se isso é desejado.
- A tela de Administração mostra "Desvincular da empresa" só ao Dono, como a API exige.
- A migration `20261214000200_cadastro_interno.sql` foi aplicada na homologação em 13/12/2026, e o gestor do produto foi criado lá. Falta desligar o cadastro público no painel do Supabase (veja `docs/como-rodar.md`).
- `docs/memos/login-autonomo.md`, `docs/designs/cadastro-cnpj.md` e a decisão 0015 ficam com notas apontando para esta decisão.
