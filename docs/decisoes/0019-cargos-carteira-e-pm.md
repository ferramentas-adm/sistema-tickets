# 0019 – Cargos, carteira de clientes e chamado que chega na PM

- Data: 2026-12-17
- Status: Aceita, **substituída em parte pela decisão 0021** (17/12/2026): são cinco cargos, só Auditoria e Responsável respondem chamados (hoje só o Encarregado: veja a seção "Alteração de 17/12/2026" no fim), e o chamado novo vai para quem tem esse cargo na carteira, não mais para a PM. O que está abaixo sobre a PM receber, designar e ver chamados não vale mais; cargos, carteira e assunto livre valem. Amplia a decisão 0013 (distribuição automática e visibilidade do atendente): a distribuição por fila continua, mas passa a vir depois da PM do cliente. O memo que registra de onde a decisão veio é `docs/memos/cargos-e-carteira.md`. **Em 18/12/2026, a decisão 0022 a substitui onde ela fala em Gestor, Supervisor ou papéis criados pela conta:** a equipe tem só Operador (Dono) e Colaborador (Atendente). O texto abaixo fica como foi escrito.

## Contexto

Até aqui o cliente escolhia a categoria ao abrir o chamado. A categoria definia o nível, a fila e o prazo. O chamado ia para os membros da fila, e a distribuição automática (opcional) escolhia um deles. O colaborador só via os chamados atribuídos a ele e os sem responsável das filas dele (decisão 0013).

Na operação do Grupo Silva o trabalho é outro. Cada cliente tem uma PM (Project Manager). Analista de CRM, TI e Auditoria atendem quando a PM precisa, para qualquer cliente. Quem decide para onde vai cada pedido é a PM, e não o assunto.

A decisão mudou três vezes no mesmo dia (17/12/2026), sempre a pedido do usuário: primeiro um cargo por assunto, só para a aba Contatos; depois o contato sempre na PM do cliente; por fim a mesma regra para os chamados. A frase que fechou a decisão: "agora a pm recebe o chamado inicial e designa pra pessoa e o assunto não vai mais ser travado e criado op cliente que vai fazer".

## Decisão

**Quatro cargos fixos por conta.** Project Manager, Auditoria, TI e Analista de CRM. A função `tickets.criar_cargos_padrao` cria os quatro em toda conta (nova ou existente). A API só lê: não há rota para criar, renomear ou apagar cargo. O Operador não edita a lista.

**Cargo não é papel.** O papel (Operador, Gestor, Supervisor, Colaborador) diz o que a pessoa pode ver e fazer. O cargo diz o que ela atende. Cargo não dá nem tira permissão.

**Cada pessoa da equipe tem um ou mais cargos.** Só o Operador define (`PUT /equipe/{id}/cargos`). O convite de equipe passa a exigir pelo menos um cargo (`cargo_ids`), que a pessoa recebe ao aceitar. Quem sai da equipe (desativado, desvinculado ou que virou cliente) perde os cargos na mesma transação.

**Carteira: quem atende cada empresa cliente.** Cada empresa cliente tem um ou mais colaboradores na carteira. Só o Operador define (`PUT /empresas-clientes/{id}/atendentes`). Quem sai da equipe sai da carteira. Quem já era colaborador responsável de uma empresa em Meus documentos entrou na carteira dela pela migration; daí em diante as duas coisas são independentes.

**O assunto deixa de ser travado.** `categoria_id` passa a ser opcional em `POST /tickets`, e a coluna `tickets.categoria_id` aceita nulo. Quem abre escreve o assunto. Sem categoria, o chamado nasce no nível Básico (N1), na primeira fila ativa do nível, com o prazo do Básico. Quem envia categoria (integrações, chat e chamados antigos) continua com nível, fila e campos extras da categoria. `categoria` é `null` na resposta quando não há categoria.

**Quem recebe o chamado novo.** A API tenta, nesta ordem:

1. **PM da carteira** da empresa cliente (cargo Project Manager e presente na carteira). Regra `pm_da_carteira`.
2. **Outra PM da conta**, se a carteira não tem PM. Regra `pm`.
3. **Distribuição da fila**, como antes, se a conta não tem nenhuma PM ativa. Regra `fila`.

As regras 1 e 2 valem mesmo com a distribuição automática desligada. Com duas ou mais PMs no mesmo grupo, o modo da conta escolhe: `menos_ocupado` usa o menos ocupado; qualquer outro valor (inclusive `desativada`) usa o rodízio. "Somente online" e o limite por pessoa são só preferência entre PMs do mesmo grupo: se nenhuma passa, a escolha segue entre todas. A PM da carteira nunca é pulada por estar offline ou no limite, e uma PM de outro cliente nunca é escolhida só por estar online. A regra usada fica no evento `responsavel`, em `dados.regra`.

**Designação.** A PM do cliente (a da carteira; sem PM na carteira, qualquer PM da conta) fica com o chamado ou designa um colaborador da carteira. Não pode deixar o chamado sem responsável nem designar quem está fora da carteira (`400`, campo `responsavel_id`). Quem foi designado começa o atendimento por `POST /tickets/{id}/assumir`, mesmo sem ser membro da fila. Gestor, Operador e o token da conta continuam atribuindo a qualquer pessoa da equipe, como antes. `GET /tickets/{id}` devolve `pode_designar` e `carteira` ao time.

