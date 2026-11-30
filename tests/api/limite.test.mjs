// Limite de requisições por conta (decisão pendente 16). Rodar: npm run test:api
// Usa a "Conta de Teste" do seed local com limite baixo e restaura 600 no fim.
// Pode levar até 1 minuto: espera a janela virar para restaurar o limite.
import { test } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.API_URL ?? "http://127.0.0.1:54321/functions/v1/api/v1";
const TOKEN_OUTRA_CONTA = "tk_local_teste_outra_conta_0123456789abcdef"; // valor de TESTE do seed.sql

const chamar = (metodo = "GET", caminho = "/me", corpo) =>
  fetch(`${BASE}${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${TOKEN_OUTRA_CONTA}`, "Content-Type": "application/json" },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });

test("limite por minuto: passa do limite → 429 com Retry-After", { timeout: 120_000 }, async () => {
  const r = await chamar("PUT", "/configuracoes", { limite_requisicoes_min: 10 });
  assert.equal(r.status, 200, await r.text());
  try {
    const respostas = [];
    for (let i = 0; i < 15; i++) respostas.push(await chamar());
    const bloqueadas = respostas.filter((x) => x.status === 429);
    assert.ok(bloqueadas.length > 0, "nenhuma requisição foi bloqueada");
    const erro = await bloqueadas[0].json();
    assert.equal(erro.erro.codigo, "limite_requisicoes");
    const espera = Number(bloqueadas[0].headers.get("retry-after"));
    assert.ok(espera >= 1 && espera <= 60);
    await new Promise((ok) => setTimeout(ok, (espera + 1) * 1000));
  } finally {
    const volta = await chamar("PUT", "/configuracoes", { limite_requisicoes_min: 600 });
    assert.equal(volta.status, 200, "não conseguiu restaurar o limite");
  }
});
