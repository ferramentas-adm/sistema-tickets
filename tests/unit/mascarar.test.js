// Proteção de credenciais (escopo 7.7, caso 14). Rodar: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { mascararSegredos } from "../../compartilhado/mascarar.js";

test("mascara chave sk-ant mantendo o prefixo", () => {
    const r = mascararSegredos("Minha chave é sk-ant-api03-AbCdEf1234567890xyz, funciona?");
    assert.equal(r.mascarado, true);
    assert.match(r.texto, /sk-ant-\*\*\*\*/);
    assert.doesNotMatch(r.texto, /AbCdEf1234567890xyz/);
});

test("mascara senha: e password=", () => {
    assert.equal(mascararSegredos("senha: Abc@123").texto, "senha: ****");
    assert.equal(mascararSegredos("password=hunter2").texto, "password=****");
});

test("mascara sequência longa de letras e números", () => {
    const r = mascararSegredos("token ghp1234567890abcdefghijklmnopqrstuvwxyz aqui");
    assert.equal(r.mascarado, true);
    assert.match(r.texto, /ghp1\*\*\*\*/);
});

test("não mexe em texto comum, números de chamado nem UUID", () => {
    const texto = "O chamado #123 do dia 01/12 (id 7a2b9c1d-1234-4abc-8def-0123456789ab) segue aberto.";
    const r = mascararSegredos(texto);
    assert.equal(r.mascarado, false);
    assert.equal(r.texto, texto);
});

