// Cargos, carteira de clientes e quem responde chamados (decisões 0019 e 0021): rotas/cargos.js, cargos no
// convite de equipe, quem recebe o chamado novo (distribuicao.js) e quem pode responder (permissoes.js).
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
    resp: ["atendente"], aud: ["atendente"], pm: ["atendente"], fora: ["atendente"], operador: ["operador"],
    cliA: ["cliente", EMPRESA_A], cliB: ["cliente", EMPRESA_B],
  };
  for (const [nome, [perfil, empresa]] of Object.entries(pessoas)) {
    const s = await login(`cg-${nome}-${sufixo}`, perfil, empresa, { semCargo: true });
    g[nome] = { token: s.token_sessao, id: (await api("GET", "/me", s.token_sessao)).corpo.usuario.id };
  }
  const empresas = (await api("GET", "/empresas-clientes", TOKEN_CONTA)).corpo.dados;
  g.empresaA = empresas.find((e) => e.nome === `Empresa A ${sufixo}`).id;
  g.empresaB = empresas.find((e) => e.nome === `Empresa B ${sufixo}`).id;
  g.cargos = (await api("GET", "/cargos", TOKEN_CONTA)).corpo?.dados ?? [];
});

// ---------------------------------------------------------------- cargos

test("a conta tem os 5 cargos fixos, o que cada um responde, e o cliente não os vê", async () => {
  const r = await api("GET", "/cargos", g.resp.token);
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.deepEqual(r.corpo.dados.map((c) => [c.nome, c.atende_contatos, c.atende_chamados]), [
    ["Project Manager", true, false], ["Auditoria", true, false], ["TI", true, false], ["Analista de CRM", true, false], ["Encarregado", false, true],
  ]);
  assert.equal((await api("GET", "/cargos", g.cliA.token)).status, 403);
});

test("não existe rota para criar, renomear ou apagar cargo", async () => {
  assert.equal((await api("POST", "/cargos", TOKEN_CONTA, { nome: "Outro" })).status, 404);
  assert.equal((await api("PATCH", `/cargos/${cargo("TI")}`, TOKEN_CONTA, { nome: "Outro" })).status, 404);
  assert.equal((await api("DELETE", `/cargos/${cargo("TI")}`, TOKEN_CONTA)).status, 404);
});

test("só o Operador muda os cargos de uma pessoa", async () => {
  for (const quem of [g.resp, g.cliA]) {
    const r = await api("PUT", `/equipe/${g.resp.id}/cargos`, quem.token, { cargo_ids: [cargo("TI")] });
    assert.equal(r.status, 403, JSON.stringify(r.corpo));
  }
  const r = await cargosDe(g.resp.id, ["TI", "Project Manager", "TI"]);
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.deepEqual(r.corpo.cargos.map((c) => c.nome), ["Project Manager", "TI"]);
  const equipe = (await api("GET", "/admin/equipe", TOKEN_CONTA)).corpo.dados;
  assert.deepEqual(equipe.find((u) => u.id === g.resp.id).cargos.map((c) => c.nome), ["Project Manager", "TI"]);
});

test("cargos da pessoa: pelo menos um, só da própria conta e só para a equipe", async () => {
  const vazio = await api("PUT", `/equipe/${g.resp.id}/cargos`, TOKEN_CONTA, { cargo_ids: [] });
  assert.equal(vazio.status, 400);
  assert.equal(vazio.corpo.erro.campo, "cargo_ids");
  const deOutra = (await api("GET", "/cargos", TOKEN_OUTRA_CONTA)).corpo.dados[0].id;
  const alheio = await api("PUT", `/equipe/${g.resp.id}/cargos`, TOKEN_CONTA, { cargo_ids: [deOutra] });
  const inexistente = await api("PUT", `/equipe/${g.resp.id}/cargos`, TOKEN_CONTA, { cargo_ids: [crypto.randomUUID()] });
  assert.equal(alheio.status, 400);
  assert.deepEqual(alheio.corpo, inexistente.corpo, "a resposta não pode revelar que o cargo existe em outra conta");
  assert.equal((await cargosDe(g.cliA.id, ["TI"])).status, 404);
  assert.equal((await api("PUT", `/equipe/${g.resp.id}/cargos`, TOKEN_OUTRA_CONTA, { cargo_ids: [deOutra] })).status, 404);
});

