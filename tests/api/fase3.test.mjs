// Testes de integração da fase 3 do sistema completo: painel, início, relatórios,
// relatórios personalizados e exportação.
// Requer o servidor Express no ar (npm run dev) ligado a um banco Supabase com o seed.sql aplicado.
// Rodar: npm run test:api
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { api, aquecer, login, SEGREDO_SSO, SLUG_CONTA, sufixo, TOKEN_CONTA, TOKEN_OUTRA_CONTA } from "./_comum.mjs";

const s = {};

before(async () => {
  await aquecer();
  const emp = await api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: [{ id_externo: `f3emp-${sufixo}`, nome: "Empresa Fase 3" }] });
  assert.equal(emp.status, 200, JSON.stringify(emp.corpo));
  s.cliente = await login(`f3cli-${sufixo}`, "cliente", `f3emp-${sufixo}`);
  s.atendente = await login(`f3ate-${sufixo}`, "atendente");
  s.operador = await login(`f3ope-${sufixo}`, "operador");
  const cats = await api("GET", "/categorias", s.cliente.token_sessao);
  s.categoria = cats.corpo.dados.find((c) => c.nivel_padrao === "N1").id;

  // Um chamado resolvido e avaliado, e um com assunto que parece fórmula de planilha.
  const ges = s.operador.token_sessao, cli = s.cliente.token_sessao;
  const t = await api("POST", "/tickets", cli, { categoria_id: s.categoria, assunto: "Relatório da fase 3", descricao: "Chamado criado pelo teste da fase 3." });
  assert.equal(t.status, 201, JSON.stringify(t.corpo));
  s.ticket = t.corpo.id;
  await api("POST", `/tickets/${s.ticket}/assumir`, ges);
  await api("POST", `/tickets/${s.ticket}/mensagens`, ges, { corpo: "Verificando." });
  await api("POST", `/tickets/${s.ticket}/resolver`, ges, { mensagem: "Resolvido." });
  const av = await api("POST", `/tickets/${s.ticket}/avaliar`, cli, { nota: 5, nps: 10, comentario: "Excelente (fase 3)" });
  assert.equal(av.status, 201, JSON.stringify(av.corpo));
  await api("POST", "/tickets", cli, { categoria_id: s.categoria, assunto: "=HIPERLINK(\"x\")", descricao: "Assunto que começa com sinal de igual." });
});

test("permissões: painel e relatórios só com relatorios.ver; início para o time", async () => {
  const at = s.atendente.token_sessao;
  assert.equal((await api("GET", "/painel", at)).status, 403);
  assert.equal((await api("GET", "/relatorios/catalogo", at)).status, 403);
  assert.equal((await api("GET", "/relatorios/op-situacoes", at)).status, 403);
  assert.equal((await api("GET", "/exportar/chamados", at)).status, 403);
  assert.equal((await api("GET", "/inicio", s.cliente.token_sessao)).status, 403);
  assert.equal((await api("GET", "/inicio/contadores", s.cliente.token_sessao)).status, 403);

  const ini = await api("GET", "/inicio", at);
  assert.equal(ini.status, 200, JSON.stringify(ini.corpo));
  assert.equal(ini.corpo.kpis.length, 16);
  for (const k of ["criados", "resolvidos", "backlog", "sla", "tmr", "csat"]) assert.ok(ini.corpo.kpis.some((x) => x.chave === k), k);
  assert.equal(ini.corpo.grafico.categorias.length, 14);
  for (const k of ["meus_abertos", "meus_aguardando", "sem_responsavel", "vencidos", "chats_espera"]) assert.equal(typeof ini.corpo.contadores[k], "number");
  const cont = await api("GET", "/inicio/contadores", at);
  assert.equal(typeof cont.corpo.contadores.sem_responsavel, "number");
  assert.ok(!("kpis" in cont.corpo));
});

test("painel do Operador com filtros", async () => {
  const ges = s.operador.token_sessao;
  const p = await api("GET", "/painel?dias=7&fila_id=&atendente_id=", ges);
  assert.equal(p.status, 200, JSON.stringify(p.corpo));
  assert.equal(p.corpo.kpis.length, 16);
  assert.ok(p.corpo.kpis.find((k) => k.chave === "criados").valor >= 2);
  assert.ok(p.corpo.kpis.find((k) => k.chave === "resolvidos").valor >= 1);
  assert.equal(p.corpo.horario_pico.tipo, "mapa_calor");
  assert.equal(p.corpo.criados_resolvidos.categorias.length, 7);
  assert.ok(p.corpo.equipe.some((u) => u.id === s.operador.usuario.id && u.resolvidos >= 1));

  const meu = await api("GET", `/painel?dias=7&atendente_id=${s.operador.usuario.id}`, ges);
  assert.ok(meu.corpo.kpis.find((k) => k.chave === "resolvidos").valor >= 1);
  assert.equal((await api("GET", "/painel?dias=0", ges)).status, 400);
  assert.equal((await api("GET", "/painel?dias=91", ges)).status, 400);
  assert.equal((await api("GET", "/painel?fila_id=abc", ges)).status, 400);
  assert.equal((await api("GET", "/painel?nivel=N9", ges)).status, 400);
});

