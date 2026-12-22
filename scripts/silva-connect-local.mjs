// SÓ AMBIENTE LOCAL. Simula o Silva Connect (a plataforma de origem) para testar o sistema de
// tickets de verdade: cria empresas e pessoas pela API de sincronização e gera o login SSO de
// cada uma. Cada aba do navegador guarda o próprio login, então dá para ter cliente e
// atendente abertos ao mesmo tempo. O Operador não nasce aqui: vem de convite ou de transferência.
// Uso: npm run local:connect  → abre http://localhost:5180
// Usa o token da conta e o segredo de SSO de TESTE do supabase/seed.sql. Em produção quem faz
// isto é o servidor do Silva Connect, com os segredos reais da conta (nunca no navegador).
import crypto from "node:crypto";
import http from "node:http";

const API = process.env.API_URL ?? "http://127.0.0.1:3000/api/v1";
const WEB = process.env.WEB_URL ?? "http://localhost:5173";
const PORTA = Number(process.env.PORTA ?? 5180);
const TOKEN_CONTA = "tk_local_teste_grupo_silva";
const SEGREDO_SSO = "sso_local_teste_grupo_silva_0123456789abcdef";
const SLUG_CONTA = "grupo-silva";

async function api(metodo, caminho, corpo) {
  const r = await fetch(`${API}${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${TOKEN_CONTA}`, "Content-Type": "application/json" },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const texto = await r.text();
  const json = texto ? JSON.parse(texto) : null;
  if (!r.ok) throw new Error(json?.erro?.mensagem ?? `${metodo} ${caminho}: ${r.status}`);
  return json;
}

async function todosUsuarios() {
  const lista = [];
  for (let pagina = 1; ; pagina++) {
    const r = await api("GET", `/usuarios?por_pagina=100&pagina=${pagina}`);
    lista.push(...r.dados);
    if (r.dados.length < 100) return lista;
  }
}

