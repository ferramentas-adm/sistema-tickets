// Data esperada pelo cliente, prorrogação do prazo e resposta por e-mail (decisão 0020).
//   node --test tests/api/tramites.test.mjs
// Os testes de e-mail precisam de: servidor com EMAIL_ENTRADA_PROVEDOR=falso e EMAIL_ENTRADA_DOMINIO, o
// mesmo EMAIL_WEBHOOK_SEGREDO aqui e no servidor, e TESTE_DB_URL (para ler o token do chamado). Sem isso, são pulados.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import postgres from "postgres";
import { api, aquecer, BASE, login, sufixo, TOKEN_CONTA, TOKEN_OUTRA_CONTA } from "./_comum.mjs";

const EMPRESA = `tr-${sufixo}`;
const OUTRA_EMPRESA = `tr-o-${sufixo}`;
const SEGREDO = process.env.EMAIL_WEBHOOK_SEGREDO ?? "";
const CRON = process.env.TESTE_CRON_SEGREDO ?? "cron_local_teste_0123456789abcdef0123";
const DB = process.env.TESTE_DB_URL;
const g = {};
const sql = DB ? postgres(DB, { prepare: false, max: 1, onnotice: () => {} }) : null;

const dia = (n) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + n * 86_400_000));
const emDias = (n) => new Date(Date.now() + n * 86_400_000).toISOString();
const ver = async (id, token = TOKEN_CONTA) => (await api("GET", `/tickets/${id}`, token)).corpo;
const JUSTIFICATIVA = "O fornecedor pediu mais dois dias para liberar o acesso.";

async function abrir(extra = {}, token = g.cliente.token) {
  const r = await api("POST", "/tickets", token, { assunto: `Trâmite ${crypto.randomUUID().slice(0, 8)}`, descricao: "Preciso de ajuda com isso, por favor.", ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return r.corpo;
}
/** Chamado em atendimento, com a Ana como responsável. */
async function emAtendimento(extra) {
  const { id } = await abrir(extra);
  assert.equal((await api("PATCH", `/tickets/${id}`, TOKEN_CONTA, { responsavel_id: g.ana.id, status: "em_atendimento" })).status, 200);
  return id;
}

before(async () => {
  await aquecer();
  const emp = await api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: [{ id_externo: EMPRESA, nome: `Trâmites ${sufixo}` }, { id_externo: OUTRA_EMPRESA, nome: `Outra ${sufixo}` }] });
  assert.equal(emp.status, 200, JSON.stringify(emp.corpo));
  const pessoas = { ana: ["atendente"], bia: ["atendente"], operador: ["operador"], cliente: ["cliente", EMPRESA], colega: ["cliente", EMPRESA], deFora: ["cliente", OUTRA_EMPRESA] };
  for (const [nome, [perfil, empresa]] of Object.entries(pessoas)) {
    const s = await login(`tr-${nome}-${sufixo}`.toLowerCase(), perfil, empresa);
    g[nome] = { token: s.token_sessao, id: s.usuario.id, email: `tr-${nome}-${sufixo}@exemplo.com`.toLowerCase() };
  }
});
after(() => sql?.end());

// ---------------------------------------------------------------- data esperada pelo cliente

test("data esperada: opcional, de hoje a 1 ano, e não muda o prazo", async () => {
  for (const ruim of [dia(-1), dia(370), "20/12/2026", "2026-02-31", 5]) {
    const r = await api("POST", "/tickets", g.cliente.token, { assunto: "Data inválida", descricao: "Texto de teste.", expectativa_cliente_em: ruim });
    assert.equal(r.status, 400, `${ruim}: ${JSON.stringify(r.corpo)}`);
    assert.equal(r.corpo.erro.campo, "expectativa_cliente_em");
  }
  const sem = await abrir();
  const com = await abrir({ expectativa_cliente_em: dia(0) });
  assert.ok(Math.abs(Date.parse(sem.sla_vence_em) - Date.parse(com.sla_vence_em)) < 60_000);
  assert.equal((await ver(sem.id)).expectativa_cliente_em, null);
  for (const token of [TOKEN_CONTA, g.cliente.token]) assert.equal((await ver(com.id, token)).expectativa_cliente_em, dia(0));
});

