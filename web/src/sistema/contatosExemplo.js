// Dados de EXEMPLO da tela Contatos. O back-end de contatos ainda não existe (pedido do usuário em
// 16/12/2026: por enquanto, só front). Este módulo responde às rotas /contatos no próprio navegador, com
// o contrato que a API vai seguir. Nada vai para o banco e nenhum e-mail sai. Os dados duram enquanto a
// aba do navegador estiver aberta. Quando a API existir, Contatos.jsx passa a usar o `api` do contexto
// e este arquivo sai.
import { ErroApi } from "../api/cliente";

const HORA = 3_600_000;
const PESO_PRIORIDADE = { urgente: 0, alta: 1, normal: 2, baixa: 3 };

const ASSUNTOS = [
    { id: "as-reclamacao", nome: "Reclamação", prioridade: "urgente" },
    { id: "as-financeiro", nome: "Financeiro e cobrança", prioridade: "alta" },
    { id: "as-contrato", nome: "Renovação ou mudança de contrato", prioridade: "alta" },
    { id: "as-operacao", nome: "Alinhamento da operação", prioridade: "normal" },
    { id: "as-resultados", nome: "Resultados e relatórios", prioridade: "normal" },
    { id: "as-treinamento", nome: "Treinamento da equipe", prioridade: "baixa" },
    { id: "as-outros", nome: "Outros", prioridade: "normal" },
];

const CLIENTES = [
    ["Carla Cliente", "Empresa Demonstração"], ["Bruno Lima", "Clínica Exemplo"], ["Ana Paula", "Imobiliária Norte"],
    ["Diego Ramos", "Auto Peças Modelo"], ["Fernanda Alves", "Escola Horizonte"], ["Gustavo Reis", "Padaria Central"],
    ["Elisa Prado", "Alfa Seguros"], ["Helena Dias", "Studio Aurora"], ["Igor Nunes", "Construtora Base"], ["Joana Melo", "Pet Shop Amigo"],
].map(([nome, empresa], i) => ({ id: `cli-${i}`, nome, empresa, email: `${nome.split(" ")[0].toLowerCase()}@example.com` }));

const EQUIPE = [{ id: "eq-andre", nome: "André Atendente" }, { id: "eq-juliana", nome: "Juliana Souza" }];

// [cliente (índice), assunto, quem pediu, horas atrás, trâmites (lado e texto), resolvido?]
const EXEMPLOS = [
    [0, "as-financeiro", "cliente", 3, [["cliente", "Recebi duas cobranças da mensalidade de dezembro. Podem verificar?"]], false],
    [1, "as-contrato", "time", 26, [["time", "Olá! O contrato de vocês vence em 30 dias. Podemos marcar uma conversa sobre a renovação?"], ["cliente", "Podemos sim. Quinta às 10h funciona?"]], false],
    [2, "as-reclamacao", "cliente", 5, [["cliente", "O SDR não retornou três leads quentes de ontem. Preciso de um retorno hoje."], ["time", "Sentimos muito. Já estamos levantando os três leads e te retornamos até as 16h."]], false],
    [3, "as-operacao", "time", 50, [["time", "Queremos alinhar o novo roteiro de abordagem do closer. Pode revisar o anexo?"]], false],
    [4, "as-resultados", "cliente", 74, [["cliente", "Gostaria de entender a queda de agendamentos na última semana."], ["time", "Separei os números por canal. A queda veio do Instagram, que ficou 3 dias sem publicação."], ["cliente", "Entendi. Como evitamos isso?"]], false],
    [5, "as-treinamento", "cliente", 120, [["cliente", "Entrou uma vendedora nova. Vocês fazem o treinamento da plataforma?"]], false],
    [6, "as-financeiro", "time", 8, [["time", "A nota fiscal de novembro foi reenviada para o e-mail do financeiro."]], false],
    [7, "as-outros", "cliente", 200, [["cliente", "Mudamos o endereço da empresa. Onde atualizo?"], ["time", "Já atualizamos aqui. Pode conferir na aba Empresa."], ["cliente", "Conferido, obrigada!"]], true],
    [8, "as-contrato", "time", 320, [["time", "Proposta do plano novo enviada."], ["cliente", "Aprovado, podem seguir."]], true],
    [9, "as-operacao", "cliente", 410, [["cliente", "Podemos mudar o horário do SDR para 8h às 17h?"], ["time", "Feito, vale a partir de segunda."]], true],
    [0, "as-resultados", "time", 500, [["time", "Segue o relatório mensal com as reuniões agendadas."], ["cliente", "Ótimo resultado, obrigada."]], true],
    [2, "as-treinamento", "time", 610, [["time", "Treinamento da IA de SDR agendado para sexta."], ["cliente", "Combinado."]], true],
];

