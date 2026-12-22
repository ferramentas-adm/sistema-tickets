// Políticas de chamados: cada chave muda de verdade o que o cliente vê e o que a API aceita.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, test } from "node:test";
import postgres from "postgres";
import { api, aquecer, login, TOKEN_CONTA } from "./_comum.mjs";

const sufixo = randomUUID().slice(0, 8);
const g = {};
let empresaId;
before(async () => {
  await aquecer();
  const emp = await api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: ["a", "b"].map((x) => ({ id_externo: `pc-${x}-${sufixo}`, nome: `Políticas ${x} ${sufixo}` })) });
  assert.equal(emp.status, 200, JSON.stringify(emp.corpo));
  for (const [nome, perfil, empresa] of [["op", "operador"], ["enc", "atendente"], ["cli", "cliente", "a"], ["colega", "cliente", "a"], ["fora", "cliente", "b"]]) {
    const s = await login(`pc-${nome}-${sufixo}`, perfil, empresa && `pc-${empresa}-${sufixo}`);
    g[nome] = { token: s.token_sessao, id: s.usuario.id };
  }
  empresaId = (await ok(api("GET", "/me", g.cli.token))).empresa_cliente.id;
});
const ok = async (promessa, status = 200) => { const r = await promessa; assert.equal(r.status, status, JSON.stringify(r.corpo)); return r.corpo; };
const politica = (x) => ok(api("PUT", "/admin/politicas", g.op.token, x));
const abrir = (quem = "cli", extra = {}) => ok(api("POST", "/tickets", g[quem].token, { assunto: "Relatório não abre", descricao: "Desde hoje cedo a tela fica branca.", ...extra }), 201);
const ver = (id, quem = "cli") => ok(api("GET", `/tickets/${id}`, g[quem].token));
const sino = async (quem, id) => (await ok(api("GET", "/notificacoes?por_pagina=100", g[quem].token))).dados.filter((n) => n.ticket_id === id).map((n) => n.tipo);
async function resolvido() {
  const t = await abrir();
  await ok(api("POST", `/tickets/${t.id}/assumir`, g.enc.token));
  await ok(api("POST", `/tickets/${t.id}/resolver`, g.enc.token, { mensagem: "Pronto." }));
  return t.id;
}

test("previsão: escondida do cliente no detalhe, na lista e na abertura; o time continua vendo", async () => {
  const t = await abrir();
  assert.ok(t.sla_vence_em);
  assert.ok((await ver(t.id)).sla.vence_em);
  await politica({ "cliente.ver_prazo": false });
  try {
    const c = await ver(t.id);
    assert.deepEqual([c.sla.vence_em, c.sla.vencido, c.prorrogacoes], [null, false, undefined]);
    assert.ok((await ok(api("GET", "/tickets", g.cli.token))).dados.every((x) => x.sla.vence_em === null));
    assert.equal((await abrir()).sla_vence_em, null);
    assert.ok((await ver(t.id, "enc")).sla.vence_em);
  } finally { await politica({ "cliente.ver_prazo": true }); }
});

test("histórico de situação: o cliente vê as mudanças, sem autor nem motivo, só com a chave ligada", async () => {
  const id = await resolvido();
  const h = (await ver(id)).historico_status;
  assert.deepEqual(h.map((e) => `${e.de}>${e.para}`).sort(), ["em_atendimento>resolvido", "novo>em_atendimento"]);
  assert.deepEqual(Object.keys(h[0]).sort(), ["criado_em", "de", "id", "para"]);
  assert.equal((await ver(id)).eventos, undefined);
  await politica({ "cliente.ver_historico_status": false });
  try { assert.equal((await ver(id)).historico_status, undefined); } finally { await politica({ "cliente.ver_historico_status": true }); }
});

test("nota e NPS seguem as chaves", async () => {
  const id = await resolvido();
  assert.deepEqual((await ver(id)).avaliacao, { pode: true, nps: true });
  await politica({ "avaliacao.nps": false });
  assert.deepEqual((await ver(id)).avaliacao, { pode: true, nps: false });
  assert.equal((await ok(api("POST", `/tickets/${id}/avaliar`, g.cli.token, { nota: 5, nps: 9 }), 201)).nps, null, "com o NPS desligado, ele não é gravado");
  await politica({ "avaliacao.nps": true, "avaliacao.chamado_ao_finalizar": false });
  try {
    assert.equal((await ver(id)).avaliacao.pode, false);
    assert.equal((await api("POST", `/tickets/${id}/avaliar`, g.cli.token, { nota: 5 })).status, 409);
  } finally { await politica({ "avaliacao.chamado_ao_finalizar": true }); }
});

