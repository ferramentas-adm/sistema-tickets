// Testes de integração da fase 2 do sistema completo: chat ao vivo com fila de espera e chatbot.
// Requer o servidor Express no ar (npm run dev) ligado a um banco Supabase com o seed.sql aplicado.
// Rodar: npm run test:api
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { api, aquecer, login, sufixo, TOKEN_CONTA } from "./_comum.mjs";

const s = {};
let n = 0;
/** Cada cliente tem no máximo uma conversa aberta: os testes usam clientes novos. */
const novoCliente = () => login(`f2cli${++n}-${sufixo}`, "cliente", `f2emp-${sufixo}`);

before(async () => {
  await aquecer();
  const emp = await api("POST", "/empresas-clientes", TOKEN_CONTA, {
    dados: [{ id_externo: `f2emp-${sufixo}`, nome: "Empresa Fase 2" }, { id_externo: `f2outra-${sufixo}`, nome: "Outra Empresa" }],
  });
  assert.equal(emp.status, 200, JSON.stringify(emp.corpo));
  s.atendente = await login(`f2ate-${sufixo}`, "atendente");
  s.foraDaFila = await login(`f2ate2-${sufixo}`, "atendente");
  s.operador = await login(`f2ope-${sufixo}`, "operador");
  const filas = (await api("GET", "/filas", TOKEN_CONTA)).corpo.dados;
  s.filaN1 = filas.find((f) => f.nivel === "N1").id;
  s.filaN2 = filas.find((f) => f.nivel === "N2").id;
  for (const fila of [s.filaN1, s.filaN2]) {
    const r = await api("POST", `/filas/${fila}/membros`, TOKEN_CONTA, { usuario_id: s.atendente.usuario.id });
    assert.equal(r.status, 201, JSON.stringify(r.corpo));
  }
  // Chat sempre dentro do horário durante o teste (e sem chatbot); restaurado no fim.
  s.cfgOriginal = (await api("GET", "/admin/chat-config", s.operador.token_sessao)).corpo;
  const r = await api("PUT", "/admin/chat-config", s.operador.token_sessao, { ativo: true, chatbot_id: null, dias: [0, 1, 2, 3, 4, 5, 6], horario_inicio: "00:00", horario_fim: "23:59", limite_chats_por_atendente: 3 });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
});

after(async () => {
  if (s.cfgOriginal) await api("PUT", "/admin/chat-config", s.operador.token_sessao, s.cfgOriginal);
});

test("cliente entra na fila e só quem pode vê a conversa", async () => {
  const cli = await novoCliente();
  const cfg = await api("GET", "/chat/config", cli.token_sessao);
  assert.equal(cfg.status, 200);
  assert.equal(cfg.corpo.dentro_horario, true);
  assert.ok(!("limite_chats_por_atendente" in cfg.corpo));

  const r = await api("POST", "/chat/iniciar", cli.token_sessao);
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  assert.equal(r.corpo.chat.status, "espera");
  assert.equal(r.corpo.chat.fila_id, s.filaN1);
  assert.ok(r.corpo.chat.posicao_fila >= 1);
  assert.ok(r.corpo.mensagens.some((m) => m.autor === "bot"));
  const id = r.corpo.chat.id;

  // Iniciar de novo devolve a mesma conversa; /chat/ativo também.
  assert.equal((await api("POST", "/chat/iniciar", cli.token_sessao)).corpo.chat.id, id);
  assert.equal((await api("GET", "/chat/ativo", cli.token_sessao)).corpo.chat.id, id);

  const lista = await api("GET", "/chats", s.atendente.token_sessao);
  assert.equal(lista.status, 200, JSON.stringify(lista.corpo));
  assert.ok(lista.corpo.dados.some((c) => c.id === id));
  assert.equal(lista.corpo.minha_capacidade, 3);
  assert.ok(!(await api("GET", "/chats", s.foraDaFila.token_sessao)).corpo.dados.some((c) => c.id === id));
  assert.equal((await api("GET", `/chats/${id}`, s.foraDaFila.token_sessao)).status, 404);

  const outro = await login(`f2x-${sufixo}`, "cliente", `f2outra-${sufixo}`);
  assert.equal((await api("GET", `/chat/${id}`, outro.token_sessao)).status, 404);
  assert.equal((await api("GET", "/chats", cli.token_sessao)).status, 403);
  assert.equal((await api("POST", "/chat/iniciar", s.atendente.token_sessao)).status, 403);

  const eq = await api("GET", "/equipe/status", s.atendente.token_sessao);
  assert.ok(eq.corpo.fila_espera >= 1);
  await api("POST", `/chat/${id}/encerrar`, cli.token_sessao);
  assert.equal((await api("GET", `/chat/${id}`, cli.token_sessao)).corpo.chat.status, "abandonado");
});

