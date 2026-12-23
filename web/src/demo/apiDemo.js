// API de DEMONSTRAÇÃO: imita a API real (docs/api.md) dentro do navegador, com dados fictícios.
// Mesmas regras principais: perfis e visibilidade, transições de status, prazo em horas úteis
// (turnos, feriados, pausa em "Aguardando cliente", escalação), nota interna escondida
// do cliente, mascaramento de senhas/chaves e notificações. Os dados ficam no navegador (localStorage).
// Não substitui os testes da API real: serve para navegar e entender as telas.
import { regraDaAvaliacao } from "../../../compartilhado/avaliacao.js";
import { mensagemDaSugestao, sugestaoDeEmail } from "../../../compartilhado/emailDevolvido.js";
import { AVISO_SEGREDO, mascararSegredos } from "../../../compartilhado/mascarar.js";
import { DISTRIBUICAO_PADRAO, elegiveis, escolherResponsavel, validarDistribuicao } from "../../../compartilhado/distribuicao.js";
import {
    classificarSituacao, colunasDaReceita, dadosFalsos, fichaDaConsulta, MSG_CNPJ_INVALIDO, normalizarCnpj, raizCnpj,
} from "../../../compartilhado/cnpj.js";
import { prazoPassou } from "../../../compartilhado/prazos.js";
import { podeGerirClientes } from "../../../compartilhado/acesso.js";
import {
    acessoDocumentos, arvoreDoModelo, criaCiclo, idsDaSubarvore, listaDeNomes, mesmoNome, montarArvore, NOME_DOCUMENTO_MAX, NOME_PASTA_MAX,
    permissoesParaTela, validarNome,
} from "../../../compartilhado/documentos.js";
import { ErroApi } from "../api/cliente";
import { CAL, estadoInicial, VERSAO } from "./dados";
import { gerarSistema } from "./dadosSistema";
import { rotearClientes } from "./rotasClientes";
import { cargosDe, permissoesDe, respondeDe, rotearSistema } from "./rotasSistema";

const CHAVE = "suporte-demo-estado";
const OFFSET_MS = 3 * 3600_000; // America/Sao_Paulo (sem horário de verão desde 2019)
const NOME_NIVEL = { N1: "Básico", N2: "Intermediário", N3: "Avançado" };
const ABERTOS = ["novo", "em_atendimento", "aguardando_cliente"];
const arquivos = new Map(); // anexos desta sessão: id → URL do arquivo no navegador

// Carregado no fim do arquivo, depois de todas as funções estarem definidas.
let estado = undefined;

function carregar() {
    try {
        const salvo = localStorage.getItem(CHAVE);
        if (salvo) {
            const e = JSON.parse(salvo);
            if (e.versao === VERSAO)
                return e;
        }
    }
    catch { /* sem storage: começa do zero */ }
    const e = estadoInicial();
    estado = e;
    criarExemplos(e);
    const prazo = { N1: 1440, N2: 2880, N3: 4320 };
    e.sistema = gerarSistema(e, (inicio, nivel) => calcularVencimento(inicio, prazo[nivel], CAL));
    e.docs = documentosIniciais(e);
    return e;
}

function salvar() {
    try {
        localStorage.setItem(CHAVE, JSON.stringify(estado));
    }
    catch { /* segue só em memória */ }
}

export function recomecarDemonstracao() {
    try {
        localStorage.removeItem(CHAVE);
    }
    catch { /* ignora */ }
    arquivos.clear();
    estado = carregar();
    salvar();
}

const id = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
const agoraIso = () => new Date().toISOString();
const erro = (status, codigo, mensagem, campo) => new ErroApi(status, codigo, mensagem, campo);
const naoEncontrado = (m = "Não encontrado.") => erro(404, "nao_encontrado", m);
const semPermissao = (m = "Sem permissão para esta ação.") => erro(403, "sem_permissao", m);
const invalido = (campo, m) => erro(400, "validacao", m, campo);
const transicao = (m) => erro(409, "transicao_invalida", m, "status");
const naoReabre = () => erro(409, "reabertura_desativada", "Um atendimento encerrado não reabre. Abra um novo contato.");

// ---------------------------------------------------------------- horas úteis

const hm = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const diaLocal = (msLocal) => new Date(msLocal).toISOString().slice(0, 10);

function ehFeriado(cal, dia) {
    return estado.feriados.some((f) => f.calendario_id === cal && (f.data === dia || (f.recorrente_anual && f.data.slice(5) === dia.slice(5))));
}
function turnosDo(cal, dow) {
    return estado.turnos.filter((t) => t.calendario_id === cal && t.dia_semana === dow).map((t) => [hm(t.inicio), hm(t.fim)]).sort((a, b) => a[0] - b[0]);
}

/** Soma `minutos` úteis a partir de `inicio` (começa no próximo turno se estiver fora). */
function calcularVencimento(inicio, minutos, cal) {
    let restante = Math.max(minutos, 0);
    const local = inicio - OFFSET_MS;
    let dia = Date.UTC(new Date(local).getUTCFullYear(), new Date(local).getUTCMonth(), new Date(local).getUTCDate());
    for (let i = 0; i < 3660; i++, dia += 86_400_000) {
        if (ehFeriado(cal, diaLocal(dia)))
            continue;
        for (const [ini, fim] of turnosDo(cal, new Date(dia).getUTCDay())) {
            const a = Math.max(dia + ini * 60_000, local);
            const b = dia + fim * 60_000;
            if (b <= a)
                continue;
            const disp = (b - a) / 60_000;
            if (disp >= restante)
                return a + restante * 60_000 + OFFSET_MS;
            restante -= disp;
        }
    }
    throw erro(409, "configuracao_incompleta", "O calendário não tem turnos suficientes para calcular o prazo.");
}

function minutosUteis(de, ate, cal) {
    if (ate <= de)
        return 0;
    const l1 = de - OFFSET_MS, l2 = ate - OFFSET_MS;
    let total = 0;
    let dia = Date.UTC(new Date(l1).getUTCFullYear(), new Date(l1).getUTCMonth(), new Date(l1).getUTCDate());
    for (; dia <= l2; dia += 86_400_000) {
        if (ehFeriado(cal, diaLocal(dia)))
            continue;
        for (const [ini, fim] of turnosDo(cal, new Date(dia).getUTCDay())) {
            const a = Math.max(dia + ini * 60_000, l1), b = Math.min(dia + fim * 60_000, l2);
            if (b > a)
                total += (b - a) / 60_000;
        }
    }
    return Math.floor(total);
}

// ---------------------------------------------------------------- SLA, eventos e notificações

function politica(nivel, prioridade) {
    const p = estado.politicas.filter((x) => x.ativa && x.nivel === nivel && (x.prioridade === prioridade || x.prioridade === null))
        .sort((a, b) => (a.prioridade === null ? 1 : 0) - (b.prioridade === null ? 1 : 0))[0];
    if (!p)
        throw erro(409, "configuracao_incompleta", `Não há política de prazo ativa para o nível ${NOME_NIVEL[nivel]}.`);
    return p;
}

function evento(t, autor, tipo, de = null, para = null, dados = {}, quando = agoraIso()) {
    estado.eventos.push({ id: id(), ticket_id: t.id, autor_id: autor, tipo, de, para, dados, criado_em: quando });
}

function notificar(usuario, t, tipo, exceto) {
    if (!usuario || usuario === exceto)
        return;
    estado.notificacoes.push({ id: id(), usuario_id: usuario, ticket_id: t.id, tipo, lida: false, criado_em: agoraIso() });
}
/** Quem responde o chamado da fila: os membros com cargo de chamados ou, sem nenhum, todos da conta com esse cargo. */
const respondeChamados = (u) => !!u && respondeDe(estado.sistema, u).chamados;
const respondemNaFila = (filaId) => estado.usuarios.filter((x) => respondeChamados(x) && membro(x.id, filaId));
function notificarFila(t, filaId, tipo, exceto) {
    if (!estado.sistema)
        return; // ainda montando os chamados de exemplo
    const daFila = respondemNaFila(filaId);
    (daFila.length ? daFila : estado.usuarios.filter(respondeChamados)).forEach((x) => notificar(x.id, t, tipo, exceto));
}
// ---------------------------------------------------------------- distribuição automática (mesma regra da API)

