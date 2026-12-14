// Correções do pentest de 09/12/2026: escalada por papéis, perfil vindo do SSO,
// rotas de gestor pela permissão, anexos perigosos e fuso da conta.
// Requer o Supabase local com as functions servidas. Rodar: npm run test:api
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { api, aquecer, login, sufixo, TOKEN_CONTA } from "./_comum.mjs";

const s = {};

/** Cria um usuário da equipe com o papel dado e devolve a sessão dele. */
async function membro(apelido, papelId, perfilSso = "gestor") {
  const idExterno = `seg-${apelido}-${sufixo}`;
  const r = await api("POST", "/admin/equipe", TOKEN_CONTA, { nome: `Seg ${apelido}`, email: `${idExterno}@exemplo.com`, id_externo: idExterno, papel_id: papelId });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  const sessao = await login(idExterno, perfilSso);
  return { id: r.corpo.id, token: sessao.token_sessao };
}

before(async () => {
  await aquecer();
  const papeis = (await api("GET", "/admin/papeis", TOKEN_CONTA)).corpo.dados;
  s.admin = papeis.find((p) => p.nome === "Gestor").id; // todas as permissões (não há Administrador)
  s.papelAtendente = papeis.find((p) => p.nome === "Atendente").id;
  const rh = await api("POST", "/admin/papeis", TOKEN_CONTA, { nome: `RH ${sufixo}`, permissoes: ["admin.equipe"] });
  assert.equal(rh.status, 201, JSON.stringify(rh.corpo));
  s.rh = rh.corpo.id;
  s.usuarioRh = await membro("rh", s.rh);
  s.outro = await membro("outro", s.papelAtendente, "atendente");
});

// ---------------------------------------------------------------- crítico: escalada por admin.equipe

test("quem só tem admin.equipe não se dá permissões novas editando o próprio papel", async () => {
  const r = await api("PUT", `/admin/papeis/${s.rh}`, s.usuarioRh.token, { permissoes: ["admin.equipe", "admin.conta"] });
  assert.equal(r.status, 403, JSON.stringify(r.corpo));
  assert.equal((await api("GET", "/admin/conta", s.usuarioRh.token)).status, 403);
});

test("quem só tem admin.equipe não cria papel com permissões que não tem", async () => {
  const r = await api("POST", "/admin/papeis", s.usuarioRh.token, { nome: `Atalho ${sufixo}`, permissoes: ["admin.conta"] });
  assert.equal(r.status, 403, JSON.stringify(r.corpo));
});

test("ninguém troca o próprio papel", async () => {
  const r = await api("PATCH", `/admin/equipe/${s.usuarioRh.id}`, s.usuarioRh.token, { papel_id: s.admin });
  assert.equal(r.status, 403, JSON.stringify(r.corpo));
});

test("quem só tem admin.equipe não dá a outra pessoa um papel com mais permissões que as dele", async () => {
  const r = await api("PATCH", `/admin/equipe/${s.outro.id}`, s.usuarioRh.token, { papel_id: s.admin });
  assert.equal(r.status, 403, JSON.stringify(r.corpo));
});

test("quem só tem admin.equipe não mexe em quem tem mais permissões (ex.: desativar um Gestor)", async () => {
  const chefe = await membro("chefe", s.admin);
  const r = await api("PATCH", `/admin/equipe/${chefe.id}`, s.usuarioRh.token, { ativo: false });
  assert.equal(r.status, 403, JSON.stringify(r.corpo));
});

test("dentro do que tem, admin.equipe continua funcionando: cria papel menor e o atribui", async () => {
  const p = await api("POST", "/admin/papeis", s.usuarioRh.token, { nome: `Leitura ${sufixo}`, permissoes: [] });
  assert.equal(p.status, 201, JSON.stringify(p.corpo));
  const novo = await membro("novo", p.corpo.id, "atendente");
  const r = await api("PATCH", `/admin/equipe/${novo.id}`, s.usuarioRh.token, { papel_id: s.rh });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
});

// ---------------------------------------------------------------- alto: perfil vindo do SSO e da sincronização

test("SSO não troca o perfil de quem já é do time: o papel definido no Ticket vale", async () => {
  const id = `seg-sso-${sufixo}`;
  const r = await api("POST", "/admin/equipe", TOKEN_CONTA, { nome: "Seg SSO", email: `${id}@exemplo.com`, id_externo: id, papel_id: s.papelAtendente });
  assert.equal(r.status, 201);
  const sessao = await login(id, "gestor"); // a plataforma de origem diz "gestor"
  const me = await api("GET", "/me", sessao.token_sessao);
  assert.equal(me.corpo.perfil, "atendente");
  assert.equal((await api("GET", "/admin/conta", sessao.token_sessao)).status, 403);
});

test("sincronização (POST /usuarios) não troca o perfil de quem já é do time", async () => {
  const id = `seg-sync-${sufixo}`;
  await api("POST", "/admin/equipe", TOKEN_CONTA, { nome: "Seg Sync", email: `${id}@exemplo.com`, id_externo: id, papel_id: s.papelAtendente });
  const r = await api("POST", "/usuarios", TOKEN_CONTA, { id_externo: id, nome: "Seg Sync", email: `${id}@exemplo.com`, perfil: "gestor" });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.dados[0].perfil, "atendente");
});

