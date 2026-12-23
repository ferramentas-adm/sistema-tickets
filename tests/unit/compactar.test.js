// Compressão dos documentos dos clientes (servidor/compactar.js): sem perda e conferida na leitura.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { compactar, descompactar } from "../../servidor/compactar.js";

test("texto encolhe e volta idêntico", async () => {
  const original = Buffer.from("Reunião confirmada; São Paulo; 10h\n".repeat(500));
  const a = await compactar(original);
  assert.equal(a.compressao, "brotli");
  assert.ok(a.conteudo.length < original.length / 5);
  assert.ok((await descompactar(a)).equals(original));
});

test("arquivo que não encolhe, ou vazio, fica como veio", async () => {
  for (const original of [randomBytes(5000), Buffer.alloc(0)]) {
    const a = await compactar(original);
    assert.equal(a.compressao, "nenhuma");
    assert.ok((await descompactar(a)).equals(original));
  }
});

test("conteúdo trocado no banco não é entregue", async () => {
  const a = await compactar(randomBytes(100));
  await assert.rejects(descompactar({ ...a, conteudo: randomBytes(100) }), /documento_corrompido/);
});
