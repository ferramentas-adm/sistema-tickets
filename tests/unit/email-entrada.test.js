// Resposta por e-mail: corte do texto citado, respostas automáticas, token do chamado e assinatura do webhook.
// Rodar: node --test tests/unit/email-entrada.test.js
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { enderecoDe, motivoAutomatico, textoDaResposta, tokenDosEnderecos } from "../../compartilhado/emailEntrada.js";
import { assinaturaConfere, tokenDoChamado } from "../../servidor/emailEntrada.js";

const RESPOSTA = "Bom dia!\n\nO erro continua na tela de agenda.";
const resposta = (text, html) => textoDaResposta({ text, html });

const CITADOS = {
  "Gmail em português": `${RESPOSTA}\n\nEm qui., 17 de dez. de 2026 às 10:12, Conta Suporte <suporte@exemplo.com> escreveu:\n\n> Nova resposta no chamado #12\n>\n> Acesse: https://exemplo.com\n`,
  "Gmail com o cabeçalho quebrado em duas linhas": `${RESPOSTA}\n\nEm qui., 17 de dez. de 2026 às 10:12, Conta Suporte com Nome Comprido <\nsuporte@exemplo.com> escreveu:\n\n> Nova resposta\n`,
  "Gmail em inglês": `${RESPOSTA}\n\nOn Thu, Dec 17, 2026 at 10:12 AM Conta Suporte <suporte@exemplo.com> wrote:\n\n> Nova resposta\n> no chamado`,
  "Outlook em português": `${RESPOSTA}\n\n________________________________\nDe: Conta Suporte <suporte@exemplo.com>\nEnviado: quinta-feira, 17 de dezembro de 2026 10:12\nPara: Cliente <cliente@exemplo.com>\nAssunto: Chamado #12: Agenda\n\nNova resposta no chamado #12`,
  "Outlook em inglês, sem a linha": `${RESPOSTA}\n\nFrom: Conta Suporte <suporte@exemplo.com>\nSent: Thursday, December 17, 2026 10:12 AM\nTo: Cliente <cliente@exemplo.com>\nSubject: Chamado #12: Agenda\n\nNova resposta`,
  "Outlook antigo": `${RESPOSTA}\n\n-----Mensagem original-----\nDe: Conta Suporte\nNova resposta`,
  "Apple Mail em português": `${RESPOSTA}\n\nEnviado do meu iPhone\n\n> Em 17 de dez. de 2026, à(s) 10:12, Conta Suporte <suporte@exemplo.com> escreveu:\n> \n> Nova resposta\n`,
  "Apple Mail em inglês": `${RESPOSTA}\n\nSent from my iPhone\n\n> On Dec 17, 2026, at 10:12 AM, Conta Suporte <suporte@exemplo.com> wrote:\n>\n> Nova resposta\n`,
  "assinatura": `${RESPOSTA}\n\n-- \nFulana de Tal\nGerente · (11) 90000-0000`,
};
for (const [nome, texto] of Object.entries(CITADOS))
  test(`corta o texto citado: ${nome}`, () => {
    assert.equal(resposta(texto), RESPOSTA);
    assert.equal(resposta(texto.replace(/\n/g, "\r\n")), RESPOSTA, "com quebra de linha do Windows");
  });

test("mantém a resposta escrita no meio do texto citado", () => {
  const t = "Em qui., 17 de dez. de 2026 às 10:12, Suporte <s@exemplo.com> escreveu:\n\n> Qual navegador?\n\nChrome.\n\n> Qual versão?\n\nA mais nova.";
  assert.equal(resposta(t), "Chrome.\n\nA mais nova.");
});

test("não corta frase comum que parece cabeçalho", () => {
  const t = "Em reunião, a Ana escreveu:\npodemos seguir com a opção 2.\nDe: hoje até sexta.";
  assert.equal(resposta(t), t);
});