const CHAVES_DIST = { modo: "geral.atribuicao_automatica", somente_online: "distribuicao.somente_online", limite_por_atendente: "distribuicao.limite_por_atendente", ao_escalar: "distribuicao.ao_escalar" };
function configDist() {
    const p = (estado.sistema?.politicas ?? {});
    const entrada = Object.fromEntries(Object.entries(CHAVES_DIST).filter(([, k]) => p[k] !== undefined).map(([c, k]) => [c, p[k]]));
    return validarDistribuicao(entrada).cfg ?? { ...DISTRIBUICAO_PADRAO };
}
const ABERTOS_DIST = ["novo", "em_atendimento", "aguardando_cliente"];
function candidatosDist(filaId) {
    return estado.membros.filter((m) => m.fila_id === filaId && m.ativo).map((m) => estado.usuarios.find((x) => x.id === m.usuario_id && x.ativo && x.perfil !== "cliente"))
        .filter((x) => !!x)
        .map((x) => ({
        id: x.id, nome: x.nome, status: (estado.sistema?.status[x.id] ?? "offline"), atende_chamados: !!estado.sistema && respondeChamados(x),
        abertos: estado.tickets.filter((t) => t.responsavel_id === x.id && ABERTOS_DIST.includes(t.status)).length,
        ultima_atribuicao: estado.eventos.filter((e) => e.tipo === "responsavel" && e.para === x.id).map((e) => e.criado_em).sort().pop() ?? null,
    }));
}
/** Entrega o chamado para alguém da fila. Devolve true se entregou. */
function distribuir(t, gatilho, cfg = configDist()) {
    if (t.responsavel_id || !ABERTOS_DIST.includes(t.status))
        return false;
    const quem = escolherResponsavel(candidatosDist(t.fila_id), cfg);
    if (!quem)
        return false;
    t.responsavel_id = quem.id;
    evento(t, null, "responsavel", null, quem.id, { automatico: true, modo: cfg.modo, gatilho, motivo: "Distribuição automática" });
    notificar(quem.id, t, "atribuido");
    return true;
}
/** Igual a devolverChamados (servidor/redistribuir.js): o que a pessoa não pode mais responder volta para a distribuição. */
function devolverChamados(autor, pessoaId, motivo) {
    const abertos = estado.tickets.filter((t) => t.responsavel_id === pessoaId && ABERTOS_DIST.includes(t.status));
    for (const t of abertos) {
        t.responsavel_id = null;
        evento(t, autor, "responsavel", pessoaId, null, { motivo });
        if (!distribuir(t, "saida"))
            notificarFila(t, t.fila_id, "chamado_aberto");
    }
}
function painelDist() {
    const cfg = configDist();
    return {
        pela_carteira: false, // a demonstração distribui só pela fila
        config: cfg,
        filas: estado.filas.filter((f) => f.ativa !== false).map((f) => {
            const cand = candidatosDist(f.id);
            const pode = new Set(elegiveis(cand, cfg).map((x) => x.id));
            const prox = escolherResponsavel(cand, cfg);
            return {
                id: f.id, nome: f.nome, nivel: f.nivel,
                sem_responsavel: estado.tickets.filter((t) => t.fila_id === f.id && !t.responsavel_id && ABERTOS_DIST.includes(t.status)).length,
                proximo: prox ? { id: prox.id, nome: prox.nome } : null,
                membros: cand.map((x) => ({ ...x, pode_receber: pode.has(x.id) })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
            };
        }),
    };
}

function notificarResponsavelOuFila(t, tipo, exceto) {
    if (t.responsavel_id)
        notificar(t.responsavel_id, t, tipo, exceto);
    else
        notificarFila(t, t.fila_id, tipo, exceto);
}
function notificarCliente(t, tipo) {
    const u = estado.usuarios.find((x) => x.id === t.aberto_por_id);
    if (u?.perfil === "cliente")
        notificar(u.id, t, tipo);
    else if (u) // aberto pelo time em nome da empresa
        estado.usuarios.filter((x) => x.perfil === "cliente" && x.ativo && x.empresa_cliente_id === t.empresa_cliente_id).forEach((x) => notificar(x.id, t, tipo));
}
const notificarOperador = (t, tipo) => estado.usuarios.filter((u) => u.perfil === "gestor" && u.ativo).forEach((u) => notificar(u.id, t, tipo));

function slaIniciar(t, agora, motivo, autor) {
    const p = politica(t.nivel, t.prioridade);
    const anterior = t.sla_vence_em;
    t.sla_inicio_em = new Date(agora).toISOString();
    t.consumidos = 0;
    t.sla_vence_em = new Date(calcularVencimento(agora, p.prazo_resolucao_min, p.calendario_id)).toISOString();
    t.sla_alerta_em = new Date(calcularVencimento(agora, Math.ceil(p.prazo_resolucao_min * p.alerta_percentual / 100), p.calendario_id)).toISOString();
    t.sla_pausado_em = null;
    t.sla_alerta_enviado = false;
    t.sla_vencido = false;
    if (anterior)
        evento(t, autor, "sla_recalculado", anterior, t.sla_vence_em, { motivo });
}
function slaPausar(t, agora) {
    if (t.sla_pausado_em || !t.sla_inicio_em)
        return;
    t.consumidos += minutosUteis(Date.parse(t.sla_inicio_em), agora, politica(t.nivel, t.prioridade).calendario_id);
    t.sla_pausado_em = new Date(agora).toISOString();
}
function slaRetomar(t, agora, autor) {
    if (!t.sla_pausado_em)
        return;
    const p = politica(t.nivel, t.prioridade);
    const anterior = t.sla_vence_em;
    t.sla_inicio_em = new Date(agora).toISOString();
    t.sla_vence_em = new Date(calcularVencimento(agora, Math.max(p.prazo_resolucao_min - t.consumidos, 0), p.calendario_id)).toISOString();
    if (!t.sla_alerta_enviado) {
        t.sla_alerta_em = new Date(calcularVencimento(agora, Math.max(Math.ceil(p.prazo_resolucao_min * p.alerta_percentual / 100) - t.consumidos, 0), p.calendario_id)).toISOString();
    }
    t.sla_pausado_em = null;
    evento(t, autor, "sla_recalculado", anterior, t.sla_vence_em, { motivo: "retomada" });
}

/** O "job de SLA": na API real roda a cada minuto no banco; aqui roda a cada chamada. */
function processarSla() {
    const agora = Date.now();
    for (const t of estado.tickets) {
        if (t.status !== "novo" && t.status !== "em_atendimento")
            continue;
        if (!t.sla_alerta_enviado && t.sla_alerta_em && Date.parse(t.sla_alerta_em) <= agora) {
            t.sla_alerta_enviado = true;
            evento(t, null, "sla_alerta");
            notificar(t.responsavel_id, t, "sla_alerta");
            notificarOperador(t, "sla_alerta");
        }
        if (!t.sla_vencido && t.sla_vence_em && Date.parse(t.sla_vence_em) <= agora) {
            t.sla_vencido = true;
            evento(t, null, "sla_vencido");
            notificar(t.responsavel_id, t, "sla_vencido");
            notificarOperador(t, "sla_vencido");
        }
    }
}

// ---------------------------------------------------------------- criação

function mascarar(texto, avisos) {
    const r = mascararSegredos(texto);
    if (r.mascarado)
        avisos.m = true;
    return r.texto;
}

function mudarStatus(t, autor, para, dados = {}, quando = agoraIso()) {
    evento(t, autor, "status", t.status, para, dados, quando);
    t.status = para;
}

/** Prioridade do chamado novo: a da categoria ou a de cliente top, igual à API. Sem nenhuma, Normal. */
function prioridadeDaCategoria(cat, empresaId) {
    const top = !!estado.empresas.find((e) => e.id === empresaId)?.helum_top;
    return (top && cat.prioridade_cliente_top) || cat.prioridade_padrao || "normal";
}

/** Endereços que recebem a resposta pública. A demonstração não manda e-mail: só finge o envio. */
function emailsDaResposta(t) {
    const cli = estado.usuarios.find((x) => x.id === t.aberto_por_id && x.perfil === "cliente" && x.ativo);
    return cli && (t.origem === "email" || estado.sistema?.politicas["email.notificar_resposta"] !== false) ? [cli.email] : [];
}

function mensagem(t, autor, tipo, corpo, mascarado = false, quando = agoraIso(), envio = {}) {
    const doTime = estado.usuarios.find((x) => x.id === autor)?.perfil !== "cliente";
    const m = { id: id(), ticket_id: t.id, autor_id: autor, tipo, corpo, corpo_mascarado: mascarado, criado_em: quando, origem: envio.origem ?? "tela",
        email_status: envio.email_status ?? (doTime && tipo === "publica" && emailsDaResposta(t).length ? "enviado" : null) };
    estado.mensagens.push(m);
    return m;
}

function novoTicket(dados) {
    const cat = estado.categorias.find((c) => c.id === dados.categoria_id);
    const iso = new Date(dados.quando).toISOString();
    const t = {
        id: id(), numero: ++estado.ultimoNumero, empresa_cliente_id: dados.empresa, aberto_por_id: dados.autor,
        assunto: dados.assunto, descricao: dados.descricao, categoria_id: cat.id, nivel: cat.nivel_padrao, fila_id: cat.fila_padrao_id,
        status: "novo", prioridade: dados.prioridade, responsavel_id: null, campos_extras: dados.extras, origem: dados.origem,
        sla_inicio_em: null, sla_vence_em: null, sla_alerta_em: null, sla_pausado_em: null, consumidos: 0, sla_alerta_enviado: false,
        sla_vencido: false, primeira_resposta_em: null, resolvido_em: null, fechado_em: null, motivo_fechamento: null, reaberto_qtd: 0,
        criado_em: iso, atualizado_em: iso,
    };
    estado.tickets.push(t);
    slaIniciar(t, dados.quando, "abertura", dados.autor);
    evento(t, dados.autor, "criado", null, "novo", { origem: dados.origem, ...(dados.origem === "email" ? { motivo: "Criado por e-mail enviado para cancelamento@suporte.exemplo.com" } : {}) }, iso);
    if (!distribuir(t, "abertura"))
        notificarFila(t, t.fila_id, "chamado_aberto", dados.autor);
    notificarCliente(t, "chamado_aberto");
    return t;
}

function criarExemplos(e) {
    const exemplos = e.__exemplos ?? [];
    delete e.__exemplos;
    for (const x of exemplos) {
        const inicio = Date.now() - x.minutos * 60_000;
        const t = novoTicket({ categoria_id: x.cat, empresa: x.emp, autor: x.por, assunto: x.assunto, descricao: x.descricao,
            prioridade: prioridadeDaCategoria(estado.categorias.find((k) => k.id === x.cat), x.emp), extras: x.extras ?? {}, origem: x.origem ?? "tela", quando: inicio });
        const depois = (min) => new Date(inicio + min * 60_000).toISOString();
        if (x.resp) {
            t.responsavel_id = x.resp;
            evento(t, x.resp, "responsavel", null, x.resp, {}, depois(20));
            mudarStatus(t, x.resp, "em_atendimento", { gatilho: "assumir" }, depois(20));
        }
        if (x.nota)
            mensagem(t, x.resp ?? null, "nota_interna", x.nota, false, depois(25));
        for (const [min, autor, corpo, envio] of x.conversa ?? [])
            mensagem(t, autor, "publica", corpo, false, depois(min), { origem: envio ? "tela" : "email", email_status: envio ?? null });
        if (x.conversa)
            t.primeira_resposta_em = depois(x.conversa[0][0]);
        if (x.pergunta) {
            mensagem(t, x.resp ?? null, "publica", x.pergunta, false, depois(30));
            t.primeira_resposta_em = depois(30);
            mudarStatus(t, x.resp ?? null, "aguardando_cliente", {}, depois(30));
            slaPausar(t, inicio + 30 * 60_000);
        }
        if (x.solucao) {
            mensagem(t, x.resp ?? null, "publica", x.solucao, false, depois(40));
            t.primeira_resposta_em = depois(40);
            t.resolvido_em = depois(40);
            mudarStatus(t, x.resp ?? null, "resolvido", {}, depois(40));
        }
        t.atualizado_em = depois(x.resp ? 40 : 0);
    }
    estado.notificacoes.forEach((n) => (n.lida = true)); // começa sem notificações pendentes
}

// ---------------------------------------------------------------- leitura

function usuario(uid) {
    const u = estado.usuarios.find((x) => x.id === uid && x.ativo);
    if (!u)
        throw erro(401, "nao_autenticado", "Usuário inativo.");
    return u;
}
const ehTime = (u) => u.perfil !== "cliente";
const ehOperador = (u) => u.perfil === "gestor";
const membro = (uid, fila) => estado.membros.some((m) => m.fila_id === fila && m.usuario_id === uid && m.ativo);

function visivel(u, t) {
    if (u.perfil === "gestor")
        return true;
    if (u.perfil === "cliente")
        return t.empresa_cliente_id === u.empresa_cliente_id && (t.aberto_por_id === u.id || estado.usuarios.find((x) => x.id === t.aberto_por_id)?.perfil !== "cliente");
    // Quem responde chamados (cargo Encarregado) vê todos; sem o cargo, os dele e os sem responsável das filas e da carteira dele (igual à API).
    if (respondeChamados(u) || permissoesDe(estado.sistema, u).permissoes.includes("chamados.ver_todos"))
        return true;
    return t.responsavel_id === u.id || (!t.responsavel_id && (membro(u.id, t.fila_id) || !!estado.sistema.carteira[t.empresa_cliente_id]?.includes(u.id)));
}
function ticket(u, tid) {
    const t = estado.tickets.find((x) => x.id === tid);
    if (!t || !visivel(u, t))
        throw naoEncontrado("Chamado não encontrado.");
    return t;
}
const nome = (uid) => estado.usuarios.find((x) => x.id === uid)?.nome ?? null;

function saida(t) {
    const ref = (lista, i) => (i ? { id: i, nome: lista.find((x) => x.id === i)?.nome ?? "" } : null);
    const empresa = estado.empresas.find((x) => x.id === t.empresa_cliente_id);
    return {
        id: t.id, numero: t.numero, assunto: t.assunto, descricao: t.descricao, status: t.status, prioridade: t.prioridade, nivel: t.nivel,
        fila: ref(estado.filas, t.fila_id), categoria: ref(estado.categorias, t.categoria_id),
        empresa_cliente: { ...ref(estado.empresas, t.empresa_cliente_id), id_externo: empresa?.id_externo ?? null, cnpj: empresa?.cnpj ?? null },
        aberto_por_id: t.aberto_por_id,
        aberto_por: t.aberto_por_id ? { id: t.aberto_por_id, nome: nome(t.aberto_por_id), id_externo: estado.usuarios.find((x) => x.id === t.aberto_por_id)?.id_externo ?? null } : null,
        responsavel: t.responsavel_id ? { id: t.responsavel_id, nome: nome(t.responsavel_id) } : null,
        campos_extras: t.campos_extras, origem: t.origem,
        // Dados de exemplo: a demonstração não recebe e-mail nem fala com o Helum (decisão 0028).
        email_origem: t.origem === "email" ? estado.usuarios.find((x) => x.id === t.aberto_por_id)?.email ?? null : null, cliente_top: !!empresa?.helum_top,
        sla: { vence_em: t.sla_vence_em, pausado: t.sla_pausado_em !== null, alerta: t.sla_alerta_enviado, vencido: t.sla_vencido },
        primeira_resposta_em: t.primeira_resposta_em, resolvido_em: t.resolvido_em, fechado_em: t.fechado_em,
        motivo_fechamento: t.motivo_fechamento, reaberto_qtd: t.reaberto_qtd, criado_em: t.criado_em, atualizado_em: t.atualizado_em,
    };
}

/** O cliente não recebe o CNPJ, o e-mail de origem nem se é cliente top; o prazo, só se a conta mostra (cliente.ver_prazo). */
function saidaPara(u, t) {
    const completo = saida(t);
    if (u.perfil !== "cliente")
        return completo;
    const { email_origem, cliente_top, ...r } = completo;
    const { cnpj, ...empresa_cliente } = r.empresa_cliente;
    r.empresa_cliente = empresa_cliente;
    return estado.sistema.politicas["cliente.ver_prazo"] ? r
        : { ...r, sla: { vence_em: null, pausado: r.sla.pausado, alerta: false, vencido: false } };
}

function detalhe(u, t) {
    const cliente = u.perfil === "cliente";
    const mensagens = estado.mensagens.filter((m) => m.ticket_id === t.id && !(cliente && m.tipo === "nota_interna"))
        .sort((a, b) => a.criado_em.localeCompare(b.criado_em))
        .map(({ email_status = null, ...m }) => ({ ...m, ...(cliente ? {} : { email_status }), autor_nome: nome(m.autor_id), autor_perfil: estado.usuarios.find((x) => x.id === m.autor_id)?.perfil ?? null }));
    const anexos = estado.anexos.filter((a) => {
        if (a.ticket_id !== t.id)
            return false;
        if (!cliente)
            return true;
        const m = estado.mensagens.find((x) => x.id === a.mensagem_id);
        return m?.tipo !== "nota_interna" && (a.mensagem_id !== null || a.enviado_por_id === u.id);
    });
    const base = { ...saidaPara(u, t), mensagens, anexos };
    if (cliente) {
        const pol = estado.sistema.politicas;
        return { ...base, avaliacao: regraDaAvaliacao(pol, t), pode_encerrar: pol["cliente.pode_encerrar"] && ABERTOS.includes(t.status), ...(pol["cliente.ver_historico_status"] ? {
            historico_status: estado.eventos.filter((e) => e.ticket_id === t.id && e.tipo === "status").sort((a, b) => a.criado_em.localeCompare(b.criado_em))
                .map(({ id, de, para, criado_em }) => ({ id, de, para, criado_em })),
        } : {}) };
    }
    const eventos = estado.eventos.filter((e) => e.ticket_id === t.id).sort((a, b) => a.criado_em.localeCompare(b.criado_em))
        .map((e) => ({ ...e, autor_nome: nome(e.autor_id) }));
    const pode_responder = respondeChamados(u);
    const pode_designar = ABERTOS.includes(t.status) && (u.perfil !== "atendente" || pode_responder);
    const designaveis = !pode_designar ? [] : estado.usuarios.filter(respondeChamados)
        .map((x) => ({ id: x.id, nome: x.nome, na_carteira: !!estado.sistema.carteira[t.empresa_cliente_id]?.includes(x.id), cargos: cargosDe(estado.sistema, x.id).map((g) => g.nome) })).sort((a, b) => Number(b.na_carteira) - Number(a.na_carteira) || a.nome.localeCompare(b.nome, "pt-BR"));
    return { ...base, eventos, pode_responder, pode_designar, designaveis, emails_da_resposta: emailsDaResposta(t) };
}

function listar(u, q) {
    const p = Object.fromEntries(q.entries());
    let lista = estado.tickets.filter((t) => visivel(u, t));
    if (p.situacao === "abertos")
        lista = lista.filter((t) => t.status !== "fechado");
    if (p.situacao === "fechados")
        lista = lista.filter((t) => t.status === "fechado");
    // Para a plataforma achar o chamado: número e os códigos dela (id_externo), como na API.
    if (p.numero) {
        if (!/^#?\d{1,9}$/.test(p.numero))
            throw invalido("numero", "numero precisa ser o número do chamado (ex.: 123).");
        lista = lista.filter((t) => t.numero === Number(p.numero.replace(/^#/, "")));
    }
    if (p.cliente_id_externo)
        lista = lista.filter((t) => estado.usuarios.find((x) => x.id === t.aberto_por_id)?.id_externo === p.cliente_id_externo);
    if (p.empresa_id_externo)
        lista = lista.filter((t) => estado.empresas.find((x) => x.id === t.empresa_cliente_id)?.id_externo === p.empresa_id_externo);
    if (p.atribuicao === "sem_responsavel")
        lista = lista.filter((t) => !t.responsavel_id);
    if (p.atribuicao === "com_responsavel")
        lista = lista.filter((t) => !!t.responsavel_id);
    for (const campo of ["status", "nivel", "prioridade", "origem", "fila_id", "responsavel_id", "empresa_cliente_id", "categoria_id"]) {
        if (p[campo])
            lista = lista.filter((t) => String(t[campo]) === p[campo]);
    }
    if (p.sla === "vencido")
        lista = lista.filter((t) => t.sla_vencido);
    if (p.sla === "alerta")
        lista = lista.filter((t) => t.sla_alerta_enviado && !t.sla_vencido);
    if (p.sla === "no_prazo")
        lista = lista.filter((t) => !t.sla_alerta_enviado && !t.sla_vencido);
    if (p.busca) {
        const b = p.busca.toLowerCase().replace(/^#/, "");
        lista = lista.filter((t) => t.assunto.toLowerCase().includes(b) || String(t.numero) === b);
    }
    const ordem = p.ordenar ?? "sla_vence_em";
    const desc = ordem.startsWith("-");
    const campo = (desc ? ordem.slice(1) : ordem);
    const peso = { baixa: 0, normal: 1, alta: 2, urgente: 3, critica: 4 };
    // Mesmas colunas de GET /tickets na API.
    const ORDENAVEIS = {
        sla_vence_em: (t) => t.sla_vence_em, criado_em: (t) => t.criado_em, atualizado_em: (t) => t.atualizado_em, numero: (t) => t.numero,
        prioridade: (t) => peso[t.prioridade], cliente: (t) => nome(t.aberto_por_id)?.toLowerCase() ?? null,
        assunto: (t) => t.assunto.toLowerCase(), responsavel: (t) => nome(t.responsavel_id)?.toLowerCase() ?? null,
    };
    const valorOrdem = ORDENAVEIS[campo];
    if (!valorOrdem)
        throw invalido("ordenar", `ordenar aceita: ${Object.keys(ORDENAVEIS).join(", ")} (com - para decrescente).`);
    lista.sort((a, b) => {
        const va = valorOrdem(a), vb = valorOrdem(b);
        if (va !== vb) {
            if (va === null)
                return 1;
            if (vb === null)
                return -1;
            return (va < vb ? -1 : 1) * (desc ? -1 : 1);
        }
        return peso[b.prioridade] - peso[a.prioridade] || a.numero - b.numero;
    });
    const pagina = Math.max(1, Number(p.pagina) || 1), porPagina = Math.min(100, Math.max(1, Number(p.por_pagina) || 25));
    return { dados: lista.slice((pagina - 1) * porPagina, pagina * porPagina).map((t) => saidaPara(u, t)), pagina, por_pagina: porPagina, total: lista.length };
}
const txt = (c, campo, min = 1, max = 20000, obrigatorio = true) => {
    const v = c[campo];
    if (v === undefined || v === null || v === "") {
        if (obrigatorio)
            throw invalido(campo, `O campo ${campo} é obrigatório.`);
        return undefined;
    }
    if (typeof v !== "string")
        throw invalido(campo, `O campo ${campo} precisa ser texto.`);
    const s = v.trim();
    if (s.length < min)
        throw invalido(campo, `O campo ${campo} precisa ter pelo menos ${min} caracteres.`);
    if (s.length > max)
        throw invalido(campo, `O campo ${campo} pode ter no máximo ${max} caracteres.`);
    return s;
};
const comAviso = (o, avisos) => (avisos.m ? { ...o, aviso: AVISO_SEGREDO } : o);

function abrirChamado(u, c) {
    const cat = estado.categorias.find((x) => x.id === c.categoria_id && x.ativa);
    if (!cat)
        throw invalido("categoria_id", "Categoria não encontrada.");
    const avisos = { m: false };
    const assunto = mascarar(txt(c, "assunto", 5, 150), avisos);
    const descricao = mascarar(txt(c, "descricao", 10), avisos);
    const extras = {};
    for (const [k, v] of Object.entries(c.campos_extras ?? {}))
        if (v)
            extras[k] = mascarar(String(v), avisos);
    for (const s of cat.campos_extras_schema)
        if (s.obrigatorio && !extras[s.chave])
            throw invalido(`campos_extras.${s.chave}`, `O campo ${s.rotulo} é obrigatório.`);
    const empresa = u.perfil === "cliente" ? u.empresa_cliente_id : String(c.empresa_cliente_id ?? "");
    if (!estado.empresas.some((e) => e.id === empresa))
        throw invalido("empresa_cliente_id", "Empresa cliente não encontrada.");
    const prioridade = (u.perfil !== "cliente" && c.prioridade) || prioridadeDaCategoria(cat, empresa);
    const t = novoTicket({ categoria_id: cat.id, empresa, autor: u.id, assunto, descricao, prioridade, extras, origem: "tela", quando: Date.now() });
    return comAviso({ id: t.id, numero: t.numero, status: t.status, nivel: t.nivel, prioridade: t.prioridade, fila: saida(t).fila, sla_vence_em: saidaPara(u, t).sla.vence_em, criado_em: t.criado_em }, avisos);
}

function escalar(u, t, nivel, motivoBruto) {
    if (!motivoBruto)
        throw invalido("motivo", "O motivo da escalação é obrigatório.");
    if (t.status !== "novo" && t.status !== "em_atendimento")
        throw transicao("Só é possível escalar chamados Novo ou Em atendimento.");
    if (nivel === t.nivel)
        throw invalido("nivel", "O chamado já está neste nível.");
    const fila = estado.filas.filter((f) => f.nivel === nivel && f.ativa).sort((a, b) => a.nome.localeCompare(b.nome))[0];
    if (!fila)
        throw erro(409, "configuracao_incompleta", `Não há fila ativa para o nível ${NOME_NIVEL[nivel]}.`);
    const avisos = { m: false };
    const motivo = mascarar(motivoBruto, avisos);
    const anterior = t.nivel;
    t.nivel = nivel;
    t.fila_id = fila.id;
    if (t.responsavel_id)
        evento(t, u.id, "responsavel", t.responsavel_id, null, { motivo: "escalacao" });
    t.responsavel_id = null;
    slaIniciar(t, Date.now(), "escalacao", u.id);
    mensagem(t, u.id, "nota_interna", `Escalado de ${NOME_NIVEL[anterior]} para ${NOME_NIVEL[nivel]}. Motivo: ${motivo}`, avisos.m);
    evento(t, u.id, "nivel", anterior, nivel, { motivo });
    const cfg = configDist();
    if (!(cfg.ao_escalar && distribuir(t, "escalacao", cfg)))
        notificarFila(t, fila.id, "escalado", u.id);
}

function exigirRespondeChamados(u, m = "Só quem tem o cargo Encarregado responde chamados.") {
    if (!respondeChamados(u))
        throw semPermissao(m);
}
function atribuir(u, t, novo) {
    if (!ABERTOS.includes(t.status))
        throw transicao("Só é possível atribuir chamados abertos.");
    if (novo) {
        if (!respondeChamados(estado.usuarios.find((x) => x.id === novo)))
            throw invalido("responsavel_id", "Escolha alguém ativo da equipe com o cargo Encarregado.");
    }
    evento(t, u.id, "responsavel", t.responsavel_id, novo);
    t.responsavel_id = novo;
    notificar(novo, t, "atribuido", u.id);
}

function acaoTicket(u, t, acao, c) {
    const agora = Date.now();
    switch (acao) {
        case "assumir": {
            if (!ehTime(u))
                throw semPermissao("Só a equipe assume chamados.");
            exigirRespondeChamados(u, "Só quem tem o cargo Encarregado assume chamados.");
            if (!ABERTOS.includes(t.status))
                throw transicao("Só é possível assumir chamados abertos.");
            if (t.responsavel_id !== u.id) {
                evento(t, u.id, "responsavel", t.responsavel_id, u.id);
                t.responsavel_id = u.id;
            }
            if (t.status === "novo")
                mudarStatus(t, u.id, "em_atendimento", { gatilho: "assumir" });
            return saida(t);
        }
        case "escalar": {
            if (!ehTime(u))
                throw semPermissao();
            if (u.perfil === "atendente")
                exigirRespondeChamados(u);
            escalar(u, t, c.nivel, txt(c, "motivo", 1, 2000, false));
            return saida(t);
        }
        case "mensagens": {
            const tipo = c.tipo ?? "publica";
            if (u.perfil === "cliente" && tipo === "nota_interna")
                throw semPermissao();
            if (u.perfil !== "cliente" && tipo === "publica")
                exigirRespondeChamados(u);
            if (t.status === "fechado")
                throw transicao("Chamado fechado. Abra um novo chamado.");
            if (u.perfil === "cliente" && t.status === "resolvido")
                throw naoReabre();
            const avisos = { m: false };
            const corpo = mascarar(txt(c, "corpo"), avisos);
            const m = mensagem(t, u.id, tipo, corpo, avisos.m);
            for (const aid of c.anexo_ids ?? []) {
                const a = estado.anexos.find((x) => x.id === aid && x.ticket_id === t.id && x.mensagem_id === null && x.enviado_por_id === u.id);
                if (!a)
                    throw invalido("anexo_ids", "Anexo inválido ou já usado.");
                a.mensagem_id = m.id;
            }
            evento(t, u.id, "mensagem", null, null, { mensagem_id: m.id, tipo });
            if (u.perfil === "cliente") {
                if (t.status === "aguardando_cliente") {
                    mudarStatus(t, u.id, "em_atendimento", { gatilho: "mensagem_cliente" });
                    slaRetomar(t, agora, u.id);
                }
                notificarResponsavelOuFila(t, "mensagem_cliente", u.id);
            }
            else if (tipo === "publica") {
                t.primeira_resposta_em ??= agoraIso();
                if (t.status === "novo")
                    mudarStatus(t, u.id, "em_atendimento", { gatilho: "primeira_resposta" });
                notificarCliente(t, "mensagem_publica");
                if (c.aguardar_cliente === true) {
                    if (t.status !== "em_atendimento")
                        throw transicao("Só é possível aguardar o cliente em chamados Em atendimento.");
                    mudarStatus(t, u.id, "aguardando_cliente");
                    slaPausar(t, agora);
                    notificarCliente(t, "aguardando_cliente");
                }
            }
            return comAviso({ mensagem: m, status_ticket: t.status }, avisos);
        }
        case "resolver": {
            if (!ehTime(u))
                throw semPermissao();
            exigirRespondeChamados(u);
            if (t.status !== "em_atendimento")
                throw transicao("Só chamados Em atendimento podem ser resolvidos.");
            const foraDoPrazo = prazoPassou(t.sla_vence_em);
            const porque = txt(c, "justificativa", 1, 1000, false);
            if (foraDoPrazo && !porque && estado.sistema.politicas["atendente.justificar_prazo_vencido"])
                throw invalido("justificativa", "O prazo deste chamado venceu. Escreva a justificativa (só a equipe vê).");
            const avisos = { m: false };
            if (foraDoPrazo && porque)
                mensagem(t, u.id, "nota_interna", `Resolvido fora do prazo. Justificativa: ${mascarar(porque, avisos)}`, avisos.m);
            mensagem(t, u.id, "publica", mascarar(txt(c, "mensagem"), avisos), avisos.m);
            t.primeira_resposta_em ??= agoraIso();
            t.resolvido_em = agoraIso();
            mudarStatus(t, u.id, "resolvido", foraDoPrazo && porque ? { motivo: `Fora do prazo: ${porque}` } : {});
            notificarCliente(t, "resolvido");
            return comAviso(saida(t), avisos);
        }
        case "confirmar": {
            if (u.perfil !== "cliente")
                throw semPermissao("Só o cliente confirma a solução.");
            if (t.status !== "resolvido")
                throw transicao("Só chamados Resolvidos podem ser confirmados.");
            t.fechado_em = agoraIso();
            t.motivo_fechamento = "confirmado_pelo_cliente";
            mudarStatus(t, u.id, "fechado");
            notificarResponsavelOuFila(t, "confirmado", u.id);
            return saida(t);
        }
        case "encerrar": {
            if (u.perfil !== "cliente")
                throw semPermissao("Só o cliente encerra por aqui. A equipe usa PATCH /tickets/:id.");
            if (!estado.sistema.politicas["cliente.pode_encerrar"])
                throw erro(409, "desativado", "O encerramento pelo cliente está desligado nesta conta.");
            if (!ABERTOS.includes(t.status))
                throw transicao("Só é possível encerrar chamados abertos.");
            t.fechado_em = agoraIso();
            t.motivo_fechamento = "encerrado_pelo_cliente";
            mudarStatus(t, u.id, "fechado", { motivo: "Encerrado pelo cliente, sem resolução" });
            notificarResponsavelOuFila(t, "encerrado_pelo_cliente", u.id);
            return saida(t);
        }
        case "reabrir": {
            throw naoReabre();
        }
    }
    throw naoEncontrado("Rota não encontrada.");
}

function alterarTicket(u, t, c) {
    if (u.perfil === "cliente") {
        if ("status" in c)
            throw transicao("O cliente só pode confirmar a solução.");
        throw semPermissao();
    }
    const status = c.status;
    // Quem administra organiza a fila (nível, prioridade, responsável); o atendente precisa do cargo.
    if (u.perfil === "atendente" || (status && status !== t.status && status !== "fechado"))
        exigirRespondeChamados(u);
    const motivo = txt(c, "motivo", 1, 2000, false);
    if (status && status !== t.status) {
        if (t.status === "novo" && status === "em_atendimento")
            mudarStatus(t, u.id, status);
        else if (t.status === "em_atendimento" && status === "aguardando_cliente") {
            mudarStatus(t, u.id, status);
            slaPausar(t, Date.now());
            notificarCliente(t, "aguardando_cliente");
        }
        else if (status === "fechado" && t.status !== "fechado") {
            // Como a API real: exige a permissão chamados.encerrar do papel.
            if (!permissoesDe(estado.sistema, u).permissoes.includes("chamados.encerrar"))
                throw semPermissao("Seu papel não tem permissão para encerrar chamados.");
            if (!motivo)
                throw invalido("motivo", "O motivo do encerramento é obrigatório.");
            t.fechado_em = agoraIso();
            t.motivo_fechamento = motivo;
            mudarStatus(t, u.id, "fechado", { motivo });
            notificarCliente(t, "fechado");
        }
        else
            throw transicao(`Transição de ${t.status} para ${status} não permitida. Use resolver ou confirmar quando for o caso.`);
    }
    if (c.nivel && c.nivel !== t.nivel)
        escalar(u, t, c.nivel, motivo);
    if (c.prioridade && c.prioridade !== t.prioridade) {
        evento(t, u.id, "prioridade", t.prioridade, c.prioridade);
        t.prioridade = c.prioridade;
    }
    if (c.responsavel_id !== undefined && c.responsavel_id !== t.responsavel_id)
        atribuir(u, t, c.responsavel_id);
    return saida(t);
}

async function enviarAnexos(u, t, form) {
    if (t.status === "fechado")
        throw transicao("Chamado fechado.");
    const lista = form.getAll("arquivo").filter((a) => a instanceof File);
    if (!lista.length)
        throw invalido("arquivo", "Nenhum arquivo enviado.");
    const limite = estado.config.tamanho_max_anexo_mb * 1024 * 1024;
    for (const a of lista) {
        if (a.size > limite)
            throw erro(413, "anexo_grande_demais", `O arquivo ${a.name} passa do limite de ${estado.config.tamanho_max_anexo_mb} MB.`, "arquivo");
        if (/\.(exe|bat|cmd|com|msi|scr|dll|ps1|vbs|js|jar|sh|apk)$/i.test(a.name))
            throw invalido("arquivo", `Tipo de arquivo não aceito: ${a.name}.`);
    }
    const dados = lista.map((a) => {
        const anexo = { id: id(), ticket_id: t.id, mensagem_id: null, nome_arquivo: a.name, tamanho_bytes: a.size, tipo_mime: a.type || "application/octet-stream", criado_em: agoraIso(), enviado_por_id: u.id };
        estado.anexos.push(anexo);
        arquivos.set(anexo.id, URL.createObjectURL(a));
        return anexo;
    });
    return { dados };
}
const RECURSO = {
    filas: "filas", categorias: "categorias", "politicas-sla": "politicas", calendarios: "calendarios", feriados: "feriados", "respostas-padrao": "respostas",
};

function crud(u, metodo, recurso, rid, c, q) {
    const col = RECURSO[recurso];
    const lista = estado[col];
    const leituraTime = ["filas", "politicas-sla", "respostas-padrao"].includes(recurso);
    if (metodo === "GET") {
        if (!(leituraTime ? ehTime(u) : ehOperador(u)))
            throw semPermissao();
        const cal = q.get("calendario_id");
        return { dados: lista.filter((x) => !(recurso === "feriados" && cal) || x.calendario_id === cal) };
    }
    if (!ehOperador(u))
        throw semPermissao();
    if (metodo === "POST") {
        if (recurso === "calendarios" && c.padrao)
            estado.calendarios.forEach((x) => (x.padrao = false));
        const novo = { ativa: true, ...c, id: id() };
        lista.push(novo);
        return novo;
    }
    const item = lista.find((x) => x.id === rid);
    if (!item)
        throw naoEncontrado();
    if (metodo === "PATCH") {
        if (recurso === "calendarios" && c.padrao)
            estado.calendarios.forEach((x) => (x.padrao = false));
        Object.assign(item, c, { id: rid });
        return item;
    }
    if (metodo === "DELETE" && (recurso === "feriados" || recurso === "respostas-padrao")) {
        lista.splice(lista.indexOf(item), 1);
        return null;
    }
    throw naoEncontrado("Rota não encontrada.");
}

// ---------------------------------------------------------------- CNPJ (mesmas regras da API: servidor/rotas/cnpj.js)
// Consulta falsa e determinística (compartilhado/cnpj.js › dadosFalsos, sem rede): raiz "99" = BAIXADA,
// raiz "98" = MEI. Só na demonstração: raiz "97" simula a Receita fora do ar (502 servico_cnpj).

const LIMITE_ATUALIZAR = 5;
const atualizacoesReceita = []; // horários dos "Atualizar da Receita" (5 por hora por conta)

function consultaFalsa(cnpj) {
    if (raizCnpj(cnpj).startsWith("97"))
        return null;
    return dadosFalsos(cnpj);
}
const foraDoAr = (campo) => erro(502, "servico_cnpj", campo === "nome"
    ? "Não conseguimos consultar a Receita agora. Informe o nome de usuário para cadastrar assim mesmo."
    : "Não conseguimos consultar a Receita agora. Tente de novo em alguns minutos.", campo);

/** CNPJ do corpo: obrigatório (400 validacao) e com dígitos válidos (400 cnpj_invalido). */
function cnpjDoCorpo(c, obrigatorio = true) {
    if (c.cnpj === undefined || c.cnpj === null || c.cnpj === "") {
        if (obrigatorio)
            throw invalido("cnpj", "Informe o CNPJ.");
        return null;
    }
    const n = normalizarCnpj(String(c.cnpj));
    if (!n)
        throw erro(400, "cnpj_invalido", MSG_CNPJ_INVALIDO, "cnpj");
    return n;
}

function exigirRegular(dados) {
    if (estado.config.bloquear_cnpj_irregular && classificarSituacao(dados?.situacao_cadastral) === "irregular")
        throw erro(409, "cnpj_irregular", `A Receita mostra este CNPJ como ${String(dados.situacao_cadastral).toLowerCase()}. A sua empresa bloqueia CNPJ irregular.`, "cnpj");
}

function responsavelDoCorpo(c) {
    const r = {};
    for (const k of ["responsavel_nome", "responsavel_email", "responsavel_telefone"]) {
        if (c[k] === undefined)
            continue;
        const v = c[k] === null ? "" : String(c[k]).trim();
        if (k === "responsavel_email" && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
            throw invalido(k, "E-mail inválido.");
        if (k === "responsavel_telefone" && v && !/^[\d\s()+-]{8,40}$/.test(v))
            throw invalido(k, "Telefone inválido. Use só números, espaços, parênteses e hífen.");
        r[k] = v || null;
    }
    return r;
}

function gravarReceita(alvo, dados) {
    Object.assign(alvo, colunasDaReceita(dados), { dados_receita_em: agoraIso() });
}

const fichaDe = (x) => ({
    id: x.id, id_externo: x.id_externo, nome: x.nome, ativa: x.ativa, cnpj_origem: x.cnpj_origem ?? null, cnpj: x.cnpj ?? null,
    razao_social: x.razao_social ?? null, nome_fantasia: x.nome_fantasia ?? null, situacao_cadastral: x.situacao_cadastral ?? null,
    situacao: classificarSituacao(x.situacao_cadastral), situacao_em: x.situacao_em ?? null, cnae_principal: x.cnae_principal ?? null,
    porte: x.porte ?? null, capital_social: x.capital_social ?? null, natureza_juridica: x.natureza_juridica ?? null, endereco: x.endereco ?? null,
    telefone_receita: x.telefone_receita ?? null, email_receita: x.email_receita ?? null, dados_receita_em: x.dados_receita_em ?? null,
    responsavel_nome: x.responsavel_nome ?? null, responsavel_email: x.responsavel_email ?? null, responsavel_telefone: x.responsavel_telefone ?? null,
    colaborador_responsavel_id: x.colaborador_responsavel_id ?? null,
    colaborador_responsavel_nome: x.colaborador_responsavel_id ? nome(x.colaborador_responsavel_id) : null,
});

function fichaConta() {
    const s = estado.sistema.conta;
    const { id: _i, id_externo: _e, ativa: _a, cnpj_origem: _o, colaborador_responsavel_id: _c, colaborador_responsavel_nome: _n, ...resto } = fichaDe({ ...s, id: estado.conta.id });
    return { id: estado.conta.id, ...resto, nome: s.nome, nicho: s.nicho ?? null };
}

function consumirAtualizacao() {
    const limite = Date.now() - 3600_000;
    while (atualizacoesReceita.length && atualizacoesReceita[0] < limite)
        atualizacoesReceita.shift();
    if (atualizacoesReceita.length >= LIMITE_ATUALIZAR)
        throw erro(429, "limite_tentativas", "Muitas consultas. Espere alguns minutos e tente de novo.");
    atualizacoesReceita.push(Date.now());
}

/** Link do convite de demonstração (a demonstração não manda e-mail nem aceita o convite). */
function linkDemo(token) {
    const base = typeof location !== "undefined" && location.origin && location.origin !== "null" ? location.origin : "https://exemplo.com";
    return `${base}/?convite=${token}`;
}

function situacaoConvite(v) {
    if (v.aceito_em)
        return "aceito";
    if (v.revogado_em)
        return "revogado";
    return Date.parse(v.expira_em) <= Date.now() ? "vencido" : "pendente";
}

/** Rotas do CNPJ, dos acessos de clientes (convites) e da conta. Devolve undefined quando a rota não é daqui. */
function rotearCnpj(u, metodo, partes, c) {
    const [a, b, d, e] = partes;
    const ps = permissoesDe(estado.sistema, u);
    const tem = (perm) => u.perfil !== "cliente" && ps.permissoes.includes(perm);
    const exigirPerm = (perm) => { if (!tem(perm)) throw semPermissao("Seu papel não tem permissão para esta ação."); };
    // Só o Operador da conta (papel "Dono"): conta, "Atualizar da Receita" e acessos de clientes (decisão 0018).
    const soOperador = () => { if (u.perfil === "cliente" || !podeGerirClientes(ps.papel)) throw semPermissao("Só o Operador da conta faz isso."); };
    const empresa = (eid) => {
        const x = estado.empresas.find((y) => y.id === eid);
        if (!x)
            throw naoEncontrado("Empresa cliente não encontrada.");
        return x;
    };
    const repetido = (cnpj, exceto) => estado.empresas.some((x) => x.cnpj === cnpj && x.id !== exceto);

    // Consulta antes de cadastrar (equipe com clientes.editar): a ficha completa da Receita (fichaDaConsulta).
    if (a === "cnpj" && b === "consultar" && metodo === "POST") {
        exigirPerm("clientes.editar");
        const n = cnpjDoCorpo(c);
        const dados = consultaFalsa(n);
        if (!dados)
            throw foraDoAr();
        return fichaDaConsulta(dados);
    }
    // Acessos de clientes (Administração › Acessos de clientes): convites por e-mail, só o Operador.
    if (a === "convites-clientes") {
        soOperador();
        estado.sistema.convitesClientes ??= [];
        const convites = estado.sistema.convitesClientes;
        if (!b && metodo === "GET") {
            return {
                empresas: [...estado.empresas].sort((x, y) => Number(y.ativa) - Number(x.ativa) || x.nome.localeCompare(y.nome)).map((x) => ({
                    id: x.id, nome: x.nome, ativa: x.ativa, cnpj: x.cnpj ?? null, situacao_cadastral: x.situacao_cadastral ?? null,
                    situacao: classificarSituacao(x.situacao_cadastral),
                    clientes: estado.usuarios.filter((y) => y.empresa_cliente_id === x.id && y.perfil === "cliente" && y.ativo).length,
                })),
                convites: [...convites].sort((x, y) => y.criado_em.localeCompare(x.criado_em)).map((v) => ({
                    ...v, empresa: estado.empresas.find((x) => x.id === v.empresa_cliente_id)?.nome ?? null,
                    convidado_por: estado.usuarios.find((x) => x.id === v.convidado_por_id)?.nome ?? null, situacao: situacaoConvite(v),
                })),
            };
        }
        if (!b && metodo === "POST") {
            const email = String(c.email ?? "").trim().toLowerCase();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
                throw invalido("email", "E-mail inválido.");
            const certo = sugestaoDeEmail(email);
            if (certo)
                throw invalido("email", mensagemDaSugestao(certo));
            const nome = typeof c.nome === "string" && c.nome.trim() ? c.nome.trim().slice(0, 200) : null;
            // Sem empresa, o link pede o CNPJ e a empresa nasce no aceite (decisão 0025).
            const emp = c.empresa_cliente_id ? estado.empresas.find((x) => x.id === c.empresa_cliente_id) : null;
            if (c.empresa_cliente_id && !emp)
                throw invalido("empresa_cliente_id", "Empresa cliente não encontrada.");
            if (emp && !emp.ativa)
                throw erro(409, "desativado", "Empresa cliente inativa. Ative-a antes de convidar.");
            if (emp)
                exigirRegular(emp);
            if (emp && estado.usuarios.some((x) => x.email?.toLowerCase() === email && x.empresa_cliente_id === emp.id && x.perfil === "cliente" && x.ativo))
                throw erro(409, "conflito", "Esta pessoa já tem acesso por esta empresa cliente.");
            for (const v of convites)
                if (v.email === email && v.empresa_cliente_id === (emp?.id ?? null) && !v.aceito_em && !v.revogado_em)
                    v.revogado_em = agoraIso();
            const v = { id: id(), email, nome, empresa_cliente_id: emp?.id ?? null, expira_em: new Date(Date.now() + 7 * 86_400_000).toISOString(),
                aceito_em: null, revogado_em: null, criado_em: agoraIso(), convidado_por_id: u.id };
            convites.push(v);
            return { id: v.id, email, nome, empresa_cliente_id: v.empresa_cliente_id, expira_em: v.expira_em, criado_em: v.criado_em, empresa: emp?.nome ?? null,
                situacao: "pendente", link: linkDemo(`demo-${v.id}`), email_enviado: false };
        }
        if (b && !d && metodo === "DELETE") {
            const v = convites.find((x) => x.id === b && !x.aceito_em && !x.revogado_em);
            if (!v)
                throw naoEncontrado("Convite não encontrado ou já encerrado.");
            v.revogado_em = agoraIso();
            return null;
        }
    }
    // Nova empresa cliente (Clientes › Empresas e Acessos de clientes), com o CNPJ primeiro.
    if (a === "empresas-clientes" && b === "nova" && !d && metodo === "POST") {
        exigirPerm("clientes.editar");
        const n = cnpjDoCorpo(c);
        const nomeDigitado = typeof c.nome === "string" && c.nome.trim().length >= 2 ? c.nome.trim().slice(0, 300) : null;
        const responsavel = responsavelDoCorpo(c);
        if (!responsavel.responsavel_email)
            throw invalido("responsavel_email", "Informe o e-mail do contato do cliente.");
        const dados = consultaFalsa(n);
        const nome = nomeDigitado ?? dados?.razao_social ?? dados?.nome_fantasia;
        if (!nome)
            throw foraDoAr("nome");
        exigirRegular(dados);
        if (repetido(n))
            throw erro(409, "cnpj_ja_cadastrado", "Já existe uma empresa cliente com este CNPJ nesta conta.", "cnpj");
        const emp = { id: id(), id_externo: `local:${id()}`, nome, ativa: true, cnpj: n, cnpj_origem: "administrador", dados_receita_em: null, ...responsavel };
        if (dados)
            gravarReceita(emp, dados);
        estado.empresas.push(emp);
        materializar(docsEstado(), estado.empresas, emp.id); // empresa nova recebe as pastas do modelo
        return { id: emp.id, nome: emp.nome, ativa: true, cnpj: n, situacao: classificarSituacao(dados?.situacao_cadastral), dados_receita: !!dados };
    }
    if (a === "empresas-clientes" && b) {
        if (d === "cnpj" && e === "atualizar" && metodo === "POST") {
            soOperador();
            const emp = empresa(b);
            if (!emp.cnpj)
                throw invalido("cnpj", "Esta empresa cliente ainda não tem CNPJ. Informe o CNPJ primeiro.");
            consumirAtualizacao();
            const dados = consultaFalsa(emp.cnpj);
            if (!dados)
                throw foraDoAr();
            gravarReceita(emp, dados);
            return fichaDe(emp);
        }
        if (!d && metodo === "GET") {
            exigirPerm("clientes.ver");
            return fichaDe(empresa(b));
        }
        if (!d && metodo === "PATCH") {
            exigirPerm("clientes.editar");
            const emp = empresa(b);
            const alteracoes = responsavelDoCorpo(c);
            if (c.nome !== undefined) {
                const nome = String(c.nome ?? "").trim();
                if (nome.length < 2)
                    throw invalido("nome", "O nome precisa ter pelo menos 2 caracteres.");
                alteracoes.nome = nome.slice(0, 300);
            }
            // Colaborador responsável (Meus documentos): também exige documentos.gerenciar ou o Operador.
            if (c.colaborador_responsavel_id !== undefined) {
                if (ps.papel !== "Dono" && !tem("documentos.gerenciar"))
                    throw semPermissao("Definir o colaborador responsável exige a permissão de gerenciar documentos.");
                const cid = c.colaborador_responsavel_id;
                if (cid !== null && !estado.usuarios.some((x) => x.id === cid && x.perfil !== "cliente" && x.ativo))
                    throw invalido("colaborador_responsavel_id", "Escolha alguém ativo da equipe para ser o colaborador responsável.");
                alteracoes.colaborador_responsavel_id = cid;
            }
            const n = cnpjDoCorpo(c, false);
            if (!Object.keys(alteracoes).length && !n)
                throw invalido("corpo", "Nada para alterar.");
            if (n && n !== emp.cnpj) {
                const dados = consultaFalsa(n);
                exigirRegular(dados);
                if (repetido(n, emp.id))
                    throw erro(409, "cnpj_ja_cadastrado", "Já existe uma empresa cliente com este CNPJ nesta conta.", "cnpj");
                Object.assign(alteracoes, { cnpj: n, cnpj_origem: "administrador", dados_receita_em: null });
                Object.assign(emp, alteracoes);
                if (dados)
                    gravarReceita(emp, dados);
            }
            else
                Object.assign(emp, alteracoes);
            return fichaDe(emp);
        }
    }
    // Conta assinante (Administração › Conta).
    if (a === "conta") {
        soOperador();
        const s = estado.sistema.conta;
        if (!b && metodo === "GET")
            return fichaConta();
        if (b === "cnpj" && d === "atualizar" && metodo === "POST") {
            if (!s.cnpj)
                throw invalido("cnpj", "A empresa ainda não tem CNPJ. O Operador informa o CNPJ primeiro.");
            consumirAtualizacao();
            const dados = consultaFalsa(s.cnpj);
            if (!dados)
                throw foraDoAr();
            gravarReceita(s, dados);
            return fichaConta();
        }
        if (!b && metodo === "PATCH") {
            const alteracoes = responsavelDoCorpo(c);
            if (c.nome !== undefined) {
                const nome = String(c.nome ?? "").trim();
                if (nome.length < 2)
                    throw invalido("nome", "O nome precisa ter pelo menos 2 caracteres.");
                alteracoes.nome = nome.slice(0, 120);
            }
            if (c.nicho !== undefined)
                alteracoes.nicho = c.nicho === null ? null : String(c.nicho).trim().slice(0, 200) || null;
            const n = cnpjDoCorpo(c, false);
            if (n && ps.papel !== "Dono")
                throw semPermissao("Só o Operador informa ou troca o CNPJ da empresa.");
            if (!Object.keys(alteracoes).length && !n)
                throw invalido("corpo", "Nada para alterar.");
            Object.assign(s, alteracoes);
            if (n && n !== s.cnpj) {
                const dados = consultaFalsa(n);
                Object.assign(s, { cnpj: n, dados_receita_em: null });
                if (dados) {
                    gravarReceita(s, dados);
                    if (c.nicho === undefined && !s.nicho && dados.cnae_principal?.descricao)
                        s.nicho = dados.cnae_principal.descricao;
                }
            }
            return fichaConta();
        }
    }
    return undefined;
}

// ---------------------------------------------------------------- Meus documentos (mesmas regras de servidor/rotas/documentos.js)
// Modelo de pastas materializado em cada empresa cliente, pasta do modelo não editável na empresa,
// lixeira em lote, permissões (cliente da empresa, colaborador responsável, documentos.*, Dono) e 404
// para item de outra empresa. Sem upload real: guarda nome, tamanho e tipo; o link é um blob: do navegador.

const nomeEmUso = (m = "Já existe uma pasta com esse nome neste lugar.") => erro(409, "nome_em_uso", m, "nome");
const pastaDoModeloErro = () => erro(409, "pasta_do_modelo", "Esta pasta faz parte do modelo de pastas e não pode ser renomeada, movida nem ir para a lixeira aqui. O Operador altera no modelo de pastas.");
const movimentoInvalido = () => erro(409, "movimento_invalido", "Não dá para mover uma pasta para dentro dela mesma ou de uma subpasta dela.", "pai_id");
const foraDaLixeira = () => erro(409, "fora_da_lixeira", "Este item não está na lixeira.");

/** Pastas do modelo ativas, de cima para baixo (pai antes dos filhos). */
function modeloEmOrdem(d) {
    const saida = [];
    const visitar = (lista, nivel) => lista.forEach((m) => { saida.push({ ...m, nivel }); visitar(m.subpastas, nivel + 1); });
    visitar(arvoreDoModelo(d.modelo.filter((m) => !m.arquivada_em)), 0);
    return saida;
}

/** Cria (ou adota a pasta extra de mesmo nome no mesmo lugar) as pastas do modelo nas empresas. Devolve quantas criou. */
function materializar(d, empresas, empresaId = null) {
    let criadas = 0;
    for (const m of modeloEmOrdem(d)) {
        for (const emp of empresas.filter((x) => !empresaId || x.id === empresaId)) {
            const daEmpresa = d.pastas.filter((p) => p.empresa_cliente_id === emp.id);
            if (daEmpresa.some((p) => p.modelo_id === m.id))
                continue;
            const pai = m.pai_id ? daEmpresa.find((p) => p.modelo_id === m.pai_id) : null;
            if (m.pai_id && !pai)
                continue;
            const paiId = pai?.id ?? null;
            const extra = daEmpresa.find((p) => !p.modelo_id && !p.lixeira_em && (p.pai_id ?? null) === paiId && mesmoNome(p.nome, m.nome));
            if (extra) {
                extra.modelo_id = m.id;
                continue;
            }
            d.pastas.push({ id: id(), empresa_cliente_id: emp.id, pai_id: paiId, nome: m.nome, modelo_id: m.id, criado_em: agoraIso(), lixeira_em: null, lixeira_lote: null });
            criadas++;
        }
    }
    return criadas;
}

/** Dados iniciais: modelo com Contratos, Fiscal › Notas fiscais e Pessoal; alguns arquivos na Empresa Demonstração. */
function documentosIniciais(e) {
    const d = { modelo: [], pastas: [], documentos: [] };
    const quando = (dias) => new Date(Date.now() - dias * 86_400_000).toISOString();
    const m = (nome, pai, ordem) => {
        const x = { id: id(), pai_id: pai, nome, ordem, criado_em: quando(30), arquivada_em: null };
        d.modelo.push(x);
        return x;
    };
    const contratos = m("Contratos", null, 1);
    const fiscal = m("Fiscal", null, 2);
    const notas = m("Notas fiscais", fiscal.id, 1);
    m("Pessoal", null, 3);
    materializar(d, e.empresas);
    const demo = e.empresas.find((x) => x.id === "emp-demo");
    if (demo) {
        // André (Colaborador, sem as permissões de documentos) é o responsável: vê e organiza os documentos desta empresa.
        demo.colaborador_responsavel_id = "u-andre";
        const pastaDo = (modeloId) => d.pastas.find((p) => p.empresa_cliente_id === demo.id && p.modelo_id === modeloId);
        const extra = { id: id(), empresa_cliente_id: demo.id, pai_id: pastaDo(contratos.id).id, nome: "Aditivos", modelo_id: null, criado_em: quando(10), lixeira_em: null, lixeira_lote: null };
        d.pastas.push(extra);
        const doc = (pasta, nome, kb, tipo, por, dias) => d.documentos.push({
            id: id(), empresa_cliente_id: demo.id, pasta_id: pasta.id, nome, tamanho_bytes: kb * 1024, tipo_mime: tipo, origem: "sistema",
            criado_em: quando(dias), enviado_por_id: por, lixeira_em: null, lixeira_lote: null, lixeira_por_id: null,
        });
        doc(pastaDo(contratos.id), "Contrato de prestação de serviços.pdf", 482, "application/pdf", "u-andre", 21);
        doc(extra, "Aditivo 01 - reajuste 2026.pdf", 131, "application/pdf", "u-carla", 6);
        doc(pastaDo(notas.id), "NF 1043 - novembro.pdf", 88, "application/pdf", "u-carla", 3);
        doc(pastaDo(notas.id), "NF 1027 - outubro.pdf", 91, "application/pdf", "u-carla", 34);
    }
    return d;
}

function docsEstado() {
    estado.docs ??= documentosIniciais(estado);
    return estado.docs;
}

/** Sessão no formato de compartilhado/documentos.js › acessoDocumentos. */
function sessaoDocs(u) {
    const ps = permissoesDe(estado.sistema, u);
    return { usuario: { id: u.id, perfil: u.perfil, papel: ps.papel, permissoes: ps.permissoes, empresaClienteId: u.empresa_cliente_id ?? null } };
}
const exigirDoc = (acesso, chave, m = "Você não tem permissão para esta ação nos documentos desta empresa.") => {
    if (!acesso[chave])
        throw semPermissao(m);
};
const acessoDaEmpresa = (s, empresaId) => acessoDocumentos(s, { id: empresaId, colaborador_responsavel_id: estado.empresas.find((x) => x.id === empresaId)?.colaborador_responsavel_id ?? null });

function empresaDocs(s, empresaId) {
    if (s.usuario.perfil === "cliente" && s.usuario.empresaClienteId !== empresaId)
        throw naoEncontrado("Empresa cliente não encontrada.");
    const emp = estado.empresas.find((x) => x.id === empresaId);
    if (!emp)
        throw naoEncontrado("Empresa cliente não encontrada.");
    const acesso = acessoDaEmpresa(s, empresaId);
    exigirDoc(acesso, "ver", "Seu papel não tem permissão para ver os documentos desta empresa.");
    return { emp, acesso };
}
function pastaDocs(s, pid) {
    const p = docsEstado().pastas.find((x) => x.id === pid);
    if (!p)
        throw naoEncontrado("Pasta não encontrada.");
    const acesso = acessoDaEmpresa(s, p.empresa_cliente_id);
    if (acesso.cliente && (!acesso.mesmaEmpresa || p.lixeira_em))
        throw naoEncontrado("Pasta não encontrada.");
    exigirDoc(acesso, "ver", "Seu papel não tem permissão para ver os documentos desta empresa.");
    return { pasta: p, acesso };
}
function documentoDocs(s, did) {
    const x = docsEstado().documentos.find((y) => y.id === did);
    if (!x)
        throw naoEncontrado("Documento não encontrado.");
    const acesso = acessoDaEmpresa(s, x.empresa_cliente_id);
    if (acesso.cliente && (!acesso.mesmaEmpresa || x.lixeira_em))
        throw naoEncontrado("Documento não encontrado.");
    exigirDoc(acesso, "ver", "Seu papel não tem permissão para ver os documentos desta empresa.");
    return { documento: x, acesso };
}
function destinoDocs(empresaId, pid) {
    const p = docsEstado().pastas.find((x) => x.id === pid && x.empresa_cliente_id === empresaId && !x.lixeira_em);
    if (!p)
        throw naoEncontrado("Pasta de destino não encontrada.");
    return p;
}
function nomeDocs(c, campo, max) {
    const r = validarNome(c[campo], { max, rotulo: "o nome" });
    if (!r.ok)
        throw invalido(campo, r.motivo);
    return r.valor;
}
/** Índice único do banco: nome entre pastas irmãs fora da lixeira, sem diferenciar maiúsculas. */
function conferirNomePasta(empresaId, paiId, nome, exceto) {
    if (docsEstado().pastas.some((p) => p.empresa_cliente_id === empresaId && !p.lixeira_em && p.id !== exceto && (p.pai_id ?? null) === (paiId ?? null) && mesmoNome(p.nome, nome)))
        throw nomeEmUso();
}
const subarvoreDocs = (empresaId, pid) => {
    const daEmpresa = docsEstado().pastas.filter((p) => p.empresa_cliente_id === empresaId);
    const ids = idsDaSubarvore(daEmpresa, pid);
    return daEmpresa.filter((p) => ids.has(p.id));
};
/** Tira da lixeira a pasta e as pastas acima dela. */
function restaurarCadeiaDocs(pid) {
    const d = docsEstado();
    let p = d.pastas.find((x) => x.id === pid);
    let n = 0;
    while (p) {
        if (p.lixeira_em) {
            p.lixeira_em = null;
            p.lixeira_lote = null;
            n++;
        }
        p = p.pai_id ? d.pastas.find((x) => x.id === p.pai_id) : null;
    }
    return n;
}
const saidaDoc = (x) => ({
    id: x.id, pasta_id: x.pasta_id, nome: x.nome, tamanho_bytes: x.tamanho_bytes, tipo_mime: x.tipo_mime, origem: x.origem, criado_em: x.criado_em,
    enviado_por: x.enviado_por_id ? { id: x.enviado_por_id, nome: nome(x.enviado_por_id) } : null,
});
const saidaPastaDocs = (p) => ({ id: p.id, empresa_cliente_id: p.empresa_cliente_id, pai_id: p.pai_id, nome: p.nome, modelo_id: p.modelo_id, do_modelo: !!p.modelo_id, criado_em: p.criado_em, lixeira_em: p.lixeira_em ?? null });

function arvoreDocs(s, empresaId) {
    const d = docsEstado();
    const { emp, acesso } = empresaDocs(s, empresaId);
    // No banco, um gatilho dá o modelo à empresa nova em qualquer caminho de cadastro; aqui, na primeira leitura.
    materializar(d, estado.empresas, empresaId);
    const ordem = new Map(d.modelo.map((m) => [m.id, m.ordem]));
    const pastas = d.pastas.filter((p) => p.empresa_cliente_id === empresaId && !p.lixeira_em)
        .map((p) => ({ id: p.id, pai_id: p.pai_id, nome: p.nome, modelo_id: p.modelo_id, ordem_modelo: p.modelo_id ? ordem.get(p.modelo_id) ?? null : null, criado_em: p.criado_em }));
    const docs = d.documentos.filter((x) => x.empresa_cliente_id === empresaId && !x.lixeira_em).map(saidaDoc);
    return {
        empresa: acesso.cliente ? { id: emp.id, nome: emp.nome } : { id: emp.id, nome: emp.nome, colaborador_responsavel_id: emp.colaborador_responsavel_id ?? null },
        pastas: montarArvore(pastas, docs),
        permissoes: permissoesParaTela(acesso),
    };
}

function rotearDocumentos(u, metodo, partes, c, corpo) {
    const [a, b, d, e] = partes;
    const ehDocs = a === "meus-documentos" || a === "pastas-documentos" || a === "documentos"
        || (a === "empresas-clientes" && b && (d === "documentos" || d === "pastas"));
    if (!ehDocs)
        return undefined;
    const s = sessaoDocs(u);
    const ds = docsEstado();

    // Modelo de pastas: só o Operador (papel Dono).
    if (a === "documentos" && b === "modelo") {
        if (s.usuario.papel !== "Dono")
            throw semPermissao("Só o Operador cuida do modelo de pastas.");
        const ativo = (mid) => {
            const m = ds.modelo.find((x) => x.id === mid && !x.arquivada_em);
            if (!m)
                throw naoEncontrado("Pasta do modelo não encontrada.");
            return m;
        };
        const nomeModeloLivre = (paiId, nm, exceto) => {
            if (ds.modelo.some((x) => !x.arquivada_em && x.id !== exceto && (x.pai_id ?? null) === (paiId ?? null) && mesmoNome(x.nome, nm)))
                throw nomeEmUso();
        };
        const saidaM = (m) => ({ id: m.id, pai_id: m.pai_id, nome: m.nome, ordem: m.ordem, criado_em: m.criado_em });
        if (!d && metodo === "GET")
            return { pastas: arvoreDoModelo(ds.modelo.filter((m) => !m.arquivada_em).map(saidaM)), empresas_clientes: estado.empresas.length };
        if (d === "pastas" && !e && metodo === "POST") {
            const nm = nomeDocs(c, "nome", NOME_PASTA_MAX);
            const paiId = c.pai_id ?? null;
            if (paiId)
                ativo(paiId);
            nomeModeloLivre(paiId, nm);
            const irmas = ds.modelo.filter((x) => !x.arquivada_em && (x.pai_id ?? null) === paiId);
            const m = { id: id(), pai_id: paiId, nome: nm, ordem: Number.isInteger(c.ordem) ? c.ordem : Math.max(0, ...irmas.map((x) => x.ordem)) + 1, criado_em: agoraIso(), arquivada_em: null };
            ds.modelo.push(m);
            return { ...saidaM(m), pastas_criadas: materializar(ds, estado.empresas) };
        }
        if (d === "pastas" && e && partes.length === 4 && metodo === "PATCH") {
            const m = ativo(e);
            const nm = c.nome === undefined ? undefined : nomeDocs(c, "nome", NOME_PASTA_MAX);
            const mover = c.pai_id !== undefined;
            const paiId = mover ? c.pai_id ?? null : undefined;
            if (nm === undefined && !mover && c.ordem === undefined)
                throw invalido("corpo", "Nada para alterar.");
            const renomear = nm !== undefined && nm !== m.nome;
            const moverDeFato = mover && paiId !== (m.pai_id ?? null);
            if (moverDeFato && paiId) {
                ativo(paiId);
                if (criaCiclo(ds.modelo.filter((x) => !x.arquivada_em), m.id, paiId))
                    throw movimentoInvalido();
            }
            if (renomear || moverDeFato) {
                const novoNome = renomear ? nm : m.nome;
                const novoPai = moverDeFato ? paiId : m.pai_id ?? null;
                nomeModeloLivre(novoPai, novoNome, m.id);
                materializar(ds, estado.empresas);
                // Nome ou lugar novo colide com pasta extra em alguma empresa: recusa e lista as empresas.
                const reais = ds.pastas.filter((p) => p.modelo_id === m.id);
                const destinoReal = (p) => {
                    if (!moverDeFato)
                        return p.pai_id ?? null;
                    return novoPai ? ds.pastas.find((x) => x.empresa_cliente_id === p.empresa_cliente_id && x.modelo_id === novoPai)?.id ?? null : null;
                };
                const colisoes = reais.filter((p) => ds.pastas.some((o) => o.empresa_cliente_id === p.empresa_cliente_id && o.id !== p.id && !o.lixeira_em
                    && mesmoNome(o.nome, novoNome) && (o.pai_id ?? null) === destinoReal(p)))
                    .map((p) => estado.empresas.find((x) => x.id === p.empresa_cliente_id)?.nome ?? "");
                if (colisoes.length)
                    throw nomeEmUso(`Já existe uma pasta com esse nome nesse lugar nas empresas: ${listaDeNomes(colisoes.sort())}. Renomeie ou mova essas pastas antes.`);
                for (const p of reais) {
                    const destino = destinoReal(p);
                    p.nome = novoNome;
                    p.pai_id = destino;
                }
                m.nome = novoNome;
                m.pai_id = novoPai;
            }
            if (Number.isInteger(c.ordem))
                m.ordem = c.ordem;
            return saidaM(m);
        }
        if (d === "pastas" && e && partes[4] === "arquivar" && metodo === "POST") {
            ativo(e);
            const ativos = ds.modelo.filter((x) => !x.arquivada_em);
            const ids = idsDaSubarvore(ativos, e);
            const nivel = (mid) => {
                let n = 0;
                for (let x = ativos.find((y) => y.id === mid); x && x.id !== e; x = ativos.find((y) => y.id === x.pai_id))
                    n++;
                return n;
            };
            const lote = id();
            let paraLixeira = 0;
            let extras = 0;
            const afetadas = ds.pastas.filter((p) => p.modelo_id && ids.has(p.modelo_id)).sort((x, y) => nivel(y.modelo_id) - nivel(x.modelo_id));
            for (const p of afetadas) {
                const ocupada = ds.pastas.some((f) => f.pai_id === p.id && !f.lixeira_em) || ds.documentos.some((x) => x.pasta_id === p.id && !x.lixeira_em);
                p.modelo_id = null;
                if (ocupada)
                    extras++;
                else {
                    p.lixeira_em = agoraIso();
                    p.lixeira_lote = lote;
                    paraLixeira++;
                }
            }
            for (const x of ativos.filter((y) => ids.has(y.id)))
                x.arquivada_em = agoraIso();
            return { id: e, pastas_modelo: ids.size, para_lixeira: paraLixeira, viraram_extras: extras };
        }
        throw naoEncontrado("Rota não encontrada.");
    }

    if (a === "meus-documentos" && !b && metodo === "GET") {
        if (u.perfil !== "cliente")
            throw semPermissao("Rota da pessoa da empresa cliente. A equipe usa GET /empresas-clientes/{id}/documentos.");
        return arvoreDocs(s, u.empresa_cliente_id);
    }

    if (a === "empresas-clientes") {
        if (d === "documentos" && !e && metodo === "GET")
            return arvoreDocs(s, b);
        if (d === "documentos" && e === "lixeira" && metodo === "GET") {
            const { acesso } = empresaDocs(s, b);
            exigirDoc(acesso, "verLixeira", "A lixeira fica com a equipe.");
            const pastas = ds.pastas.filter((p) => p.empresa_cliente_id === b && p.lixeira_em)
                .sort((x, y) => y.lixeira_em.localeCompare(x.lixeira_em) || x.nome.localeCompare(y.nome))
                .map((p) => ({ id: p.id, pai_id: p.pai_id, nome: p.nome, lixeira_em: p.lixeira_em, lixeira_lote: p.lixeira_lote,
                pai_na_lixeira: !!ds.pastas.find((x) => x.id === p.pai_id)?.lixeira_em, arquivos: ds.documentos.filter((x) => x.pasta_id === p.id).length }));
            const documentos = ds.documentos.filter((x) => x.empresa_cliente_id === b && x.lixeira_em)
                .sort((x, y) => y.lixeira_em.localeCompare(x.lixeira_em) || x.nome.localeCompare(y.nome))
                .map((x) => {
                const p = ds.pastas.find((y) => y.id === x.pasta_id);
                return { ...saidaDoc(x), pasta_nome: p?.nome ?? null, pasta_na_lixeira: !!p?.lixeira_em, lixeira_em: x.lixeira_em, lixeira_lote: x.lixeira_lote,
                    lixeira_por: x.lixeira_por_id ? { id: x.lixeira_por_id, nome: nome(x.lixeira_por_id) } : null };
            });
            return { pastas, documentos, permissoes: permissoesParaTela(acesso) };
        }
        if (d === "pastas" && !e && metodo === "POST") {
            const nm = nomeDocs(c, "nome", NOME_PASTA_MAX);
            const paiId = c.pai_id ?? null;
            const { acesso } = empresaDocs(s, b);
            exigirDoc(acesso, "criarPasta", "Só a equipe cria pastas.");
            if (paiId)
                destinoDocs(b, paiId);
            conferirNomePasta(b, paiId, nm);
            const p = { id: id(), empresa_cliente_id: b, pai_id: paiId, nome: nm, modelo_id: null, criado_em: agoraIso(), lixeira_em: null, lixeira_lote: null };
            ds.pastas.push(p);
            return saidaPastaDocs(p);
        }
    }

    if (a === "pastas-documentos" && b) {
        if (d === "arquivos" && metodo === "POST") {
            const lista = corpo instanceof FormData ? corpo.getAll("arquivo").filter((x) => x instanceof File) : [];
            if (!lista.length)
                throw invalido("arquivo", "Nenhum arquivo enviado.");
            if (lista.length > 10)
                throw invalido("arquivo", "Envie até 10 arquivos por vez.");
            const { pasta, acesso } = pastaDocs(s, b);
            if (pasta.lixeira_em)
                throw naoEncontrado("Pasta não encontrada.");
            exigirDoc(acesso, "enviar", "Você não pode enviar documentos para esta empresa.");
            const limite = estado.config.tamanho_max_anexo_mb * 1024 * 1024;
            for (const f of lista) {
                if (f.size > limite)
                    throw erro(413, "anexo_grande_demais", `O arquivo ${f.name} passa do limite de ${estado.config.tamanho_max_anexo_mb} MB.`, "arquivo");
                if (/\.(exe|bat|cmd|com|msi|scr|dll|ps1|vbs|js|jar|sh|apk)$/i.test(f.name))
                    throw invalido("arquivo", `Tipo de arquivo não aceito: ${f.name}.`);
            }
            const dados = lista.map((f) => {
                const ok = validarNome(f.name, { max: NOME_DOCUMENTO_MAX });
                const x = {
                    id: id(), empresa_cliente_id: pasta.empresa_cliente_id, pasta_id: pasta.id,
                    nome: ok.ok ? ok.valor : f.name.replace(/[\\/\u0000-\u001f\u007f]/g, "_").trim().slice(-NOME_DOCUMENTO_MAX) || "arquivo",
                    tamanho_bytes: f.size, tipo_mime: f.type || "application/octet-stream", origem: "sistema", criado_em: agoraIso(),
                    enviado_por_id: u.id, lixeira_em: null, lixeira_lote: null, lixeira_por_id: null,
                };
                ds.documentos.push(x);
                arquivos.set(x.id, URL.createObjectURL(f));
                return saidaDoc(x);
            });
            return { dados };
        }
        if (!d && metodo === "PATCH") {
            const nm = c.nome === undefined ? undefined : nomeDocs(c, "nome", NOME_PASTA_MAX);
            const mover = c.pai_id !== undefined;
            const paiId = mover ? c.pai_id ?? null : undefined;
            if (nm === undefined && !mover)
                throw invalido("corpo", "Nada para alterar.");
            const { pasta, acesso } = pastaDocs(s, b);
            if (pasta.lixeira_em)
                throw naoEncontrado("Pasta não encontrada.");
            exigirDoc(acesso, "gerenciar", "Só a equipe organiza as pastas.");
            if (pasta.modelo_id)
                throw pastaDoModeloErro();
            const novoPai = mover ? paiId : pasta.pai_id ?? null;
            if (mover && paiId && paiId !== pasta.pai_id) {
                destinoDocs(pasta.empresa_cliente_id, paiId);
                if (criaCiclo(ds.pastas.filter((x) => x.empresa_cliente_id === pasta.empresa_cliente_id), pasta.id, paiId))
                    throw movimentoInvalido();
            }
            conferirNomePasta(pasta.empresa_cliente_id, novoPai, nm ?? pasta.nome, pasta.id);
            if (nm !== undefined)
                pasta.nome = nm;
            pasta.pai_id = novoPai;
            return saidaPastaDocs(pasta);
        }
        if (d === "lixeira" && metodo === "POST") {
            const { pasta, acesso } = pastaDocs(s, b);
            if (pasta.lixeira_em)
                throw naoEncontrado("Pasta não encontrada.");
            exigirDoc(acesso, "gerenciar", "Só a equipe manda pastas para a lixeira.");
            const sub = subarvoreDocs(pasta.empresa_cliente_id, pasta.id);
            if (sub.some((p) => p.modelo_id))
                throw pastaDoModeloErro();
            const lote = id();
            const agora = agoraIso();
            const ids = new Set(sub.filter((p) => !p.lixeira_em).map((p) => p.id));
            sub.filter((p) => ids.has(p.id)).forEach((p) => Object.assign(p, { lixeira_em: agora, lixeira_lote: lote }));
            const docs = ds.documentos.filter((x) => ids.has(x.pasta_id) && !x.lixeira_em);
            docs.forEach((x) => Object.assign(x, { lixeira_em: agora, lixeira_lote: lote, lixeira_por_id: u.id }));
            return { id: pasta.id, lote, pastas: ids.size, documentos: docs.length };
        }
        if (d === "restaurar" && metodo === "POST") {
            const { pasta, acesso } = pastaDocs(s, b);
            exigirDoc(acesso, "restaurar", "Só a equipe restaura da lixeira.");
            if (!pasta.lixeira_em)
                throw foraDaLixeira();
            const lote = pasta.lixeira_lote;
            let pastas = restaurarCadeiaDocs(pasta.id);
            for (const p of ds.pastas.filter((x) => x.empresa_cliente_id === pasta.empresa_cliente_id && x.lixeira_lote === lote)) {
                Object.assign(p, { lixeira_em: null, lixeira_lote: null });
                pastas++;
            }
            const docs = ds.documentos.filter((x) => x.empresa_cliente_id === pasta.empresa_cliente_id && x.lixeira_lote === lote);
            docs.forEach((x) => Object.assign(x, { lixeira_em: null, lixeira_lote: null, lixeira_por_id: null }));
            return { id: pasta.id, pastas, documentos: docs.length };
        }
        if (!d && metodo === "DELETE") {
            const { pasta, acesso } = pastaDocs(s, b);
            exigirDoc(acesso, "apagarDeVez", "Só o Operador apaga de vez.");
            if (!pasta.lixeira_em)
                throw foraDaLixeira();
            const sub = subarvoreDocs(pasta.empresa_cliente_id, pasta.id);
            if (sub.some((p) => !p.lixeira_em))
                throw foraDaLixeira();
            const ids = new Set(sub.map((p) => p.id));
            const docs = ds.documentos.filter((x) => ids.has(x.pasta_id));
            docs.forEach((x) => { const l = arquivos.get(x.id); if (l) URL.revokeObjectURL(l); arquivos.delete(x.id); });
            ds.documentos = ds.documentos.filter((x) => !ids.has(x.pasta_id));
            ds.pastas = ds.pastas.filter((p) => !ids.has(p.id));
            return { id: pasta.id, pastas: ids.size, documentos: docs.length };
        }
    }

    if (a === "documentos" && b) {
        if (d === "link" && metodo === "GET") {
            const { documento: x } = documentoDocs(s, b);
            let link = arquivos.get(x.id);
            if (!link) {
                // Arquivo de exemplo (ou de outra sessão): a demonstração não guarda o conteúdo.
                link = URL.createObjectURL(new Blob([`Arquivo de demonstração: ${x.nome}\nNa demonstração, o conteúdo dos arquivos não é guardado.\n`], { type: "text/plain" }));
                arquivos.set(x.id, link);
            }
            return { url: link, expira_em: new Date(Date.now() + 300_000).toISOString(), nome: x.nome };
        }
        if (!d && metodo === "PATCH") {
            const nm = c.nome === undefined ? undefined : nomeDocs(c, "nome", NOME_DOCUMENTO_MAX);
            if (c.pasta_id === null)
                throw invalido("pasta_id", "Todo documento fica numa pasta.");
            if (nm === undefined && c.pasta_id === undefined)
                throw invalido("corpo", "Nada para alterar.");
            const { documento: x, acesso } = documentoDocs(s, b);
            if (x.lixeira_em)
                throw naoEncontrado("Documento não encontrado.");
            exigirDoc(acesso, "organizarDocumentos", "Você não pode alterar documentos desta empresa.");
            if (c.pasta_id !== undefined && c.pasta_id !== x.pasta_id)
                x.pasta_id = destinoDocs(x.empresa_cliente_id, c.pasta_id).id;
            if (nm !== undefined)
                x.nome = nm;
            return saidaDoc(x);
        }
        if (d === "lixeira" && metodo === "POST") {
            const { documento: x, acesso } = documentoDocs(s, b);
            if (x.lixeira_em)
                throw naoEncontrado("Documento não encontrado.");
            exigirDoc(acesso, "organizarDocumentos", "Você não pode mandar documentos desta empresa para a lixeira.");
            Object.assign(x, { lixeira_em: agoraIso(), lixeira_lote: id(), lixeira_por_id: u.id });
            return { id: x.id, lote: x.lixeira_lote };
        }
        if (d === "restaurar" && metodo === "POST") {
            const { documento: x, acesso } = documentoDocs(s, b);
            exigirDoc(acesso, "restaurar", "Só a equipe restaura da lixeira.");
            if (!x.lixeira_em)
                throw foraDaLixeira();
            const n = restaurarCadeiaDocs(x.pasta_id);
            Object.assign(x, { lixeira_em: null, lixeira_lote: null, lixeira_por_id: null });
            return { id: x.id, pastas_restauradas: n };
        }
        if (!d && metodo === "DELETE") {
            const { documento: x, acesso } = documentoDocs(s, b);
            exigirDoc(acesso, "apagarDeVez", "Só o Operador apaga de vez.");
            if (!x.lixeira_em)
                throw foraDaLixeira();
            const l = arquivos.get(x.id);
            if (l)
                URL.revokeObjectURL(l);
            arquivos.delete(x.id);
            ds.documentos = ds.documentos.filter((y) => y.id !== x.id);
            return { id: x.id, apagado: true };
        }
    }
    throw naoEncontrado("Rota não encontrada.");
}

// ---------------------------------------------------------------- roteador

async function rotear(uid, metodo, caminho, corpo) {
    const u = usuario(uid);
    processarSla();
    const url = new URL(caminho, "http://demo");
    const partes = url.pathname.split("/").filter(Boolean);
    const c = (corpo && !(corpo instanceof FormData) ? corpo : {});
    const [a, b, d, e] = partes;

    // Meus documentos (pastas, documentos, lixeira e modelo de pastas).
    const docs = rotearDocumentos(u, metodo, partes, c, corpo);
    if (docs !== undefined)
        return docs;

    // Aba Clientes: vem antes da ficha da empresa (/empresas-clientes/:id), para "painel" não virar um id.
    const { papel, permissoes } = permissoesDe(estado.sistema, u);
    const clientes = rotearClientes({ estado, s: estado.sistema, u, id, erro, papel, permissoes, visivel: (t) => visivel(u, t), veDocumentos: (e) => acessoDaEmpresa(sessaoDocs(u), e.id).ver, fichaDe }, metodo, partes, url.searchParams, c);
    if (clientes !== undefined)
        return clientes;

    // CNPJ, acessos de clientes e conta assinante.
    const cnpj = rotearCnpj(u, metodo, partes, c);
    if (cnpj !== undefined)
        return cnpj;

    // Administração › Distribuição.
    if (a === "admin" && b === "distribuicao") {
        if (!permissoesDe(estado.sistema, u).permissoes.includes("admin.estrutura"))
            throw erro(403, "sem_permissao", "Seu papel não tem permissão para esta ação.");
        if (!d && metodo === "GET")
            return painelDist();
        if (!d && metodo === "PUT") {
            const v = validarDistribuicao({ ...configDist(), ...c });
            if (v.erro)
                throw invalido(v.erro.campo, v.erro.mensagem);
            Object.entries(CHAVES_DIST).forEach(([campo, chave]) => { estado.sistema.politicas[chave] = v.cfg[campo]; });
            return painelDist();
        }
        if (d === "executar" && metodo === "POST") {
            const cfg = configDist();
            if (cfg.modo === "desativada")
                throw erro(409, "distribuicao_desativada", "Ligue a distribuição (Rodízio ou Menos ocupado) antes de distribuir.");
            const fila = typeof c.fila_id === "string" ? c.fila_id : null;
            const pendentes = estado.tickets.filter((t) => !t.responsavel_id && ABERTOS_DIST.includes(t.status) && (!fila || t.fila_id === fila)).sort((x, y) => x.criado_em.localeCompare(y.criado_em));
            let distribuidos = 0;
            for (const t of pendentes)
                if (distribuir(t, "manual", cfg)) {
                    distribuidos++;
                    t.atualizado_em = agoraIso();
                }
            return { distribuidos, sem_responsavel: pendentes.length - distribuidos, ...painelDist() };
        }
    }
    // Aba Cliente do detalhe do chamado.
    if (a === "tickets" && b && d === "cliente" && metodo === "GET") {
        if (!ehTime(u))
            throw erro(403, "sem_permissao", "Só para o time.");
        const t = ticket(u, b);
        const sis = estado.sistema;
        const cli = estado.usuarios.find((x) => x.id === t.aberto_por_id && x.perfil === "cliente") ?? null;
        const emp = estado.empresas.find((x) => x.id === t.empresa_cliente_id);
        const doCliente = (x) => (cli ? x.aberto_por_id === cli.id : x.empresa_cliente_id === t.empresa_cliente_id);
        const deles = estado.tickets.filter(doCliente);
        const notas = sis.avaliacoes.filter((x) => (cli ? x.cliente_nome === cli.nome : x.empresa === emp.nome));
        const chats = cli ? sis.chats.filter((x) => x.cliente_id === cli.id).sort((x, y) => y.criado_em.localeCompare(x.criado_em)) : [];
        return {
            cliente: cli ? { id: cli.id, nome: cli.nome, email: cli.email, ativo: cli.ativo, criado_em: deles.map((x) => x.criado_em).sort()[0] ?? t.criado_em, ultimo_acesso_em: null } : null,
            empresa: { id: emp.id, nome: emp.nome, ativa: true, produtos: (sis.produtosDaEmpresa[emp.id] ?? []).map((pid) => sis.produtos.find((p) => p.id === pid)).filter(Boolean).map((p) => ({ id: p.id, nome: p.nome })) },
            resumo: {
                chamados: deles.length, abertos: deles.filter((x) => ABERTOS_DIST.includes(x.status)).length, resolvidos: deles.filter((x) => x.status === "resolvido" || x.status === "fechado").length,
                reabertos: deles.filter((x) => x.reaberto_qtd > 0).length, chats: chats.length,
                nota_media: notas.length ? Math.round((notas.reduce((n, x) => n + x.nota, 0) / notas.length) * 10) / 10 : null, avaliacoes: notas.length,
            },
            chamados: deles.filter((x) => x.id !== t.id && visivel(u, x)).sort((x, y) => y.criado_em.localeCompare(x.criado_em)).slice(0, 10)
                .map((x) => ({ id: x.id, numero: x.numero, assunto: x.assunto, status: x.status, criado_em: x.criado_em, categoria: estado.categorias.find((k) => k.id === x.categoria_id)?.nome ?? "" })),
            chats: chats.slice(0, 5).map((x) => ({ id: x.id, numero: x.numero, status: x.status, criado_em: x.criado_em, atendente: nome(x.atendente_id), nota: x.nota })),
        };
    }

    // Módulos do sistema completo (chat, chatbot, satisfação, administração...).
    const sist = rotearSistema({
        estado, s: estado.sistema, u, id, erro, arquivos, corpo, // corpo: o original, que pode ser FormData
        novoTicket: (x) => novoTicket(x),
        mensagemTicket: (t, autor, tipo, corpo) => { mensagem(t, autor, tipo, corpo); t.atualizado_em = agoraIso(); },
        ticketVisivel: (tid) => ticket(u, tid),
        notificar: (uid, t, tipo) => notificar(uid, t, tipo),
        devolverChamados: (pessoaId, motivo) => devolverChamados(u.id, pessoaId, motivo),
    }, metodo, partes, url.searchParams, c);
    if (sist !== undefined)
        return sist;

    if (a === "me") {
        const ps = permissoesDe(estado.sistema, u);
        // Perfil: nome de usuário em destaque e a razão social embaixo (conta e, para o cliente, a empresa cliente).
        const emp = u.empresa_cliente_id ? estado.empresas.find((x) => x.id === u.empresa_cliente_id) : null;
        return {
            conta: { ...estado.conta, nome: estado.sistema.conta.nome, razao_social: estado.sistema.conta.razao_social ?? null, cnpj: estado.sistema.conta.cnpj ?? null,
                marca_cor: estado.sistema.conta.marca_cor || null, marca_logo_url: estado.sistema.conta.marca_logo_url || null },
            empresa_cliente: emp ? { id: emp.id, nome: emp.nome, razao_social: emp.razao_social ?? null, cnpj: emp.cnpj ?? null } : null,
            perfil: u.perfil,
            usuario: { id: u.id, nome: u.nome, email: u.email, empresa_cliente_id: u.empresa_cliente_id },
            permissoes: { abrir_chamado: true, ver_notas_internas: ehTime(u), assumir: ehTime(u), escalar: ehTime(u), mudar_prioridade: ehTime(u), configurar: ehOperador(u), reabrir_e_confirmar: u.perfil === "cliente" },
            papel: ps.papel, permissoes_sistema: ps.permissoes, cargos: cargosDe(estado.sistema, u.id).map((g) => g.nome), responde: respondeDe(estado.sistema, u), status: estado.sistema.status[u.id] ?? "offline", demonstracao: true,
            ...(ehTime(u) ? { mensagem_ao_resolver: estado.sistema.politicas["geral.mensagem_finalizacao"], justificar_prazo_vencido: estado.sistema.politicas["atendente.justificar_prazo_vencido"] } : {}),
        };
    }
    if (a === "emails-recebidos" && !b && metodo === "GET") {
        if (!ehOperador(u))
            throw erro(403, "sem_permissao", "Só o Operador vê os e-mails recusados.");
        const q = url.searchParams, pagina = Math.max(1, Number(q.get("pagina")) || 1), por_pagina = Math.min(100, Math.max(1, Number(q.get("por_pagina")) || 25));
        const todos = estado.sistema.emailsRecusados;
        return { dados: todos.slice((pagina - 1) * por_pagina, pagina * por_pagina), pagina, por_pagina, total: todos.length };
    }
    if (a === "categorias" && metodo === "GET") {
        const todas = url.searchParams.get("incluir_inativas") === "true" && ehOperador(u);
        return { dados: estado.categorias.filter((x) => todas || x.ativa).sort((x, y) => x.ordem - y.ordem), mensagem_deflexao: estado.config.mensagem_deflexao };
    }
    if (a === "tickets") {
        if (!b)
            return metodo === "POST" ? abrirChamado(u, c) : listar(u, url.searchParams);
        const t = ticket(u, b);
        if (!d) {
            if (metodo === "GET")
                return detalhe(u, t);
            if (metodo === "PATCH") {
                const r = alterarTicket(u, t, c);
                t.atualizado_em = agoraIso();
                return r;
            }
        }
        if (d === "anexos")
            return enviarAnexos(u, t, corpo);
        const r = acaoTicket(u, t, d, c);
        t.atualizado_em = agoraIso();
        return r;
    }
    if (a === "anexos" && b) {
        const an = estado.anexos.find((x) => x.id === b);
        if (!an)
            throw naoEncontrado("Anexo não encontrado.");
        ticket(u, an.ticket_id);
        const url2 = arquivos.get(an.id);
        if (!url2)
            throw erro(404, "nao_encontrado", "Na demonstração, o arquivo só fica disponível na mesma sessão em que foi enviado.");
        return { url: url2, expira_em: new Date(Date.now() + 300_000).toISOString(), nome_arquivo: an.nome_arquivo };
    }
    if (a === "notificacoes") {
        if (b && d === "lida") {
            const n = estado.notificacoes.find((x) => x.id === b && x.usuario_id === u.id);
            if (!n)
                throw naoEncontrado("Notificação não encontrada.");
            n.lida = true;
            return { id: n.id, lida: true };
        }
        const lida = url.searchParams.get("lida");
        const dados = estado.notificacoes.filter((n) => n.usuario_id === u.id && (lida === null || String(n.lida) === lida))
            .sort((x, y) => y.criado_em.localeCompare(x.criado_em))
            .map((n) => {
                const t = estado.tickets.find((x) => x.id === n.ticket_id);
                const emp = estado.empresas.find((x) => x.id === (n.empresa_cliente_id ?? t?.empresa_cliente_id));
                return { ...n, ticket_numero: t?.numero ?? null, ticket_assunto: t?.assunto ?? null, empresa_cliente_id: n.empresa_cliente_id ?? null, empresa_nome: emp?.nome ?? null };
            });
        return { dados: dados.slice(0, 20), pagina: 1, por_pagina: 20, total: dados.length };
    }
    if (a === "empresas-clientes") {
        if (!ehTime(u))
            throw semPermissao();
        return { dados: estado.empresas };
    }
    if (a === "usuarios") {
        if (!ehTime(u))
            throw semPermissao();
        return { dados: estado.usuarios, pagina: 1, por_pagina: 100, total: estado.usuarios.length };
    }
    if (a === "configuracoes") {
        if (!ehOperador(u))
            throw semPermissao();
        if (metodo === "PUT")
            Object.assign(estado.config, c, { atualizado_em: agoraIso() });
        return estado.config;
    }
    if (a === "filas" && d === "membros") {
        if (metodo === "GET")
            return { dados: estado.membros.filter((m) => m.fila_id === b).map((m) => ({ ...estado.usuarios.find((x) => x.id === m.usuario_id), ativo: m.ativo })) };
        if (!ehOperador(u))
            throw semPermissao();
        if (metodo === "POST") {
            const uid2 = String(c.usuario_id);
            if (!membro(uid2, b))
                estado.membros.push({ fila_id: b, usuario_id: uid2, ativo: true });
            return { fila_id: b, usuario_id: uid2, ativo: true };
        }
        if (metodo === "DELETE") {
            estado.membros = estado.membros.filter((m) => !(m.fila_id === b && m.usuario_id === e));
            return null;
        }
    }
    if (a === "calendarios" && d === "turnos") {
        if (!ehOperador(u))
            throw semPermissao();
        if (metodo === "GET")
            return { dados: estado.turnos.filter((t) => t.calendario_id === b).sort((x, y) => x.dia_semana - y.dia_semana || x.inicio.localeCompare(y.inicio)) };
        if (metodo === "POST") {
            const t = { id: id(), calendario_id: b, dia_semana: Number(c.dia_semana), inicio: String(c.inicio), fim: String(c.fim) };
            if (t.fim <= t.inicio)
                throw invalido("fim", "O fim precisa ser depois do início.");
            estado.turnos.push(t);
            return t;
        }
        if (metodo === "DELETE") {
            estado.turnos = estado.turnos.filter((t) => t.id !== e);
            return null;
        }
    }
    if (RECURSO[a])
        return crud(u, metodo, a, b, c, url.searchParams);
    throw naoEncontrado("Rota não encontrada.");
}

/** Cliente da API de demonstração para um usuário (cada perfil vê o sistema pelo seu ponto de vista). */
export function apiDemo(usuarioId) {
    const pedir = async (metodo, caminho, corpo) => {
        await new Promise((r) => setTimeout(r, 120)); // simula a rede
        try {
            const r = await rotear(usuarioId, metodo, caminho, corpo);
            return JSON.parse(JSON.stringify(r ?? null)); // cópia, como uma resposta de rede
        }
        finally {
            salvar();
        }
    };
    return {
        get: (c) => pedir("GET", c),
        post: (c, corpo) => pedir("POST", c, corpo ?? {}),
        patch: (c, corpo) => pedir("PATCH", c, corpo),
        put: (c, corpo) => pedir("PUT", c, corpo),
        apagar: (c) => pedir("DELETE", c),
    };
}

export const usuariosDemo = () => estado.usuarios.filter((u) => u.ativo);

estado = carregar();
salvar();

