# 0022 – Só Operador e Colaborador na equipe

- Data: 2026-12-18
- Status: Aceita. Substitui, nesse ponto, as decisões 0011 (limite de concessão entre papéis), 0018, 0019 e 0021 onde elas falam em Gestor, Supervisor ou papéis criados pela conta. O resto delas continua valendo.

## Contexto

Até aqui cada conta tinha quatro papéis padrão (Dono, Gestor, Supervisor e Atendente) e podia criar outros. O Gestor tinha as 18 permissões, mas a API só deixava o Operador convidar, desvincular e cuidar da ficha da conta, então o papel confundia mais do que ajudava. O Supervisor era um meio-termo (ver tudo, relatórios, logs) que ninguém pediu de verdade.

Pedido do usuário em 18/12/2026: "tire gestor e supervisor das dependências do projeto e no banco, o objetivo é existir apenas o operador que faz a gestão e os colaboradores com os cargos."

Não confundir com o **gestor do produto** (`tickets.gestores_produto`, painel da plataforma, `scripts/criar-gestor.mjs`): ele é de outra camada, fora das contas, e não muda.

## Decisão

A equipe de cada conta tem só dois papéis:

| Papel no banco e na API | Nome nas telas | Perfil técnico | O que faz |
|---|---|---|---|
| `Dono` | Operador | `gestor` | Faz a gestão. Tem as 18 permissões, sempre. Convida, desvincula, cuida dos acessos de clientes, da ficha da conta e dos cargos. |
| `Atendente` | Colaborador | `atendente` | Atende. O **cargo** (Encarregado, Project Manager e outros) diz o que ele responde. Nunca tem as chaves `admin.*`. |

- **Migration** `20261221000100_operador_e_colaborador.sql`: quem tinha Gestor, Supervisor ou papel criado pela conta vira Colaborador, com os cargos que já tinha. Convites pendentes para esses papéis foram revogados, e os encerrados passam a apontar para o Colaborador. Os papéis que sobraram foram apagados. O Colaborador perde as chaves `admin.*`.
- **O banco garante.** Constraint `papeis_operador_ou_colaborador` (o nome só pode ser `Dono` ou `Atendente`) e `papeis_gestao_so_do_operador` (só o `Dono` tem `admin.equipe`, `admin.estrutura`, `admin.conta` ou `admin.logs`). A API não insere nem apaga papel (`revoke insert, delete` de `tickets_api`).
- **O perfil sai do papel.** O gatilho `usuarios_papel_padrao` roda em `insert` e em `update`: papel Dono dá perfil `gestor`; qualquer outro, `atendente`. Quem chega sem papel (SSO, sincronização, `POST /admin/equipe`) vira Colaborador. O perfil `gestor` continua um valor técnico do enum e continua aceito pelo SSO e por `POST /usuarios`, mas nesses caminhos cria Colaborador.
- **API.** `POST /admin/papeis` e `DELETE /admin/papeis/{id}` saíram (`404`). `PUT /admin/papeis/{id}` muda só `permissoes` e `descricao`: `400` no campo `permissoes` para chave `admin.*` no Colaborador, `409` para tirar permissão do Operador. As permissões do Colaborador valem para **todos** os colaboradores. `papel_id` ficou opcional em `POST /equipe/convites` (padrão Colaborador). `POST /equipe/transferir-dono`: o antigo Operador vira Colaborador (antes virava Gestor). Alertas de SLA (`tickets.notificar_gestores`) vão só ao Operador e ao responsável.
- **O Operador não sai sem transferir o papel.** `POST /usuarios` (com `ativo: false` ou perfil `cliente`), `POST /auth/sso` (perfil `cliente`) e `POST /usuarios/{id}/anonimizar` respondem `409 dono_protegido` quando a pessoa é o Operador ativo (função `protegerOperador`, em `servidor/permissoes.js`). Na sincronização em lote, o erro recusa o lote inteiro. Sincronizar nome e e-mail dele continua valendo.
- **Telas.** O convite e o "Novo usuário" não pedem papel. "Papéis e permissões" mostra os dois papéis: o do Operador só para leitura, o do Colaborador com as permissões (sem as quatro `admin.*`). A pasta `web/src/telas/gestor` virou `web/src/telas/operador`. Na demonstração, Patrícia virou Colaboradora (cargo Auditoria). `npm run web:sso` só aceita `cliente` e `atendente`.

## Alternativas recusadas

- **Manter o Gestor só como nome.** Um papel com as 18 permissões que a API trata como nível 1 era a fonte da confusão.
- **Manter papéis criados pela conta.** Eles permitiam dar `admin.*` a quem não é o Operador e quebravam a ideia de uma só pessoa fazendo a gestão.
- **Apagar o perfil `gestor` do enum.** Mexeria em dados, em códigos de integração e no SSO. Ficou como valor técnico, só do Operador.

## Consequências

- **Não há mais papel intermediário.** Relatórios, satisfação, documentos de todas as empresas, ver todos os chamados (`chamados.ver_todos`), a atividade de qualquer colaborador, backup e logs são do Operador, **a não ser que ele ligue a permissão correspondente para todos os colaboradores** (menos as quatro `admin.*`, que o banco não deixa dar). Não dá para liberar uma delas só para um colaborador: a permissão vale para todos.
- **Quebra de compatibilidade da API.** Integrações que criavam ou apagavam papéis recebem `404`. Quem mandava `papel_id` de Gestor ou Supervisor em convite recebe `403` ou `400`. Quem lia o papel `Gestor` ou `Supervisor` em `GET /me` ou na equipe não os encontra mais.
- **Contas sem Operador.** Conta administrada só por Gestores fica sem Operador depois da migration. Na homologação, só contas de teste. A saída é o token da conta em `POST /equipe/transferir-dono` ou um convite pelo painel da plataforma (`POST /plataforma/contas/{id}/convite-dono`).
- **Pendências conhecidas, não corrigidas.** (a) O banco não garante um só Operador por conta: um convite de Operador pendente, aceito depois de uma transferência, deixa dois (já era assim antes). (b) As políticas `atendente.ve_todas_filas`, `atendente.pode_encerrar_chamado` e `atendente.aprovacao_gestor_para_encerrar` aparecem na tela, mas nenhuma regra do servidor as lê.
- A migration foi aplicada na homologação em 18/12/2026, por ordem do usuário. Não existe produção. Testes: unitários 149/149; pgTAP na homologação, 12 arquivos sem falha; integração na homologação, 120 testes (108 passaram, 11 pulados, 1 falha por nome desatualizado no próprio teste, já corrigido). Os 8 testes de resposta por e-mail não rodaram na homologação (precisam do segredo do cron e esvaziariam a fila de e-mails dela). Depois da proteção do Operador, `seguranca.test.mjs` passou 11/11, `api` 13 (1 pulado), `fase1` 11 e `login` 6, sem falha; `tramites.test.mjs` passou 6 e pulou 9 (e-mail).
