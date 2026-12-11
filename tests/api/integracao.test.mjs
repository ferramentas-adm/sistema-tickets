// Integração com a plataforma de origem: achar o chamado pelo número e pelos códigos dela
// (id_externo do cliente e da empresa). Requer o Supabase local com as functions servidas.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { api, aquecer, login, sufixo, TOKEN_CONTA } from "./_comum.mjs";

const s = {};

before(async () => {
  await aquecer();
  const emp = await api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: [
    { id_externo: `empIntA-${sufixo}`, nome: "Empresa Integração A" },
    { id_externo: `empIntB-${sufixo}`, nome: "Empresa Integração B" },
  ] });
  assert.equal(emp.status, 200, JSON.stringify(emp.corpo));
  s.a = await login(`cliIntA-${sufixo}`, "cliente", `empIntA-${sufixo}`);
  s.b = await login(`cliIntB-${sufixo}`, "cliente", `empIntB-${sufixo}`);
  const cats = await api("GET", "/categorias", TOKEN_CONTA);
  s.categoria = cats.corpo.dados.find((c) => c.ativa !== false).id;
  const abrir = async (quem, assunto) => {
    const r = await api("POST", "/tickets", quem.token_sessao, { categoria_id: s.categoria, assunto, descricao: "Chamado de teste da integração com a plataforma." });
    assert.equal(r.status, 201, JSON.stringify(r.corpo));
    return r.corpo;
  };
  s.ta = await abrir(s.a, `Integração A ${sufixo}`);
  s.tb = await abrir(s.b, `Integração B ${sufixo}`);
});

test("abertura devolve id e número para a plataforma guardar", () => {
  assert.match(s.ta.id, /^[0-9a-f-]{36}$/);
  assert.equal(typeof s.ta.numero, "number");
});

test("plataforma acha o chamado pelo número (com e sem #)", async () => {
  for (const n of [String(s.ta.numero), `#${s.ta.numero}`]) {
    const r = await api("GET", `/tickets?numero=${encodeURIComponent(n)}`, TOKEN_CONTA);
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    assert.equal(r.corpo.total, 1);
    assert.equal(r.corpo.dados[0].id, s.ta.id);
  }
});

test("cada chamado traz o id_externo do cliente e da empresa", async () => {
  const r = await api("GET", `/tickets?numero=${s.ta.numero}`, TOKEN_CONTA);
  const t = r.corpo.dados[0];
  assert.equal(t.aberto_por.id_externo, `cliIntA-${sufixo}`);
  assert.equal(t.empresa_cliente.id_externo, `empIntA-${sufixo}`);
  const det = await api("GET", `/tickets/${s.ta.id}`, TOKEN_CONTA);
  assert.equal(det.corpo.aberto_por.id_externo, `cliIntA-${sufixo}`);
});

test("plataforma acha pelos códigos dela: cliente e empresa", async () => {
  const porCliente = await api("GET", `/tickets?cliente_id_externo=cliIntA-${sufixo}`, TOKEN_CONTA);
  assert.deepEqual(porCliente.corpo.dados.map((t) => t.id), [s.ta.id]);
  const porEmpresa = await api("GET", `/tickets?empresa_id_externo=empIntB-${sufixo}`, TOKEN_CONTA);
  assert.deepEqual(porEmpresa.corpo.dados.map((t) => t.id), [s.tb.id]);
  const ninguem = await api("GET", `/tickets?cliente_id_externo=nao-existe-${sufixo}`, TOKEN_CONTA);
  assert.equal(ninguem.corpo.total, 0);
});

test("número inválido é recusado com o campo certo", async () => {
  const r = await api("GET", "/tickets?numero=abc", TOKEN_CONTA);
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro.campo, "numero");
});

test("cliente só acha os chamados da empresa dele, mesmo buscando pelo número de outra", async () => {
  const r = await api("GET", `/tickets?numero=${s.tb.numero}`, s.a.token_sessao);
  assert.equal(r.status, 200);
  assert.equal(r.corpo.total, 0);
  const meu = await api("GET", `/tickets?numero=${s.ta.numero}`, s.a.token_sessao);
  assert.equal(meu.corpo.total, 1);
});