function jwtSso(u, empresaExterna) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const corpo = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    iss: SLUG_CONTA, sub: u.id_externo, nome: u.nome, email: u.email, perfil: u.perfil,
    ...(empresaExterna ? { empresa_id_externo: empresaExterna } : {}),
    exp: Math.floor(Date.now() / 1000) + 8 * 3600,
  })}`;
  return `${corpo}.${crypto.createHmac("sha256", SEGREDO_SSO).update(corpo).digest("base64url")}`;
}

const idNovo = (prefixo) => `${prefixo}-${crypto.randomBytes(4).toString("hex")}`;

async function lerCorpo(req) {
  let s = "";
  for await (const parte of req) s += parte;
  return s ? JSON.parse(s) : {};
}

const rotas = {
  "GET /dados": async () => {
    const [usuarios, empresas, produtos, filas] = await Promise.all([
      todosUsuarios(), api("GET", "/empresas-clientes"), api("GET", "/produtos"), api("GET", "/filas"),
    ]);
    return { usuarios, empresas: empresas.dados, produtos: produtos.dados, filas: filas.dados };
  },
  "POST /empresa": async (c) => {
    const nome = String(c.nome ?? "").trim();
    if (!nome) throw new Error("Informe o nome da empresa.");
    const id_externo = idNovo("emp");
    await api("POST", "/empresas-clientes", { id_externo, nome });
    if (Array.isArray(c.produtos) && c.produtos.length) {
      const e = (await api("GET", "/empresas-clientes")).dados.find((x) => x.id_externo === id_externo);
      await api("PUT", `/empresas-clientes/${e.id}/produtos`, { produtos: c.produtos });
    }
    return { ok: true };
  },
  "POST /usuario": async (c) => {
    const perfil = c.perfil;
    const u = {
      id_externo: idNovo(perfil), nome: String(c.nome ?? "").trim(), email: String(c.email ?? "").trim(), perfil,
      ...(perfil === "cliente" ? { empresa_id_externo: c.empresa } : {}),
    };
    if (!u.nome) throw new Error("Informe o nome.");
    if (perfil === "cliente" && !c.empresa) throw new Error("Escolha a empresa do cliente.");
    const { dados } = await api("POST", "/usuarios", u);
    if (perfil !== "cliente" && Array.isArray(c.filas)) {
      for (const f of c.filas) await api("POST", `/filas/${f}/membros`, { usuario_id: dados[0].id });
    }
    return dados[0];
  },
};

async function entrar(idExterno, res, pagina = "/") {
  const usuarios = await todosUsuarios();
  const u = usuarios.find((x) => x.id_externo === idExterno);
  if (!u) throw new Error("Usuário não encontrado.");
  let empresa;
  if (u.perfil === "cliente") {
    empresa = (await api("GET", "/empresas-clientes")).dados.find((e) => e.id === u.empresa_cliente_id)?.id_externo;
  }
  res.writeHead(302, { Location: `${WEB}${pagina}?sso=${jwtSso(u, empresa)}` });
  res.end();
}

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORTA}`);
  try {
    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(PAGINA);
    }
    if (req.method === "GET" && url.pathname === "/entrar") return await entrar(url.searchParams.get("id") ?? "", res);
    // Página de exemplo da plataforma, com o botão flutuante do suporte (<MenuSuporte>).
    if (req.method === "GET" && url.pathname === "/plataforma") return await entrar(url.searchParams.get("id") ?? "", res, "/plataforma.html");
    // Localizar chamado como o servidor da plataforma faria: GET /tickets com o token da conta.
    if (req.method === "GET" && url.pathname === "/localizar") {
      const q = new URLSearchParams({ por_pagina: "20", ordenar: "-criado_em" });
      for (const k of ["numero", "cliente_id_externo", "empresa_id_externo"]) if (url.searchParams.get(k)) q.set(k, url.searchParams.get(k));
      const r = await api("GET", `/tickets?${q}`);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      return res.end(JSON.stringify({ consulta: `GET /tickets?${q}`, ...r }));
    }
    const rota = rotas[`${req.method} ${url.pathname}`];
    if (!rota) { res.writeHead(404); return res.end(); }
    const r = await rota(req.method === "POST" ? await lerCorpo(req) : {});
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(r));
  } catch (e) {
    res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ erro: e.cause?.code === "ECONNREFUSED"
      ? "A API local não está no ar. Rode npm run dev (com servidor/.env apontando para o Supabase)."
      : e.message }));
  }
});
// Só a própria máquina acessa (o simulador tem os segredos de teste).
servidor.listen(PORTA, "127.0.0.1", () => console.log(`Silva Connect local: http://localhost:${PORTA}`));