test("chamado que o time abre avisa os clientes da empresa, e só eles", async () => {
  const t = await abrir("op", { empresa_cliente_id: empresaId });
  assert.deepEqual(await sino("cli", t.id), ["chamado_aberto"]);
  assert.deepEqual(await sino("colega", t.id), ["chamado_aberto"]);
  assert.deepEqual(await sino("fora", t.id), []);
  const meu = await abrir();
  assert.deepEqual(await sino("colega", meu.id), [], "o chamado de um cliente não avisa o colega");
});

test("mensagem ao resolver chega para o time e não para o cliente", async () => {
  await politica({ "geral.mensagem_finalizacao": "Resolvido. Conte com a gente!" });
  assert.equal((await ok(api("GET", "/me", g.enc.token))).mensagem_ao_resolver, "Resolvido. Conte com a gente!");
  assert.equal((await ok(api("GET", "/me", g.cli.token))).mensagem_ao_resolver, undefined);
});

test("cliente encerra o próprio chamado aberto só com a chave ligada, e a equipe é avisada", async () => {
  const t = await abrir();
  const encerrar = (quem, id = t.id) => api("POST", `/tickets/${id}/encerrar`, g[quem].token);
  await ok(api("POST", `/tickets/${t.id}/assumir`, g.enc.token));
  assert.equal((await ver(t.id)).pode_encerrar, false);
  assert.equal((await encerrar("cli")).corpo.erro.codigo, "desativado");
  const pronto = await resolvido();
  await politica({ "cliente.pode_encerrar": true });
  try {
    assert.equal((await ver(t.id)).pode_encerrar, true);
    assert.equal((await encerrar("colega")).status, 404, "o colega nem vê o chamado");
    assert.equal((await encerrar("enc")).status, 403, "a equipe encerra pelo PATCH, com permissão e motivo");
    const r = await ok(encerrar("cli"));
    assert.deepEqual([r.status, r.motivo_fechamento], ["fechado", "encerrado_pelo_cliente"]);
    assert.ok(r.fechado_em);
    assert.ok((await sino("enc", t.id)).includes("encerrado_pelo_cliente"));
    assert.equal((await ver(t.id)).pode_encerrar, false);
    assert.equal((await encerrar("cli")).status, 409);
    assert.equal((await encerrar("cli", pronto)).status, 409, "o resolvido é confirmado, não encerrado");
  } finally { await politica({ "cliente.pode_encerrar": false }); }
});

test("salvar uma chave não mexe nas outras, e as opções retiradas somem da resposta de conta nova", async () => {
  await politica({ "distribuicao.limite_por_atendente": 4 });
  const p = await politica({ "email.notificar_status": true });
  assert.equal(p["distribuicao.limite_por_atendente"], 4);
  for (const k of ["atendente.cronometro", "atendente.aprovacao_gestor_para_encerrar", "email.usar_copias", "email.apenas_clientes_cadastrados"]) assert.equal(p[k], undefined, k);
});

test("no prazo, resolver não pede justificativa; a equipe sabe se a conta exige", async () => {
  await resolvido();
  assert.equal((await ok(api("GET", "/me", g.enc.token))).justificar_prazo_vencido, true);
  assert.equal((await ok(api("GET", "/me", g.cli.token))).justificar_prazo_vencido, undefined);
});

// Vencer o prazo exige mexer no banco: precisa de TESTE_DB_URL no mesmo banco da API.
test("prazo vencido: resolver exige justificativa, que fica só para a equipe", async (ctx) => {
  if (!process.env.TESTE_DB_URL) return ctx.skip("sem TESTE_DB_URL");
  const sql = postgres(process.env.TESTE_DB_URL, { prepare: false, max: 1, onnotice: () => {} });
  try {
    const t = await abrir();
    await ok(api("POST", `/tickets/${t.id}/assumir`, g.enc.token));
    const { count } = await sql`update tickets.tickets set sla_vence_em = now() - interval '1 hour' where id = ${t.id}`;
    if (!count) return ctx.skip("a API usa outro banco");
    const resolver = (extra) => api("POST", `/tickets/${t.id}/resolver`, g.enc.token, { mensagem: "Pronto.", ...extra });
    const r = await resolver({ justificativa: "  " });
    assert.deepEqual([r.status, r.corpo.erro.campo], [400, "justificativa"]);
    await ok(resolver({ justificativa: "O fornecedor atrasou a peça." }));
    const time = await ver(t.id, "enc");
    assert.ok(time.mensagens.some((m) => m.tipo === "nota_interna" && /fornecedor atrasou/.test(m.corpo)));
    assert.match(time.eventos.find((e) => e.para === "resolvido").dados.motivo, /fornecedor atrasou/);
    assert.doesNotMatch(JSON.stringify(await ver(t.id)), /fornecedor atrasou/);
  } finally { await sql.end(); }
});