test("quem deixa o time e vira cliente sai das filas", async () => {
  const id = `seg-sai-${sufixo}`;
  const filas = (await api("GET", "/filas", TOKEN_CONTA)).corpo.dados;
  await api("POST", "/admin/equipe", TOKEN_CONTA, { nome: "Seg Sai", email: `${id}@exemplo.com`, id_externo: id, papel_id: s.papelAtendente, filas: [filas[0].id] });
  await api("POST", "/empresas-clientes", TOKEN_CONTA, { id_externo: `seg-emp-${sufixo}`, nome: "Empresa Seg" });
  const virou = await api("POST", "/usuarios", TOKEN_CONTA, { id_externo: id, nome: "Seg Sai", email: `${id}@exemplo.com`, perfil: "cliente", empresa_id_externo: `seg-emp-${sufixo}` });
  assert.equal(virou.corpo.dados[0].perfil, "cliente");
  const membros = (await api("GET", `/filas/${filas[0].id}/membros`, TOKEN_CONTA)).corpo.dados;
  assert.ok(!membros.some((m) => (m.usuario_id ?? m.id) === virou.corpo.dados[0].id && m.ativo !== false), "continua na fila");
});

test("rotas de gestor seguem a permissão do papel, não o perfil", async () => {
  const p = await api("POST", "/admin/papeis", TOKEN_CONTA, { nome: `Estrutura ${sufixo}`, permissoes: ["admin.estrutura"] });
  const u = await membro("estr", p.corpo.id); // perfil vira gestor por ter admin.*
  const fila = { nome: `Fila seg ${sufixo}`, nivel: "N1" };
  assert.equal((await api("POST", "/filas", u.token, fila)).status, 201);
  // Tiram a permissão do papel: o perfil continua "gestor", mas a rota precisa negar.
  await api("PUT", `/admin/papeis/${p.corpo.id}`, TOKEN_CONTA, { permissoes: [] });
  assert.equal((await api("POST", "/filas", u.token, { ...fila, nome: `Outra ${sufixo}` })).status, 403);
  assert.equal((await api("PUT", "/configuracoes", u.token, { dias_reabertura: 7 })).status, 403);
  assert.equal((await api("GET", `/usuarios/${s.outro.id}/exportacao`, u.token)).status, 403);
});

// ---------------------------------------------------------------- alto: anexos

async function chamadoDoCliente() {
  if (s.ticket) return s.ticket;
  await api("POST", "/empresas-clientes", TOKEN_CONTA, { id_externo: `seg-anx-${sufixo}`, nome: "Empresa Anexo" });
  s.cliente = (await login(`seg-cli-${sufixo}`, "cliente", `seg-anx-${sufixo}`)).token_sessao;
  const cat = (await api("GET", "/categorias", s.cliente)).corpo.dados[0].id;
  const t = await api("POST", "/tickets", s.cliente, { categoria_id: cat, assunto: "Teste de anexo", descricao: "Chamado para testar anexos perigosos." });
  assert.equal(t.status, 201, JSON.stringify(t.corpo));
  s.ticket = t.corpo.id;
  return s.ticket;
}
const enviar = (nome, tipo, conteudo) => {
  const form = new FormData();
  form.append("arquivo", new Blob([conteudo], { type: tipo }), nome);
  return form;
};
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

test("anexo SVG é recusado", async () => {
  const t = await chamadoDoCliente();
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script></svg>';
  assert.equal((await api("POST", `/tickets/${t}/anexos`, s.cliente, enviar("x.svg", "image/svg+xml", svg))).status, 400);
  assert.equal((await api("POST", `/tickets/${t}/anexos`, s.cliente, enviar("x.png", "image/svg+xml", svg))).status, 400);
});

test("anexo que diz ser imagem mas não é (HTML disfarçado) é recusado", async () => {
  const t = await chamadoDoCliente();
  const r = await api("POST", `/tickets/${t}/anexos`, s.cliente, enviar("foto.png", "image/png", "<html><script>alert(1)</script></html>"));
  assert.equal(r.status, 400, JSON.stringify(r.corpo));
  assert.equal((await api("POST", `/tickets/${t}/anexos`, s.cliente, enviar("p.html", "text/plain", "<html></html>"))).status, 400);
});

test("imagem de verdade é aceita e o link força o download", async () => {
  const t = await chamadoDoCliente();
  const up = await api("POST", `/tickets/${t}/anexos`, s.cliente, enviar("foto.png", "image/png", PNG));
  assert.equal(up.status, 201, JSON.stringify(up.corpo));
  const link = await api("GET", `/anexos/${up.corpo.dados[0].id}`, s.cliente);
  assert.equal(link.status, 200, JSON.stringify(link.corpo));
  const arquivo = await fetch(link.corpo.url);
  assert.equal(arquivo.status, 200);
  assert.match(arquivo.headers.get("content-disposition") ?? "", /attachment/);
});

// ---------------------------------------------------------------- alto: fuso da conta

test("PUT /admin/conta recusa fuso inválido e a conta continua funcionando", async () => {
  const r = await api("PUT", "/admin/conta", TOKEN_CONTA, { fuso: "Marte/Olimpo" });
  assert.equal(r.status, 400, JSON.stringify(r.corpo));
  assert.equal((await api("GET", "/painel", TOKEN_CONTA)).status, 200);
  assert.equal((await api("PUT", "/admin/conta", TOKEN_CONTA, { fuso: "America/Manaus" })).status, 200);
  assert.equal((await api("PUT", "/admin/conta", TOKEN_CONTA, { fuso: "America/Sao_Paulo" })).status, 200);
});
