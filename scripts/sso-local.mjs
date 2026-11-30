// SÓ AMBIENTE LOCAL. Gera um link de acesso às telas (npm run web:dev) para um usuário de teste.
// Uso: npm run web:sso -- cliente | atendente | gestor
// Usa o token da conta e o segredo de SSO de TESTE do supabase/seed.sql. Em produção, quem gera o
// JWT SSO é o servidor da plataforma de origem (Silva Connect), com o segredo real da conta.
import crypto from "node:crypto";

const API = process.env.API_URL ?? "http://127.0.0.1:54321/functions/v1/api/v1";
const WEB = process.env.WEB_URL ?? "http://localhost:5173";
const TOKEN_CONTA = "tk_local_teste_grupo_silva";
const SEGREDO_SSO = "sso_local_teste_grupo_silva_0123456789abcdef";

const perfil = process.argv[2] ?? "cliente";
if (!["cliente", "atendente", "gestor"].includes(perfil)) {
  console.error("Use: npm run web:sso -- cliente | atendente | gestor");
  process.exit(1);
}

async function api(metodo, caminho, corpo) {
  const r = await fetch(`${API}${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${TOKEN_CONTA}`, "Content-Type": "application/json" },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (!r.ok) throw new Error(`${metodo} ${caminho}: ${r.status} ${await r.text()}`);
  return r.json();
}

const usuarios = {
  cliente: { id_externo: "demo-cliente", nome: "Carla Cliente", email: "carla.cliente@exemplo.com", empresa_id_externo: "demo-empresa" },
  atendente: { id_externo: "demo-atendente", nome: "André Atendente", email: "andre.atendente@exemplo.com" },
  gestor: { id_externo: "demo-gestor", nome: "Gabriela Gestora", email: "gabriela.gestora@exemplo.com" },
};
const u = { ...usuarios[perfil], perfil };

try {
  await api("POST", "/empresas-clientes", { id_externo: "demo-empresa", nome: "Empresa Demonstração" });
  const { dados } = await api("POST", "/usuarios", u);
  if (perfil === "atendente") {
    // Para a demonstração, o atendente entra em todas as filas ativas.
    const filas = await api("GET", "/filas");
    for (const f of filas.dados.filter((f) => f.ativa)) {
      await api("POST", `/filas/${f.id}/membros`, { usuario_id: dados[0].id });
    }
  }
} catch (e) {
  console.error("A API local está no ar? Rode `npm run db:start` e `npm run functions:serve`.\n", e.message);
  process.exit(1);
}

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const corpo = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
  iss: "grupo-silva", sub: u.id_externo, nome: u.nome, email: u.email, perfil,
  ...(u.empresa_id_externo ? { empresa_id_externo: u.empresa_id_externo } : {}),
  exp: Math.floor(Date.now() / 1000) + 8 * 3600,
})}`;
const jwt = `${corpo}.${crypto.createHmac("sha256", SEGREDO_SSO).update(corpo).digest("base64url")}`;
console.log(`\n${u.nome} (${perfil}) — link válido por 8 horas:\n\n${WEB}/?sso=${jwt}\n`);
