// Datas que o cliente informa. A mesma regra vale na API, na tela e na demonstração.

/** O prazo do chamado já passou? É quando resolver pede justificativa (Políticas de chamados › Colaboradores). */
export const prazoPassou = (venceEm, agora = Date.now()) => !!venceEm && new Date(venceEm).getTime() <= agora;

/** Dia de hoje (AAAA-MM-DD) no fuso da conta. */
export const hojeNoFuso = (fuso, agora = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);

/** Último dia aceito: um ano depois de hoje (29/02 vira 28/02). */
export function limiteDataEsperada(hoje) {
    const [a, m, d] = hoje.split("-");
    return `${Number(a) + 1}-${m}-${m === "02" && d === "29" ? "28" : d}`;
}

/** Por que a data esperada pelo cliente não vale, ou null. */
export function motivoDataEsperada(valor, hoje) {
    if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor))
        return "Informe a data no formato AAAA-MM-DD.";
    const d = new Date(`${valor}T00:00:00Z`);
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== valor)
        return "Esta data não existe.";
    if (valor < hoje)
        return "A data não pode ser anterior a hoje.";
    if (valor > limiteDataEsperada(hoje))
        return "A data pode ser no máximo daqui a 1 ano.";
    return null;
}
