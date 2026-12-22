// Saúde do cliente: Em dia, Atenção ou Em risco, sempre com o motivo escrito. Usada pela API, pelas telas (coluna
// Situação e ficha) e pela demonstração. Sem banco e sem rede.

export const CADENCIA_PADRAO = 7;
const CADASTRO_MINIMO = 70;
const DIA = 86_400_000;

export const ROTULO_SAUDE = { em_dia: "Em dia", atencao: "Atenção", em_risco: "Em risco" };

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/**
 * `cliente`: { tem_pm, cadastro_pct, cadencia_contato_dias, ultimo_contato_em, convite_aceito_em, sla_vencidos }.
 * Em risco: chamado com prazo vencido ou o dobro da cadência sem contato. Atenção: sem PM, cadastro abaixo de 70% ou
 * cadência passada. Quem nunca teve contato conta desde o aceite; sem aceite, a cadência ainda não vale.
 */
export function saudeDoCliente(cliente, agora = Date.now()) {
    const risco = [], atencao = [];
    const cadencia = cliente.cadencia_contato_dias ?? CADENCIA_PADRAO;
    const desde = cliente.ultimo_contato_em ?? cliente.convite_aceito_em;
    const dias = desde ? Math.max(0, Math.floor((agora - Date.parse(desde)) / DIA)) : null;
    if (cliente.sla_vencidos > 0)
        risco.push(`${plural(cliente.sla_vencidos, "chamado", "chamados")} com prazo vencido`);
    if (dias !== null && dias > cadencia)
        (dias >= cadencia * 2 ? risco : atencao).push(
            `${dias} dias sem contato (o combinado é ${cadencia === 1 ? "todo dia" : `a cada ${cadencia} dias`})`);
    if (!cliente.tem_pm)
        atencao.push("Sem PM");
    if (cliente.cadastro_pct < CADASTRO_MINIMO)
        atencao.push(`Cadastro em ${cliente.cadastro_pct}%`);
    if (risco.length)
        return { situacao: "em_risco", motivos: [...risco, ...atencao] };
    if (atencao.length)
        return { situacao: "atencao", motivos: atencao };
    return { situacao: "em_dia", motivos: [!cliente.ultimo_contato_em ? "Nenhum contato ainda" : dias === 0 ? "Último contato hoje" : `Último contato há ${plural(dias, "dia", "dias")}`] };
}
