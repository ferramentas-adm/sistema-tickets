// Distribuição automática de chamados: regra de escolha do responsável. Rodar: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { type Candidato, type ConfigDistribuicao, DISTRIBUICAO_PADRAO, escolherResponsavel, validarDistribuicao } from "../../supabase/functions/_shared/distribuicao.ts";

const cfg = (x: Partial<ConfigDistribuicao>): ConfigDistribuicao => ({ ...DISTRIBUICAO_PADRAO, ...x });
const pessoa = (id: string, abertos: number, ultima: string | null, status: Candidato["status"] = "online"): Candidato =>
  ({ id, nome: id, status, abertos, ultima_atribuicao: ultima });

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
  assert.deepEqual(validarDistribuicao({ modo: "rodizio", somente_online: true, limite_por_atendente: 5 }).cfg,
    { modo: "rodizio", somente_online: true, limite_por_atendente: 5, ao_escalar: true });
  assert.equal(validarDistribuicao({ modo: "sorteio" }).erro?.campo, "modo");
  assert.equal(validarDistribuicao({ limite_por_atendente: -1 }).erro?.campo, "limite_por_atendente");
  assert.equal(validarDistribuicao({ limite_por_atendente: 1.5 }).erro?.campo, "limite_por_atendente");
  assert.equal(validarDistribuicao({ somente_online: "sim" }).erro?.campo, "somente_online");
});
