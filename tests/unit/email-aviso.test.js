// Avisos de chamado e de contato no visual do ClivDesk (compartilhado/emailAviso.js). Rodar: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { avisoDaFila, avisoDeContato } from "../../compartilhado/emailAviso.js";

const LINK = "https://tickets.exemplo.com/chamados/abc";
const daFila = (x = {}) => avisoDaFila({
    assunto: "Chamado #12: Erro no painel", remetente_nome: "Empresa Exemplo", para_cliente: true,
    corpo: `Chamado #12 aberto\n\nRecebemos o seu chamado #12. Previsão de retorno até 23/12/2026 às 17:56.\n\nAssunto: Erro no painel\nAcesse: ${LINK}\n\nEmpresa Exemplo · Suporte`, ...x,
});
/** Texto visível do HTML, com os espaços juntos. */
const visivel = (html) => html.replace(/<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
const h1 = (html) => visivel(/<h1[\s\S]*?<\/h1>/.exec(html)[0]).trim();

test("aviso da fila: título, texto, assunto e botão do chamado", () => {
    const html = daFila();
    assert.equal(h1(html), "Chamado #12 aberto");
    assert.ok(visivel(html).includes("Previsão de retorno até 23/12/2026 às 17:56."));
    assert.ok(visivel(html).includes("Erro no painel"));
    assert.ok(html.includes(`href="${LINK}"`));
    assert.ok(!visivel(html).includes("Acesse:") && !visivel(html).includes("· Suporte"), "o que virou botão e rodapé não se repete");
});

test("resposta da equipe com 'Assunto:' no meio não perde texto; os parágrafos ficam", () => {
    const html = daFila({ corpo: `Nova resposta no chamado #12\n\nVeja:\n\nAssunto: do anexo\n\nObrigado\n\nAssunto: Erro no painel\nAcesse: ${LINK}\n\nEmpresa Exemplo · Suporte` });
    for (const parte of ["Veja:", "Assunto: do anexo", "Obrigado"])
        assert.ok(visivel(html).includes(parte), parte);
});

test("sem link do chamado não há botão; link que não é da web também não", () => {
    const sem = "Chamado #12 encerrado\n\nO chamado foi encerrado.\n\nAssunto: Erro\n\nEmpresa Exemplo · Suporte";
    assert.ok(!daFila({ corpo: sem }).includes("Abrir o chamado"));
    assert.ok(!daFila({ corpo: sem.replace("Assunto: Erro", "Assunto: Erro\nAcesse: javascript:alert(1)") }).includes("javascript:"));
});

test("aviso sem título usa o assunto do e-mail, e o endereço no texto vira link sem o ponto final", () => {
    const html = daFila({ aviso: "remetente_nao_cadastrado", para_cliente: false, assunto: "Não conseguimos abrir seu chamado", corpo: "Olá. O endereço não está cadastrado. Veja em https://x.exemplo.com/entrar.\n\nEmpresa Exemplo · Suporte" });
    assert.equal(h1(html), "Não conseguimos abrir seu chamado");
    assert.ok(html.includes('href="https://x.exemplo.com/entrar"'));
    assert.ok(visivel(html).includes("porque escreveu para a empresa Empresa Exemplo"));
});

test("'basta responder' só aparece quando a resposta por e-mail está ligada", () => {
    assert.ok(!daFila().includes("basta responder"));
    assert.ok(daFila({ podeResponder: true }).includes("basta responder a este e-mail"));
});

test("cliente e equipe têm rodapés diferentes", () => {
    assert.ok(visivel(daFila()).includes("porque é cliente da empresa"));
    assert.ok(visivel(daFila({ para_cliente: false })).includes("porque faz parte da equipe"));
});

test("contato: mensagem, quem escreveu e botão; tudo escapado", () => {
    const mau = '<img src=x onerror="a()">';
    const html = avisoDeContato({ nome: mau, conta: "Empresa Exemplo", quem: "Ana", assunto: mau, numero: 7, mensagem: `Oi\n\n${mau}`, link: "https://x.exemplo.com/entrar" });
    assert.ok(!html.includes("<img"));
    assert.ok(visivel(html).includes("Ana escreveu para você:") && visivel(html).includes("contato #7"));
    assert.ok(!daFila({ corpo: `Chamado #12 aberto\n\n${mau}\n\nAssunto: ${mau}\n\nX · Suporte` }).includes("<img"));
});