test("sem texto puro, usa o HTML e corta as citações dos três programas", () => {
  const gmail = `<div dir="ltr">Bom dia!<br><br>O erro continua na tela de agenda.</div><br><div class="gmail_quote"><div>Em qui. Suporte escreveu:</div><blockquote>Nova resposta</blockquote></div>`;
  const outlook = `<html><head><style>p{margin:0}</style></head><body><p>Bom dia!</p><p>O erro &eacute; na tela &lt;agenda&gt;&nbsp;agora.</p><div id="divRplyFwdMsg"><b>De:</b> Suporte</div><p>Nova resposta</p></body></html>`;
  const apple = `<div>Bom dia!</div><blockquote type="cite"><div>Em 17 de dez.</div></blockquote>`;
  assert.equal(resposta(null, gmail), RESPOSTA);
  assert.equal(resposta(null, outlook), "Bom dia!\nO erro é na tela <agenda> agora.");
  assert.equal(resposta("", apple), "Bom dia!");
  assert.ok(!resposta(null, `<p>Oi</p><script>alert(1)</script>`).includes("alert"));
});

test("só citação ou assinatura: resposta vazia", () => {
  assert.equal(resposta("\n\n> Nova resposta\n> no chamado"), "");
  assert.equal(resposta("-- \nFulana"), "");
  assert.equal(resposta(null, null), "");
});

test("reconhece resposta automática, em objeto ou em lista, sem diferenciar maiúsculas", () => {
  assert.ok(motivoAutomatico({ "Auto-Submitted": "auto-replied" }));
  assert.ok(motivoAutomatico({ "auto-submitted": "auto-generated (rejected)" }));
  assert.ok(motivoAutomatico([{ name: "X-Autoreply", value: "yes" }]));
  assert.ok(motivoAutomatico({ Precedence: "bulk" }));
  assert.equal(motivoAutomatico({ "Auto-Submitted": "no", Precedence: "normal", Subject: "Re: Chamado" }), null);
  assert.equal(motivoAutomatico(undefined), null);
});

test("endereço e token saem de qualquer formato de destinatário", () => {
  assert.equal(enderecoDe('"Fulana, de Tal" <Fulana@Exemplo.com>'), "fulana@exemplo.com");
  assert.equal(enderecoDe("fulana@exemplo.com"), "fulana@exemplo.com");
  assert.equal(enderecoDe("sem endereço"), null);
  const d = "entrada.exemplo.com";
  assert.equal(tokenDosEnderecos(["outro@exemplo.com", "Suporte <chamado+AbC234@Entrada.exemplo.com>"], d), "abc234");
  assert.equal(tokenDosEnderecos(["chamado+abc234@entrada.exemplo.com.br", "chamado@entrada.exemplo.com"], d), null);
});

test("token do chamado: curto, só letras e números, e muda com a conta, o chamado e o segredo", () => {
  const s = "segredo-de-teste-0123456789abcdef0123";
  const t = tokenDoChamado(s, "conta-1", "chamado-1");
  assert.match(t, /^[a-z2-7]{26}$/);
  assert.equal(t, tokenDoChamado(s, "conta-1", "chamado-1"));
  for (const outro of [tokenDoChamado(s, "conta-2", "chamado-1"), tokenDoChamado(s, "conta-1", "chamado-2"), tokenDoChamado(s + "x", "conta-1", "chamado-1")])
    assert.notEqual(t, outro);
});

test("assinatura do webhook: só aceita o corpo exato, com o segredo certo e recente", () => {
  const segredo = "whsec_" + Buffer.from("segredo de teste do webhook").toString("base64");
  const agora = Date.parse("2026-12-17T12:00:00Z");
  const corpo = '{"type":"email.received"}';
  const ts = String(agora / 1000);
  const assina = (c, s = segredo, t = ts) => "v1," + crypto.createHmac("sha256", Buffer.from(s.slice(6), "base64")).update(`msg_1.${t}.${c}`).digest("base64");
  const confere = (o = {}) => assinaturaConfere({ segredo, id: "msg_1", carimbo: ts, assinaturas: assina(corpo), corpo, agora, ...o });
  assert.equal(confere(), true);
  assert.equal(confere({ assinaturas: `v1,AAAA ${assina(corpo)}` }), true, "troca de segredo manda duas assinaturas");
  assert.equal(confere({ corpo: corpo + " " }), false);
  assert.equal(confere({ assinaturas: assina(corpo, "whsec_" + Buffer.from("outro").toString("base64")) }), false);
  assert.equal(confere({ agora: agora + 6 * 60_000 }), false, "repetição antiga");
  for (const falta of ["segredo", "id", "carimbo", "assinaturas"]) assert.equal(confere({ [falta]: "" }), false, falta);
});
