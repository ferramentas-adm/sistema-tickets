// Ajudantes compartilhados pelos testes de integração da API.
// Os tokens e segredos abaixo são os valores de TESTE do supabase/seed.sql (só ambiente local).
import assert from "node:assert/strict";
import crypto from "node:crypto";

export const BASE = process.env.API_URL ?? "http://127.0.0.1:44321/functions/v1/api/v1";
export const TOKEN_CONTA = "tk_local_teste_grupo_silva";
export const TOKEN_OUTRA_CONTA = "tk_local_teste_outra_conta_0123456789abcdef";
export const SEGREDO_SSO = "sso_local_teste_grupo_silva_0123456789abcdef";
export const sufixo = crypto.randomUUID().slice(0, 8);

const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
export function jwtSso(claims) {
  const corpo = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    iss: "grupo-silva", exp: Math.floor(Date.now() / 1000) + 300, ...claims,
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

export async function login(idExterno, perfil, empresa) {
  const r = await api("POST", "/auth/sso", null, {
    token: jwtSso({ sub: idExterno, nome: `Teste ${idExterno}`, email: `${idExterno}@exemplo.com`, perfil,
      ...(empresa ? { empresa_id_externo: empresa } : {}) }),
  });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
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
