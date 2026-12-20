// Contatos no servidor (servidor/rotas/contatos.js, docs/designs/contatos-atendimento.md).
//   node --test tests/api/contatos.test.mjs
// O token da conta vale como Operador; as pessoas entram por SSO. Os testes de arquivo precisam do Storage.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { SO_A_PM, SO_LIBERADO } from "../../compartilhado/contatos.js";
import { api, aquecer, login, sufixo, TOKEN_CONTA, TOKEN_OUTRA_CONTA } from "./_comum.mjs";

const EMPRESA = `ct-a-${sufixo}`;
const SEM_PM = `ct-b-${sufixo}`;
const g = {};

const cargo = (nome) => g.cargos.find((c) => c.nome === nome).id;
const cargosDe = (quem, nomes) => api("PUT", `/equipe/${g[quem].id}/cargos`, TOKEN_CONTA, { cargo_ids: nomes.map(cargo) });
const carteira = (empresa, quem) => api("PUT", `/empresas-clientes/${empresa}/atendentes`, TOKEN_CONTA, { usuario_ids: quem.map((q) => g[q].id) });
const pedir = (quem, metodo, caminho, corpo) => api(metodo, caminho, quem === "sistema" ? TOKEN_CONTA : g[quem].token, corpo);

async function ok(promessa, status = 200) {
  const r = await promessa;
  assert.equal(r.status, status, JSON.stringify(r.corpo));
  return r.corpo;
}
async function recusa(promessa, status, campo, mensagem) {
  const r = await promessa;
  assert.equal(r.status, status, JSON.stringify(r.corpo));
  if (campo) assert.equal(r.corpo.erro.campo, campo, JSON.stringify(r.corpo));
  if (mensagem) assert.equal(r.corpo.erro.mensagem, mensagem);
}
const doCliente = (quem = "cli") => ok(pedir(quem, "POST", "/contatos", { assunto_id: g.assuntos["Dúvida de uso"].id }), 201);
const conversa = (id, quem = "sistema") => ok(pedir(quem, "GET", `/contatos/${id}`));
const avisos = async (id, quem) => (await conversa(id, quem)).tramites.filter((t) => t.tipo === "sistema").map((t) => t.corpo);
const dizer = (quem, id, corpo, extra = {}) => pedir(quem, "POST", `/contatos/${id}/tramites`, { corpo, ...extra });
const passar = (quem, id, para) => pedir(quem, "PATCH", `/contatos/${id}`, { responsavel_id: g[para].id });
const sino = async (quem, contatoId) => (await ok(pedir(quem, "GET", "/notificacoes?lida=false&por_pagina=100"))).dados.filter((n) => n.contato_id === contatoId).map((n) => n.tipo);

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
function formulario(campos, arquivos) {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.append(k, v);
  for (const [nome, conteudo, tipo = "text/plain"] of arquivos) f.append("arquivo", new Blob([conteudo], { type: tipo }), nome);
  return f;
}

before(async () => {
  await aquecer();
  await ok(api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: [{ id_externo: EMPRESA, nome: `Empresa ${sufixo}` }, { id_externo: SEM_PM, nome: `Sem PM ${sufixo}` }] }));
  const pessoas = { pm: "atendente", pm2: "atendente", ti: "atendente", enc: "atendente", operador: "operador", cli: EMPRESA, colega: EMPRESA, orfao: SEM_PM };
  for (const [nome, tipo] of Object.entries(pessoas)) {
    const cliente = !["atendente", "operador"].includes(tipo);
    const s = await login(`ct-${nome}-${sufixo}`, cliente ? "cliente" : tipo, cliente ? tipo : undefined, { semCargo: true });
    g[nome] = { token: s.token_sessao, id: (await ok(api("GET", "/me", s.token_sessao))).usuario.id };
  }
  const empresas = (await ok(api("GET", "/empresas-clientes", TOKEN_CONTA))).dados;
  g.empresa = empresas.find((e) => e.nome === `Empresa ${sufixo}`).id;
  g.semPm = empresas.find((e) => e.nome === `Sem PM ${sufixo}`).id;
  g.cargos = (await ok(api("GET", "/cargos", TOKEN_CONTA))).dados;
  await ok(cargosDe("pm", ["Project Manager"]));
  await ok(cargosDe("pm2", ["Project Manager"]));
  await ok(cargosDe("ti", ["TI"]));
  await ok(cargosDe("enc", ["Encarregado"]));
  await ok(carteira(g.empresa, ["pm", "ti"]));
  g.assuntos = Object.fromEntries((await ok(api("GET", "/contatos/assuntos", TOKEN_CONTA))).dados.map((a) => [a.nome, a]));
});