test("atender: aceitar, conversar, limite, encerrar e avaliar", async () => {
  const at = s.atendente.token_sessao;
  const cli = await novoCliente();
  const id = (await api("POST", "/chat/iniciar", cli.token_sessao)).corpo.chat.id;

  assert.equal((await api("POST", `/chats/${id}/mensagens`, at, { texto: "Oi" })).status, 409); // ainda não aceitou
  const ac = await api("POST", `/chats/${id}/aceitar`, at);
  assert.equal(ac.status, 200, JSON.stringify(ac.corpo));
  assert.equal(ac.corpo.status, "em_atendimento");
  assert.equal(ac.corpo.atendente_id, s.atendente.usuario.id);
  assert.equal((await api("POST", `/chats/${id}/aceitar`, s.operador.token_sessao)).status, 409);
  assert.equal((await api("GET", "/me", at)).corpo.status, "online"); // aceitar coloca online

  assert.equal((await api("POST", `/chats/${id}/mensagens`, at, { texto: "Olá! Em que posso ajudar?" })).status, 200);
  const m = await api("POST", `/chat/${id}/mensagens`, cli.token_sessao, { texto: "Minha chave é sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789" });
  assert.equal(m.status, 200, JSON.stringify(m.corpo));
  assert.ok(m.corpo.aviso);
  assert.ok(!m.corpo.mensagens.some((x) => x.texto.includes("abcdefghijklmnop")), "segredo mascarado");
  assert.equal((await api("GET", "/chats", at)).corpo.dados.find((c) => c.id === id).nao_lidas, 1);
  const det = await api("GET", `/chats/${id}`, at);
  assert.ok(Array.isArray(det.corpo.outros_chamados));
  assert.equal((await api("GET", "/chats", at)).corpo.dados.find((c) => c.id === id).nao_lidas, 0);

  // Limite de conversas por atendente.
  await api("PUT", "/admin/chat-config", s.operador.token_sessao, { limite_chats_por_atendente: 1 });
  const cli2 = await novoCliente();
  const id2 = (await api("POST", "/chat/iniciar", cli2.token_sessao)).corpo.chat.id;
  const lim = await api("POST", `/chats/${id2}/aceitar`, at);
  assert.equal(lim.status, 409);
  assert.equal(lim.corpo.erro.codigo, "limite_chats");
  await api("PUT", "/admin/chat-config", s.operador.token_sessao, { limite_chats_por_atendente: 3 });
  await api("POST", `/chat/${id2}/encerrar`, cli2.token_sessao);

  assert.equal((await api("POST", `/chat/${id}/avaliar`, cli.token_sessao, { nota: 5 })).status, 409); // ainda aberto
  const enc = await api("POST", `/chats/${id}/encerrar`, at);
  assert.equal(enc.corpo.status, "encerrado");
  assert.equal((await api("POST", `/chat/${id}/mensagens`, cli.token_sessao, { texto: "oi?" })).status, 409);
  assert.equal((await api("GET", "/chat/ativo", cli.token_sessao)).corpo.chat.id, id); // ainda pode avaliar
  assert.equal((await api("POST", `/chat/${id}/avaliar`, cli.token_sessao, { nota: 9 })).status, 400);
  const av = await api("POST", `/chat/${id}/avaliar`, cli.token_sessao, { nota: 5, comentario: "Ótimo" });
  assert.equal(av.status, 200, JSON.stringify(av.corpo));
  assert.equal(av.corpo.nota, 5);
  assert.equal((await api("GET", "/chat/ativo", cli.token_sessao)).corpo.chat, null);
  const lista = await api("GET", "/avaliacoes?origem=chat&dias=1", s.operador.token_sessao);
  assert.ok(lista.corpo.dados.some((x) => x.referencia === id && x.nota === 5 && x.atendente_id === s.atendente.usuario.id));
  const hist = await api("GET", "/chats?situacao=historico", at);
  assert.ok(hist.corpo.dados.some((c) => c.id === id));
});

