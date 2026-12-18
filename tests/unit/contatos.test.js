// Contatos na API de demonstração (web/src/demo/rotasContatos.js): o contrato que o back-end vai seguir.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { carteiraPorIndice, contatosIniciais, nomeCurto, rotearContatos } from "../../web/src/demo/rotasContatos.js";

const CLIENTES = ["Ana", "Bia", "Caio"].map((nome) => ({ id: `cli-${nome}`, nome, email: `${nome}@exemplo.com`, empresa: `Empresa ${nome}` }));
const EQUIPE = [{ id: "pm", nome: "Paula Melo" }, { id: "ti", nome: "Felipe Silva" }, { id: "crm", nome: "Juliana Rocha" }, { id: "pm2", nome: "Priscila Nunes" }];
const PESSOAS = {
  pm: { id: "pm", nome: "Paula Melo", responde: true },
  pm2: { id: "pm2", nome: "Priscila Nunes", responde: true },
  operador: { id: "op", nome: "Olga Dias", responde: false, administra: true },
  gestor: { id: "gs", nome: "Gil Souza", responde: false, administra: true },
  ti: { id: "ti", nome: "Felipe Silva", responde: true },
  crm: { id: "crm", nome: "Juliana Rocha", responde: true },
  responsavel: { id: "resp", nome: "Rui Reis", responde: false },
  cliente: { id: "cli-Ana", nome: "Ana", cliente: true },
  clienteBia: { id: "cli-Bia", nome: "Bia", cliente: true },
  clienteCaio: { id: "cli-Caio", nome: "Caio", cliente: true },
};

// Carteira: as PMs de cada cliente (Ana tem a Paula; Bia, a Paula e a Priscila; Caio, nenhuma).
let st, relogio, seq, arquivos, carteira;
const pmsDoCliente = (id) => carteira[id] ?? [];
beforeEach(() => {
  relogio = Date.parse("2026-12-17T15:00:00Z");
  seq = 0;
  arquivos = new Map();
  carteira = { "cli-Ana": ["pm"], "cli-Bia": ["pm", "pm2"], "cli-Caio": [] };
  st = contatosIniciais({ clientes: CLIENTES, equipe: EQUIPE, pmsDoCliente, agora: relogio });
});

function pedir(quem, metodo, url, corpo) {
  const [caminho, query = ""] = url.split("?");
  relogio += 1000;
  return rotearContatos({
    st, u: PESSOAS[quem], clientes: CLIENTES, equipe: EQUIPE, pmsDoCliente, nomes: Object.fromEntries(EQUIPE.map((p) => [p.id, p.nome])),
    arquivos, limiteMb: 1, id: () => `id-${++seq}`, agora: () => relogio,
    erro: (status, codigo, mensagem, campo) => Object.assign(new Error(mensagem), { status, codigo, campo }),
  }, metodo, caminho.split("/").filter(Boolean), new URLSearchParams(query), corpo);
}
const novo = (quem = "pm", extra = {}) => pedir(quem, "POST", "/contatos", { cliente_id: "cli-Ana", assunto_id: "as-reuniao", mensagem: "Segue a pauta da reunião.", ...extra });
const avisos = (id, quem = "pm") => pedir(quem, "GET", `/contatos/${id}`).tramites.filter((t) => t.tipo === "sistema").map((t) => t.corpo);
const falha = (status, campo) => (e) => e.status === status && (campo === undefined || e.campo === campo);
const SO_A_PM = (e) => e.status === 403 && e.message === "Só a PM do cliente transfere este contato.";
const doCliente = (quem = "cliente") => pedir(quem, "POST", "/contatos", { assunto_id: "as-duvida" });