test("data esperada: o time filtra e ordena por ela, e ninguém edita depois", async () => {
  const a = await abrir({ expectativa_cliente_em: dia(5) });
  const b = await abrir({ expectativa_cliente_em: dia(2) });
  const r = await api("GET", `/tickets?expectativa_de=${dia(1)}&expectativa_ate=${dia(6)}&ordenar=expectativa_cliente_em&empresa_id_externo=${EMPRESA}`, TOKEN_CONTA);
  assert.deepEqual(r.corpo.dados.map((t) => t.id), [b.id, a.id]);
  assert.equal((await api("GET", "/tickets?expectativa_de=amanha", TOKEN_CONTA)).corpo.erro.campo, "expectativa_de");
  await api("PATCH", `/tickets/${a.id}`, TOKEN_CONTA, { prioridade: "alta", expectativa_cliente_em: dia(9) });
  assert.equal((await ver(a.id)).expectativa_cliente_em, dia(5));
});

// ---------------------------------------------------------------- prorrogação

test("prorrogar: só o responsável ou o Operador", async () => {
  const id = await emAtendimento();
  const corpo = { vence_em: emDias(20), justificativa: JUSTIFICATIVA };
  assert.equal((await api("POST", `/tickets/${id}/prorrogar`, g.cliente.token, corpo)).status, 403);
  assert.equal((await api("POST", `/tickets/${id}/prorrogar`, g.bia.token, corpo)).status, 403, "todo Encarregado vê o chamado, mas ele não é o responsável");
  const semCargo = (await login(`tr-sem-cargo-${sufixo}`, "atendente", undefined, { semCargo: true })).token_sessao;
  assert.equal((await api("POST", `/tickets/${id}/prorrogar`, semCargo, corpo)).status, 404, "quem não vê o chamado não sabe que ele existe");
  // Vê todos os chamados, mas não é o responsável nem o Operador: 403.
  const papel = (await api("GET", "/admin/papeis", TOKEN_CONTA)).corpo.dados.find((p) => p.nome === "Atendente");
  const permissoes = (lista) => api("PUT", `/admin/papeis/${papel.id}`, TOKEN_CONTA, { permissoes: lista });
  assert.equal((await permissoes([...papel.permissoes, "chamados.ver_todos"])).status, 200);
  try {
    assert.equal((await api("POST", `/tickets/${id}/prorrogar`, semCargo, corpo)).status, 403);
  } finally {
    await permissoes(papel.permissoes);
  }
  assert.equal((await api("POST", `/tickets/${id}/prorrogar`, TOKEN_OUTRA_CONTA, corpo)).status, 404);
  const r = await api("POST", `/tickets/${id}/prorrogar`, g.ana.token, corpo);
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.sla.vence_em, corpo.vence_em);
  assert.equal((await api("POST", `/tickets/${id}/prorrogar`, g.operador.token, { ...corpo, vence_em: emDias(21) })).status, 200);
});

test("prorrogar: confere data, justificativa e situação", async () => {
  const id = await emAtendimento();
  const prorrogar = (o) => api("POST", `/tickets/${id}/prorrogar`, g.ana.token, { vence_em: emDias(20), justificativa: JUSTIFICATIVA, ...o });
  const atual = (await ver(id)).sla.vence_em;
  for (const vence_em of [undefined, "ontem", emDias(-1), atual, emDias(400)]) {
    const r = await prorrogar({ vence_em });
    assert.equal(r.status, 400, `${vence_em}: ${JSON.stringify(r.corpo)}`);
    assert.equal(r.corpo.erro.campo, "vence_em");
  }
  for (const justificativa of [undefined, "curta demais", "x".repeat(1001)]) assert.equal((await prorrogar({ justificativa })).corpo.erro.campo, "justificativa");
  const mascarado = await prorrogar({ justificativa: "O cliente mandou a senha: abc123 e falta testar." });
  assert.equal(mascarado.status, 200);
  assert.ok(mascarado.corpo.aviso);
  assert.ok(!JSON.stringify(await ver(id)).includes("abc123"));

  assert.equal((await api("POST", `/tickets/${id}/resolver`, g.ana.token, { mensagem: "Pronto." })).status, 200);
  assert.equal((await prorrogar({ vence_em: emDias(30) })).status, 409, "resolvido");
  assert.equal((await api("POST", `/tickets/${id}/confirmar`, g.cliente.token)).status, 200);
  assert.equal((await prorrogar({ vence_em: emDias(30) })).status, 409, "fechado");
});

