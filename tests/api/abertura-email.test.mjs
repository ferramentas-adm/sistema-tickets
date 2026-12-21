// Chamado aberto por e-mail, conversa por e-mail e prioridade pelo Helum (decisão 0028).
//   node --test tests/api/abertura-email.test.mjs
// Precisa de: servidor com EMAIL_ENTRADA_PROVEDOR=falso, EMAIL_ENTRADA_DOMINIO e EMAIL_WEBHOOK_SEGREDO (o mesmo aqui),
// HELUM_API_URL=http://127.0.0.1:47999 e HELUM_API_CHAVE=chave_helum_teste (o Helum falso deste arquivo) e TESTE_DB_URL
// (o mesmo banco do servidor). Sem isso, os testes são pulados.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import postgres from "postgres";
import { api, aquecer, BASE, CONTA_ID, login, OUTRA_CONTA_ID, sufixo, TOKEN_CONTA } from "./_comum.mjs";

const SEGREDO = process.env.EMAIL_WEBHOOK_SEGREDO ?? "";
const DB = process.env.TESTE_DB_URL;
const CRON = process.env.TESTE_CRON_SEGREDO ?? "cron_local_teste_0123456789abcdef0123";
const DOMINIO = process.env.EMAIL_ENTRADA_DOMINIO ?? "entrada.exemplo.com";
const PORTA_HELUM = 47999;
const CHAVE_HELUM = "chave_helum_teste";
const pular = (!SEGREDO || !DB) && "sem EMAIL_WEBHOOK_SEGREDO ou sem TESTE_DB_URL";
const sql = DB ? postgres(DB, { prepare: false, max: 1, onnotice: () => {} }) : null;
const ENDERECO = `cancelamento-${sufixo}@${DOMINIO}`;
const g = {};

// ---------------------------------------------------------------- Helum falso

const helum = { top: new Set(), ruins: new Set(), fora: false, pedidos: [] };
const servidorHelum = http.createServer((req, res) => {
  const cnpj = decodeURIComponent(req.url.split("/").pop());
  helum.pedidos.push({ url: req.url, autorizacao: req.headers.authorization });
  if (req.headers.authorization !== `Bearer ${CHAVE_HELUM}`)
    return res.writeHead(401).end();
  if (helum.fora)
    return res.writeHead(503).end();
  if (helum.ruins.has(cnpj))
    return res.writeHead(400).end();
  if (!req.url.startsWith("/integracoes/clivdesk/clientes/") || cnpj.startsWith("00"))
    return res.writeHead(404, { "Content-Type": "application/json" }).end('{"erro":"nao_encontrado"}');
  res.writeHead(200, { "Content-Type": "application/json" })
    .end(JSON.stringify({ data: { cnpj, cliente_top: helum.top.has(cnpj), atualizado_em: new Date().toISOString() } }));
});

/** CNPJ válido com os 12 primeiros dígitos dados. */
function cnpj(base) {
  const dv = (s) => {
    const pesos = s.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const r = [...s].reduce((t, c, i) => t + Number(c) * pesos[i], 0) % 11;
    return r < 2 ? "0" : String(11 - r);
  };
  const d1 = dv(base);
  return base + d1 + dv(base + d1);
}
const novoCnpj = () => cnpj(String(10 + crypto.randomInt(89)) + String(crypto.randomInt(1e9)).padStart(9, "0") + "1");

// ---------------------------------------------------------------- webhook

