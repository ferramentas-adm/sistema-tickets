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

// ---------------------------------------------------------------- PM do cliente
// O chamado novo chega na PM (cargo Project Manager) da carteira do cliente; se não for da alçada dela, ela
// designa alguém da carteira. Decisão: docs/memos/cargos-e-carteira.md.

/** Cargo que recebe os chamados. Os cargos são fixos (tickets.criar_cargos_padrao), então o nome identifica. */
export const CARGO_PM = "Project Manager";

const ehPm = (p) => p.cargos.includes(CARGO_PM);

/**
 * PM que recebe: a da carteira do cliente; sem PM na carteira, outra PM da conta. Vale mesmo com a
 * distribuição da fila desativada. "Somente online" e o limite só escolhem entre PMs do mesmo grupo: a PM do
 * cliente nunca é pulada por estar offline.
 * @param pessoas [{ id, nome, cargos: [nome], na_carteira, status, abertos, ultima_atribuicao }], equipe ativa
 * @returns { escolhido, regra: "pm_da_carteira" | "pm" }, ou null se a conta não tem PM (vale a fila do nível)
 */
export function escolherPm(pessoas, cfg) {
    const pms = pessoas.filter(ehPm);
    if (!pms.length)
        return null;
    const daCarteira = pms.filter((p) => p.na_carteira);
    const grupo = daCarteira.length ? daCarteira : pms;
    const preferidas = elegiveis(grupo, cfg);
    const escolhido = escolherResponsavel(preferidas.length ? preferidas : grupo,
        { ...DISTRIBUICAO_PADRAO, modo: cfg.modo === "menos_ocupado" ? "menos_ocupado" : "rodizio" });
    return { escolhido, regra: daCarteira.length ? "pm_da_carteira" : "pm" };
}

/**
 * É a PM deste cliente, e por isso pode designar? A PM da carteira; sem PM na carteira, qualquer PM da conta.
 * @param pessoa { cargos: [nome], na_carteira }
 */
export function podeDesignar(pessoa, clienteTemPm) {
    return ehPm(pessoa) && (pessoa.na_carteira || !clienteTemPm);
}
