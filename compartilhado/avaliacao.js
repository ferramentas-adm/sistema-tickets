// Regra da nota do chamado (Políticas de chamados › Avaliação). Função pura, usada pela API e pela demonstração.

const DIA_MS = 86_400_000;

/** O cliente ainda pode dar nota? `nps`: se a pergunta de 0 a 10 aparece. Zero dias é sem limite. */
export function regraDaAvaliacao(pol, t, agora = Date.now()) {
    const dias = pol["avaliacao.dias_para_responder"];
    const fim = t.resolvido_em ?? t.fechado_em;
    const noPrazo = !dias || (!!fim && new Date(fim).getTime() + dias * DIA_MS >= agora);
    return { pode: ["resolvido", "fechado"].includes(t.status) && !!pol["avaliacao.chamado_ao_finalizar"] && noPrazo, nps: !!pol["avaliacao.nps"] };
}
