// Linha do tempo dos trâmites do chamado (compartilhado/tramites.js).
import assert from "node:assert/strict";
import { test } from "node:test";
import { anexosDaAbertura, contarTramites, iniciais, linhaDoTempo } from "../../compartilhado/tramites.js";

const textos = {
    nivel: (n) => ({ N1: "Básico", N2: "Intermediário", N3: "Avançado" })[n] ?? n,
    status: { novo: "Novo", em_atendimento: "Em atendimento", aguardando_cliente: "Aguardando cliente", resolvido: "Resolvido" },
};
const h = (n) => `2026-12-17T1${n}:00:00.000Z`;

function chamado(extra = {}) {
    return {
        assunto: "Relatório de vendas sai em branco",
        descricao: "O relatório de novembro abre sem nenhuma linha.",
        categoria: null,
        campos_extras: {},
        criado_em: h(0),
        aberto_por: { id: "u-cli", nome: "Clara Cliente" },
        empresa_cliente: { id: "e-1", nome: "Padaria Pão Fictício" },
        mensagens: [
            { id: "m1", tipo: "publica", corpo: "Já estou verificando.", autor_id: "u-carla", autor_nome: "Carla Colaboradora", autor_perfil: "atendente", criado_em: h(1) },
            { id: "m2", tipo: "nota_interna", corpo: "Conferir o filtro.", autor_id: "u-carla", autor_nome: "Carla Colaboradora", autor_perfil: "atendente", criado_em: h(2) },
            { id: "m3", tipo: "publica", corpo: "Obrigada!", autor_id: "u-cli", autor_nome: "Clara Cliente", autor_perfil: "cliente", criado_em: h(3), corpo_mascarado: true },
            { id: "m4", tipo: "sistema", corpo: "Chamado reaberto pelo e-mail.", autor_id: null, autor_nome: null, autor_perfil: null, criado_em: h(4) },
        ],
        eventos: [
            { id: "e1", tipo: "responsavel", de: null, para: "u-sumiu", dados: {}, criado_em: h(1) },
            { id: "e2", tipo: "status", de: "em_atendimento", para: "aguardando_cliente", dados: {}, criado_em: h(2) },
            { id: "e3", tipo: "prioridade", de: "normal", para: "alta", dados: {}, criado_em: h(2) },
            { id: "e4", tipo: "mensagem", de: null, para: null, dados: {}, criado_em: h(1) },
        ],
        ...extra,
    };
}
const nomeDe = (id) => ({ "u-carla": "Carla Colaboradora" })[id] ?? null;

test("nota interna e eventos internos nunca aparecem na visão do cliente", () => {
    const itens = linhaDoTempo(chamado(), { visaoCliente: true, nomeDe, textos });
    assert.equal(itens.some((i) => i.interna), false);
    assert.equal(itens.some((i) => i.tipo === "evento" && i.id.startsWith("ev-")), false);
    assert.deepEqual(itens.map((i) => i.id), ["m4", "m3", "m1", "abertura"]);
});

test("visão da equipe: mais recente primeiro, abertura por último, com nota e eventos", () => {
    const itens = linhaDoTempo(chamado(), { visaoCliente: false, nomeDe, textos });
    assert.deepEqual(itens.map((i) => i.id), ["m4", "m3", "m2", "ev-e3", "ev-e2", "m1", "ev-e1", "abertura"]);
    assert.equal(itens.find((i) => i.id === "m2").interna, true);
    assert.equal(itens.find((i) => i.id === "m4").tipo, "evento");
});

test("prioridade e abertura por e-mail viram linha só para a equipe", () => {
    const t = chamado({ mensagens: [], eventos: [
        { id: "a1", tipo: "criado", de: null, para: "novo", dados: { origem: "email", motivo: "Criado por e-mail enviado para cancelamento@exemplo.com" }, criado_em: h(0) },
        { id: "a2", tipo: "prioridade", de: "urgente", para: "critica", dados: { motivo: "Cliente top no Helum", automatico: true }, criado_em: h(1) },
        { id: "a3", tipo: "criado", de: null, para: "novo", dados: { origem: "tela" }, criado_em: h(2) },
    ] });
    const comPrioridade = { ...textos, prioridade: { urgente: "Urgente", critica: "Crítica" } };
    const eventos = linhaDoTempo(t, { visaoCliente: false, ordem: "antigo", nomeDe, textos: comPrioridade }).filter((i) => i.tipo === "evento");
    assert.deepEqual(eventos.map((i) => i.texto), [
        "Criado por e-mail enviado para cancelamento@exemplo.com",
        "Prioridade mudou de Urgente para Crítica: cliente top no Helum. Mudança automática.",
    ]);
    assert.deepEqual(linhaDoTempo(t, { visaoCliente: true, nomeDe, textos: comPrioridade }).map((i) => i.id), ["abertura"]);
});

