// Ajudantes compartilhados pelos testes de integração da API.
// Contas, tokens e segredos vêm de _ambiente.mjs: os fixos do supabase/seed.sql (local) ou, com
// TESTE_DB_URL, contas criadas para esta rodada com valores aleatórios.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { SEGREDO_SSO, SLUG_CONTA, TOKEN_CONTA } from "./_ambiente.mjs";

export {
  bancoCompartilhado, comAmbiente, CONTA_ID, OUTRA_CONTA_ID, SEGREDO_SSO, SEGREDO_SSO_OUTRA_CONTA, SLUG_CONTA,
  SLUG_OUTRA_CONTA, TOKEN_CONTA, TOKEN_OUTRA_CONTA,
} from "./_ambiente.mjs";

export const BASE = process.env.API_URL ?? "http://127.0.0.1:3000/api/v1";
export const sufixo = crypto.randomUUID().slice(0, 8);

const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
/** JWT do SSO da conta principal (iss = slug da conta). */
export function jwtSso(claims) {
  const corpo = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    iss: SLUG_CONTA, exp: Math.floor(Date.now() / 1000) + 300, ...claims,
  })}`;
  return `${corpo}.${crypto.createHmac("sha256", SEGREDO_SSO).update(corpo).digest("base64url")}`;
}

export async function api(metodo, caminho, token, corpo) {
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

let cargoEncarregado;
/** Dá à pessoa o cargo Encarregado, que responde chamados (decisão 0021). */
async function darCargoDeChamados(token) {
  cargoEncarregado ??= (await api("GET", "/cargos", TOKEN_CONTA)).corpo.dados.find((c) => c.nome === "Encarregado").id;
  const { usuario } = (await api("GET", "/me", token)).corpo;
  const r = await api("PUT", `/equipe/${usuario.id}/cargos`, TOKEN_CONTA, { cargo_ids: [cargoEncarregado] });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
}

/**
 * Entra por SSO. Quem é da equipe recebe o cargo que responde chamados; com `semCargo`, fica sem cargo nenhum.
 * Perfil "operador": o SSO nunca dá esse papel, então a pessoa entra como Colaborador e o token da conta
 * transfere o papel para ela (quem era o Operador vira Colaborador).
 */
export async function login(idExterno, perfil, empresa, { semCargo = false } = {}) {
  const r = await api("POST", "/auth/sso", null, {
    token: jwtSso({ sub: idExterno, nome: `Teste ${idExterno}`, email: `${idExterno}@exemplo.com`, perfil: perfil === "operador" ? "atendente" : perfil,
      ...(empresa ? { empresa_id_externo: empresa } : {}) }),
  });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  if (r.corpo.usuario.perfil !== "cliente" && !semCargo)
    await darCargoDeChamados(r.corpo.token_sessao);
  if (perfil === "operador") {
    const t = await api("POST", "/equipe/transferir-dono", TOKEN_CONTA, { usuario_id: r.corpo.usuario.id });
    assert.equal(t.status, 200, JSON.stringify(t.corpo));
  }
  return r.corpo;
}

/** Espera a função responder (a primeira chamada após um tempo parada é mais lenta). */
export async function aquecer() {
  for (let i = 0; i < 20; i++) {
    try {
      if ((await fetch(`${BASE}/me`, { headers: { Authorization: `Bearer ${TOKEN_CONTA}` } })).ok) return;
    } catch { /* ainda subindo */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
}
