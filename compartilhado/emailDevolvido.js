// E-mail que não chega: domínio digitado errado (antes do envio) e aviso de devolução do provedor (depois).
// Puro: a consulta do domínio fica em servidor/dominioEmail.js.

/**
 * Erros de digitação de provedores conhecidos. Vários destes domínios existem, são de terceiros e recebem e-mail:
 * sem esta lista, o link do convite chegaria a um estranho. Só entram grafias que não são de um provedor real.
 */
const DOMINIOS_TROCADOS = {
    "gmial.com": "gmail.com", "gmai.com": "gmail.com", "gmal.com": "gmail.com", "gmil.com": "gmail.com", "gamil.com": "gmail.com", "gnail.com": "gmail.com", "gmaill.com": "gmail.com",
    "hotmial.com": "hotmail.com", "hotmai.com": "hotmail.com", "hotmal.com": "hotmail.com", "hotmil.com": "hotmail.com", "hotamil.com": "hotmail.com", "hormail.com": "hotmail.com",
    "outlok.com": "outlook.com", "outloo.com": "outlook.com", "outllok.com": "outlook.com", "yaho.com": "yahoo.com", "yahooo.com": "yahoo.com", "yaho.com.br": "yahoo.com.br",
};

/** O e-mail corrigido quando o domínio é um erro de digitação conhecido, ou null. */
export function sugestaoDeEmail(email) {
    const [local, dominio] = String(email).split("@");
    return Object.hasOwn(DOMINIOS_TROCADOS, dominio) ? `${local}@${DOMINIOS_TROCADOS[dominio]}` : null;
}

export const mensagemDaSugestao = (certo) => `Confira o e-mail: você quis dizer ${certo}?`;

/** Por que o convite não chegou, em palavras (convites_equipe.email_devolvido_motivo). */
export const MOTIVOS_DEVOLUCAO = {
    recusado: "O endereço não existe ou recusou a mensagem. Confira e convide de novo.",
    caixa_cheia: "A caixa de entrada está cheia. Fale com a pessoa por outro canal.",
    bloqueado: "O envio para este endereço está bloqueado, porque um e-mail anterior voltou ou foi marcado como spam. Use outro e-mail.",
};

/**
 * Motivo da devolução a partir do aviso do provedor, ou null quando não é devolução. O aviso temporário não conta,
 * a não ser o de caixa cheia: a resposta automática de férias também chega como temporária.
 */
export function motivoDaDevolucao(aviso) {
    if (aviso?.type === "email.suppressed")
        return "bloqueado";
    if (aviso?.type !== "email.bounced")
        return null;
    const { type, subType } = aviso.data?.bounce ?? {};
    if (type === "Transient")
        return subType === "MailboxFull" ? "caixa_cheia" : null;
    return "recusado";
}
