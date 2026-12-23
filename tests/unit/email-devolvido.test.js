// Convite que não chega: erro de digitação, domínio que não existe e aviso de devolução do provedor.
// Rodar: node --test tests/unit/email-devolvido.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { MOTIVOS_DEVOLUCAO, motivoDaDevolucao, sugestaoDeEmail } from "../../compartilhado/emailDevolvido.js";
import { exigirDominioDeEmail, situacaoDoDominio } from "../../servidor/dominioEmail.js";

/** DNS falso: { MX: [status, [dados]], A: ..., AAAA: ... }. Guarda os endereços consultados. */
function dns(respostas, pedidos = []) {
  const tipos = { A: 1, MX: 15, AAAA: 28 };
  return async (url) => {
    pedidos.push(url);
    const tipo = new URL(url).searchParams.get("type");
    const [Status, dados] = respostas[tipo] ?? [0, []];
    return { ok: true, json: async () => ({ Status, Answer: dados.map((data) => ({ type: tipos[tipo], data })) }) };
  };
}
async function comResend(fn) {
  const antes = process.env.EMAIL_PROVEDOR;
  process.env.EMAIL_PROVEDOR = "resend";
  try { return await fn(); }
  finally { if (antes === undefined) delete process.env.EMAIL_PROVEDOR; else process.env.EMAIL_PROVEDOR = antes; }
}

test("erro de digitação de provedor conhecido vira sugestão; o certo e o desconhecido passam", () => {
  assert.equal(sugestaoDeEmail("ana@gmial.com"), "ana@gmail.com");
  assert.equal(sugestaoDeEmail("ana@hotmial.com"), "ana@hotmail.com");
  for (const e of ["ana@gmail.com", "ana@mail.com", "ana@empresa.com.br", "ana@constructor"])
    assert.equal(sugestaoDeEmail(e), null);
});

test("domínio: existe, não existe, não recebe e sem resposta", async () => {
  assert.equal(await situacaoDoDominio("a.com", dns({ MX: [0, ["10 mx.a.com."]] })), "ok");
  assert.equal(await situacaoDoDominio("a.con", dns({ MX: [3, []] })), "nao_existe");
  assert.equal(await situacaoDoDominio("a.com", dns({ MX: [0, ["0 ."]] })), "nao_recebe");
  assert.equal(await situacaoDoDominio("a.com", dns({ A: [0, ["1.2.3.4"]] })), "ok", "sem MX, vale o endereço do domínio");
  assert.equal(await situacaoDoDominio("a.com", dns({})), "nao_recebe");
  assert.equal(await situacaoDoDominio("a.com", dns({ MX: [2, []] })), "sem_resposta");
  assert.equal(await situacaoDoDominio("a.com", async () => { throw new Error("fora do ar"); }), "sem_resposta");
});

test("convite: recusa no campo, manda só o domínio na consulta e não trava com o DNS fora do ar", async () => {
  await comResend(async () => {
    const pedidos = [];
    await assert.rejects(exigirDominioDeEmail("maria.segredo@a.con", "dono_email", dns({ MX: [3, []] }, pedidos)),
      (e) => e.status === 400 && e.campo === "dono_email" && /a\.con não existe/.test(e.message));
    assert.ok(pedidos.length && pedidos.every((u) => !u.includes("maria")), "o endereço da pessoa não sai do servidor");
    await assert.rejects(exigirDominioDeEmail("ana@gmial.com"), /ana@gmail\.com/);
    await exigirDominioDeEmail("ana@a.com", "email", async () => { throw new Error("fora do ar"); });
    await exigirDominioDeEmail("ana@empresa.example", "email", async () => assert.fail("endereço de teste não consulta"));
  });
});

test("aviso do provedor: só a devolução de verdade marca o convite", () => {
  const voltou = (type, subType) => motivoDaDevolucao({ type: "email.bounced", data: { bounce: { type, subType } } });
  assert.equal(voltou("Permanent", "General"), "recusado");
  assert.equal(voltou("Undetermined", "Undetermined"), "recusado");
  assert.equal(voltou("Transient", "MailboxFull"), "caixa_cheia");
  assert.equal(voltou("Transient", "General"), null, "resposta automática de férias não é devolução");
  assert.equal(motivoDaDevolucao({ type: "email.suppressed", data: {} }), "bloqueado");
  assert.equal(motivoDaDevolucao({ type: "email.received", data: {} }), null);
  assert.equal(motivoDaDevolucao({ type: "email.delivered" }), null);
  for (const m of ["recusado", "caixa_cheia", "bloqueado"])
    assert.ok(MOTIVOS_DEVOLUCAO[m]);
});
