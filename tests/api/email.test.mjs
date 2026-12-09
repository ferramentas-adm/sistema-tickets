// Validação de e-mail na sincronização de usuários (POST /usuarios).
// Requer o Supabase local com as functions servidas. Rodar: npm run test:api
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { api, aquecer, sufixo, TOKEN_CONTA } from "./_comum.mjs";

before(aquecer);

test("POST /usuarios recusa e-mail inválido com 400 no campo email", async () => {
  const r = await api("POST", "/usuarios", TOKEN_CONTA, { id_externo: `em-${sufixo}`, nome: "Teste E-mail", email: "ana souza@exemplo", perfil: "atendente" });
  assert.equal(r.status, 400, JSON.stringify(r.corpo));
  assert.equal(r.corpo.erro?.campo ?? r.corpo.campo, "email");
});

test("POST /usuarios grava o e-mail normalizado (sem espaços, minúsculo)", async () => {
  const r = await api("POST", "/usuarios", TOKEN_CONTA, { id_externo: `em2-${sufixo}`, nome: "Teste E-mail", email: `  Ana.${sufixo}@Exemplo.COM `, perfil: "atendente" });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.dados[0].email, `ana.${sufixo}@exemplo.com`);
});
