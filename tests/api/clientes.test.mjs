// Aba Clientes (decisão 0026): tabela, ficha, informações do time, checklist, PM única e boas-vindas (servidor/rotas/clientes.js).
// Precisa das migrations 20261223000100_cnpj_no_aceite.sql e 20261224000100_aba_clientes.sql.
//   node --test tests/api/clientes.test.mjs
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { api, aquecer, login, sufixo, TOKEN_CONTA, TOKEN_OUTRA_CONTA } from "./_comum.mjs";

const g = {};
const NOMES = { a: `Acácia ${sufixo}`, b: `Bambu ${sufixo}` };
const cargo = (nome) => g.cargos.find((c) => c.nome === nome).id;
const cargosDe = (quem, nomes) => api("PUT", `/equipe/${g[quem].id}/cargos`, TOKEN_CONTA, { cargo_ids: nomes.map(cargo) });
const pedir = (quem, metodo, caminho, corpo) => api(metodo, caminho, quem === "sistema" ? TOKEN_CONTA : g[quem].token, corpo);
const caminho = (e, resto) => `/empresas-clientes/${g[e]}/${resto}`;
const definirPm = (e, quem, por = "operador") => pedir(por, "PUT", caminho(e, "pm"), { usuario_id: quem && g[quem].id });

async function ok(promessa, status = 200) {
  const r = await promessa;
  assert.equal(r.status, status, JSON.stringify(r.corpo));
  return r.corpo;
}
async function recusa(promessa, status, campo) {
  const r = await promessa;
  assert.equal(r.status, status, JSON.stringify(r.corpo));
  if (campo) assert.equal(r.corpo.erro.campo ?? r.corpo.erro.codigo, campo, JSON.stringify(r.corpo));
}
const painel = (filtros = {}, quem = "operador") => ok(pedir(quem, "GET", `/empresas-clientes/painel?${new URLSearchParams({ busca: sufixo, por_pagina: 100, ...filtros })}`));
const ficha = (e, quem = "operador") => ok(pedir(quem, "GET", caminho(e, "ficha")));
const linha = async (e, quem) => (await painel({}, quem)).dados.find((l) => l.id === g[e]);

before(async () => {
  await aquecer();
  await ok(api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: [{ id_externo: `cl-a-${sufixo}`, nome: NOMES.a }, { id_externo: `cl-b-${sufixo}`, nome: NOMES.b }] }));
  for (const [nome, perfil, empresa] of [["pm", "atendente"], ["pm2", "atendente"], ["enc", "atendente"], ["operador", "operador"], ["cli", "cliente", `cl-a-${sufixo}`]]) {
    const s = await login(`cl-${nome}-${sufixo}`, perfil, empresa, { semCargo: true });
    g[nome] = { token: s.token_sessao, id: (await ok(api("GET", "/me", s.token_sessao))).usuario.id };
  }
  const empresas = (await ok(api("GET", "/empresas-clientes", TOKEN_CONTA))).dados;
  g.a = empresas.find((e) => e.nome === NOMES.a).id;
  g.b = empresas.find((e) => e.nome === NOMES.b).id;
  g.cargos = (await ok(api("GET", "/cargos", TOKEN_CONTA))).dados;
  await ok(cargosDe("pm", ["Project Manager"]));
  await ok(cargosDe("pm2", ["Project Manager"]));
  await ok(cargosDe("enc", ["Encarregado"]));
});

test("o perfil cliente não chega a nenhuma rota da aba, e as informações do time não vazam", async () => {
  await ok(pedir("operador", "PATCH", caminho("a", "informacoes"), { anotacoes_internas: "Segredo do time", produto: "terceirizacao_comercial" }));
  for (const [metodo, resto, corpo] of [["GET", "ficha"], ["PATCH", "informacoes", { produto: null }], ["PUT", "checklist", { item: "primeiro_relatorio", feito: true }], ["PUT", "pm", { usuario_id: null }]])
    await recusa(pedir("cli", metodo, caminho("a", resto), corpo), 403);
  await recusa(pedir("cli", "GET", "/empresas-clientes/painel"), 403);
  await recusa(pedir("cli", "GET", `/empresas-clientes/${g.a}`), 403);
  const eu = JSON.stringify(await ok(pedir("cli", "GET", "/me")));
  assert.ok(!/anotacoes|produto|Segredo do time/.test(eu), eu);
  await recusa(api("GET", caminho("a", "ficha"), TOKEN_OUTRA_CONTA), 404);
});

