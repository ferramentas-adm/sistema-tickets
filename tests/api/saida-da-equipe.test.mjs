// O que estava aberto no nome de quem perde o cargo, a PM, o papel de Operador ou o acesso não fica preso com a pessoa
// (servidor/redistribuir.js). Aqui também: cada cliente só vê os chamados dele, e os convites do mesmo e-mail não se derrubam.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { api, aquecer, login, sufixo, TOKEN_CONTA } from "./_comum.mjs";

const g = {};
const EMPRESA = `sd-${sufixo}`;
async function ok(promessa, status) {
  const r = await promessa;
  assert.ok(status ? r.status === status : r.status < 300, `${r.status} ${JSON.stringify(r.corpo)}`);
  return r.corpo;
}
const cargo = (nome) => g.cargos.find((c) => c.nome === nome).id;
const pedirCargos = (quem, nomes) => api("PUT", `/equipe/${g[quem].id}/cargos`, TOKEN_CONTA, { cargo_ids: nomes.map(cargo) });
const cargosDe = (quem, nomes) => ok(pedirCargos(quem, nomes));
const definirPm = (quem) => ok(api("PUT", `/empresas-clientes/${g.empresa}/pm`, TOKEN_CONTA, { usuario_id: quem ? g[quem].id : null }));
const sino = async (quem, campo, id) => (await ok(api("GET", "/notificacoes?lida=false&por_pagina=100", g[quem].token))).dados.filter((n) => n[campo] === id).map((n) => n.tipo);
const novoContato = () => ok(api("POST", "/contatos", g.cli.token, { assunto_id: g.assunto }), 201);
const contato = async (id) => (await ok(api("GET", `/contatos/${id}`, TOKEN_CONTA))).contato;
const novoChamado = (token = g.cli.token, extra = {}) => ok(api("POST", "/tickets", token, { assunto: `Saída ${sufixo}`, descricao: "Descrição com tamanho suficiente.", ...extra }), 201);
const chamado = (id) => ok(api("GET", `/tickets/${id}`, TOKEN_CONTA));
const ficha = (quem = "operador") => ok(api("GET", `/empresas-clientes/${g.empresa}/ficha`, g[quem].token));

before(async () => {
  await aquecer();
  await ok(api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: [{ id_externo: EMPRESA, nome: `Saída ${sufixo}` }] }));
  const pessoas = { pm: "atendente", pm2: "atendente", enc: "atendente", enc2: "atendente", operador: "operador", cli: "cliente", colega: "cliente" };
  for (const [nome, perfil] of Object.entries(pessoas)) {
    const s = await login(`sd-${nome}-${sufixo}`, perfil, perfil === "cliente" ? EMPRESA : undefined, { semCargo: true });
    g[nome] = { token: s.token_sessao, id: s.usuario.id, email: `sd-${nome}-${sufixo}@exemplo.com` };
  }
  g.empresa = (await ok(api("GET", "/empresas-clientes", TOKEN_CONTA))).dados.find((e) => e.nome === `Saída ${sufixo}`).id;
  g.cargos = (await ok(api("GET", "/cargos", TOKEN_CONTA))).dados;
  g.assunto = (await ok(api("GET", "/contatos/assuntos", TOKEN_CONTA))).dados.find((a) => !a.pede_briefing).id;
  await cargosDe("pm", ["Project Manager"]);
  await cargosDe("pm2", ["Project Manager"]);
  await cargosDe("enc", ["Encarregado"]);
  await cargosDe("enc2", ["Encarregado"]);
});

test("trocar a PM passa os contatos abertos para a nova, que é avisada", async () => {
  await definirPm("pm");
  const c = await novoContato();
  assert.equal((await contato(c.id)).responsavel.id, g.pm.id);
  await definirPm("pm2");
  assert.equal((await contato(c.id)).responsavel.id, g.pm2.id);
  assert.deepEqual(await sino("pm2", "contato_id", c.id), ["contato_atribuido"]);
  await ok(api("POST", `/contatos/${c.id}/tramites`, g.pm2.token, { corpo: "Olá, sou a nova PM." }), 201);
});