// ---------------------------------------------------------------- carteira

test("carteira: só o Operador troca, e só com equipe ativa da conta", async () => {
  for (const quem of [g.resp, g.cliA]) {
    const r = await api("PUT", `/empresas-clientes/${g.empresaA}/atendentes`, quem.token, { usuario_ids: [g.resp.id] });
    assert.equal(r.status, 403, JSON.stringify(r.corpo));
  }
  const r = await carteira(g.empresaA, [g.resp.id, g.pm.id]);
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const lista = await api("GET", `/empresas-clientes/${g.empresaA}/atendentes`, g.aud.token);
  assert.deepEqual(lista.corpo.dados.map((u) => u.id).sort(), [g.resp.id, g.pm.id].sort());
  assert.equal((await api("GET", `/empresas-clientes/${g.empresaA}/atendentes`, g.cliA.token)).status, 403);

  for (const id of [g.cliA.id, crypto.randomUUID()]) {
    const x = await carteira(g.empresaA, [id]);
    assert.equal(x.status, 400, JSON.stringify(x.corpo));
    assert.equal(x.corpo.erro.campo, "usuario_ids");
  }
  assert.equal((await api("PUT", `/empresas-clientes/${g.empresaA}/atendentes`, TOKEN_OUTRA_CONTA, { usuario_ids: [] })).status, 404);
  assert.deepEqual((await carteira(g.empresaA, [])).corpo.dados, [], "lista vazia limpa a carteira");
});

// ---------------------------------------------------------------- quem responde chamados

test("GET /me diz o que a pessoa responde, pelo cargo", async () => {
  const eu = async () => { const { cargos, responde } = (await api("GET", "/me", g.resp.token)).corpo; return { cargos, responde }; };
  for (const [cargos, contatos, chamados] of [[["TI"], true, false], [["Encarregado"], false, true], [["Auditoria"], true, false], [["Project Manager", "Encarregado"], true, true]]) {
    await cargosDe(g.resp.id, cargos);
    assert.deepEqual(await eu(), { cargos, responde: { contatos, chamados } });
  }
  assert.deepEqual((await api("GET", "/me", g.operador.token)).corpo.responde, { contatos: false, chamados: false });
  assert.deepEqual((await api("GET", "/me", g.cliA.token)).corpo.responde, { contatos: false, chamados: false });
});

test("sem ninguém na carteira, o chamado segue a fila, e todos que respondem veem", async () => {
  await cargosDe(g.resp.id, ["Encarregado"]);
  await cargosDe(g.aud.id, ["Encarregado"]);
  await cargosDe(g.pm.id, ["Project Manager"]);
  await cargosDe(g.fora.id, ["TI"]);
  const t = await abrir(g.cliA.token, "Sem carteira");
  assert.equal(t.responsavel, null);
  for (const quem of [g.resp, g.aud])
    assert.equal((await ver(t.id, quem.token)).pode_responder, true);
  for (const quem of [g.pm, g.fora])
    assert.equal((await api("GET", `/tickets/${t.id}`, quem.token)).status, 404);
  const avisos = (await api("GET", "/notificacoes", g.resp.token)).corpo.dados;
  assert.ok(avisos.some((n) => n.tipo === "chamado_aberto"), "quem responde é avisado: " + JSON.stringify(avisos));
  g.semDono = t;
});

test("PM, TI, CRM e Operador sem o cargo não respondem, não assumem e não resolvem", async () => {
  const { id } = g.semDono;
  // A carteira deixa a PM ver o chamado; responder continua sendo do cargo.
  await carteira(g.empresaA, [g.pm.id]);
  const daPm = await ver(id, g.pm.token);
  assert.equal(daPm.pode_responder, false);
  assert.equal(daPm.pode_designar, false);
  assert.deepEqual(daPm.designaveis, []);
  for (const quem of [g.pm, g.operador]) {
    for (const [metodo, caminho, corpo] of [
      ["POST", "mensagens", { corpo: "Oi, tudo bem?" }], ["POST", "assumir", {}], ["POST", "resolver", { mensagem: "Pronto." }],
    ]) {
      const r = await api(metodo, `/tickets/${id}/${caminho}`, quem.token, corpo);
      assert.equal(r.status, 403, `${caminho}: ${JSON.stringify(r.corpo)}`);
      assert.match(r.corpo.erro.mensagem, /cargo Encarregado/);
    }
    assert.equal((await api("PATCH", `/tickets/${id}`, quem.token, { status: "em_atendimento" })).status, 403);
    assert.equal((await api("POST", `/tickets/${id}/mensagens`, quem.token, { tipo: "nota_interna", corpo: "Combinado com o cliente." })).status, 201, "nota interna pode");
  }
  assert.equal((await atribuir(id, g.pm.token, g.resp.id)).status, 403);
  assert.equal((await api("POST", `/tickets/${id}/escalar`, g.pm.token, { nivel: "N2", motivo: "Integração" })).status, 403);
});

