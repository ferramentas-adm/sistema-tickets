// Ajudantes dos testes que passam pelo painel da plataforma (decisão 0018: sem cadastro público).
// Precisam de um Supabase com Auth e banco (local, de preferência):
//   TESTE_SUPABASE_URL e TESTE_SERVICE_ROLE_KEY  criam identidades já confirmadas;
//   TESTE_DB_URL                                 grava o gestor do produto em tickets.gestores_produto
//                                                (a API não tem rota para isso, como em scripts/criar-gestor.mjs).
// Gestores e identidades criados aqui ficam marcados ("Teste automatizado ..." e
// user_metadata.teste_automatizado) e são apagados no fim do arquivo, com as contas que criaram
// (_ambiente.mjs, scripts/limpar-contas-teste.mjs).
// O servidor deve rodar com CNPJ_PROVEDOR=falso e TICKETS_PROXY_CONFIAVEL=1 (apiDeOutroIp troca o IP).
import assert from "node:assert/strict";
import postgres from "postgres";
import { digitosCnpj } from "../../compartilhado/cnpj.js";
import { criadosNoTeste } from "./_ambiente.mjs";
import { api, BASE, sufixo } from "./_comum.mjs";

export const SUPABASE = process.env.TESTE_SUPABASE_URL;
const SERVICO = process.env.TESTE_SERVICE_ROLE_KEY;
const DB = process.env.TESTE_DB_URL;
export const comSupabase = !!(SUPABASE && SERVICO);
export const comPlataforma = !!(comSupabase && DB);
export const SENHA = "senha-teste-123!";

/** CNPJ válido a partir de 12 caracteres (raiz de 8 + ordem de 4). */
export const cnpj = (base12) => base12 + digitosCnpj(base12);
/** 6 caracteres únicos por rodada (CNPJ alfanumérico), para não bater em cnpj_ja_cadastrado. */
export const R = sufixo.replace(/[^0-9a-z]/gi, "").slice(0, 6).toUpperCase().padEnd(6, "0");

/** Cria a identidade já confirmada direto no Supabase Auth (só para o teste). Devolve o id. */
export async function identidade(email, dados = {}) {
  const r = await fetch(`${SUPABASE}/auth/v1/admin/users`, {
    method: "POST",
    // Chave nova (sb_secret_...) não é JWT: vai só em apikey.
    headers: { apikey: SERVICO, ...(SERVICO.startsWith("sb_") ? {} : { Authorization: `Bearer ${SERVICO}` }), "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: SENHA, email_confirm: true, user_metadata: { ...dados, teste_automatizado: true } }),
  });
  assert.ok(r.ok, `criar identidade: ${r.status}`);
  const { id } = await r.json();
  criadosNoTeste.identidades.push(id);
  return id;
}

let ips = 0;
/** Como api(), mas de um IP próprio (X-Forwarded-For; vale com TICKETS_PROXY_CONFIAVEL=1 no servidor). */
export async function apiDeOutroIp(metodo, caminho, corpo, token) {
  ips++;
  const headers = { "Content-Type": "application/json", "X-Forwarded-For": `10.88.${Math.floor(ips / 250)}.${ips % 250 + 1}` };
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(`${BASE}${caminho}`, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const texto = await r.text();
  return { status: r.status, corpo: texto ? JSON.parse(texto) : null };
}

/** Gestor do produto novo (painel da plataforma). Devolve { email, token } (sessão da plataforma). */
export async function gestorProduto(nome = "gp") {
  const email = `${nome}-${sufixo}@exemplo.com`.toLowerCase();
  const authId = await identidade(email, { nome: `Gestor ${nome}`, cadastro: "gestor_produto" });
  const sql = postgres(DB, { prepare: false, max: 1 });
  try {
    const [g] = await sql`insert into tickets.gestores_produto (auth_id, email, nome)
      values (${authId}, ${email}, ${`Teste automatizado gestor ${nome}`}) returning id`;
    criadosNoTeste.gestores.push(g.id);
  } finally {
    await sql.end();
  }
  const l = await apiDeOutroIp("POST", "/auth/login", { tipo: "empresa", email, senha: SENHA });
  assert.equal(l.status, 200, JSON.stringify(l.corpo));
  assert.equal(l.corpo.resultado, "sessao");
  assert.equal(l.corpo.sessao.plataforma, true);
  return { email, token: l.corpo.sessao.token_sessao };
}

/** Token do convite a partir do link (`/?convite=<token>`). */
export const tokenDoLink = (link) => new URL(link).searchParams.get("convite");

/**
 * O gestor do produto cadastra a empresa e o Dono aceita o convite criando a senha.
 * Devolve { conta, donoEmail, dono } (dono = token de sessão do Dono).
 */
export async function empresaNova(tokenGestor, cnpjEmpresa, extra = {}) {
  const donoEmail = (extra.dono_email ?? `dono-${cnpjEmpresa}-${sufixo}@exemplo.com`).toLowerCase();
  const c = await api("POST", "/plataforma/contas", tokenGestor, { cnpj: cnpjEmpresa, dono_nome: "Dono Teste", dono_email: donoEmail, ...extra });
  assert.equal(c.status, 201, JSON.stringify(c.corpo));
  const a = await apiDeOutroIp("POST", "/auth/convite/aceitar", {
    token: tokenDoLink(c.corpo.link), criar_conta: true, nome: "Dono Teste", senha: SENHA, aceite_termos: true,
  });
  assert.equal(a.status, 200, JSON.stringify(a.corpo));
  return { conta: c.corpo.conta, donoEmail, dono: a.corpo.sessao.token_sessao };
}
