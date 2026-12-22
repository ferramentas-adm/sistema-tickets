// E-mails de convite (compartilhado/emailConvite.js): colaborador, operador e cliente. Rodar: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { conviteCliente, conviteColaborador, conviteOperador } from "../../compartilhado/emailConvite.js";

const LINK = "https://tickets.exemplo.com/?convite=abc123";
const EXPIRA = "2026-12-26T01:30:00.000Z"; // 25/12/2026, 22h30 em São Paulo
const colaborador = (x = {}) => conviteColaborador({
    nome: "Ana Souza", empresa: "Empresa Exemplo", cargos: ["Encarregado"], quem: "Carlos Lima", link: LINK, dias: 7, expiraEm: EXPIRA, ...x,
});
const cliente = (x = {}) => conviteCliente({
    nome: "Bia Ramos", empresa: "Empresa Exemplo", empresaCliente: "Padaria Modelo", quem: "Carlos Lima", link: LINK, dias: 7, expiraEm: EXPIRA, ...x,
});
/** Texto visível do HTML, com os espaços juntos. */
const visivel = (html) => html.replace(/<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ");

test("colaborador: a frase diz a empresa e o cargo, no texto e no HTML", () => {
    const e = colaborador();
    const frase = "Você foi convidado para participar do ClivDesk da empresa Empresa Exemplo como Encarregado.";
    assert.ok(e.corpo.includes(frase), e.corpo);
    assert.ok(visivel(e.html).includes(frase), visivel(e.html));
});

test("colaborador com mais de um cargo: lista com vírgula e 'e' no fim", () => {
    assert.ok(colaborador({ cargos: ["Auditoria", "Encarregado"] }).corpo.includes("como Auditoria e Encarregado."));
    assert.ok(colaborador({ cargos: ["TI", "Auditoria", "Encarregado"] }).corpo.includes("como TI, Auditoria e Encarregado."));
});

test("operador: mesma frase, como Operador", () => {
    const e = conviteOperador({ nome: "Ana", empresa: "Empresa Exemplo", link: LINK, dias: 7, expiraEm: EXPIRA });
    assert.ok(visivel(e.html).includes("Você foi convidado para participar do ClivDesk da empresa Empresa Exemplo como Operador."));
});

test("cliente: diz quem convidou, a empresa que atende, a empresa da pessoa e até quando vale (dia de São Paulo)", () => {
    const e = cliente();
    for (const t of [e.corpo, visivel(e.html)]) {
        for (const parte of ["Bia", "Carlos Lima", "Empresa Exemplo", "Padaria Modelo", "25 de dezembro"])
            assert.ok(t.includes(parte), `${parte} em ${t}`);
    }
});

test("cliente convidado só pelo e-mail: avisa do CNPJ e não cita empresa vazia", () => {
    const e = cliente({ nome: null, empresaCliente: null });
    for (const t of [e.corpo, visivel(e.html)]) {
        assert.ok(t.includes("Tenha o CNPJ da sua empresa em mãos"), t);
        assert.ok(!/Sua empresa|null|undefined/.test(t), t);
    }
    assert.ok(!cliente().corpo.includes("CNPJ"), "o convite pela empresa não fala de CNPJ");
});

test("todo convite leva o link no botão e por extenso, no HTML e no texto", () => {
    for (const e of [colaborador(), cliente()]) {
        assert.ok(e.corpo.includes(LINK));
        assert.ok(e.html.includes(`href="${LINK}"`));
        assert.ok(visivel(e.html).includes(LINK));
    }
});

test("nome, empresa e cargo são escapados no HTML", () => {
    const mau = `<img src=x onerror="a()">&`;
    for (const e of [colaborador({ nome: mau, empresa: mau, quem: mau, cargos: [mau] }), cliente({ nome: mau, empresa: mau, empresaCliente: mau, quem: mau })]) {
        assert.ok(!e.html.includes("<img"), "HTML injetado");
        assert.ok(e.html.includes("&lt;img"));
    }
});

test("assunto em uma linha só, mesmo com quebra de linha no nome", () => {
    for (const e of [colaborador({ empresa: "A\r\nBcc: x" }), cliente({ nome: "Bia\nX", empresa: "A\nB" })])
        assert.ok(!/[\r\n]/.test(e.assunto), e.assunto);
});

test("sem nome, o convite continua inteiro", () => {
    for (const e of [colaborador({ nome: null }), cliente({ nome: null })])
        assert.ok(!/null|undefined/.test(e.assunto + e.corpo + e.html));
});
