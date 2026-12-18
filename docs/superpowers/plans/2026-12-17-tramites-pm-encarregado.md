# Trâmites, PM nos contatos, Encarregado e telas largas: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** detalhe do chamado em trâmites, contatos entregues à PM do cliente (só ela transfere), cargo Encarregado como único que responde chamados, e telas na largura do monitor.

**Architecture:** a ordem e o filtro dos trâmites viram uma função pura em `compartilhado/` (testada com `node --test`, porque o projeto não tem testes de componente React); o componente só desenha. A regra da PM fica no contrato de contatos (`web/src/demo/rotasContatos.js`), que já serve a demonstração e os dados de exemplo. A troca de cargos é uma migration nova.

**Tech Stack:** React 19 + Vite (JSX), Node 20 `node --test`, PostgreSQL 17 (Supabase), pgTAP, lucide-react.

**Spec:** `docs/superpowers/specs/2026-12-17-tramites-pm-encarregado-design.md`. Prévia visual: `docs/designs/previas/chamado-tramites.html`. Design system: `docs/designs/clivdesk-design-system.md`.

## Global Constraints

- JavaScript ESM, sem TypeScript. Nomes de código em português; textos de interface em português do Brasil.
- Ícones só de `lucide-react`; nada de emoji. Lime (`#D2D93D`) nunca como texto sobre branco. Respeitar `prefers-reduced-motion`.
- Nota interna nunca aparece para o cliente, na tela nem na API.
- No código, banco e API os nomes de nível continuam N1/N2/N3.
- Não editar arquivos com `Get-Content`/`Set-Content` do PowerShell.
- 8 GB de RAM: um processo pesado por vez (build, testes de API, navegador).
- Todo `ErroApi` novo entra na seção 23 de `docs/guia-integracao.html`.
- Migration: nome `AAAAMMDDhhmmss_descricao.sql`, em `supabase/migrations`.

## Review Focus

- Chamado antigo com categoria e campos extras: a abertura mostra Assunto, Categoria e os campos com nome legível (teste na Task 1).
- Chamado sem nenhuma mensagem: a visão do cliente mostra "Ainda não há respostas…" e a contagem de trâmites é 1 (teste na Task 1).
- Cliente com duas PMs empatadas em contatos abertos: escolha estável (a primeira pela ordem do nome) (teste na Task 4).
- PM perde o cargo ou sai da carteira com contatos dela: os contatos continuam com ela até a próxima PM transferir; ninguém mais transfere (teste na Task 4).
- Evento de troca de responsável sem nome conhecido (pessoa desativada): a linha mostra "outra pessoa" e não quebra (teste na Task 1).

---

### Task 1: Linha do tempo dos trâmites (função pura)

**Files:**
- Create: `compartilhado/tramites.js`
- Test: `tests/unit/tramites.test.js`

**Interfaces:**
- Produces: `linhaDoTempo(ticket, { visaoCliente, ordem = "recente", nomeDe = (id) => string | null }) -> Item[]`, onde `Item` é um de:
  - `{ tipo: "abertura", id: "abertura", quando, autor: { nome, cliente: true|false }, campos: [{ rotulo, valor }], texto }`
  - `{ tipo: "tramite", id, quando, autor: { nome, cliente }, interna: boolean, para: string, texto, mascarado: boolean, mensagem }`
  - `{ tipo: "evento", id, quando, texto }`
- Produces: `contarTramites(itens) -> number` (abertura + trâmites, sem eventos).
- `campos` da abertura: `{ rotulo: "Assunto", valor: ticket.assunto }`, depois `{ rotulo: "Categoria", valor: ticket.categoria.nome }` só se houver categoria, depois cada `campos_extras` preenchido com o rótulo vindo de `rotuloCampo(chave)` (parâmetro opcional `rotuloCampo`, padrão `chave.replaceAll("_", " ")`).
- `para`: trâmite da equipe → `"Nome do cliente (Empresa)"` (`ticket.aberto_por?.nome` e `ticket.empresa_cliente.nome`; sem pessoa, só a empresa); trâmite do cliente → `"Equipe"`.
- Mensagens `tipo: "sistema"` viram `evento`. Eventos de `ticket.eventos` só fora da visão do cliente, e só `responsavel` ("Responsável: A → B", usando `nomeDe` e "ninguém"/"outra pessoa"), `nivel` ("Nível: Básico → Intermediário", com `nomeNivel`), `status` ("Status: Em atendimento → Aguardando cliente", com `STATUS_TEXTO`) e `reaberto` ("Chamado reaberto"). `nomeNivel` e `STATUS_TEXTO` hoje estão em `web/src/util/formato.js`: importe de lá só se o arquivo não tiver dependência de navegador; senão receba-os como parâmetros (`textos: { nivel, status }`).
- Ordem: por `quando`; `"recente"` = mais recente primeiro (abertura por último), `"antigo"` = o inverso.