**Visibilidade.** O colaborador (papel sem `chamados.ver_todos`) passa a ver, além do que já via: os chamados sem responsável das empresas da carteira dele; e, se for PM do cliente, todos os chamados do cliente, para acompanhar quem ela designou.

**Escalação.** Ao escalar, a fila do novo nível vem primeiro, como sempre. Se a distribuição da fila está desligada, `ao_escalar` está desligado ou ninguém da fila pode receber, o chamado volta para a PM do cliente.

## Alternativas recusadas

- **Um cargo por assunto.** Foi a primeira versão. Obrigava o Operador a manter uma lista de assuntos e o cliente a acertar a opção. Quem faz essa triagem é a PM.
- **Usar só o colaborador responsável de Meus documentos como PM.** Seria a versão menor, mas exigiria outra migration quando uma empresa precisasse de uma segunda pessoa. A carteira já nasce com vários colaboradores por empresa, porque o produto será vendido a outras empresas.
- **Pular a PM quando ela está offline.** O chamado é da PM do cliente, e não de quem estiver disponível. Esse risco foi aceito no memo.

## Consequências

- **Quebra de compatibilidade da API (convite).** `POST /equipe/convites` passa a exigir `cargo_ids` (`400 validacao` sem ele). As telas ainda não mandam esse campo. Até a Parte C, convidar equipe pela tela atual devolve `400`. Os testes de API que convidam equipe foram ajustados.
- **Quebra de compatibilidade da API (chamado).** `categoria` pode ser `null` em todo objeto chamado, e `categoria_id` deixa de ser obrigatório. Quem lê o objeto precisa tratar o nulo. As telas atuais (`Fila.jsx`, `DetalheTime.jsx` e `DetalheCliente.jsx`) leem `categoria.nome` sem conferir o nulo e podem falhar em um chamado sem categoria. Hoje a tela de abrir chamado ainda exige categoria, então o problema só aparece para chamado aberto por API sem categoria.
- **Quebra de compatibilidade da API (distribuição).** Com a distribuição desligada, o chamado deixa de ficar sem responsável quando a conta tem PM: ele já nasce com a PM. Ao escalar, o chamado também volta para a PM em vez de ficar sem responsável na fila.
- Quem já está na equipe começa sem cargo. Até o Operador marcar uma PM, os chamados seguem a distribuição da fila, como antes. Chamados já abertos não mudam de responsável.
- O chamado sem categoria nasce com prazo de 24 horas úteis (Básico). A PM escala quando o caso é de outro nível.
- A trava contra dois chamados caírem na mesma vez do rodízio (`pg_advisory_xact_lock`) deixou de ser por fila e passou a ser por conta, porque a PM é da conta e não de uma fila.
- `POST /admin/distribuicao/executar` ("Distribuir agora") entrega à PM mesmo com a distribuição desligada; só responde `409 distribuicao_desativada` quando também não há PM na conta. A tela de Distribuição lista só os membros das filas, não as PMs.
- O back-end de Contatos que existia ficou guardado na branch `guardado/contatos-pm`. A aba Contatos atual (só front) será substituída pelo chamado em trâmites na Parte C, que ainda não foi feita. (Nota de 18/12/2026: isso não vale mais; a decisão 0021 manteve Contatos, e a 0024 deu a ele um back-end novo, que não é o da branch `guardado/contatos-pm`.)
- Tabelas novas (`cargos`, `convite_cargos`, `usuario_cargos`, `carteira_clientes`): todas com `conta_id`, RLS e a política `isolamento_conta`. Nenhum princípio de arquitetura foi quebrado.
- A migration `20261217000100_cargos_e_carteira.sql` **foi aplicada na homologação em 17/12/2026**, por ordem do usuário (`supabase db push`, sem erro; todas as contas ficaram com os cargos padrão). Os testes pgTAP e de API não rodaram na homologação. Antes disso foi aplicada só em um banco local de teste (Postgres 17 nativo, com Auth, Storage e e-mail simulados, porque o Docker travou). Resultado nessa máquina: pgTAP 163 testes ok em 10 arquivos, API 14 arquivos ok, unitários 99 ok.
- A demonstração (`web/src/demo/apiDemo.js`) não implementa estas regras.

## Alteração de 17/12/2026: cargo Encarregado

No mesmo dia, a pedido do usuário, o quinto cargo (criado pela decisão 0021 com o nome Responsável) passou a se chamar **Encarregado**, e a **Auditoria deixou de responder chamados**: responde só contatos. Quem responde chamados hoje é só o Encarregado. A migration `20261220000100_encarregado.sql` foi aplicada na homologação em 17/12/2026, por ordem do usuário. O texto acima fica como foi escrito na época: onde diz "Auditoria" como cargo de chamados, vale o que está na decisão 0021 e na nota dela. A lista de quatro cargos acima continua sendo a da migration `20261217000100`.
