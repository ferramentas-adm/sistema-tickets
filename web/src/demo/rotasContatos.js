// Contatos na API de DEMONSTRAÇÃO: conversa leve do dia a dia entre o cliente e o time.
// Segunda implementação das rotas do servidor (servidor/rotas/contatos.js, docs/api.md), em memória: ao mudar uma,
// confira a outra. A demonstração (rotasSistema.js) usa estas rotas, e tests/unit testa direto.
// O assunto não muda quem atende: define a prioridade (a ordem da lista do Operador) e serve de filtro.
// Na API as mensagens se chamam "tramites"; nas telas, "mensagens".
import { MAX_ANEXOS_CONTATO, recusaDoAnexo } from "../../../compartilhado/anexosContato.js";
import { MIN_BRIEFING, motivoDoBloqueio, nomeCurto, PRIORIDADES_CONTATO, SO_A_PM, textoDoAviso } from "../../../compartilhado/contatos.js";
import { AVISO_SEGREDO, mascararSegredos } from "../../../compartilhado/mascarar.js";

const HORA = 3_600_000;
const DIA = 24 * HORA;

export { nomeCurto, PRIORIDADES_CONTATO };

/**
 * Carteira de contatos da demonstração (o sistema real usa a carteira da API):
 * as empresas se dividem entre as PMs pelo índice, e a última fica sem PM para mostrar o aviso "Cliente sem PM".
 * Devolve `pmsDaEmpresa(id) -> ids das PMs`.
 */
export function carteiraPorIndice(empresaIds, pmIds) {
    const mapa = new Map(empresaIds.map((id, i) => [id, i === empresaIds.length - 1 || !pmIds.length ? [] : [pmIds[i % pmIds.length]]]));
    return (empresaId) => mapa.get(empresaId) ?? [];
}

// [id, nome, prioridade (etiqueta), pede briefing?], na ordem de prioridade
const ASSUNTOS = [
    ["as-operacao", "Alinhamento da operação", "alta", true],
    ["as-resultados", "Resultados e relatórios", "alta", true],
    ["as-reuniao", "Reuniões", "normal", false],
    ["as-duvida", "Dúvida de uso", "normal", false],
    ["as-treinamento", "Treinamento da equipe", "baixa", true],
    ["as-outros", "Outros", "normal", false],
];

// [cliente (índice), assunto, quem pediu, horas atrás, mensagens (lado e texto), responsável (índice ou null),
//  resolvido?, transferência ([responsável anterior, quem transferiu], índices)?]
const EXEMPLOS = [
    [2, "as-treinamento", "time", 610, [["time", "Treinamento da IA de SDR agendado para sexta, às 10h."], ["cliente", "Combinado."]], 2, true],
    [0, "as-resultados", "time", 500, [["time", "Segue o relatório mensal com as reuniões agendadas."], ["cliente", "Recebi, obrigada."]], 0, true],
    [9, "as-operacao", "cliente", 410, [["cliente", "Podemos mudar o horário do SDR para 8h às 17h?"], ["time", "Feito, vale a partir de segunda."]], 1, true],
    [8, "as-reuniao", "time", 320, [["time", "Vamos marcar a reunião de alinhamento do mês?"], ["cliente", "Vamos, quinta às 10h."]], 1, true],
    [7, "as-duvida", "cliente", 200, [["cliente", "Onde eu exporto a lista de reuniões do mês?"], ["time", "Em Agenda, no botão Exportar, no alto da tela."], ["cliente", "Achei, obrigada!"]], 0, true],
    [5, "as-treinamento", "cliente", 120, [["cliente", "Entrou uma vendedora nova. Vocês fazem o treinamento da plataforma?"]], null, false],
    [4, "as-resultados", "cliente", 74, [["cliente", "Gostaria de entender a queda de agendamentos na última semana."], ["time", "Separei os números por canal. A queda veio do Instagram, que ficou 3 dias sem publicação."], ["cliente", "Entendi. Como evitamos isso?"]], 0, false, [2, 1]],
    [3, "as-operacao", "time", 50, [["time", "Queremos alinhar o novo roteiro de abordagem do closer. Você consegue olhar esta semana?"]], 2, false],
    [1, "as-reuniao", "time", 26, [["time", "Podemos marcar uma conversa sobre o próximo mês?"], ["cliente", "Podemos sim. Quinta às 10h funciona?"]], 1, false],
    [6, "as-resultados", "time", 8, [["time", "Incluímos a taxa de comparecimento no relatório semanal. Ficou claro para vocês?"]], 0, false],
    [2, "as-operacao", "cliente", 5, [["cliente", "O SDR também responde os leads que chegam no fim de semana?"], ["time", "Responde na segunda, a partir das 9h. Quer que a gente avalie um plantão?"]], 1, false],
    [0, "as-duvida", "cliente", 3, [["cliente", "Dá para filtrar a agenda só pelas reuniões confirmadas?"]], null, false],
];

