// Testes de integração da base de conhecimento (FAQ) por produto.
// Requer o servidor Express no ar (npm run dev) ligado a um banco Supabase com o seed.sql aplicado.
// Rodar: npm run test:api
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { api, aquecer, login, sufixo, TOKEN_CONTA } from "./_comum.mjs";

const s = {};
const PA = `prodA-${sufixo}`;
const PB = `prodB-${sufixo}`;

before(async () => {
  await aquecer();
  const imp = await api("POST", "/artigos/importar", TOKEN_CONTA, {
    produtos: [{ id_externo: PA, nome: `Produto A ${sufixo}` }, { id_externo: PB, nome: `Produto B ${sufixo}` }],
    artigos: [
      { codigo: `A1-${sufixo}`, titulo: `Pergunta só do A ${sufixo}`, resposta: "Resposta do produto A.", produtos: [PA], publicado: true },
      { codigo: `B1-${sufixo}`, titulo: `Pergunta só do B ${sufixo}`, resposta: "Resposta do produto B.", produtos: [PB], publicado: true },
      { codigo: `AB-${sufixo}`, titulo: `Pergunta dos dois ${sufixo}`, resposta: "Vale para A e B.", produtos: [PA, PB], publicado: true },
      { codigo: `RA-${sufixo}`, titulo: `Rascunho do A ${sufixo}`, resposta: "A validar: ainda não.", produtos: [PA], publicado: false, a_validar: true },
    ],
  });
  assert.equal(imp.status, 200, JSON.stringify(imp.corpo));
  assert.equal(imp.corpo.importados, 4);

  const emp = await api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: [
    { id_externo: `kA-${sufixo}`, nome: "Empresa só A", produtos: [PA] },
    { id_externo: `kB-${sufixo}`, nome: "Empresa só B", produtos: [PB] },
  ] });
  assert.equal(emp.status, 200, JSON.stringify(emp.corpo));
  assert.deepEqual(emp.corpo.dados[0].produtos, [PA]);
  s.empA = emp.corpo.dados[0].id;
  s.cliA = await login(`kcliA-${sufixo}`, "cliente", `kA-${sufixo}`);
  s.cliB = await login(`kcliB-${sufixo}`, "cliente", `kB-${sufixo}`);
  s.atendente = await login(`kate-${sufixo}`, "atendente");
  s.operador = await login(`kope-${sufixo}`, "operador");
});

const meus = (lista) => lista.filter((a) => a.titulo.endsWith(sufixo)).map((a) => a.titulo.replace(` ${sufixo}`, "")).sort();

test("cliente do produto A vê só artigos publicados do A (e dos dois)", async () => {
  const r = await api("GET", "/artigos", s.cliA.token_sessao);
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.deepEqual(meus(r.corpo.dados), ["Pergunta dos dois", "Pergunta só do A"]);
  assert.equal(r.corpo.dados[0].a_validar, undefined, "cliente não recebe campos internos");
});

test("cliente do produto B vê só os do B (e dos dois)", async () => {
  const r = await api("GET", "/artigos", s.cliB.token_sessao);
  assert.deepEqual(meus(r.corpo.dados), ["Pergunta dos dois", "Pergunta só do B"]);
});

test("cliente não abre artigo de outro produto nem rascunho pelo id (404)", async () => {
  const time = await api("GET", "/artigos", s.operador.token_sessao);
  const soB = time.corpo.dados.find((a) => a.codigo === `B1-${sufixo}`);
  const rasc = time.corpo.dados.find((a) => a.codigo === `RA-${sufixo}`);
  assert.equal((await api("GET", `/artigos/${soB.id}`, s.cliA.token_sessao)).status, 404);
  assert.equal((await api("GET", `/artigos/${rasc.id}`, s.cliA.token_sessao)).status, 404);
  assert.equal((await api("POST", `/artigos/${soB.id}/util`, s.cliA.token_sessao, { util: true })).status, 404);
});

test("time vê tudo, inclusive rascunho, e filtra por produto", async () => {
  const todos = await api("GET", "/artigos", s.atendente.token_sessao);
  assert.equal(meus(todos.corpo.dados).length, 4);
  const prodB = (await api("GET", "/produtos", s.operador.token_sessao)).corpo.dados.find((p) => p.id_externo === PB);
  const r = await api("GET", `/artigos?produto=${prodB.id}`, s.atendente.token_sessao);
  assert.ok(!meus(r.corpo.dados).includes("Pergunta só do A"));
  assert.ok(meus(r.corpo.dados).includes("Pergunta só do B"));
});

