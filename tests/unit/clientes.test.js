// Aba Clientes (compartilhado/clientes.js): percentual do cadastro, etiqueta "Novo", abas, filtros, ordem e textos.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CAMPOS_CADASTRO, cadastroDe, checklistDe, filtrarClientes, indicadoresDe, linhaDoCliente, linhaDoConvite,
  ordenarClientes, textoBoasVindas, textoDoEvento,
} from "../../compartilhado/clientes.js";

const AGORA = Date.parse("2026-12-18T12:00:00Z");
const ha = (dias) => new Date(AGORA - dias * 86_400_000).toISOString();
const cheio = Object.fromEntries(CAMPOS_CADASTRO.map(([campo]) => [campo, "x"]));
const empresa = (id, extra = {}) => ({
  ...cheio, id, nome: id, razao_social: `${id} LTDA`, cnpj: "11222333000181", ativa: true, pm: { id: "pm-1", nome: "Paula" }, encarregados: [],
  na_minha_carteira: false, pessoas_com_acesso: 1, convites_pendentes: 0, convite_aceito_em: ha(40), ficha_vista_em: ha(39),
  ultimo_contato_em: ha(1), cadencia_contato_dias: 7, chamados_abertos: 0, contatos_abertos: 0, sla_vencidos: 0, criado_em: ha(50), ...extra,
});
const linhas = (...xs) => xs.map((x) => linhaDoCliente(x, AGORA));
const ids = (xs) => xs.map((x) => x.id);

test("cadastro: percentual dos 14 campos e o que falta", () => {
  assert.equal(CAMPOS_CADASTRO.length, 14);
  assert.deepEqual(cadastroDe(cheio), { pct: 100, faltam: [] });
  const c = cadastroDe({ ...cheio, produto: null, whatsapp_comercial: "" });
  assert.deepEqual(c, { pct: 86, faltam: ["Produto", "WhatsApp comercial"] });
  assert.equal(cadastroDe({}).pct, 0);
});

test("Novo: aceitou, e o Operador não abriu a ficha nem definiu a PM", () => {
  const novo = (extra) => linhaDoCliente(empresa("e", { ficha_vista_em: null, pm: null, ...extra }), AGORA).novo;
  assert.equal(novo({}), true);
  assert.equal(novo({ ficha_vista_em: ha(0) }), false);
  assert.equal(novo({ pm: { id: "x", nome: "X" } }), false);
  assert.equal(novo({ convite_aceito_em: null }), false);
});

test("a linha não leva as anotações internas nem os campos do contrato", () => {
  const l = linhaDoCliente(empresa("e", { anotacoes_internas: "segredo do time" }), AGORA);
  assert.equal("anotacoes_internas" in l, false);
  assert.equal("link_grupo_projeto" in l, false);
  assert.deepEqual([l.cadastro_pct, l.situacao, l.motivos], [100, "em_dia", ["Último contato há 1 dia"]]);
});

test("empresa inativa não entra na conta da saúde", () => {
  const [l] = linhas(empresa("e", { ativa: false, sla_vencidos: 3 }));
  assert.deepEqual([l.situacao, l.motivos], ["inativa", []]);
});

const CONVITE = { id: "v1", email: "novo@cliente.com", nome: "Nina Nova", criado_em: ha(1), expira_em: ha(-6) };
const TODOS = [
  ...linhas(
    empresa("Alfa", { na_minha_carteira: true, ultimo_contato_em: ha(5), produto: "terceirizacao_comercial" }),
    empresa("Beta", { pm: null, convite_aceito_em: ha(2), ficha_vista_em: null, ultimo_contato_em: null, responsavel_nome: "Édson Reis" }),
    empresa("Casa", { pessoas_com_acesso: 0, convites_pendentes: 1, convite_aceito_em: null, ultimo_contato_em: null }),
    empresa("Dado", { ativa: false, pm: null }),
    empresa("Eixo", { sla_vencidos: 1, pm: { id: "pm-2", nome: "Pedro" }, ultimo_contato_em: ha(3) }),
  ),
  linhaDoConvite(CONVITE),
];

test("indicadores: cada número é o tamanho da lista que ele filtra", () => {
  const i = indicadoresDe(TODOS, AGORA);
  assert.deepEqual(i, { aceitaram: 1, sem_pm: 1, atencao: 2, convite_pendente: 2, ativos: 3 });
  for (const [indicador, n] of Object.entries(i))
    assert.equal(filtrarClientes(TODOS, { indicador }, AGORA).length, n, indicador);
});

test("abas", () => {
  const aba = (a) => ids(filtrarClientes(TODOS, { aba: a }, AGORA));
  assert.equal(aba("todos").length, 6);
  assert.deepEqual(aba("carteira"), ["Alfa"]);
  assert.deepEqual(aba("novos"), ["Beta"]);
  assert.deepEqual(aba("sem_pm"), ["Beta"]);
  assert.deepEqual(aba("convite_pendente"), ["Casa", "convite:v1"]);
});

