// Ataques: cada teste tenta invadir o sistema de um jeito. Passar quer dizer que o sistema barrou.
// Roda só no sistema de teste (banco temporário): nunca aponte para a homologação nem para a produção.
import crypto from "node:crypto";
import http from "node:http";
import { readFileSync } from "node:fs";
import { SEGREDO_CRON, SEGREDO_SESSAO, SEGREDO_WEBHOOK, URL_SITE } from "./ambiente.mjs";
import { api, CONTA_ID, darCargos, emailsDe, entrarNaTela, expect, ok, pessoa, soEstaEquipe, sql, test, TOKEN_CONTA } from "./apoio.mjs";
import { SEGREDO_SSO, SEGREDO_SSO_OUTRA_CONTA, SLUG_CONTA, SLUG_OUTRA_CONTA, TOKEN_OUTRA_CONTA } from "../tests/api/_comum.mjs";

const API = `${URL_SITE}/api/v1`;
const UUID_QUALQUER = "11111111-2222-4333-8444-555555555555";
const SEGREDO_NOTA = "SEGREDO-INTERNO-7f3a";
const rodada = crypto.randomUUID().slice(0, 6); // os nomes não se repetem se o arquivo rodar de novo no mesmo banco
const g = {};

const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
/** JWT HS256 com o cabeçalho e o segredo que o atacante quiser. */
function jwt(payload, segredo, cabecalho = { alg: "HS256", typ: "JWT" }) {
  const corpo = `${b64(cabecalho)}.${b64(payload)}`;
  return `${corpo}.${segredo === null ? "" : crypto.createHmac("sha256", segredo).update(corpo).digest("base64url")}`;
}
const daqui = (s) => Math.floor(Date.now() / 1000) + s;
/** Pedido cru: o caminho vai como foi escrito, sem o cliente "arrumar" os ../ */
const cru = (caminho, { metodo = "GET", cabecalhos = {}, corpo } = {}) => new Promise((feito, falhou) => {
  const u = new URL(URL_SITE);
  const r = http.request({ host: u.hostname, port: u.port, path: caminho, method: metodo, headers: cabecalhos }, (res) => {
    const partes = [];
    res.on("data", (p) => partes.push(p)).on("end", () => feito({ status: res.statusCode, cabecalhos: res.headers, texto: Buffer.concat(partes).toString("utf8") }));
  });
  r.on("error", falhou);
  r.end(corpo);
});
/** Todas as rotas da API, lidas do servidor: [método, caminho, pública?]. */
function rotasDaApi() {
  const fonte = readFileSync(new URL("../servidor/index.js", import.meta.url), "utf8");
  const lista = [...fonte.matchAll(/^\s*rota\("([A-Z]+)", [`"]([^`"]+)[`"],[^\n]*?(, true\);)?$/gm)].map((m) => [m[1], m[2], !!m[3]]);
  return lista.filter(([, caminho]) => !caminho.includes("${"));
}
const comIds = (caminho, id = UUID_QUALQUER) => caminho.replace(/:chave/g, "chamados").replace(/:[a-z_]+/g, id);
const arquivo = (nome = "nota.txt", tipo = "text/plain", conteudo = "texto") => {
  const f = new FormData();
  f.append("arquivo", new File([conteudo], nome, { type: tipo }));
  return f;
};
/** Cliente de outra conta do sistema (outra empresa assinante). */
async function pessoaDeOutraConta(id, perfil, empresa) {
  const claims = { iss: SLUG_OUTRA_CONTA, exp: daqui(300), sub: id, nome: `Outra ${id}`, email: `${id}@outra.exemplo.com`, perfil, ...(empresa ? { empresa_id_externo: empresa } : {}) };
  const s = await ok(api("POST", "/auth/sso", null, { token: jwt(claims, SEGREDO_SSO_OUTRA_CONTA) }));
  return { id: s.usuario.id, token: s.token_sessao };
}
const chamado = async (quem, assunto, extra = {}) => ({ ...await ok(api("POST", "/tickets", quem.token, { assunto, descricao: "Descrição do chamado.", ...extra }), 201), assunto });

test.beforeAll(async () => {
  // os ataques fazem milhares de pedidos por minuto: o limite por conta tem teste próprio (tests/api/limite.test.mjs)
  await sql`insert into tickets.configuracoes_conta (conta_id, limite_requisicoes_min) select id, 1000000 from tickets.contas
    on conflict (conta_id) do update set limite_requisicoes_min = excluded.limite_requisicoes_min`;
  await ok(api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: [{ id_externo: "sg-a", nome: "Padaria Alfa" }, { id_externo: "sg-b", nome: "Mercado Beta" }] }));
  g.op = await pessoa("sg-operador", "operador");
  g.enc = await pessoa("sg-encarregado", "atendente");
  g.colab = await pessoa("sg-colaborador", "atendente");
  await soEstaEquipe("sg-");
  await darCargos(g.colab, "Project Manager");
  g.a1 = await pessoa("sg-cliente-a1", "cliente", "sg-a");
  g.a2 = await pessoa("sg-cliente-a2", "cliente", "sg-a");
  g.b = await pessoa("sg-cliente-b", "cliente", "sg-b");
  g.empresaA = (await ok(api("GET", "/me", g.a1.token))).empresa_cliente.id;
  g.empresaB = (await ok(api("GET", "/me", g.b.token))).empresa_cliente.id;
  g.tA1 = await chamado(g.a1, `Chamado do cliente A1 ${rodada}`);
  g.tA2 = await chamado(g.a2, `Chamado do colega A2 ${rodada}`);
  g.tB = await chamado(g.b, `Chamado da empresa B ${rodada}`);
  await ok(api("POST", `/tickets/${g.tA1.id}/assumir`, g.enc.token));
  await ok(api("POST", `/tickets/${g.tA1.id}/mensagens`, g.enc.token, { corpo: "Estamos vendo.", tipo: "publica" }), 201);
  g.nota = await ok(api("POST", `/tickets/${g.tA1.id}/mensagens`, g.enc.token, { corpo: `Nota só da equipe: ${SEGREDO_NOTA}`, tipo: "nota_interna" }), 201);
  // outra conta assinante, com um cliente e um Colaborador
  await ok(api("POST", "/empresas-clientes", TOKEN_OUTRA_CONTA, { dados: [{ id_externo: "sg-x", nome: "Empresa da outra conta" }] }));
  g.x = await pessoaDeOutraConta("sg-cliente-x", "cliente", "sg-x");
  g.xEquipe = await pessoaDeOutraConta("sg-equipe-x", "atendente");
});

// ================================================================ sem login