test("transferir para fila e abrir chamado a partir da conversa", async () => {
  const at = s.atendente.token_sessao;
  const cli = await novoCliente();
  const id = (await api("POST", "/chat/iniciar", cli.token_sessao)).corpo.chat.id;
  await api("POST", `/chats/${id}/aceitar`, at);

  const tr = await api("POST", `/chats/${id}/transferir`, at, { fila_id: s.filaN2 });
  assert.equal(tr.status, 200, JSON.stringify(tr.corpo));
  assert.equal(tr.corpo.status, "espera");
  assert.equal(tr.corpo.fila_id, s.filaN2);
  assert.equal((await api("POST", `/chats/${id}/transferir`, at, {})).status, 403); // não está mais na conversa

  await api("POST", `/chats/${id}/aceitar`, at);
  await api("POST", `/chat/${id}/mensagens`, cli.token_sessao, { texto: "O relatório de vendas não abre." });
  const cv = await api("POST", `/chats/${id}/converter`, at, { assunto: "Relatório de vendas não abre" });
  assert.equal(cv.status, 201, JSON.stringify(cv.corpo));
  assert.equal((await api("POST", `/chats/${id}/converter`, at, {})).status, 409);

  const t = await api("GET", `/tickets/${cv.corpo.ticket_id}`, cli.token_sessao);
  assert.equal(t.status, 200, JSON.stringify(t.corpo));
  assert.equal(t.corpo.origem, "chat");
  assert.equal(t.corpo.assunto, "Relatório de vendas não abre");
  assert.equal(t.corpo.responsavel.id, s.atendente.usuario.id);
  assert.equal(t.corpo.status, "em_atendimento");
  assert.ok(t.corpo.descricao.includes("O relatório de vendas não abre."));
  assert.equal((await api("GET", `/chats/${id}`, at)).corpo.chat.ticket_id, cv.corpo.ticket_id);
  await api("POST", `/chats/${id}/encerrar`, at);
});

