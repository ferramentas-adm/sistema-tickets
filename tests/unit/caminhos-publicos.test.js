// Endereços das telas públicas (web/src/publico/caminhos.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { caminhoDaTela, telaDoCaminho, tituloDaTela } from "../../web/src/publico/caminhos.js";

test("cada login tem o próprio endereço, e o endereço abre a mesma tela", () => {
    const logins = { "entrar-cliente": "/entrar", "entrar-colaborador": "/entrar/colaborador", "entrar-empresa": "/entrar/empresa" };
    for (const [nome, caminho] of Object.entries(logins)) {
        assert.equal(caminhoDaTela(nome), caminho);
        assert.deepEqual(telaDoCaminho(caminho), { nome });
        assert.deepEqual(telaDoCaminho(`${caminho}/`), { nome });
    }
    assert.equal(new Set(Object.keys(logins).map(tituloDaTela)).size, 3);
});

test("endereço sem tela própria não abre nada", () => {
    // convite e escolha da empresa precisam de um token, que nunca fica no endereço
    for (const caminho of ["/", "", "/convite", "/entrar/escolher-empresa", "/entrar/outro", "/constructor"])
        assert.equal(telaDoCaminho(caminho), null, caminho);
    assert.equal(caminhoDaTela("nao-existe"), "/");
});