test("aviso de atribuição: entrou e transferiu, com o nome de quem trocou", () => {
  const { id } = novo();
  assert.deepEqual(avisos(id), ["Paula M. entrou na conversa"]);
  pedir("pm", "PATCH", `/contatos/${id}`, { responsavel_id: "ti" });
  pedir("pm", "PATCH", `/contatos/${id}`, { responsavel_id: "ti" }); // a mesma pessoa não repete o aviso
  pedir("pm", "PATCH", `/contatos/${id}`, { responsavel_id: "crm" });
  const esperado = ["Paula M. entrou na conversa", "Paula M. transferiu este contato de Paula M. para Felipe S.", "Paula M. transferiu este contato de Felipe S. para Juliana R."];
  assert.deepEqual(avisos(id), esperado);
  assert.deepEqual(avisos(id, "cliente"), esperado, "o cliente também vê os avisos");
  assert.equal(nomeCurto("Maria"), "Maria");
});

test("resolver e reabrir geram aviso e mexem no resumo", () => {
  const antes = pedir("pm", "GET", "/contatos/resumo").resolvidos_30d;
  const { id } = novo();
  assert.ok(pedir("pm", "POST", `/contatos/${id}/resolver`).resolvido_em);
  assert.equal(pedir("pm", "GET", "/contatos/resumo").resolvidos_30d, antes + 1);
  assert.throws(() => pedir("pm", "POST", `/contatos/${id}/resolver`), falha(409));
  assert.throws(() => pedir("pm", "POST", `/contatos/${id}/tramites`, { corpo: "Oi" }), falha(409));
  assert.throws(() => pedir("cliente", "POST", `/contatos/${id}/reabrir`), falha(403));
  const r = pedir("pm", "POST", `/contatos/${id}/reabrir`);
  assert.deepEqual([r.status, r.resolvido_em], ["aguardando_time", null]);
  assert.deepEqual(avisos(id), ["Paula M. entrou na conversa", "Contato resolvido", "Contato reaberto"]);
});

test("pede_briefing: o briefing é obrigatório e vira a primeira mensagem", () => {
  const abrir = (corpo) => pedir("cliente", "POST", "/contatos", corpo);
  assert.throws(() => abrir({ assunto_id: "as-operacao" }), falha(400, "briefing"));
  assert.throws(() => abrir({ assunto_id: "as-operacao", briefing: "curto" }), falha(400, "briefing"));
  const c = abrir({ assunto_id: "as-operacao", briefing: "Queremos rever o horário do SDR." });
  assert.deepEqual([c.status, c.origem, c.mensagem, c.respondido], ["novo", "cliente", "Queremos rever o horário do SDR.", false]);
  const semBriefing = abrir({ assunto_id: "as-duvida", briefing: "ignorado, o assunto não pede" });
  assert.deepEqual([semBriefing.mensagem, semBriefing.tramites_qtd, semBriefing.ultimo_tramite_em], [null, 0, semBriefing.criado_em]);
  assert.equal(pedir("pm", "POST", `/contatos/${semBriefing.id}/tramites`, { corpo: "Oi, Ana!" }).respondido, true);
});

test("briefing com anexo: guarda o arquivo e recusa o que não pode", () => {
  const form = (arquivo) => {
    const f = new FormData();
    f.append("assunto_id", "as-operacao");
    f.append("briefing", "Segue a planilha do mês.");
    f.append("arquivo", arquivo);
    return f;
  };
  const { id } = pedir("cliente", "POST", "/contatos", form(new File(["a,b"], "leads.csv", { type: "text/csv" })));
  const [anexo] = pedir("pm", "GET", `/contatos/${id}`).tramites.find((t) => t.tipo === "mensagem").anexos;
  assert.equal(anexo.nome_arquivo, "leads.csv");
  assert.match(pedir("pm", "GET", `/contatos/${id}/anexos/${anexo.id}`).url, /^blob:/);
  const antes = st.contatos.length;
  assert.throws(() => pedir("cliente", "POST", "/contatos", form(new File(["x"], "virus.exe"))), falha(400, "arquivo"));
  assert.throws(() => pedir("cliente", "POST", "/contatos", form(new File([new Uint8Array(2 ** 20 + 1)], "grande.pdf"))), falha(413, "arquivo"));
  assert.equal(st.contatos.length, antes, "anexo recusado não cria contato");
  for (const url of arquivos.values())
    URL.revokeObjectURL(url);
});