test("quem perde o cargo de contatos solta os contatos; sem PM, o Operador é avisado", async () => {
  await definirPm("pm");
  const c = await novoContato();
  await cargosDe("pm", ["Encarregado"]);
  assert.equal((await contato(c.id)).responsavel, null);
  assert.deepEqual(await sino("operador", "contato_id", c.id), ["contato_sem_pm"]);
  await definirPm("pm2");
  assert.equal((await contato(c.id)).responsavel.id, g.pm2.id);
});

test("ex-PM volta a ter o cargo mesmo com outra PM na empresa; com o cargo Encarregado, a segunda PM é recusada", async () => {
  const recusada = await pedirCargos("pm", ["Encarregado", "Project Manager"]);
  assert.equal(recusada.corpo.erro?.codigo, "pm_unica");
  await cargosDe("pm", ["Project Manager"]);
  assert.equal((await ficha()).cliente.pm.id, g.pm2.id, "a PM da empresa continua a mesma");
});

test("transferir o papel de Operador solta os contatos de quem deixou de responder", async () => {
  const c = await ok(api("POST", "/contatos", g.operador.token, { cliente_id: g.cli.id, assunto_id: g.assunto, mensagem: "Preciso falar com você." }), 201);
  assert.equal((await contato(c.id)).responsavel.id, g.operador.id);
  await ok(api("POST", "/equipe/transferir-dono", TOKEN_CONTA, { usuario_id: g.enc2.id }));
  assert.equal((await contato(c.id)).responsavel.id, g.pm2.id);
  await ok(api("POST", "/equipe/transferir-dono", TOKEN_CONTA, { usuario_id: g.operador.id }));
});

test("chamado aberto: quem perde o cargo ou sai da equipe devolve, e o histórico diz por quê", async () => {
  const t = await novoChamado();
  await ok(api("PATCH", `/tickets/${t.id}`, TOKEN_CONTA, { responsavel_id: g.enc.id }));
  await cargosDe("enc", ["TI"]);
  assert.equal((await chamado(t.id)).responsavel, null);
  assert.ok((await sino("enc2", "ticket_id", t.id)).includes("chamado_aberto"), "quem responde chamados é avisado");
  await ok(api("PATCH", `/tickets/${t.id}`, TOKEN_CONTA, { responsavel_id: g.enc2.id }));
  const r = await ok(api("POST", `/equipe/${g.enc2.id}/desvincular`, TOKEN_CONTA, {}));
  assert.deepEqual([r.ativo, r.chamados_devolvidos, r.empresas_sem_pm], [false, 1, []]);
  const d = await chamado(t.id);
  assert.equal(d.responsavel, null);
  assert.deepEqual(d.eventos.filter((e) => e.tipo === "responsavel" && !e.para).map((e) => e.dados.motivo).sort(), ["Deixou o cargo Encarregado", "Saiu da equipe"]);
  assert.equal((await ok(api("POST", `/equipe/${g.enc2.id}/desvincular`, TOKEN_CONTA, {}))).chamados_devolvidos, 0, "repetir não muda nada");
});

test("chamado devolvido vai para o Encarregado da carteira", async () => {
  await cargosDe("enc", ["Encarregado"]);
  await cargosDe("pm", ["Encarregado"]);
  await ok(api("PUT", `/empresas-clientes/${g.empresa}/atendentes`, TOKEN_CONTA, { usuario_ids: [g.pm2.id, g.enc.id] }));
  const t = await novoChamado();
  await ok(api("PATCH", `/tickets/${t.id}`, TOKEN_CONTA, { responsavel_id: g.pm.id }));
  await cargosDe("pm", ["Project Manager"]);
  assert.equal((await chamado(t.id)).responsavel.id, g.enc.id);
});

