// Cargos, carteira de clientes e chamado que chega na PM (docs/memos/cargos-e-carteira.md):
// rotas/cargos.js, cargos no convite de equipe e a regra da PM em distribuicao.js.
//   node --test tests/api/cargos.test.mjs
// O token da conta vale como Operador; as outras pessoas entram por SSO. O último teste passa
// pelo painel da plataforma (ver tests/api/_plataforma.mjs) e é pulado sem as variáveis TESTE_*.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { api, aquecer, login, sufixo, TOKEN_CONTA, TOKEN_OUTRA_CONTA } from "./_comum.mjs";
import { apiDeOutroIp, cnpj, comPlataforma, empresaNova, gestorProduto, R, SENHA, tokenDoLink } from "./_plataforma.mjs";

const EMPRESA_A = `cg-a-${sufixo}`;
const EMPRESA_B = `cg-b-${sufixo}`;
const g = {};

const cargo = (nome) => g.cargos.find((c) => c.nome === nome).id;
const cargosDe = (id, nomes) => api("PUT", `/equipe/${id}/cargos`, TOKEN_CONTA, { cargo_ids: nomes.map(cargo) });
const carteira = (empresa, ids) => api("PUT", `/empresas-clientes/${empresa}/atendentes`, TOKEN_CONTA, { usuario_ids: ids });
/** Abre um chamado só com o assunto escrito (sem categoria) e devolve o chamado visto pelo Operador. */
async function abrir(token, assunto) {
  const r = await api("POST", "/tickets", token, { assunto: `${assunto} ${sufixo}`, descricao: "Preciso de ajuda com isso, por favor." });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return await ver(r.corpo.id);
}
const ver = async (id, token = TOKEN_CONTA) => (await api("GET", `/tickets/${id}`, token)).corpo;
const atribuir = (id, token, responsavel_id) => api("PATCH", `/tickets/${id}`, token, { responsavel_id });
const regras = (t) => t.eventos.filter((e) => e.tipo === "responsavel").map((e) => e.dados?.regra ?? null);

before(async () => {
  await aquecer();
  const emp = await api("POST", "/empresas-clientes", TOKEN_CONTA, {
    dados: [{ id_externo: EMPRESA_A, nome: `Empresa A ${sufixo}` }, { id_externo: EMPRESA_B, nome: `Empresa B ${sufixo}` }],
  });
  assert.equal(emp.status, 200, JSON.stringify(emp.corpo));
  const pessoas = {
    pm1: ["atendente"], pm2: ["atendente"], crm: ["atendente"], fora: ["atendente"], gestor: ["gestor"],
    cliA: ["cliente", EMPRESA_A], cliB: ["cliente", EMPRESA_B],
  };
  for (const [nome, [perfil, empresa]] of Object.entries(pessoas)) {
    const s = await login(`cg-${nome}-${sufixo}`, perfil, empresa);
    g[nome] = { token: s.token_sessao, id: (await api("GET", "/me", s.token_sessao)).corpo.usuario.id };
  }
  const empresas = (await api("GET", "/empresas-clientes", TOKEN_CONTA)).corpo.dados;
  g.empresaA = empresas.find((e) => e.nome === `Empresa A ${sufixo}`).id;
  g.empresaB = empresas.find((e) => e.nome === `Empresa B ${sufixo}`).id;
  g.cargos = (await api("GET", "/cargos", TOKEN_CONTA)).corpo?.dados ?? [];
});

// ---------------------------------------------------------------- cargos

test("a conta tem os 4 cargos fixos, na ordem, e o cliente não os vê", async () => {
  const r = await api("GET", "/cargos", g.pm1.token);
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.deepEqual(r.corpo.dados.map((c) => c.nome), ["Project Manager", "Auditoria", "TI", "Analista de CRM"]);
  assert.equal((await api("GET", "/cargos", g.cliA.token)).status, 403);
});

test("não existe rota para criar, renomear ou apagar cargo", async () => {
  assert.equal((await api("POST", "/cargos", TOKEN_CONTA, { nome: "Outro" })).status, 404);
  assert.equal((await api("PATCH", `/cargos/${cargo("TI")}`, TOKEN_CONTA, { nome: "Outro" })).status, 404);
  assert.equal((await api("DELETE", `/cargos/${cargo("TI")}`, TOKEN_CONTA)).status, 404);
});