function criarEstado(equipe) {
    const agora = Date.now();
    const st = { contatos: [], tramites: [], seq: 0 };
    EXEMPLOS.forEach(([ci, assunto_id, origem, horas, falas, resolvido], i) => {
        const cliente = CLIENTES[ci];
        const resp = i === 5 ? null : equipe[i % equipe.length];
        const criado = agora - horas * HORA;
        // A conversa cabe entre a abertura e agora (nenhum trâmite no futuro).
        const passo = Math.min(2 * HORA, (horas * HORA) / (falas.length + 1));
        const id = `ct-${++st.seq}`;
        falas.forEach(([lado, corpo], k) => st.tramites.push({
            id: `${id}-t${k}`, contato_id: id, lado, corpo, criado_em: new Date(criado + k * passo).toISOString(),
            autor_nome: lado === "cliente" ? cliente.nome : resp?.nome ?? "Equipe",
        }));
        const ultimo = falas[falas.length - 1][0];
        st.contatos.push({
            id, numero: st.seq, origem, cliente_id: cliente.id, assunto_id, responsavel_id: resp?.id ?? null,
            status: resolvido ? "resolvido" : ultimo === "time" ? "aguardando_cliente" : falas.length === 1 ? "novo" : "aguardando_time",
            criado_em: new Date(criado).toISOString(),
            resolvido_em: resolvido ? new Date(criado + falas.length * 2 * HORA).toISOString() : null,
        });
    });
    return st;
}

const texto = (v) => (typeof v === "string" ? v.trim() : "");
const minusculo = (v) => v.toLocaleLowerCase("pt-BR");

