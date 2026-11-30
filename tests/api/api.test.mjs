// Testes de integração da API (escopo seção 15: casos 10–14, 17 e 18, mais o fluxo completo).
// Requer o Supabase local com as functions servidas: npm run db:start && npm run functions:serve
// Rodar: npm run test:api
// Os tokens e segredos abaixo são os valores de TESTE do supabase/seed.sql (só ambiente local).
import { before, test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

const BASE = process.env.API_URL ?? "http://127.0.0.1:54321/functions/v1/api/v1";
const TOKEN_CONTA = "tk_local_teste_grupo_silva";
const TOKEN_OUTRA_CONTA = "tk_local_teste_outra_conta_0123456789abcdef";
const SEGREDO_SSO = "sso_local_teste_grupo_silva_0123456789abcdef";
const sufixo = crypto.randomUUID().slice(0, 8);

const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
function jwtSso(claims) {
  const corpo = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    iss: "grupo-silva", exp: Math.floor(Date.now() / 1000) + 300, ...claims,
  })}`;
  return `${corpo}.${crypto.createHmac("sha256", SEGREDO_SSO).update(corpo).digest("base64url")}`;
}

async function api(metodo, caminho, token, corpo) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let body;
  if (corpo instanceof FormData) body = corpo;
  else if (corpo !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(corpo);
  }
  const r = await fetch(`${BASE}${caminho}`, { method: metodo, headers, body });
  const texto = await r.text();
  return { status: r.status, corpo: texto ? JSON.parse(texto) : null };
}

async function login(idExterno, perfil, empresa) {
  const r = await api("POST", "/auth/sso", null, {
    token: jwtSso({ sub: idExterno, nome: `Teste ${idExterno}`, email: `${idExterno}@exemplo.com`, perfil,
      ...(empresa ? { empresa_id_externo: empresa } : {}) }),
  });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  return r.corpo;
}

const s = {}; // estado compartilhado

before(async () => {
  // Aquece a função (a primeira chamada após um tempo parada é mais lenta).
  for (let i = 0; i < 20; i++) {
    try {
      if ((await fetch(`${BASE}/me`, { headers: { Authorization: `Bearer ${TOKEN_CONTA}` } })).ok) break;
    } catch { /* ainda subindo */ }
    await new Promise((r) => setTimeout(r, 1000));
  }

  const empresas = await api("POST", "/empresas-clientes", TOKEN_CONTA, {
    dados: [{ id_externo: `empA-${sufixo}`, nome: "Empresa A" }, { id_externo: `empB-${sufixo}`, nome: "Empresa B" }],
  });
  assert.equal(empresas.status, 200, JSON.stringify(empresas.corpo));
  s.empresaA = empresas.corpo.dados[0].id;

  s.clienteA = await login(`cliA-${sufixo}`, "cliente", `empA-${sufixo}`);
  s.clienteB = await login(`cliB-${sufixo}`, "cliente", `empB-${sufixo}`);
  s.atendente = await login(`ate-${sufixo}`, "atendente");
  s.gestor = await login(`ges-${sufixo}`, "gestor");

  const filas = await api("GET", "/filas", TOKEN_CONTA);
  s.filaN1 = filas.corpo.dados.find((f) => f.nivel === "N1").id;
  const membro = await api("POST", `/filas/${s.filaN1}/membros`, TOKEN_CONTA, { usuario_id: s.atendente.usuario.id });
  assert.equal(membro.status, 201, JSON.stringify(membro.corpo));

  const cats = await api("GET", "/categorias", s.clienteA.token_sessao);
  s.categoriaN1 = cats.corpo.dados.find((c) => c.nivel_padrao === "N1").id;
});

const abrir = (token, extra = {}) =>
  api("POST", "/tickets", token, {
    categoria_id: s.categoriaN1, assunto: "Não consigo ver o relatório", descricao: "Desde ontem o relatório semanal não aparece.",
    ...extra,
  });

test("17: abertura pela tela e pela API dá o mesmo resultado", async () => {
  const tela = await abrir(s.clienteA.token_sessao);
  const viaApi = await abrir(TOKEN_CONTA, { empresa_cliente_id: s.empresaA });
  assert.equal(tela.status, 201, JSON.stringify(tela.corpo));
  assert.equal(viaApi.status, 201, JSON.stringify(viaApi.corpo));
  for (const r of [tela, viaApi]) {
    assert.equal(r.corpo.status, "novo");
    assert.equal(r.corpo.nivel, "N1");
    assert.equal(r.corpo.fila.id, s.filaN1);
    assert.ok(r.corpo.sla_vence_em);
    assert.ok(r.corpo.numero > 0);
  }
  assert.equal(viaApi.corpo.numero, tela.corpo.numero + 1);
  s.ticket = tela.corpo.id;
});

test("10: cliente da empresa B não vê chamado da empresa A (404)", async () => {
  assert.equal((await api("GET", `/tickets/${s.ticket}`, s.clienteB.token_sessao)).status, 404);
  const lista = await api("GET", "/tickets", s.clienteB.token_sessao);
  assert.ok(!lista.corpo.dados.some((t) => t.id === s.ticket));
});

test("11: token da conta X pedindo chamado da conta Y (404)", async () => {
  assert.equal((await api("GET", `/tickets/${s.ticket}`, TOKEN_OUTRA_CONTA)).status, 404);
});

test("12: nota interna não aparece para o cliente", async () => {
  const nota = await api("POST", `/tickets/${s.ticket}/mensagens`, s.atendente.token_sessao,
    { tipo: "nota_interna", corpo: "Verificar logs do relatório." });
  assert.equal(nota.status, 201, JSON.stringify(nota.corpo));
  const visaoCliente = await api("GET", `/tickets/${s.ticket}`, s.clienteA.token_sessao);
  assert.ok(!visaoCliente.corpo.mensagens.some((m) => m.tipo === "nota_interna"));
  assert.equal(visaoCliente.corpo.eventos, undefined);
  const visaoTime = await api("GET", `/tickets/${s.ticket}`, s.atendente.token_sessao);
  assert.ok(visaoTime.corpo.mensagens.some((m) => m.tipo === "nota_interna"));
  const tentativa = await api("POST", `/tickets/${s.ticket}/mensagens`, s.clienteA.token_sessao,
    { tipo: "nota_interna", corpo: "x" });
  assert.equal(tentativa.status, 403);
});

test("13: cliente tentando Novo → Fechado (409)", async () => {
  const r = await api("PATCH", `/tickets/${s.ticket}`, s.clienteA.token_sessao, { status: "fechado" });
  assert.equal(r.status, 409);
  assert.equal(r.corpo.erro.codigo, "transicao_invalida");
  assert.equal((await api("POST", `/tickets/${s.ticket}/confirmar`, s.clienteA.token_sessao)).status, 409);
  assert.equal((await api("POST", `/tickets/${s.ticket}/resolver`, s.atendente.token_sessao, { mensagem: "x" })).status, 409);
});

test("14: mensagem com chave sk-ant gera aviso e é mascarada", async () => {
  const r = await api("POST", `/tickets/${s.ticket}/mensagens`, s.clienteA.token_sessao,
    { corpo: "A chave da IA é sk-ant-api03-AbCdEf1234567890xyz" });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.equal(r.corpo.aviso, "Não envie senhas ou chaves por aqui.");
  const d = await api("GET", `/tickets/${s.ticket}`, s.atendente.token_sessao);
  const m = d.corpo.mensagens.find((x) => x.id === r.corpo.mensagem.id);
  assert.match(m.corpo, /sk-ant-\*\*\*\*/);
  assert.doesNotMatch(m.corpo, /AbCdEf1234567890xyz/);
  assert.equal(m.corpo_mascarado, true);
});

test("18: anexo acima do limite (413) e anexo válido com URL assinada", async () => {
  assert.equal((await api("PUT", "/configuracoes", s.gestor.token_sessao, { tamanho_max_anexo_mb: 1 })).status, 200);
  try {
    const grande = new FormData();
    grande.append("arquivo", new Blob([Buffer.alloc(1.5 * 1024 * 1024)], { type: "image/png" }), "grande.png");
    const r = await api("POST", `/tickets/${s.ticket}/anexos`, s.clienteA.token_sessao, grande);
    assert.equal(r.status, 413, JSON.stringify(r.corpo));
  } finally {
    await api("PUT", "/configuracoes", s.gestor.token_sessao, { tamanho_max_anexo_mb: 20 });
  }

  const exe = new FormData();
  exe.append("arquivo", new Blob(["MZ"], { type: "application/octet-stream" }), "virus.exe");
  assert.equal((await api("POST", `/tickets/${s.ticket}/anexos`, s.clienteA.token_sessao, exe)).status, 400);

  const pequeno = new FormData();
  pequeno.append("arquivo", new Blob(["conteudo de teste"], { type: "text/plain" }), "log.txt");
  const up = await api("POST", `/tickets/${s.ticket}/anexos`, s.clienteA.token_sessao, pequeno);
  assert.equal(up.status, 201, JSON.stringify(up.corpo));
  const anexoId = up.corpo.dados[0].id;
  const msg = await api("POST", `/tickets/${s.ticket}/mensagens`, s.clienteA.token_sessao,
    { corpo: "Segue o log.", anexo_ids: [anexoId] });
  assert.equal(msg.status, 201, JSON.stringify(msg.corpo));

  const link = await api("GET", `/anexos/${anexoId}`, s.atendente.token_sessao);
  assert.equal(link.status, 200, JSON.stringify(link.corpo));
  const arquivo = await fetch(link.corpo.url);
  assert.equal(arquivo.status, 200);
  assert.equal(await arquivo.text(), "conteudo de teste");
  assert.equal((await api("GET", `/anexos/${anexoId}`, s.clienteB.token_sessao)).status, 404);
});

test("fluxo: assumir, aguardar cliente, resposta, escalar, resolver, reabrir e confirmar", async () => {
  const at = s.atendente.token_sessao, cli = s.clienteA.token_sessao, ges = s.gestor.token_sessao;
  const t = (await abrir(cli)).corpo.id;

  let r = await api("POST", `/tickets/${t}/assumir`, at);
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.status, "em_atendimento");
  assert.equal(r.corpo.responsavel.id, s.atendente.usuario.id);

  r = await api("POST", `/tickets/${t}/mensagens`, at, { corpo: "Pode me mandar um print?", aguardar_cliente: true });
  assert.equal(r.corpo.status_ticket, "aguardando_cliente");
  assert.equal((await api("GET", `/tickets/${t}`, at)).corpo.sla.pausado, true);

  r = await api("POST", `/tickets/${t}/mensagens`, cli, { corpo: "Segue o print." });
  assert.equal(r.corpo.status_ticket, "em_atendimento");
  assert.equal((await api("GET", `/tickets/${t}`, at)).corpo.sla.pausado, false);

  assert.equal((await api("POST", `/tickets/${t}/escalar`, at, { nivel: "N2" })).status, 400); // sem motivo
  r = await api("POST", `/tickets/${t}/escalar`, at, { nivel: "N2", motivo: "Problema na integração" });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.nivel, "N2");
  assert.equal(r.corpo.responsavel, null);
  // O atendente N1 não é da fila N2 nem responsável: deixa de ver o chamado.
  assert.equal((await api("GET", `/tickets/${t}`, at)).status, 404);

  assert.equal((await api("POST", `/tickets/${t}/assumir`, ges)).status, 200);
  r = await api("POST", `/tickets/${t}/resolver`, ges, { mensagem: "Integração reconectada." });
  assert.equal(r.corpo.status, "resolvido");

  r = await api("POST", `/tickets/${t}/reabrir`, cli, { motivo: "Voltou a desconectar." });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.status, "em_atendimento");
  assert.equal(r.corpo.reaberto_qtd, 1);

  await api("POST", `/tickets/${t}/resolver`, ges, { mensagem: "Corrigido em definitivo." });
  r = await api("POST", `/tickets/${t}/confirmar`, cli);
  assert.equal(r.corpo.status, "fechado");
  assert.equal(r.corpo.motivo_fechamento, "confirmado_pelo_cliente");

  assert.equal((await api("POST", `/tickets/${t}/mensagens`, cli, { corpo: "oi" })).status, 409);

  const eventos = (await api("GET", `/tickets/${t}`, ges)).corpo.eventos.map((e) => e.tipo);
  for (const tipo of ["criado", "responsavel", "status", "nivel", "sla_recalculado", "reaberto", "mensagem"]) {
    assert.ok(eventos.includes(tipo), `evento ${tipo} ausente`);
  }

  const notif = await api("GET", "/notificacoes?lida=false", cli);
  const tipos = notif.corpo.dados.filter((n) => n.ticket_id === t).map((n) => n.tipo);
  for (const tipo of ["chamado_aberto", "aguardando_cliente", "resolvido"]) assert.ok(tipos.includes(tipo), `notificação ${tipo}`);
  const lida = await api("POST", `/notificacoes/${notif.corpo.dados[0].id}/lida`, cli);
  assert.equal(lida.corpo.lida, true);
});

test("permissões e autenticação", async () => {
  assert.equal((await api("GET", "/tickets")).status, 401);
  assert.equal((await api("GET", "/tickets", null).then(() => api("GET", "/tickets", "token-invalido"))).status, 401);
  assert.equal((await api("GET", "/configuracoes", s.clienteA.token_sessao)).status, 403);
  assert.equal((await api("POST", "/filas", s.atendente.token_sessao, { nome: "X", nivel: "N1" })).status, 403);
  assert.equal((await api("POST", "/empresas-clientes", s.gestor.token_sessao, { id_externo: "x", nome: "x" })).status, 403);
  const sso = await api("POST", "/auth/sso", null, { token: jwtSso({ sub: "x", nome: "x", email: "x@x.com", perfil: "gestor" }).slice(0, -2) + "xx" });
  assert.equal(sso.status, 401);
  assert.equal((await api("GET", "/tickets/nao-e-uuid", s.gestor.token_sessao)).status, 404);
});

test("e-mails: rota interna exige o segredo e entrega no Mailpit", async () => {
  const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
  const SEGREDO_CRON = "cron_local_teste_0123456789abcdef0123"; // valor de TESTE do seed.sql

  const negado = await fetch(`${BASE}/interno/emails`, { method: "POST", headers: { "X-Tickets-Cron": "errado" } });
  assert.equal(negado.status, 401);

  const semId = await api("PUT", "/configuracoes", s.gestor.token_sessao, { url_chamado_modelo: "https://app.exemplo.com/x" });
  assert.equal(semId.status, 400);
  const link = await api("PUT", "/configuracoes", s.gestor.token_sessao,
    { url_chamado_modelo: "http://localhost:3000/suporte/chamados/{id}" });
  assert.equal(link.status, 200, JSON.stringify(link.corpo));
  assert.equal(link.corpo.url_chamado_modelo, "http://localhost:3000/suporte/chamados/{id}");

  const t = await abrir(s.clienteA.token_sessao, { assunto: `Teste de e-mail ${sufixo}` });
  assert.equal(t.status, 201);
  const r = await fetch(`${BASE}/interno/emails`, { method: "POST", headers: { "X-Tickets-Cron": SEGREDO_CRON } });
  const resultado = await r.json();
  assert.equal(r.status, 200, JSON.stringify(resultado));
  assert.equal(resultado.falhas, 0);

  const busca = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`subject:"${sufixo}"`)}`);
  const mensagens = (await busca.json()).messages;
  const doCliente = mensagens.find((m) => m.To.some((x) => x.Address === `cliA-${sufixo}@exemplo.com`));
  assert.ok(doCliente, "e-mail de confirmação de abertura não chegou ao cliente");
  assert.match(doCliente.Subject, new RegExp(`Chamado #${t.corpo.numero} aberto`));
});

