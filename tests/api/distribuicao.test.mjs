// Distribuição automática de chamados (Administração › Distribuição) e visibilidade do atendente.
// Usa uma fila e uma categoria só deste teste, para não mexer nos outros chamados da conta.
// Requer o Supabase local com as functions servidas. Rodar: npm run test:api
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { api, aquecer, login, sufixo, TOKEN_CONTA } from "./_comum.mjs";

const s = {};

async function config(cfg) {
  const r = await api("PUT", "/admin/distribuicao", TOKEN_CONTA, cfg);
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  return r.corpo;
}

async function abrir(assunto = "Chamado para distribuir") {
  const r = await api("POST", "/tickets", s.cliente.token_sessao, { categoria_id: s.categoria, assunto, descricao: "Teste da distribuição automática." });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return r.corpo;
}

async function status(pessoa, valor) {
  const r = await api("PUT", "/me/status", pessoa.token_sessao, { status: valor, ...(valor === "pausa" ? { motivo: "Almoço" } : {}) });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
}

before(async () => {
  await aquecer();
  s.configOriginal = (await api("GET", "/admin/distribuicao", TOKEN_CONTA)).corpo.config;
  const fila = await api("POST", "/filas", TOKEN_CONTA, { nome: `Distribuição ${sufixo}`, nivel: "N1", ativa: true });
  assert.equal(fila.status, 201, JSON.stringify(fila.corpo));
  s.fila = fila.corpo.id;
  const cat = await api("POST", "/categorias", TOKEN_CONTA, { nome: `Distribuição ${sufixo}`, nivel_padrao: "N1", fila_padrao_id: s.fila, ativa: true });
  assert.equal(cat.status, 201, JSON.stringify(cat.corpo));
  s.categoria = cat.corpo.id;
  const emp = await api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: [{ id_externo: `empDist-${sufixo}`, nome: "Empresa Distribuição" }] });
  assert.equal(emp.status, 200, JSON.stringify(emp.corpo));
  s.cliente = await login(`cliDist-${sufixo}`, "cliente", `empDist-${sufixo}`);
  // Nomes em ordem alfabética: no rodízio, quem nunca recebeu é escolhido pela ordem do nome.
  for (const k of ["a", "b", "c"]) {
    s[k] = await login(`dist${k}-${sufixo}`, "atendente");
    const m = await api("POST", `/filas/${s.fila}/membros`, TOKEN_CONTA, { usuario_id: s[k].usuario.id });
    assert.equal(m.status, 201, JSON.stringify(m.corpo));
    await status(s[k], "offline");
  }
});

after(async () => {
  // A configuração é da conta: volta como estava para não afetar os outros testes.
  if (s.configOriginal) await api("PUT", "/admin/distribuicao", TOKEN_CONTA, s.configOriginal);
  for (const k of ["a", "b", "c"]) if (s[k]) await api("PUT", "/me/status", s[k].token_sessao, { status: "offline" });
  // Categoria e fila do teste saem de uso (senão viram a "primeira categoria Básico" dos outros testes).
  if (s.categoria) await api("PATCH", `/categorias/${s.categoria}`, TOKEN_CONTA, { ativa: false });
  if (s.fila) await api("PATCH", `/filas/${s.fila}`, TOKEN_CONTA, { ativa: false });
});

test("configuração: recusa modo e limite inválidos com o campo certo", async () => {
  const modo = await api("PUT", "/admin/distribuicao", TOKEN_CONTA, { modo: "sorteio" });
  assert.equal(modo.status, 400);
  assert.equal(modo.corpo.erro.campo, "modo");
  const limite = await api("PUT", "/admin/distribuicao", TOKEN_CONTA, { limite_por_atendente: -2 });
  assert.equal(limite.status, 400);
  assert.equal(limite.corpo.erro.campo, "limite_por_atendente");
});

test("atendente não vê nem muda a distribuição (403)", async () => {
  assert.equal((await api("GET", "/admin/distribuicao", s.a.token_sessao)).status, 403);
  assert.equal((await api("PUT", "/admin/distribuicao", s.a.token_sessao, { modo: "rodizio" })).status, 403);
  assert.equal((await api("POST", "/admin/distribuicao/executar", s.a.token_sessao, {})).status, 403);
});

test("desativada: o chamado nasce sem responsável e Distribuir agora avisa que está desligada", async () => {
  await config({ modo: "desativada", somente_online: false, limite_por_atendente: 0 });
  const t = await abrir();
  assert.equal(t.responsavel, null);
  const r = await api("POST", "/admin/distribuicao/executar", TOKEN_CONTA, { fila_id: s.fila });
  assert.equal(r.status, 409);
  s.pendente = t.id;
});

test("rodízio: cada chamado novo vai para a próxima pessoa da fila", async () => {
  await config({ modo: "rodizio" });
  // O pendente do teste anterior é distribuído primeiro (Distribuir agora, só desta fila).
  const r = await api("POST", "/admin/distribuicao/executar", TOKEN_CONTA, { fila_id: s.fila });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.distribuidos, 1);
  const primeiro = (await api("GET", `/tickets/${s.pendente}`, TOKEN_CONTA)).corpo.responsavel.id;
  assert.equal(primeiro, s.a.usuario.id);
  const t2 = await abrir();
  const t3 = await abrir();
  assert.equal(t2.responsavel.id, s.b.usuario.id);
  assert.equal(t3.responsavel.id, s.c.usuario.id);
  const t4 = await abrir();
  assert.equal(t4.responsavel.id, s.a.usuario.id, "depois do último, volta para o primeiro");
  s.doB = t2.id;
  s.doC = t3.id;
});