/** `api` de exemplo da tela Contatos: mesmos get/post/patch do cliente da API, respondidos no navegador. */
export function apiContatosExemplo(me) {
    const eu = { id: me.usuario?.id ?? "eu", nome: me.usuario?.nome ?? "Você" };
    const equipe = [EQUIPE[0], eu, EQUIPE[1]];
    const chave = `clivdesk-contatos-exemplo:${eu.id}`;
    let st = null;
    try {
        st = JSON.parse(sessionStorage.getItem(chave));
    }
    catch { /* sem storage ou valor inválido: começa do zero */ }
    if (!st?.contatos)
        st = criarEstado(equipe);
    const guardar = () => { try {
        sessionStorage.setItem(chave, JSON.stringify(st));
    }
    catch { /* sem storage */ } };

    const tramitesDe = (id) => st.tramites.filter((t) => t.contato_id === id);
    function saida(c) {
        const trs = tramitesDe(c.id);
        return {
            ...c,
            cliente: CLIENTES.find((x) => x.id === c.cliente_id),
            assunto: ASSUNTOS.find((x) => x.id === c.assunto_id),
            responsavel: equipe.find((x) => x.id === c.responsavel_id) ?? null,
            mensagem: trs[0].corpo, tramites_qtd: trs.length, ultimo_tramite_em: trs[trs.length - 1].criado_em,
        };
    }
    function resumo() {
        const desde = Date.now() - 30 * 24 * HORA;
        const resolvidos = st.contatos.filter((c) => c.resolvido_em && Date.parse(c.resolvido_em) >= desde);
        const horas = resolvidos.map((c) => (Date.parse(c.resolvido_em) - Date.parse(c.criado_em)) / HORA);
        return {
            em_aberto: st.contatos.filter((c) => c.status !== "resolvido").length,
            aguardando_time: st.contatos.filter((c) => c.status === "novo" || c.status === "aguardando_time").length,
            resolvidos_30d: resolvidos.length,
            tempo_medio_resolucao_h: horas.length ? Math.round(horas.reduce((a, b) => a + b, 0) / horas.length) : null,
        };
    }
    function listar(q) {
        const situacao = q.get("situacao") || "abertos";
        const busca = minusculo((q.get("busca") ?? "").trim());
        const ordenar = q.get("ordenar") || "-criado_em";
        const resp = q.get("responsavel_id");
        const sinal = ordenar.startsWith("-") ? -1 : 1;
        const valor = {
            numero: (x) => x.numero,
            nome: (x) => minusculo(x.cliente.nome),
            assunto: (x) => minusculo(x.assunto.nome),
            prioridade: (x) => PESO_PRIORIDADE[x.assunto.prioridade],
            responsavel: (x) => (x.responsavel ? minusculo(x.responsavel.nome) : null),
            criado_em: (x) => x.criado_em,
            ultimo_tramite_em: (x) => x.ultimo_tramite_em,
        }[ordenar.replace(/^-/, "")];
        const dados = st.contatos.map(saida).filter((x) => (situacao === "todos" || (x.status === "resolvido") === (situacao === "resolvidos"))
            && (!q.get("assunto_id") || x.assunto_id === q.get("assunto_id"))
            && (!q.get("origem") || x.origem === q.get("origem"))
            && (!resp || (resp === "sem" ? !x.responsavel : x.responsavel_id === resp))
            && (!busca || minusculo(`#${x.numero} ${x.cliente.nome} ${x.cliente.empresa} ${x.assunto.nome}`).includes(busca)));
        dados.sort((x, y) => {
            const a = valor(x), b = valor(y);
            if (a === null || b === null)
                return (a === null) - (b === null); // sem responsável fica por último nas duas direções
            return sinal * (typeof a === "number" ? a - b : a.localeCompare(b, "pt-BR"));
        });
        return { dados, total: dados.length };
    }
    function criar(c) {
        const mensagem = texto(c.mensagem);
        if (!CLIENTES.some((x) => x.id === c.cliente_id))
            throw new ErroApi(400, "validacao", "Escolha o cliente.", "cliente_id");
        if (!ASSUNTOS.some((x) => x.id === c.assunto_id))
            throw new ErroApi(400, "validacao", "Escolha o assunto.", "assunto_id");
        if (mensagem.length < 10)
            throw new ErroApi(400, "validacao", "Escreva a mensagem (mínimo de 10 caracteres).", "mensagem");
        const agora = new Date().toISOString();
        const numero = ++st.seq;
        const novo = {
            id: `ct-${numero}`, numero, origem: "time", cliente_id: c.cliente_id, assunto_id: c.assunto_id,
            responsavel_id: c.responsavel_id || eu.id, status: "aguardando_cliente", criado_em: agora, resolvido_em: null,
        };
        st.contatos.push(novo);
        st.tramites.push({ id: `${novo.id}-t0`, contato_id: novo.id, lado: "time", autor_nome: eu.nome, corpo: mensagem, criado_em: agora });
        return saida(novo);
    }
    function acao(contato, nome, c) {
        const resolver = () => { contato.status = "resolvido"; contato.resolvido_em = new Date().toISOString(); };
        if (nome === "tramites") {
            const corpo = texto(c.corpo);
            if (corpo.length < 2)
                throw new ErroApi(400, "validacao", "Escreva a resposta.", "corpo");
            st.tramites.push({ id: `${contato.id}-t${tramitesDe(contato.id).length}`, contato_id: contato.id, lado: "time", autor_nome: eu.nome, corpo, criado_em: new Date().toISOString() });
            contato.status = "aguardando_cliente";
            contato.responsavel_id ??= eu.id;
            if (c.resolver)
                resolver();
        }
        else if (nome === "resolver")
            resolver();
        else if (nome === "reabrir") {
            contato.status = "aguardando_time";
            contato.resolvido_em = null;
        }
        return saida(contato);
    }

    async function responder(metodo, url, corpo = {}) {
        const [caminho, query = ""] = url.split("?");
        const [, , id, nome] = caminho.split("/");
        if (metodo === "GET") {
            if (!id)
                return listar(new URLSearchParams(query));
            if (id === "assuntos")
                return { dados: ASSUNTOS };
            if (id === "responsaveis")
                return { dados: equipe };
            if (id === "clientes")
                return { dados: CLIENTES };
            if (id === "resumo")
                return resumo();
        }
        const contato = st.contatos.find((x) => x.id === id);
        if (id && !contato)
            throw new ErroApi(404, "nao_encontrado", "Contato não encontrado.");
        if (metodo === "GET")
            return { contato: saida(contato), tramites: tramitesDe(id) };
        let r;
        if (metodo === "PATCH") {
            contato.responsavel_id = corpo.responsavel_id || null;
            r = saida(contato);
        }
        else
            r = id ? acao(contato, nome, corpo) : criar(corpo);
        guardar();
        return r;
    }
    return {
        get: (url) => responder("GET", url),
        post: (url, corpo) => responder("POST", url, corpo),
        patch: (url, corpo) => responder("PATCH", url, corpo),
    };
}
