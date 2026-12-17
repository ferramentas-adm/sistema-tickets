export const MODOS_DISTRIBUICAO = ["desativada", "rodizio", "menos_ocupado"];

export const DISTRIBUICAO_PADRAO = { modo: "desativada", somente_online: false, limite_por_atendente: 0, ao_escalar: true };

/** Valida e completa a configuração (valores fora do esperado voltam ao padrão). Devolve o erro, se houver. */
export function validarDistribuicao(entrada) {
    const cfg = { ...DISTRIBUICAO_PADRAO };
    if (entrada.modo !== undefined) {
        if (!MODOS_DISTRIBUICAO.includes(entrada.modo))
            return { erro: { campo: "modo", mensagem: "modo precisa ser desativada, rodizio ou menos_ocupado." } };
        cfg.modo = entrada.modo;
    }
    for (const campo of ["somente_online", "ao_escalar"]) {
        if (entrada[campo] === undefined)
            continue;
        if (typeof entrada[campo] !== "boolean")
            return { erro: { campo, mensagem: `${campo} precisa ser verdadeiro ou falso.` } };
        cfg[campo] = entrada[campo];
    }
    if (entrada.limite_por_atendente !== undefined) {
        const n = entrada.limite_por_atendente;
        if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 500) {
            return { erro: { campo: "limite_por_atendente", mensagem: "O limite vai de 0 (sem limite) a 500 chamados." } };
        }
        cfg.limite_por_atendente = n;
    }
    return { cfg };
}

/** Quem pode receber agora: responde chamados (cargo) e passa nos filtros de status e de limite. */
export function elegiveis(candidatos, cfg) {
    return candidatos.filter((c) => c.atende_chamados !== false && (!cfg.somente_online || c.status === "online") &&
        (cfg.limite_por_atendente <= 0 || c.abertos < cfg.limite_por_atendente));
}

const tempo = (iso) => (iso ? Date.parse(iso) : -Infinity);

/** Escolhe o responsável pela regra da conta; null quando a distribuição está desligada ou ninguém pode receber. */
export function escolherResponsavel(candidatos, cfg) {
    if (cfg.modo === "desativada")
        return null;
    const lista = elegiveis(candidatos, cfg);
    if (!lista.length)
        return null;
    const rodizio = (a, b) => tempo(a.ultima_atribuicao) - tempo(b.ultima_atribuicao) || a.nome.localeCompare(b.nome, "pt-BR") || a.id.localeCompare(b.id);
    const ordem = cfg.modo === "menos_ocupado" ? (a, b) => a.abertos - b.abertos || rodizio(a, b) : rodizio;
    return [...lista].sort(ordem)[0];
}

// ---------------------------------------------------------------- carteira do cliente
// Só quem tem cargo de chamados (Auditoria ou Responsável) recebe e responde chamados. O chamado novo vai
// primeiro para quem cuida do cliente. Decisão: docs/decisoes/0021-quem-responde-contatos-e-chamados.md.

/**
 * Quem recebe, entre os que respondem chamados na carteira do cliente. Vale mesmo com a distribuição da fila
 * desativada: foi o Operador quem disse que a pessoa cuida deste cliente. "Somente online" e o limite só
 * escolhem entre duas ou mais pessoas: quem cuida do cliente nunca é pulado por estar offline.
 * @param pessoas [{ id, nome, atende_chamados, status, abertos, ultima_atribuicao }], carteira do cliente
 * @returns a pessoa, ou null se ninguém da carteira responde chamados (vale a distribuição da fila)
 */
export function escolherDaCarteira(pessoas, cfg) {
    const grupo = pessoas.filter((p) => p.atende_chamados !== false);
    const preferidas = elegiveis(grupo, cfg);
    return escolherResponsavel(preferidas.length ? preferidas : grupo,
        { ...DISTRIBUICAO_PADRAO, modo: cfg.modo === "menos_ocupado" ? "menos_ocupado" : "rodizio" });
}