// ---------------------------------------------------------------- conversa

test("a conversa é gravada na hora e continua inteira no banco depois de encerrada", async () => {
  const c = await doCliente();
  assert.deepEqual([c.status, c.origem, c.mensagem, c.respondido, c.responsavel.id], ["novo", "cliente", null, false, g.pm.id]);
  await ok(dizer("cli", c.id, "Vocês podem me ajudar?"), 201);
  assert.equal((await conversa(c.id, "pm")).tramites.at(-1).corpo, "Vocês podem me ajudar?", "a PM lê na hora");
  assert.equal((await conversa(c.id)).contato.status, "novo", "sem resposta do time continua novo");
  await ok(dizer("pm", c.id, "Claro! Qual é a dúvida?"), 201);
  assert.equal((await conversa(c.id, "cli")).contato.status, "aguardando_cliente");
  await ok(dizer("cli", c.id, "Já resolvi, obrigada."), 201);
  const fim = await ok(pedir("pm", "POST", `/contatos/${c.id}/resolver`));
  assert.ok(fim.resolvido_em);

  for (const quem of ["pm", "cli", "operador"]) {
    const { contato, tramites } = await conversa(c.id, quem);
    assert.equal(contato.status, "resolvido");
    assert.deepEqual(tramites.map((t) => t.corpo), [tramites[0].corpo, "Vocês podem me ajudar?", "Claro! Qual é a dúvida?", "Já resolvi, obrigada.", "Atendimento encerrado"]);
  }
  await recusa(dizer("cli", c.id, "Mais uma coisa"), 409);
  await recusa(pedir("pm", "POST", `/contatos/${c.id}/resolver`), 409);
  for (const quem of ["cli", "pm", "operador"]) await recusa(pedir(quem, "POST", `/contatos/${c.id}/reabrir`), 409);
  assert.equal((await conversa(c.id)).contato.status, "resolvido", "ninguém reabre: abre-se outro contato");
});

test("responder e encerrar no mesmo envio", async () => {
  const c = await doCliente();
  const r = await ok(dizer("pm", c.id, "Feito, qualquer coisa me chame.", { resolver: true }), 201);
  assert.equal(r.status, "resolvido");
  assert.deepEqual((await conversa(c.id)).tramites.slice(-2).map((t) => t.corpo), ["Feito, qualquer coisa me chame.", "Atendimento encerrado"]);
});

test("senha escrita na conversa é mascarada antes de ir para o banco", async () => {
  const c = await doCliente();
  const r = await ok(dizer("cli", c.id, "minha senha: Segredo123!"), 201);
  assert.ok(r.aviso);
  assert.ok(!(await conversa(c.id)).tramites.at(-1).corpo.includes("Segredo123!"));
});

// ---------------------------------------------------------------- quem responde e quem transfere

test("a resposta só é liberada com a transferência; a PM e o Operador sempre respondem", async () => {
  const c = await doCliente();
  await recusa(dizer("ti", c.id, "Posso ajudar"), 403, null, SO_LIBERADO);
  await recusa(passar("ti", c.id, "ti"), 403, null, SO_A_PM);
  await recusa(dizer("enc", c.id, "Posso ajudar"), 403, null, "Seu cargo não responde contatos.");
  assert.equal((await conversa(c.id, "ti")).contato.pode_responder, false);

  const t = await ok(passar("pm", c.id, "ti"));
  assert.deepEqual([t.responsavel.id, t.pode_responder, t.pode_designar], [g.ti.id, true, true]);
  const deTi = (await conversa(c.id, "ti")).contato;
  assert.deepEqual([deTi.pode_responder, deTi.pode_designar], [true, false]);
  await ok(dizer("ti", c.id, "Oi, sou da TI."), 201);
  await ok(dizer("pm", c.id, "Sigo acompanhando."), 201);
  await ok(dizer("operador", c.id, "O Operador também responde."), 201);
  assert.equal((await conversa(c.id)).contato.responsavel.id, g.ti.id, "responder não troca o responsável");

  await ok(passar("operador", c.id, "pm2"));
  await recusa(dizer("ti", c.id, "Mais uma"), 403, null, SO_LIBERADO);
  await ok(dizer("pm2", c.id, "Assumi."), 201);
  await recusa(passar("pm2", c.id, "ti"), 403, null, SO_A_PM);
  await recusa(passar("pm", c.id, "enc"), 400, "responsavel_id");
  await recusa(passar("pm", c.id, "cli"), 400, "responsavel_id");
  const lista = await avisos(c.id, "cli");
  assert.equal(lista.length, 3, "entrou e duas transferências, também para o cliente");
  assert.ok(lista[1].includes("transferiu o atendimento de"), lista[1]);
});