test("reordenar assuntos muda a ordenação por prioridade", () => {
  const ids = () => pedir("operador", "GET", "/contatos/assuntos").dados.map((a) => a.id);
  const prioridade = () => pedir("pm", "GET", "/contatos?situacao=todos&ordenar=prioridade").dados.map((c) => c.assunto);
  const crescente = (xs) => xs.every((x, i) => !i || xs[i - 1].ordem <= x.ordem);
  assert.ok(crescente(prioridade()));
  assert.equal(prioridade()[0].id, "as-operacao");
  const nova = ["as-duvida", ...ids().filter((x) => x !== "as-duvida")];
  assert.deepEqual(pedir("operador", "PUT", "/contatos/assuntos/ordem", { ids: nova }).dados.map((a) => [a.id, a.ordem]), nova.map((x, i) => [x, i + 1]));
  assert.ok(crescente(prioridade()));
  assert.equal(prioridade()[0].id, "as-duvida");
  for (const errado of [nova.slice(1), [...nova.slice(1), nova[1]], [...nova, "x"], undefined])
    assert.throws(() => pedir("operador", "PUT", "/contatos/assuntos/ordem", { ids: errado }), falha(400, "ids"));
  assert.throws(() => pedir("pm", "PUT", "/contatos/assuntos/ordem", { ids: nova }), falha(403));
});

test("assuntos: criar, editar, desativar e reativar", () => {
  const criado = pedir("operador", "POST", "/contatos/assuntos", { nome: "Onboarding", prioridade: "urgente", pede_briefing: true });
  assert.deepEqual([criado.ordem, criado.ativo, criado.pede_briefing], [7, true, true]);
  assert.throws(() => pedir("operador", "POST", "/contatos/assuntos", { nome: "onboarding" }), falha(409, "nome"));
  assert.throws(() => pedir("operador", "POST", "/contatos/assuntos", { nome: "ab" }), falha(400, "nome"));
  assert.throws(() => pedir("operador", "PATCH", `/contatos/assuntos/${criado.id}`, { prioridade: "x" }), falha(400, "prioridade"));
  assert.throws(() => pedir("operador", "PATCH", "/contatos/assuntos/nada", { nome: "Outro nome" }), falha(404));
  assert.equal(pedir("operador", "PATCH", "/contatos/assuntos/as-reuniao", { ativo: false }).ativo, false);
  assert.throws(() => novo(), falha(400, "assunto_id"));
  const ativos = pedir("cliente", "GET", "/contatos/assuntos?incluir_inativos=true").dados;
  assert.ok(!ativos.some((a) => a.id === "as-reuniao"), "o cliente só recebe os ativos");
  assert.deepEqual(ativos.map((a) => a.ordem), [1, 2, 3, 4, 5, 6]);
  assert.ok(pedir("pm", "GET", "/contatos?situacao=todos&assunto_id=as-reuniao").total > 0, "contato antigo mantém o assunto");
  assert.equal(pedir("operador", "PATCH", "/contatos/assuntos/as-reuniao", { ativo: true }).ordem, 7);
});

test("o último assunto ativo não pode ser desativado", () => {
  const ids = st.assuntos.map((a) => a.id);
  for (const id of ids.slice(1))
    pedir("operador", "PATCH", `/contatos/assuntos/${id}`, { ativo: false });
  assert.throws(() => pedir("operador", "PATCH", `/contatos/assuntos/${ids[0]}`, { ativo: false }), falha(409, "ativo"));
});