function assinar(corpo) {
  const id = `msg_${crypto.randomUUID()}`, carimbo = String(Math.floor(Date.now() / 1000));
  const chave = Buffer.from(SEGREDO.replace(/^whsec_/, ""), "base64");
  return { "svix-id": id, "svix-timestamp": carimbo, "svix-signature": `v1,${crypto.createHmac("sha256", chave).update(`${id}.${carimbo}.${corpo}`).digest("base64")}` };
}
async function webhook(dados) {
  const corpo = JSON.stringify({ type: "email.received", created_at: new Date().toISOString(), data: dados });
  const r = await fetch(`${BASE}/webhooks/email`, { method: "POST", headers: { "Content-Type": "application/json", ...assinar(corpo) }, body: corpo });
  return { status: r.status, corpo: await r.json() };
}
/** E-mail que chega encaminhado pelo Gmail: o Para continua o original e o endereço do Resend vem em received_for. */
const email = (de, o = {}) => ({
  email_id: crypto.randomUUID(), message_id: `<${crypto.randomUUID()}@mail.gmail.com>`, from: `Cliente <${de}>`,
  to: ["Suporte <joaquim@empresa.exemplo>"], received_for: [ENDERECO], subject: "Cancelamento do contrato",
  text: "Quero cancelar o contrato a partir do mês que vem.\n\n--\nFulano\nEmpresa", headers: {}, attachments: [], ...o,
});
const b64 = (s) => Buffer.from(s).toString("base64");

async function esvaziarFila() {
  for (let i = 0; i < 40; i++) {
    const r = await (await fetch(`${BASE}/interno/emails`, { method: "POST", headers: { "X-Tickets-Cron": CRON } })).json();
    if (!(r.enviados >= 50)) break;
  }
}
const chamadoDoEmail = async (emailId) => (await sql`
  select t.* from tickets.emails_recebidos r join tickets.tickets t on t.id = r.ticket_id where r.provedor_id = ${emailId}`)[0];
const ver = async (id) => (await api("GET", `/tickets/${id}`, TOKEN_CONTA)).corpo;
const avisos = async (para) => (await sql`select count(*)::int as n from tickets.email_envios where aviso is not null and para = ${para}`)[0].n;

/** Empresa nova com um cliente, CNPJ válido e, se pedido, cliente top no Helum. */
async function empresa(nome, { top = false } = {}) {
  const idExterno = `ae-${nome}-${sufixo}`;
  const r = await api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: [{ id_externo: idExterno, nome: `${nome} ${sufixo}` }] });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const s = await login(`ae-${nome}-cli-${sufixo}`.toLowerCase(), "cliente", idExterno);
  const doc = novoCnpj();
  await sql`update tickets.empresas_clientes set cnpj = ${doc} where conta_id = ${CONTA_ID} and id_externo = ${idExterno}`;
  if (top)
    helum.top.add(doc);
  return { id: s.usuario.empresa_cliente_id, cnpj: doc, cliente: { id: s.usuario.id, token: s.token_sessao, email: `ae-${nome}-cli-${sufixo}@exemplo.com`.toLowerCase() } };
}

before(async () => {
  if (pular)
    return;
  await new Promise((ok) => servidorHelum.listen(PORTA_HELUM, "127.0.0.1", ok));
  await aquecer();
  // O que scripts/configurar-abertura-email.mjs faz: categoria Cancelamento, endereço e Helum ligado.
  const [cat] = await sql`
    insert into tickets.categorias (conta_id, nome, nivel_padrao, fila_padrao_id, prioridade_padrao, prioridade_cliente_top, ordem)
    select ${CONTA_ID}, 'Cancelamento', 'N1', f.id, 'urgente', 'critica', 99 from tickets.filas f
    where f.conta_id = ${CONTA_ID} and f.nivel = 'N1' order by f.criado_em limit 1
    on conflict (conta_id, nome) do update set prioridade_padrao = 'urgente', prioridade_cliente_top = 'critica'
    returning id`;
  await sql`insert into tickets.enderecos_abertura (conta_id, endereco, categoria_id) values (${CONTA_ID}, ${ENDERECO}, ${cat.id})`;
  await sql`update tickets.configuracoes_conta set helum_ativo = true where conta_id = ${CONTA_ID}`;
  g.categoria = cat.id;
  g.ana = await login(`ae-ana-${sufixo}`, "atendente");
  g.operador = await login(`ae-op-${sufixo}`, "operador");
  g.comum = await empresa("comum");
  g.top = await empresa("top", { top: true });
});
after(async () => {
  servidorHelum.closeAllConnections();
  servidorHelum.close();
  await sql?.end();
});

// ---------------------------------------------------------------- 1, 2 e 3: abertura e prioridade

