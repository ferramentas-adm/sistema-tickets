// CNPJ pedido ao cliente no aceite do convite (decisão 0025). Precisa da migration 20261223000100_cnpj_no_aceite.sql.
// Roda com as mesmas variáveis do login (ver _plataforma.mjs), com a API em CNPJ_PROVEDOR=falso e TICKETS_PROXY_CONFIAVEL=1.
// No provedor falso, a raiz "97" imita a Receita fora do ar e a "99" volta BAIXADA.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { api, aquecer, login, sufixo, TOKEN_CONTA } from "./_comum.mjs";
import { apiDeOutroIp, cnpj, comPlataforma, R, SENHA, tokenDoLink } from "./_plataforma.mjs";

const pular = { skip: !comPlataforma && "sem Supabase ou sem TESTE_DB_URL" };
const email = (x) => `aceite-${x}-${sufixo}@exemplo.com`.toLowerCase();
const consultar = (token) => apiDeOutroIp("POST", "/auth/convite/consultar", { token });
const aceitar = (token, extra = {}) => apiDeOutroIp("POST", "/auth/convite/aceitar",
  { token, criar_conta: true, nome: "Caio Cliente", senha: SENHA, aceite_termos: true, ...extra });
/** Raiz de 6 caracteres que nunca cai em 97, 98 ou 99 (casos especiais do provedor falso). */
const RAIZ = `A${R.slice(0, 5)}`;
const g = {};