test("contato do time: validações e status de cada mensagem", () => {
  assert.throws(() => novo("pm", { mensagem: "curta" }), falha(400, "mensagem"));
  assert.throws(() => novo("pm", { cliente_id: "x" }), falha(400, "cliente_id"));
  assert.throws(() => novo("pm", { responsavel_id: "resp" }), falha(400, "responsavel_id"));
  assert.throws(() => novo("ti", { responsavel_id: "crm" }), falha(403));
  assert.throws(() => novo("responsavel"), falha(403));
  const { id, status } = novo("ti", { responsavel_id: "ti" });
  assert.equal(status, "aguardando_cliente");
  assert.deepEqual(avisos(id), ["Felipe S. entrou na conversa"]);
  assert.equal(pedir("cliente", "POST", `/contatos/${id}/tramites`, { corpo: "Recebi." }).status, "aguardando_time");
  assert.equal(pedir("ti", "POST", `/contatos/${id}/tramites`, { corpo: "Ótimo." }).status, "aguardando_cliente");
  const r = pedir("ti", "POST", `/contatos/${id}/tramites`, { corpo: "senha: abc12345", resolver: true });
  assert.equal(r.status, "resolvido");
  assert.ok(r.aviso, "segredo é mascarado e avisado");
  assert.ok(!JSON.stringify(st.tramites).includes("abc12345"));
});

test("contato do cliente chega na PM; com duas PMs, na que tem menos abertos (empate: a primeira)", () => {
  const a = doCliente();
  assert.deepEqual([a.responsavel.id, a.sem_pm, a.status], ["pm", false, "novo"]);
  assert.deepEqual(avisos(a.id), ["Paula M. entrou na conversa"]);
  st.contatos = [];
  st.tramites = [];
  assert.deepEqual([1, 2, 3].map(() => doCliente("clienteBia").responsavel.id), ["pm", "pm2", "pm"]);
});

test("cliente sem PM: o contato fica sem responsável e vai para a PM quando a carteira ganhar uma", () => {
  const c = doCliente("clienteCaio");
  assert.deepEqual([c.responsavel, c.sem_pm], [null, true]);
  assert.throws(() => pedir("pm", "POST", `/contatos/${c.id}/tramites`, { corpo: "Oi, Caio!" }), falha(403));
  carteira["cli-Caio"] = ["pm2"];
  const depois = pedir("pm2", "GET", `/contatos/${c.id}`).contato;
  assert.deepEqual([depois.responsavel.id, depois.sem_pm], ["pm2", false]);
  assert.deepEqual(avisos(c.id, "pm2"), ["Priscila N. entrou na conversa"]);
});

test("só a PM do cliente transfere: Operador, Gestor, outra PM e o próprio responsável não", () => {
  const { id } = doCliente();
  for (const quem of ["operador", "gestor", "pm2", "ti"])
    assert.throws(() => pedir(quem, "PATCH", `/contatos/${id}`, { responsavel_id: "crm" }), SO_A_PM, quem);
  const r = pedir("pm", "PATCH", `/contatos/${id}`, { responsavel_id: "ti" });
  assert.deepEqual([r.responsavel.id, r.pode_designar], ["ti", true]);
  assert.equal(pedir("ti", "GET", `/contatos/${id}`).contato.pode_designar, false);
  assert.throws(() => pedir("ti", "PATCH", `/contatos/${id}`, { responsavel_id: "crm" }), SO_A_PM, "TI não passa adiante nem o próprio contato");
  assert.throws(() => pedir("pm", "PATCH", `/contatos/${id}`, { responsavel_id: null }), falha(400, "responsavel_id"));
  assert.deepEqual(avisos(id), ["Paula M. entrou na conversa", "Paula M. transferiu este contato de Paula M. para Felipe S."]);
});

test("responde: o responsável e a PM do cliente, e só eles", () => {
  const { id } = doCliente();
  pedir("pm", "PATCH", `/contatos/${id}`, { responsavel_id: "ti" });
  assert.equal(pedir("ti", "POST", `/contatos/${id}/tramites`, { corpo: "Oi, Ana! Já vejo isso." }).respondido, true);
  assert.equal(pedir("pm", "POST", `/contatos/${id}/tramites`, { corpo: "Complementando a resposta." }).responsavel.id, "ti", "a PM responde sem tomar o contato");
  for (const quem of ["crm", "pm2", "operador"])
    assert.throws(() => pedir(quem, "POST", `/contatos/${id}/tramites`, { corpo: "Oi!" }), falha(403), quem);
});

