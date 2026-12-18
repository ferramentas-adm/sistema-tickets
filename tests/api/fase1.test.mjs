// Testes de integração da fase 1 do sistema completo: papéis e permissões, equipe,
// status/pausas, políticas, avaliações e log de acessos.
// Requer o servidor Express no ar (npm run dev) ligado a um banco Supabase com o seed.sql aplicado.
// Rodar: npm run test:api
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { api, aquecer, login, sufixo, TOKEN_CONTA } from "./_comum.mjs";

const s = {};

before(async () => {
  await aquecer();
  const emp = await api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: [{ id_externo: `f1emp-${sufixo}`, nome: "Empresa Fase 1" }] });
  assert.equal(emp.status, 200, JSON.stringify(emp.corpo));
  s.cliente = await login(`f1cli-${sufixo}`, "cliente", `f1emp-${sufixo}`);
  s.atendente = await login(`f1ate-${sufixo}`, "atendente");
  s.operador = await login(`f1ope-${sufixo}`, "operador");
  const cats = await api("GET", "/categorias", s.cliente.token_sessao);
  s.categoria = cats.corpo.dados.find((c) => c.nivel_padrao === "N1").id;
  s.politicasOriginais = (await api("GET", "/admin/politicas", s.operador.token_sessao)).corpo;
});

after(async () => {
  // Devolve as políticas da conta como estavam (outros testes dependem delas).
  if (s.politicasOriginais) await api("PUT", "/admin/politicas", s.operador.token_sessao, s.politicasOriginais);
});

const abrir = (token, extra = {}) =>
  api("POST", "/tickets", token, { categoria_id: s.categoria, assunto: "Teste da fase 1", descricao: "Chamado criado pelo teste da fase 1.", ...extra });

test("/me traz papel, permissões e módulos", async () => {
  const g = (await api("GET", "/me", s.operador.token_sessao)).corpo;
  assert.equal(g.papel, "Dono");
  assert.ok(g.permissoes_sistema.includes("admin.equipe"));
  for (const m of ["papeis", "equipe", "politicas", "avaliacoes", "auditoria"]) assert.ok(g.modulos.includes(m), `módulo ${m}`);

  const a = (await api("GET", "/me", s.atendente.token_sessao)).corpo;
  assert.equal(a.papel, "Atendente");
  assert.ok(!a.permissoes_sistema.includes("admin.equipe"));
  assert.equal((await api("GET", "/admin/papeis", s.atendente.token_sessao)).status, 403);
  assert.equal((await api("GET", "/admin/papeis", s.cliente.token_sessao)).status, 403);
});

test("papéis: só Operador e Colaborador; ninguém cria nem apaga papel", async () => {
  const ope = s.operador.token_sessao;
  const lista = (await api("GET", "/admin/papeis", ope)).corpo.dados;
  assert.deepEqual(lista.map((p) => p.nome).sort(), ["Atendente", "Dono"]);
  const atendente = lista.find((p) => p.nome === "Atendente");
  assert.equal((await api("POST", "/admin/papeis", ope, { nome: "Gestor", permissoes: [] })).status, 404);
  assert.equal((await api("DELETE", `/admin/papeis/${atendente.id}`, ope)).status, 404);
});

test("permissões do Colaborador: valem na hora, sem administração; as do Operador são fixas", async () => {
  const ope = s.operador.token_sessao;
  const lista = (await api("GET", "/admin/papeis", ope)).corpo.dados;
  const dono = lista.find((p) => p.nome === "Dono"), atendente = lista.find((p) => p.nome === "Atendente");
  const salvar = (id, permissoes, token = ope) => api("PUT", `/admin/papeis/${id}`, token, { permissoes });

  assert.equal((await salvar(atendente.id, ["nao.existe"])).status, 400);
  assert.equal((await salvar(dono.id, ["chamados.atender"])).status, 409);
  for (const p of ["admin.equipe", "admin.estrutura", "admin.conta", "admin.logs"]) {
    const r = await salvar(atendente.id, [...atendente.permissoes, p]);
    assert.equal(r.status, 400, p);
    assert.equal(r.corpo.erro.campo, "permissoes");
  }
  assert.equal((await salvar(atendente.id, atendente.permissoes, s.atendente.token_sessao)).status, 403);

  const r = await salvar(atendente.id, [...atendente.permissoes, "chamados.ver_todos"]);
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  try {
    assert.ok((await api("GET", "/me", s.atendente.token_sessao)).corpo.permissoes_sistema.includes("chamados.ver_todos"));
  } finally {
    await salvar(atendente.id, atendente.permissoes);
  }
  assert.ok(!(await api("GET", "/me", s.atendente.token_sessao)).corpo.permissoes_sistema.includes("chamados.ver_todos"));
});