- [ ] **Step 1: Escrever os testes**

Em `tests/unit/tramites.test.js`, com um chamado de exemplo (abertura, mensagem do cliente, resposta pública da equipe, nota interna, mensagem de sistema, eventos `responsavel` com `para` desconhecido e `status`):
- `nota interna nunca aparece na visão do cliente`: nenhum item com `interna: true` e nenhum `evento` vindo de `ticket.eventos` quando `visaoCliente: true`.
- `ordem padrão é do mais recente, abertura por último` e `ordem "antigo" inverte`: compara `itens.map((i) => i.id)`.
- `abertura mostra Assunto e Categoria quando existe`: `campos` com `["Assunto", …]` e `["Categoria", …]`; com `categoria: null`, só `Assunto`.
- `campos extras usam o rótulo`: `rotuloCampo` devolvendo "E-mail usado" aparece em `campos`.
- `responsável desconhecido vira "outra pessoa"`.
- `sem mensagens: contarTramites é 1`.
- `para`: equipe → "Clara Cliente (Padaria Pão Fictício)", cliente → "Equipe".

- [ ] **Step 2: Rodar e ver falhar:** `node --test tests/unit/tramites.test.js` → falha com "Cannot find module".
- [ ] **Step 3: Implementar `compartilhado/tramites.js`** conforme a interface acima.
- [ ] **Step 4: Rodar e ver passar:** `node --test tests/unit/tramites.test.js` → todos ok; `npm run test:unit` → sem falha.

### Task 2: Trâmites no detalhe do chamado (telas)

**Files:**
- Modify: `web/src/componentes/conversa.jsx` (reescreve `Conversa` como lista de trâmites e `CaixaResposta` como "Escrever trâmite")
- Modify: `web/src/telas/time/DetalheTime.jsx`, `web/src/telas/cliente/DetalheCliente.jsx`
- Modify: `web/src/clivdesk.css` (troca `.conversa`, `.mensagem`, `.caixa-resposta` pelas classes novas)

**Interfaces:**
- Consumes: `linhaDoTempo`, `contarTramites` (Task 1).
- Produces: `<Tramites ticket visaoCliente nomeDe rotuloCampo ordem aoInverter/>` e `<EscreverTramite ticket modoTime aoEnviar/>` em `conversa.jsx`. Mantém os nomes antigos `Conversa` e `CaixaResposta` só se outro arquivo ainda usar (confira com grep: `MenuSuporte`, demo).

- [ ] **Step 1: `Tramites`** — `<ol>` de `<li><article>` seguindo a prévia e a seção 1 do spec: avatar de 40 px com iniciais (cliente `#B5C7AC`, equipe preto e lime), nome em Manrope 700, `<time dateTime>` com `tabular-nums` à direita, linha "Para:" em 13 px cinza com ícone `Mail` e `title="Enviado ao cliente · portal e e-mail"` nos trâmites públicos da equipe (só visão da equipe), texto `pre-wrap` até 75ch, anexos como chips com `Paperclip` (mesmo `api.get(/anexos/:id)` de hoje), dica de dado mascarado, nota interna amarela com `Lock` e o texto "Nota interna", eventos como linhas finas com recuo de 56 px. Cabeçalho "Trâmites · N trâmites, do mais recente" com botão para inverter a ordem. Chip de cargo: só se o dado existir (hoje a API não manda cargo do autor; não mostrar).
- [ ] **Step 2: `EscreverTramite`** — fechada: linha com borda fina, canto 16 px, ícone `Mail`, texto "Escrever trâmite ao cliente ou nota interna" (cliente: "Escrever um trâmite para a equipe"); clicar ou focar abre. Aberta: pílulas "Resposta ao cliente" e "Nota interna" (só equipe), "Para: …", textarea sem borda, rodapé com Anexar, "Aguardar resposta do cliente" (mesma regra de hoje), Cancelar e Enviar (único primário). Nota interna: caixa `#FFF8E8` com "Visível só para o time. O cliente nunca vê.". Depois de enviar fecha. Cancelar com texto pede confirmação dentro da caixa ("Descartar o texto?" Descartar / Continuar escrevendo). Esc fecha quando vazia. Mesma chamada de API de hoje.
- [ ] **Step 3: Ligar nas telas** — `DetalheTime`: aba "Trâmites" com contador (`contarTramites`) no lugar de "Conversa", caixa acima da lista (abaixo das ações), `nomeDe` e `rotuloCampo` já existentes na tela. `DetalheCliente`: mesmo componente com `visaoCliente`, caixa só com o chamado aberto, estado vazio "Ainda não há respostas. Avisaremos você por e-mail e aqui na plataforma.".
- [ ] **Step 4: Celular** — abaixo de 640 px: avatar 32 px, data embaixo do nome, caixa na largura toda.
- [ ] **Step 5: Verificar** — `npm --prefix web run build` sem erro; no navegador isolado (perfil temporário), na demonstração e no sistema real: um chamado na visão da equipe com nota interna e troca de responsável, e o mesmo na visão do cliente (sem nota). Salvar prints em `C:/Users/joaquimsilva_ogrupos/AppData/Local/Temp/claude/s/731281158264/scratchpad/`.
- [ ] **Step 6: Revisão de acabamento** com a skill impeccable (polish) só sobre estas telas.

