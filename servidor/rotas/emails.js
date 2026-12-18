// Envio de e-mails da fila tickets.email_envios (escopo, seção 10).
// POST /interno/emails — chamada só pelo pg_cron (tickets.disparar_envio_emails), com o
// cabeçalho X-Tickets-Cron = TICKETS_CRON_SEGREDO.
//
// Provedor (EMAIL_PROVEDOR) — serviço de e-mail ainda [A DEFINIR]:
//   "resend"    → API do Resend (EMAIL_API_KEY, EMAIL_REMETENTE). Sugestão do escopo.
//   "mailpit"   → servidor de teste local do Supabase (http://127.0.0.1:44324 para ver os e-mails).
//   "desligado" → padrão: não envia; os e-mails ficam na fila até um provedor ser configurado.
import { ErroApi } from "../../compartilhado/http.js";
import { semConta } from "../db.js";
import { entradaDeEmail, tokenDoServidor } from "../emailEntrada.js";

function igualSeguro(a, b) {
    const x = new TextEncoder().encode(a);
    const y = new TextEncoder().encode(b);
    if (x.length !== y.length)
        return false;
    let diferenca = 0;
    for (let i = 0; i < x.length; i++)
        diferenca |= x[i] ^ y[i];
    return diferenca === 0;
}

/**
 * Cabeçalhos da conversa e endereço de resposta. Todos os e-mails do mesmo chamado para a mesma pessoa apontam
 * para o primeiro (References), e só o cliente tem endereço de resposta, quando a entrada de e-mail está ligada.
 */
export function cabecalhosDoEmail(e, remetente) {
    const entrada = entradaDeEmail();
    const dominio = entrada?.dominio ?? remetente.split("@").pop();
    // Avisa o programa de quem recebe que é um e-mail automático: ninguém responde "estou de férias" a ele.
    const headers = { "Auto-Submitted": "auto-generated" };
    if (e.id)
        headers["Message-ID"] = `<${e.id}@${dominio}>`;
    if (e.conversa_id && e.conversa_id !== e.id)
        headers["In-Reply-To"] = headers.References = `<${e.conversa_id}@${dominio}>`;
    const token = entrada && e.para_cliente && e.ticket_id ? tokenDoServidor(e.conta_id, e.ticket_id) : null;
    return { headers, token, responderPara: token ? `chamado+${token}@${dominio}` : null };
}

async function enviar(provedor, e) {
    const remetente = process.env.EMAIL_REMETENTE || "suporte@exemplo.com";
    const { headers, token, responderPara } = cabecalhosDoEmail(e, remetente);
    if (token)
        await semConta((tx) => tx `select tickets.definir_email_token(${e.ticket_id}, ${token})`);
    const corpo = responderPara ? `${e.corpo}\n\nPara responder, basta responder a este e-mail.` : e.corpo;
    let resp;
    if (provedor === "resend") {
        const chave = process.env.EMAIL_API_KEY;
        if (!chave)
            throw new Error("EMAIL_API_KEY não definida");
        resp = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
            body: JSON.stringify({ from: `${e.remetente_nome} <${remetente}>`, to: [e.para], subject: e.assunto, text: corpo, ...(e.html ? { html: e.html } : {}), headers, ...(responderPara ? { reply_to: responderPara } : {}) }),
        });
    }
    else if (provedor === "mailpit") {
        const base = process.env.EMAIL_MAILPIT_URL || "http://inbucket:8025";
        resp = await fetch(`${base}/api/v1/send`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                From: { Email: remetente, Name: e.remetente_nome }, To: [{ Email: e.para }], Subject: e.assunto, Text: corpo, ...(e.html ? { HTML: e.html } : {}),
                Headers: headers, ...(responderPara ? { ReplyTo: [{ Email: responderPara }] } : {}),
            }),
        });
    }
    else {
        throw new Error(`provedor de e-mail desconhecido: ${provedor}`);
    }
    if (!resp.ok)
        throw new Error(`provedor respondeu ${resp.status}`);
}

/**
 * Envia um e-mail na hora, fora da fila (ex.: convite de equipe, que ainda não tem usuário no banco).
 * Devolve false se o provedor estiver desligado ou o envio falhar: quem chama mostra o link para copiar.
 */
export async function enviarAgora(e) {
    const provedor = (process.env.EMAIL_PROVEDOR || "desligado").toLowerCase();
    if (provedor === "desligado")
        return false;
    try {
        await enviar(provedor, e);
        return true;
    }
    catch (erro) {
        console.error("erro_envio_email", erro instanceof Error ? erro.message : String(erro));
        return false;
    }
}

export async function processarEmails(req) {
    const segredo = process.env.TICKETS_CRON_SEGREDO;
    const recebido = req.headers.get("x-tickets-cron") ?? "";
    if (!segredo || segredo.length < 32 || !igualSeguro(recebido, segredo)) {
        throw new ErroApi(401, "nao_autenticado", "Rota interna.");
    }
    return processarFilaEmails();
}

/** Envia um lote da fila (até 50). Chamado pela rota interna ou pelo agendador do Node (main.js). */
export async function processarFilaEmails() {
    const provedor = (process.env.EMAIL_PROVEDOR || "desligado").toLowerCase();
    if (provedor === "desligado")
        return { enviados: 0, falhas: 0, provedor };

    const emails = await semConta((tx) => tx `
    select id, conta_id, ticket_id, conversa_id, para_cliente, para, remetente_nome, assunto, corpo from tickets.reservar_emails(50)`);

    let enviados = 0;
    let falhas = 0;
    for (const e of emails) {
        try {
            await enviar(provedor, e);
            await semConta((tx) => tx `select tickets.registrar_envio_email(${e.id}, true)`);
            enviados++;
        }
        catch (erro) {
            // Registra só a mensagem do erro (sem destinatário nem conteúdo).
            const mensagem = erro instanceof Error ? erro.message : String(erro);
            await semConta((tx) => tx `select tickets.registrar_envio_email(${e.id}, false, ${mensagem})`);
            console.error("erro_envio_email", e.id, mensagem);
            falhas++;
        }
    }
    return { enviados, falhas, provedor };
}

