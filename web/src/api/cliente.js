// Cliente HTTP da API de tickets. As telas nunca acessam o banco: tudo passa por aqui.
// Sessão, dois caminhos:
// - SSO: troca o JWT SSO da plataforma de origem por um token de sessão (POST /auth/sso)
//   e renova sozinha quando a sessão expira, enquanto o JWT SSO for válido;
// - login autônomo: recebe a sessão já emitida (telas em src/publico) e a renova com
//   POST /auth/renovar antes de vencer. Se ela vencer, chama aoExpirar (volta para o login).

export class ErroApi extends Error {
    status;
    codigo;
    campo;
    constructor(status, codigo, mensagem, campo) {
        super(mensagem);
        this.status = status;
        this.codigo = codigo;
        this.campo = campo;
    }
}

export class ApiTickets {
    base;
    obterTokenSso;
    sessao = null;
    expiraEm = null;
    renovando = null;
    aoSessaoNova;
    aoExpirar;
    caminhoRenovar;

    /**
     * @param base URL da API (…/api/v1)
     * @param obterTokenSso função que devolve o JWT SSO (caminho SSO); null no login autônomo
     * @param opcoes { sessao: { token_sessao, expira_em }, aoSessaoNova(sessao), aoExpirar(), caminhoRenovar } (login autônomo;
     *               caminhoRenovar: "/auth/renovar" por padrão, "/plataforma/renovar" no painel da plataforma)
     */
    constructor(base, obterTokenSso, opcoes = {}) {
        this.base = base;
        this.obterTokenSso = obterTokenSso;
        if (opcoes.sessao) {
            this.sessao = opcoes.sessao.token_sessao;
            this.expiraEm = opcoes.sessao.expira_em ? Date.parse(opcoes.sessao.expira_em) : null;
        }
        this.aoSessaoNova = opcoes.aoSessaoNova;
        this.aoExpirar = opcoes.aoExpirar;
        this.caminhoRenovar = opcoes.caminhoRenovar ?? "/auth/renovar";
    }

    get autonoma() {
        return !this.obterTokenSso;
    }

    sessaoTerminou() {
        this.sessao = null;
        this.aoExpirar?.();
        return new ErroApi(401, "nao_autenticado", "Sua sessão terminou. Entre de novo.");
    }

    /** Login autônomo: pede uma sessão nova quando faltam menos de 10 minutos. */
    async renovar() {
        const r = await fetch(`${this.base}${this.caminhoRenovar}`, { method: "POST", headers: { Authorization: `Bearer ${this.sessao}` } }).catch(() => null);
        if (!r)
            return; // sem conexão: tenta de novo na próxima chamada
        const corpo = await r.json().catch(() => null);
        if (r.status === 401)
            throw this.sessaoTerminou();
        if (!r.ok || !corpo?.token_sessao)
            return;
        this.sessao = corpo.token_sessao;
        this.expiraEm = Date.parse(corpo.expira_em);
        this.aoSessaoNova?.(corpo);
    }

    async entrar() {
        if (this.autonoma)
            throw this.sessaoTerminou();
        const token = await this.obterTokenSso();
        const r = await fetch(`${this.base}/auth/sso`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token }),
        });
        const corpo = await r.json().catch(() => null);
        if (!r.ok)
            throw this.erro(r.status, corpo);
        this.sessao = corpo.token_sessao;
    }

    erro(status, corpo) {
        const e = corpo?.erro;
        return new ErroApi(status, e?.codigo ?? "erro", e?.mensagem ?? "Não foi possível falar com o suporte. Tente novamente.", e?.campo);
    }

    async garantirSessao() {
        if (this.sessao && this.autonoma && this.expiraEm && this.expiraEm - Date.now() < 10 * 60_000) {
            this.renovando ??= this.renovar().finally(() => (this.renovando = null));
            await this.renovando;
        }
        if (this.sessao)
            return;
        this.renovando ??= this.entrar().finally(() => (this.renovando = null));
        await this.renovando;
    }

    async pedir(metodo, caminho, corpo, tentativa = 0) {
        await this.garantirSessao();
        const headers = { Authorization: `Bearer ${this.sessao}` };
        let body;
        if (corpo instanceof FormData)
            body = corpo;
        else if (corpo !== undefined) {
            headers["Content-Type"] = "application/json";
            body = JSON.stringify(corpo);
        }
        let r;
        try {
            r = await fetch(`${this.base}${caminho}`, { method: metodo, headers, body });
        }
        catch {
            throw new ErroApi(0, "sem_conexao", "Sem conexão com o suporte. Verifique a internet e tente de novo.");
        }
        if (r.status === 401 && this.autonoma)
            throw this.sessaoTerminou();
        if (r.status === 401 && tentativa === 0) {
            this.sessao = null; // sessão expirada: entra de novo com o SSO
            return this.pedir(metodo, caminho, corpo, 1);
        }
        if (r.status === 204)
            return null;
        const dados = await r.json().catch(() => null);
        if (!r.ok)
            throw this.erro(r.status, dados);
        return dados;
    }

    get = (caminho) => this.pedir("GET", caminho);
    post = (caminho, corpo) => this.pedir("POST", caminho, corpo ?? {});
    patch = (caminho, corpo) => this.pedir("PATCH", caminho, corpo);
    put = (caminho, corpo) => this.pedir("PUT", caminho, corpo);
    apagar = (caminho) => this.pedir("DELETE", caminho);
}

/**
 * Chamada sem a classe ApiTickets: telas públicas do login autônomo (login, escolha da empresa, convite, senha).
 * token (opcional): envia um Bearer junto.
 */