test("prorrogar: guarda o prazo original, lista as mudanças e avisa o cliente", async () => {
  const id = await emAtendimento();
  const original = (await ver(id)).sla.vence_em;
  await api("POST", `/tickets/${id}/prorrogar`, g.ana.token, { vence_em: emDias(20), justificativa: JUSTIFICATIVA });
  await api("POST", `/tickets/${id}/prorrogar`, g.ana.token, { vence_em: emDias(25), justificativa: "Ainda falta a confirmação do fornecedor." });
  const t = await ver(id);
  assert.equal(t.sla.vence_original_em, original);
  assert.equal(t.sla.prorrogacoes, 2);
  assert.deepEqual(t.prorrogacoes.map((p) => p.vence_antes_em), [original, t.prorrogacoes[0].vence_depois_em]);
  assert.equal(t.eventos.filter((e) => e.tipo === "prazo_prorrogado").length, 2);

  const doCliente = await ver(id, g.cliente.token);
  assert.equal(doCliente.prorrogacoes[0].justificativa, JUSTIFICATIVA);
  assert.ok((await api("GET", "/notificacoes", g.cliente.token)).corpo.dados.some((n) => n.ticket_id === id && n.tipo === "prazo_prorrogado"));
});

test("prorrogar: a conta pode esconder o motivo do cliente", async () => {
  const cfg = await api("PUT", "/configuracoes", TOKEN_CONTA, { prorrogacao_visivel_cliente: false });
  assert.equal(cfg.status, 200, JSON.stringify(cfg.corpo));
  assert.equal(cfg.corpo.prorrogacao_visivel_cliente, false);
  try {
    const id = await emAtendimento();
    const vence_em = emDias(20);
    await api("POST", `/tickets/${id}/prorrogar`, g.ana.token, { vence_em, justificativa: JUSTIFICATIVA });
    const t = await ver(id, g.cliente.token);
    assert.equal(t.sla.vence_em, vence_em, "a previsão nova aparece");
    for (const oculto of ["prorrogac", "fornecedor", "original"]) assert.ok(!JSON.stringify(t).includes(oculto), oculto);
    assert.ok(!(await api("GET", "/notificacoes", g.cliente.token)).corpo.dados.some((n) => n.ticket_id === id && n.tipo === "prazo_prorrogado"));
  } finally {
    await api("PUT", "/configuracoes", TOKEN_CONTA, { prorrogacao_visivel_cliente: true });
  }
});

// ---------------------------------------------------------------- resposta por e-mail

const semEmail = (!SEGREDO || !DB) && "sem EMAIL_WEBHOOK_SEGREDO ou sem TESTE_DB_URL";
const DOMINIO = process.env.EMAIL_ENTRADA_DOMINIO ?? "entrada.exemplo.com";

