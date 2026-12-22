// Cria (ou reativa) um gestor do produto, quem usa o painel da plataforma (decisão 0018). É o único jeito de criar um:
// a API não tem rota para isso. O gestor entra pelo login de empresa e cai no painel.
//
// Uso (nuvem, com o servidor/.env):
//   node --env-file=servidor/.env scripts/criar-gestor.mjs ferramentas@ogruposilva.com.br "Ferramentas Grupo Silva"
// Uso (Supabase local): exporte SUPABASE_URL, SUPABASE_SECRET_KEY e SUPABASE_DB_URL do `supabase status`.
//
// Senha: SENHA_GESTOR no ambiente, ou o script gera uma forte e mostra UMA vez na tela (não grava
// em lugar nenhum). Se o e-mail já tem login e SENHA_GESTOR não veio, a senha atual fica.
import { randomInt } from "node:crypto";
import postgres from "postgres";
import { validarSenha } from "../compartilhado/acesso.js";
import { cabecalhosSupabase } from "../servidor/supabaseAuth.js";

const [, , emailArg, nomeArg] = process.argv;
const email = String(emailArg ?? "").trim().toLowerCase();
const nome = String(nomeArg ?? "").trim() || "Gestor do produto";
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error("Uso: node --env-file=servidor/.env scripts/criar-gestor.mjs <email> [nome]");
    process.exit(1);
}
const url = (process.env.SUPABASE_URL ?? "").replace(/\/+$/, "");
const chave = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.SUPABASE_DB_URL;
if (!url || !chave || !dbUrl) {
    console.error("Faltam SUPABASE_URL, SUPABASE_SECRET_KEY (ou SUPABASE_SERVICE_ROLE_KEY) e SUPABASE_DB_URL.");
    process.exit(1);
}

/** Senha de 20 caracteres com letras maiúsculas e minúsculas, números e especiais (sem os que confundem). */
function gerarSenha() {
    const grupos = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnpqrstuvwxyz", "23456789", "!@#$%&*?-_+="];
    const todos = grupos.join("");
    const s = grupos.map((g) => g[randomInt(g.length)]);
    while (s.length < 20)
        s.push(todos[randomInt(todos.length)]);
    for (let i = s.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [s[i], s[j]] = [s[j], s[i]];
    }
    return s.join("");
}

async function admin(caminho, metodo, corpo) {
    const r = await fetch(`${url}/auth/v1/admin${caminho}`, {
        method: metodo,
        headers: { ...cabecalhosSupabase(chave), "Content-Type": "application/json" },
        body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const dados = await r.json().catch(() => null);
    if (!r.ok)
        throw new Error(`Supabase Auth recusou (${r.status}): ${dados?.msg ?? dados?.message ?? dados?.error_code ?? "sem detalhe"}`);
    return dados;
}

const senhaInformada = process.env.SENHA_GESTOR || null;
if (senhaInformada && !validarSenha(senhaInformada).ok) {
    console.error("SENHA_GESTOR fraca: precisa de 8 a 72 caracteres, com letras, números e um caractere especial.");
    process.exit(1);
}

const sql = postgres(dbUrl, { prepare: false, max: 1 });
try {
    const [existente] = await sql `select id from auth.users where lower(email) = ${email}`;
    let authId;
    let senhaNova = null;
    if (existente) {
        authId = existente.id;
        if (senhaInformada) {
            await admin(`/users/${authId}`, "PUT", { password: senhaInformada, email_confirm: true });
            senhaNova = senhaInformada;
        }
    }
    else {
        senhaNova = senhaInformada ?? gerarSenha();
        const u = await admin("/users", "POST", { email, password: senhaNova, email_confirm: true, user_metadata: { nome, cadastro: "gestor_produto" } });
        authId = u.id;
    }
    await sql `
    insert into tickets.gestores_produto (auth_id, email, nome) values (${authId}, ${email}, ${nome})
    on conflict (email) do update set auth_id = excluded.auth_id, nome = excluded.nome, ativo = true`;
    console.log(`Gestor do produto pronto: ${email} (${nome}).`);
    if (senhaNova && !senhaInformada)
        console.log(`Senha gerada (aparece só agora; guarde num gerenciador de senhas): ${senhaNova}`);
    else if (!senhaNova)
        console.log("O e-mail já tinha login: a senha atual continua valendo.");
}
finally {
    await sql.end();
}