test("catálogo: os 29 relatórios respondem e o de prioridade não existe mais", async () => {
  const ges = s.operador.token_sessao;
  const cat = await api("GET", "/relatorios/catalogo", ges);
  assert.equal(cat.corpo.dados.length, 29);
  for (const item of cat.corpo.dados) {
    const r = await api("GET", `/relatorios/${item.id}?dias=30`, ges);
    assert.equal(r.status, 200, `${item.id}: ${JSON.stringify(r.corpo)}`);
    assert.equal(r.corpo.id, item.id);
    assert.ok(Array.isArray(r.corpo.linhas) && Array.isArray(r.corpo.colunas), item.id);
  }
  assert.equal((await api("GET", "/relatorios/nao-existe", ges)).status, 404);
  assert.equal((await api("GET", "/relatorios/op-prioridade", ges)).status, 404);
  const coment = await api("GET", "/relatorios/sat-comentarios?dias=1", ges);
  assert.ok(coment.corpo.linhas.some((l) => l.comentario === "Excelente (fase 3)"));
  const nps = await api("GET", "/relatorios/sat-nps?dias=1", ges);
  assert.equal(nps.corpo.totais.grupo, "NPS");
});

test("relatórios personalizados: prévia, salvar, resultado e apagar", async () => {
  const ges = s.operador.token_sessao;
  assert.equal((await api("POST", "/relatorios-personalizados/previa", ges, { fonte: "chats", agrupar_por: "empresa", metrica: "quantidade", periodo_dias: 7 })).status, 400);
  const prev = await api("POST", "/relatorios-personalizados/previa", ges, { fonte: "chamados", agrupar_por: "empresa", metrica: "quantidade", periodo_dias: 7 });
  assert.equal(prev.status, 200, JSON.stringify(prev.corpo));
  assert.ok(prev.corpo.linhas.some((l) => l.grupo === "Empresa Fase 3" && l.valor >= 2));

  assert.equal((await api("POST", "/relatorios-personalizados", ges, { fonte: "avaliacoes", agrupar_por: "atendente", metrica: "nota_media", periodo_dias: 30 })).status, 400); // sem nome
  const novo = await api("POST", "/relatorios-personalizados", ges, { nome: `Notas ${sufixo}`, fonte: "avaliacoes", agrupar_por: "atendente", metrica: "nota_media", periodo_dias: 30, visualizacao: "tabela" });
  assert.equal(novo.status, 201, JSON.stringify(novo.corpo));
  assert.equal(novo.corpo.visualizacao, "tabela");
  assert.ok((await api("GET", "/relatorios-personalizados", ges)).corpo.dados.some((x) => x.id === novo.corpo.id));
  const res = await api("GET", `/relatorios-personalizados/${novo.corpo.id}/resultado`, ges);
  assert.equal(res.status, 200, JSON.stringify(res.corpo));
  assert.equal(res.corpo.titulo, `Notas ${sufixo}`);
  assert.equal((await api("DELETE", `/relatorios-personalizados/${novo.corpo.id}`, ges)).status, 204);
  assert.equal((await api("GET", `/relatorios-personalizados/${novo.corpo.id}/resultado`, ges)).status, 404);
});

test("exportação: CSV sem fórmulas e cópia de segurança sem segredos", async () => {
  const ges = s.operador.token_sessao;
  const ch = await api("GET", "/exportar/chamados", ges);
  assert.equal(ch.status, 200, JSON.stringify(ch.corpo));
  assert.equal(ch.corpo.tipo, "text/csv");
  assert.match(ch.corpo.nome_arquivo, /^chamados-\d{4}-\d{2}-\d{2}\.csv$/);
  assert.ok(ch.corpo.conteudo.startsWith("numero;assunto;empresa;"));
  assert.ok(ch.corpo.conteudo.includes("'=HIPERLINK"), "fórmula neutralizada");
  assert.ok(!/;=HIPERLINK/.test(ch.corpo.conteudo));

  for (const tipo of ["clientes", "chats", "avaliacoes"]) {
    const r = await api("GET", `/exportar/${tipo}`, ges);
    assert.equal(r.status, 200, `${tipo}: ${JSON.stringify(r.corpo)}`);
  }
  assert.equal((await api("GET", "/exportar/senhas", ges)).status, 404);

  const bk = await api("GET", "/exportar/backup", ges);
  assert.equal(bk.status, 200, JSON.stringify(bk.corpo));
  const dados = JSON.parse(bk.corpo.conteudo);
  assert.equal(dados.conta.slug, SLUG_CONTA);
  assert.ok(dados.chamados.some((t) => t.id === s.ticket));
  assert.ok(!/tk_local_teste|sso_local_teste|token_hash|segredo/i.test(bk.corpo.conteudo), "sem tokens ou segredos");
  for (const valor of [TOKEN_CONTA, TOKEN_OUTRA_CONTA, SEGREDO_SSO]) assert.ok(!bk.corpo.conteudo.includes(valor), "sem tokens ou segredos da conta");
});