test("PM: só o Operador define, só quem tem o cargo, e os outros da carteira continuam", async () => {
  await ok(pedir("sistema", "PUT", caminho("a", "atendentes"), { usuario_ids: [g.enc.id] }));
  await recusa(definirPm("a", "pm", "pm"), 403);
  await recusa(definirPm("a", "enc"), 400, "usuario_id");
  await recusa(definirPm("a", "cli"), 400, "usuario_id");
  assert.equal((await ok(definirPm("a", "pm"))).pm.id, g.pm.id);
  const l = await ok(definirPm("a", "pm2"));
  assert.deepEqual([l.pm.id, l.encarregados.map((x) => x.id)], [g.pm2.id, [g.enc.id]]);
  await ok(definirPm("a", "pm"));
  const textos = (await ficha("a")).linha_do_tempo.filter((x) => x.tipo === "pm").map((x) => x.texto);
  assert.equal(textos.length, 3);
  assert.match(textos[0], /trocou a PM: de .*pm2.* para .*pm/);
  assert.match(textos[2], /definiu .* como PM/);
});

test("boas-vindas: o cliente recebe uma vez só, na primeira PM", async () => {
  const avisos = (await ok(pedir("cli", "GET", "/notificacoes?por_pagina=50"))).dados.filter((n) => n.tipo === "boas_vindas_pm");
  assert.equal(avisos.length, 1);
  assert.match(avisos[0].texto, /^Sua PM é Teste cl-pm-.*\. Ela vai entrar em contato com você\.$/);
});

test("duas PMs na mesma empresa são recusadas, pela carteira e pelo cargo", async () => {
  await recusa(pedir("sistema", "PUT", caminho("a", "atendentes"), { usuario_ids: [g.pm.id, g.pm2.id, g.enc.id] }), 409, "pm_unica");
  await recusa(cargosDe("enc", ["Encarregado", "Project Manager"]), 409, "pm_unica");
  assert.equal((await linha("a")).pm.id, g.pm.id, "a recusa não muda nada");
});

test("informações do time: o Operador e a PM da empresa editam; os outros só leem", async () => {
  const f = await ok(pedir("pm", "PATCH", caminho("a", "informacoes"), {
    canal_preferido: "whatsapp", cadencia_contato_dias: 15, contrato_inicio_em: "2026-12-01", contrato_renovacao_em: "2027-12-01",
    link_grupo_projeto: "https://chat.exemplo.com/g", whatsapp_comercial: "(11) 90000-0000", proxima_reuniao_em: "2026-12-30T13:00:00.000Z",
  }));
  assert.deepEqual([f.informacoes.canal_preferido, f.informacoes.contrato_inicio_em, f.informacoes.produto, f.informacoes.anotacoes_internas],
    ["whatsapp", "2026-12-01", "terceirizacao_comercial", "Segredo do time"], "só muda o que foi enviado");
  assert.deepEqual([f.pode_editar, f.pode_definir_pm], [true, false]);
  await recusa(pedir("pm2", "PATCH", caminho("a", "informacoes"), { produto: null }), 403);
  await recusa(pedir("enc", "PUT", caminho("a", "checklist"), { item: "primeiro_relatorio", feito: true }), 403);
  assert.equal((await ficha("a", "enc")).pode_editar, false);
  for (const [campo, valor] of [["contrato_renovacao_em", "2026-11-01"], ["contrato_inicio_em", "2026-02-30"], ["link_grupo_projeto", "javascript:alert(1)"], ["cadencia_contato_dias", 0], ["produto", "outro"], ["proxima_reuniao_em", "amanhã"]])
    await recusa(pedir("operador", "PATCH", caminho("a", "informacoes"), { [campo]: valor }), 400, campo);
});