test("busca respeita o produto do cliente", async () => {
  const r = await api("GET", `/artigos?busca=${encodeURIComponent("Pergunta " + sufixo)}`, s.cliA.token_sessao);
  assert.deepEqual(meus(r.corpo.dados), ["Pergunta dos dois", "Pergunta só do A"]);
});

test("cliente abre artigo, conta visualização e vota", async () => {
  const lista = await api("GET", "/artigos", s.cliA.token_sessao);
  const a = lista.corpo.dados.find((x) => x.codigo === `A1-${sufixo}`);
  assert.equal((await api("GET", `/artigos/${a.id}`, s.cliA.token_sessao)).status, 200);
  assert.equal((await api("POST", `/artigos/${a.id}/util`, s.cliA.token_sessao, { util: true })).status, 200);
  const time = await api("GET", `/artigos/${a.id}`, s.operador.token_sessao);
  assert.equal(time.corpo.visualizacoes, 1);
  assert.equal(time.corpo.util, 100);
});

test("editar artigo exige artigos.editar; cliente e atendente sem papel não editam", async () => {
  assert.equal((await api("POST", "/artigos", s.cliA.token_sessao, { titulo: "x", resposta: "y" })).status, 403);
  assert.equal((await api("POST", "/artigos", s.atendente.token_sessao, { titulo: "x", resposta: "y" })).status, 403);
  const novo = await api("POST", "/artigos", TOKEN_CONTA, { titulo: `Geral ${sufixo}`, resposta: "Para todos.", publicado: true });
  assert.equal(novo.status, 201, JSON.stringify(novo.corpo));
  assert.deepEqual(novo.corpo.produtos, []);
  // Artigo sem produto (geral) aparece para os clientes dos dois produtos.
  assert.ok(meus((await api("GET", "/artigos", s.cliB.token_sessao)).corpo.dados).includes("Geral"));
  const pub = await api("PATCH", `/artigos/${novo.corpo.id}`, TOKEN_CONTA, { publicado: false });
  assert.equal(pub.status, 200);
  assert.ok(!meus((await api("GET", "/artigos", s.cliB.token_sessao)).corpo.dados).includes("Geral"));
  assert.equal((await api("DELETE", `/artigos/${novo.corpo.id}`, TOKEN_CONTA)).status, 204);
});

test("reimportar atualiza pelo código, sem duplicar", async () => {
  const r = await api("POST", "/artigos/importar", TOKEN_CONTA, {
    artigos: [{ codigo: `A1-${sufixo}`, titulo: `Pergunta só do A ${sufixo}`, resposta: "Resposta revisada.", produtos: [PA], publicado: true }],
  });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const lista = (await api("GET", "/artigos", s.cliA.token_sessao)).corpo.dados.filter((a) => a.codigo === `A1-${sufixo}`);
  assert.equal(lista.length, 1);
  assert.equal(lista[0].resposta, "Resposta revisada.");
});

test("produto desconhecido é recusado; trocar produtos da empresa muda o que o cliente vê", async () => {
  const ruim = await api("POST", "/empresas-clientes", TOKEN_CONTA, { id_externo: `kA-${sufixo}`, nome: "Empresa só A", produtos: ["nao-existe"] });
  assert.equal(ruim.status, 400);
  assert.equal(ruim.corpo.erro?.codigo ?? ruim.corpo.codigo, "produto_nao_encontrado");
  const troca = await api("PUT", `/empresas-clientes/${s.empA}/produtos`, TOKEN_CONTA, { produtos: [PA, PB] });
  assert.equal(troca.status, 200, JSON.stringify(troca.corpo));
  assert.deepEqual(meus((await api("GET", "/artigos", s.cliA.token_sessao)).corpo.dados), ["Pergunta dos dois", "Pergunta só do A", "Pergunta só do B"]);
  const prods = await api("GET", "/produtos", s.cliA.token_sessao);
  assert.deepEqual(prods.corpo.dados.map((p) => p.id_externo).sort(), [PA, PB].sort());
});

test("POST /produtos sem ativo e ordem mantém os valores atuais", async () => {
  const cod = `prodC-${sufixo}`;
  await api("POST", "/produtos", TOKEN_CONTA, { id_externo: cod, nome: "C", ativo: false, ordem: 7 });
  const r = await api("POST", "/produtos", TOKEN_CONTA, { id_externo: cod, nome: "C renomeado" });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.dados[0].nome, "C renomeado");
  assert.equal(r.corpo.dados[0].ativo, false);
  assert.equal(r.corpo.dados[0].ordem, 7);
});
