// Data esperada pelo cliente (compartilhado/prazos.js), a mesma regra na API, na tela e na demonstração.
// Rodar: node --test tests/unit/prazos.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { hojeNoFuso, motivoDataEsperada, prazoPassou } from "../../compartilhado/prazos.js";

test("data esperada: de hoje até 1 ano, no formato AAAA-MM-DD", () => {
  for (const ok of ["2026-12-17", "2026-12-18", "2027-12-17"]) assert.equal(motivoDataEsperada(ok, "2026-12-17"), null, ok);
  for (const ruim of ["2026-12-16", "2027-12-18", "17/12/2026", "2027-02-30", "", null, 20261217]) assert.ok(motivoDataEsperada(ruim, "2026-12-17"), String(ruim));
});

test("ano bissexto: 29/02 aceita até 28/02 do ano seguinte", () => {
  assert.equal(motivoDataEsperada("2029-02-28", "2028-02-29"), null);
  assert.ok(motivoDataEsperada("2029-03-01", "2028-02-29"));
});

test("hoje é o dia no fuso da conta", () => {
  const instante = new Date("2026-12-18T01:30:00Z");
  assert.equal(hojeNoFuso("America/Sao_Paulo", instante), "2026-12-17");
  assert.equal(hojeNoFuso("UTC", instante), "2026-12-18");
});

test("prazo vencido: do vencimento em diante; chamado sem prazo nunca vence", () => {
  const vence = "2026-12-18T15:00:00.000Z", t = Date.parse(vence);
  assert.deepEqual([t - 1, t, t + 1].map((agora) => prazoPassou(vence, agora)), [false, true, true]);
  assert.equal(prazoPassou(new Date(t), t), true);
  assert.equal(prazoPassou(null), false);
});