test("desativar a PM, pelas três portas: fica no histórico e o Operador sabe o que ficou sem dono", async () => {
  const portas = [
    ["pm2", () => api("POST", `/equipe/${g.pm2.id}/desvincular`, TOKEN_CONTA, {})],
    ["pm", () => api("PATCH", `/admin/equipe/${g.pm.id}`, TOKEN_CONTA, { ativo: false })],
    ["pm3", () => api("POST", "/usuarios", TOKEN_CONTA, { dados: [{ id_externo: `sd-pm3-${sufixo}`, nome: "PM três", email: g.pm3.email, perfil: "atendente", ativo: false }] })],
  ];
  const s = await login(`sd-pm3-${sufixo}`, "atendente", undefined, { semCargo: true });
  g.pm3 = { token: s.token_sessao, id: s.usuario.id, email: `sd-pm3-${sufixo}@exemplo.com` };
  await cargosDe("pm3", ["Project Manager"]);
  for (const [quem, sair] of portas) {
    await definirPm(quem);
    const c = await novoContato();
    const r = await ok(sair());
    if (r.empresas_sem_pm) assert.deepEqual(r.empresas_sem_pm.map((e) => e.id), [g.empresa]);
    const f = await ficha();
    assert.equal(f.cliente.pm, null, quem);
    assert.match(f.linha_do_tempo.find((e) => e.tipo === "pm").texto, /PM/);
    assert.equal(f.linha_do_tempo.filter((e) => e.tipo === "pm")[0].texto.includes(`sd-${quem}-`) || quem === "pm3", true, quem);
    assert.equal((await contato(c.id)).responsavel, null);
    assert.deepEqual(await sino("operador", "contato_id", c.id), ["contato_sem_pm"], quem);
  }
});

test("cada cliente vê só os chamados dele; o que o time abriu pela empresa, todos veem", async () => {
  const t = await novoChamado();
  const doTime = await novoChamado(TOKEN_CONTA, { empresa_cliente_id: g.empresa });
  assert.equal((await api("GET", `/tickets/${t.id}`, g.colega.token)).status, 404);
  assert.equal((await api("POST", `/tickets/${t.id}/mensagens`, g.colega.token, { corpo: "Oi" })).status, 404);
  assert.equal((await api("GET", `/tickets/${t.id}`, g.cli.token)).status, 200);
  const r = await ok(api("GET", "/tickets?por_pagina=100", g.colega.token));
  assert.deepEqual([r.total, r.dados.map((x) => x.id)], [1, [doTime.id]]);
  const meus = (await ok(api("GET", "/tickets?por_pagina=100", g.cli.token))).dados.map((x) => x.id);
  assert.ok(meus.includes(t.id) && meus.includes(doTime.id));
});

test("convites do mesmo e-mail: o de equipe não derruba o de cliente, e os pendentes sem empresa não se atropelam", async () => {
  const email = `sd-conv-${sufixo}@exemplo.com`, outro = `sd-conv2-${sufixo}@exemplo.com`;
  const deEquipe = (e) => api("POST", "/equipe/convites", g.operador.token, { email: e, nome: "Fulano", cargo_ids: [cargo("TI")] });
  const v = await ok(api("POST", "/convites-clientes", g.operador.token, { email, nome: "Fulano", empresa_cliente_id: g.empresa }), 201);
  await ok(deEquipe(email), 201);
  await ok(deEquipe(email), 201);
  assert.equal((await ok(api("GET", "/convites-clientes", g.operador.token))).convites.find((x) => x.id === v.id).situacao, "pendente");
  const semEmpresa = await ok(api("POST", "/convites-clientes", g.operador.token, { email: outro, nome: "Beltrano" }), 201);
  const r = await deEquipe(outro);
  assert.deepEqual([r.status, r.corpo.erro.codigo], [409, "conflito"]);
  await ok(api("DELETE", `/convites-clientes/${semEmpresa.id}`, g.operador.token), 204);
  await ok(deEquipe(outro), 201);
  // O convite pendente na ficha é assunto só do Operador.
  assert.equal((await ficha()).convites.length, 1);
  const daEquipe = await ficha("enc");
  assert.deepEqual([daEquipe.convites, daEquipe.cliente.convite_pendente], [[], false]);
});

test("log de acessos filtra pela pessoa, não pelo nome", async () => {
  const r = await ok(api("GET", `/admin/log-acessos?usuario_id=${g.cli.id}`, g.operador.token));
  assert.ok(r.dados.length && r.dados.every((l) => l.usuario_id === g.cli.id));
  assert.equal((await api("GET", "/admin/log-acessos?usuario_id=x", g.operador.token)).status, 400);
});