test("contato aberto pelo time: quem abre fica com ele, e só a PM do cliente escolhe outra pessoa", () => {
  assert.equal(novo("ti").responsavel.id, "ti");
  assert.throws(() => novo("ti", { responsavel_id: "crm" }), falha(403));
  assert.throws(() => novo("pm2", { responsavel_id: "crm" }), falha(403), "PM de outro cliente");
  assert.equal(novo("pm", { responsavel_id: "crm" }).responsavel.id, "crm");
  assert.throws(() => novo("operador"), falha(403), "sem cargo de contatos não abre");
});

test("ordenações e filtros da lista", () => {
  const lista = (q) => pedir("pm", "GET", `/contatos?situacao=todos&${q}`).dados;
  const ordenado = (xs, sinal = 1) => xs.every((x, i) => !i || sinal * xs[i - 1].localeCompare(x, "pt-BR") <= 0);
  assert.ok(ordenado(lista("ordenar=-criado_em").map((c) => c.criado_em), -1));
  assert.ok(ordenado(lista("ordenar=nome").map((c) => c.cliente.nome)));
  assert.ok(ordenado(lista("ordenar=-ultimo_tramite_em").map((c) => c.ultimo_tramite_em), -1));
  for (const o of ["responsavel", "-responsavel"])
    assert.equal(lista(`ordenar=${o}`).at(-1).responsavel, null);
  assert.throws(() => lista("ordenar=x"), falha(400, "ordenar"));
  assert.ok(lista("responsavel_id=sem").every((c) => !c.responsavel));
  assert.ok(lista("origem=time").every((c) => c.origem === "time"));
  assert.ok(pedir("pm", "GET", "/contatos").dados.every((c) => c.status !== "resolvido"));
});

test("cliente só vê os próprios contatos, e sem resposta o contato continua novo", () => {
  assert.ok(pedir("cliente", "GET", "/contatos?situacao=todos").dados.every((c) => c.cliente.id === "cli-Ana"));
  const alheio = st.contatos.find((c) => c.cliente_id === "cli-Bia").id;
  assert.throws(() => pedir("cliente", "GET", `/contatos/${alheio}`), falha(404));
  assert.throws(() => pedir("cliente", "GET", "/contatos/clientes"), falha(404));
  const { id } = pedir("cliente", "POST", "/contatos", { assunto_id: "as-duvida" });
  assert.equal(pedir("cliente", "POST", `/contatos/${id}/tramites`, { corpo: "Mais um detalhe." }).status, "novo");
});

test("exemplos: sem assunto de chamado, nada no futuro e avisos na ordem", () => {
  assert.ok(!st.assuntos.some((a) => /reclama|financeiro|contrato/i.test(a.nome)));
  assert.ok(st.tramites.every((t) => Date.parse(t.criado_em) <= relogio));
  const transferido = st.tramites.find((t) => t.evento === "transferiu");
  const ordem = pedir("pm", "GET", `/contatos/${transferido.contato_id}`).tramites.map((t) => t.evento ?? t.lado);
  assert.deepEqual(ordem, ["cliente", "entrou", "time", "transferiu", "cliente"]);
});

test("carteira da demonstração: as empresas se dividem entre as PMs e a última fica sem PM", () => {
  const pms = carteiraPorIndice(["e1", "e2", "e3", "e4"], ["pa", "pb"]);
  assert.deepEqual(["e1", "e2", "e3", "e4", "outra"].map(pms), [["pa"], ["pb"], ["pa"], [], []]);
  assert.deepEqual(carteiraPorIndice(["e1", "e2"], [])("e1"), [], "sem PM na equipe, ninguém recebe");
});
