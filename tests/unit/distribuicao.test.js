// Distribuição automática de chamados: regra de escolha do responsável. Rodar: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { DISTRIBUICAO_PADRAO, elegiveis, escolherDaCarteira, escolherResponsavel, validarDistribuicao } from "../../compartilhado/distribuicao.js";

const cfg = (x) => ({ ...DISTRIBUICAO_PADRAO, ...x });
const pessoa = (id, abertos, ultima, status = "online") => ({ id, nome: id, status, abertos, ultima_atribuicao: ultima });

const ana = pessoa("ana", 3, "2026-12-10T10:00:00Z");
const bia = pessoa("bia", 1, "2026-12-10T12:00:00Z");
const caio = pessoa("caio", 2, "2026-12-10T09:00:00Z");

test("desativada: ninguém recebe, o chamado espera na fila", () => {
    assert.equal(escolherResponsavel([ana, bia, caio], cfg({ modo: "desativada" })), null);
});

test("rodízio: recebe quem pegou chamado há mais tempo", () => {
    assert.equal(escolherResponsavel([ana, bia, caio], cfg({ modo: "rodizio" }))?.id, "caio");
});

test("rodízio: quem nunca recebeu vem antes de todos", () => {
    assert.equal(escolherResponsavel([ana, pessoa("davi", 9, null)], cfg({ modo: "rodizio" }))?.id, "davi");
});

test("menos ocupado: recebe quem tem menos abertos; empate vai para o rodízio", () => {
    assert.equal(escolherResponsavel([ana, bia, caio], cfg({ modo: "menos_ocupado" }))?.id, "bia");
    const empate = [pessoa("eva", 1, "2026-12-10T08:00:00Z"), bia];
    assert.equal(escolherResponsavel(empate, cfg({ modo: "menos_ocupado" }))?.id, "eva");
});

test("só online: pula quem está em pausa ou offline", () => {
    const lista = [pessoa("fabi", 0, null, "pausa"), pessoa("gil", 0, null, "offline"), ana];
    assert.equal(escolherResponsavel(lista, cfg({ modo: "menos_ocupado", somente_online: true }))?.id, "ana");
    assert.equal(escolherResponsavel(lista.slice(0, 2), cfg({ modo: "rodizio", somente_online: true })), null);
});

test("limite por atendente: quem já está no limite não recebe; todos no limite = ninguém", () => {
    assert.equal(escolherResponsavel([ana, bia, caio], cfg({ modo: "rodizio", limite_por_atendente: 2 }))?.id, "bia");
    assert.equal(escolherResponsavel([ana, caio], cfg({ modo: "rodizio", limite_por_atendente: 2 })), null);
});

test("sem candidatos: ninguém recebe", () => {
    assert.equal(escolherResponsavel([], cfg({ modo: "rodizio" })), null);
});

test("validação: aceita a configuração e recusa valores inválidos com o campo certo", () => {
    assert.deepEqual(validarDistribuicao({ modo: "rodizio", somente_online: true, limite_por_atendente: 5 }).cfg, { modo: "rodizio", somente_online: true, limite_por_atendente: 5, ao_escalar: true });
    assert.equal(validarDistribuicao({ modo: "sorteio" }).erro?.campo, "modo");
    assert.equal(validarDistribuicao({ limite_por_atendente: -1 }).erro?.campo, "limite_por_atendente");
    assert.equal(validarDistribuicao({ limite_por_atendente: 1.5 }).erro?.campo, "limite_por_atendente");
    assert.equal(validarDistribuicao({ somente_online: "sim" }).erro?.campo, "somente_online");
});

// ---------------------------------------------------------------- carteira e cargo

const quem = (id, atende, extra) => ({ ...pessoa(id, 0, null), atende_chamados: atende, ...extra });

test("quem não responde chamados nunca recebe pela fila", () => {
    const pm = quem("ana", false), auditora = quem("bia", true, { abertos: 9 });
    assert.deepEqual(elegiveis([pm, auditora], cfg()).map((p) => p.id), ["bia"]);
    assert.equal(escolherResponsavel([pm, auditora], cfg({ modo: "menos_ocupado" })).id, "bia");
    assert.equal(escolherResponsavel([pm], cfg({ modo: "rodizio" })), null);
});

test("carteira: recebe quem responde chamados, mesmo com a distribuição desativada", () => {
    assert.equal(escolherDaCarteira([quem("ana", false), quem("bia", true)], cfg({ modo: "desativada" })).id, "bia");
});

test("carteira só com cargos de contatos, ou vazia, devolve null e vale a fila", () => {
    assert.equal(escolherDaCarteira([quem("ana", false)], cfg({ modo: "rodizio" })), null);
    assert.equal(escolherDaCarteira([], cfg()), null);
});

test("carteira: quem cuida do cliente recebe mesmo offline e no limite", () => {
    const r = escolherDaCarteira([quem("ana", true, { status: "offline", abertos: 9 })], cfg({ modo: "rodizio", somente_online: true, limite_por_atendente: 2 }));
    assert.equal(r.id, "ana");
});

test("carteira com duas pessoas: prefere quem está online; depois rodízio ou menos ocupada", () => {
    const a = quem("ana", true, { status: "offline", abertos: 1, ultima_atribuicao: "2026-12-10T08:00:00Z" });
    const b = quem("bia", true, { abertos: 3, ultima_atribuicao: "2026-12-10T09:00:00Z" });
    assert.equal(escolherDaCarteira([a, b], cfg({ somente_online: true })).id, "bia");
    assert.equal(escolherDaCarteira([a, b], cfg()).id, "ana");
    assert.equal(escolherDaCarteira([{ ...a, abertos: 5 }, b], cfg({ modo: "menos_ocupado" })).id, "bia");
});
