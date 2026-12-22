# 0015 – Login autônomo, sem depender da plataforma de origem

- Data: 2026-12-12
- Status: Aceita. Troca o princípio 4 ("o login vem da plataforma de origem"). O desenho aprovado está em `docs/memos/login-autonomo.md`. **Em 18/12/2026, a decisão 0022 a substitui onde ela fala em Gestor, Supervisor ou papéis criados pela conta:** a equipe tem só Operador (Dono) e Colaborador (Atendente). O texto abaixo fica como foi escrito.

> Substituída em parte pela decisão 0018 (13/12/2026): saem o cadastro aberto, o código de cliente, a confirmação de e-mail pelo link e o papel Administrador. Entram o gestor do produto, o Operador (o Dono) e o convite de cliente. O texto abaixo mostra o desenho de 12/12/2026.

## Contexto

O login só funcionava pelo Silva Connect (SSO por JWT, decisão 0005). O dono do produto quer o sistema autônomo: qualquer empresa se cadastra e usa sozinha. O sistema ainda não tem nenhum usuário real. A dor é a do cliente da Terceirização, que hoje fica sem resposta no WhatsApp.

## Decisão

- **Entrada própria.** Landing page, "Entrar como cliente" e "Entrar como empresa", cadastro aberto de empresas e de clientes, "esqueci a senha", convite de equipe e código de cliente.
- **Identidade (uma por pessoa no sistema todo).** Supabase Auth, com e-mail e senha e confirmação de e-mail obrigatória. O sistema nunca guarda senha. Só o servidor fala com o Supabase Auth (`servidor/supabaseAuth.js`): as telas chamam a API (princípio 1).
- **Vínculo (um por empresa).** A tabela `usuarios` ganha `auth_id`. Cada empresa em que a pessoa entra é uma linha, com `id_externo` no formato `auth:<auth_id>` (equipe) ou `auth:<auth_id>:<empresa_cliente_id>` (cliente).
- **Sessão.** A API troca a identidade (mais a empresa escolhida) pela mesma sessão do SSO (`emitirSessao`: JWT HS256 de 60 minutos com conta, usuário e perfil). `autenticar`, `comConta`, RLS e permissões não mudaram. Entre o login e a escolha da empresa, a pessoa usa um token de identidade de 30 minutos (emissor `tickets-api:identidade`), que `autenticar` não aceita como sessão.
- **Papéis.** Dono > Administrador > Colaborador. O Colaborador é o papel Atendente já existente (muda só o rótulo). Gestor, Supervisor e papéis criados pela conta ficam abaixo do Administrador. O Dono nasce de quem cadastra a empresa, só muda por transferência (`POST /equipe/transferir-dono`) e nunca é desvinculado.
- **Um vínculo de equipe por vez.** Índice único parcial `usuarios_um_vinculo_equipe` em `usuarios (auth_id)` para quem está ativo e não é cliente. Para entrar na equipe de outra empresa, a pessoa precisa ser desvinculada da atual por um Dono ou Administrador. O cliente pode ter vários vínculos e escolhe a empresa depois do login.
- **Convites de equipe.** E-mail com link que vale 7 dias. O token é guardado só como hash SHA-256.
- **Código do cliente.** Vale para uma empresa cliente, expira (padrão 30 dias, de 1 a 365) e é guardado só como HMAC-SHA256 com `TICKETS_SESSAO_SEGREDO`. Também vira link (`/entrar?codigo=...`).
- **Segurança.** Confirmação de e-mail, aceite dos termos (`usuarios.termos_aceitos_em`), limite de tentativas por IP (em memória) e registro de toda entrada em `log_acessos`.
- **SSO continua.** `POST /auth/sso` não mudou. É o segundo caminho, opcional, para ligar o Silva Connect depois.
- **Funções `security definer`.** Antes de saber a conta, o RLS esconde tudo. A migration `20261213000100_login_autonomo.sql` cria cinco funções que rodam como dono e devolvem só o mínimo: `vinculos_da_identidade`, `equipe_em_outra_conta`, `convite_por_hash`, `codigo_cliente_por_hash` e `criar_conta_autonoma`.

## Consequências

- O princípio 4 deixa de valer como estava. Passa a ser: usuários por referência (`id_externo` e `auth_id`), com dois caminhos de login, o próprio (Supabase Auth) e o da plataforma de origem (SSO). **O `CLAUDE.md` ainda traz a redação antiga** e precisa ser atualizado por quem mantém o arquivo.
- `usuarios.auth_id` **não tem chave estrangeira** para `auth.users`. O banco do módulo continua sem depender de tabelas de outro sistema, mas apagar a identidade no Supabase Auth não desativa o vínculo.
- O Supabase Auth manda os e-mails de confirmação e de nova senha com o modelo e o limite de envios do próprio Supabase. O e-mail de convite sai pelo provedor do sistema (`EMAIL_PROVEDOR`). Com o provedor desligado, a tela mostra o link para copiar.
- O limite de tentativas é por IP e fica na memória de um processo: com mais de uma instância do servidor, cada uma conta separado. Atrás de proxy, é preciso `TICKETS_PROXY_CONFIAVEL`, senão o IP é o do proxy.
- Os cinco papéis padrão agora incluem o Dono. Contas que já existiam ganham o papel Dono **sem ninguém nele**: o token da conta nomeia o primeiro Dono por `POST /equipe/transferir-dono`.
- Ficam para depois: login pelo Google, verificação em duas etapas, endereço próprio por empresa, pagamento por plano (`contas.plano` já existe) e SSO do Silva Connect como botão "Suporte".
- Perguntas em aberto do memo, ainda sem resposta: como sair do vínculo se o Administrador sumir (colaborador preso), se o colaborador pode ser cliente de outra empresa (o banco permite), quais dados extras o cadastro do cliente pede, o texto dos termos de uso e da política de privacidade (a tela mostra "em aprovação") e o provedor de e-mail de produção.
- **Estado de verificação (na data da decisão): nada disto tinha sido testado contra um banco real.** Os 71 testes unitários (23 deles em `tests/unit/acesso.test.js`) e os builds das telas passavam. A migration, o teste pgTAP `07_login_autonomo.test.sql` e os testes de API `tests/api/login.test.mjs` exigiam um projeto Supabase (Auth mais banco), que ainda não existia.
- **Estado de verificação novo (13/12/2026):** o projeto de homologação existe (`tacijmnykceoseapwojb`). O login, os convites e os códigos passaram na integração contra banco real: `tests/api/login.test.mjs` 8/8 na nuvem, pgTAP passando no local e na nuvem, `npm run test:unit` 86/86 e `npm run test:api` 91/91 na API local.
- Regra de aceite do memo: até 22/12/2026, 3 clientes reais da Terceirização entram pelo link e abrem 1 chamado cada. Até 15/01/2027, se menos de 5 clientes reais tiverem aberto chamado pelo sistema, parar de construir funções novas.
- Princípios: o 4 mudou (acima). Nenhum outro quebrado. As tabelas novas (`convites_equipe` e `codigos_clientes`) têm `conta_id`, RLS e `isolamento_conta`. As cinco funções `security definer` são exceção deliberada à regra de filtrar por `conta_id`, porque rodam antes de a conta ser conhecida.