test("só o Operador muda os cargos de uma pessoa", async () => {
  for (const quem of [g.pm1, g.gestor, g.cliA]) {
    const r = await api("PUT", `/equipe/${g.pm1.id}/cargos`, quem.token, { cargo_ids: [cargo("TI")] });
    assert.equal(r.status, 403, JSON.stringify(r.corpo));
  }
  const r = await cargosDe(g.pm1.id, ["TI", "Project Manager", "TI"]);
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.deepEqual(r.corpo.cargos.map((c) => c.nome), ["Project Manager", "TI"]);
  const equipe = (await api("GET", "/admin/equipe", TOKEN_CONTA)).corpo.dados;
  assert.deepEqual(equipe.find((u) => u.id === g.pm1.id).cargos.map((c) => c.nome), ["Project Manager", "TI"]);
});

test("cargos da pessoa: pelo menos um, só da própria conta e só para a equipe", async () => {
  const vazio = await api("PUT", `/equipe/${g.pm1.id}/cargos`, TOKEN_CONTA, { cargo_ids: [] });
  assert.equal(vazio.status, 400);
  assert.equal(vazio.corpo.erro.campo, "cargo_ids");
  const deOutra = (await api("GET", "/cargos", TOKEN_OUTRA_CONTA)).corpo.dados[0].id;
  const alheio = await api("PUT", `/equipe/${g.pm1.id}/cargos`, TOKEN_CONTA, { cargo_ids: [deOutra] });
  const inexistente = await api("PUT", `/equipe/${g.pm1.id}/cargos`, TOKEN_CONTA, { cargo_ids: [crypto.randomUUID()] });
  assert.equal(alheio.status, 400);
  assert.deepEqual(alheio.corpo, inexistente.corpo, "a resposta não pode revelar que o cargo existe em outra conta");
  assert.equal((await cargosDe(g.cliA.id, ["TI"])).status, 404);
  assert.equal((await api("PUT", `/equipe/${g.pm1.id}/cargos`, TOKEN_OUTRA_CONTA, { cargo_ids: [deOutra] })).status, 404);
});

// ---------------------------------------------------------------- carteira

test("carteira: só o Operador troca, e só com equipe ativa da conta", async () => {
  for (const quem of [g.pm1, g.gestor, g.cliA]) {
    const r = await api("PUT", `/empresas-clientes/${g.empresaA}/atendentes`, quem.token, { usuario_ids: [g.pm1.id] });
    assert.equal(r.status, 403, JSON.stringify(r.corpo));
  }
  const r = await carteira(g.empresaA, [g.pm1.id, g.crm.id]);
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const lista = await api("GET", `/empresas-clientes/${g.empresaA}/atendentes`, g.pm2.token);
  assert.deepEqual(lista.corpo.dados.map((u) => u.id).sort(), [g.pm1.id, g.crm.id].sort());
  assert.equal((await api("GET", `/empresas-clientes/${g.empresaA}/atendentes`, g.cliA.token)).status, 403);

  for (const id of [g.cliA.id, crypto.randomUUID()]) {
    const x = await carteira(g.empresaA, [id]);
    assert.equal(x.status, 400, JSON.stringify(x.corpo));
    assert.equal(x.corpo.erro.campo, "usuario_ids");
  }
  assert.equal((await api("PUT", `/empresas-clientes/${g.empresaA}/atendentes`, TOKEN_OUTRA_CONTA, { usuario_ids: [] })).status, 404);
  assert.deepEqual((await carteira(g.empresaA, [])).corpo.dados, [], "lista vazia limpa a carteira");
});

// ---------------------------------------------------------------- quem recebe o chamado

test("conta sem nenhuma PM: o chamado segue a distribuição da fila, como antes", async () => {
  await cargosDe(g.pm1.id, ["TI"]);
  const t = await abrir(g.cliA.token, "Sem PM na conta");
  assert.ok(!regras(t).some((r) => r?.startsWith("pm")), JSON.stringify(t.eventos));
  g.semPm = t;
});

test("distribuir agora entrega à PM o que estava sem responsável, mesmo com a distribuição desligada", async () => {
  const antes = (await api("GET", "/admin/distribuicao", TOKEN_CONTA)).corpo.config;
  assert.equal((await api("PUT", "/admin/distribuicao", TOKEN_CONTA, { ...antes, modo: "desativada" })).status, 200);
  try {
    await api("PATCH", `/tickets/${g.semPm.id}`, TOKEN_CONTA, { responsavel_id: null });
    assert.equal((await api("POST", "/admin/distribuicao/executar", TOKEN_CONTA, {})).status, 409, "sem PM e desligada não há quem receba");
    await cargosDe(g.pm1.id, ["Project Manager"]);
    const r = await api("POST", "/admin/distribuicao/executar", TOKEN_CONTA, {});
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    assert.equal((await ver(g.semPm.id)).responsavel.id, g.pm1.id);
  } finally {
    await api("PUT", "/admin/distribuicao", TOKEN_CONTA, antes);
  }
});