test("busca por nome, razão social, CNPJ com ou sem máscara e pessoa, sem ligar para acento", () => {
  const busca = (t) => ids(filtrarClientes(TODOS, { busca: t }, AGORA));
  assert.deepEqual(busca("alfa ltda"), ["Alfa"]);
  assert.deepEqual(busca("edson"), ["Beta"]);
  assert.equal(busca("11.222.333/0001").length, 5);
  assert.equal(busca("11222333").length, 5);
  assert.deepEqual(busca("nina"), ["convite:v1"]);
  assert.deepEqual(busca("novo@cliente"), ["convite:v1"]);
  assert.deepEqual(busca("nada disso"), []);
  assert.equal(busca("...").length, 0, "só pontuação não encontra todo CNPJ");
});

test("filtros de PM, produto e situação se somam", () => {
  const f = (x) => ids(filtrarClientes(TODOS, x, AGORA));
  assert.deepEqual(f({ pm_id: "pm-2" }), ["Eixo"]);
  assert.deepEqual(f({ pm_id: "sem" }), ["Beta"]);
  assert.deepEqual(f({ produto: "terceirizacao_comercial" }), ["Alfa"]);
  assert.deepEqual(f({ situacao: "em_risco" }), ["Eixo"]);
  assert.deepEqual(f({ situacao: "inativa" }), ["Dado"]);
  assert.deepEqual(f({ situacao: "em_risco", pm_id: "pm-1" }), []);
});

test("ordem: aceite mais recente, A a Z, Z a A e mais tempo sem contato", () => {
  const o = (x) => ids(ordenarClientes(TODOS, x));
  assert.equal(o("aceite")[0], "Beta");
  assert.deepEqual(o("nome"), ["Alfa", "Beta", "Casa", "Dado", "Eixo", "convite:v1"]);
  assert.deepEqual(o("-nome"), ["convite:v1", "Eixo", "Dado", "Casa", "Beta", "Alfa"]);
  assert.deepEqual(o("sem_contato").slice(0, 3), ["Alfa", "Eixo", "Beta"], "quem nunca teve contato conta desde o aceite");
  assert.equal(o("aceite").at(-1), "convite:v1");
});

test("checklist: o sistema marca três, a PM marca os outros com quem e quando", () => {
  const marcados = [{ item: "whatsapp_conectado", feito_em: ha(1), feito_por: "Paula" }];
  const c = checklistDe(empresa("e", { pm: null, situacao_cadastral: "ATIVA" }), marcados);
  assert.deepEqual(c.map((x) => [x.item, x.automatico, x.feito]), [
    ["convite_aceito", true, true], ["cnpj_conferido", true, true], ["pm_definida", true, false],
    ["reuniao_boas_vindas", false, false], ["whatsapp_conectado", false, true], ["primeiro_relatorio", false, false],
  ]);
  assert.deepEqual([c[4].feito_por, c[4].feito_em], ["Paula", ha(1)]);
  assert.equal(checklistDe(empresa("e", { situacao_cadastral: "BAIXADA" }), [])[1].feito, false);
  assert.equal(checklistDe(empresa("e", { situacao_cadastral: null }), [])[1].feito, false);
});

test("boas-vindas: a frase combinada, com o canal quando a empresa tem um", () => {
  assert.equal(textoBoasVindas("Paula Dias", "whatsapp"), "Sua PM é Paula Dias. Ela vai entrar em contato pelo WhatsApp.");
  assert.equal(textoBoasVindas("Paula Dias", "email"), "Sua PM é Paula Dias. Ela vai entrar em contato por e-mail.");
  assert.equal(textoBoasVindas("Paula Dias", null), "Sua PM é Paula Dias. Ela vai entrar em contato com você.");
});

test("textos da linha do tempo", () => {
  const t = (tipo, x = {}) => textoDoEvento({ tipo, ...x });
  assert.equal(t("aceite", { pessoa: "Caio" }), "Caio aceitou o convite");
  assert.equal(t("pm", { de: null, para: "Paula", autor: "Olga" }), "Olga definiu Paula como PM");
  assert.equal(t("pm", { de: "Paula", para: "Pedro", autor: "Olga" }), "Olga trocou a PM: de Paula para Pedro");
  assert.equal(t("pm", { de: "Paula", para: null, autor: "Olga" }), "Olga tirou Paula de PM");
  assert.equal(t("chamado_aberto", { numero: 7, assunto: "Erro" }), "Chamado #7 aberto: Erro");
  assert.equal(t("chamado_encerrado", { numero: 7, assunto: "Erro" }), "Chamado #7 encerrado: Erro");
  assert.equal(t("contato_aberto", { numero: 3, assunto: "Reuniões" }), "Contato #3 aberto: Reuniões");
  assert.equal(t("contato_encerrado", { numero: 3, assunto: "Reuniões" }), "Contato #3 encerrado: Reuniões");
  assert.equal(t("checklist", { item: "primeiro_relatorio", feito: true, autor: "Paula" }), "Paula marcou: Primeiro relatório");
  assert.equal(t("checklist", { item: "primeiro_relatorio", feito: false, autor: null }), "Sistema desmarcou: Primeiro relatório");
});