test("transferir o papel de Operador: o antigo vira Colaborador e perde a gestão", async () => {
  const novo = await login(`f1novo-${sufixo}`, "atendente");
  const antigo = s.operador.token_sessao;
  assert.equal((await api("POST", "/equipe/transferir-dono", s.atendente.token_sessao, { usuario_id: novo.usuario.id })).status, 403);
  assert.equal((await api("POST", "/equipe/transferir-dono", antigo, { usuario_id: novo.usuario.id })).status, 200);
  try {
    const eu = (await api("GET", "/me", antigo)).corpo;
    assert.deepEqual([eu.papel, eu.perfil], ["Atendente", "atendente"]);
    assert.equal((await api("GET", "/admin/equipe", antigo)).status, 403);
    const dele = (await api("GET", "/me", novo.token_sessao)).corpo;
    assert.deepEqual([dele.papel, dele.perfil], ["Dono", "gestor"]);
  } finally {
    assert.equal((await api("POST", "/equipe/transferir-dono", TOKEN_CONTA, { usuario_id: s.operador.usuario.id })).status, 200);
  }
});

test("equipe: listar, criar e não desativar a si mesmo", async () => {
  const ges = s.operador.token_sessao;
  const lista = (await api("GET", "/admin/equipe", ges)).corpo.dados;
  assert.ok(lista.some((u) => u.id === s.atendente.usuario.id));
  assert.ok(lista.every((u) => u.perfil !== "cliente"));

  assert.equal((await api("POST", "/admin/equipe", ges, { nome: "Sem e-mail" })).status, 400);
  const novo = await api("POST", "/admin/equipe", ges, { nome: "Nova Atendente", email: `nova-${sufixo}@exemplo.com` });
  assert.equal(novo.status, 201, JSON.stringify(novo.corpo));
  assert.equal(novo.corpo.papel_nome, "Atendente"); // papel padrão pelo perfil

  assert.equal((await api("PATCH", `/admin/equipe/${s.operador.usuario.id}`, ges, { ativo: false })).status, 409);
  const off = await api("PATCH", `/admin/equipe/${novo.corpo.id}`, ges, { ativo: false });
  assert.equal(off.corpo.ativo, false);
});

test("status do atendente e pausas", async () => {
  const at = s.atendente.token_sessao;
  assert.equal((await api("PUT", "/me/status", at, { status: "dormindo" })).status, 400);
  assert.equal((await api("PUT", "/me/status", s.cliente.token_sessao, { status: "online" })).status, 403);

  const p = await api("PUT", "/me/status", at, { status: "pausa", motivo: "Almoço" });
  assert.equal(p.status, 200, JSON.stringify(p.corpo));
  const eq = (await api("GET", "/equipe/status", at)).corpo.dados.find((u) => u.id === s.atendente.usuario.id);
  assert.equal(eq.status, "pausa");
  assert.equal(eq.motivo_pausa, "Almoço");

  await api("PUT", "/me/status", at, { status: "online" });
  assert.equal((await api("GET", "/pausas", at)).status, 403); // atendente não supervisiona
  const pausas = (await api("GET", "/pausas", s.operador.token_sessao)).corpo.dados.filter((x) => x.usuario_id === s.atendente.usuario.id);
  assert.equal(pausas.length, 1);
  assert.ok(pausas[0].fim, "pausa encerrada ao voltar para online");
});

test("políticas: validação e efeito na prioridade do cliente", async () => {
  const ges = s.operador.token_sessao;
  assert.equal((await api("PUT", "/admin/politicas", ges, { "cliente.pode_definir_prioridade": "sim" })).status, 400);
  assert.equal((await api("PUT", "/admin/politicas", s.atendente.token_sessao, {})).status, 403);

  await api("PUT", "/admin/politicas", ges, { "cliente.pode_definir_prioridade": false });
  assert.equal((await abrir(s.cliente.token_sessao, { prioridade: "urgente" })).corpo.prioridade, "normal");

  const r = await api("PUT", "/admin/politicas", ges, { "cliente.pode_definir_prioridade": true, chave_desconhecida: 1 });
  assert.equal(r.corpo["cliente.pode_definir_prioridade"], true);
  assert.ok(!("chave_desconhecida" in r.corpo));
  assert.equal((await abrir(s.cliente.token_sessao, { prioridade: "urgente" })).corpo.prioridade, "urgente");

  assert.equal((await api("PUT", "/admin/conta", ges, { marca_cor: "azul" })).status, 400);
});