test("cliente sem PM: o contato espera, o Operador responde e a PM recebe quando entra na carteira", async () => {
  const c = await doCliente("orfao");
  assert.deepEqual([c.responsavel, c.sem_pm], [null, true]);
  assert.deepEqual(await sino("operador", c.id), ["contato_sem_pm"]);
  await recusa(dizer("pm", c.id, "Oi"), 403);
  await ok(dizer("operador", c.id, "Já vamos te atender."), 201);
  assert.equal((await conversa(c.id)).contato.responsavel, null);
  await ok(carteira(g.semPm, ["pm2"]));
  const depois = (await conversa(c.id)).contato;
  assert.deepEqual([depois.responsavel.id, depois.sem_pm, depois.pms.map((p) => p.id)], [g.pm2.id, false, [g.pm2.id]]);
  await ok(carteira(g.semPm, []));
});

test("contato do time: só a PM do cliente e o Operador abrem", async () => {
  const corpo = { cliente_id: g.cli.id, assunto_id: g.assuntos["Reuniões"].id, mensagem: "Segue a pauta da reunião." };
  await recusa(pedir("ti", "POST", "/contatos", corpo), 403);
  await recusa(pedir("pm2", "POST", "/contatos", corpo), 403);
  await recusa(pedir("pm", "POST", "/contatos", { ...corpo, mensagem: "curta" }), 400, "mensagem");
  await recusa(pedir("pm", "POST", "/contatos", { ...corpo, cliente_id: g.ti.id }), 400, "cliente_id");
  const c = await ok(pedir("pm", "POST", "/contatos", corpo), 201);
  assert.deepEqual([c.origem, c.status, c.responsavel.id, c.mensagem], ["time", "aguardando_cliente", g.pm.id, corpo.mensagem]);
  const doOperador = await ok(pedir("operador", "POST", "/contatos", { ...corpo, responsavel_id: g.ti.id }), 201);
  assert.equal(doOperador.responsavel.id, g.ti.id);
  assert.equal((await ok(pedir("operador", "POST", "/contatos", corpo), 201)).responsavel.id, g.operador.id, "o Operador pode ficar com ele");
  assert.deepEqual((await ok(pedir("pm", "GET", "/contatos/clientes"))).dados.map((x) => x.id).sort(), [g.cli.id, g.colega.id].sort());
  assert.deepEqual((await ok(pedir("ti", "GET", "/contatos/clientes"))).dados, []);
});

// ---------------------------------------------------------------- o que cada um vê

test("o cliente só vê os próprios contatos, sem prioridade nem carteira", async () => {
  const c = await doCliente();
  for (const quem of ["colega", "orfao"]) {
    await recusa(pedir(quem, "GET", `/contatos/${c.id}`), 404);
    await recusa(dizer(quem, c.id, "Oi"), 404);
  }
  assert.equal((await api("GET", `/contatos/${c.id}`, TOKEN_OUTRA_CONTA)).status, 404);
  const { contato } = await conversa(c.id, "cli");
  assert.deepEqual([contato.pms, contato.assunto.prioridade], [undefined, undefined]);
  assert.ok((await ok(pedir("cli", "GET", "/contatos?situacao=todos&por_pagina=100"))).dados.every((x) => x.cliente.id === g.cli.id));
  for (const caminho of ["/contatos/resumo", "/contatos/responsaveis", "/contatos/clientes"])
    await recusa(pedir("cli", "GET", caminho), 403);
  await recusa(passar("cli", c.id, "ti"), 403);
});