test("chatbot: validação, simulação e conversa até a fila", async () => {
  const ges = s.operador.token_sessao;
  assert.equal((await api("GET", "/chatbots", s.atendente.token_sessao)).status, 403);
  assert.equal((await api("POST", "/chatbots", ges, { nome: "Quebrado", inicio: "x", blocos: [{ id: "a", tipo: "mensagem", texto: "oi", proximo: "nao-existe" }] })).status, 400);

  const padrao = await api("POST", "/chatbots", ges, { nome: `Padrão ${sufixo}` });
  assert.equal(padrao.status, 201, JSON.stringify(padrao.corpo));
  assert.equal(padrao.corpo.blocos.length, 2);
  assert.equal((await api("DELETE", `/chatbots/${padrao.corpo.id}`, ges)).status, 204);

  const blocos = [
    { id: "ini", tipo: "menu", texto: "Olá! Sobre o que é?", opcoes: [{ rotulo: "Já resolvi", proximo: "fim" }, { rotulo: "Falar com alguém", proximo: "nome" }] },
    { id: "nome", tipo: "pergunta", texto: "Qual é o seu setor?", variavel: "setor", proximo: "passa" },
    { id: "passa", tipo: "transferir", texto: "Vou te passar para um consultor.", fila_id: s.filaN2 },
    { id: "fim", tipo: "encerrar", texto: "Que bom! Até mais." },
  ];
  const bot = await api("POST", "/chatbots", ges, { nome: `Triagem ${sufixo}`, inicio: "ini", blocos });
  assert.equal(bot.status, 201, JSON.stringify(bot.corpo));
  const sim = await api("POST", `/chatbots/${bot.corpo.id}/simular`, ges, {});
  assert.equal(sim.corpo.aguardando, "ini");
  assert.equal(sim.corpo.falas[0].opcoes.length, 2);
  const sim2 = await api("POST", `/chatbots/${bot.corpo.id}/simular`, ges, { passo: "ini", opcao_id: "0" });
  assert.deepEqual(sim2.corpo.acao, { tipo: "encerrar" });

  const ativo = await api("PUT", `/chatbots/${bot.corpo.id}`, ges, { ativo: true, usar_no_chat: true });
  assert.equal(ativo.status, 200, JSON.stringify(ativo.corpo));
  assert.equal((await api("GET", "/chatbots", ges)).corpo.em_uso, bot.corpo.id);

  // Caminho 1: cliente responde ao menu e à pergunta e cai na fila Intermediário.
  const cli = await novoCliente();
  const ini = await api("POST", "/chat/iniciar", cli.token_sessao);
  assert.equal(ini.corpo.chat.status, "bot");
  const menu = ini.corpo.mensagens.at(-1);
  assert.equal(menu.opcoes.length, 2);
  let r = await api("POST", `/chat/${ini.corpo.chat.id}/mensagens`, cli.token_sessao, { opcao_id: "1" });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.ok(r.corpo.mensagens.some((m) => m.autor === "cliente" && m.texto === "Falar com alguém"));
  assert.equal(r.corpo.chat.status, "bot");
  r = await api("POST", `/chat/${ini.corpo.chat.id}/mensagens`, cli.token_sessao, { texto: "Financeiro" });
  assert.equal(r.corpo.chat.status, "espera");
  assert.equal(r.corpo.chat.fila_id, s.filaN2);
  const det = await api("GET", `/chats/${ini.corpo.chat.id}`, s.atendente.token_sessao);
  assert.equal(det.corpo.respostas_bot.setor, "Financeiro");
  await api("POST", `/chat/${ini.corpo.chat.id}/encerrar`, cli.token_sessao);

  // Caminho 2: o bot resolve sozinho (texto "1" escolhe a primeira opção).
  const cli2 = await novoCliente();
  const ini2 = await api("POST", "/chat/iniciar", cli2.token_sessao);
  r = await api("POST", `/chat/${ini2.corpo.chat.id}/mensagens`, cli2.token_sessao, { texto: "1" });
  assert.equal(r.corpo.chat.status, "encerrado");

  // Desativar tira o chatbot do widget; a próxima conversa vai direto para a fila.
  await api("PUT", `/chatbots/${bot.corpo.id}`, ges, { ativo: false });
  assert.equal((await api("GET", "/chatbots", ges)).corpo.em_uso, null);
  const cli3 = await novoCliente();
  const ini3 = await api("POST", "/chat/iniciar", cli3.token_sessao);
  assert.equal(ini3.corpo.chat.status, "espera");
  await api("POST", `/chat/${ini3.corpo.chat.id}/encerrar`, cli3.token_sessao);
  assert.equal((await api("DELETE", `/chatbots/${bot.corpo.id}`, ges)).status, 204);
});

test("configuração do chat: validação", async () => {
  const ges = s.operador.token_sessao;
  assert.equal((await api("PUT", "/admin/chat-config", ges, { horario_inicio: "25:00" })).status, 400);
  assert.equal((await api("PUT", "/admin/chat-config", ges, { limite_chats_por_atendente: 0 })).status, 400);
  assert.equal((await api("PUT", "/admin/chat-config", ges, { chatbot_id: "00000000-0000-4000-8000-000000000999" })).status, 400);
  assert.equal((await api("PUT", "/admin/chat-config", ges, { dias: [7] })).status, 400);
});
