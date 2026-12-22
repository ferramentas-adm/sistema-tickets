// Túnel temporário para receber e-mail com a API rodando no computador (docs/como-rodar.md, "Resposta por e-mail").
// Publica SÓ POST /api/v1/webhooks/email: o resto da API não fica acessível pela internet.
// Uso: node scripts/tunel-email.mjs (com a API no ar). O endereço muda a cada vez; Ctrl+C fecha o túnel.
// cloudflared: em %LOCALAPPDATA%\cloudflared, no PATH ou em CLOUDFLARED.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import http from "node:http";
import path from "node:path";

const ROTA = "/api/v1/webhooks/email";
const API = { host: "localhost", port: Number(process.env.PORT || 3000) };
const LIMITE = 1024 * 1024; // o webhook traz só os metadados do e-mail

const instalado = path.join(process.env.LOCALAPPDATA ?? "", "cloudflared", "cloudflared.exe");
const programa = process.env.CLOUDFLARED || (existsSync(instalado) ? instalado : "cloudflared");

const responder = (res, status) => { if (!res.headersSent) res.writeHead(status, { "Content-Type": "application/json" }); res.end("{}"); };

const filtro = http.createServer((req, res) => {
    if (req.method !== "POST" || req.url !== ROTA)
        return responder(res, 404);
    const partes = [];
    let tamanho = 0;
    req.on("data", (p) => { tamanho += p.length; if (tamanho > LIMITE) { responder(res, 413); req.destroy(); } else partes.push(p); });
    req.on("end", () => {
        // O corpo vai byte a byte: a assinatura do webhook é conferida sobre ele.
        const corpo = Buffer.concat(partes);
        const headers = { "content-type": req.headers["content-type"] ?? "application/json", "content-length": corpo.length };
        for (const [nome, valor] of Object.entries(req.headers))
            if (/^(svix|webhook)-/.test(nome))
                headers[nome] = valor;
        const ida = http.request({ ...API, method: "POST", path: ROTA, headers }, (volta) => {
            console.log(`${new Date().toLocaleTimeString("pt-BR")} webhook: a API respondeu ${volta.statusCode}`);
            res.writeHead(volta.statusCode, { "Content-Type": volta.headers["content-type"] ?? "application/json" });
            volta.pipe(res);
        });
        // 502 faz o provedor tentar de novo mais tarde.
        ida.on("error", () => { console.log("webhook: a API não respondeu. Ela está no ar?"); responder(res, 502); });
        ida.end(corpo);
    });
});

filtro.listen(0, "127.0.0.1", () => {
    const tunel = spawn(programa, ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${filtro.address().port}`], { stdio: ["ignore", "ignore", "pipe"] });
    let mostrado = false;
    tunel.stderr.on("data", (d) => {
        const url = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(String(d))?.[0];
        if (url && !mostrado) { mostrado = true; console.log(`Túnel aberto. Endereço do webhook:\n${url}${ROTA}`); }
    });
    tunel.on("error", () => { console.error("cloudflared não encontrado. Baixe em https://github.com/cloudflare/cloudflared/releases"); process.exit(1); });
    tunel.on("exit", (c) => process.exit(c ?? 0));
    for (const s of ["SIGINT", "SIGTERM"])
        process.on(s, () => { tunel.kill(); process.exit(0); });
});