const sistema = (evento, corpo) => ({ tipo: "sistema", evento, lado: null, autor_id: null, autor_nome: null, corpo });
const entrou = (para) => sistema("entrou", textoDoAviso("entrou", { para }));
const transferiu = (quem, de, para) => sistema("transferiu", textoDoAviso("transferiu", { quem, de, para }));

/**
 * Estado inicial. `clientes` e `equipe`: [{ id, nome }]; índices maiores que a lista dão a volta.
 * `pmsDoCliente(id)`: ids das PMs da carteira do cliente; quem transfere nos exemplos é a PM do cliente.
 */
export function contatosIniciais({ clientes, equipe, pmsDoCliente = () => [], agora = Date.now() }) {
    const st = {
        assuntos: ASSUNTOS.map(([id, nome, prioridade, pede_briefing], i) => ({ id, nome, prioridade, pede_briefing, ordem: i + 1, ativo: true })),
        contatos: [], tramites: [], seq: 0,
    };
    const iso = (ms) => new Date(ms).toISOString();
    const pessoa = (i) => (i === null || i === undefined || !equipe.length ? null : equipe[i % equipe.length]);
    EXEMPLOS.forEach(([ci, assunto_id, origem, horas, falas, ri, resolvido, transferencia]) => {
        const numero = ++st.seq;
        const id = `ct-${numero}`;
        const cliente = clientes[ci % clientes.length];
        const resp = pessoa(ri), antes = transferencia ? pessoa(transferencia[0]) : resp;
        const pm = equipe.find((p) => p.id === pmsDoCliente(cliente.id)[0]);
        const criado = agora - horas * HORA;
        // A conversa cabe entre a abertura e agora (nenhuma mensagem no futuro).
        const passo = Math.min(2 * HORA, (horas * HORA) / (falas.length + 1));
        const por = (k, t) => st.tramites.push({ id: `${id}-${st.tramites.length}`, contato_id: id, criado_em: iso(criado + k * passo), ...t });
        const primeiraDoTime = falas.findIndex(([lado]) => lado === "time");
        falas.forEach(([lado, corpo], k) => {
            if (antes && k === primeiraDoTime)
                por(k, entrou(antes.nome));
            const autor = lado === "cliente" ? cliente : k === primeiraDoTime ? antes : resp;
            por(k, { tipo: "mensagem", lado, corpo, autor_id: autor?.id ?? null, autor_nome: autor?.nome ?? "Equipe", avisado_email: lado === "time", anexos: [] });
            if (antes !== resp && k === primeiraDoTime)
                por(k + 0.4, transferiu((pm ?? pessoa(transferencia[1])).nome, antes.nome, resp.nome));
        });
        if (resolvido)
            por(falas.length, sistema("resolvido", textoDoAviso("resolvido")));
        st.contatos.push({
            id, numero, origem, cliente_id: cliente.id, assunto_id, responsavel_id: resp?.id ?? null, avisar_email: true,
            status: resolvido ? "resolvido" : falas.at(-1)[0] === "time" ? "aguardando_cliente" : falas.length === 1 ? "novo" : "aguardando_time",
            criado_em: iso(criado), resolvido_em: resolvido ? iso(criado + falas.length * passo) : null,
        });
    });
    return st;
}