test("1. cliente cadastrado: abre Urgente com o assunto, o texto, os anexos e a confirmação [#N]", { skip: pular }, async () => {
  const dados = email(g.comum.cliente.email.toUpperCase(), {
    subject: "Enc: Cancelamento do contrato [#999999]",
    attachments: [{ id: "a1", filename: "contrato.txt", content_type: "text/plain", size: 5, conteudo_base64: b64("dados") }],
  });
  const r = await webhook(dados);
  assert.equal(r.corpo.status, "processado", JSON.stringify(r.corpo));
  const t = await ver(r.corpo.ticket.id);
  assert.equal(t.numero, r.corpo.ticket.numero);
  assert.equal(t.assunto, "Cancelamento do contrato");
  assert.equal(t.descricao, "Quero cancelar o contrato a partir do mês que vem.");
  assert.equal(t.prioridade, "urgente");
  assert.equal(t.origem, "email");
  assert.equal(t.email_origem, g.comum.cliente.email);
  assert.equal(t.cliente_top, false);
  assert.equal(t.empresa_cliente.cnpj, g.comum.cnpj);
  assert.equal(t.aberto_por.id, g.comum.cliente.id);
  assert.equal(t.categoria.id, g.categoria);
  assert.deepEqual(t.anexos.map((a) => [a.nome_arquivo, a.mensagem_id]), [["contrato.txt", null]], "anexo da abertura");
  assert.ok(t.eventos.some((e) => e.tipo === "criado" && e.dados.motivo === `Criado por e-mail enviado para ${ENDERECO}`));

  const [conf] = await sql`select assunto, corpo, em_resposta_a, status from tickets.email_envios where ticket_id = ${t.id} and para = ${g.comum.cliente.email}`;
  assert.equal(conf.assunto, `[#${t.numero}] Cancelamento do contrato`);
  assert.match(conf.corpo, new RegExp(`Recebemos o seu chamado #${t.numero}`));
  assert.equal(conf.em_resposta_a, dados.message_id, "mesma conversa do e-mail do cliente");
  // Quem cuida do cliente fica sabendo na hora (sino e e-mail da equipe).
  assert.ok((await sql`select 1 from tickets.notificacoes where ticket_id = ${t.id} and tipo in ('chamado_aberto', 'atribuido') and usuario_id <> ${g.comum.cliente.id}`).length);
  // A tela pode filtrar pela origem.
  const lista = await api("GET", "/tickets?origem=email&prioridade=urgente&por_pagina=100", TOKEN_CONTA);
  assert.ok(lista.corpo.dados.some((x) => x.id === t.id));
  assert.ok(!(await api("GET", "/tickets?origem=tela&por_pagina=100", TOKEN_CONTA)).corpo.dados.some((x) => x.id === t.id));
  // O cliente não vê CNPJ, e-mail de origem nem cliente top.
  const doCliente = (await api("GET", `/tickets/${t.id}`, g.comum.cliente.token)).corpo;
  assert.equal(doCliente.cliente_top, undefined);
  assert.equal(doCliente.email_origem, undefined);
});

test("2. cliente top no Helum: abre Crítica, e a chave nunca vai para outro lugar", { skip: pular }, async () => {
  helum.pedidos.length = 0;
  const r = await webhook(email(g.top.cliente.email));
  const t = await ver(r.corpo.ticket.id);
  assert.equal(t.prioridade, "critica");
  assert.equal(t.cliente_top, true);
  assert.deepEqual(helum.pedidos.map((p) => p.url), [`/integracoes/clivdesk/clientes/${g.top.cnpj}`]);
  // Consultado há menos de 24 horas: não pergunta de novo.
  await webhook(email(g.top.cliente.email, { subject: "Outro cancelamento" }));
  assert.equal(helum.pedidos.length, 1);
  // A tela também: abrir pelo portal na mesma categoria dá Crítica.
  const tela = await api("POST", "/tickets", g.top.cliente.token, { categoria_id: g.categoria, assunto: "Cancelar pela tela", descricao: "Quero cancelar pela tela." });
  assert.equal(tela.corpo.prioridade, "critica");
});