function assinar(corpo, { segredo = SEGREDO, carimbo = String(Math.floor(Date.now() / 1000)) } = {}) {
  const id = `msg_${crypto.randomUUID()}`;
  const chave = Buffer.from(segredo.replace(/^whsec_/, ""), "base64");
  return { "svix-id": id, "svix-timestamp": carimbo, "svix-signature": `v1,${crypto.createHmac("sha256", chave).update(`${id}.${carimbo}.${corpo}`).digest("base64")}` };
}
async function webhook(dados, { cabecalhos, tipo = "email.received" } = {}) {
  const corpo = JSON.stringify({ type: tipo, created_at: new Date().toISOString(), data: dados });
  const r = await fetch(`${BASE}/webhooks/email`, { method: "POST", headers: { "Content-Type": "application/json", ...(cabecalhos ?? assinar(corpo)) }, body: corpo });
  return { status: r.status, corpo: await r.json() };
}
/** Esvazia a fila de e-mails (é no envio que o chamado ganha o token) e devolve o endereço de resposta. */
async function enderecoDoChamado(id) {
  for (let i = 0; i < 40; i++) {
    const r = await (await fetch(`${BASE}/interno/emails`, { method: "POST", headers: { "X-Tickets-Cron": CRON } })).json();
    if (!(r.enviados >= 50)) break;
  }
  const [t] = await sql`select email_token from tickets.tickets where id = ${id}`;
  assert.match(t.email_token ?? "", /^[a-z2-7]{26}$/);
  return `Suporte <chamado+${t.email_token}@${DOMINIO}>`;
}
const email = (para, o = {}) => ({
  email_id: crypto.randomUUID(), message_id: `<${crypto.randomUUID()}@exemplo.com>`, from: `Cliente <${g.cliente.email}>`, to: [para],
  subject: "Re: Chamado", text: "Segue a informação que faltava.\n\nEm qui., 17 de dez. de 2026 às 10:12, Suporte <s@exemplo.com> escreveu:\n\n> Nova resposta", headers: {}, attachments: [], ...o,
});

test("webhook: sem assinatura válida é recusado", { skip: semEmail }, async () => {
  const dados = email(`chamado+abc@${DOMINIO}`);
  assert.equal((await webhook(dados, { cabecalhos: {} })).status, 401);
  assert.equal((await webhook(dados, { cabecalhos: assinar("outro corpo") })).status, 401);
  const corpo = JSON.stringify({ type: "email.received", data: dados });
  assert.equal((await webhook(dados, { cabecalhos: assinar(corpo, { segredo: "whsec_b3V0cm8gc2VncmVkbw==" }) })).status, 401);
  assert.equal((await webhook(dados, { tipo: "email.bounced" })).corpo.status, "ignorado");
});

test("resposta por e-mail vira trâmite uma vez só e tira o chamado da espera", { skip: semEmail }, async () => {
  const id = await emAtendimento();
  await api("POST", `/tickets/${id}/mensagens`, g.ana.token, { corpo: "Qual é o navegador?", aguardar_cliente: true });
  assert.equal((await ver(id)).status, "aguardando_cliente");
  const dados = email(await enderecoDoChamado(id));
  const [a, b] = await Promise.all([webhook(dados), webhook(dados)]);
  assert.equal(a.status, 200, JSON.stringify(a.corpo));
  assert.equal(b.status, 200, JSON.stringify(b.corpo));
  assert.equal((await webhook(dados)).status, 200);
  assert.equal((await webhook({ ...dados, email_id: crypto.randomUUID() })).status, 200, "mesmo e-mail, outro aviso");
  const t = await ver(id);
  const recebidas = t.mensagens.filter((m) => m.origem === "email");
  assert.equal(recebidas.length, 1);
  assert.equal(recebidas[0].corpo, "Segue a informação que faltava.");
  assert.equal(recebidas[0].autor_id, g.cliente.id);
  assert.equal(t.status, "em_atendimento");
  assert.equal(t.sla.pausado, false);
});

test("resposta por e-mail: só de quem abriu; colega, desconhecido, outra empresa e token errado não", { skip: semEmail }, async () => {
  const id = await emAtendimento();
  const para = await enderecoDoChamado(id);
  assert.equal((await webhook(email(para, { from: g.cliente.email.toUpperCase(), text: "Sou eu e confirmo." }))).corpo.status, "processado");
  for (const from of [g.colega.email, "estranho@exemplo.com", g.deFora.email, g.ana.email])
    assert.deepEqual((await webhook(email(para, { from }))).corpo, { status: "recusado", motivo: "remetente_desconhecido" }, from);
  const falso = para.replace(/chamado\+./, (m) => m.slice(0, -1) + (m.endsWith("a") ? "b" : "a"));
  assert.equal((await webhook(email(falso))).corpo.motivo, "token_invalido");
  assert.equal((await webhook(email(para, { authentication: { spf: "pass", dmarc: "fail" } }))).corpo.motivo, "remetente_nao_confirmado");
  assert.equal((await ver(id)).mensagens.filter((m) => m.origem === "email").length, 1);
  assert.ok((await api("GET", "/notificacoes", g.ana.token)).corpo.dados.some((n) => n.ticket_id === id && n.tipo === "email_recusado"), "o responsável é avisado");

  const lista = await api("GET", "/emails-recebidos", TOKEN_CONTA);
  const doChamado = lista.corpo.dados.filter((e) => e.ticket?.id === id);
  assert.equal(doChamado.length, 5);
  assert.ok(doChamado.every((e) => e.status === "recusado" && e.motivo_texto && e.de));
  for (const quem of [g.ana, g.cliente]) assert.equal((await api("GET", "/emails-recebidos", quem.token)).status, 403);
  assert.equal((await api("GET", "/emails-recebidos", TOKEN_OUTRA_CONTA)).corpo.dados.length, 0);
});

