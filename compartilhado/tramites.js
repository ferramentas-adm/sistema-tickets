// Linha do tempo dos trâmites do chamado: a abertura, as mensagens (trâmites), as mensagens do sistema e,
// só para a equipe, os eventos importantes (responsável, nível, status, prioridade, reabertura e a abertura por e-mail). O cliente vê no máximo as
// mudanças de situação (historico_status), se a conta deixa.
// Função pura: a tela (web/src/componentes/conversa.jsx) só desenha o que sai daqui.
// A nota interna nunca entra na visão do cliente.

const EVENTOS_NA_LINHA = new Set(["responsavel", "nivel", "status", "prioridade", "reaberto", "criado"]);

/**
 * Itens da linha do tempo, já na ordem pedida.
 * @param ticket chamado como GET /tickets/:id devolve (mensagens e eventos).
 * @param opcoes.visaoCliente sem nota interna e sem eventos internos.
 * @param opcoes.ordem "recente" (padrão: mais recente primeiro, abertura por último) ou "antigo".
 * @param opcoes.nomeDe id → nome da pessoa da equipe (ou null).
 * @param opcoes.textos { nivel: (n) => texto, status: { status: texto }, prioridade: { prioridade: texto } }.
 * @param opcoes.rotuloCampo chave do campo extra → rótulo legível.
 */
export function linhaDoTempo(ticket, { visaoCliente, ordem = "recente", nomeDe = () => null, textos = {}, rotuloCampo } = {}) {
    const rotulo = rotuloCampo ?? ((k) => k.replaceAll("_", " "));
    const cliente = ticket.aberto_por ? `${ticket.aberto_por.nome} (${ticket.empresa_cliente.nome})` : ticket.empresa_cliente.nome;
    const campos = [{ rotulo: "Assunto", valor: ticket.assunto }];
    if (ticket.categoria)
        campos.push({ rotulo: "Categoria", valor: ticket.categoria.nome });
    for (const [chave, valor] of Object.entries(ticket.campos_extras ?? {})) {
        if (valor !== "" && valor !== null && valor !== undefined)
            campos.push({ rotulo: rotulo(chave), valor: String(valor) });
    }
    // Quem abriu: a pessoa cliente (a API não diz o perfil; um perfil de equipe, se vier, conta como equipe).
    const autorAbertura = ticket.aberto_por
        ? { nome: ticket.aberto_por.nome, cliente: !ticket.aberto_por.perfil || ticket.aberto_por.perfil === "cliente" }
        : { nome: "Sistema", cliente: false };

    const itens = [{ tipo: "abertura", id: "abertura", quando: ticket.criado_em, autor: autorAbertura, campos, texto: ticket.descricao, peso: 0 }];
    for (const m of ticket.mensagens ?? []) {
        if (m.tipo === "nota_interna" && visaoCliente)
            continue;
        if (m.tipo === "sistema") {
            itens.push({ tipo: "evento", id: m.id, quando: m.criado_em, texto: m.corpo, peso: 2 });
            continue;
        }
        const doCliente = m.autor_perfil === "cliente";
        itens.push({
            tipo: "tramite", id: m.id, quando: m.criado_em, autor: { nome: m.autor_nome ?? "Sistema", cliente: doCliente },
            interna: m.tipo === "nota_interna", para: doCliente ? "Equipe" : cliente, texto: m.corpo, mascarado: !!m.corpo_mascarado, mensagem: m, peso: 2,
        });
    }
    const situacao = (x) => textos.status?.[x] ?? x;
    for (const e of (visaoCliente && ticket.historico_status) || [])
        itens.push({ tipo: "evento", id: `st-${e.id}`, quando: e.criado_em, texto: `Situação: ${situacao(e.de)} → ${situacao(e.para)}`, peso: 1 });
    if (!visaoCliente) {
        for (const e of ticket.eventos ?? []) {
            const texto = EVENTOS_NA_LINHA.has(e.tipo) ? textoDoEvento(e, nomeDe, textos) : null;
            if (texto)
                itens.push({ tipo: "evento", id: `ev-${e.id}`, quando: e.criado_em, texto, peso: 1 });
        }
    }
    // Em ordem de tempo; no mesmo instante, a abertura, depois o evento (ex.: designação) e então a mensagem.
    itens.sort((a, b) => Date.parse(a.quando) - Date.parse(b.quando) || a.peso - b.peso);
    const saida = itens.map(({ peso, ...item }) => item);
    return ordem === "antigo" ? saida : saida.reverse();
}

/** Abertura e trâmites (eventos não contam). */
export const contarTramites = (itens) => itens.filter((i) => i.tipo !== "evento").length;

function textoDoEvento(e, nomeDe, textos) {
    const status = (s) => textos.status?.[s] ?? s;
    const nivel = (n) => textos.nivel?.(n) ?? n;
    const pessoa = (id) => (id ? nomeDe(id) ?? "outra pessoa" : "ninguém");
    switch (e.tipo) {
        case "responsavel": return `Responsável: ${pessoa(e.de)} → ${pessoa(e.para)}`;
        case "nivel": return `Nível: ${nivel(e.de)} → ${nivel(e.para)}`;
        case "status": return `Status: ${status(e.de)} → ${status(e.para)}`;
        case "prioridade": return textoDaPrioridade(e, textos);
        // Só a abertura por e-mail vira linha ("Criado por e-mail enviado para ..."); as outras já estão no trâmite da abertura.
        case "criado": return e.dados?.origem === "email" && e.dados.motivo ? e.dados.motivo : null;
        case "reaberto": return "Chamado reaberto";
        default: return null;
    }
}

/** "Prioridade mudou de Urgente para Crítica: cliente top no Helum. Mudança automática." */
function textoDaPrioridade(e, textos) {
    const nome = (p) => textos.prioridade?.[p] ?? p;
    const motivo = typeof e.dados?.motivo === "string" && e.dados.motivo ? `: ${e.dados.motivo[0].toLowerCase()}${e.dados.motivo.slice(1)}` : "";
    return `Prioridade mudou de ${nome(e.de)} para ${nome(e.para)}${motivo}.${e.dados?.automatico ? " Mudança automática." : ""}`;
}

/** Iniciais do avatar: primeira e última palavra que começam com letra ("Carla Lima (TI)" → "CL"). */
export function iniciais(nome) {
    const p = (nome ?? "").trim().split(/\s+/).filter((x) => /^\p{L}/u.test(x));
    return ((p[0]?.[0] ?? "") + (p.length > 1 ? p.at(-1)[0] : "")).toUpperCase() || "?";
}

/** Janela, depois da abertura, em que um anexo sem mensagem conta como enviado junto com o chamado. */
export const JANELA_ANEXOS_ABERTURA_MIN = 10;

/**
 * Anexos que entram na abertura do chamado: sem mensagem e enviados até 10 minutos depois de abrir. Um anexo sem
 * mensagem enviado depois disso é sobra de um envio que a API recusou (por exemplo, quem não tem o cargo
 * Encarregado tentou responder ao cliente) e não pode aparecer como se o cliente o tivesse mandado.
 */
export function anexosDaAbertura(ticket, janelaMin = JANELA_ANEXOS_ABERTURA_MIN) {
    const limite = Date.parse(ticket.criado_em) + janelaMin * 60_000;
    return (ticket.anexos ?? []).filter((a) => !a.mensagem_id && (!a.criado_em || !(Date.parse(a.criado_em) > limite)));
}
