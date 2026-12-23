// Confere, antes de mandar um convite, se o domínio do e-mail existe e recebe mensagens. Só o domínio sai daqui
// (nunca o endereço), pelo DNS sobre HTTPS do Cloudflare. Não diz se a caixa existe: isso vem depois, no aviso de
// devolução (rotas/email-entrada.js). Consulta fora do ar ou sem resposta clara não impede o convite.
import { emailDeTeste } from "../compartilhado/email.js";
import { mensagemDaSugestao, sugestaoDeEmail } from "../compartilhado/emailDevolvido.js";
import { invalido } from "../compartilhado/http.js";

const TEMPO_MS = 3000;
const NAO_EXISTE = 3; // NXDOMAIN
const TIPOS = { A: 1, MX: 15, AAAA: 28 };

async function consultar(dominio, tipo, buscar) {
    const r = await buscar(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(dominio)}&type=${tipo}`, {
        headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(TEMPO_MS),
    });
    if (!r.ok)
        throw new Error(`dns respondeu ${r.status}`);
    const { Status, Answer = [] } = await r.json();
    if (Status !== 0 && Status !== NAO_EXISTE)
        throw new Error(`dns com status ${Status}`);
    return { existe: Status === 0, dados: Answer.filter((a) => a.type === TIPOS[tipo]).map((a) => a.data) };
}

/** "ok", "nao_existe", "nao_recebe" ou "sem_resposta" (não deu para saber). */
export async function situacaoDoDominio(dominio, buscar = fetch) {
    try {
        const mx = await consultar(dominio, "MX", buscar);
        if (!mx.existe)
            return "nao_existe";
        // "0 ." é o jeito padrão de um domínio dizer que não recebe e-mail (RFC 7505).
        if (mx.dados.length)
            return mx.dados.every((d) => /^\d+\s+\.$/.test(d)) ? "nao_recebe" : "ok";
        // Sem MX, a entrega vai para o endereço do próprio domínio (RFC 5321).
        const enderecos = await Promise.all([consultar(dominio, "A", buscar), consultar(dominio, "AAAA", buscar)]);
        return enderecos.some((e) => e.dados.length) ? "ok" : "nao_recebe";
    }
    catch (erro) {
        console.warn("dominio_email_sem_resposta", erro instanceof Error ? erro.message : String(erro));
        return "sem_resposta";
    }
}

/** 400 no campo quando o domínio está errado. A consulta só roda com o provedor real e fora dos endereços de teste. */
export async function exigirDominioDeEmail(email, campo = "email", buscar = fetch) {
    const certo = sugestaoDeEmail(email);
    if (certo)
        throw invalido(campo, mensagemDaSugestao(certo));
    if ((process.env.EMAIL_PROVEDOR || "").toLowerCase() !== "resend" || emailDeTeste(email))
        return;
    const dominio = email.split("@")[1];
    const situacao = await situacaoDoDominio(dominio, buscar);
    if (situacao === "nao_existe")
        throw invalido(campo, `O domínio ${dominio} não existe. Confira o e-mail.`);
    if (situacao === "nao_recebe")
        throw invalido(campo, `O domínio ${dominio} não recebe e-mails. Confira o e-mail.`);
}