async function convidar(quem, extra = {}) {
  const r = await api("POST", "/convites-clientes", g.operador, { email: email(quem), ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return { ...r.corpo, token: tokenDoLink(r.corpo.link) };
}
const empresas = async () => (await api("GET", "/convites-clientes", g.operador)).corpo.empresas;
const doCnpj = async (n) => (await empresas()).filter((e) => e.cnpj === n);
const avisos = async (tipo) => (await api("GET", "/notificacoes?lida=false&por_pagina=50", g.operador)).corpo.dados.filter((n) => n.tipo === tipo);

before(async () => {
  if (!comPlataforma) return;
  await aquecer();
  g.operador = (await login(`op-aceite-${sufixo}`, "operador")).token_sessao;
});

test("convite só com e-mail: o link pede o CNPJ, e o aceite cria a empresa com a razão social", pular, async () => {
  const n = cnpj(`${RAIZ}01` + "0001");
  const v = await convidar("novo");
  assert.equal(v.empresa_cliente_id, null);
  const c = await consultar(v.token);
  assert.deepEqual([c.status, c.corpo.tipo, c.corpo.pede_cnpj, c.corpo.empresa], [200, "cliente", true, null]);

  const sem = await aceitar(v.token);
  assert.deepEqual([sem.status, sem.corpo.erro.campo], [400, "cnpj"]);
  const ruim = await aceitar(v.token, { cnpj: "11222333000100" });
  assert.deepEqual([ruim.status, ruim.corpo.erro.codigo], [400, "cnpj_invalido"]);
  const tel = await aceitar(v.token, { cnpj: n, telefone: "abc" });
  assert.deepEqual([tel.status, tel.corpo.erro.campo], [400, "telefone"]);

  const ok = await aceitar(v.token, { cnpj: n, telefone: "(11) 98888-0000", cargo_na_empresa: "Sócio", empresa_nome: "Nome digitado" });
  assert.equal(ok.status, 200, JSON.stringify(ok.corpo));
  const eu = (await api("GET", "/me", ok.corpo.sessao.token_sessao)).corpo;
  assert.deepEqual([eu.perfil, eu.empresa_cliente.cnpj], ["cliente", n]);
  const [e, ...resto] = await doCnpj(n);
  assert.equal(resto.length, 0);
  assert.equal(e.nome, `EMPRESA EXEMPLO ${RAIZ}01 LTDA`, "a razão social vence o nome digitado");
  const ficha = (await api("GET", `/empresas-clientes/${e.id}`, g.operador)).corpo;
  assert.deepEqual([ficha.cnpj_origem, ficha.situacao_cadastral, ficha.responsavel_nome, ficha.responsavel_email, ficha.responsavel_telefone],
    ["cliente", "ATIVA", "Caio Cliente", email("novo"), "(11) 98888-0000"]);

  const convite = (await api("GET", "/convites-clientes", g.operador)).corpo.convites.find((x) => x.id === v.id);
  assert.deepEqual([convite.situacao, convite.empresa], ["aceito", e.nome], "o convite passa a apontar a empresa criada");
  const aviso = (await avisos("cliente_aceitou_sem_pm")).find((x) => x.empresa_nome === e.nome);
  assert.ok(aviso, "o Operador é avisado para definir a PM");

  // O mesmo link de novo não cria outra empresa.
  const denovo = await aceitar(v.token, { cnpj: cnpj(`${RAIZ}02` + "0001") });
  assert.deepEqual([denovo.status, denovo.corpo.erro.codigo], [400, "convite_invalido"]);
  assert.equal((await doCnpj(cnpj(`${RAIZ}02` + "0001"))).length, 0);
});

test("CNPJ que a conta já tem: não vincula, avisa o Operador uma vez e o convite continua valendo", pular, async () => {
  const n = cnpj(`${RAIZ}03` + "0001");
  const e = await api("POST", "/empresas-clientes/nova", g.operador, { cnpj: n, responsavel_email: "contato@exemplo.com" });
  assert.equal(e.status, 201, JSON.stringify(e.corpo));
  const v = await convidar("repetido");
  for (let i = 0; i < 2; i++) {
    const r = await aceitar(v.token, { cnpj: n });
    assert.deepEqual([r.status, r.corpo.erro.codigo], [409, "cnpj_ja_cadastrado"]);
    assert.equal(r.corpo.erro.mensagem, "Esta empresa já está cadastrada. Peça a quem te convidou um convite pela empresa.");
  }
  assert.equal((await doCnpj(n))[0].clientes, 0, "ninguém entrou na empresa");
  assert.equal((await avisos("cliente_cnpj_repetido")).length, 1);
  const c = await consultar(v.token);
  assert.deepEqual([c.status, c.corpo.tem_login], [200, false], "a recusa não deixa um login criado para trás");
});

test("Receita fora do ar: pede o nome da empresa e o aceite segue sem os dados", pular, async () => {
  const n = cnpj(`97${R}` + "0001");
  const v = await convidar("offline");
  const sem = await aceitar(v.token, { cnpj: n });
  assert.deepEqual([sem.status, sem.corpo.erro.codigo, sem.corpo.erro.campo], [502, "servico_cnpj", "empresa_nome"]);
  const ok = await aceitar(v.token, { cnpj: n, empresa_nome: "Oficina do Caio" });
  assert.equal(ok.status, 200, JSON.stringify(ok.corpo));
  const [e] = await doCnpj(n);
  assert.deepEqual([e.nome, e.razao_social], ["Oficina do Caio", null]);
});

test("conta que bloqueia CNPJ irregular recusa no aceite; sem o bloqueio, entra e o Operador é avisado", pular, async () => {
  const n = cnpj(`99${R}` + "0001");
  const v = await convidar("irregular");
  const ligar = (x) => api("PUT", "/configuracoes", TOKEN_CONTA, { bloquear_cnpj_irregular: x });
  const l = await ligar(true);
  assert.equal(l.status, 200, JSON.stringify(l.corpo));
  const r = await aceitar(v.token, { cnpj: n });
  assert.deepEqual([r.status, r.corpo.erro.codigo], [409, "cnpj_irregular"]);
  assert.equal((await doCnpj(n)).length, 0);
  await ligar(false);
  assert.equal((await aceitar(v.token, { cnpj: n })).status, 200);
  assert.equal((await avisos("cnpj_irregular_cliente")).length, 1);
});

test("convite pela empresa continua como antes: não pede CNPJ e ignora o que vier", pular, async () => {
  const n = cnpj(`${RAIZ}04` + "0001");
  const e = (await api("POST", "/empresas-clientes/nova", g.operador, { cnpj: n, nome: "Pela Empresa", responsavel_email: "contato@exemplo.com" })).corpo;
  const v = await convidar("com-empresa", { empresa_cliente_id: e.id, nome: "Dora" });
  const c = await consultar(v.token);
  assert.deepEqual([c.corpo.pede_cnpj, c.corpo.empresa], [false, "Pela Empresa"]);
  const outro = cnpj(`${RAIZ}05` + "0001");
  assert.equal((await aceitar(v.token, { cnpj: outro })).status, 200);
  assert.equal((await doCnpj(outro)).length, 0);
  assert.equal((await doCnpj(n))[0].clientes, 1);
});

test("convite sem empresa: novo convite revoga o anterior, e dá para revogar pela lista", pular, async () => {
  const a = await convidar("troca"), b = await convidar("troca");
  assert.equal((await consultar(a.token)).corpo.erro.codigo, "convite_invalido");
  assert.equal((await consultar(b.token)).status, 200);
  assert.equal((await api("DELETE", `/convites-clientes/${b.id}`, g.operador)).status, 204);
  assert.equal((await consultar(b.token)).corpo.erro.codigo, "convite_invalido");
});
