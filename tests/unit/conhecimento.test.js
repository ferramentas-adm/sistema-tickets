// Base de conhecimento por produto (FAQ). Rodar: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { buscarArtigos, validarArtigo, visivelParaCliente } from "../../compartilhado/conhecimento.js";

const A = "prod-a";
const B = "prod-b";
const art = (titulo, resposta, produtos = [], extra = {}) => ({ id: titulo, titulo, resposta, secao: null, palavras_chave: [], produtos, publicado: true, ...extra });

test("cliente vê artigo do produto dele e artigo geral (sem produto)", () => {
    assert.equal(visivelParaCliente(art("x", "y", [A]), [A]), true);
    assert.equal(visivelParaCliente(art("x", "y", []), [A]), true);
});

test("cliente não vê artigo de produto que a empresa não tem", () => {
    assert.equal(visivelParaCliente(art("x", "y", [B]), [A]), false);
    assert.equal(visivelParaCliente(art("x", "y", [B]), []), false);
});

test("cliente com os dois produtos vê os artigos de ambos", () => {
    assert.equal(visivelParaCliente(art("x", "y", [B]), [A, B]), true);
});

test("cliente nunca vê rascunho, mesmo do produto dele", () => {
    assert.equal(visivelParaCliente(art("x", "y", [A], { publicado: false }), [A]), false);
});

test("busca ignora acento e maiúsculas e acha pela pergunta ou pela resposta", () => {
    const lista = [art("Como conectar o WhatsApp?", "Leia o QR Code."), art("O que é o Raio-X?", "É o diagnóstico do negócio.")];
    assert.deepEqual(buscarArtigos(lista, "whatsapp").map((a) => a.titulo), ["Como conectar o WhatsApp?"]);
    assert.deepEqual(buscarArtigos(lista, "DIAGNOSTICO").map((a) => a.titulo), ["O que é o Raio-X?"]);
});

test("busca põe primeiro quem casa no título e com mais termos", () => {
    const lista = [
        art("Posso pausar a operação?", "Sim, combine com o especialista e o relatório para."),
        art("Quando chega o relatório semanal?", "Toda sexta-feira, no grupo."),
    ];
    assert.deepEqual(buscarArtigos(lista, "relatório semanal").map((a) => a.titulo), ["Quando chega o relatório semanal?", "Posso pausar a operação?"]);
});

test("busca: termo raro pesa mais que termo que aparece em quase tudo", () => {
    const lista = [
        art("Por que preciso de um WhatsApp comercial?", "Para separar do pessoal."),
        art("Como conecto o WhatsApp comercial?", "Pelo QR Code."),
        art("Posso usar número com API oficial do WhatsApp?", "Sim."),
        art("O número caiu ou foi bloqueado. E agora?", "Reconecte pelo QR Code."),
    ];
    assert.equal(buscarArtigos(lista, "whatsapp bloqueado")[0].titulo, "O número caiu ou foi bloqueado. E agora?");
});

test("busca: variações da palavra (trocar/troca, cancelar/cancelamento) também casam", () => {
    const lista = [art("Como peço a troca do profissional?", "Fale com o especialista."), art("Como funciona o cancelamento?", "Pelo grupo.")];
    assert.equal(buscarArtigos(lista, "trocar")[0]?.titulo, "Como peço a troca do profissional?");
    assert.equal(buscarArtigos(lista, "cancelar")[0]?.titulo, "Como funciona o cancelamento?");
});

test("busca acha por palavra-chave e ignora termos curtos", () => {
    const lista = [art("Como mudar o número?", "Fale com o time.", [], { palavras_chave: ["chip", "telefone"] })];
    assert.equal(buscarArtigos(lista, "telefone").length, 1);
    assert.equal(buscarArtigos(lista, "de o").length, 0);
});

test("valida artigo: pergunta e resposta obrigatórias, produtos em lista", () => {
    assert.throws(() => validarArtigo({ titulo: "", resposta: "x" }), { campo: "titulo" });
    assert.throws(() => validarArtigo({ titulo: "x", resposta: "" }), { campo: "resposta" });
    assert.throws(() => validarArtigo({ titulo: "x", resposta: "y", produtos: "A" }), { campo: "produtos" });
    const v = validarArtigo({ titulo: "  Pergunta?  ", resposta: "Resposta.", palavras_chave: ["a", " b "] });
    assert.equal(v.titulo, "Pergunta?");
    assert.deepEqual(v.palavras_chave, ["a", "b"]);
    assert.equal(v.publicado, false);
});

test("valida artigo parcial (PATCH): só os campos enviados", () => {
    assert.deepEqual(validarArtigo({ publicado: true }, true), { publicado: true });
});