test("3. Helum fora do ar: abre Urgente na hora; a rotina depois sobe para Crítica e registra o motivo", { skip: pular }, async () => {
  const e = await empresa("fora", { top: true });
  helum.fora = true;
  const inicio = Date.now();
  const r = await webhook(email(e.cliente.email));
  assert.ok(Date.now() - inicio < 10_000, "não espera o Helum");
  assert.equal(r.corpo.status, "processado");
  let t = await ver(r.corpo.ticket.id);
  assert.equal(t.prioridade, "urgente");
  assert.equal(t.cliente_top, false);
  const [antes] = await sql`select helum_top, helum_consultado_em from tickets.empresas_clientes where id = ${e.id}`;
  assert.deepEqual(antes, { helum_top: null, helum_consultado_em: null }, "continua nunca consultada");

  assert.equal((await fetch(`${BASE}/interno/helum/sincronizar`, { method: "POST" })).status, 401, "rota interna pede o segredo do cron");
  const rodar = async () => (await fetch(`${BASE}/interno/helum/sincronizar`, { method: "POST", headers: { "X-Tickets-Cron": CRON } })).json();
  assert.equal((await rodar()).falhas, 1);
  helum.fora = false;
  const s = await rodar();
  assert.ok(s.consultadas >= 1 && s.chamados_alterados >= 1, JSON.stringify(s));
  t = await ver(t.id);
  assert.equal(t.prioridade, "critica");
  assert.equal(t.cliente_top, true);
  const ev = t.eventos.find((x) => x.tipo === "prioridade");
  assert.deepEqual([ev.de, ev.para, ev.dados.motivo], ["urgente", "critica", "Cliente top no Helum"]);
  assert.ok((await sql`select 1 from tickets.notificacoes where ticket_id = ${t.id} and tipo = 'prioridade_cliente_top'`).length, "a equipe é avisada");
});

// ---------------------------------------------------------------- 4, 5, 6, 9 e 10: quem não abre

test("4. e-mail não cadastrado: não abre, responde uma vez e não responde de novo em 24 horas", { skip: pular }, async () => {
  const de = `estranho-${sufixo}@fora.exemplo`;
  const dados = email(de);
  const r = await webhook(dados);
  assert.deepEqual(r.corpo, { status: "recusado", motivo: "remetente_nao_cadastrado" });
  assert.equal(await chamadoDoEmail(dados.email_id), undefined);
  const [aviso] = await sql`select assunto, corpo, usuario_id, ticket_id, em_resposta_a from tickets.email_envios where aviso is not null and para = ${de}`;
  assert.equal(aviso.assunto, "Não conseguimos abrir seu chamado");
  assert.ok(aviso.corpo.startsWith(`Olá. Recebemos seu e-mail, mas o endereço ${de} não está cadastrado na base de dados da empresa, por isso o chamado não foi aberto.`));
  assert.deepEqual([aviso.usuario_id, aviso.ticket_id, aviso.em_resposta_a], [null, null, dados.message_id]);
  await webhook(email(de, { subject: "Cancelamento de novo" }));
  assert.equal(await avisos(de), 1, "no máximo um aviso por dia");
  const lista = (await api("GET", "/emails-recebidos?por_pagina=100", g.operador.token_sessao)).corpo.dados;
  assert.ok(lista.some((x) => x.de === de && x.motivo === "remetente_nao_cadastrado" && x.motivo_texto));
});

test("5. resposta automática, robô e DMARC falho: não abre nem responde", { skip: pular }, async () => {
  const casos = [
    [email(`ferias-${sufixo}@fora.exemplo`, { headers: { "Auto-Submitted": "auto-replied" } }), "resposta_automatica"],
    [email(`mailer-daemon@fora-${sufixo}.exemplo`), "resposta_automatica"],
    [email(`noticias-${sufixo}@fora.exemplo`, { headers: { "List-Unsubscribe": "<mailto:sair@fora.exemplo>" } }), "resposta_automatica"],
    [email(g.comum.cliente.email, { authentication: { spf: "pass", dmarc: "fail" } }), "remetente_nao_confirmado"],
  ];
  for (const [dados, motivo] of casos) {
    assert.equal((await webhook(dados)).corpo.motivo, motivo, dados.from);
    assert.equal(await chamadoDoEmail(dados.email_id), undefined);
    assert.equal(await avisos(dados.from.match(/<(.+)>/)[1].toLowerCase()), 0, `sem resposta para ${dados.from}`);
  }
});