test("quem administra passa o chamado, mas só para quem responde", async () => {
  const { id } = g.semDono;
  const doOperador = await ver(id, g.operador.token);
  assert.equal(doOperador.pode_responder, false);
  assert.equal(doOperador.pode_designar, true);
  assert.deepEqual(doOperador.designaveis.filter((u) => [g.resp.id, g.aud.id, g.pm.id, g.fora.id].includes(u.id)).map((u) => u.id).sort(), [g.resp.id, g.aud.id].sort());
  for (const alvo of [g.pm.id, g.fora.id, g.operador.id, g.cliA.id, crypto.randomUUID()]) {
    const r = await atribuir(id, g.operador.token, alvo);
    assert.equal(r.status, 400, JSON.stringify(r.corpo));
    assert.equal(r.corpo.erro.campo, "responsavel_id");
  }
  assert.equal((await atribuir(id, g.operador.token, g.resp.id)).corpo.responsavel.id, g.resp.id);
  assert.equal((await api("POST", `/tickets/${id}/assumir`, g.resp.token)).corpo.status, "em_atendimento");
  assert.equal((await api("POST", `/tickets/${id}/mensagens`, g.resp.token, { corpo: "Já estou vendo." })).status, 201);
  assert.equal((await atribuir(id, g.resp.token, g.aud.id)).corpo.responsavel.id, g.aud.id, "quem responde repassa a quem também responde");
});

test("todo Encarregado vê, assume, responde e resolve qualquer chamado, sem carteira e sem fila", async () => {
  await carteira(g.empresaB, []);
  const { id } = await abrir(g.cliB.token, "De outro Encarregado");
  assert.equal((await atribuir(id, g.operador.token, g.resp.id)).corpo.responsavel.id, g.resp.id);
  const visto = await ver(id, g.aud.token);
  assert.equal(visto.pode_responder, true);
  assert.equal(visto.pode_designar, true);
  const lista = await api("GET", `/tickets?busca=${encodeURIComponent("De outro Encarregado")}`, g.aud.token);
  assert.ok(lista.corpo.dados.some((t) => t.id === id), "aparece na lista");
  assert.equal((await api("POST", `/tickets/${id}/mensagens`, g.aud.token, { corpo: "Posso ajudar por aqui." })).status, 201, "responde sem ser o responsável");
  const assumido = await api("POST", `/tickets/${id}/assumir`, g.aud.token);
  assert.equal(assumido.status, 200, JSON.stringify(assumido.corpo));
  assert.equal(assumido.corpo.responsavel.id, g.aud.id);
  assert.equal((await api("POST", `/tickets/${id}/resolver`, g.aud.token, { mensagem: "Resolvido, pode conferir." })).corpo.status, "resolvido");
  // Sem o cargo, vale a regra de antes; o cliente continua só na empresa dele.
  for (const quem of [g.pm, g.fora, g.cliA])
    assert.equal((await api("GET", `/tickets/${id}`, quem.token)).status, 404);
});

