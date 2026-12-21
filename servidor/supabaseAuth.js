// Cliente do Supabase Auth (GoTrue) pela API REST. Só o servidor fala com o Supabase Auth:
// as telas chamam a nossa API, que chama estes endpoints (princípio "API primeiro").
//   POST /auth/v1/token?grant_type=password login com e-mail e senha
//   POST /auth/v1/recover                   "esqueci a senha" (manda o e-mail de redefinição)
//   PUT  /auth/v1/user                      nova senha, com o token do e-mail de redefinição
//   POST /auth/v1/admin/users               cria identidade já confirmada (aceite de convite e
//                                           scripts/criar-gestor.mjs; chave de serviço)
// Não há cadastro público (decisão 0018): o /signup não é usado.
// Chaves: SUPABASE_ANON_KEY (ou SUPABASE_PUBLISHABLE_KEY) nos endpoints públicos; SUPABASE_SERVICE_ROLE_KEY
// (ou SUPABASE_SECRET_KEY) só no admin. As chaves novas (sb_...) não são JWT: vão só no cabeçalho apikey.
import { motivoErroAuth } from "../compartilhado/acesso.js";
import { ErroApi } from "../compartilhado/http.js";

/** Cabeçalhos do Supabase: a chave nova (sb_...) vai só em apikey; a antiga (JWT) também em Authorization. */
export function cabecalhosSupabase(chave, token) {
    const bearer = token ?? (chave.startsWith("sb_") ? null : chave);
    return bearer ? { apikey: chave, Authorization: `Bearer ${bearer}` } : { apikey: chave };
}

function config(precisaServico = false) {
    const url = process.env.SUPABASE_URL;
    const anon = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
    const servico = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
    if (!url || !anon || (precisaServico && !servico))
        throw new ErroApi(500, "configuracao_ausente", "Login não configurado no servidor (SUPABASE_URL e chaves do Supabase).");
    return { url: url.replace(/\/+$/, ""), anon, servico };
}

/** URL pública das telas, para os links dos e-mails (confirmação, redefinição, convite e código). */
export function urlTelas() {
    return (process.env.TICKETS_URL_TELAS || "http://localhost:5173").replace(/\/+$/, "");
}

async function chamar(caminho, { metodo = "POST", corpo, token, servico = false } = {}) {
    const cfg = config(servico);
    const chave = servico ? cfg.servico : cfg.anon;
    let r;
    try {
        r = await fetch(`${cfg.url}/auth/v1${caminho}`, {
            method: metodo,
            headers: { ...cabecalhosSupabase(chave, token), "Content-Type": "application/json" },
            body: corpo === undefined ? undefined : JSON.stringify(corpo),
            signal: AbortSignal.timeout(15_000),
        });
    }
    catch {
        throw new ErroApi(502, "servico_autenticacao", "O serviço de login não respondeu. Tente de novo em instantes.");
    }
    const dados = await r.json().catch(() => null);
    return { ok: r.ok, status: r.status, dados };
}

/** Converte a recusa do Supabase Auth num erro da nossa API. */
function erroDoAuth(status, dados) {
    switch (motivoErroAuth(status, dados)) {
        case "credenciais_invalidas":
            return new ErroApi(401, "credenciais_invalidas", "E-mail ou senha incorretos.");
        case "email_nao_confirmado":
            return new ErroApi(403, "email_nao_confirmado", "Confirme o seu e-mail antes de entrar. Procure a mensagem que enviamos (veja também o spam).");
        case "senha_igual":
            return new ErroApi(400, "validacao", "Esta já é a sua senha atual. Entre com ela ou escolha outra.", "senha");
        case "senha_fraca":
            return new ErroApi(400, "validacao", "Senha fraca. Use pelo menos 8 caracteres, com letras e números.", "senha");
        case "identidade_existente":
            return new ErroApi(409, "identidade_existente", "Este e-mail já tem cadastro. Entre com a sua senha.");
        case "limite":
            return new ErroApi(429, "limite_tentativas", "Muitas tentativas. Espere alguns minutos e tente de novo.", undefined, { "Retry-After": "60" });
        case "token_invalido":
            return new ErroApi(401, "nao_autenticado", "Link vencido ou já usado. Peça um novo.");
        default:
            console.error("erro_supabase_auth", status, String(dados?.error_code ?? dados?.code ?? ""));
            return new ErroApi(502, "servico_autenticacao", "O serviço de login recusou o pedido. Tente de novo em instantes.");
    }
}

/** Identidade mínima que a API usa. */
function identidade(user) {
    const meta = user?.user_metadata ?? {};
    return {
        authId: user.id,
        email: String(user.email ?? "").toLowerCase(),
        nome: typeof meta.nome === "string" ? meta.nome : "",
        confirmado: !!(user.email_confirmed_at ?? user.confirmed_at),
        meta,
    };
}

/** Login com e-mail e senha. Devolve a identidade (e-mail confirmado é exigido pelo próprio Supabase). */
export async function entrarComSenha(email, senha) {
    const r = await chamar("/token?grant_type=password", { corpo: { email, password: senha } });
    if (!r.ok)
        throw erroDoAuth(r.status, r.dados);
    const id = identidade(r.dados.user);
    if (!id.confirmado)
        throw new ErroApi(403, "email_nao_confirmado", "Confirme o seu e-mail antes de entrar.");
    return id;
}

/** "Esqueci a senha": sempre responde igual, exista ou não o e-mail. */
export async function recuperarSenha(email, redirecionarPara) {
    const q = redirecionarPara ? `?redirect_to=${encodeURIComponent(redirecionarPara)}` : "";
    const r = await chamar(`/recover${q}`, { corpo: { email } });
    if (!r.ok) {
        const e = erroDoAuth(r.status, r.dados);
        if (e.status === 429)
            throw e;
        // Demais recusas não são mostradas (não revelam se o e-mail existe).
    }
}

/** Nova senha com o token de acesso que veio no link do e-mail de redefinição. */
export async function definirSenha(tokenAcesso, senha) {
    const r = await chamar("/user", { metodo: "PUT", token: tokenAcesso, corpo: { password: senha } });
    if (!r.ok)
        throw erroDoAuth(r.status, r.dados);
    return identidade(r.dados);
}

/** Cria identidade com e-mail já confirmado (o link do convite chegou nesse e-mail). Chave de serviço. */
export async function criarIdentidadeConfirmada(email, senha, dados) {
    const r = await chamar("/admin/users", { servico: true, corpo: { email, password: senha, email_confirm: true, user_metadata: dados } });
    if (!r.ok)
        throw erroDoAuth(r.status, r.dados);
    return identidade(r.dados);
}
