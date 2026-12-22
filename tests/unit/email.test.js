// Validação de e-mail (usada na sincronização, no SSO e no cadastro da equipe). Rodar: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { emailDeTeste, validarEmail } from "../../compartilhado/email.js";

test("e-mail válido volta normalizado: sem espaços nas pontas e em minúsculas", () => {
    assert.deepEqual(validarEmail("  Ana.Souza@Exemplo.COM.br "), { ok: true, email: "ana.souza@exemplo.com.br" });
});

test("recusa vazio, só espaços e o que não é texto", () => {
    for (const x of ["", "   ", null, undefined, 42])
        assert.equal(validarEmail(x).ok, false, String(x));
});

test("recusa formato errado: sem @, dois @, espaço no meio, sem domínio ou domínio sem ponto", () => {
    for (const x of ["ana.exemplo.com", "ana@@exemplo.com", "a@b@exemplo.com", "ana souza@exemplo.com", "ana@exemplo.com x", "ana@", "@exemplo.com", "ana@exemplo"]) {
        assert.equal(validarEmail(x).ok, false, x);
    }
});

test("recusa pontos mal colocados e rótulos do domínio inválidos", () => {
    for (const x of [".ana@exemplo.com", "ana.@exemplo.com", "ana..souza@exemplo.com", "ana@exemplo..com", "ana@.exemplo.com", "ana@exemplo.com.", "ana@-exemplo.com", "ana@exemplo-.com", "ana@exem_plo.com", "ana@exemplo.c"]) {
        assert.equal(validarEmail(x).ok, false, x);
    }
});

test("aceita formas comuns: +etiqueta, hífen, subdomínio, números", () => {
    for (const x of ["ana+suporte@exemplo.com", "ana_souza-2@mail.exemplo-tech.com.br", "123@exemplo.io"]) {
        assert.equal(validarEmail(x).ok, true, x);
    }
});

test("recusa tamanho acima do padrão: parte local com mais de 64 e total com mais de 254", () => {
    assert.equal(validarEmail(`${"a".repeat(65)}@exemplo.com`).ok, false);
    assert.equal(validarEmail(`${"a".repeat(64)}@exemplo.com`).ok, true);
    assert.equal(validarEmail(`ana@${"b".repeat(60)}.${"c".repeat(60)}.${"d".repeat(60)}.${"e".repeat(60)}.${"f".repeat(60)}.com`).ok, false);
});

test("recusa caracteres de controle e de cabeçalho de e-mail na parte local", () => {
    for (const x of ["ana\u0000@exemplo.com", "a<b>@exemplo.com", "ana,bia@exemplo.com", "ana;x@exemplo.com", "\"ana\"@exemplo.com"]) {
        assert.equal(validarEmail(x).ok, false, JSON.stringify(x));
    }
});

test("emailDeTeste: domínio inventado não sai pelo provedor real; domínio parecido sai", () => {
    for (const e of ["a@exemplo.com", "a@EXEMPLO.com.br", "a@sub.exemplo.com", "a@example.org", "a@clivdesk.example", "a@teste.invalid", "a@x.test"])
        assert.equal(emailDeTeste(e), true, e);
    for (const e of ["a@ogruposilva.com.br", "a@meuexemplo.com", "a@exemplo.com.vc", "a@latest.com", "a@gmail.com"])
        assert.equal(emailDeTeste(e), false, e);
});
