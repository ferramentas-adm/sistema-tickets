// Ajudantes dos testes de tela: pessoas, chamados, caixa de entrada e conferência dos e-mails.
import crypto from "node:crypto";
import { expect, test as base } from "@playwright/test";
import postgres from "postgres";
import { DOMINIO_ENTRADA, SEGREDO_CRON, SEGREDO_WEBHOOK, URL_BANCO, URL_CAIXA, URL_SITE } from "./ambiente.mjs";
import { api, CONTA_ID, jwtSso, login, TOKEN_CONTA } from "../tests/api/_comum.mjs";

export { api, CONTA_ID, DOMINIO_ENTRADA, expect, TOKEN_CONTA };

/** Todo teste que usa a tela falha se ela quebrar (erro de JavaScript) ou se a API responder com erro interno. */
export const test = base.extend({
  page: async ({ page }, usar) => {
    const erros = vigiar(page);
    await usar(page);
    expect(erros).toEqual([]);
  },
});
export function vigiar(page, pior = 500) {
  const erros = [];
  page.on("pageerror", (e) => erros.push(`JavaScript: ${e.message}`));
  page.on("response", (r) => { if (r.url().includes("/api/v1/") && r.status() >= pior) erros.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
  return erros;
}
export const sql = postgres(URL_BANCO, { prepare: false, max: 1, onnotice: () => {} });

export async function ok(promessa, status = 200) {
  const r = await promessa;
  expect(r.status, JSON.stringify(r.corpo)).toBe(status);
  return r.corpo;
}

// ---------------------------------------------------------------- pessoas

/** Entra (ou volta a entrar) por SSO. `perfil`: cliente, atendente (Encarregado) ou operador. */
export async function pessoa(id, perfil, empresa) {
  const [jaOperador] = perfil === "operador" ? await sql`
    select 1 from tickets.usuarios u join tickets.papeis p on p.id = u.papel_id where u.id_externo = ${id} and u.conta_id = ${CONTA_ID} and p.nome = 'Dono'` : [];
  const s = await login(id, jaOperador ? "atendente" : perfil, empresa);
  const claims = { sub: id, nome: `Teste ${id}`, email: `${id}@exemplo.com`, perfil: perfil === "cliente" ? "cliente" : "atendente", ...(empresa ? { empresa_id_externo: empresa } : {}) };
  return { id: s.usuario.id, nome: claims.nome, email: claims.email, token: s.token_sessao, claims };
}

/** Desliga quem outro arquivo de teste criou: a equipe da conta passa a ser só a deste arquivo (ids com o prefixo). */
export const soEstaEquipe = (prefixo) => sql`
  update tickets.usuarios set ativo = false where conta_id = ${CONTA_ID} and empresa_cliente_id is null and coalesce(id_externo, '') not like ${`${prefixo}%`}`;

const emVoo = new WeakMap();
/** Espera a tela receber tudo o que pediu à API (nada em andamento por 200 ms). Chame `contarPedidos` antes de abrir a página. */
export function contarPedidos(page) {
  const c = { n: 0, mudou: Date.now() };
  emVoo.set(page, c);
  const daApi = (r) => r.url().includes("/api/v1/");
  const mudar = (d) => (r) => { if (daApi(r)) { c.n += d; c.mudou = Date.now(); } };
  page.on("request", mudar(1)).on("requestfinished", mudar(-1)).on("requestfailed", mudar(-1));
}
export async function telaCarregada(page) {
  const c = emVoo.get(page);
  await page.waitForTimeout(100); // o clique ainda vai virar pedido
  await expect.poll(() => c.n === 0 && Date.now() - c.mudou > 200, { timeout: 10_000, intervals: [50] }).toBe(true);
}

/** Troca os cargos de uma pessoa da equipe pelos nomes. */
export async function darCargos(p, ...nomes) {
  const { dados } = await ok(api("GET", "/cargos", TOKEN_CONTA));
  await ok(api("PUT", `/equipe/${p.id}/cargos`, TOKEN_CONTA, { cargo_ids: nomes.map((n) => dados.find((c) => c.nome === n).id) }));
}

/** Abre o site já dentro do sistema, como a pessoa e, se pedido, direto num chamado. */
export async function entrarNaTela(page, p, chamadoId) {
  await page.goto(`/?sso=${jwtSso(p.claims)}${chamadoId ? `&chamado=${chamadoId}` : ""}`);
  if (chamadoId)
    await expect(page.getByRole("button", { name: /Escrever (um )?trâmite|Escrever nota|Voltar/ }).first()).toBeVisible();
}

// ---------------------------------------------------------------- caixa de entrada

const caixa = async (caminho, corpo) => (await fetch(`${URL_CAIXA}${caminho}`, corpo === undefined ? {} : { method: "POST", body: JSON.stringify(corpo) })).json();
export const falharEnvios = (vezes) => caixa("/falhar", { vezes });

/** O que o agendador faz a cada minuto: manda o que está na fila. */
export async function entregar() {
  const r = await fetch(`${URL_SITE}/api/v1/interno/emails`, { method: "POST", headers: { "X-Tickets-Cron": SEGREDO_CRON } });
  expect(r.status).toBe(200);
  const corpo = await r.json();
  if (corpo.enviados >= 50)
    await entregar();
  return corpo;
}

/** Espera o servidor acabar os envios que ele faz por conta própria (o chamado aberto por e-mail sai na hora). */
const filaParada = () => expect.poll(async () => (await sql`
  select count(*)::int as n from tickets.email_envios where status = 'enviando' or (status = 'pendente' and proxima_tentativa_em <= now())`)[0].n,
{ timeout: 10_000 }).toBe(0);

export async function lerCaixa() {
  return (await caixa("/caixa")).map((m) => ({
    para: m.To[0].Email, assunto: m.Subject, titulo: m.Text.split("\n")[0], texto: m.Text, html: m.HTML,
    cabecalhos: m.Headers, responderPara: m.ReplyTo?.[0]?.Email ?? null,
  }));
}

/** Faz a ação e devolve só os e-mails que ela gerou. */
export async function emailsDe(acao) {
  await entregar();
  await filaParada();
  await caixa("/esvaziar", {});
  await acao();
  await entregar();
  await filaParada();
  return lerCaixa();
}

/** Confere quem recebeu o quê: `esperado` é uma lista de [pessoa, título]. A ordem não importa. */
export function conferirQuem(emails, esperado) {
  const linha = (para, titulo) => `${para} | ${titulo}`;
  expect(emails.map((e) => linha(e.para, e.titulo)).sort()).toEqual(esperado.map(([p, titulo]) => linha(p.email, titulo)).sort());
}

/** Abre o e-mail no navegador, como a pessoa o veria: título, texto, assunto e o botão do chamado. A foto vai para o relatório. */
export async function conferirVisual(page, info, email, { titulo, contem = [], naoContem = [], chamado }) {
  const aba = await page.context().newPage();
  await aba.setContent(email.html);
  await expect(aba.getByRole("heading", { level: 1 })).toHaveText(titulo);
  for (const t of contem) {
    await expect(aba.locator("body")).toContainText(t);
    expect(email.texto).toContain(t);
  }
  for (const t of naoContem) {
    await expect(aba.locator("body")).not.toContainText(t);
    expect(email.texto).not.toContain(t);
  }
  if (chamado) {
    await expect(aba.locator("body")).toContainText(chamado.assunto);
    await expect(aba.getByRole("link", { name: "Abrir o chamado" })).toHaveAttribute("href", new RegExp(`${chamado.id}$`));
  }
  await info.attach(`${titulo} — para ${email.para}`, { body: await aba.screenshot({ fullPage: true }), contentType: "image/png" });
  await aba.close();
}

/** Os avisos do sino de uma pessoa sobre um chamado. */
export const sino = async (p, chamadoId) => (await ok(api("GET", "/notificacoes?por_pagina=100", p.token))).dados.filter((n) => n.ticket_id === chamadoId).map((n) => n.tipo);

// ---------------------------------------------------------------- tempo

/** A rotina de prazos, que em produção roda a cada minuto. */
export const rodarRelogio = () => sql`select tickets.processar_sla()`;
/** Finge que o tempo passou só para este chamado. */
export const mexerNoTempo = (id, campos) => sql`update tickets.tickets set ${sql(campos)} where id = ${id}`;
export const haDias = (n) => new Date(Date.now() - n * 86_400_000);

// ---------------------------------------------------------------- e-mail que chega

/** O aviso assinado que o provedor manda quando alguém escreve para o sistema. */
export async function chegaEmail(de, para, o = {}) {
  const corpo = JSON.stringify({ type: "email.received", created_at: new Date().toISOString(), data: {
    email_id: crypto.randomUUID(), message_id: `<${crypto.randomUUID()}@mail.exemplo.com>`, from: `Pessoa <${de}>`, to: [para], subject: "Assunto do e-mail",
    text: "Texto do e-mail que a pessoa escreveu.", headers: {}, attachments: [], ...o } });
  const id = `msg_${crypto.randomUUID()}`, carimbo = String(Math.floor(Date.now() / 1000));
  const assinatura = crypto.createHmac("sha256", Buffer.from(SEGREDO_WEBHOOK.slice(6), "base64")).update(`${id}.${carimbo}.${corpo}`).digest("base64");
  const r = await fetch(`${URL_SITE}/api/v1/webhooks/email`, { method: "POST", body: corpo,
    headers: { "Content-Type": "application/json", "svix-id": id, "svix-timestamp": carimbo, "svix-signature": `v1,${assinatura}` } });
  expect(r.status).toBe(200);
  return r.json();
}