test.describe("Sem login", () => {
  test("nenhuma rota protegida responde sem token, com token inventado ou com token vazio", async () => {
    const protegidas = rotasDaApi().filter(([, , publica]) => !publica);
    expect(protegidas.length).toBeGreaterThan(150);
    const abertas = [];
    for (const [metodo, caminho] of protegidas) {
      for (const token of [null, "qualquer-coisa", "a.b.c"]) {
        const r = await fetch(`${API}${comIds(caminho)}`, { method: metodo, headers: token ? { Authorization: `Bearer ${token}` } : {} });
        if (r.status !== 401) abertas.push(`${metodo} ${caminho} (${token}) → ${r.status}`);
        await r.arrayBuffer();
      }
    }
    expect(abertas).toEqual([]);
  });

  test("sessão falsificada: sem assinatura, com outro segredo, adulterada ou vencida", async () => {
    const dados = { sub: g.op.id, conta: CONTA_ID, perfil: "atendente", iss: "tickets-api", iat: daqui(-10), exp: daqui(3600) };
    const [cab, corpo, assinatura] = g.a1.token.split(".");
    const adulterado = `${cab}.${b64({ ...JSON.parse(Buffer.from(corpo, "base64url")), sub: g.op.id })}.${assinatura}`;
    const tentativas = {
      "alg none": jwt(dados, null, { alg: "none", typ: "JWT" }),
      "alg None": jwt(dados, null, { alg: "None", typ: "JWT" }),
      "segredo errado": jwt(dados, "outro-segredo-qualquer-0123456789abcdef"),
      "segredo vazio": jwt(dados, ""),
      "segredo do SSO da conta": jwt(dados, SEGREDO_SSO),
      "token da conta como segredo": jwt(dados, TOKEN_CONTA),
      "corpo trocado, assinatura antiga": adulterado,
      "RS256 com chave pública = segredo": jwt(dados, "x", { alg: "RS256", typ: "JWT" }),
    };
    for (const [nome, token] of Object.entries(tentativas))
      expect((await api("GET", "/me", token)).status, nome).toBe(401);
  });

  test("SSO falsificado não entra", async () => {
    const claims = { iss: SLUG_CONTA, exp: daqui(300), sub: "sg-invasor", nome: "Invasor", email: "invasor@exemplo.com", perfil: "atendente" };
    const tentativas = {
      "sem assinatura": jwt(claims, null, { alg: "none", typ: "JWT" }),
      "segredo de outra conta": jwt(claims, SEGREDO_SSO_OUTRA_CONTA),
      "segredo adivinhado": jwt(claims, "sso"),
      "vencido": jwt({ ...claims, exp: daqui(-60) }, SEGREDO_SSO),
      "sem prazo": jwt({ ...claims, exp: undefined }, SEGREDO_SSO),
    };
    for (const [nome, token] of Object.entries(tentativas))
      expect((await api("POST", "/auth/sso", null, { token })).status, nome).toBe(401);
    expect((await sql`select count(*)::int as n from tickets.usuarios where id_externo = 'sg-invasor'`)[0].n).toBe(0);
  });

  test("rotinas internas e webhook recusam quem não tem o segredo", async () => {
    for (const caminho of ["/interno/emails", "/interno/cnpj/revalidar", "/interno/helum/sincronizar"]) {
      for (const segredo of [undefined, "", "errado", SEGREDO_CRON.slice(0, -1), `${SEGREDO_CRON}x`]) {
        const r = await fetch(`${API}${caminho}`, { method: "POST", headers: segredo === undefined ? {} : { "X-Tickets-Cron": segredo } });
        expect([401, 403], `${caminho} com "${segredo}"`).toContain(r.status);
      }
    }
    const corpo = JSON.stringify({ type: "email.received", data: { email_id: crypto.randomUUID(), from: "a@exemplo.com", to: ["x@y.com"], subject: "oi", text: "oi" } });
    const assinar = (id, carimbo, segredo = Buffer.from(SEGREDO_WEBHOOK.slice(6), "base64")) => `v1,${crypto.createHmac("sha256", segredo).update(`${id}.${carimbo}.${corpo}`).digest("base64")}`;
    const agora = String(daqui(0)), velho = String(daqui(-3600));
    const tentativas = {
      "sem assinatura": {},
      "assinatura inventada": { "svix-id": "msg_1", "svix-timestamp": agora, "svix-signature": "v1,AAAA" },
      "segredo errado": { "svix-id": "msg_1", "svix-timestamp": agora, "svix-signature": assinar("msg_1", agora, Buffer.from("errado")) },
      "aviso antigo reenviado": { "svix-id": "msg_1", "svix-timestamp": velho, "svix-signature": assinar("msg_1", velho) },
      "assinatura de outro corpo": { "svix-id": "msg_2", "svix-timestamp": agora, "svix-signature": assinar("msg_1", agora) },
    };
    for (const [nome, cabecalhos] of Object.entries(tentativas)) {
      const r = await fetch(`${API}/webhooks/email`, { method: "POST", body: corpo, headers: { "Content-Type": "application/json", ...cabecalhos } });
      expect(r.status, nome).toBe(401);
    }
  });

  test("corpo gigante é recusado antes de ocupar a memória do servidor", async () => {
    const grande = JSON.stringify({ tipo: "cliente", email: "a@exemplo.com", senha: "x".repeat(12 * 1024 * 1024) });
    for (const caminho of ["/auth/login", "/auth/convite/consultar", "/auth/sso"]) {
      const r = await fetch(`${API}${caminho}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": "203.0.113.50" }, body: grande });
      expect(r.status, caminho).toBe(413);
    }
    // também para quem está logado, nas rotas que só leem JSON
    const r = await fetch(`${API}/tickets`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${g.a1.token}` }, body: grande });
    expect(r.status).toBe(413);
    // o limite não atrapalha quem envia um arquivo de verdade, maior que o limite do JSON
    const png = Buffer.concat([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"), Buffer.alloc(3 * 1024 * 1024)]);
    await ok(api("POST", `/tickets/${g.tA1.id}/anexos`, g.a1.token, arquivo("foto-grande.png", "image/png", png)), 201);
    // e o arquivo acima do limite da conta (20 MB) continua recusado
    const demais = await api("POST", `/tickets/${g.tA1.id}/anexos`, g.a1.token, arquivo("enorme.png", "image/png", Buffer.concat([png, Buffer.alloc(19 * 1024 * 1024)])));
    expect(demais.status).toBe(413);
  });

  test("força bruta na senha: o mesmo endereço é barrado depois de 20 tentativas", async () => {
    const ip = "203.0.113.77";
    let barrado = 0;
    for (let i = 0; i < 25; i++) {
      const r = await fetch(`${API}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": ip },
        body: JSON.stringify({ tipo: "cliente", email: "sg-vitima@exemplo.com", senha: `tentativa-${i}` }) });
      if (r.status === 429) barrado++;
      else expect(r.status).toBe(401);
    }
    expect(barrado).toBe(5);
  });

  test("esqueci a senha responde igual para e-mail que existe e que não existe", async () => {
    const pedir = async (email, ip) => {
      const r = await fetch(`${API}/auth/esqueci-senha`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": ip }, body: JSON.stringify({ email }) });
      return `${r.status} ${await r.text()}`;
    };
    expect(await pedir("sg-cliente-a1@exemplo.com", "203.0.113.81")).toBe(await pedir("ninguem-com-este-email@exemplo.com", "203.0.113.82"));
  });

  test("convite: token inventado não diz nada e não cria acesso", async () => {
    for (const token of ["", "a", "0".repeat(64), "../../etc/passwd", "' or 1=1 --", crypto.randomBytes(32).toString("hex"), crypto.randomBytes(32).toString("base64url")]) {
      const c = await api("POST", "/auth/convite/consultar", null, { token });
      expect(c.status, `consultar ${token}`).toBe(400);
      const a = await api("POST", "/auth/convite/aceitar", null, { token, senha: "Senha-teste-123!", criar_conta: true, nome: "Invasor", aceite_termos: true });
      expect(a.status, `aceitar ${token}`).toBe(400);
    }
  });

  test("arquivos do servidor não saem pelo endereço do site", async () => {
    const caminhos = [
      "/.env", "/servidor/.env", "/.git/config", "/package.json", "/../package.json", "/..%2fpackage.json", "/%2e%2e/%2e%2e/servidor/.env",
      "/assets/../../servidor/.env", "/assets/..%2f..%2fservidor%2f.env", "/assets/%2e%2e%2f%2e%2e%2fpackage.json", "/..\\..\\servidor\\.env",
      "/assets/....//....//package.json", "/api/v1/../../servidor/.env", "//etc/passwd", "/%00/.env",
    ];
    for (const caminho of caminhos) {
      const r = await cru(caminho);
      const pagina = r.texto.includes("<!doctype html") || r.texto.includes('"erro"');
      expect(pagina || r.status >= 400, `${caminho} → ${r.status} ${r.texto.slice(0, 80)}`).toBe(true);
      expect(r.texto, caminho).not.toMatch(/SEGREDO|DB_URL|"dependencies"|\[core\]|root:/);
    }
  });

  test("cabeçalhos de proteção nas telas e na API", async () => {
    const tela = await cru("/");
    expect(tela.cabecalhos["content-security-policy"]).toContain("script-src 'self'");
    expect(tela.cabecalhos["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(tela.cabecalhos["content-security-policy"]).not.toMatch(/script-src[^;]*unsafe/);
    expect(tela.cabecalhos["x-frame-options"]).toBe("DENY");
    expect(tela.cabecalhos["referrer-policy"]).toBe("no-referrer");
    expect(tela.cabecalhos["x-content-type-options"]).toBe("nosniff");
    expect(tela.cabecalhos["x-powered-by"]).toBeUndefined();
    const daApi = await cru("/api/v1/me", { cabecalhos: { Authorization: `Bearer ${g.a1.token}` } });
    expect(daApi.cabecalhos["x-content-type-options"]).toBe("nosniff");
    expect(daApi.cabecalhos["x-powered-by"]).toBeUndefined();
    expect(daApi.cabecalhos["cache-control"], "resposta com dados pessoais não pode ficar guardada").toContain("no-store");
    // com HTTPS (atrás do proxy), o navegador é mandado a só usar HTTPS
    const seguro = await cru("/", { cabecalhos: { "X-Forwarded-Proto": "https" } });
    expect(seguro.cabecalhos["strict-transport-security"]).toContain("max-age=");
  });
});

// ================================================================ cliente logado

/** Tudo o que alguém pode tentar fazer com um chamado que não é dele. */
const ACOES_NO_CHAMADO = (id) => [
  ["GET", `/tickets/${id}`], ["GET", `/tickets/${id}/cliente`], ["GET", `/tickets/${id}/avaliacao`],
  ["PATCH", `/tickets/${id}`, { assunto: "invadido" }], ["POST", `/tickets/${id}/mensagens`, { corpo: "invadi" }],
  ["POST", `/tickets/${id}/anexos`, () => arquivo()], ["POST", `/tickets/${id}/avaliar`, { nota: 1 }],
  ["POST", `/tickets/${id}/confirmar`], ["POST", `/tickets/${id}/encerrar`], ["POST", `/tickets/${id}/reabrir`],
  ["POST", `/tickets/${id}/assumir`], ["POST", `/tickets/${id}/escalar`, { nivel: "N2", motivo: "teste" }],
  ["POST", `/tickets/${id}/resolver`, { mensagem: "resolvi" }], ["POST", `/tickets/${id}/prorrogar`, { dias: 1, motivo: "teste" }],
];
async function tentar(quem, acoes) {
  const passou = [];
  for (const [metodo, caminho, corpo] of acoes) {
    const r = await api(metodo, caminho, quem.token, typeof corpo === "function" ? corpo() : corpo);
    if (r.status < 400) passou.push(`${metodo} ${caminho} → ${r.status}`);
    else expect([400, 403, 404, 409], `${metodo} ${caminho}`).toContain(r.status);
  }
  return passou;
}

test.describe("Cliente logado", () => {
  test("não lê nem mexe no chamado do colega, de outra empresa ou de outra conta", async () => {
    const tX = await chamado(g.x, "Chamado da outra conta");
    expect(await tentar(g.a1, [...ACOES_NO_CHAMADO(g.tA2.id), ...ACOES_NO_CHAMADO(g.tB.id), ...ACOES_NO_CHAMADO(tX.id)])).toEqual([]);
    expect(await tentar(g.x, ACOES_NO_CHAMADO(g.tA1.id))).toEqual([]);
    const lista = await ok(api("GET", "/tickets?por_pagina=100", g.a1.token));
    expect(lista.dados.map((t) => t.assunto).filter((a) => a.endsWith(rodada))).toEqual([g.tA1.assunto]);
    expect(lista.dados.map((t) => t.assunto).join("\n")).not.toMatch(/colega A2|empresa B|outra conta/);
    for (const t of [g.tA2, g.tB])
      expect((await sql`select assunto, status from tickets.tickets where id = ${t.id}`)[0]).toEqual({ assunto: t.assunto, status: "novo" });
  });

  test("nota interna não vaza por nenhum caminho", async ({ page }) => {
    const respostas = [];
    for (const caminho of [`/tickets/${g.tA1.id}`, "/tickets?por_pagina=100", "/notificacoes?por_pagina=100", "/inicio", "/inicio/contadores", `/tickets/${g.tA1.id}/avaliacao`,
      `/tickets?busca=${SEGREDO_NOTA}`, `/tickets?busca=Nota`, "/me"]) {
      const r = await api("GET", caminho, g.a1.token);
      respostas.push(JSON.stringify(r.corpo));
    }
    expect(respostas.join("\n")).not.toContain(SEGREDO_NOTA);
    expect(respostas.join("\n")).not.toContain("nota_interna");
    expect((await ok(api("GET", `/tickets?busca=${SEGREDO_NOTA}`, g.a1.token))).dados).toEqual([]);
    // a nota existe e a equipe a vê
    expect(JSON.stringify((await ok(api("GET", `/tickets/${g.tA1.id}`, g.enc.token))))).toContain(SEGREDO_NOTA);
    // na tela
    await entrarNaTela(page, g.a1, g.tA1.id);
    await expect(page.getByText("Estamos vendo.")).toBeVisible();
    await expect(page.locator("body")).not.toContainText(SEGREDO_NOTA);
    // por e-mail
    const emails = await emailsDe(() => ok(api("POST", `/tickets/${g.tA1.id}/mensagens`, g.enc.token, { corpo: `Outra nota: ${SEGREDO_NOTA}`, tipo: "nota_interna" }), 201));
    expect(emails.filter((e) => e.para === g.a1.email)).toEqual([]);
    expect(emails.map((e) => e.texto + e.html).join("")).not.toContain(SEGREDO_NOTA);
  });

  test("não escreve nota interna, não escolhe empresa, prioridade, dono nem situação ao abrir", async () => {
    expect((await api("POST", `/tickets/${g.tA1.id}/mensagens`, g.a1.token, { corpo: "nota", tipo: "nota_interna" })).status).toBe(403);
    const t = await chamado(g.a1, "Chamado com campos a mais", {
      empresa_cliente_id: g.empresaB, prioridade: "critica", status: "fechado", responsavel_id: g.a1.id, aberto_por_id: g.b.id,
      conta_id: UUID_QUALQUER, nivel: "N3", sla_vence_em: "2099-01-01T00:00:00Z", origem: "api", numero: 1,
    });
    const [linha] = await sql`select empresa_cliente_id, prioridade::text, status::text, aberto_por_id, conta_id, origem::text, responsavel_id, sla_vence_em from tickets.tickets where id = ${t.id}`;
    expect(linha.empresa_cliente_id).toBe(g.empresaA);
    expect(linha.aberto_por_id).toBe(g.a1.id);
    expect(linha.conta_id).toBe(CONTA_ID);
    expect(linha.prioridade).not.toBe("critica");
    expect(linha.status).toBe("novo");
    expect(linha.origem).toBe("tela");
    expect(linha.responsavel_id).not.toBe(g.a1.id);
    expect(new Date(linha.sla_vence_em).getFullYear()).toBeLessThan(2090);
    const mudou = await api("PATCH", `/tickets/${t.id}`, g.a1.token, { prioridade: "critica", status: "resolvido", responsavel_id: g.a1.id, nivel: "N3" });
    expect(mudou.status).toBeGreaterThanOrEqual(400);
  });

  test("nenhuma rota de leitura da equipe ou da gestão responde a um cliente", async () => {
    const permitidas = new Set(["/me", "/categorias", "/tickets", "/notificacoes", "/auth/vinculos", "/chat/config", "/chat/ativo", "/inicio", "/inicio/contadores",
      "/artigos", "/produtos", "/meus-documentos", "/contatos", "/contatos/assuntos", "/contatos/resumo", "/configuracoes"]);
    const responderam = [];
    for (const [metodo, caminho, publica] of rotasDaApi()) {
      if (publica || metodo !== "GET") continue;
      const r = await api("GET", comIds(caminho), g.a1.token);
      if (r.status < 400 && !permitidas.has(caminho)) responderam.push(`${caminho} → ${r.status}`);
    }
    expect(responderam).toEqual([]);
    // as permitidas não trazem dados dos outros
    const tudo = [];
    for (const caminho of permitidas) tudo.push(JSON.stringify((await api("GET", `${caminho}?por_pagina=100`, g.a1.token)).corpo));
    for (const proibido of ["Mercado Beta", "Chamado da empresa B", "Chamado do colega A2", g.b.email, g.a2.email, "token_api", "sso_segredo", "permissoes\":[\""])
      expect(tudo.join("\n"), proibido).not.toContain(proibido);
  });

  test("nenhuma rota de gravação da gestão aceita um cliente", async () => {
    const passou = [];
    for (const [metodo, caminho, publica] of rotasDaApi()) {
      if (publica || metodo === "GET") continue;
      if (/^\/(tickets|chat\/|contatos($|\/:id)|notificacoes|auth\/|artigos\/:id\/util|pastas-documentos|documentos\/:id|empresas-clientes\/:id\/pastas)/.test(caminho)) continue; // do cliente: testadas à parte
      const r = await api(metodo, comIds(caminho), g.a1.token, {});
      if (r.status < 400) passou.push(`${metodo} ${caminho} → ${r.status}`);
    }
    expect(passou).toEqual([]);
  });

  test("contato, documento, aviso e conversa de outra pessoa ficam fora do alcance", async () => {
    const { dados: assuntos } = await ok(api("GET", "/contatos/assuntos", g.a1.token));
    const f = new FormData();
    f.append("assunto_id", assuntos.find((a) => a.pede_briefing).id);
    f.append("briefing", "Contato particular do cliente A1.");
    const contato = await ok(api("POST", "/contatos", g.a1.token, f), 201);
    const escrever = () => { const x = new FormData(); x.append("mensagem", "invadi"); return x; };
    const noContato = [["GET", `/contatos/${contato.id}`], ["POST", `/contatos/${contato.id}/tramites`, escrever], ["POST", `/contatos/${contato.id}/resolver`],
      ["PATCH", `/contatos/${contato.id}`, { responsavel_id: g.colab.id }], ["GET", `/contatos/${contato.id}/anexos/${UUID_QUALQUER}`]];
    for (const invasor of [g.a2, g.b, g.x])
      expect(await tentar(invasor, noContato)).toEqual([]);
    expect((await ok(api("GET", "/contatos?por_pagina=100", g.a2.token))).dados).toEqual([]);

    // documentos da empresa A
    const pasta = await ok(api("POST", "/documentos/modelo/pastas", g.op.token, { nome: `Contratos ${crypto.randomUUID().slice(0, 6)}` }), 201);
    const arvore = await ok(api("GET", "/meus-documentos", g.a1.token));
    const texto = JSON.stringify(arvore);
    const pastaA = /"id":"([0-9a-f-]{36})"/.exec(texto.slice(texto.indexOf(pasta.nome) - 200))?.[1] ?? arvore.pastas?.find((p) => p.nome === pasta.nome)?.id;
    expect(pastaA, "pasta da empresa A").toBeTruthy();
    const doc = (await ok(api("POST", `/pastas-documentos/${pastaA}/arquivos`, g.a1.token, arquivo("contrato.txt")), 201)).dados[0];
    const noDocumento = [["GET", `/documentos/${doc.id}/link`], ["PATCH", `/documentos/${doc.id}`, { nome: "invadido.txt" }], ["POST", `/documentos/${doc.id}/lixeira`],
      ["DELETE", `/documentos/${doc.id}`], ["POST", `/pastas-documentos/${pastaA}/arquivos`, () => arquivo("virus.txt")], ["PATCH", `/pastas-documentos/${pastaA}`, { nome: "invadida" }],
      ["POST", `/pastas-documentos/${pastaA}/lixeira`], ["DELETE", `/pastas-documentos/${pastaA}`], ["GET", `/empresas-clientes/${g.empresaA}/documentos`],
      ["GET", `/empresas-clientes/${g.empresaA}/documentos/lixeira`], ["POST", `/empresas-clientes/${g.empresaA}/pastas`, { nome: "invadida" }]];
    for (const invasor of [g.b, g.x, g.xEquipe])
      expect(await tentar(invasor, noDocumento)).toEqual([]);
    // link de um documento não abre outro, e sessão não serve de link
    const link = new URL((await ok(api("GET", `/documentos/${doc.id}/link`, g.a1.token))).url);
    const token = link.searchParams.get("token");
    expect((await fetch(link)).status).toBe(200);
    const outro = (await ok(api("POST", `/pastas-documentos/${pastaA}/arquivos`, g.a1.token, arquivo("segundo.txt")), 201)).dados[0];
    for (const [id, t] of [[outro.id, token], [doc.id, g.a1.token], [doc.id, ""], [doc.id, `${token}x`], [doc.id, jwt({ sub: doc.id, conta: CONTA_ID, iss: "tickets-api:documento", exp: daqui(60) }, null, { alg: "none" })]])
      expect((await fetch(`${API}/documentos/${id}/arquivo?token=${t}`)).status).toBe(401);
    // o link de documento não vale como sessão
    expect((await api("GET", "/me", token)).status).toBe(401);

    // aviso do sino de outra pessoa
    const [aviso] = await sql`select id from tickets.notificacoes where usuario_id = ${g.a1.id} limit 1`;
    if (aviso) {
      expect((await api("POST", `/notificacoes/${aviso.id}/lida`, g.b.token)).status).toBe(404);
      expect((await sql`select lida from tickets.notificacoes where id = ${aviso.id}`)[0].lida).toBe(false);
    }
    // entrar no acesso de outra pessoa
    for (const alvo of [g.b.id, g.op.id, g.x.id])
      expect([403, 404]).toContain((await api("POST", "/auth/trocar-empresa", g.a1.token, { usuario_id: alvo })).status);
  });

  test("texto com comando de banco de dados não quebra nem traz dados a mais", async () => {
    const venenos = ["' or '1'='1", "'; drop table tickets.tickets; --", "%' union select token_api_hash from tickets.contas --", "\\", "%", "_", "\u0000", "1); select pg_sleep(5); --", "${7*7}", "{{7*7}}"];
    const rotas = ["/tickets?busca=", "/tickets?status=", "/tickets?ordenar=", "/tickets?categoria_id=", "/tickets?responsavel_id=", "/tickets?pagina=", "/tickets?por_pagina=",
      "/artigos?busca=", "/artigos?produto=", "/artigos?secao=", "/artigos?categoria_id=", "/notificacoes?pagina=", "/contatos?busca=", "/contatos?status=", "/categorias?produto="];
    const quebrou = [];
    for (const rota of rotas) {
      for (const v of venenos) {
        const inicio = Date.now();
        const r = await api("GET", `${rota}${encodeURIComponent(v)}`, g.a1.token);
        if (r.status >= 500 || Date.now() - inicio > 4000) quebrou.push(`${rota}${v} → ${r.status}`);
        if (rota.startsWith("/tickets") && r.status === 200)
          for (const t of r.corpo.dados) if (!t.assunto.includes("A1") && !t.assunto.includes("campos a mais")) quebrou.push(`${rota}${v} trouxe "${t.assunto}"`);
      }
    }
    for (const rota of ["/tickets?busca=", "/admin/log-acessos?usuario_id=", "/avaliacoes?atendente_id=", "/avaliacoes?origem=", "/empresas-clientes/painel?busca=", "/usuarios?busca=", "/relatorios/chamados?de=", "/relatorios/chamados?agrupar=", "/chats?status=", "/emails-recebidos?situacao="])
      for (const v of venenos) {
        const r = await api("GET", `${rota}${encodeURIComponent(v)}`, g.op.token);
        if (r.status >= 500) quebrou.push(`operador ${rota}${v} → ${r.status}`);
      }
    expect(quebrou).toEqual([]);
    expect((await sql`select count(*)::int as n from tickets.tickets`)[0].n).toBeGreaterThan(0);
  });

  test("texto com código não roda na tela de ninguém nem nos e-mails", async ({ page, browser }) => {
    const codigos = ["<img src=x onerror=\"window.__invadido=1\">", "<script>window.__invadido=1</script>", "<svg onload=window.__invadido=1>", "\"><iframe srcdoc=\"<script>parent.__invadido=1</script>\">",
      "<a href=\"javascript:window.__invadido=1\">clique</a>", "{{constructor.constructor('window.__invadido=1')()}}"];
    const ruim = await pessoa("sg-cliente-ruim", "cliente", "sg-a");
    await sql`update tickets.usuarios set nome = ${codigos[0]} where id = ${ruim.id}`;
    let t;
    const emails = await emailsDe(async () => {
      t = await chamado(ruim, `Assunto ${codigos[0]} ${codigos[1]}`, { descricao: codigos.join("\n") });
      await ok(api("POST", `/tickets/${t.id}/mensagens`, ruim.token, { corpo: codigos.join(" ") }), 201);
      await ok(api("POST", `/tickets/${t.id}/assumir`, g.enc.token));
      await ok(api("POST", `/tickets/${t.id}/mensagens`, g.enc.token, { corpo: `Resposta ${codigos[2]}`, tipo: "publica" }), 201);
    });
    expect(emails.length).toBeGreaterThan(0);
    for (const e of emails) {
      expect(e.html, `e-mail para ${e.para}`).not.toMatch(/<img src=x|<script>window|<svg onload|<iframe|href="javascript:/i);
      const aba = await browser.newPage();
      await aba.setContent(e.html);
      expect(await aba.evaluate(() => window.__invadido)).toBeUndefined();
      await aba.close();
    }
    let alerta = false;
    page.on("dialog", (d) => { alerta = true; d.dismiss(); });
    for (const quem of [g.enc, g.op]) {
      await entrarNaTela(page, quem, t.id);
      await expect(page.getByText("Resposta").first()).toBeVisible();
      expect(await page.evaluate(() => window.__invadido)).toBeUndefined();
      expect(await page.locator("img[src='x'], iframe, a[href^='javascript']").count()).toBe(0);
      await page.getByRole("complementary", { name: "Menu principal" }).getByRole("button", { name: "Chamados" }).click();
      await expect(page.locator("tbody tr:not(.linha-esqueleto)").first()).toBeVisible();
      expect(await page.evaluate(() => window.__invadido)).toBeUndefined();
    }
    expect(alerta).toBe(false);
  });

  test("arquivo perigoso não entra, nem disfarçado", async () => {
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    const html = "<html><script>alert(1)</script></html>";
    const tentativas = [
      ["pagina.html", "text/html", html], ["pagina.html", "text/plain", html], ["foto.png", "image/png", html], ["foto.svg", "image/svg+xml", "<svg onload=alert(1)/>"],
      ["foto.svg", "image/png", "<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>"], ["programa.exe", "application/pdf", "MZ"], ["foto.png.exe", "image/png", png],
      ["script.js", "text/plain", "alert(1)"], ["doc.pdf", "application/pdf", html], ["nota.txt", "text/plain", html], ["macro.docm", "application/vnd.ms-word.document.macroEnabled.12", "PK"],
      ["atalho.lnk", "text/plain", "x"], ["pagina.xhtml", "application/xhtml+xml", html], ["../../../fora.png", "image/png", html],
    ];
    const entrou = [];
    for (const [nome, tipo, conteudo] of tentativas) {
      const r = await api("POST", `/tickets/${g.tA1.id}/anexos`, g.a1.token, arquivo(nome, tipo, conteudo));
      if (r.status < 400) entrou.push(`${nome} (${tipo})`);
    }
    expect(entrou).toEqual([]);
    const boa = await ok(api("POST", `/tickets/${g.tA1.id}/anexos`, g.a1.token, arquivo("../../foto de verdade.png", "image/png", png)), 201);
    const [{ chave_storage: chave }] = await sql`select chave_storage from tickets.ticket_anexos where id = ${boa.dados[0].id}`;
    expect(chave.startsWith(`${CONTA_ID}/${g.tA1.id}/`)).toBe(true);
    expect(chave.split("/"), "o nome do arquivo não cria pasta").toHaveLength(3);
  });
});

// ================================================================ equipe

test.describe("Colaborador e outra conta", () => {
  test("Colaborador não vira Operador nem dá cargo ou permissão a si mesmo", async () => {
    const papeis = (await ok(api("GET", "/admin/papeis", TOKEN_CONTA))).dados;
    const dono = papeis.find((p) => p.nome === "Dono").id, atendente = papeis.find((p) => p.nome === "Atendente").id;
    const cargos = (await ok(api("GET", "/cargos", TOKEN_CONTA))).dados;
    const tentativas = [
      ["PATCH", `/admin/equipe/${g.colab.id}`, { papel_id: dono }], ["PATCH", `/admin/equipe/${g.colab.id}`, { perfil: "gestor" }],
      ["PUT", `/admin/papeis/${atendente}`, { permissoes: ["admin.equipe", "admin.conta", "chamados.ver_todos"] }],
      ["PUT", `/equipe/${g.colab.id}/cargos`, { cargo_ids: cargos.map((c) => c.id) }], ["POST", "/equipe/transferir-dono", { usuario_id: g.colab.id }],
      ["POST", "/equipe/convites", { email: "comparsa@exemplo.com", nome: "Comparsa", papel_id: dono }], ["POST", `/equipe/${g.op.id}/desvincular`],
      ["POST", `/usuarios/${g.op.id}/anonimizar`], ["GET", `/usuarios/${g.a1.id}/exportacao`], ["PUT", "/admin/seguranca", {}], ["PUT", "/configuracoes", {}],
      ["GET", "/exportar/backup"], ["GET", "/exportar/clientes"], ["POST", "/usuarios", { dados: [{ id_externo: "sg-colaborador", nome: "Eu", email: "sg-colaborador@exemplo.com", perfil: "gestor" }] }],
      ["POST", "/admin/equipe", { nome: "Comparsa", email: "comparsa2@exemplo.com", papel_id: dono }],
    ];
    expect(await tentar(g.colab, tentativas)).toEqual([]);
    const eu = await ok(api("GET", "/me", g.colab.token));
    expect(eu.papel).toBe("Atendente");
    expect(eu.cargos).toEqual(["Project Manager"]);
    expect(eu.permissoes_sistema).not.toContain("admin.equipe");
    // quem só responde contatos não responde chamado
    expect((await api("POST", `/tickets/${g.tB.id}/mensagens`, g.colab.token, { corpo: "oi", tipo: "publica" })).status).toBe(403);
    expect((await api("POST", `/tickets/${g.tB.id}/assumir`, g.colab.token)).status).toBe(403);
  });

  test("outra conta não alcança nada desta, nem com o token da conta nem com Colaborador", async () => {
    const usuarios = [g.op.id, g.enc.id, g.a1.id];
    const acoes = [
      ...ACOES_NO_CHAMADO(g.tA1.id), ["GET", `/empresas-clientes/${g.empresaA}`], ["GET", `/empresas-clientes/${g.empresaA}/ficha`], ["PATCH", `/empresas-clientes/${g.empresaA}`, { nome: "invadida" }],
      ["GET", `/empresas-clientes/${g.empresaA}/documentos`], ["PUT", `/empresas-clientes/${g.empresaA}/pm`, { usuario_id: g.xEquipe.id }],
      ...usuarios.flatMap((u) => [["PATCH", `/admin/equipe/${u}`, { ativo: false }], ["POST", `/equipe/${u}/desvincular`], ["POST", `/usuarios/${u}/anonimizar`],
        ["GET", `/usuarios/${u}/exportacao`], ["GET", `/equipe/${u}/atividade`], ["PUT", `/equipe/${u}/cargos`, { cargo_ids: [] }], ["POST", "/equipe/transferir-dono", { usuario_id: u }]]),
    ];
    expect(await tentar({ token: TOKEN_OUTRA_CONTA }, acoes)).toEqual([]);
    expect(await tentar(g.xEquipe, acoes)).toEqual([]);
    for (const token of [TOKEN_OUTRA_CONTA, g.xEquipe.token, g.x.token]) {
      const tudo = [];
      for (const caminho of ["/tickets?por_pagina=100", "/usuarios?por_pagina=100", "/empresas-clientes", "/contatos?por_pagina=100", "/notificacoes?por_pagina=100", "/admin/equipe", "/empresas-clientes/painel"])
        tudo.push(JSON.stringify((await api("GET", caminho, token)).corpo));
      for (const proibido of ["Padaria Alfa", "Mercado Beta", "Chamado do cliente A1", "sg-cliente-a1@exemplo.com", "sg-operador"])
        expect(tudo.join("\n"), proibido).not.toContain(proibido);
    }
    for (const u of usuarios)
      expect((await sql`select ativo from tickets.usuarios where id = ${u}`)[0].ativo).toBe(true);
    // sessão desta conta com o número de outra conta dentro não passa (a assinatura cobre a conta)
    const [cab, corpo, assinatura] = g.xEquipe.token.split(".");
    const trocado = `${cab}.${b64({ ...JSON.parse(Buffer.from(corpo, "base64url")), conta: CONTA_ID })}.${assinatura}`;
    expect((await api("GET", "/tickets", trocado)).status).toBe(401);
  });

  test("endereço perigoso (javascript:) não é aceito em artigo, logo nem link do cliente", async () => {
    const perigosos = ["javascript:alert(document.domain)", "JaVaScRiPt:alert(1)", " javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "vbscript:msgbox(1)", "//invasor.exemplo.com/x", "java\tscript:alert(1)"];
    const aceitos = [];
    for (const url of perigosos) {
      const artigo = await api("POST", "/artigos", g.op.token, { titulo: `Artigo ${crypto.randomUUID().slice(0, 6)}`, resposta: "Texto do artigo.", url });
      if (artigo.status < 400 && /^\s*(javascript|data|vbscript|\/\/)|\t/i.test(artigo.corpo.url ?? "")) aceitos.push(`artigo: ${JSON.stringify(artigo.corpo.url)}`);
      const info = await api("PATCH", `/empresas-clientes/${g.empresaA}/informacoes`, g.op.token, { link_grupo_projeto: url });
      if (info.status < 400) aceitos.push(`link do grupo: ${url}`);
      const conta = await api("PUT", "/admin/conta", g.op.token, { ...(await ok(api("GET", "/admin/conta", g.op.token))), marca_logo_url: url });
      if (conta.status < 400) aceitos.push(`logo: ${url}`);
    }
    expect(aceitos).toEqual([]);
    for (const logo of ["https://exemplo.com/logo.png", ""])
      await ok(api("PUT", "/admin/conta", g.op.token, { ...(await ok(api("GET", "/admin/conta", g.op.token))), marca_logo_url: logo }));
  });

  test("quem é desligado perde o acesso na hora, mesmo com a sessão aberta", async () => {
    const sai = await pessoa("sg-sai", "atendente");
    expect((await api("GET", "/me", sai.token)).status).toBe(200);
    await ok(api("POST", `/equipe/${sai.id}/desvincular`, g.op.token));
    for (const [metodo, caminho] of [["GET", "/me"], ["GET", "/tickets"], ["POST", "/auth/renovar"]])
      expect((await api(metodo, caminho, sai.token)).status, caminho).toBe(401);
    const cli = await pessoa("sg-cliente-sai", "cliente", "sg-a");
    await sql`update tickets.usuarios set ativo = false where id = ${cli.id}`;
    expect((await api("GET", "/tickets", cli.token)).status).toBe(401);
    expect((await api("POST", "/auth/renovar", cli.token)).status).toBe(401);
  });

  test("dois pedidos ao mesmo tempo não dobram o que só pode acontecer uma vez", async () => {
    const t = await chamado(g.a1, "Chamado para avaliar duas vezes");
    await ok(api("POST", `/tickets/${t.id}/assumir`, g.enc.token));
    await ok(api("POST", `/tickets/${t.id}/resolver`, g.enc.token, { mensagem: "Pronto." }));
    const notas = await Promise.all([1, 2, 3, 4, 5].map((nota) => api("POST", `/tickets/${t.id}/avaliar`, g.a1.token, { nota })));
    expect(notas.every((r) => r.status < 500), JSON.stringify(notas.map((r) => r.status))).toBe(true);
    expect((await sql`select count(*)::int as n from tickets.avaliacoes where ticket_id = ${t.id}`)[0].n).toBeLessThanOrEqual(1);
    const novo = await chamado(g.a1, "Chamado disputado");
    const outro = await pessoa("sg-encarregado-2", "atendente");
    const assumiram = await Promise.all([g.enc, outro, g.enc, outro].map((p) => api("POST", `/tickets/${novo.id}/assumir`, p.token)));
    expect(assumiram.every((r) => r.status < 500), JSON.stringify(assumiram.map((r) => r.status))).toBe(true);
    expect([g.enc.id, outro.id]).toContain((await sql`select responsavel_id from tickets.tickets where id = ${novo.id}`)[0].responsavel_id);
  });
});

// ================================================================ ataques ao jeito de o sistema funcionar

test.describe("Sessão roubada, senha e memória", () => {
  const SENHA = "Senha-teste-123!", NOVA = "Outra-senha-456!";
  const deOutroIp = () => ({ "Content-Type": "application/json", "X-Forwarded-For": `198.51.${crypto.randomInt(250)}.${crypto.randomInt(250)}` });
  const publico = (caminho, corpo) => fetch(`${API}${caminho}`, { method: "POST", headers: deOutroIp(), body: JSON.stringify(corpo) });
  const entrar = async (email, senha = SENHA) => (await (await publico("/auth/login", { tipo: "cliente", email, senha })).json()).sessao;
  const status = async (token) => (await api("GET", "/me", token)).status;
  /** Cliente com login próprio (convite aceito), que já está com uma sessão aberta. */
  async function clienteComLogin(nome) {
    const email = `sg-${nome}-${rodada}@exemplo.com`;
    const c = await ok(api("POST", "/convites-clientes", g.op.token, { nome: "Cliente com login", email, empresa_cliente_id: g.empresaA }), 201);
    const r = await publico("/auth/convite/aceitar", { token: new URL(c.link).searchParams.get("convite"), senha: SENHA, criar_conta: true, nome: "Cliente com login", aceite_termos: true });
    expect(r.status).toBe(200);
    return { email, token: (await r.json()).sessao.token_sessao };
  }

  test("token copiado para de valer quando a pessoa sai; o outro aparelho dela continua", async ({ page }) => {
    const c = await clienteComLogin("sai");
    const celular = await entrar(c.email);
    const renovado = await ok(api("POST", "/auth/renovar", c.token));
    expect((await api("POST", "/auth/sair", c.token)).status).toBe(200);
    expect(await status(c.token)).toBe(401);
    expect(await status(renovado.token_sessao), "o token renovado antes do Sair também cai").toBe(401);
    expect((await api("POST", "/auth/renovar", renovado.token_sessao)).status).toBe(401);
    expect(await status(celular.token_sessao)).toBe(200);
    // pelo botão da tela
    await page.setExtraHTTPHeaders({ "X-Forwarded-For": "198.51.100.7" });
    await page.goto("/entrar");
    await page.getByLabel("E-mail").fill(c.email);
    await page.getByLabel("Senha", { exact: true }).fill(SENHA);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page.getByRole("complementary", { name: "Menu principal" })).toBeVisible();
    const copiado = await page.evaluate(() => Object.values(sessionStorage).map((v) => { try { return JSON.parse(v).token_sessao; } catch { return null; } }).find(Boolean));
    expect(await status(copiado)).toBe(200);
    await page.getByRole("button", { name: "Sair", exact: true }).first().click();
    await expect(page.locator("main#top")).toBeVisible();
    await expect.poll(() => status(copiado)).toBe(401);
  });

  test("trocar a senha derruba quem já estava dentro, em todos os aparelhos", async () => {
    const c = await clienteComLogin("troca");
    const invasor = await entrar(c.email);
    // o token da tela "escolha a empresa", que o invasor guardou para usar depois
    const [u] = await sql`select id, auth_id from tickets.usuarios where email = ${c.email}`;
    const escolha = (iat) => jwt({ email: c.email, nome: "", sub: u.auth_id, iss: "tickets-api:identidade", iat, exp: daqui(900) }, SEGREDO_SESSAO);
    const guardado = escolha(daqui(0));
    expect((await publico("/auth/escolher", { token_identidade: guardado, usuario_id: u.id })).status).toBe(200);
    await new Promise((r) => setTimeout(r, 1100)); // o token guarda a hora em segundos
    const [e] = await emailsDe(async () => { expect((await publico("/auth/esqueci-senha", { email: c.email })).status).toBe(200); });
    const token = new URLSearchParams(e.texto.match(/#(\S+)/)[1]).get("access_token");
    expect((await publico("/auth/redefinir-senha", { token_recuperacao: token, senha: NOVA })).status).toBe(200);
    for (const t of [c.token, invasor.token_sessao]) {
      expect(await status(t)).toBe(401);
      expect((await api("POST", "/auth/renovar", t)).status).toBe(401);
    }
    expect((await publico("/auth/escolher", { token_identidade: guardado, usuario_id: u.id })).status).toBe(401);
    expect((await publico("/auth/escolher", { token_identidade: escolha(daqui(1)), usuario_id: u.id })).status).toBe(200);
    expect(await status((await entrar(c.email, NOVA)).token_sessao)).toBe(200);
  });

  test("sessão não se renova para sempre: depois de 12 horas pede a senha", async () => {
    const { conta, perfil } = JSON.parse(Buffer.from(g.a1.token.split(".")[1], "base64url"));
    const comInicio = (h) => jwt({ conta, perfil, sid: crypto.randomUUID(), inicio: daqui(-h * 3600), sub: g.a1.id, iss: "tickets-api", iat: daqui(-60), exp: daqui(600) }, SEGREDO_SESSAO);
    const recente = await ok(api("POST", "/auth/renovar", comInicio(11)));
    expect(JSON.parse(Buffer.from(recente.token_sessao.split(".")[1], "base64url")).inicio, "renovar não recomeça a contagem").toBeLessThan(daqui(-10 * 3600));
    expect((await api("POST", "/auth/renovar", comInicio(13))).status).toBe(401);
  });

  test("força bruta trocando de endereço: o e-mail é protegido depois de 20 senhas erradas", async () => {
    const c = await clienteComLogin("alvo");
    const respostas = await Promise.all(Array.from({ length: 30 }, (_, i) => publico("/auth/login", { tipo: "cliente", email: c.email, senha: `errada-${i}` })));
    expect(respostas.filter((r) => r.status === 401)).toHaveLength(20);
    expect(respostas.filter((r) => r.status === 429)).toHaveLength(10);
    // quem já estava dentro não é afetado, e os outros e-mails entram normalmente
    expect(await status(c.token)).toBe(200);
    const outro = await clienteComLogin("vizinho");
    expect(await status((await entrar(outro.email)).token_sessao)).toBe(200);
  });

  test("muitos envios de arquivo ao mesmo tempo não enchem a memória do servidor", async () => {
    // O sistema de teste aceita 30 MB somados (TICKETS_MEMORIA_ENVIOS_MB). O primeiro envio fica parado no meio, com 18 MB.
    const MB = 1024 * 1024, png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    const inicio = Buffer.concat([Buffer.from('--corte\r\nContent-Disposition: form-data; name="arquivo"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n'), png]);
    const u = new URL(`${API}/tickets/${g.tA1.id}/anexos`);
    let parado;
    const fimDoParado = new Promise((feito, falhou) => {
      parado = http.request({ host: u.hostname, port: u.port, path: u.pathname, method: "POST", headers: { Authorization: `Bearer ${g.a1.token}`, "Content-Type": "multipart/form-data; boundary=corte" } }, (r) => { r.resume().on("end", () => feito(r.statusCode)); });
      parado.on("error", falhou);
    });
    await new Promise((r) => parado.write(Buffer.concat([inicio, Buffer.alloc(18 * MB)]), r));
    const enviar = () => api("POST", `/tickets/${g.tA1.id}/anexos`, g.a1.token, arquivo("b.png", "image/png", Buffer.concat([png, Buffer.alloc(14 * MB)])));
    await expect.poll(async () => (await enviar()).status).toBe(429);
    expect(await status(g.a1.token), "o resto do sistema continua").toBe(200);
    parado.end("\r\n--corte--\r\n");
    expect(await fimDoParado).toBe(201);
    expect((await enviar()).status, "a memória foi devolvida").toBe(201);
    // envio cancelado no meio também devolve a memória
    for (let i = 0; i < 2; i++) {
      const cancelado = http.request({ host: u.hostname, port: u.port, path: u.pathname, method: "POST", headers: { Authorization: `Bearer ${g.a1.token}`, "Content-Type": "multipart/form-data; boundary=corte" } });
      cancelado.on("error", () => {});
      await new Promise((r) => cancelado.write(Buffer.concat([inicio, Buffer.alloc(18 * MB)]), r));
      await expect.poll(async () => (await enviar()).status).toBe(429);
      cancelado.destroy();
      await expect.poll(async () => (await enviar()).status, "o cancelado devolveu a memória").toBe(201);
    }
  });
});

test.describe("Ataques específicos", () => {
  test("painel da plataforma e consulta de CNPJ não aceitam sessão comum nem token inventado", async () => {
    const dados = { sub: UUID_QUALQUER, plataforma: true, iss: "tickets-api:plataforma", exp: daqui(600) };
    const tokens = { operador: g.op.token, cliente: g.a1.token, "token da conta": TOKEN_CONTA, "sem assinatura": jwt(dados, null, { alg: "none" }), "segredo errado": jwt(dados, "plataforma"), nenhum: null };
    const rotas = [["GET", "/plataforma/sessao"], ["POST", "/plataforma/renovar"], ["GET", "/plataforma/contas"], ["GET", `/plataforma/contas/${CONTA_ID}`],
      ["POST", "/plataforma/contas", { nome: "Conta do invasor", cnpj: "11222333000181", dono_email: "invasor@exemplo.com", dono_nome: "Invasor" }], ["POST", `/plataforma/contas/${CONTA_ID}/convite-dono`, { email: "invasor@exemplo.com" }]];
    for (const [nome, token] of Object.entries(tokens))
      for (const [metodo, caminho, corpo] of rotas)
        expect((await api(metodo, caminho, token, corpo)).status, `${nome}: ${metodo} ${caminho}`).toBe(401);
    expect((await sql`select count(*)::int as n from tickets.contas where nome = 'Conta do invasor'`)[0].n).toBe(0);
    expect((await api("POST", "/cnpj/consultar", null, { cnpj: "11222333000181" })).status).toBe(401);
    expect((await api("POST", "/cnpj/consultar", g.a1.token, { cnpj: "11222333000181" })).status).toBe(403);
    // escolher empresa com identidade falsa, ou com a sessão no lugar da identidade
    for (const token of [jwt({ sub: UUID_QUALQUER, email: "a@exemplo.com", iss: "tickets-api:identidade", exp: daqui(600) }, null, { alg: "none" }), g.a1.token, "", null])
      expect((await api("POST", "/auth/escolher", null, { token_identidade: token, usuario_id: g.op.id })).status).toBe(401);
    // HEAD passa pelo mesmo controle do GET
    for (const caminho of ["/me", "/tickets", "/admin/equipe", "/exportar/backup"])
      expect((await fetch(`${API}${caminho}`, { method: "HEAD" })).status, caminho).toBe(401);
  });

  test("não dá para puxar para si o que é de outro: pasta, documento, anexo e contato", async () => {
    const modelo = await ok(api("POST", "/documentos/modelo/pastas", g.op.token, { nome: `Notas ${crypto.randomUUID().slice(0, 6)}` }), 201);
    await api("GET", "/meus-documentos", g.a1.token); // a primeira visita cria as pastas do modelo
    await api("GET", "/meus-documentos", g.b.token);
    const pastaDe = async (empresa) => (await sql`select id from tickets.pastas_documentos where empresa_cliente_id = ${empresa} and nome = ${modelo.nome}`)[0]?.id;
    const pastaA = await pastaDe(g.empresaA), pastaB = await pastaDe(g.empresaB);
    expect(pastaA && pastaB && pastaA !== pastaB).toBeTruthy();
    const doc = (await ok(api("POST", `/pastas-documentos/${pastaA}/arquivos`, g.a1.token, arquivo("meu.txt")), 201)).dados[0];
    // mandar o próprio documento para a pasta de outra empresa, ou trazer pasta alheia para dentro da sua
    expect((await api("PATCH", `/documentos/${doc.id}`, g.a1.token, { pasta_id: pastaB })).status).toBeGreaterThanOrEqual(400);
    expect((await api("POST", `/empresas-clientes/${g.empresaA}/pastas`, g.op.token, { nome: "Dentro da B", pai_id: pastaB })).status).toBeGreaterThanOrEqual(400);
    expect((await api("PATCH", `/pastas-documentos/${pastaA}`, g.op.token, { pai_id: pastaB })).status).toBeGreaterThanOrEqual(400);
    expect((await sql`select pasta_id from tickets.documentos where id = ${doc.id}`)[0].pasta_id).toBe(pastaA);
    // anexo solto de outra pessoa não entra na minha mensagem, e eu não o baixo
    const anexo = (await ok(api("POST", `/tickets/${g.tA1.id}/anexos`, g.a1.token, arquivo("particular.txt")), 201)).dados[0];
    for (const [quem, t] of [[g.b, g.tB], [g.a2, g.tA2]]) {
      expect((await api("POST", `/tickets/${t.id}/mensagens`, quem.token, { corpo: "com o anexo do vizinho", anexo_ids: [anexo.id] })).status).toBe(400);
      expect((await api("GET", `/anexos/${anexo.id}`, quem.token)).status).toBe(404);
    }
    expect((await api("GET", `/anexos/${anexo.id}`, g.x.token)).status).toBe(404);
    // contato aberto em nome de outro cliente
    const { dados: assuntos } = await ok(api("GET", "/contatos/assuntos", g.a1.token));
    const f = new FormData();
    for (const [k, v] of Object.entries({ assunto_id: assuntos.find((a) => a.pede_briefing).id, briefing: "Contato com campos a mais.", cliente_id: g.b.id, empresa_cliente_id: g.empresaB,
      responsavel_id: g.a1.id, status: "resolvido", conta_id: UUID_QUALQUER })) f.append(k, v);
    const r = await api("POST", "/contatos", g.a1.token, f);
    if (r.status < 400) {
      const [c] = await sql`select cliente_id, empresa_cliente_id, conta_id, status::text, responsavel_id from tickets.contatos where id = ${r.corpo.id}`;
      expect(c.cliente_id).toBe(g.a1.id);
      expect(c.empresa_cliente_id).toBe(g.empresaA);
      expect(c.conta_id).toBe(CONTA_ID);
      expect(c.status).not.toBe("resolvido");
      expect(c.responsavel_id).not.toBe(g.a1.id);
    }
  });

  test("resposta por e-mail: aviso repetido, remetente de fora e endereço adivinhado não entram no chamado", async () => {
    const { tokenDoChamado } = await import("../servidor/emailEntrada.js");
    const { chegaEmail, DOMINIO_ENTRADA } = await import("./apoio.mjs");
    // o endereço de resposta de verdade, como chega no e-mail do cliente
    const emails = await emailsDe(() => ok(api("POST", `/tickets/${g.tA1.id}/mensagens`, g.enc.token, { corpo: "Pode responder por e-mail.", tipo: "publica" }), 201));
    const para = emails.find((e) => e.para === g.a1.email).responderPara;
    expect(para).toMatch(/^chamado\+[a-z2-7]{26}@/);
    const mensagens = async () => (await sql`select count(*)::int as n from tickets.ticket_mensagens where ticket_id = ${g.tA1.id}`)[0].n;
    const antes = await mensagens();
    const mesmo = { email_id: crypto.randomUUID(), message_id: `<${crypto.randomUUID()}@mail.exemplo.com>`, text: "Resposta legítima do cliente." };
    await chegaEmail(g.a1.email, para, mesmo);
    expect(await mensagens(), "o endereço de resposta funciona para o dono do chamado").toBe(antes + 1);
    await chegaEmail(g.a1.email, para, mesmo); // o mesmo aviso, reenviado por quem o capturou
    await chegaEmail(g.b.email, para, { text: "Cliente de outra empresa que descobriu o endereço." });
    await chegaEmail("invasor@fora.exemplo.com", para, { text: "Desconhecido que descobriu o endereço." });
    await chegaEmail(g.a1.email, para, { text: "Remetente falsificado.", authentication: { dmarc: { result: "fail" } } });
    await chegaEmail(g.a1.email, `chamado+${"a".repeat(26)}@${DOMINIO_ENTRADA}`, { text: "Endereço adivinhado." });
    await chegaEmail(g.a1.email, `chamado+${tokenDoChamado("outro-segredo", CONTA_ID, g.tA1.id)}@${DOMINIO_ENTRADA}`, { text: "Endereço de outro segredo." });
    expect(await mensagens()).toBe(antes + 1);
    const tudo = await sql`select corpo from tickets.ticket_mensagens where ticket_id in (${g.tA1.id}, ${g.tA2.id}, ${g.tB.id})`;
    expect(tudo.map((m) => m.corpo).join("\n")).not.toMatch(/descobriu o endereço|falsificado|adivinhado|outro segredo/);
  });

  test("corpo feito para confundir o servidor não muda permissão nem derruba nada", async () => {
    const veneno = JSON.parse('{"__proto__":{"sistema":true,"permissoes":["admin.equipe"],"perfil":"gestor"},"constructor":{"prototype":{"sistema":true}},"toString":"x","length":-1}');
    for (const [metodo, caminho] of [["PUT", "/admin/conta"], ["PUT", "/admin/politicas"], ["PUT", "/admin/seguranca"], ["PUT", "/admin/inativos"], ["PUT", "/configuracoes"], ["PUT", "/admin/distribuicao"],
      ["POST", "/tickets"], ["PATCH", `/tickets/${g.tA1.id}`], ["POST", "/artigos"], ["POST", "/chatbots"], ["POST", "/relatorios-personalizados"], ["POST", "/relatorios-personalizados/previa"]])
      expect((await api(metodo, caminho, g.op.token, { ...veneno, assunto: veneno, descricao: [veneno], campos_extras: veneno })).status, `${metodo} ${caminho}`).toBeLessThan(500);
    expect((await api("GET", "/admin/equipe", g.colab.token)).status).toBe(403);
    expect((await api("GET", "/admin/equipe", g.a1.token)).status).toBe(403);
    expect((await api("GET", "/tickets", null)).status).toBe(401);
    expect((await fetch(`${API}/saude`)).status).toBeLessThan(600);
  });

  test("texto feito para travar o servidor é respondido rápido", async () => {
    const lentos = [];
    const medir = async (nome, pedido) => { const i = Date.now(); const r = await pedido(); if (Date.now() - i > 3000 || r.status >= 500) lentos.push(`${nome}: ${Date.now() - i} ms, ${r.status}`); };
    const ip = { "X-Forwarded-For": "203.0.113.90" };
    for (const email of [`${"a".repeat(60000)}@`, `${"a.".repeat(30000)}@${"b.".repeat(30000)}`, `a@${"a-".repeat(40000)}.com`, `${"\"".repeat(30000)}@x.com`, `a@a.${"a".repeat(60000)}!`])
      await medir(`login ${email.slice(0, 12)}`, () => fetch(`${API}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", ...ip }, body: JSON.stringify({ tipo: "cliente", email, senha: "x" }) }));
    for (const corpo of ["1 ".repeat(9000), "4111 1111 ".repeat(1900), `senha: ${"a ".repeat(9000)}`, "a@".repeat(9000), `${"<".repeat(9000)}${">".repeat(9000)}`, "\n> ".repeat(6000), `${"=".repeat(19000)}`, "000.000.000-".repeat(1600)])
      await medir(`mensagem ${corpo.slice(0, 10)}`, () => api("POST", `/tickets/${g.tA1.id}/mensagens`, g.a1.token, { corpo }));
    for (const busca of ["%".repeat(5000), "a".repeat(100000), "_%".repeat(3000)])
      await medir(`busca ${busca.slice(0, 6)}`, () => api("GET", `/tickets?busca=${encodeURIComponent(busca)}`, g.op.token));
    expect(lentos).toEqual([]);
  });

  test("Colaborador sem o cargo de chamados não lê chamado dos outros; conta desligada perde o acesso", async () => {
    expect([403, 404]).toContain((await api("GET", `/tickets/${g.tA1.id}`, g.colab.token)).status);
    expect((await ok(api("GET", "/tickets?por_pagina=100", g.colab.token))).dados.map((t) => t.id)).not.toContain(g.tA1.id);
    const [{ id: outra }] = await sql`select conta_id as id from tickets.usuarios where id = ${g.x.id}`;
    await sql`update tickets.contas set ativa = false where id = ${outra}`;
    try {
      for (const token of [g.x.token, g.xEquipe.token, TOKEN_OUTRA_CONTA])
        expect((await api("GET", "/tickets", token)).status).toBe(401);
    } finally {
      await sql`update tickets.contas set ativa = true where id = ${outra}`;
    }
  });

  test("conversa do chat de outro cliente fica fora do alcance", async () => {
    const cfg = await ok(api("GET", "/admin/chat-config", g.op.token));
    const liga = await api("PUT", "/admin/chat-config", g.op.token, { ...cfg, ativo: true, chatbot_id: null, dias: [0, 1, 2, 3, 4, 5, 6], horario_inicio: "00:00", horario_fim: "23:59" });
    const inicio = liga.status < 400 ? await api("POST", "/chat/iniciar", g.a1.token) : liga;
    test.skip(inicio.status >= 400, `chat desligado nesta conta (${inicio.status})`);
    try {
      const id = inicio.corpo.chat.id;
      await api("POST", `/chat/${id}/mensagens`, g.a1.token, { corpo: "Mensagem particular do chat." });
      const acoes = [["GET", `/chat/${id}`], ["POST", `/chat/${id}/mensagens`, { corpo: "invadi" }], ["POST", `/chat/${id}/encerrar`], ["POST", `/chat/${id}/avaliar`, { nota: 1 }],
        ["GET", `/chats/${id}`], ["POST", `/chats/${id}/aceitar`], ["POST", `/chats/${id}/mensagens`, { corpo: "invadi" }], ["POST", `/chats/${id}/encerrar`], ["POST", `/chats/${id}/converter`, {}]];
      for (const invasor of [g.b, g.a2, g.x, g.xEquipe])
        expect(await tentar(invasor, acoes)).toEqual([]);
      expect(JSON.stringify((await api("GET", "/chat/ativo", g.b.token)).corpo)).not.toContain("particular");
    } finally {
      await api("PUT", "/admin/chat-config", g.op.token, cfg);
    }
  });
});