### Task 3: Cargo Encarregado e Auditoria só nos contatos

**Files:**
- Create: `supabase/migrations/20261220000100_encarregado.sql`
- Modify: `supabase/tests/database/10_cargos_e_carteira.test.sql`, `11_tramites_prazos_email.test.sql`, `12_quem_responde.test.sql`
- Modify: `tests/api/cargos.test.mjs`, `tests/api/_comum.mjs`, `web/src/demo/dadosSistema.js` (`CARGOS`), `web/src/demo/apiDemo.js` e qualquer texto com "Auditoria ou Responsável" (grep em `servidor/`, `web/src`, `compartilhado/`).

**Interfaces:**
- Produces: cargos por conta = Project Manager (contatos), Auditoria (contatos), TI (contatos), Analista de CRM (contatos), Encarregado (chamados).

- [ ] **Step 1: Testes primeiro** — pgTAP 12: os cinco cargos com `('Auditoria', true, false)` e `('Encarregado', false, true)`; nenhum cargo "Responsável" sobra; Auditoria não pode ser responsável de chamado (gatilho recusa). API `cargos.test.mjs`: a matriz de `responde` com `[["Auditoria"], true, false]` e `[["Encarregado"], false, true]`.
- [ ] **Step 2: Migration** — `update tickets.cargos set nome = 'Encarregado' where nome = 'Responsável'`; `update tickets.cargos set atende_chamados = false where nome = 'Auditoria'`; `create or replace function tickets.criar_cargos_padrao` com os cinco cargos e flags novos (mesmo `on conflict (conta_id, nome) do update`). Comentário no topo citando este spec.
- [ ] **Step 3: Rodar pgTAP** — `npm run test:db:nuvem` (cada arquivo termina em rollback; precisa da migration aplicada antes, ver Step 5) ou banco local se o Docker subir.
- [ ] **Step 4: Ajustar código e demo** que citam o nome antigo do cargo; mensagens de erro passam a dizer "Só quem tem o cargo Encarregado …". Rodar `npm run test:unit`.
- [ ] **Step 5: Aplicar na homologação** — `npx supabase db push --dry-run --remote=<SUPABASE_DB_URL>` deve listar só `20261220000100_encarregado.sql`; então aplicar com `--yes`. Depois, na empresa fictícia (`empresa-ficticia-clivdesk`), dar Encarregado a `operador@clivdesk.example` e `supervisor@clivdesk.example` por `PUT /equipe/:id/cargos` (sessão do operador), mantendo os cargos que já têm.
- [ ] **Step 6: Rodar** `npm run test:db:nuvem` e os testes de API de cargos contra a API ligada à homologação com as variáveis de `docs/como-rodar.md` (API de teste na 3001). Registrar o resultado.

### Task 4: Contatos chegam na PM e só ela transfere

**Files:**
- Modify: `web/src/demo/rotasContatos.js`, `web/src/demo/rotasSistema.js`, `web/src/sistema/contatosExemplo.js`, `web/src/sistema/Contatos.jsx`, `web/src/sistema/ContatoConversa.jsx` (só se precisar do aviso "Cliente sem PM")
- Test: `tests/unit/contatos.test.js`

