// Cliente top no Helum (decisão 0028): consulta por CNPJ, só leitura.
// O Helum nunca atrasa nem impede um chamado: a consulta desiste em 3 segundos e, sem resposta, vale o último valor
// conhecido. Quem nunca foi consultado abre com a prioridade padrão da categoria e a rotina tenta de novo.
//
// HELUM_API_URL: endereço da API do Helum. Vazio = desligado. HELUM_API_CHAVE: chave da integração (nunca vai para log).
// Só consulta a conta com configuracoes_conta.helum_ativo: o CNPJ dos clientes das outras contas não sai daqui.
import { ErroApi } from "../compartilhado/http.js";
import { comConta, semConta } from "./db.js";
import { evento, notificarResponsavelOuFila } from "./eventos.js";
import { segredoDoCronConfere } from "./cron.js";

const TEMPO_MS = 3_000;
const VALIDADE_MS = 24 * 3_600_000;
const FALHAS_SEGUIDAS = 3;

const configuracao = () => {
    const url = (process.env.HELUM_API_URL ?? "").trim().replace(/\/+$/, "");
    const chave = process.env.HELUM_API_CHAVE ?? "";
    return url && chave ? { url, chave } : null;
};

/** Falha só deste CNPJ (pedido recusado, resposta sem cliente_top): tentar de novo antes de 24 horas não adianta. */
const falhaDoCnpj = (mensagem) => Object.assign(new Error(mensagem), { doCnpj: true });

/** O CNPJ é de cliente top? Lança erro se o Helum não responder direito. CNPJ que não existe lá não é top. */
async function consultar({ url, chave }, cnpj) {
    const r = await fetch(`${url}/integracoes/clivdesk/clientes/${encodeURIComponent(cnpj)}`, {
        headers: { Authorization: `Bearer ${chave}`, Accept: "application/json" },
        // Um redirecionamento levaria a chave para outro endereço.
        redirect: "error",
        signal: AbortSignal.timeout(TEMPO_MS),
    });
    if (r.status === 404)
        return false;
    if (!r.ok) {
        // 401, 403 e 429 valem para todos os CNPJs (chave ou limite); 5xx é o Helum com problema.
        const doCnpj = r.status >= 400 && r.status < 500 && ![401, 403, 429].includes(r.status);
        throw doCnpj ? falhaDoCnpj(`Helum respondeu ${r.status}`) : new Error(`Helum respondeu ${r.status}`);
    }
    // API de clientes do Helum: { data: { cnpj, cliente_top, atualizado_em } }.
    const dados = (await r.json().catch(() => null))?.data;
    if (typeof dados?.cliente_top !== "boolean" || dados.cnpj !== cnpj)
        throw falhaDoCnpj("Helum respondeu sem cliente_top");
    return dados.cliente_top;
}

/**
 * Sobe os chamados abertos da empresa para a prioridade de cliente top da categoria. Quem já teve a prioridade
 * mudada (por alguém da equipe ou por aqui) ou escolhida na abertura (equipe ou API) fica como está.
 */
async function subirPrioridades(tx, contaId, empresaId) {
    const tickets = await tx `
    select t.*, cat.prioridade_cliente_top as nova from tickets.tickets t
    join tickets.categorias cat on cat.id = t.categoria_id
    where t.empresa_cliente_id = ${empresaId} and t.status in ('novo', 'em_atendimento', 'aguardando_cliente')
      and cat.prioridade_cliente_top > t.prioridade
      and not exists (select 1 from tickets.ticket_eventos ev where ev.ticket_id = t.id
                      and (ev.tipo = 'prioridade' or (ev.tipo = 'criado' and ev.dados->>'prioridade_escolhida' = 'true')))
    for update of t`;
    const c = { contaId, sistema: true };
    for (const t of tickets) {
        await tx `update tickets.tickets set prioridade = ${t.nova} where id = ${t.id}`;
        await evento(tx, c, t, "prioridade", t.prioridade, t.nova, { motivo: "Cliente top no Helum", automatico: true });
        await notificarResponsavelOuFila(tx, t, "prioridade_cliente_top");
    }
    return tickets.length;
}

