// Resposta por e-mail: o que é texto novo do cliente, o que é citação, e o que é resposta automática.
// Funções puras; a assinatura do webhook e o token do chamado ficam em servidor/emailEntrada.js.

const ENTIDADES = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'",
    aacute: "á", agrave: "à", acirc: "â", atilde: "ã", eacute: "é", ecirc: "ê", iacute: "í", oacute: "ó", ocirc: "ô", otilde: "õ", uacute: "ú", ccedil: "ç",
    Aacute: "Á", Agrave: "À", Acirc: "Â", Atilde: "Ã", Eacute: "É", Ecirc: "Ê", Iacute: "Í", Oacute: "Ó", Ocirc: "Ô", Otilde: "Õ", Uacute: "Ú", Ccedil: "Ç" };

// Onde começa a mensagem citada (ou a assinatura) no HTML do Gmail, do Outlook e do Apple Mail.
const CITACAO_HTML = /<blockquote\b|<[a-z]+\b[^>]*(?:class="[^"]*\bgmail_(?:quote|signature)\b|id="(?:divRplyFwdMsg|appendonsend|Signature)")/i;

function textoDoHtml(html) {
    const corte = html.search(CITACAO_HTML);
    return (corte >= 0 ? html.slice(0, corte) : html)
        .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1\s*>/gi, "")
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/\s*\n\s*/g, " ")
        .replace(/<br\b[^>]*>/gi, "\n")
        .replace(/<\/(p|div|tr|li|h[1-6])\s*>/gi, "\n")
        .replace(/<[^>]*>/g, "")
        .replace(/&#(x[0-9a-f]+|\d+);/gi, (m, n) => {
            const codigo = /^x/i.test(n) ? Number.parseInt(n.slice(1), 16) : Number(n);
            return codigo > 0 && codigo <= 0x10ffff ? String.fromCodePoint(codigo) : m;
        })
        .replace(/&([a-z]+);/gi, (m, n) => ENTIDADES[n] ?? m);
}

// "Em <data>, Fulano <x@y> escreveu:" e "On <date>, Someone wrote:", em até 3 linhas. Precisa ter número
// (a data), para não cortar uma frase comum como "Em reunião, a Ana escreveu:".
const CABECALHO_CITACAO = /^(?:Em|On)\b(?=[^\n]*\d)[^\n]*(?:\n[^\n]+){0,2}?(?:escreveu|wrote):[ \t]*$/m;
// Daqui para baixo é tudo mensagem anterior (Outlook) ou assinatura ("--" sozinho na linha).
const CORTES = [
    /^--[ \t]*$/m,
    /^_{20,}[ \t]*$/m,
    /^-{2,}\s*(?:Mensagem original|Original Message)\s*-{2,}[ \t]*$/im,
    /^\*?(?:De|From):\*? [^\n]+\n\*?(?:Enviado|Enviada em|Data|Sent|Date):\*? [^\n]+$/m,
];
const ASSINATURA_CELULAR = /^(?:Enviado do meu|Enviado do Outlook|Enviado via|Sent from my|Get Outlook for|Obter o Outlook para)\b.*$/gim;

/** Só o que a pessoa escreveu agora, sem a conversa anterior e sem a assinatura. Vazio = nada novo. */
export function textoDaResposta({ text, html }) {
    let t = (text?.trim() ? text : html ? textoDoHtml(html) : "").replace(/\r\n?/g, "\n").replace(/ /g, " ");
    for (const regex of CORTES) {
        const i = t.search(regex);
        if (i >= 0)
            t = t.slice(0, i);
    }
    const c = CABECALHO_CITACAO.exec(t);
    if (c) {
        const depois = t.slice(c.index + c[0].length);
        // Com ">" a citação está marcada linha a linha, e o que sobra é resposta escrita no meio dela.
        t = t.slice(0, c.index) + (/^\s*>/.test(depois) ? depois : "");
    }
    return t.split("\n").filter((l) => !/^\s*>/.test(l)).join("\n")
        .replace(ASSINATURA_CELULAR, "")
        .replace(/[ \t]+$/gm, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

/** Por que o e-mail é automático (férias, robô, lista), ou null. Aceita { nome: valor } e [{ name, value }]. */
export function motivoAutomatico(cabecalhos) {
    const pares = Array.isArray(cabecalhos) ? cabecalhos.map((h) => [h.name, h.value]) : Object.entries(cabecalhos ?? {});
    for (const [nome, valor] of pares) {
        const n = String(nome).toLowerCase();
        const v = String(valor ?? "").trim().toLowerCase();
        if ((n === "auto-submitted" && v !== "no") || n === "x-autoreply" || n === "x-autorespond"
            || (n === "precedence" && ["bulk", "junk", "list", "auto_reply"].includes(v)))
            return `${nome}: ${valor}`;
    }
    return null;
}

/** Endereço de "Nome <x@y>" ou "x@y", em minúsculas. */
export function enderecoDe(valor) {
    const v = String(valor ?? "");
    const m = /<([^<>\s]+@[^<>\s]+)>\s*$/.exec(v) ?? /^\s*([^<>\s]+@[^<>\s]+)\s*$/.exec(v);
    return m ? m[1].toLowerCase() : null;
}

/** Token de chamado+<token>@<domínio de entrada> no primeiro destinatário que tiver um. */
export function tokenDosEnderecos(destinatarios, dominio) {
    for (const d of destinatarios) {
        const [local, dom] = (enderecoDe(d) ?? "").split("@");
        const m = /^chamado\+([a-z0-9]+)$/.exec(local);
        if (m && dom === dominio.toLowerCase())
            return m[1];
    }
    return null;
}

/** Motivos de recusa e de descarte, em palavras, para o painel do Operador. */
export const MOTIVOS_EMAIL = {
    remetente_desconhecido: "Quem escreveu não é cliente ativo da empresa deste chamado.",
    remetente_nao_confirmado: "O servidor de e-mail não confirmou que o remetente é verdadeiro.",
    remetente_do_sistema: "O e-mail saiu do próprio sistema.",
    resposta_automatica: "É uma resposta automática, como um aviso de férias.",
    sem_texto: "Não havia texto novo, só a conversa anterior ou a assinatura.",
    limite_remetente: "Foram mais de 20 e-mails da mesma pessoa em 10 minutos.",
    chamado_fechado: "O chamado já estava encerrado. A pessoa recebeu o link para abrir outro.",
    repetido: "É a cópia de um e-mail já tratado.",
};
