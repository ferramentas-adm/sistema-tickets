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

/** Quem pode receber agora (passa nos filtros de status e de limite). */
export function elegiveis(candidatos, cfg) {
    return candidatos.filter((c) => (!cfg.somente_online || c.status === "online") &&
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

