// Entrada de e-mail: configuração, token do chamado, assinatura do webhook e leitura do e-mail no provedor.
// O que fazer com a resposta recebida fica em rotas/email-entrada.js.
//
// EMAIL_ENTRADA_PROVEDOR:
//   "resend"    → webhook email.received do Resend; o texto e os anexos são lidos pela API dele (EMAIL_API_KEY).
//   "falso"     → testes: o texto, os cabeçalhos e os anexos vêm no próprio webhook. A assinatura continua exigida.
//   "desligado" → padrão: a rota responde 404 e os e-mails saem sem Reply-To.
// EMAIL_ENTRADA_DOMINIO: domínio que recebe as respostas. EMAIL_WEBHOOK_SEGREDO: segredo do webhook (whsec_...).
import crypto from "node:crypto";

const TOLERANCIA_MS = 5 * 60_000;

/** { provedor, dominio } ou null quando a entrada está desligada ou incompleta. */
export function entradaDeEmail() {
    const provedor = (process.env.EMAIL_ENTRADA_PROVEDOR || "desligado").toLowerCase();
    const dominio = (process.env.EMAIL_ENTRADA_DOMINIO || "").trim().toLowerCase();
    return ["resend", "falso"].includes(provedor) && dominio ? { provedor, dominio } : null;
}

/**
 * Token do endereço chamado+<token>@<domínio>: HMAC da conta e do chamado, em base32 minúsculo (o e-mail não
 * diferencia maiúsculas). 26 caracteres = 130 bits. Trocar o segredo invalida os endereços já enviados.
 */
export function tokenDoChamado(segredo, contaId, ticketId) {
    const h = crypto.createHmac("sha256", segredo).update(`email-chamado:${contaId}:${ticketId}`).digest();
    let bits = "";
    for (const b of h)
        bits += b.toString(2).padStart(8, "0");
    return Array.from({ length: 26 }, (_, i) => "abcdefghijklmnopqrstuvwxyz234567"[Number.parseInt(bits.slice(i * 5, i * 5 + 5), 2)]).join("");
}

/** Token deste chamado com o segredo do servidor, ou null se o segredo não estiver configurado. */
export function tokenDoServidor(contaId, ticketId) {
    const s = process.env.TICKETS_SESSAO_SEGREDO;
    return s && s.length >= 32 ? tokenDoChamado(s, contaId, ticketId) : null;
}

/** Assinatura do webhook (padrão Svix, usado pelo Resend): HMAC-SHA256 de "id.carimbo.corpo", em base64. */
export function assinaturaConfere({ segredo, id, carimbo, assinaturas, corpo, agora = Date.now() }) {
    if (!segredo || !id || !/^\d+$/.test(carimbo ?? "") || !assinaturas)
        return false;
    if (Math.abs(agora - Number(carimbo) * 1000) > TOLERANCIA_MS)
        return false;
    const chave = Buffer.from(segredo.replace(/^whsec_/, ""), "base64");
    if (!chave.length)
        return false;
    const certa = crypto.createHmac("sha256", chave).update(`${id}.${carimbo}.${corpo}`).digest();
    return assinaturas.split(" ").some((a) => {
        const [versao, valor] = a.split(",");
        const b = Buffer.from(valor ?? "", "base64");
        return versao === "v1" && b.length === certa.length && crypto.timingSafeEqual(b, certa);
    });
}

async function resend(caminho) {
    const r = await fetch(`https://api.resend.com/emails/receiving/${caminho}`, {
        headers: { Authorization: `Bearer ${process.env.EMAIL_API_KEY ?? ""}` }, signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok)
        throw new Error(`provedor respondeu ${r.status}`);
    return await r.json();
}

/** Texto, cabeçalhos e resultado do DMARC do e-mail. */
export async function lerEmail({ provedor }, dados) {
    const e = provedor === "falso" ? dados : await resend(encodeURIComponent(dados.email_id));
    return { text: e.text ?? null, html: e.html ?? null, headers: e.headers ?? {}, dmarc: String(e.authentication?.dmarc?.result ?? e.authentication?.dmarc ?? "").toLowerCase() };
}

/** Anexos do e-mail, sem baixar: { id, nome, tipo, tamanho, embutido, baixar() }. */
export async function listarAnexos({ provedor }, dados) {
    const lista = provedor === "falso" ? (dados.attachments ?? []) : dados.attachments?.length ? (await resend(`${encodeURIComponent(dados.email_id)}/attachments`)).data ?? [] : [];
    return lista.map((a) => ({
        id: String(a.id), nome: a.filename || "anexo", tipo: (a.content_type ?? "").split(";")[0].trim().toLowerCase(), tamanho: Number(a.size ?? 0),
        embutido: a.content_disposition === "inline" && !!a.content_id,
        async baixar() {
            if (provedor === "falso")
                return Buffer.from(a.conteudo_base64 ?? "", "base64");
            const r = await fetch(a.download_url, { signal: AbortSignal.timeout(60_000) });
            if (!r.ok)
                throw new Error(`provedor respondeu ${r.status}`);
            return Buffer.from(await r.arrayBuffer());
        },
    }));
}