test("o chamado novo chega em quem cuida do cliente, mesmo com a distribuição desligada", async () => {
  const antes = (await api("GET", "/admin/distribuicao", TOKEN_CONTA)).corpo.config;
  assert.equal((await api("PUT", "/admin/distribuicao", TOKEN_CONTA, { ...antes, modo: "desativada" })).status, 200);
  try {
    await carteira(g.empresaA, [g.pm.id]);
    assert.equal((await api("POST", "/admin/distribuicao/executar", TOKEN_CONTA, {})).status, 409, "na carteira só há quem não responde chamados");
    const parado = await abrir(g.cliA.token, "Parado");
    assert.equal(parado.responsavel, null);
    await carteira(g.empresaA, [g.pm.id, g.aud.id]);
    assert.equal((await api("POST", "/admin/distribuicao/executar", TOKEN_CONTA, {})).status, 200);
    assert.equal((await ver(parado.id)).responsavel.id, g.aud.id);
    for (const assunto of ["Cancelamento", "Contrato"]) {
      const t = await abrir(g.cliA.token, assunto);
      assert.equal(t.categoria, null);
      assert.equal(t.nivel, "N1");
      assert.equal(t.responsavel.id, g.aud.id);
      assert.deepEqual(regras(t), ["carteira"]);
      g.daCarteira = t;
    }
  } finally {
    await api("PUT", "/admin/distribuicao", TOKEN_CONTA, antes);
  }
  const avisos = (await api("GET", "/notificacoes", g.aud.token)).corpo.dados;
  assert.ok(avisos.some((n) => n.tipo === "atribuido"), JSON.stringify(avisos));
});

test("quem cuida do cliente passa adiante, acompanha e traz de volta", async () => {
  const { id } = g.daCarteira;
  assert.deepEqual((await ver(id, g.aud.token)).designaveis[0].na_carteira, true, "a carteira vem primeiro");
  assert.equal((await atribuir(id, g.aud.token, g.resp.id)).corpo.responsavel.id, g.resp.id);
  assert.equal((await ver(id, g.aud.token)).responsavel.id, g.resp.id);
  assert.equal((await atribuir(id, g.aud.token, g.aud.id)).corpo.responsavel.id, g.aud.id);
});

test("duas pessoas na carteira: rodízio, sem repetir a vez em chamados simultâneos", async () => {
  await carteira(g.empresaB, [g.resp.id, g.aud.id]);
  const quem = [];
  for (let i = 0; i < 4; i++)
    quem.push((await abrir(g.cliB.token, `Rodízio ${i}`)).responsavel.id);
  assert.notEqual(quem[0], quem[1]);
  assert.deepEqual(quem.slice(2), quem.slice(0, 2));
  const ts = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map((i) => abrir(g.cliB.token, `Simultâneo ${i}`)));
  assert.equal(ts.filter((t) => t.responsavel.id === g.resp.id).length, 4, JSON.stringify(ts.map((t) => t.responsavel.nome)));
  assert.equal(new Set(ts.map((t) => t.numero)).size, 8, "número repetido");
});

test("o chamado sem categoria aparece nas listas e nos indicadores", async () => {
  const t = await abrir(g.cliA.token, "Na lista");
  for (const token of [g.cliA.token, g.aud.token, TOKEN_CONTA]) {
    const lista = await api("GET", `/tickets?busca=${encodeURIComponent(`Na lista ${sufixo}`)}`, token);
    assert.equal(lista.status, 200, JSON.stringify(lista.corpo));
    assert.equal(lista.corpo.dados.find((x) => x.id === t.id)?.categoria, null);
  }
  assert.equal((await api("GET", `/tickets/${t.id}/cliente`, g.aud.token)).status, 200);
});

test("o cliente não vê cargos, quem pode atender nem a regra de distribuição", async () => {
  const { id } = await abrir(g.cliA.token, "Sigilo");
  const texto = JSON.stringify(await ver(id, g.cliA.token));
  for (const proibido of ["pode_designar", "pode_responder", "designaveis", "carteira", "cargo", "regra", "eventos"])
    assert.ok(!texto.includes(proibido), `cliente recebeu "${proibido}": ${texto}`);
});

test("quem perde o cargo para de responder na hora; desativado, sai dos cargos e das carteiras", async () => {
  const { id } = g.daCarteira;
  await cargosDe(g.aud.id, ["TI"]);
  assert.equal((await api("POST", `/tickets/${id}/mensagens`, g.aud.token, { corpo: "Ainda dá?" })).status, 403);
  assert.equal((await abrir(g.cliB.token, "Só um")).responsavel.id, g.resp.id);
  assert.equal((await api("PATCH", `/admin/equipe/${g.resp.id}`, TOKEN_CONTA, { ativo: false })).status, 200);
  const lista = await api("GET", `/empresas-clientes/${g.empresaB}/atendentes`, TOKEN_CONTA);
  assert.deepEqual(lista.corpo.dados.map((u) => u.id), [g.aud.id]);
  assert.equal((await abrir(g.cliB.token, "Ninguém")).responsavel, null);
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