test("checklist: o sistema marca o que sabe, e a PM marca o resto com nome e data", async () => {
  await recusa(pedir("pm", "PUT", caminho("a", "checklist"), { item: "pm_definida", feito: true }), 400, "item");
  await ok(pedir("pm", "PUT", caminho("a", "checklist"), { item: "reuniao_boas_vindas", feito: true }));
  const f = await ok(pedir("pm", "PUT", caminho("a", "checklist"), { item: "reuniao_boas_vindas", feito: true }));
  const item = (nome) => f.checklist.find((x) => x.item === nome);
  assert.deepEqual([item("pm_definida").feito, item("convite_aceito").feito, item("cnpj_conferido").feito, item("reuniao_boas_vindas").feito], [true, true, false, true]);
  assert.match(item("reuniao_boas_vindas").feito_por, /cl-pm-/);
  assert.equal(f.linha_do_tempo.filter((x) => x.tipo === "checklist").length, 1, "marcar de novo não repete o histórico");
  const g2 = await ok(pedir("pm", "PUT", caminho("a", "checklist"), { item: "reuniao_boas_vindas", feito: false }));
  assert.equal(g2.checklist.find((x) => x.item === "reuniao_boas_vindas").feito, false);
});

test("tabela: chamados abertos, último contato, filtros, abas e convite sem empresa", async () => {
  const t = await ok(pedir("cli", "POST", "/tickets", { assunto: `Chamado ${sufixo}`, descricao: "Preciso de ajuda com isso." }), 201);
  assert.equal((await linha("a")).ultimo_contato_em, null, "mensagem do cliente não conta como contato do time");
  await ok(pedir("enc", "POST", `/tickets/${t.id}/mensagens`, { tipo: "publica", corpo: "Olá, vamos ver." }), 201);
  const a = await linha("a");
  assert.equal(a.chamados_abertos, 1);
  assert.ok(a.ultimo_contato_em);
  assert.ok((await ficha("a")).linha_do_tempo.some((x) => x.chamado_id === t.id));

  await ok(pedir("operador", "POST", "/convites-clientes", { email: `convidado-${sufixo}@exemplo.com`, nome: "Convidado" }), 201);
  const ids = async (f, quem) => (await painel(f, quem)).dados.map((l) => l.nome ?? l.contato.email);
  assert.deepEqual(await ids({ aba: "convite_pendente" }), [`convidado-${sufixo}@exemplo.com`]);
  for (const quem of ["pm", "enc"]) { // convite é assunto só do Operador
    const doColaborador = await painel({}, quem);
    assert.ok(doColaborador.dados.length > 0 && doColaborador.dados.every((l) => l.tipo === "empresa"));
    assert.equal(doColaborador.indicadores.convite_pendente, 0);
  }
  assert.deepEqual(await ids({ aba: "sem_pm" }), [NOMES.b]);
  assert.deepEqual(await ids({ aba: "carteira" }, "pm"), [NOMES.a]);
  assert.deepEqual(await ids({ pm_id: g.pm.id }), [NOMES.a]);
  assert.deepEqual(await ids({ produto: "terceirizacao_comercial" }), [NOMES.a]);
  assert.deepEqual((await ids({ ordenar: "nome" })).slice(0, 2), [NOMES.a, NOMES.b]);
  const p = await painel();
  assert.ok(p.indicadores.sem_pm >= 1 && p.pms.some((x) => x.id === g.pm.id));
  assert.equal((await painel({}, "enc")).pode_definir_pm, false);
  await recusa(pedir("operador", "GET", "/empresas-clientes/painel?aba=outra"), 400, "aba");
});

test("Ver pastas: a tabela só marca os clientes cujas pastas a pessoa abre de verdade", async () => {
  const abre = async (quem, e) => (await pedir(quem, "GET", caminho(e, "documentos"))).status === 200;
  const marcados = async (quem) => [(await linha("a", quem)).ve_documentos, (await linha("b", quem)).ve_documentos];
  assert.deepEqual(await marcados("operador"), [true, true]);
  assert.deepEqual(await marcados("enc"), [false, false]);
  await ok(pedir("operador", "PATCH", `/empresas-clientes/${g.a}`, { colaborador_responsavel_id: g.enc.id }));
  assert.deepEqual(await marcados("enc"), [true, false], "o responsável pelo cliente abre só as dele");
  for (const quem of ["operador", "enc"]) assert.deepEqual([await abre(quem, "a"), await abre(quem, "b")], await marcados(quem), quem);
});