test("lista: filtros, busca, ordem e páginas", async () => {
  const a = await doCliente("colega"), b = await doCliente("colega");
  await ok(dizer("colega", a.id, "Uma mensagem nova."), 201);
  const ids = async (qs) => (await ok(pedir("pm", "GET", `/contatos?${qs}`))).dados.map((c) => c.id);
  assert.deepEqual(await ids(`busca=${encodeURIComponent(`#${a.numero}`)}&ordenar=numero`).then((x) => x.includes(a.id)), true);
  assert.deepEqual((await ids(`busca=ct-colega-${sufixo}&ordenar=-ultimo_tramite_em`)).slice(0, 2), [a.id, b.id]);
  assert.deepEqual((await ids(`busca=ct-colega-${sufixo}&ordenar=-criado_em`)).slice(0, 2), [b.id, a.id]);
  assert.ok((await ids("situacao=resolvidos")).every((id) => id !== a.id));
  assert.deepEqual(await ids(`busca=ct-colega-${sufixo}&responsavel_id=sem`), []);
  assert.deepEqual(await ids("busca=%25"), [], "% vale como texto, não como curinga");
  const p = await ok(pedir("pm", "GET", `/contatos?busca=ct-colega-${sufixo}&por_pagina=1&pagina=2`));
  assert.deepEqual([p.total, p.dados.length, p.pagina], [2, 1, 2]);
  await recusa(pedir("pm", "GET", "/contatos?ordenar=senha"), 400, "ordenar");
  await recusa(pedir("pm", "GET", "/contatos?situacao=todas"), 400, "situacao");
  const r = await ok(pedir("pm", "GET", "/contatos/resumo"));
  assert.ok(r.em_aberto >= 2 && r.aguardando_time >= 2);
});

// ---------------------------------------------------------------- arquivos

test("arquivos: gravados com a mensagem e abertos por link que expira", async () => {
  const c = await doCliente();
  const r = await ok(pedir("cli", "POST", `/contatos/${c.id}/tramites`, formulario({ corpo: "" }, [["print da tela.png", PNG, "image/png"], ["itens.csv", "a;b\n1;2", "application/octet-stream"]])), 201);
  assert.equal(r.mensagem, "print da tela.png", "contato que começa só com arquivo mostra o nome dele");
  const anexos = (await conversa(c.id, "pm")).tramites.at(-1).anexos;
  assert.deepEqual(anexos.map((a) => [a.nome_arquivo, a.tipo_mime, a.tamanho_bytes]), [["print da tela.png", "image/png", PNG.length], ["itens.csv", "text/csv", 7]]);
  const link = await ok(pedir("pm", "GET", `/contatos/${c.id}/anexos/${anexos[0].id}`));
  assert.deepEqual(Buffer.from(await (await fetch(link.url)).arrayBuffer()), PNG);
  await recusa(pedir("colega", "GET", `/contatos/${c.id}/anexos/${anexos[0].id}`), 404);
  const outro = await doCliente();
  await recusa(pedir("cli", "GET", `/contatos/${outro.id}/anexos/${anexos[0].id}`), 404);
});

test("arquivo recusado não grava nada", async () => {
  const c = await doCliente();
  const mandar = (...arquivos) => pedir("cli", "POST", `/contatos/${c.id}/tramites`, formulario({ corpo: "Segue" }, arquivos));
  await recusa(mandar(["virus.exe", "MZ"]), 400, "arquivo");
  await recusa(mandar(["falso.png", "não é imagem", "image/png"]), 400, "arquivo");
  await recusa(mandar(["pagina.txt", "<script>alert(1)</script>"]), 400, "arquivo");
  await recusa(mandar(["grande.txt", Buffer.alloc(10 * 1024 * 1024 + 1, 97)]), 413, "arquivo");
  await recusa(mandar(...Array.from({ length: 6 }, (_, i) => [`${i}.txt`, "oi"])), 400, "arquivo");
  await recusa(pedir("ti", "POST", `/contatos/${c.id}/tramites`, formulario({ corpo: "Oi" }, [["a.txt", "oi"]])), 403);
  await recusa(dizer("cli", c.id, "   "), 400, "corpo");
  assert.equal((await conversa(c.id)).contato.tramites_qtd, 0);
});

test("briefing: obrigatório quando o assunto pede, e leva até 5 arquivos", async () => {
  const assunto_id = g.assuntos["Alinhamento da operação"].id;
  await recusa(pedir("cli", "POST", "/contatos", { assunto_id }), 400, "briefing");
  const c = await ok(pedir("cli", "POST", "/contatos", formulario({ assunto_id, briefing: "Queremos rever o horário do SDR." }, [["a.txt", "um"], ["b.txt", "dois"]])), 201);
  const { tramites } = await conversa(c.id, "cli");
  assert.equal(tramites.at(-1).corpo, "Queremos rever o horário do SDR.");
  assert.equal(tramites.at(-1).anexos.length, 2);
});

// ---------------------------------------------------------------- avisos no sino

test("sino: avisa o outro lado uma vez e some quando a conversa é aberta", async () => {
  const c = await doCliente();
  assert.deepEqual(await sino("pm", c.id), ["contato_atribuido"]);
  await ok(dizer("cli", c.id, "Primeira"), 201);
  await ok(dizer("cli", c.id, "Segunda"), 201);
  assert.deepEqual((await sino("pm", c.id)).sort(), ["contato_atribuido", "contato_mensagem_cliente"], "duas mensagens, um aviso");
  await conversa(c.id, "pm");
  assert.deepEqual(await sino("pm", c.id), []);
  await ok(dizer("pm", c.id, "Oi!"), 201);
  assert.deepEqual(await sino("cli", c.id), ["contato_mensagem_time"]);
  assert.deepEqual(await sino("pm", c.id), [], "quem escreve não recebe o próprio aviso");
  await ok(pedir("pm", "POST", `/contatos/${c.id}/resolver`));
  assert.ok((await sino("cli", c.id)).includes("contato_resolvido"));
  const n = (await ok(pedir("cli", "GET", "/notificacoes?lida=false&por_pagina=100"))).dados.find((x) => x.contato_id === c.id);
  assert.deepEqual([n.contato_numero, n.contato_assunto, n.ticket_id], [c.numero, "Dúvida de uso", null]);
});

// ---------------------------------------------------------------- assuntos

test("assuntos: só o Operador edita; ordem, nome repetido e o último ativo", async () => {
  const nome = `Assunto ${sufixo}`;
  await recusa(pedir("pm", "POST", "/contatos/assuntos", { nome }), 403);
  await recusa(pedir("operador", "POST", "/contatos/assuntos", { nome: "ab" }), 400, "nome");
  await recusa(pedir("operador", "POST", "/contatos/assuntos", { nome, prioridade: "altíssima" }), 400, "prioridade");
  const novo = await ok(pedir("operador", "POST", "/contatos/assuntos", { nome, prioridade: "urgente", pede_briefing: true }), 201);
  await recusa(pedir("operador", "POST", "/contatos/assuntos", { nome: nome.toUpperCase() }), 409, "nome");
  const ativos = (await ok(pedir("operador", "GET", "/contatos/assuntos"))).dados;
  assert.deepEqual([ativos.at(-1).id, ativos.at(-1).ordem], [novo.id, ativos.length], "entra no fim");

  const ids = [novo.id, ...ativos.slice(0, -1).map((a) => a.id)];
  assert.deepEqual((await ok(pedir("operador", "PUT", "/contatos/assuntos/ordem", { ids }))).dados.map((a) => a.id), ids);
  await recusa(pedir("operador", "PUT", "/contatos/assuntos/ordem", { ids: ids.slice(1) }), 400, "ids");

  await ok(pedir("operador", "PATCH", `/contatos/assuntos/${novo.id}`, { ativo: false }));
  await recusa(pedir("cli", "POST", "/contatos", { assunto_id: novo.id }), 400, "assunto_id");
  assert.ok((await ok(pedir("cli", "GET", "/contatos/assuntos?incluir_inativos=true"))).dados.every((a) => a.id !== novo.id && a.prioridade === undefined));
  assert.ok((await ok(pedir("operador", "GET", "/contatos/assuntos?incluir_inativos=true"))).dados.some((a) => a.id === novo.id));
  assert.equal((await api("PATCH", `/contatos/assuntos/${novo.id}`, TOKEN_OUTRA_CONTA, { nome: "Invadido" })).status, 404);

  const daOutra = (await ok(api("GET", "/contatos/assuntos", TOKEN_OUTRA_CONTA))).dados;
  for (const a of daOutra.slice(1)) await ok(api("PATCH", `/contatos/assuntos/${a.id}`, TOKEN_OUTRA_CONTA, { ativo: false }));
  const ultimo = await api("PATCH", `/contatos/assuntos/${daOutra[0].id}`, TOKEN_OUTRA_CONTA, { ativo: false });
  assert.deepEqual([ultimo.status, ultimo.corpo.erro.campo], [409, "ativo"]);
});

// ---------------------------------------------------------------- LGPD

test("exportação da pessoa traz os contatos, as mensagens e os arquivos dela", async () => {
  const c = await doCliente("colega");
  await ok(pedir("colega", "POST", `/contatos/${c.id}/tramites`, formulario({ corpo: "Meu dado" }, [["meu.txt", "oi"]])), 201);
  const e = await ok(api("GET", `/usuarios/${g.colega.id}/exportacao`, TOKEN_CONTA));
  assert.ok(e.contatos_abertos.some((x) => x.numero === c.numero));
  assert.ok(e.contato_mensagens.some((x) => x.corpo === "Meu dado"));
  assert.ok(e.contato_anexos.some((x) => x.nome_arquivo === "meu.txt"));
});

test("GET /me anuncia o módulo de contatos", async () => {
  assert.ok((await ok(pedir("cli", "GET", "/me"))).modulos.includes("contatos"));
});