test("6. o mesmo aviso do webhook duas vezes abre um chamado só", { skip: pular }, async () => {
  const dados = email(g.comum.cliente.email, { subject: `Duplicado ${sufixo}` });
  const respostas = await Promise.all([webhook(dados), webhook(dados), webhook({ ...dados, email_id: crypto.randomUUID() })]);
  assert.ok(respostas.every((r) => r.status === 200), JSON.stringify(respostas.map((r) => r.corpo)));
  const [{ n }] = await sql`select count(*)::int as n from tickets.tickets where conta_id = ${CONTA_ID} and assunto = ${`Duplicado ${sufixo}`}`;
  assert.equal(n, 1);
});

test("9. cliente de outra conta não abre chamado nesta", { skip: pular || (!OUTRA_CONTA_ID && "sem a segunda conta") }, async () => {
  const de = `ae-outra-${sufixo}@exemplo.com`;
  const [e] = await sql`insert into tickets.empresas_clientes (conta_id, id_externo, nome) values (${OUTRA_CONTA_ID}, ${`ae-o-${sufixo}`}, 'Outra') returning id`;
  await sql`insert into tickets.usuarios (conta_id, id_externo, nome, email, perfil, empresa_cliente_id) values (${OUTRA_CONTA_ID}, ${`ae-o-${sufixo}`}, 'De fora', ${de}, 'cliente', ${e.id})`;
  const dados = email(de);
  assert.equal((await webhook(dados)).corpo.motivo, "remetente_nao_cadastrado");
  assert.equal(await chamadoDoEmail(dados.email_id), undefined);
  assert.equal((await sql`select count(*)::int as n from tickets.tickets where aberto_por_id in (select id from tickets.usuarios where email = ${de})`)[0].n, 0);
});

test("10. o mesmo e-mail em duas empresas: não abre e avisa o Operador", { skip: pular }, async () => {
  const a = await empresa("amb1"), b = await empresa("amb2");
  await sql`update tickets.usuarios set email = ${a.cliente.email} where id = ${b.cliente.id}`;
  const dados = email(a.cliente.email);
  assert.deepEqual((await webhook(dados)).corpo, { status: "recusado", motivo: "remetente_ambiguo" });
  assert.equal(await chamadoDoEmail(dados.email_id), undefined);
  assert.equal(await avisos(a.cliente.email), 0, "não responde: não se sabe de qual empresa é");
  const n = (await api("GET", "/notificacoes?lida=false", g.operador.token_sessao)).corpo.dados;
  assert.ok(n.some((x) => x.tipo === "email_remetente_ambiguo" && x.texto.includes(a.cliente.email)));
});

// ---------------------------------------------------------------- 7 e 8: a conversa

