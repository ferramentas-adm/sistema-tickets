// Correções do pentest de 09/12/2026: escalada até a gestão, perfil vindo do SSO,
// anexos perigosos e fuso da conta.
// Requer o Supabase local com as functions servidas. Rodar: npm run test:api
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { api, aquecer, jwtSso, login, sufixo, TOKEN_CONTA } from "./_comum.mjs";

const s = {};

before(async () => {
  await aquecer();
  const papeis = (await api("GET", "/admin/papeis", TOKEN_CONTA)).corpo.dados;
  s.papelDono = papeis.find((p) => p.nome === "Dono").id;
  s.papelAtendente = papeis.find((p) => p.nome === "Atendente").id;
  s.operador = await login(`seg-ope-${sufixo}`, "operador");
  s.outro = await login(`seg-outro-${sufixo}`, "atendente");
});

// ---------------------------------------------------------------- crítico: escalada até a gestão

test("Colaborador não chega a nenhuma rota de gestão", async () => {
  const t = s.outro.token_sessao;
  for (const [metodo, caminho, corpo] of [
    ["GET", "/admin/equipe"], ["GET", "/admin/papeis"], ["GET", "/admin/conta"], ["GET", "/admin/log-acessos"], ["GET", "/equipe/convites"],
    ["PUT", `/admin/papeis/${s.papelAtendente}`, { permissoes: ["admin.equipe"] }],
    ["PATCH", `/admin/equipe/${s.outro.usuario.id}`, { papel_id: s.papelDono }],
    ["PATCH", `/admin/equipe/${s.operador.usuario.id}`, { ativo: false }],
    ["POST", "/equipe/transferir-dono", { usuario_id: s.outro.usuario.id }],
    ["POST", "/filas", { nome: `Fila seg ${sufixo}`, nivel: "N1" }],
    ["PUT", "/configuracoes", { dias_reabertura: 7 }],
    ["GET", `/usuarios/${s.operador.usuario.id}/exportacao`],
  ]) {
    const r = await api(metodo, caminho, t, corpo);
    assert.equal(r.status, 403, `${metodo} ${caminho}: ${JSON.stringify(r.corpo)}`);
  }
});

test("o papel de Operador só muda por transferência, até para o token da conta", async () => {
  for (const token of [s.operador.token_sessao, TOKEN_CONTA]) {
    const r = await api("PATCH", `/admin/equipe/${s.outro.usuario.id}`, token, { papel_id: s.papelDono });
    assert.equal(r.status, 409, JSON.stringify(r.corpo));
  }
  const novo = await api("POST", "/admin/equipe", TOKEN_CONTA, { nome: "Seg Dono", email: `seg-dono-${sufixo}@exemplo.com`, papel_id: s.papelDono });
  assert.equal(novo.status, 409, JSON.stringify(novo.corpo));
  const eu = await api("PATCH", `/admin/equipe/${s.operador.usuario.id}`, TOKEN_CONTA, { ativo: false });
  assert.equal(eu.corpo.erro.codigo, "dono_protegido");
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

test("SSO e sincronização com perfil gestor criam Colaborador, nunca Operador", async () => {
  const id = `seg-gestor-${sufixo}`;
  const sessao = await login(id, "gestor");
  const me = (await api("GET", "/me", sessao.token_sessao)).corpo;
  assert.deepEqual([me.perfil, me.papel], ["atendente", "Atendente"]);
  assert.equal((await api("GET", "/admin/conta", sessao.token_sessao)).status, 403);
  const r = await api("POST", "/usuarios", TOKEN_CONTA, { id_externo: `${id}-2`, nome: "Seg Dois", email: `${id}-2@exemplo.com`, perfil: "gestor" });
  assert.equal(r.corpo.dados[0].perfil, "atendente");
});

test("sincronização, SSO e anonimização não tiram o Operador da conta", async () => {
  const id = `seg-ope-${sufixo}`, empresa = `seg-emp-op-${sufixo}`;
  await api("POST", "/empresas-clientes", TOKEN_CONTA, { id_externo: empresa, nome: "Empresa do Operador" });
  const base = { id_externo: id, nome: "Seg Operador", email: `${id}@exemplo.com` };
  const comoCliente = { perfil: "cliente", empresa_id_externo: empresa };
  const tentativas = [
    await api("POST", "/usuarios", TOKEN_CONTA, { ...base, perfil: "gestor", ativo: false }),
    await api("POST", "/usuarios", TOKEN_CONTA, { ...base, ...comoCliente }),
    await api("POST", "/auth/sso", null, { token: jwtSso({ sub: id, nome: base.nome, email: base.email, ...comoCliente }) }),
    await api("POST", `/usuarios/${s.operador.usuario.id}/anonimizar`, s.operador.token_sessao),
  ];
  for (const r of tentativas) {
    assert.equal(r.status, 409, JSON.stringify(r.corpo));
    assert.equal(r.corpo.erro.codigo, "dono_protegido");
  }
  const sync = await api("POST", "/usuarios", TOKEN_CONTA, { ...base, perfil: "atendente" });
  assert.equal(sync.status, 200, "sincronizar nome e e-mail continua valendo");
  assert.equal((await api("GET", "/me", s.operador.token_sessao)).corpo.papel, "Dono");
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