test("o chamado sem categoria chega na PM da carteira do cliente", async () => {
  await cargosDe(g.pm1.id, ["Project Manager"]);
  await cargosDe(g.pm2.id, ["Project Manager"]);
  await cargosDe(g.crm.id, ["Analista de CRM"]);
  await cargosDe(g.fora.id, ["TI"]);
  await carteira(g.empresaA, [g.pm2.id, g.crm.id]);
  // Duas vezes seguidas: o rodízio não tira o chamado da PM do cliente.
  for (const assunto of ["Erro na operação", "Ajuste no CRM"]) {
    const t = await abrir(g.cliA.token, assunto);
    assert.equal(t.categoria, null);
    assert.equal(t.nivel, "N1");
    assert.equal(t.status, "novo");
    assert.equal(t.responsavel.id, g.pm2.id);
    assert.deepEqual(regras(t), ["pm_da_carteira"]);
  }
  const avisos = (await api("GET", "/notificacoes", g.pm2.token)).corpo.dados;
  assert.ok(avisos.some((n) => n.tipo === "atribuido"), JSON.stringify(avisos));
});

test("o chamado sem categoria aparece nas listas e nos indicadores", async () => {
  const t = await abrir(g.cliA.token, "Na lista");
  for (const token of [g.cliA.token, g.pm2.token, TOKEN_CONTA]) {
    const lista = await api("GET", `/tickets?busca=${encodeURIComponent(`Na lista ${sufixo}`)}`, token);
    assert.equal(lista.status, 200, JSON.stringify(lista.corpo));
    assert.equal(lista.corpo.dados.find((x) => x.id === t.id)?.categoria, null);
  }
  assert.equal((await api("GET", `/tickets/${t.id}/cliente`, g.pm2.token)).status, 200);
});

test("a PM designa só entre os colaboradores da carteira e acompanha quem designou", async () => {
  const { id } = await abrir(g.cliA.token, "Designar");
  const daPm = await ver(id, g.pm2.token);
  assert.equal(daPm.pode_designar, true);
  assert.deepEqual(daPm.carteira.map((u) => u.id).sort(), [g.pm2.id, g.crm.id].sort());
  assert.deepEqual(daPm.carteira.find((u) => u.id === g.crm.id).cargos.map((x) => x.nome), ["Analista de CRM"]);

  // PM de outro cliente e colaborador sem relação com o chamado nem sabem que ele existe.
  for (const quem of [g.pm1, g.fora]) {
    assert.equal((await api("GET", `/tickets/${id}`, quem.token)).status, 404);
    assert.equal((await atribuir(id, quem.token, g.crm.id)).status, 404);
  }
  // Fora da carteira, cliente ou inexistente: recusado.
  for (const fora of [g.fora.id, g.cliA.id, crypto.randomUUID(), null]) {
    const r = await atribuir(id, g.pm2.token, fora);
    assert.equal(r.status, 400, JSON.stringify(r.corpo));
    assert.equal(r.corpo.erro.campo, "responsavel_id");
  }

  const ok = await atribuir(id, g.pm2.token, g.crm.id);
  assert.equal(ok.status, 200, JSON.stringify(ok.corpo));
  assert.equal(ok.corpo.responsavel.id, g.crm.id);
  const doCrm = await ver(id, g.crm.token);
  assert.equal(doCrm.pode_designar, false);
  assert.deepEqual(doCrm.carteira, []);
  assert.equal((await atribuir(id, g.crm.token, g.pm2.id)).status, 403, "quem foi designado não repassa");
  // Quem foi designado começa o atendimento mesmo sem ser membro da fila, e a PM continua vendo.
  const assumido = await api("POST", `/tickets/${id}/assumir`, g.crm.token);
  assert.equal(assumido.status, 200, JSON.stringify(assumido.corpo));
  assert.equal(assumido.corpo.status, "em_atendimento");
  assert.equal((await ver(id, g.pm2.token)).responsavel.id, g.crm.id);
  assert.equal((await atribuir(id, g.pm2.token, g.pm2.id)).corpo.responsavel.id, g.pm2.id, "a PM traz de volta");
});