export async function chamarApi(base, metodo, caminho, corpo, token) {
    const headers = {};
    if (token)
        headers.Authorization = `Bearer ${token}`;
    if (corpo !== undefined)
        headers["Content-Type"] = "application/json";
    let r;
    try {
        r = await fetch(`${base}${caminho}`, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    }
    catch {
        throw new ErroApi(0, "sem_conexao", "Sem conexão com o servidor. Verifique a internet e tente de novo.");
    }
    if (r.status === 204)
        return null;
    const dados = await r.json().catch(() => null);
    if (!r.ok) {
        const e = dados?.erro;
        throw new ErroApi(r.status, e?.codigo ?? "erro", e?.mensagem ?? "Não foi possível falar com o servidor. Tente novamente.", e?.campo);
    }
    return dados;
}

export function consulta(params) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params))
        if (v !== undefined && v !== null && v !== "")
            q.set(k, String(v));
    const s = q.toString();
    return s ? `?${s}` : "";
}


// ---------------------------------------------------------------- CNPJ (docs/designs/cadastro-cnpj.md)
// `api` é a ApiTickets (ou a API de demonstração): qualquer objeto com get/post/patch/put.

export const cnpjApi = {
    /** Ficha da Receita (fichaDaConsulta) antes de salvar uma empresa (telas internas e painel da plataforma). */
    consultar: (api, cnpj) => api.post("/cnpj/consultar", { cnpj }),
    /** Clientes › empresa: ficha com os dados da Receita (permissão clientes.ver). */
    fichaEmpresa: (api, id) => api.get(`/empresas-clientes/${id}`),
    /** { nome?, cnpj?, responsavel_nome?, responsavel_email?, responsavel_telefone? } (clientes.editar). */
    editarEmpresa: (api, id, corpo) => api.patch(`/empresas-clientes/${id}`, corpo),
    /** "Atualizar da Receita" da empresa cliente (só o Operador, papel Dono; 5 por hora por conta). */
    atualizarEmpresa: (api, id) => api.post(`/empresas-clientes/${id}/cnpj/atualizar`),
    /** Nova empresa cliente: { cnpj, nome?, responsavel_* }. Sem nome, a API usa a razão social. */
    criarEmpresaCliente: (api, corpo) => api.post("/empresas-clientes/nova", corpo),
    /** Admin › Conta: ficha da conta assinante (só o Operador, papel Dono). */
    fichaConta: (api) => api.get("/conta"),
    /** { nome?, nicho?, responsavel_*, cnpj? } (só o Operador, papel Dono). */
    editarConta: (api, corpo) => api.patch("/conta", corpo),
    atualizarConta: (api) => api.post("/conta/cnpj/atualizar"),
};

// ---------------------------------------------------------------- acessos de clientes (decisão 0018)
// Só o Operador da conta (papel Dono) convida o cliente final por e-mail; o link (/?convite=<token>) vale 7 dias.

export const acessosClientesApi = {
    /** { empresas: [{ id, nome, ativa, cnpj, situacao, clientes }], convites: [{ id, email, nome, empresa, situacao, ... }] } */
    listar: (api) => api.get("/convites-clientes"),
    /** { empresa_cliente_id, email, nome? } → convite com link e email_enviado. */
    convidar: (api, corpo) => api.post("/convites-clientes", corpo),
    revogar: (api, id) => api.apagar(`/convites-clientes/${id}`),
};

/** Aba Clientes (decisão 0026). A ficha, as informações e o checklist devolvem a mesma ficha completa. */
export const clientesApi = {
    painel: (api, filtros) => api.get(`/empresas-clientes/painel?${filtros}`),
    ficha: (api, id) => api.get(`/empresas-clientes/${id}/ficha`),
    editarInformacoes: (api, id, corpo) => api.patch(`/empresas-clientes/${id}/informacoes`, corpo),
    marcarChecklist: (api, id, item, feito) => api.put(`/empresas-clientes/${id}/checklist`, { item, feito }),
    /** pmId null tira a PM. Devolve a linha da tabela. */
    definirPm: (api, id, pmId) => api.put(`/empresas-clientes/${id}/pm`, { usuario_id: pmId }),
};

// ---------------------------------------------------------------- painel da plataforma (decisão 0018)
// Sessão do Gestor do produto (sessao.plataforma = true): vale só nestas rotas e em /cnpj/consultar.
// O "Dono" da API (dono_nome, dono_email, convite-dono) é o Operador da empresa nas telas.

export const plataformaApi = {
    /** { gestor: { id, nome, email } } */
    sessao: (api) => api.get("/plataforma/sessao"),
    /** { dados: [empresas assinantes, com o Operador (dono_*) ou o convite pendente dele (convite_*)] } */
    contas: (api) => api.get("/plataforma/contas"),
    /** Ficha da empresa assinante: nome de usuário, dados da Receita, contato, operador (ou convite) e contadores. */
    conta: (api, id) => api.get(`/plataforma/contas/${id}`),
    /** { cnpj, nome?, dono_nome, dono_email, nicho?, responsavel_* } → { conta, convite, link, email_enviado, aviso } */
    criarConta: (api, corpo) => api.post("/plataforma/contas", corpo),
    /** { email?, nome? } → { convite, link, email_enviado } (409 se a empresa já tem Operador). */
    reenviarConviteDono: (api, id, corpo) => api.post(`/plataforma/contas/${id}/convite-dono`, corpo ?? {}),
};