test("7. resposta sem o token (Para do endereço de abertura com [#N], ou In-Reply-To) vira trâmite do chamado", { skip: pular }, async () => {
  const r = await webhook(email(g.comum.cliente.email, { subject: `Conversa ${sufixo}` }));
  const id = r.corpo.ticket.id, numero = r.corpo.ticket.numero;
  await api("PATCH", `/tickets/${id}`, TOKEN_CONTA, { responsavel_id: g.ana.usuario.id, status: "em_atendimento" });
  const porNumero = await webhook(email(g.comum.cliente.email, { subject: `RES: [#${numero}] Conversa ${sufixo}`, text: "Segue o número do contrato: 123." }));
  assert.equal(porNumero.corpo.status, "processado", JSON.stringify(porNumero.corpo));
  await esvaziarFila();
  const [enviado] = await sql`select id from tickets.email_envios where ticket_id = ${id} and para_cliente order by criado_em limit 1`;
  const porCabecalho = await webhook(email(g.comum.cliente.email, {
    subject: "Re: sem número", received_for: [], to: [`Suporte <outro@${DOMINIO}>`], text: "Mais uma informação.",
    headers: { "In-Reply-To": `<${enviado.id}@${DOMINIO}>` },
  }));
  assert.equal(porCabecalho.corpo.status, "processado", JSON.stringify(porCabecalho.corpo));
  const t = await ver(id);
  assert.deepEqual(t.mensagens.filter((m) => m.origem === "email").map((m) => m.corpo), ["Segue o número do contrato: 123.", "Mais uma informação."]);
  assert.equal((await sql`select count(*)::int as n from tickets.tickets where assunto like ${`%Conversa ${sufixo}%`}`)[0].n, 1, "não abriu outro");
  // Outra empresa com o número do chamado no assunto não entra na conversa: abre o próprio chamado, sem avisar ninguém do outro.
  const deOutra = await webhook(email(g.top.cliente.email, { subject: `[#${numero}] Conversa` }));
  assert.equal(deOutra.corpo.status, "processado", JSON.stringify(deOutra.corpo));
  assert.notEqual(deOutra.corpo.ticket.id, id);
  assert.equal((await ver(deOutra.corpo.ticket.id)).empresa_cliente.id, g.top.id);
  assert.equal((await sql`select count(*)::int as n from tickets.notificacoes where ticket_id = ${id} and tipo = 'email_recusado'`)[0].n, 0);
  // Sem endereço conhecido, sem token e sem resposta a e-mail do sistema: recusado só no log.
  assert.deepEqual((await webhook(email(g.comum.cliente.email, { received_for: [], to: [`x@${DOMINIO}`] }))).corpo, { status: "recusado", motivo: "destino_desconhecido" });
});

