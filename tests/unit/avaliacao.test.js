import assert from "node:assert/strict";
import { test } from "node:test";
import { regraDaAvaliacao } from "../../compartilhado/avaliacao.js";

const agora = Date.parse("2026-12-18T12:00:00Z");
const pol = (x = {}) => ({ "avaliacao.chamado_ao_finalizar": true, "avaliacao.nps": true, "avaliacao.dias_para_responder": 7, ...x });
const ha = (dias, status = "resolvido") => ({ status, resolvido_em: new Date(agora - dias * 86_400_000).toISOString(), fechado_em: null });
const pode = (p, t) => regraDaAvaliacao(p, t, agora).pode;

test("nota: só depois de resolver, dentro dos dias da conta e com a pesquisa ligada", () => {
    assert.equal(pode(pol(), ha(1)), true);
    assert.equal(pode(pol(), ha(7)), true, "o último dia vale");
    assert.equal(pode(pol(), ha(8)), false);
    assert.equal(pode(pol({ "avaliacao.dias_para_responder": 0 }), ha(300)), true, "zero é sem limite");
    assert.equal(pode(pol({ "avaliacao.chamado_ao_finalizar": false }), ha(1)), false);
    assert.equal(pode(pol(), ha(1, "em_atendimento")), false);
    // Encerrado à mão, sem passar por Resolvido: conta de quando fechou.
    assert.equal(pode(pol(), { status: "fechado", resolvido_em: null, fechado_em: new Date(agora - 86_400_000) }), true);
    assert.equal(regraDaAvaliacao(pol({ "avaliacao.nps": false }), ha(1), agora).nps, false);
});
