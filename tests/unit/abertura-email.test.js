// Abertura de chamado por e-mail (decisão 0028): motivo pelo assunto, [#N], ids dos e-mails do sistema e robôs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cabecalho, idsDosNossosEmails, messageIdSeguro, motivoDoEmail, numeroNoAssunto, remetenteAutomatico, textoDaResposta, textoInteiro } from "../../compartilhado/emailEntrada.js";

test("motivo: assunto sem Re/Fwd/Enc/RES e sem [#N], até 150 caracteres", () => {
  assert.equal(motivoDoEmail("Cancelamento do contrato", "x"), "Cancelamento do contrato");
  assert.equal(motivoDoEmail("RES: Enc: Fwd:  Re: Cancelamento", ""), "Cancelamento");
  assert.equal(motivoDoEmail("Re: [#12] Cancelamento do plano", ""), "Cancelamento do plano");
  assert.equal(motivoDoEmail("TR: AW: WG: Fw[2]: Quero cancelar", ""), "Quero cancelar");
  assert.equal(motivoDoEmail("x".repeat(200), "").length, 150);
  // "Reembolso" começa com "Re", mas não é prefixo.
  assert.equal(motivoDoEmail("Reembolso e cancelamento", ""), "Reembolso e cancelamento");
});

test("motivo: assunto vazio ou curto vira (sem assunto) com o começo do texto", () => {
  assert.equal(motivoDoEmail("", "Quero cancelar o meu plano a partir de janeiro."), "(sem assunto) Quero cancelar o meu plano a partir de janeiro.");
  assert.equal(motivoDoEmail("Re: oi", "Bom dia"), "(sem assunto) Bom dia");
  assert.equal(motivoDoEmail(null, ""), "(sem assunto)");
  assert.equal(motivoDoEmail("", "a".repeat(300)).length, 150);
});

test("[#N] no assunto", () => {
  assert.equal(numeroNoAssunto("Re: [#123] Cancelamento"), 123);
  assert.equal(numeroNoAssunto("Chamado #123: Cancelamento"), null);
  assert.equal(numeroNoAssunto("[#] nada"), null);
  assert.equal(numeroNoAssunto(undefined), null);
});

test("ids dos e-mails do sistema em In-Reply-To e References, só do domínio de entrada", () => {
  const a = "0b8c9a51-6a1f-4e8e-9d44-5b0b8c9a51aa", b = "1c8c9a51-6a1f-4e8e-9d44-5b0b8c9a51bb";
  const cab = { "In-Reply-To": `<${a}@entrada.exemplo.com>`, References: `<x@gmail.com> <${b}@ENTRADA.exemplo.com> <${a}@entrada.exemplo.com>` };
  assert.deepEqual(idsDosNossosEmails(cab, "entrada.exemplo.com"), [a, b]);
  assert.deepEqual(idsDosNossosEmails([{ name: "references", value: `<${a}@outro.com>` }], "entrada.exemplo.com"), []);
  assert.deepEqual(idsDosNossosEmails({ References: `<${a}@entradaXexemplo.com>` }, "entrada.exemplo.com"), [], "o ponto do domínio não é curinga");
  assert.equal(cabecalho([{ name: "X-A", value: "1" }], "x-a"), "1");
});

test("Message-ID só na forma <a@b>: ele volta em cabeçalhos", () => {
  assert.equal(messageIdSeguro(" <abc.123@mail.gmail.com> "), "<abc.123@mail.gmail.com>");
  for (const ruim of ["abc@x", "<a b@x>", "<a@x>\r\nBcc: y@z", "<@x>", null, `<${"a".repeat(300)}@x>`])
    assert.equal(messageIdSeguro(ruim), null, String(ruim));
});

test("robô: devolução, não responda, lista e resposta automática", () => {
  for (const de of ["mailer-daemon@googlemail.com", "postmaster@empresa.com", "noreply@x.com", "no-reply@x.com", "nao-responda@banco.com.br", "bounce+abc@x.com"])
    assert.ok(remetenteAutomatico(de, {}), de);
  assert.ok(remetenteAutomatico("ana@x.com", { "List-Unsubscribe": "<mailto:sair@x.com>" }));
  assert.ok(remetenteAutomatico("ana@x.com", { "Auto-Submitted": "auto-replied" }));
  assert.equal(remetenteAutomatico("ana@x.com", { "Auto-Submitted": "no" }), null);
  assert.equal(remetenteAutomatico("replyana@x.com", {}), null);
});

test("encaminhamento só em HTML: o texto inteiro guarda a mensagem encaminhada", () => {
  const html = '<div>&nbsp;</div><div id="divRplyFwdMsg"><b>De:</b> Ana</div><div>Quero cancelar o plano.</div>';
  assert.equal(textoDaResposta({ text: null, html }), "", "a resposta corta a citação");
  const inteiro = textoInteiro({ text: null, html });
  assert.match(inteiro, /De: Ana/);
  assert.match(inteiro, /Quero cancelar o plano\./);
  assert.equal(textoInteiro({ text: " a\r\nb \n\n\n\nc ", html: "<p>x</p>" }), "a\nb\n\nc", "texto puro tem a vez");
  assert.equal(textoInteiro({}), "");
});