test("8. trâmite público vira um e-mail com o texto; nota interna nenhum", { skip: pular }, async () => {
  const r = await webhook(email(g.comum.cliente.email, { subject: `Trâmites ${sufixo}` }));
  const id = r.corpo.ticket.id;
  await api("PATCH", `/tickets/${id}`, TOKEN_CONTA, { responsavel_id: g.ana.usuario.id });
  await esvaziarFila();
  const contar = async () => (await sql`select count(*)::int as n from tickets.email_envios where ticket_id = ${id} and para = ${g.comum.cliente.email}`)[0].n;
  const antes = await contar();
  const nota = await api("POST", `/tickets/${id}/mensagens`, g.ana.token_sessao, { tipo: "nota_interna", corpo: "NOTA-SECRETA do time" });
  assert.equal(nota.status, 201, JSON.stringify(nota.corpo));
  assert.equal(await contar(), antes, "nota interna não vira e-mail");
  const pub = await api("POST", `/tickets/${id}/mensagens`, g.ana.token_sessao, { corpo: "Cancelamento registrado. Confirma?" });
  assert.equal(pub.status, 201, JSON.stringify(pub.corpo));
  assert.equal(await contar(), antes + 1);
  const [e] = await sql`select assunto, corpo, mensagem_id from tickets.email_envios where ticket_id = ${id} and para = ${g.comum.cliente.email} order by criado_em desc limit 1`;
  assert.equal(e.mensagem_id, pub.corpo.mensagem.id);
  assert.match(e.corpo, /Cancelamento registrado\. Confirma\?/);
  assert.ok(!e.corpo.includes("NOTA-SECRETA"));
  assert.match(e.assunto, /^\[#\d+\] /);

  let t = (await api("GET", `/tickets/${id}`, g.ana.token_sessao)).corpo;
  assert.deepEqual(t.emails_da_resposta, [g.comum.cliente.email], "a tela avisa para onde vai a resposta");
  assert.equal(t.mensagens.find((m) => m.id === pub.corpo.mensagem.id).email_status, "pendente");
  assert.equal(t.mensagens.find((m) => m.tipo === "nota_interna").email_status, null);
  await esvaziarFila();
  t = (await api("GET", `/tickets/${id}`, g.ana.token_sessao)).corpo;
  assert.equal(t.mensagens.find((m) => m.id === pub.corpo.mensagem.id).email_status, "enviado");
  const doCliente = (await api("GET", `/tickets/${id}`, g.comum.cliente.token)).corpo;
  assert.ok(!JSON.stringify(doCliente).includes("NOTA-SECRETA"));
  assert.equal(doCliente.mensagens[0].email_status, undefined, "o cliente não recebe a situação do e-mail");
});

// ---------------------------------------------------------------- achados da revisão

test("11. [#N] de chamado encerrado abre chamado novo; encaminhamento só em HTML leva o conteúdo", { skip: pular }, async () => {
  const r = await webhook(email(g.comum.cliente.email, { subject: `Encerrado ${sufixo}` }));
  const velho = r.corpo.ticket;
  const fechar = await api("PATCH", `/tickets/${velho.id}`, TOKEN_CONTA, { status: "fechado", motivo: "Teste" });
  assert.equal(fechar.status, 200, JSON.stringify(fechar.corpo));
  const novo = await webhook(email(g.comum.cliente.email, {
    subject: `Enc: [#${velho.numero}] Encerrado ${sufixo}`, text: null,
    html: '<div id="divRplyFwdMsg"><b>De:</b> Ana</div><div>Quero cancelar tudo a partir de março.</div>',
  }));
  assert.equal(novo.corpo.status, "processado", JSON.stringify(novo.corpo));
  assert.notEqual(novo.corpo.ticket.id, velho.id);
  const t = await ver(novo.corpo.ticket.id);
  assert.equal(t.assunto, `Encerrado ${sufixo}`);
  assert.match(t.descricao, /Quero cancelar tudo a partir de março\./);
  assert.equal((await ver(velho.id)).mensagens.filter((m) => m.origem === "email").length, 0, "o encerrado não recebe nada");
});

test("12. Helum: CNPJ recusado não trava a rotina; prioridade escolhida na abertura fica", { skip: pular }, async () => {
  const ruim = await empresa("ruim", { top: true }), boa = await empresa("boa", { top: true });
  helum.fora = true;
  const r1 = await webhook(email(ruim.cliente.email));
  const r2 = await webhook(email(boa.cliente.email));
  const escolhida = await api("POST", "/tickets", TOKEN_CONTA, { empresa_cliente_id: boa.id, categoria_id: g.categoria, assunto: "Prioridade escolhida", descricao: "Aberto pela API com prioridade.", prioridade: "baixa" });
  assert.equal(escolhida.status, 201, JSON.stringify(escolhida.corpo));
  helum.fora = false;
  helum.ruins.add(ruim.cnpj);
  const s = await (await fetch(`${BASE}/interno/helum/sincronizar`, { method: "POST", headers: { "X-Tickets-Cron": CRON } })).json();
  assert.ok(s.falhas >= 1, JSON.stringify(s));
  assert.equal((await ver(r2.corpo.ticket.id)).prioridade, "critica", "a empresa depois da recusada foi consultada");
  assert.equal((await ver(escolhida.corpo.id)).prioridade, "baixa", "a prioridade escolhida não sobe");
  assert.equal((await ver(r1.corpo.ticket.id)).prioridade, "urgente");
  const [e] = await sql`select helum_top, helum_consultado_em from tickets.empresas_clientes where id = ${ruim.id}`;
  assert.equal(e.helum_top, null);
  assert.ok(e.helum_consultado_em, "a tentativa fica marcada: volta só daqui a 24 horas");
});

test("13. assunto no limite com segredo: mascara e corta, sem erro", { skip: pular }, async () => {
  const assunto = `${"Cancelamento ".repeat(11).slice(0, 140)} senha: 1`;
  const r = await webhook(email(g.comum.cliente.email, { subject: assunto }));
  assert.equal(r.corpo.status, "processado", JSON.stringify(r.corpo));
  const t = await ver(r.corpo.ticket.id);
  assert.ok(t.assunto.length <= 150);
  assert.ok(!t.assunto.endsWith("senha: 1"));
});