test("LGPD: exportar e anonimizar usuário", async () => {
  const outro = await login(`lgpd-${sufixo}`, "cliente", `empA-${sufixo}`);
  await abrir(outro.token_sessao, { assunto: `Chamado LGPD ${sufixo}` });
  const id = outro.usuario.id;

  assert.equal((await api("GET", `/usuarios/${id}/exportacao`, s.atendente.token_sessao)).status, 403);
  const exp = await api("GET", `/usuarios/${id}/exportacao`, s.gestor.token_sessao);
  assert.equal(exp.status, 200, JSON.stringify(exp.corpo));
  assert.equal(exp.corpo.usuario.email, `lgpd-${sufixo}@exemplo.com`);
  assert.equal(exp.corpo.chamados_abertos.length, 1);
  assert.ok(exp.corpo.emails.length >= 1, "e-mail de abertura deveria constar na exportação");

  const anon = await api("POST", `/usuarios/${id}/anonimizar`, s.gestor.token_sessao);
  assert.equal(anon.status, 200, JSON.stringify(anon.corpo));
  assert.equal(anon.corpo.ativo, false);
  const depois = await api("GET", `/usuarios/${id}/exportacao`, s.gestor.token_sessao);
  assert.doesNotMatch(JSON.stringify(depois.corpo), new RegExp(`lgpd-${sufixo}`));
  // Sessão do usuário anonimizado deixa de valer.
  assert.equal((await api("GET", "/me", outro.token_sessao)).status, 401);
  assert.equal((await api("POST", `/usuarios/${id}/anonimizar`, s.gestor.token_sessao)).status, 409);
});

test("saúde: banco e job de SLA", async () => {
  const r = await fetch(`${BASE}/saude`);
  const corpo = await r.json();
  assert.ok([200, 503].includes(r.status));
  assert.equal(corpo.banco, true);
  assert.ok("job_sla" in corpo && "emails" in corpo);
  if (corpo.job_sla.ultima_execucao) assert.equal(r.status, corpo.job_sla.ok ? 200 : 503);
});

test("lista do atendente: só filas dele, ordenada pelo vencimento", async () => {
  const r = await api("GET", "/tickets?status=novo&ordenar=sla_vence_em", s.atendente.token_sessao);
  assert.equal(r.status, 200);
  assert.ok(r.corpo.dados.every((t) => t.fila.id === s.filaN1 || t.responsavel?.id === s.atendente.usuario.id));
  const datas = r.corpo.dados.map((t) => Date.parse(t.sla.vence_em));
  assert.deepEqual(datas, [...datas].sort((a, b) => a - b));
  assert.equal((await api("GET", "/tickets?ordenar=assunto;drop", s.gestor.token_sessao)).status, 400);
});
