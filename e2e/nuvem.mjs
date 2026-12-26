// O que o sistema usa de fora, imitado na memória: a caixa de entrada (Mailpit), o login e os arquivos do Supabase.
import crypto from "node:crypto";
import http from "node:http";

const lerCorpo = async (req) => { const partes = []; for await (const p of req) partes.push(p); return Buffer.concat(partes); };

/** `aoCriarLogin(id, email)`: grava a pessoa em auth.users, que o banco consulta para saber se o e-mail já tem login. */
export function abrirNuvem({ porta, aoCriarLogin, aoApagarLogin }) {
  let caixa = [], falhar = 0;
  const logins = new Map(); // e-mail → { id, senha, nome }
  const recuperacao = new Map(); // token do link → e-mail
  const arquivos = new Map(); // "bucket/caminho" → { tipo, dados }
  const usuario = (email) => ({ id: logins.get(email).id, email, email_confirmed_at: "2026-01-01T00:00:00Z", user_metadata: logins.get(email).meta });

  http.createServer(async (req, res) => {
    const bruto = await lerCorpo(req);
    const url = new URL(req.url, "http://x");
    const caminho = decodeURIComponent(url.pathname);
    const corpo = () => JSON.parse(bruto.toString() || "{}");
    const json = (dados, status = 200) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(dados));

    // Caixa de entrada: /api/v1/send é o pedido que o Mailpit recebe (servidor/rotas/emails.js).
    if (caminho === "/api/v1/send") {
      if (falhar > 0) { falhar--; return json({ erro: "fora do ar" }, 503); }
      caixa.push(corpo());
      return json({ ID: String(caixa.length) });
    }
    if (caminho === "/caixa") return json(caixa);
    if (caminho === "/esvaziar") { caixa = []; return json({}); }
    if (caminho === "/falhar") { falhar = corpo().vezes; return json({}); }

    // Login (servidor/supabaseAuth.js).
    if (caminho === "/auth/v1/token") {
      const { email, password } = corpo();
      const e = email.toLowerCase();
      return logins.get(e)?.senha === password ? json({ user: usuario(e) }) : json({ error_code: "invalid_credentials", msg: "Invalid login credentials" }, 400);
    }
    if (caminho === "/auth/v1/admin/users" && req.method === "POST") {
      const { email, password, user_metadata } = corpo();
      const e = email.toLowerCase();
      if (logins.has(e)) return json({ error_code: "email_exists", msg: "already registered" }, 422);
      logins.set(e, { id: crypto.randomUUID(), senha: password, meta: user_metadata ?? {} });
      await aoCriarLogin(logins.get(e).id, e);
      return json(usuario(e));
    }
    if (caminho.startsWith("/auth/v1/admin/users/") && req.method === "DELETE") {
      const id = caminho.split("/").pop();
      for (const [e, l] of logins) if (l.id === id) logins.delete(e);
      await aoApagarLogin(id);
      return json({});
    }
    if (caminho === "/auth/v1/recover") { // o Supabase manda este e-mail sozinho
      const { email } = corpo();
      if (logins.has(email.toLowerCase())) {
        const token = crypto.randomUUID();
        recuperacao.set(token, email.toLowerCase());
        const link = `${url.searchParams.get("redirect_to")}#access_token=${token}&type=recovery`;
        caixa.push({ To: [{ Email: email }], Subject: "Redefinir a senha", Text: `Redefinir a senha\n${link}`, HTML: "" });
      }
      return json({});
    }
    if (caminho === "/auth/v1/user" && req.method === "PUT") {
      const email = recuperacao.get((req.headers.authorization ?? "").replace("Bearer ", ""));
      if (!email) return json({ error_code: "bad_jwt", msg: "invalid token" }, 401);
      const { password } = corpo();
      if (logins.get(email).senha === password) return json({ error_code: "same_password", msg: "same" }, 422);
      logins.get(email).senha = password;
      return json(usuario(email));
    }

    // Arquivos (servidor/rotas/anexos.js).
    if (caminho.startsWith("/storage/v1/object/sign/")) {
      const chave = caminho.slice("/storage/v1/object/sign/".length);
      if (req.method === "POST") return json({ signedURL: `/object/sign/${encodeURI(chave)}?token=x` });
      const a = arquivos.get(chave);
      if (!a) return json({ message: "not found" }, 404);
      return res.writeHead(200, { "Content-Type": a.tipo, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(url.searchParams.get("download") ?? "arquivo")}` }).end(a.dados);
    }
    if (caminho.startsWith("/storage/v1/object/")) {
      const chave = caminho.slice("/storage/v1/object/".length);
      if (req.method === "DELETE") { for (const p of corpo().prefixes) arquivos.delete(`${chave}/${p}`); return json([]); }
      if (req.method === "POST") { arquivos.set(chave, { tipo: req.headers["content-type"], dados: bruto }); return json({ Key: chave }); }
      const a = arquivos.get(chave);
      return a ? res.writeHead(200, { "Content-Type": a.tipo }).end(a.dados) : json({ message: "not found" }, 404);
    }
    json({}, 404);
  }).listen(porta, "127.0.0.1");
}