const PAGINA = /* html */ `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Silva Connect · simulador local</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 0; background: #f4f6fa; color: #1d2433; }
  header { background: #12305f; color: #fff; padding: 14px 24px; }
  header h1 { margin: 0; font-size: 18px; } header p { margin: 4px 0 0; font-size: 13px; opacity: .85; }
  main { max-width: 1100px; margin: 20px auto; padding: 0 16px; display: grid; gap: 16px; grid-template-columns: 340px 1fr; }
  section { background: #fff; border: 1px solid #dde3ec; border-radius: 10px; padding: 16px; }
  h2 { font-size: 15px; margin: 0 0 12px; }
  label { display: block; font-size: 13px; margin-bottom: 10px; }
  input, select { width: 100%; box-sizing: border-box; padding: 7px 8px; border: 1px solid #c7cfdb; border-radius: 6px; font: inherit; margin-top: 3px; }
  .marcas label { display: flex; gap: 6px; align-items: center; margin: 4px 0; } .marcas input { width: auto; margin: 0; }
  button { background: #1f5fbf; color: #fff; border: 0; border-radius: 6px; padding: 8px 14px; font: inherit; cursor: pointer; }
  button.leve { background: #e8eef8; color: #1f5fbf; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 7px 6px; border-bottom: 1px solid #eef1f5; }
  .selo { font-size: 11px; padding: 2px 7px; border-radius: 10px; background: #e8eef8; }
  .selo.cliente { background: #e6f5ec; } .selo.gestor { background: #fdf0dc; } .inativo { opacity: .5; }
  .aviso { font-size: 12px; color: #5b6475; } #msg { min-height: 18px; font-size: 13px; color: #b42318; }
  .filtro { display: flex; gap: 8px; margin-bottom: 10px; } .filtro input, .filtro select { margin: 0; }
</style></head>
<body>
<header><h1>Silva Connect · simulador local</h1>
<p>Faz o papel da plataforma de origem: cria empresas e pessoas e faz o login (SSO) no sistema de tickets. Cada aba é um login separado.</p></header>
<main>
  <div style="display:grid;gap:16px;align-content:start">
    <section><h2>Nova pessoa</h2>
      <label>Perfil <select id="perfil"><option value="cliente">Cliente</option><option value="atendente">Atendente</option></select></label>
      <label>Nome <input id="nome" placeholder="Ex.: Maria Souza"></label>
      <label>E-mail <input id="email" placeholder="maria@empresa.com.br"></label>
      <label id="campoEmpresa">Empresa <select id="empresa"></select></label>
      <div id="campoFilas" hidden><div style="font-size:13px">Filas que atende</div><div id="filas" class="marcas"></div></div>
      <button id="criarPessoa">Criar pessoa</button>
      <p class="aviso">Depois de criada, a pessoa do time recebe papel e filas pela tela Equipe, como no sistema real.</p>
    </section>
    <section><h2>Nova empresa cliente</h2>
      <label>Nome <input id="nomeEmpresa" placeholder="Ex.: Padaria Bom Pão"></label>
      <div style="font-size:13px">Produtos contratados (definem o FAQ que o cliente vê)</div>
      <div id="produtos" class="marcas"></div>
      <button id="criarEmpresa">Criar empresa</button>
    </section>
    <div id="msg"></div>
  </div>
  <div style="display:grid;gap:16px;align-content:start">
  <section><h2>Pessoas da conta</h2>
    <div class="filtro"><input id="busca" placeholder="Buscar por nome ou e-mail"><select id="filtroPerfil" style="max-width:160px">
      <option value="">Todos os perfis</option><option value="cliente">Clientes</option><option value="atendente">Atendentes</option><option value="gestor">Operador</option></select>
      <button class="leve" id="atualizar">Atualizar</button></div>
    <table><thead><tr><th>Nome</th><th>Perfil</th><th>Empresa</th><th></th></tr></thead><tbody id="lista"></tbody></table>
    <p class="aviso">Plataforma: abre uma página de exemplo do Silva Connect, logada como o cliente, só com o botão flutuante do suporte.</p>
  </section>
  <section><h2>Localizar chamado</h2>
    <p class="aviso">Faz o que o servidor do Silva Connect faria: busca na API com o token da conta, pelo número ou pelos códigos (id_externo) de vocês.</p>
    <div class="filtro"><select id="tipoBusca" style="max-width:200px"><option value="numero">Número do chamado</option><option value="cliente_id_externo">ID do cliente (Silva Connect)</option><option value="empresa_id_externo">ID da empresa (Silva Connect)</option></select>
      <input id="valorBusca" placeholder="Ex.: 123"><button id="localizar">Localizar</button></div>
    <div class="aviso" id="consulta"></div>
    <table><thead><tr><th>Nº</th><th>Assunto</th><th>Status</th><th>Cliente (id_externo)</th><th>Empresa (id_externo)</th><th></th></tr></thead><tbody id="achados"></tbody></table>
  </section>
  </div>
</main>
<script>
const $ = (id) => document.getElementById(id);
let dados = { usuarios: [], empresas: [], produtos: [], filas: [] };
const ROTULO = { cliente: "Cliente", atendente: "Atendente", gestor: "Operador" };
function el(tag, props = {}, filhos = []) { const e = Object.assign(document.createElement(tag), props); e.append(...filhos); return e; }
function aviso(t, ok) { $("msg").textContent = t; $("msg").style.color = ok ? "#067647" : "#b42318"; }
async function chamar(metodo, caminho, corpo) {
  const r = await fetch(caminho, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo && JSON.stringify(corpo) });
  const j = await r.json(); if (!r.ok) throw new Error(j.erro); return j;
}
function marcas(alvo, itens, nome, valor, texto) {
  $(alvo).replaceChildren(...itens.map((i) => el("label", {}, [el("input", { type: "checkbox", name: nome, value: valor(i) }), texto(i)])));
}
function desenhar() {
  const nomeEmpresa = Object.fromEntries(dados.empresas.map((e) => [e.id, e.nome]));
  $("empresa").replaceChildren(...dados.empresas.filter((e) => e.ativa).map((e) => el("option", { value: e.id_externo, textContent: e.nome })));
  marcas("produtos", dados.produtos.filter((p) => p.ativo !== false), "produto", (p) => p.id_externo, (p) => p.nome);
  marcas("filas", dados.filas.filter((f) => f.ativa), "fila", (f) => f.id, (f) => f.nome);
  const busca = $("busca").value.toLowerCase(), perfil = $("filtroPerfil").value;
  const lista = dados.usuarios.filter((u) => (!perfil || u.perfil === perfil) && (u.nome + " " + u.email).toLowerCase().includes(busca));
  $("lista").replaceChildren(...lista.map((u) => el("tr", { className: u.ativo ? "" : "inativo" }, [
    el("td", {}, [el("div", { textContent: u.nome }), el("div", { className: "aviso", textContent: u.email + (u.ativo ? "" : " · desativado") })]),
    el("td", {}, [el("span", { className: "selo " + u.perfil, textContent: ROTULO[u.perfil] })]),
    el("td", { textContent: nomeEmpresa[u.empresa_cliente_id] ?? "—" }),
    el("td", { style: "white-space:nowrap" }, [el("a", { href: "/entrar?id=" + encodeURIComponent(u.id_externo), target: "_blank", rel: "noopener" }, [el("button", { textContent: "Entrar" })]),
      ...(u.perfil === "cliente" ? [" ", el("a", { href: "/plataforma?id=" + encodeURIComponent(u.id_externo), target: "_blank", rel: "noopener" }, [el("button", { className: "leve", textContent: "Plataforma" })])] : [])]),
  ])));
}
async function carregar() { try { dados = await chamar("GET", "/dados"); desenhar(); } catch (e) { aviso(e.message); } }
$("perfil").onchange = () => { const cli = $("perfil").value === "cliente"; $("campoEmpresa").hidden = !cli; $("campoFilas").hidden = cli; };
$("localizar").onclick = async () => {
  try {
    const v = $("valorBusca").value.trim(); if (!v) return aviso("Informe o que buscar.");
    const r = await chamar("GET", "/localizar?" + new URLSearchParams({ [$("tipoBusca").value]: v }));
    $("consulta").textContent = r.consulta + " → " + r.total + " chamado(s)";
    $("achados").replaceChildren(...r.dados.map((t) => el("tr", {}, [
      el("td", { textContent: "#" + t.numero }), el("td", { textContent: t.assunto }), el("td", { textContent: t.status }),
      el("td", { textContent: (t.aberto_por?.nome ?? "—") + (t.aberto_por?.id_externo ? " (" + t.aberto_por.id_externo + ")" : "") }),
      el("td", { textContent: t.empresa_cliente.nome + " (" + (t.empresa_cliente.id_externo ?? "—") + ")" }),
      el("td", {}, [el("a", { href: "${WEB}/?chamado=" + t.id, target: "_blank", rel: "noopener", textContent: "Abrir" })]),
    ])));
    aviso("");
  } catch (e) { aviso(e.message); }
};
$("busca").oninput = desenhar; $("filtroPerfil").onchange = desenhar; $("atualizar").onclick = carregar;
const marcados = (nome) => [...document.querySelectorAll("input[name=" + nome + "]:checked")].map((i) => i.value);
$("criarPessoa").onclick = async () => {
  try {
    const u = await chamar("POST", "/usuario", { perfil: $("perfil").value, nome: $("nome").value, email: $("email").value, empresa: $("empresa").value, filas: marcados("fila") });
    aviso(u.nome + " criado(a). Clique em Entrar na lista.", true); $("nome").value = ""; $("email").value = ""; carregar();
  } catch (e) { aviso(e.message); }
};
$("criarEmpresa").onclick = async () => {
  try { await chamar("POST", "/empresa", { nome: $("nomeEmpresa").value, produtos: marcados("produto") }); aviso("Empresa criada.", true); $("nomeEmpresa").value = ""; carregar(); }
  catch (e) { aviso(e.message); }
};
carregar();
</script></body></html>`;