test("resposta por e-mail: ignora automática, vazia e do próprio sistema", { skip: semEmail }, async () => {
  const id = await emAtendimento();
  const para = await enderecoDoChamado(id);
  const motivo = async (o) => (await webhook(email(para, o))).corpo;
  assert.deepEqual(await motivo({ headers: { "Auto-Submitted": "auto-replied" } }), { status: "ignorado", motivo: "resposta_automatica" });
  assert.deepEqual(await motivo({ text: "> Nova resposta\n> no chamado" }), { status: "ignorado", motivo: "sem_texto" });
  assert.deepEqual(await motivo({ from: `Suporte <algo@${DOMINIO}>` }), { status: "ignorado", motivo: "remetente_do_sistema" });
  assert.equal((await ver(id)).mensagens.filter((m) => m.origem === "email").length, 0);
});

test("resposta por e-mail: mascara segredo, aceita anexo válido e avisa do recusado", { skip: semEmail }, async () => {
  const id = await emAtendimento();
  const para = await enderecoDoChamado(id);
  const b64 = (s) => Buffer.from(s).toString("base64");
  const r = await webhook(email(para, {
    text: "Segue o arquivo. senha: segredo123",
    attachments: [
      { id: "a1", filename: "relatório.txt", content_type: "text/plain", size: 5, conteudo_base64: b64("dados") },
      { id: "a2", filename: "virus.exe", content_type: "application/octet-stream", size: 2, conteudo_base64: b64("MZ") },
      { id: "a3", filename: "pagina.txt", content_type: "text/plain", size: 13, conteudo_base64: b64("<html></html>") },
    ],
  }));
  assert.equal(r.corpo.status, "processado", JSON.stringify(r.corpo));
  const t = await ver(id);
  const m = t.mensagens.find((x) => x.origem === "email");
  assert.ok(!m.corpo.includes("segredo123") && m.corpo_mascarado);
  assert.match(m.corpo, /virus\.exe/);
  assert.match(m.corpo, /pagina\.txt/);
  const anexos = t.anexos.filter((a) => a.mensagem_id === m.id);
  assert.deepEqual(anexos.map((a) => a.nome_arquivo), ["relatório.txt"]);
  const link = await api("GET", `/anexos/${anexos[0].id}`, g.cliente.token);
  assert.equal(await (await fetch(link.corpo.url)).text(), "dados");
});