**Interfaces:**
- `rotearContatos(ctx, …)`: `ctx.pmsDoCliente(clienteId) -> string[]` (ids das PMs da carteira do cliente, ordem por nome). `ctx.u.pm` (true se a pessoa tem o cargo Project Manager).
- `designaContatos` sai; a regra passa a ser `podeDesignar(c) = !u.cliente && u.pm && ctx.pmsDoCliente(c.cliente_id).includes(u.id)`.
- `podeResponder(c) = u.cliente || (u.responde && (c.responsavel_id === u.id || ctx.pmsDoCliente(c.cliente_id).includes(u.id)))`.
- Saída de cada contato ganha `sem_pm: boolean` (sem responsável e sem PM na carteira) e mantém `pode_designar`.
- Entrega: na criação pelo cliente, responsável = PM da carteira com menos contatos abertos (empate: ordem de `pmsDoCliente`); sem PM, `null`. No início de cada chamada de rota, contatos abertos sem responsável cujo cliente agora tem PM passam para ela, com a mensagem de sistema "Fulana E. entrou na conversa".
- Contato aberto pelo time: responsável = quem abre; a PM do cliente pode escolher outra pessoa.

- [ ] **Step 1: Testes** em `tests/unit/contatos.test.js` (substituir o teste de `designaContatos`): contato do cliente vai para a PM; com duas PMs vai para a de menos abertos e, no empate, para a primeira; cliente sem PM → `responsavel: null` e `sem_pm: true`; ao ganhar PM, o contato vai para ela na próxima leitura; Operador e Gestor recebem 403 ao transferir; TI responsável pelo próprio contato recebe 403 ao transferir; PM de outro cliente recebe 403; PM transfere para TI e o aviso "… transferiu este contato de … para …" aparece; PM responde contato de cliente dela mesmo não sendo a responsável.
- [ ] **Step 2: Rodar e ver falhar:** `node --test tests/unit/contatos.test.js`.
- [ ] **Step 3: Implementar** no contrato e nos dois lugares que montam o `ctx`: demo (`rotasSistema.js`: PMs = equipe com cargo Project Manager; a carteira de contatos da demonstração distribui as empresas entre as PMs pelo índice e deixa a última empresa sem PM) e exemplo do sistema real (`contatosExemplo.js`: se você é PM, os 4 primeiros clientes são seus; "Juliana Souza (PM)" fica com os outros, menos o último, que fica sem PM). Exemplos iniciais (`contatosIniciais`) passam a usar a PM do cliente como responsável quando houver.
- [ ] **Step 4: Tela** — `Contatos.jsx`: coluna Responsável mostra "Cliente sem PM" (etiqueta de atenção) quando `sem_pm`; o botão de designar e a escolha de responsável no "Novo contato" seguem `pode_designar`/`u.pm`. Texto de erro: "Só a PM do cliente transfere este contato.".
- [ ] **Step 5: Rodar** `npm run test:unit` → sem falha; build da demo e conferir no navegador como PM, como TI e como Operador.

### Task 5: Telas na largura do monitor

**Files:**
- Modify: `web/src/estilos.css` (`.tela`, `.tela-larga`), `web/src/sistema/sistema.css` (`.pagina`), `web/src/clivdesk.css` (`.tela-documentos` e larguras fixas de tela)

- [ ] **Step 1:** trocar as larguras máximas de tela por largura total com margem lateral (`padding-inline: clamp(16px, 3vw, 48px)`); manter limites de leitura (`max-width: 75ch`) só em textos corridos (descrição, trâmites, mensagens, introduções).
- [ ] **Step 2: Verificar** no navegador isolado em 1920×1080 e 1366×768, e em 390 px de largura: Início, Chamados (lista e detalhe), Contatos, Clientes, Relatórios, Administração e a área do cliente. Sem rolagem horizontal; nada esticado de forma ilegível.

### Task 6: Documentação, commit e push

- [ ] **Step 1:** atualizar `CLAUDE.md` (cargos: Encarregado; Auditoria só contatos; contatos chegam na PM; migration `20261220000100` aplicada na homologação; trâmites no chamado).
- [ ] **Step 2:** subagente `documentador` (`docs/telas.md`, `docs/CHANGELOG.md`, decisões 0019/0021 com nota de que foram alteradas, `docs/api.md` de contatos, `docs/modelo-de-dados.md`).
- [ ] **Step 3:** `npm run test:unit` e `npm --prefix web run build:demo` sem erro.
- [ ] **Step 4:** commit (heredoc no bash, com a linha `Co-Authored-By`) sem `logins-teste.local.md` e sem `.claude/settings.local.json`; `git push origin HEAD:rascunho/cadastro-interno`. Mostrar os prints das duas visões do chamado.
