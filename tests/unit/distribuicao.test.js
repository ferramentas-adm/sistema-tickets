// Distribuição automática de chamados: regra de escolha do responsável. Rodar: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { CARGO_PM, DISTRIBUICAO_PADRAO, escolherPm, escolherResponsavel, podeDesignar, validarDistribuicao } from "../../compartilhado/distribuicao.js";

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

// ---------------------------------------------------------------- PM do cliente (docs/memos/cargos-e-carteira.md)

const TI = "TI";
const colega = (id, cargos, na_carteira = false, extra = {}) => ({ ...pessoa(id, 0, null), cargos, na_carteira, ...extra });

test("PM: o chamado chega na PM da carteira do cliente, mesmo com a distribuição desativada", () => {
    const r = escolherPm([colega("ana", [CARGO_PM]), colega("bia", [CARGO_PM], true), colega("caio", [TI], true)], cfg({ modo: "desativada" }));
    assert.equal(r.escolhido.id, "bia");
    assert.equal(r.regra, "pm_da_carteira");
});

test("PM: cliente sem PM na carteira vai para outra PM, e não para um colega de outro cargo", () => {
    const r = escolherPm([colega("ana", [CARGO_PM]), colega("caio", [TI], true)], cfg());
    assert.equal(r.escolhido.id, "ana");
    assert.equal(r.regra, "pm");
});

test("PM: conta sem nenhuma PM devolve null, e vale a fila do nível", () => {
    assert.equal(escolherPm([colega("caio", [TI], true)], cfg({ modo: "rodizio" })), null);
});

test("PM: pessoa com dois cargos também é PM", () => {
    assert.equal(escolherPm([colega("duda", [TI, CARGO_PM], true)], cfg()).escolhido.id, "duda");
});

test("PM: a PM da carteira recebe offline e no limite, em vez de uma PM de outro cliente", () => {
    const r = escolherPm([colega("ana", [CARGO_PM], true, { status: "offline", abertos: 9 }), colega("bia", [CARGO_PM])],
        cfg({ modo: "rodizio", somente_online: true, limite_por_atendente: 2 }));
    assert.equal(r.escolhido.id, "ana");
});

test("PM: com duas na carteira, prefere quem está online; sem preferência, rodízio ou menos ocupada", () => {
    const ana = colega("ana", [CARGO_PM], true, { status: "offline", abertos: 1, ultima_atribuicao: "2026-12-10T08:00:00Z" });
    const bia = colega("bia", [CARGO_PM], true, { abertos: 3, ultima_atribuicao: "2026-12-10T09:00:00Z" });
    assert.equal(escolherPm([ana, bia], cfg({ somente_online: true })).escolhido.id, "bia");
    assert.equal(escolherPm([ana, bia], cfg()).escolhido.id, "ana");
    assert.equal(escolherPm([{ ...ana, abertos: 5 }, bia], cfg({ modo: "menos_ocupado" })).escolhido.id, "bia");
});

test("designar: a PM da carteira, ou qualquer PM quando o cliente não tem PM na carteira", () => {
    assert.equal(podeDesignar(colega("ana", [CARGO_PM], true), true), true);
    assert.equal(podeDesignar(colega("ana", [CARGO_PM]), false), true);
    assert.equal(podeDesignar(colega("ana", [CARGO_PM]), true), false, "PM de outro cliente não designa");
    assert.equal(podeDesignar(colega("caio", [TI], true), false), false, "quem foi designado não repassa");
});