test("resposta por e-mail: não reabre o resolvido nem o fechado", { skip: semEmail }, async () => {
  const id = await emAtendimento();
  const para = await enderecoDoChamado(id);
  await api("POST", `/tickets/${id}/resolver`, g.ana.token, { mensagem: "Corrigido." });
  assert.deepEqual((await webhook(email(para, { text: "O erro voltou." }))).corpo, { status: "ignorado", motivo: "chamado_fechado" });
  let t = await ver(id);
  assert.equal(t.status, "resolvido");
  assert.ok(!JSON.stringify(t.mensagens).includes("O erro voltou."));

  await api("POST", `/tickets/${id}/confirmar`, g.cliente.token);
  assert.deepEqual((await webhook(email(para, { text: "Mais uma coisa." }))).corpo, { status: "ignorado", motivo: "chamado_fechado" });
  t = await ver(id);
  assert.equal(t.status, "fechado");
  assert.ok(!JSON.stringify(t.mensagens).includes("Mais uma coisa."));
  const [aviso] = await sql`select assunto, corpo from tickets.email_envios where ticket_id = ${id} order by criado_em desc limit 1`;
  assert.match(aviso.corpo, /abra um novo contato em https?:\/\//);
});

test("resposta por e-mail: o aviso de chamado encerrado sai uma vez por dia e também para quem só manda anexo", { skip: semEmail }, async () => {
  const id = await emAtendimento();
  const para = await enderecoDoChamado(id);
  await api("POST", `/tickets/${id}/resolver`, g.ana.token, { mensagem: "Corrigido." });
  await api("POST", `/tickets/${id}/confirmar`, g.cliente.token);
  const avisos = async () => (await sql`select count(*)::int as n from tickets.email_envios where ticket_id = ${id} and corpo like '%abra um novo contato em%'`)[0].n;

  const soAnexo = email(para, { text: "", attachments: [{ filename: "print.png", content_type: "image/png", content: "iVBORw0KGgo=" }] });
  assert.deepEqual((await webhook(soAnexo)).corpo, { status: "ignorado", motivo: "chamado_fechado" });
  assert.equal(await avisos(), 1);

  // Resposta automática sem os cabeçalhos do padrão: sem este limite, os dois lados responderiam um ao outro.
  for (let i = 0; i < 3; i++) assert.equal((await webhook(email(para, { text: "Estou de férias." }))).corpo.motivo, "chamado_fechado");
  assert.equal(await avisos(), 1);

  await sql`update tickets.email_envios set criado_em = now() - interval '25 hours' where ticket_id = ${id}`;
  await webhook(email(para, { text: "Ainda preciso de ajuda." }));
  assert.equal(await avisos(), 2);
});

test("resposta por e-mail: no máximo 20 por remetente em 10 minutos", { skip: semEmail }, async () => {
  const id = await emAtendimento();
  const para = await enderecoDoChamado(id);
  await sql`insert into tickets.emails_recebidos (conta_id, ticket_id, provedor_id, de, status)
    select conta_id, id, gen_random_uuid()::text, ${g.cliente.email}, 'processado' from tickets.tickets, generate_series(1, 20) where id = ${id}`;
  assert.deepEqual((await webhook(email(para))).corpo, { status: "ignorado", motivo: "limite_remetente" });
});

test("e-mail para o cliente: endereço de resposta, conversa única e nunca a nota interna", { skip: semEmail }, async () => {
  const id = await emAtendimento();
  await api("POST", `/tickets/${id}/mensagens`, g.ana.token, { corpo: "NOTA-SECRETA do time", tipo: "nota_interna" });
  await api("POST", `/tickets/${id}/mensagens`, g.ana.token, { corpo: "Resposta ao cliente." });
  const para = await enderecoDoChamado(id);
  const envios = await sql`select id, para, assunto, corpo, conversa_id from tickets.email_envios where ticket_id = ${id} and para = ${g.cliente.email} order by criado_em`;
  assert.ok(envios.length >= 2);
  assert.equal(new Set(envios.map((e) => e.assunto)).size, 1);
  assert.ok(!JSON.stringify(envios).includes("NOTA-SECRETA"));
  assert.ok(!JSON.stringify(await ver(id, g.cliente.token)).includes("NOTA-SECRETA"));

  const caixa = process.env.MAILPIT_URL && (await (await fetch(`${process.env.MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`subject:"${envios[0].assunto}"`)}`)).json()).messages;
  if (!caixa?.[0]?.Headers) return; // o Mailpit de verdade não devolve os cabeçalhos na busca
  const doCliente = caixa.filter((m) => m.To[0].Address === g.cliente.email);
  const primeira = `<${envios[0].id}@${DOMINIO}>`;
  for (const m of doCliente) {
    assert.ok(para.includes(m.ReplyTo[0].Email));
    assert.equal(m.Headers["Auto-Submitted"], "auto-generated");
    if (m.Headers["Message-ID"] !== primeira) assert.equal(m.Headers.References, primeira);
  }
  const doTime = caixa.find((m) => m.To[0].Address !== g.cliente.email);
  assert.equal(doTime?.ReplyTo, undefined, "só o cliente responde por e-mail");
});