const minusculo = (v) => v.toLocaleLowerCase("pt-BR");
const porOrdem = (x, y) => x.ordem - y.ordem;

/**
 * Responde às rotas /contatos. `ctx`:
 * - `st`: estado de contatosIniciais (é alterado aqui);
 * - `u`: quem pede: { id, nome, cliente, responde, administra } (`administra` é o Operador);
 * - `clientes`: [{ id, nome, email, empresa }]; `equipe`: quem responde contatos, [{ id, nome, cargos }];
 * - `pmsDoCliente(id)`: ids das PMs da carteira do cliente (a ordem desempata a entrega);
 * - `nomes`: id → nome de toda a equipe (o responsável pode ter perdido o cargo);
 * - `arquivos`: Map id do anexo → URL do arquivo (só nesta sessão do navegador); `limiteMb`;
 * - `erro(status, codigo, mensagem, campo?)`; `id()`; `agora()` opcional.
 * `corpo` pode ser FormData em POST /contatos (briefing com anexos) e em POST /contatos/:id/tramites (mensagem com anexos).
 */
export function rotearContatos(ctx, metodo, [, id, acao, sub], q, corpoBruto) {
    const { st, u, erro } = ctx;
    const formulario = corpoBruto instanceof FormData;
    const corpo = formulario ? Object.fromEntries(corpoBruto) : corpoBruto ?? {};
    // Campo de arquivo em branco chega como arquivo sem nome: não é anexo.
    const enviados = formulario ? corpoBruto.getAll("arquivo").filter((a) => a?.name) : [];
    const agora = ctx.agora?.() ?? Date.now();
    const agoraIso = new Date(agora).toISOString();
    const semPermissao = (m) => erro(403, "sem_permissao", m);
    const invalido = (campo, m) => erro(400, "validacao", m, campo);
    const transicao = (m) => erro(409, "transicao_invalida", m, "status");
    const naoEncontrado = (m) => erro(404, "nao_encontrado", m);

    const doContato = (cid) => st.tramites.filter((t) => t.contato_id === cid);
    const gravar = (c, t) => st.tramites.push({ id: ctx.id(), contato_id: c.id, criado_em: agoraIso, ...t });
    const falar = (c, texto, anexos = []) => gravar(c, {
        tipo: "mensagem", lado: u.cliente ? "cliente" : "time", autor_id: u.id, autor_nome: u.nome, corpo: texto, anexos,
        avisado_email: !u.cliente && c.avisar_email,
    });
    // A PM do cliente e o Operador respondem e transferem. Os outros só respondem o atendimento que receberam.
    const pmsDe = (clienteId) => ctx.pmsDoCliente?.(clienteId) ?? [];
    const cuidaDe = (clienteId) => !u.cliente && (!!u.administra || pmsDe(clienteId).includes(u.id));
    const podeResponder = (c) => u.cliente || cuidaDe(c.cliente_id) || (u.responde && c.responsavel_id === u.id);
    const podeDesignar = (c) => cuidaDe(c.cliente_id);
    const exigirResponder = (c) => {
        if (!podeResponder(c))
            throw semPermissao(motivoDoBloqueio({ respondeContatos: u.responde, temResponsavel: !!c.responsavel_id }));
    };

    // Contato do cliente chega na PM da carteira: com duas ou mais, na que tem menos contatos abertos
    // (empate: a ordem da carteira). Sem PM, fica sem responsável até a carteira ganhar uma.
    const abertosDe = (pid) => st.contatos.filter((c) => c.status !== "resolvido" && c.responsavel_id === pid).length;
    function entregarNaPm(c) {
        const pm = pmsDe(c.cliente_id).reduce((menor, p) => (menor === null || abertosDe(p) < abertosDe(menor) ? p : menor), null);
        if (pm) {
            c.responsavel_id = pm;
            gravar(c, entrou(ctx.nomes[pm]));
        }
    }
    for (const c of st.contatos)
        if (c.status !== "resolvido" && !c.responsavel_id)
            entregarNaPm(c);

    // ---------------------------------------------------------------- assuntos (lista do Operador)
    function assuntos() {
        const ativos = () => st.assuntos.filter((a) => a.ativo).sort(porOrdem);
        // Os ativos ficam de 1 a N; os desativados vão para o fim.
        const numerar = (lista) => [...lista, ...st.assuntos.filter((a) => !a.ativo).sort(porOrdem)].forEach((a, i) => { a.ordem = i + 1; });
        if (metodo === "GET" && !acao)
            return { dados: u.administra && q.get("incluir_inativos") === "true" ? [...st.assuntos].sort(porOrdem) : ativos() };
        if (!u.administra)
            throw semPermissao("Seu papel não tem permissão para esta ação.");
        if (metodo === "PUT" && acao === "ordem") {
            const ids = corpo.ids, atuais = ativos();
            if (!Array.isArray(ids) || ids.length !== atuais.length || !atuais.every((a) => ids.includes(a.id)))
                throw invalido("ids", "Envie todos os assuntos ativos, uma vez cada, na nova ordem.");
            numerar(ids.map((x) => atuais.find((a) => a.id === x)));
            return { dados: ativos() };
        }
        const alvo = metodo === "PATCH" ? st.assuntos.find((a) => a.id === acao) : null;
        if (!alvo && !(metodo === "POST" && !acao))
            throw naoEncontrado("Assunto não encontrado.");
        const novo = { ...(alvo ?? { prioridade: "normal", pede_briefing: false, ativo: true }) };
        if (!alvo || corpo.nome !== undefined) {
            novo.nome = String(corpo.nome ?? "").trim();
            if (novo.nome.length < 3 || novo.nome.length > 60)
                throw invalido("nome", "O nome do assunto precisa ter de 3 a 60 caracteres.");
            if (st.assuntos.some((a) => a !== alvo && minusculo(a.nome) === minusculo(novo.nome)))
                throw erro(409, "conflito", "Já existe um assunto com este nome.", "nome");
        }
        if (corpo.prioridade !== undefined && !PRIORIDADES_CONTATO.includes(corpo.prioridade))
            throw invalido("prioridade", `prioridade aceita: ${PRIORIDADES_CONTATO.join(", ")}.`);
        novo.prioridade = corpo.prioridade ?? novo.prioridade;
        for (const campo of ["pede_briefing", "ativo"])
            if (corpo[campo] !== undefined)
                novo[campo] = corpo[campo] === true;
        if (alvo?.ativo && !novo.ativo && ativos().length === 1)
            throw erro(409, "conflito", "Deixe pelo menos um assunto ativo: sem assunto, o cliente não abre contato.", "ativo");
        if (!alvo)
            st.assuntos.push(Object.assign(novo, { id: ctx.id(), ordem: st.assuntos.length + 1 }));
        const entra = alvo ?? novo, jaEstava = alvo?.ativo;
        Object.assign(entra, novo);
        // Assunto novo ou reativado entra no fim da lista.
        numerar(entra.ativo && !jaEstava ? [...ativos().filter((a) => a !== entra), entra] : ativos());
        return entra;
    }

    // ---------------------------------------------------------------- contatos
    function saida(c) {
        const falas = doContato(c.id).filter((t) => t.tipo !== "sistema");
        const { id: assunto_id, nome, prioridade, ordem } = st.assuntos.find((a) => a.id === c.assunto_id);
        return {
            id: c.id, numero: c.numero, origem: c.origem, status: c.status, assunto: { id: assunto_id, nome, prioridade, ordem },
            cliente: ctx.clientes.find((x) => x.id === c.cliente_id) ?? { id: c.cliente_id, nome: "Cliente", email: null, empresa: null },
            responsavel: c.responsavel_id ? { id: c.responsavel_id, nome: ctx.nomes[c.responsavel_id] ?? "Equipe" } : null,
            mensagem: falas[0]?.corpo || falas[0]?.anexos?.[0]?.nome_arquivo || null, tramites_qtd: falas.length, criado_em: c.criado_em, resolvido_em: c.resolvido_em,
            ultimo_tramite_em: falas.at(-1)?.criado_em ?? c.criado_em, respondido: falas.some((t) => t.lado === "time"),
            pode_responder: podeResponder(c), pode_designar: podeDesignar(c),
            sem_pm: !c.responsavel_id && !pmsDe(c.cliente_id).length,
            ...(u.cliente ? {} : { pms: pmsDe(c.cliente_id).map((pid) => ({ id: pid, nome: ctx.nomes[pid] ?? "Equipe" })) }),
        };
    }

    function listar() {
        const situacao = q.get("situacao") || "abertos";
        const busca = minusculo((q.get("busca") ?? "").trim());
        const resp = q.get("responsavel_id"), origem = q.get("origem"), assunto = q.get("assunto_id");
        const ordenar = q.get("ordenar") || "-criado_em";
        const sinal = ordenar.startsWith("-") ? -1 : 1;
        const valor = {
            numero: (x) => x.numero, nome: (x) => minusculo(x.cliente.nome), assunto: (x) => minusculo(x.assunto.nome), prioridade: (x) => x.assunto.ordem,
            responsavel: (x) => (x.responsavel ? minusculo(x.responsavel.nome) : null), criado_em: (x) => x.criado_em, ultimo_tramite_em: (x) => x.ultimo_tramite_em,
        }[ordenar.replace(/^-/, "")];
        if (!valor)
            throw invalido("ordenar", "ordenar aceita: numero, nome, assunto, prioridade, criado_em, ultimo_tramite_em, responsavel (com - para decrescente).");
        const dados = st.contatos.filter((c) => !u.cliente || c.cliente_id === u.id).map(saida)
            .filter((x) => (situacao === "todos" || (x.status === "resolvido") === (situacao === "resolvidos"))
            && (!assunto || x.assunto.id === assunto) && (!origem || x.origem === origem)
            && (!resp || (resp === "sem" ? !x.responsavel : x.responsavel?.id === resp))
            && (!busca || minusculo(`#${x.numero} ${x.cliente.nome} ${x.cliente.empresa ?? ""} ${x.assunto.nome}`).includes(busca)));
        dados.sort((x, y) => {
            const a = valor(x), b = valor(y);
            if ((a === null) !== (b === null))
                return a === null ? 1 : -1; // sem responsável fica por último nas duas direções
            const dif = a === null ? 0 : typeof a === "number" ? a - b : a.localeCompare(b, "pt-BR");
            return sinal * dif || y.numero - x.numero;
        });
        const inteiro = (nome, padrao) => Math.max(1, Number.parseInt(q.get(nome) ?? "", 10) || padrao);
        const pagina = inteiro("pagina", 1), por_pagina = Math.min(100, inteiro("por_pagina", 25));
        return { dados: dados.slice((pagina - 1) * por_pagina, pagina * por_pagina), pagina, por_pagina, total: dados.length };
    }

    function resumo() {
        const resolvidos = st.contatos.filter((c) => c.resolvido_em && Date.parse(c.resolvido_em) >= agora - 30 * DIA);
        const horas = resolvidos.map((c) => (Date.parse(c.resolvido_em) - Date.parse(c.criado_em)) / HORA);
        return {
            em_aberto: st.contatos.filter((c) => c.status !== "resolvido").length,
            aguardando_time: st.contatos.filter((c) => c.status === "novo" || c.status === "aguardando_time").length,
            resolvidos_30d: resolvidos.length,
            tempo_medio_resolucao_h: horas.length ? Math.round(horas.reduce((a, b) => a + b, 0) / horas.length) : null,
        };
    }

    function escolherResponsavel(valor) {
        if (valor && !ctx.equipe.some((p) => p.id === valor))
            throw invalido("responsavel_id", "Escolha alguém da equipe que responde contatos.");
        return valor || null;
    }

    /** Confere todos antes de guardar o primeiro: um arquivo recusado não deixa nada gravado. */
    function guardarAnexos() {
        if (enviados.length > MAX_ANEXOS_CONTATO)
            throw invalido("arquivo", `Envie até ${MAX_ANEXOS_CONTATO} arquivos por mensagem.`);
        for (const a of enviados) {
            const recusa = recusaDoAnexo(a, ctx.limiteMb);
            if (recusa)
                throw erro(recusa.status, recusa.codigo, recusa.mensagem, "arquivo");
        }
        return enviados.map((a) => {
            const anexo = { id: ctx.id(), nome_arquivo: a.name, tamanho_bytes: a.size, tipo_mime: a.type || "application/octet-stream" };
            ctx.arquivos.set(anexo.id, URL.createObjectURL(a));
            return anexo;
        });
    }

    function criar() {
        if (!u.cliente && !u.administra && !u.responde)
            throw semPermissao("Seu cargo não responde contatos.");
        const cliente_id = u.cliente ? u.id : corpo.cliente_id;
        if (!ctx.clientes.some((x) => x.id === cliente_id))
            throw invalido("cliente_id", "Escolha o cliente.");
        if (!u.cliente && !cuidaDe(cliente_id))
            throw semPermissao("Só a PM do cliente ou o Operador abre um contato com ele.");
        const assunto = st.assuntos.find((a) => a.id === corpo.assunto_id && a.ativo);
        if (!assunto)
            throw invalido("assunto_id", "Escolha o assunto.");
        // Cliente: o briefing vira a primeira mensagem, e só existe se o assunto pedir. Time: a mensagem é sempre obrigatória.
        const campo = u.cliente ? "briefing" : "mensagem";
        const pede = !u.cliente || assunto.pede_briefing;
        const texto = pede ? String(corpo[campo] ?? "").trim() : "";
        if (pede && texto.length < MIN_BRIEFING)
            throw invalido(campo, `Escreva ${u.cliente ? "o briefing" : "a mensagem"} (mínimo de ${MIN_BRIEFING} caracteres).`);
        const msg = mascararSegredos(texto);
        // Time: quem abre fica com o contato (o Operador também, mesmo sem cargo), ou já passa para outra pessoa.
        const responsavel = u.cliente ? null : corpo.responsavel_id === u.id ? u.id : escolherResponsavel(corpo.responsavel_id) ?? u.id;
        const anexos = pede ? guardarAnexos() : [];
        const c = {
            id: ctx.id(), numero: ++st.seq, origem: u.cliente ? "cliente" : "time", cliente_id, assunto_id: assunto.id, responsavel_id: responsavel,
            avisar_email: corpo.avisar_email !== false, status: u.cliente ? "novo" : "aguardando_cliente", criado_em: agoraIso, resolvido_em: null,
        };
        st.contatos.push(c);
        if (responsavel)
            gravar(c, entrou(ctx.nomes[responsavel] ?? u.nome));
        else
            entregarNaPm(c);
        if (pede)
            falar(c, msg.texto, anexos);
        return { ...saida(c), ...(msg.mascarado ? { aviso: AVISO_SEGREDO } : {}) };
    }

    function resolver(c) {
        c.status = "resolvido";
        c.resolvido_em = agoraIso;
        gravar(c, sistema("resolvido", textoDoAviso("resolvido")));
    }

    function escrever(c) {
        exigirResponder(c);
        if (c.status === "resolvido")
            throw transicao(u.cliente ? "Atendimento encerrado. Abra um novo contato para continuar." : "Atendimento encerrado. Reabra para continuar a conversa.");
        const msg = mascararSegredos(String(corpo.corpo ?? "").trim());
        if (!msg.texto && !enviados.length)
            throw invalido("corpo", "Escreva a mensagem ou anexe um arquivo.");
        // Responder não toma o atendimento: a PM e o Operador escrevem e o responsável continua o mesmo.
        falar(c, msg.texto, guardarAnexos());
        if (!u.cliente)
            c.status = "aguardando_cliente";
        else if (c.status !== "novo")
            c.status = "aguardando_time"; // enquanto ninguém do time respondeu, o contato continua novo
        if (!u.cliente && String(corpo.resolver) === "true")
            resolver(c);
        return { ...saida(c), ...(msg.mascarado ? { aviso: AVISO_SEGREDO } : {}) };
    }

    function designar(c) {
        if (!podeDesignar(c))
            throw semPermissao(SO_A_PM);
        if (c.status === "resolvido")
            throw transicao("Atendimento encerrado. Reabra para transferir.");
        // Sem responsável o contato voltaria para a PM na leitura seguinte: escolher alguém é obrigatório.
        const novo = escolherResponsavel(corpo.responsavel_id), antes = c.responsavel_id;
        if (!novo)
            throw invalido("responsavel_id", "Escolha quem fica com o atendimento.");
        if (novo === antes)
            return saida(c);
        c.responsavel_id = novo;
        const de = ctx.nomes[antes], para = ctx.nomes[novo];
        gravar(c, !antes ? entrou(para) : transferiu(u.nome, de, para));
        return saida(c);
    }

    function mudarSituacao(c) {
        if (u.cliente)
            throw semPermissao("Só a equipe encerra e reabre atendimentos.");
        exigirResponder(c);
        if ((c.status === "resolvido") === (acao === "resolver"))
            throw transicao(acao === "resolver" ? "O atendimento já está encerrado." : "O atendimento já está em aberto.");
        if (acao === "resolver")
            resolver(c);
        else {
            c.status = "aguardando_time";
            c.resolvido_em = null;
            gravar(c, sistema("reaberto", textoDoAviso("reaberto")));
        }
        return saida(c);
    }

    if (id === "assuntos")
        return assuntos();
    if (!id && metodo === "GET")
        return listar();
    if (!id && metodo === "POST")
        return criar();
    if (metodo === "GET" && !acao && !u.cliente) {
        if (id === "resumo")
            return resumo();
        if (id === "responsaveis")
            return { dados: ctx.equipe };
        if (id === "clientes")
            return { dados: ctx.clientes.filter((x) => cuidaDe(x.id)) }; // com quem esta pessoa pode abrir contato
    }
    const c = st.contatos.find((x) => x.id === id && (!u.cliente || x.cliente_id === u.id));
    if (!c)
        throw naoEncontrado("Contato não encontrado.");
    if (metodo === "GET" && !acao)
        return { contato: saida(c), tramites: doContato(c.id).sort((x, y) => x.criado_em.localeCompare(y.criado_em)) };
    if (metodo === "GET" && acao === "anexos") {
        const anexo = doContato(c.id).flatMap((t) => t.anexos ?? []).find((a) => a.id === sub);
        const url = anexo && ctx.arquivos.get(anexo.id);
        if (!url)
            throw naoEncontrado("Este arquivo só abre na mesma sessão em que foi enviado.");
        return { url, nome_arquivo: anexo.nome_arquivo };
    }
    if (metodo === "PATCH" && !acao)
        return designar(c);
    if (metodo === "POST" && acao === "tramites")
        return escrever(c);
    if (metodo === "POST" && (acao === "resolver" || acao === "reabrir"))
        return mudarSituacao(c);
    throw naoEncontrado("Rota não encontrada.");
}
