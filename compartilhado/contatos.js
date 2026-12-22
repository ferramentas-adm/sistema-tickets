// Regras e textos de Contatos usados pela API, pelas telas e pela demonstração. Sem banco e sem rede.
// Desenho: docs/designs/contatos-atendimento.md.

export const PRIORIDADES_CONTATO = ["urgente", "alta", "normal", "baixa"];
/** Tamanho mínimo do briefing do cliente e da mensagem de um contato aberto pelo time. */
export const MIN_BRIEFING = 10;

/**
 * Quem cuida do cliente é a PM dele. Ela e o Operador respondem e transferem; transferir é o que libera a resposta
 * de outra pessoa (pedido do usuário em 18/12/2026).
 */
export const SO_A_PM = "Só a PM do cliente ou o Operador transfere este atendimento.";
export const SO_LIBERADO = "A resposta é liberada quando a PM do cliente ou o Operador transferir o atendimento para você.";

/** Por que esta pessoa do time não responde este contato. */
export function motivoDoBloqueio({ respondeContatos, temResponsavel }) {
    if (!respondeContatos)
        return "Seu cargo não responde contatos.";
    return temResponsavel ? SO_LIBERADO : "Este cliente ainda não tem PM: o Operador responde ou põe uma na carteira dele.";
}

/** "Felipe Silva" vira "Felipe S.": é assim que as pessoas aparecem nos avisos da conversa. O que vem entre parênteses não conta. */
export function nomeCurto(nome) {
    const partes = (nome ?? "").replace(/\([^)]*\)?/g, " ").trim().split(/\s+/).filter(Boolean);
    return partes.length > 1 ? `${partes[0]} ${partes.at(-1)[0].toUpperCase()}.` : partes[0] ?? "";
}

/** Texto do aviso no meio da conversa. `quem`, `de` e `para` são nomes completos. */
export function textoDoAviso(evento, { quem, de, para } = {}) {
    switch (evento) {
        case "entrou": return `${nomeCurto(para)} entrou na conversa`;
        case "transferiu": return `${nomeCurto(quem) || "A PM"} transferiu o atendimento de ${nomeCurto(de)} para ${nomeCurto(para)}`;
        case "resolvido": return "Atendimento encerrado";
        case "reaberto": return "Atendimento reaberto";
        default: return "";
    }
}
