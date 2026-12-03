// Motor do chatbot: bloco "artigo" com a resposta do FAQ. Rodar: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { executarBot } from "../../supabase/functions/_shared/chatbot.ts";

const bot = { blocos: [{ id: "a", tipo: "artigo" as const, texto: "Veja:", artigo_id: "art-1", proximo: null }] };

test("bloco artigo mostra a pergunta e a resposta do FAQ", () => {
  const falas: string[] = [];
  executarBot(bot, "a", (t) => falas.push(t), [{ id: "art-1", titulo: "Como reconectar?", resposta: "Leia o QR Code de novo.", url: null }]);
  assert.equal(falas[0], "Veja:\n\n📄 Como reconectar?\nLeia o QR Code de novo.");
});

test("bloco artigo com link mostra o link no fim", () => {
  const falas: string[] = [];
  executarBot(bot, "a", (t) => falas.push(t), [{ id: "art-1", titulo: "T", resposta: "R", url: "https://exemplo.com/t" }]);
  assert.equal(falas[0], "Veja:\n\n📄 T\nR\nhttps://exemplo.com/t");
});

test("artigo que o cliente não pode ver (fora da lista) mostra só o texto do bloco", () => {
  const falas: string[] = [];
  executarBot(bot, "a", (t) => falas.push(t), []);
  assert.equal(falas[0], "Veja:");
});