/** Consulta o Helum se a empresa nunca foi consultada ou se faz mais de 24 horas. Lança erro se ele falhar. */
async function atualizarEmpresa(cfg, contaId, empresaId) {
    const empresa = await comConta(contaId, async (tx) => (await tx `
    select e.cnpj, e.helum_consultado_em from tickets.empresas_clientes e
    join tickets.configuracoes_conta c on c.conta_id = e.conta_id and c.helum_ativo
    where e.id = ${empresaId} and e.cnpj is not null`)[0]);
    if (!empresa || (empresa.helum_consultado_em && Date.now() - Date.parse(empresa.helum_consultado_em) < VALIDADE_MS))
        return 0;
    let top;
    try {
        top = await consultar(cfg, empresa.cnpj);
    }
    catch (e) {
        // Falha só deste CNPJ: marca a tentativa (fica o último valor) para a rotina não parar nele a cada rodada.
        if (e.doCnpj) {
            await comConta(contaId, (tx) => tx `
        update tickets.empresas_clientes set helum_consultado_em = now() where id = ${empresaId} and cnpj = ${empresa.cnpj}`);
        }
        throw e;
    }
    return comConta(contaId, async (tx) => {
        // Se o CNPJ mudou no meio da consulta, a resposta é de outra empresa.
        const [gravada] = await tx `
      update tickets.empresas_clientes set helum_top = ${top}, helum_consultado_em = now()
      where id = ${empresaId} and cnpj = ${empresa.cnpj} returning id`;
        return gravada && top ? subirPrioridades(tx, contaId, empresaId) : 0;
    });
}

const registrarFalha = (e) => console.error("erro_helum", e instanceof Error ? e.message : String(e));

/** Antes de abrir um chamado: atualiza o cliente top se a categoria usa isso. Nunca lança erro. */
export async function helumAntesDeAbrir(contaId, empresaId, categoriaId) {
    const cfg = configuracao();
    if (!cfg || !categoriaId || !empresaId)
        return;
    try {
        const usa = await comConta(contaId, async (tx) => (await tx `
      select 1 from tickets.categorias where id = ${categoriaId} and prioridade_cliente_top is not null`).length > 0);
        if (usa)
            await atualizarEmpresa(cfg, contaId, empresaId);
    }
    catch (e) {
        registrarFalha(e);
    }
}

/** Consulta as empresas com chamado aberto que estão sem resposta ou com resposta de mais de 24 horas. */
export async function sincronizarHelum(limite = 50) {
    const cfg = configuracao();
    if (!cfg)
        return { ligado: false, consultadas: 0, falhas: 0, chamados_alterados: 0 };
    const pendentes = await semConta((tx) => tx `select * from tickets.helum_pendentes(${limite})`);
    const r = { ligado: true, consultadas: 0, falhas: 0, chamados_alterados: 0 };
    let seguidas = 0;
    for (const p of pendentes) {
        try {
            r.chamados_alterados += await atualizarEmpresa(cfg, p.conta_id, p.empresa_id);
            r.consultadas++;
            seguidas = 0;
        }
        catch (e) {
            registrarFalha(e);
            r.falhas++;
            // Falha só de um CNPJ segue para o próximo. Três falhas gerais seguidas = Helum fora do ar ou chave errada:
            // não insiste empresa por empresa, a próxima rodada recomeça daqui.
            if (!e.doCnpj && ++seguidas >= FALHAS_SEGUIDAS)
                break;
        }
    }
    return r;
}

/** POST /interno/helum/sincronizar — chamada pelo pg_cron (tickets.disparar_helum). */
export async function sincronizarInterno(req) {
    if (!segredoDoCronConfere(req))
        throw new ErroApi(401, "nao_autenticado", "Rota interna.");
    return sincronizarHelum();
}