test("o cliente não vê cargos, carteira nem a regra de distribuição", async () => {
  const { id } = await abrir(g.cliA.token, "Sigilo");
  const texto = JSON.stringify(await ver(id, g.cliA.token));
  for (const proibido of ["pode_designar", "carteira", "cargo", "regra", "eventos"])
    assert.ok(!texto.includes(proibido), `cliente recebeu "${proibido}": ${texto}`);
});

test("cliente sem PM na carteira: recebe outra PM, em rodízio, e ela designa", async () => {
  await carteira(g.empresaB, [g.crm.id]);
  const quem = [];
  let t;
  for (let i = 0; i < 4; i++) {
    t = await abrir(g.cliB.token, `Rodízio ${i}`);
    assert.deepEqual(regras(t), ["pm"]);
    quem.push(t.responsavel.id);
  }
  assert.notEqual(quem[0], quem[1]);
  assert.deepEqual(quem.slice(2), quem.slice(0, 2));
  const pm = t.responsavel.id === g.pm1.id ? g.pm1 : g.pm2;
  assert.equal((await atribuir(t.id, pm.token, g.crm.id)).status, 200);
});

test("chamados abertos ao mesmo tempo não caem na mesma vez do rodízio", async () => {
  const ts = await Promise.all([1, 2, 3, 4].map((i) => abrir(g.cliB.token, `Simultâneo ${i}`)));
  assert.equal(ts.filter((t) => t.responsavel.id === g.pm1.id).length, 2, JSON.stringify(ts.map((t) => t.responsavel)));
  assert.equal(new Set(ts.map((t) => t.numero)).size, 4, "número repetido");
});

test("desativado, sai dos cargos e das carteiras e para de receber", async () => {
  const r = await api("PATCH", `/admin/equipe/${g.pm2.id}`, TOKEN_CONTA, { ativo: false });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const lista = await api("GET", `/empresas-clientes/${g.empresaA}/atendentes`, TOKEN_CONTA);
  assert.deepEqual(lista.corpo.dados.map((u) => u.id), [g.crm.id]);
  const t = await abrir(g.cliA.token, "PM saiu");
  assert.equal(t.responsavel.id, g.pm1.id, "sem PM na carteira, outra PM recebe");
});

test("convite de equipe exige cargo, e aceitar dá os cargos à pessoa", { skip: !comPlataforma && "sem Supabase ou sem TESTE_DB_URL" }, async () => {
  const op = await gestorProduto("gp-cargos");
  const { dono } = await empresaNova(op.token, cnpj(`7${R}70001`));
  const papel = (await api("GET", "/equipe/convites", dono)).corpo.papeis_convidaveis.find((p) => p.nome === "Atendente").id;
  const cargos = (await api("GET", "/cargos", dono)).corpo.dados;
  const ids = [cargos[0].id, cargos[3].id];
  const email = `cargo-${sufixo}@exemplo.com`;
  for (const cargo_ids of [undefined, [], [cargo("TI")]]) {
    const r = await api("POST", "/equipe/convites", dono, { email, papel_id: papel, cargo_ids });
    assert.equal(r.status, 400, JSON.stringify(r.corpo));
    assert.equal(r.corpo.erro.campo, "cargo_ids");
  }
  const conv = await api("POST", "/equipe/convites", dono, { email, papel_id: papel, cargo_ids: ids });
  assert.equal(conv.status, 201, JSON.stringify(conv.corpo));
  const naLista = (await api("GET", "/equipe/convites", dono)).corpo.dados.find((v) => v.id === conv.corpo.id);
  assert.deepEqual(naLista.cargos.map((x) => x.id), ids);

  const a = await apiDeOutroIp("POST", "/auth/convite/aceitar", { token: tokenDoLink(conv.corpo.link), criar_conta: true, nome: "Pessoa Cargo", senha: SENHA, aceite_termos: true });
  assert.equal(a.status, 200, JSON.stringify(a.corpo));
  const pessoa = (await api("GET", "/admin/equipe", dono)).corpo.dados.find((u) => u.email === email);
  assert.deepEqual(pessoa.cargos.map((x) => x.id), ids);
  // Desvincular tira os cargos na mesma hora.
  assert.ok((await api("POST", `/equipe/${pessoa.id}/desvincular`, dono)).status < 300);
  const depois = (await api("GET", "/admin/equipe", dono)).corpo.dados.find((u) => u.id === pessoa.id);
  assert.deepEqual(depois?.cargos ?? [], []);
});