test("ordem antigo inverte a lista", () => {
    const itens = linhaDoTempo(chamado(), { visaoCliente: true, ordem: "antigo", nomeDe, textos });
    assert.deepEqual(itens.map((i) => i.id), ["abertura", "m1", "m3", "m4"]);
});

test("abertura mostra só Assunto quando não há categoria", () => {
    const [abertura] = linhaDoTempo(chamado(), { visaoCliente: true, ordem: "antigo", nomeDe, textos });
    assert.deepEqual(abertura.campos, [{ rotulo: "Assunto", valor: "Relatório de vendas sai em branco" }]);
    assert.equal(abertura.texto, "O relatório de novembro abre sem nenhuma linha.");
    assert.deepEqual(abertura.autor, { nome: "Clara Cliente", cliente: true });
});

test("abertura mostra Categoria e campos extras com o rótulo", () => {
    const t = chamado({ categoria: { id: "c1", nome: "Relatórios" }, campos_extras: { email_usado: "clara@exemplo.com", vazio: "" } });
    const [abertura] = linhaDoTempo(t, { visaoCliente: true, ordem: "antigo", nomeDe, textos, rotuloCampo: (k) => (k === "email_usado" ? "E-mail usado" : k) });
    assert.deepEqual(abertura.campos, [
        { rotulo: "Assunto", valor: "Relatório de vendas sai em branco" },
        { rotulo: "Categoria", valor: "Relatórios" },
        { rotulo: "E-mail usado", valor: "clara@exemplo.com" },
    ]);
});

test("eventos em texto: responsável desconhecido vira outra pessoa e status em português", () => {
    const itens = linhaDoTempo(chamado(), { visaoCliente: false, nomeDe, textos });
    assert.equal(itens.find((i) => i.id === "ev-e1").texto, "Responsável: ninguém → outra pessoa");
    assert.equal(itens.find((i) => i.id === "ev-e2").texto, "Status: Em atendimento → Aguardando cliente");
});

test("evento de nível e reabertura", () => {
    const t = chamado({ mensagens: [], eventos: [
        { id: "n", tipo: "nivel", de: "N1", para: "N2", dados: {}, criado_em: h(1) },
        { id: "r", tipo: "reaberto", de: "resolvido", para: "em_atendimento", dados: {}, criado_em: h(2) },
    ] });
    const itens = linhaDoTempo(t, { visaoCliente: false, nomeDe, textos });
    assert.deepEqual(itens.map((i) => (i.tipo === "evento" ? i.texto : i.id)), ["Chamado reaberto", "Nível: Básico → Intermediário", "abertura"]);
});

test("para: equipe escreve ao cliente e cliente escreve à equipe", () => {
    const itens = linhaDoTempo(chamado(), { visaoCliente: false, nomeDe, textos });
    assert.equal(itens.find((i) => i.id === "m1").para, "Clara Cliente (Padaria Pão Fictício)");
    assert.equal(itens.find((i) => i.id === "m3").para, "Equipe");
    assert.equal(itens.find((i) => i.id === "m3").mascarado, true);
    assert.deepEqual(itens.find((i) => i.id === "m1").autor, { nome: "Carla Colaboradora", cliente: false });
});

test("chamado aberto pela API: para mostra só a empresa", () => {
    const t = chamado({ aberto_por: null });
    const itens = linhaDoTempo(t, { visaoCliente: false, nomeDe, textos });
    assert.equal(itens.find((i) => i.id === "m1").para, "Padaria Pão Fictício");
    assert.deepEqual(itens.at(-1).autor, { nome: "Sistema", cliente: false });
});

test("contarTramites: sem mensagens é 1; eventos não contam", () => {
    assert.equal(contarTramites(linhaDoTempo(chamado({ mensagens: [] }), { visaoCliente: false, nomeDe, textos })), 1);
    assert.equal(contarTramites(linhaDoTempo(chamado(), { visaoCliente: false, nomeDe, textos })), 4);
});

test("iniciais ignoram parênteses e sinais", () => {
    assert.equal(iniciais("Carla Colaboradora (fictícia)"), "CC");
    assert.equal(iniciais("Olívia"), "O");
    assert.equal(iniciais("  "), "?");
    assert.equal(iniciais("Ana de Souza"), "AS");
});

test("anexos da abertura: só os sem mensagem enviados logo depois de abrir (não os órfãos de um envio recusado)", () => {
  const ticket = {
    criado_em: "2026-12-17T12:00:00Z",
    anexos: [
      { id: "print", mensagem_id: null, criado_em: "2026-12-17T12:00:05Z" },
      { id: "da-resposta", mensagem_id: "m1", criado_em: "2026-12-17T12:01:00Z" },
      { id: "orfao", mensagem_id: null, criado_em: "2026-12-17T15:00:00Z" },
      { id: "sem-data", mensagem_id: null },
    ],
  };
  assert.deepEqual(anexosDaAbertura(ticket).map((a) => a.id), ["print", "sem-data"]);
  assert.deepEqual(anexosDaAbertura({ criado_em: ticket.criado_em }), [], "chamado sem anexos");
});
