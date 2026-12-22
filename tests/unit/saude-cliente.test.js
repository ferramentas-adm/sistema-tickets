// Saúde do cliente (compartilhado/saudeCliente.js): a coluna Situação da aba Clientes e a ficha usam a mesma regra.
import assert from "node:assert/strict";
import { test } from "node:test";
import { saudeDoCliente } from "../../compartilhado/saudeCliente.js";

const AGORA = Date.parse("2026-12-18T12:00:00Z");
const ha = (dias) => new Date(AGORA - dias * 86_400_000).toISOString();
const base = { tem_pm: true, cadastro_pct: 100, cadencia_contato_dias: 7, ultimo_contato_em: ha(1), convite_aceito_em: ha(30), sla_vencidos: 0 };
const saude = (extra = {}) => saudeDoCliente({ ...base, ...extra }, AGORA);

test("tudo certo: em dia, com o motivo escrito", () => {
  assert.deepEqual(saude(), { situacao: "em_dia", motivos: ["Último contato há 1 dia"] });
  assert.deepEqual(saude({ ultimo_contato_em: ha(0.2) }).motivos, ["Último contato hoje"]);
});

test("atenção: sem PM, cadastro abaixo de 70% ou passou da cadência", () => {
  assert.deepEqual(saude({ tem_pm: false }), { situacao: "atencao", motivos: ["Sem PM"] });
  assert.deepEqual(saude({ cadastro_pct: 69 }), { situacao: "atencao", motivos: ["Cadastro em 69%"] });
  assert.equal(saude({ cadastro_pct: 70 }).situacao, "em_dia");
  assert.equal(saude({ ultimo_contato_em: ha(7) }).situacao, "em_dia", "no dia da cadência ainda está em dia");
  assert.deepEqual(saude({ ultimo_contato_em: ha(8) }), { situacao: "atencao", motivos: ["8 dias sem contato (o combinado é a cada 7 dias)"] });
});

test("em risco: prazo de chamado vencido ou o dobro da cadência", () => {
  assert.deepEqual(saude({ sla_vencidos: 1 }), { situacao: "em_risco", motivos: ["1 chamado com prazo vencido"] });
  assert.deepEqual(saude({ sla_vencidos: 2 }).motivos, ["2 chamados com prazo vencido"]);
  assert.equal(saude({ ultimo_contato_em: ha(13) }).situacao, "atencao");
  assert.equal(saude({ ultimo_contato_em: ha(14) }).situacao, "em_risco");
});

test("o mais grave vem primeiro e os outros motivos continuam na lista", () => {
  assert.deepEqual(saude({ sla_vencidos: 1, tem_pm: false, cadastro_pct: 40 }),
    { situacao: "em_risco", motivos: ["1 chamado com prazo vencido", "Sem PM", "Cadastro em 40%"] });
});

test("sem contato ainda: conta desde o aceite; sem aceite, a cadência não vale", () => {
  assert.equal(saude({ ultimo_contato_em: null, convite_aceito_em: ha(2) }).situacao, "em_dia");
  assert.deepEqual(saude({ ultimo_contato_em: null, convite_aceito_em: ha(2) }).motivos, ["Nenhum contato ainda"]);
  assert.deepEqual(saude({ ultimo_contato_em: null, convite_aceito_em: ha(9) }).motivos, ["9 dias sem contato (o combinado é a cada 7 dias)"]);
  assert.equal(saude({ ultimo_contato_em: null, convite_aceito_em: null }).situacao, "em_dia");
});

test("a cadência é a da empresa; sem ela, vale 7 dias", () => {
  assert.equal(saude({ cadencia_contato_dias: 30, ultimo_contato_em: ha(20) }).situacao, "em_dia");
  assert.equal(saude({ cadencia_contato_dias: null, ultimo_contato_em: ha(8) }).situacao, "atencao");
  assert.deepEqual(saude({ cadencia_contato_dias: 1, ultimo_contato_em: ha(2) }).motivos, ["2 dias sem contato (o combinado é todo dia)"]);
});