test("o histórico registra a atribuição automática, sem autor (sistema)", async () => {
  const t = (await api("GET", `/tickets/${s.doB}`, TOKEN_CONTA)).corpo;
  const ev = t.eventos.find((e) => e.tipo === "responsavel");
  assert.equal(ev.para, s.b.usuario.id);
  assert.equal(ev.autor_id, null);
  assert.equal(ev.dados.automatico, true);
});

test("menos ocupado: vai para quem tem menos chamados abertos", async () => {
  // A tem 2, B e C têm 1. Passa o chamado de C para A: A 3, B 1, C 0.
  const p = await api("PATCH", `/tickets/${s.doC}`, TOKEN_CONTA, { responsavel_id: s.a.usuario.id });
  assert.equal(p.status, 200, JSON.stringify(p.corpo));
  await config({ modo: "menos_ocupado" });
  assert.equal((await abrir()).responsavel.id, s.c.usuario.id);
});

test("só online: pula quem está offline ou em pausa; ninguém online = fica na fila", async () => {
  await config({ modo: "menos_ocupado", somente_online: true });
  await status(s.b, "online");
  await status(s.c, "pausa");
  assert.equal((await abrir()).responsavel.id, s.b.usuario.id);
  await status(s.b, "offline");
  const semNinguem = await abrir();
  assert.equal(semNinguem.responsavel, null);
  // Quando alguém fica online, Distribuir agora resolve o que ficou na fila.
  await status(s.c, "online");
  const r = await api("POST", "/admin/distribuicao/executar", TOKEN_CONTA, { fila_id: s.fila });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.distribuidos, 1);
  assert.equal((await api("GET", `/tickets/${semNinguem.id}`, TOKEN_CONTA)).corpo.responsavel.id, s.c.usuario.id);
});

test("limite por atendente: quem já está no limite não recebe", async () => {
  await config({ modo: "rodizio", somente_online: false, limite_por_atendente: 2 });
  // A tem 3, B tem 2, C tem 2: todos no limite.
  assert.equal((await abrir()).responsavel, null);
  await config({ limite_por_atendente: 0 });
});

test("painel mostra, por fila, quem pode receber e quem é o próximo", async () => {
  const r = await api("GET", "/admin/distribuicao", TOKEN_CONTA);
  assert.equal(r.status, 200);
  const f = r.corpo.filas.find((x) => x.id === s.fila);
  assert.equal(f.membros.length, 3);
  assert.ok(f.membros.every((m) => typeof m.abertos === "number" && typeof m.pode_receber === "boolean"));
  assert.ok(f.proximo, "com o rodízio ligado e sem limite, alguém é o próximo");
  assert.ok(f.sem_responsavel >= 1);
});

test("atendente vê os dele e os sem responsável das filas dele, não os de outro atendente", async () => {
  const lista = await api("GET", `/tickets?fila_id=${s.fila}&por_pagina=100`, s.a.token_sessao);
  assert.equal(lista.status, 200);
  assert.ok(lista.corpo.dados.length > 0);
  for (const t of lista.corpo.dados) assert.ok(t.responsavel === null || t.responsavel.id === s.a.usuario.id, `#${t.numero} é de outra pessoa`);
  assert.equal((await api("GET", `/tickets/${s.doB}`, s.a.token_sessao)).status, 404);
});

test("filtro atribuicao: sem_responsavel e com_responsavel", async () => {
  const sem = await api("GET", `/tickets?fila_id=${s.fila}&atribuicao=sem_responsavel`, TOKEN_CONTA);
  assert.ok(sem.corpo.dados.length >= 1 && sem.corpo.dados.every((t) => t.responsavel === null));
  const com = await api("GET", `/tickets?fila_id=${s.fila}&atribuicao=com_responsavel`, TOKEN_CONTA);
  assert.ok(com.corpo.dados.length >= 1 && com.corpo.dados.every((t) => t.responsavel !== null));
  assert.equal((await api("GET", "/tickets?atribuicao=qualquer", TOKEN_CONTA)).status, 400);
});

test("aba Cliente do chamado: dados do cliente e da empresa para o time; cliente não acessa", async () => {
  const t = await abrir("Chamado para ver a aba Cliente");
  const r = await api("GET", `/tickets/${t.id}/cliente`, TOKEN_CONTA);
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.cliente.id, s.cliente.usuario.id);
  assert.equal(r.corpo.empresa.nome, "Empresa Distribuição");
  assert.ok(Array.isArray(r.corpo.empresa.produtos));
  assert.ok(r.corpo.resumo.chamados >= 2, "conta os chamados da pessoa");
  assert.ok(r.corpo.chamados.every((x) => x.id !== t.id), "não repete o chamado aberto");
  assert.equal((await api("GET", `/tickets/${t.id}/cliente`, s.cliente.token_sessao)).status, 403);
  assert.equal((await api("GET", "/tickets/00000000-0000-0000-0000-000000000000/cliente", TOKEN_CONTA)).status, 404);
});
