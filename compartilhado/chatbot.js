
/** Executa blocos a partir de `passo` até precisar de uma resposta do cliente. */
export function executarBot(bot, passo, dizer, 
/** Artigos do FAQ que este cliente pode ver (quem chama já filtra por produto). */
artigos = []) {
    let atual = passo;
    for (let guarda = 0; atual && guarda < 30; guarda++) {
        const b = bot.blocos.find((x) => x.id === atual);
        if (!b)
            break;
        switch (b.tipo) {
            case "mensagem":
                dizer(b.texto);
                atual = b.proximo;
                break;
            case "artigo": {
                const a = artigos.find((x) => x.id === b.artigo_id);
                dizer(a ? `${b.texto}\n\n📄 ${a.titulo}\n${a.resposta}${a.url ? `\n${a.url}` : ""}` : b.texto);
                atual = b.proximo;
                break;
            }
            case "menu":
                dizer(b.texto, b.opcoes.map((o, i) => ({ id: String(i), rotulo: o.rotulo })));
                return { aguardando: b.id, acao: null };
            case "pergunta":
                dizer(b.texto);
                return { aguardando: b.id, acao: null };
            case "transferir":
                dizer(b.texto);
                return { aguardando: null, acao: { tipo: "transferir", fila_id: b.fila_id } };
            case "abrir_chamado":
                dizer(b.texto);
                return { aguardando: null, acao: { tipo: "abrir_chamado", categoria_id: b.categoria_id } };
            case "encerrar":
                dizer(b.texto);
                return { aguardando: null, acao: { tipo: "encerrar" } };
        }
    }
    return { aguardando: null, acao: null };
}

/** Próximo bloco depois da resposta do cliente ao bloco `passo` (menu repete se a opção não existir). */
export function proximoBloco(bot, passo, texto, opcao) {
    const b = bot.blocos.find((x) => x.id === passo);
    if (!b)
        return { proximo: null };
    if (b.tipo === "menu") {
        const t = texto.toLowerCase().trim();
        const idx = opcao !== undefined ? Number(opcao) : b.opcoes.findIndex((o, i) => o.rotulo.toLowerCase() === t || String(i + 1) === t);
        return { proximo: b.opcoes[idx]?.proximo ?? passo };
    }
    if (b.tipo === "pergunta")
        return { proximo: b.proximo, variavel: [b.variavel, texto] };
    return { proximo: null };
}

/** Rótulo da opção escolhida num menu (para registrar o que o cliente "disse"). */
export function rotuloDaOpcao(bot, passo, opcao) {
    if (!passo || opcao === undefined)
        return undefined;
    const b = bot.blocos.find((x) => x.id === passo);
    return b?.tipo === "menu" ? b.opcoes[Number(opcao)]?.rotulo : undefined;
}

const TIPOS = ["mensagem", "menu", "pergunta", "artigo", "transferir", "abrir_chamado", "encerrar"];

/** Valida a estrutura de um chatbot. Devolve a mensagem do primeiro problema, ou null. */
export function validarChatbot(inicio, blocos) {
    if (!Array.isArray(blocos) || blocos.length === 0)
        return "O chatbot precisa de pelo menos um bloco.";
    if (blocos.length > 200)
        return "O chatbot pode ter no máximo 200 blocos.";
    const ids = new Set();
    for (const b of blocos) {
        if (!b || typeof b !== "object")
            return "Bloco inválido.";
        if (typeof b.id !== "string" || !b.id || b.id.length > 40)
            return "Todo bloco precisa de um id (até 40 caracteres).";
        if (ids.has(b.id))
            return `Id de bloco repetido: ${b.id}.`;
        ids.add(b.id);
        if (!TIPOS.includes(b.tipo))
            return `Tipo de bloco desconhecido: ${String(b.tipo)}.`;
        if (typeof b.texto !== "string" || b.texto.length > 2000)
            return `O bloco ${b.id} precisa de um texto (até 2000 caracteres).`;
        if (b.tipo === "menu" && (!Array.isArray(b.opcoes) || b.opcoes.length === 0 || b.opcoes.length > 12))
            return `O menu ${b.id} precisa de 1 a 12 opções.`;
        if (b.tipo === "pergunta" && (typeof b.variavel !== "string" || !/^[a-z_][a-z0-9_]{0,39}$/.test(b.variavel)))
            return `A pergunta ${b.id} precisa de uma variável (letras minúsculas, números e _).`;
    }
    if (typeof inicio !== "string" || !ids.has(inicio))
        return "O bloco inicial não existe.";
    const destinos = blocos.flatMap((b) => b.tipo === "menu" ? b.opcoes.map((o) => o?.proximo) : "proximo" in b ? [b.proximo] : []);
    for (const d of destinos)
        if (d !== null && d !== undefined && (typeof d !== "string" || !ids.has(d)))
            return `Ligação para um bloco que não existe: ${String(d)}.`;
    for (const b of blocos) {
        if (b.tipo === "menu" && b.opcoes.some((o) => typeof o?.rotulo !== "string" || !o.rotulo))
            return `Toda opção do menu ${b.id} precisa de um rótulo.`;
    }
    return null;
}

