// Consulta de CNPJ (desenho: docs/designs/cadastro-cnpj.md). Só a API chama o provedor; o navegador nunca.
//
// consultar(cnpj, { forcar }):
// - sem forcar: usa o cache global (tickets.cnpj_consultas) se o dado tiver menos de 30 dias;
// - com forcar, ou cache vencido: chama o provedor (limite de 3 segundos) e grava no cache.
// Etapa 1: só o provedor principal (BrasilAPI, sem chave). "Os provedores falharam" = o principal falhou.
// CNPJ_PROVEDOR=falso troca a rede por dados de exemplo (compartilhado/cnpj.js › dadosFalsos), para testes;
// a raiz que começa com "97" imita a Receita fora do ar, como na demonstração.
import { dadosDaBrasilApi, dadosFalsos, MSG_CNPJ_INVALIDO, normalizarCnpj } from "../compartilhado/cnpj.js";
import { ErroApi } from "../compartilhado/http.js";
import { semConta } from "./db.js";

const DIAS_CACHE = 30;
const LIMITE_MS = 3000;

export const cnpjInvalido = (campo = "cnpj") => new ErroApi(400, "cnpj_invalido", MSG_CNPJ_INVALIDO, campo);
const naoEncontradoNaReceita = (campo = "cnpj") => new ErroApi(400, "cnpj_invalido", "Este CNPJ não foi encontrado na Receita. Confira os números.", campo);
export const servicoIndisponivel = () => new ErroApi(502, "servico_cnpj", "Não conseguimos consultar a Receita agora. Preencha os dados à mão ou tente de novo em alguns minutos.");

/** CNPJ do corpo, normalizado; inválido: 400 cnpj_invalido. Vazio e não obrigatório: undefined. */
export function cnpjDoCorpo(corpo, campo = "cnpj", obrigatorio = true, rotuloCampo = campo) {
    const v = corpo?.[campo];
    if (v === undefined || v === null || v === "") {
        if (obrigatorio)
            throw new ErroApi(400, "validacao", "Informe o CNPJ.", rotuloCampo);
        return undefined;
    }
    const n = typeof v === "string" ? normalizarCnpj(v) : null;
    if (!n)
        throw cnpjInvalido(rotuloCampo);
    return n;
}

async function brasilApi(cnpj) {
    const base = (process.env.CNPJ_BRASILAPI_URL || "https://brasilapi.com.br/api/cnpj/v1").replace(/\/+$/, "");
    let r;
    try {
        // A BrasilAPI responde 429 ao User-Agent padrão do Node ("node"): mande um nome próprio.
        r = await fetch(`${base}/${cnpj}`, { signal: AbortSignal.timeout(LIMITE_MS), headers: { accept: "application/json", "user-agent": "ClivDesk/1.0" } });
    }
    catch {
        return { falhou: true };
    }
    if (r.status === 404)
        return { naoExiste: true };
    if (!r.ok)
        return { falhou: true };
    try {
        return { dados: dadosDaBrasilApi(await r.json()) };
    }
    catch {
        return { falhou: true };
    }
}

async function lerCache(cnpj) {
    const [c] = await semConta((tx) => tx `select dados, fonte, consultado_em from tickets.cnpj_cache_ler(${cnpj})`);
    return c ?? null;
}

async function gravarCache(cnpj, dados, fonte) {
    await semConta((tx) => tx `select tickets.cnpj_cache_gravar(${cnpj}, ${tx.json(dados)}, ${fonte})`);
}

/**
 * Dados da Receita (lista fixa de campos) de um CNPJ já normalizado.
 * Devolve { dados, fonte, consultado_em }. Lança cnpj_invalido (não existe) ou servico_cnpj (provedor fora).
 */
export async function consultar(cnpj, { forcar = false, campo = "cnpj" } = {}) {
    const n = normalizarCnpj(cnpj);
    if (!n)
        throw cnpjInvalido(campo);
    const provedor = (process.env.CNPJ_PROVEDOR || "brasilapi").toLowerCase();
    if (!forcar) {
        const c = await lerCache(n);
        // Só vale o cache do mesmo provedor: dado do provedor "falso" nunca sai como se fosse da Receita.
        if (c && c.fonte === provedor && Date.now() - new Date(c.consultado_em).getTime() < DIAS_CACHE * 86_400_000)
            return { dados: c.dados, fonte: c.fonte, consultado_em: c.consultado_em, cache: true };
    }
    let r;
    if (provedor === "falso")
        r = n.startsWith("97") ? { falhou: true } : { dados: dadosFalsos(n) };
    else if (provedor === "desligado")
        r = { falhou: true };
    else
        r = await brasilApi(n);
    if (r.naoExiste)
        throw naoEncontradoNaReceita(campo);
    if (r.falhou || !r.dados)
        throw servicoIndisponivel();
    const dados = { ...r.dados, cnpj: n };
    await gravarCache(n, dados, provedor);
    return { dados, fonte: provedor, consultado_em: new Date().toISOString(), cache: false };
}

/** Como consultar, mas devolve null quando o provedor falha (quem chama segue sem os dados). */
export async function consultarOuNulo(cnpj, opcoes) {
    try {
        return await consultar(cnpj, opcoes);
    }
    catch (e) {
        if (e instanceof ErroApi && e.codigo === "servico_cnpj")
            return null;
        throw e;
    }
}