test("avaliação ao final do atendimento", async () => {
  const cli = s.cliente.token_sessao, ges = s.operador.token_sessao;
  const t = (await abrir(cli)).corpo.id;

  assert.equal((await api("POST", `/tickets/${t}/avaliar`, cli, { nota: 5 })).status, 409); // ainda aberto
  await api("POST", `/tickets/${t}/assumir`, ges);
  await api("POST", `/tickets/${t}/resolver`, ges, { mensagem: "Resolvido no teste." });

  assert.equal((await api("POST", `/tickets/${t}/avaliar`, ges, { nota: 5 })).status, 403); // só o cliente
  assert.equal((await api("POST", `/tickets/${t}/avaliar`, cli, { nota: 6 })).status, 400);
  assert.equal((await api("POST", `/tickets/${t}/avaliar`, cli, { nota: 4, nps: 11 })).status, 400);
  const a = await api("POST", `/tickets/${t}/avaliar`, cli, { nota: 4, nps: 9, comentario: "Rápido!" });
  assert.equal(a.status, 201, JSON.stringify(a.corpo));
  assert.equal((await api("GET", `/tickets/${t}/avaliacao`, cli)).corpo.nota, 4);

  const lista = await api("GET", "/avaliacoes?dias=1", ges);
  assert.equal(lista.status, 200, JSON.stringify(lista.corpo));
  assert.ok(lista.corpo.dados.some((x) => x.referencia === t && x.nota === 4));
  assert.equal((await api("GET", "/avaliacoes", s.atendente.token_sessao)).status, 403);

  // Reabrir apaga a avaliação (política geral.remover_avaliacao_ao_reabrir).
  await api("POST", `/tickets/${t}/reabrir`, cli, { motivo: "Voltou o problema." });
  assert.equal((await api("GET", `/tickets/${t}/avaliacao`, cli)).corpo, null);
});

test("reabertura desligada pela política", async () => {
  const cli = s.cliente.token_sessao, ges = s.operador.token_sessao;
  const t = (await abrir(cli)).corpo.id;
  await api("POST", `/tickets/${t}/assumir`, ges);
  await api("POST", `/tickets/${t}/resolver`, ges, { mensagem: "Pronto." });
  await api("PUT", "/admin/politicas", ges, { "reabertura.permitida": false });
  const r = await api("POST", `/tickets/${t}/reabrir`, cli, { motivo: "Ainda não." });
  assert.equal(r.status, 409);
  assert.equal(r.corpo.erro.codigo, "reabertura_desativada");
  await api("PUT", "/admin/politicas", ges, { "reabertura.permitida": true });
});

test("atividade do atendente: supervisão vê, atendente só a própria", async () => {
  const ges = s.operador.token_sessao, at = s.atendente.token_sessao;
  const t = (await abrir(s.cliente.token_sessao)).corpo.id;
  await api("PATCH", `/tickets/${t}`, ges, { responsavel_id: s.atendente.usuario.id });
  await api("POST", `/tickets/${t}/mensagens`, at, { corpo: "Olá! Já estou verificando o seu relatório." });

  const r = await api("GET", `/equipe/${s.atendente.usuario.id}/atividade`, ges);
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.usuario.id, s.atendente.usuario.id);
  const ch = r.corpo.chamados_abertos.find((x) => x.id === t);
  assert.ok(ch, "chamado em aberto listado");
  assert.equal(ch.ultimo_envio.texto, "Olá! Já estou verificando o seu relatório.");
  assert.ok(r.corpo.tratativas.some((x) => x.ticket_id === t));
  assert.ok(r.corpo.resumo.abertos >= 1);

  assert.equal((await api("GET", `/equipe/${s.atendente.usuario.id}/atividade`, at)).status, 200); // a própria
  assert.equal((await api("GET", `/equipe/${s.operador.usuario.id}/atividade`, at)).status, 403); // de outro
  assert.equal((await api("GET", `/equipe/${s.atendente.usuario.id}/atividade`, s.cliente.token_sessao)).status, 403);
});

test("log de acessos e auditoria", async () => {
  const ges = s.operador.token_sessao;
  const log = await api("GET", "/admin/log-acessos", ges);
  assert.equal(log.status, 200, JSON.stringify(log.corpo));
  assert.ok(log.corpo.dados.some((x) => x.acao === "Login (SSO)" && x.usuario_nome === `Teste f1ope-${sufixo}`));
  assert.equal((await api("GET", "/admin/log-acessos", s.atendente.token_sessao)).status, 403);
  const aud = await api("GET", "/admin/auditoria", ges);
  assert.equal(aud.status, 200, JSON.stringify(aud.corpo));
  assert.ok(Array.isArray(aud.corpo.dados));
});
