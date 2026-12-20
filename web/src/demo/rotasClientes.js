// Aba Clientes na API de DEMONSTRAÇÃO, em memória: as mesmas rotas de servidor/rotas/clientes.js e a regra de uma PM por
// empresa de servidor/pmDaEmpresa.js. As contas são as de compartilhado/clientes.js; ao mudar uma ponta, confira a outra.
import { podeGerirClientes } from "../../../compartilhado/acesso.js";
import {
    cadastroDe, CANAIS_CONTATO, CARGO_PM, checklistDe, filtrarClientes, FUNCOES_CONTRATADAS, indicadoresDe, ITENS_MANUAIS, linhaDoCliente, linhaDoConvite,
    NOTIF_BOAS_VINDAS, ordenarClientes, PRODUTOS_CLIENTE, textoBoasVindas, textoDoEvento,
} from "../../../compartilhado/clientes.js";

const MAX_LINHA_DO_TEMPO = 60;
const INFORMACOES = ["produto", "funcao_contratada", "contrato_inicio_em", "contrato_renovacao_em", "whatsapp_comercial", "link_grupo_projeto",
    "canal_preferido", "horario_preferido", "cadencia_contato_dias", "proxima_reuniao_em", "anotacoes_internas"];
const OPCOES = { produto: PRODUTOS_CLIENTE, funcao_contratada: FUNCOES_CONTRATADAS, canal_preferido: CANAIS_CONTATO };
const maisNovo = (xs) => xs.filter(Boolean).sort().at(-1) ?? null;

const temCargo = (s, u, regra) => u.ativo && u.perfil !== "cliente" && s.cargos.some((g) => s.cargosDoUsuario[u.id]?.includes(g.id) && regra(g));
const ehPm = (s, u) => temCargo(s, u, (g) => g.nome === CARGO_PM);
const pessoa = ({ id, nome }) => ({ id, nome });

/** Pessoas da carteira da empresa, na ordem dela. `s.carteira`: empresa → ids. */
const carteiraDe = (s, estado, empresaId) => (s.carteira[empresaId] ?? []).map((id) => estado.usuarios.find((u) => u.id === id)).filter(Boolean);
export const pmsDaEmpresa = (s, estado, empresaId) => carteiraDe(s, estado, empresaId).filter((u) => ehPm(s, u));

/**
 * Roda `mudar` e confere as PMs de antes e de depois: recusa a segunda PM (desfazendo a mudança), grava a troca na linha
 * do tempo e manda as boas-vindas ao cliente na primeira vez. `ctx`: { estado, s, u, id, erro }.
 */
export function mudarPms({ estado, s, u, id, erro }, mudar) {
    const pms = () => new Map(estado.empresas.map((e) => [e.id, pmsDaEmpresa(s, estado, e.id)]));
    const antes = pms(), copia = structuredClone({ carteira: s.carteira, cargosDoUsuario: s.cargosDoUsuario });
    mudar();
    const depois = pms();
    for (const e of estado.empresas) {
        const a = antes.get(e.id), d = depois.get(e.id);
        if (d.length > 1 && d.some((p) => !a.includes(p))) {
            Object.assign(s, copia);
            throw erro(409, "pm_unica", `${e.nome} só pode ter uma PM. Troque a PM na aba Clientes.`);
        }
    }
    const em = new Date().toISOString();
    for (const e of estado.empresas) {
        // Contato aberto de quem deixou a PM: sem responsável, rotasContatos.js entrega na PM nova.
        const sairam = antes.get(e.id).filter((p) => !depois.get(e.id).includes(p)).map((p) => p.id);
        for (const k of s.contatos.contatos)
            if (k.status !== "resolvido" && sairam.includes(k.responsavel_id) && estado.usuarios.find((x) => x.id === k.cliente_id)?.empresa_cliente_id === e.id)
                k.responsavel_id = null;
        const de = antes.get(e.id)[0], para = depois.get(e.id)[0];
        if (de === para)
            continue;
        s.empresasEventos.push({ empresa_cliente_id: e.id, tipo: "pm", em, autor: u.nome, de: de?.nome ?? null, para: para?.nome ?? null });
        const pessoas = estado.usuarios.filter((x) => x.empresa_cliente_id === e.id && x.perfil === "cliente" && x.ativo);
        if (!para || !e.ativa || e.boas_vindas_enviadas_em || !pessoas.length)
            continue;
        e.boas_vindas_enviadas_em = em;
        for (const x of pessoas)
            estado.notificacoes.push({ id: id(), usuario_id: x.id, ticket_id: null, tipo: NOTIF_BOAS_VINDAS, texto: textoBoasVindas(para.nome, e.canal_preferido), empresa_cliente_id: e.id, lida: false, criado_em: em });
    }
}

/**
 * Devolve undefined quando a rota não é daqui. `ctx`: { estado, s, u, id, erro, papel, permissoes, visivel(chamado),
 * veDocumentos(empresa), fichaDe(empresa), telefone(corpo, campo) }.
 */
export function rotearClientes(ctx, metodo, [a, b, d], q, c) {
    const { estado, s, u, erro } = ctx;
    if (a !== "empresas-clientes" || !(b === "painel" ? !d && metodo === "GET" : ["ficha", "informacoes", "checklist", "pm"].includes(d)))
        return undefined;
    const semPermissao = (m) => erro(403, "sem_permissao", m);
    const invalido = (campo, m) => erro(400, "validacao", m, campo);
    if (u.perfil === "cliente" || !ctx.permissoes.includes("clientes.ver"))
        throw semPermissao("Seu papel não tem permissão para esta ação.");
    const operador = podeGerirClientes(ctx.papel);
    const pms = estado.usuarios.filter((x) => ehPm(s, x)).map(pessoa).sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR"));
    const pendentes = (s.convitesClientes ?? []).filter((v) => !v.aceito_em && !v.revogado_em && Date.parse(v.expira_em) > Date.now());

    // O mesmo que carregarEmpresas traz do banco.
    function completa(e) {
        const clientes = estado.usuarios.filter((x) => x.empresa_cliente_id === e.id && x.perfil === "cliente" && x.ativo);
        const chamados = estado.tickets.filter((t) => t.empresa_cliente_id === e.id), idsChamados = new Set(chamados.map((t) => t.id));
        const idsClientes = new Set(estado.usuarios.filter((x) => x.empresa_cliente_id === e.id).map((x) => x.id));
        const contatos = s.contatos.contatos.filter((k) => idsClientes.has(k.cliente_id)), idsContatos = new Set(contatos.map((k) => k.id));
        const doTime = (autor) => estado.usuarios.find((x) => x.id === autor)?.perfil !== "cliente";
        const carteira = carteiraDe(s, estado, e.id), pm = carteira.find((x) => ehPm(s, x));
        return {
            cadencia_contato_dias: 7, ...e, pm: pm ? pessoa(pm) : null, encarregados: carteira.filter((x) => temCargo(s, x, (g) => g.atende_chamados)).map(pessoa),
            na_minha_carteira: carteira.includes(u), pessoas_com_acesso: clientes.length, primeiro_cliente_nome: clientes[0]?.nome, primeiro_cliente_email: clientes[0]?.email,
            convites_pendentes: operador ? pendentes.filter((v) => v.empresa_cliente_id === e.id).length : 0,
            chamados_abertos: chamados.filter((t) => t.status !== "fechado").length,
            sla_vencidos: chamados.filter((t) => ["novo", "em_atendimento"].includes(t.status) && t.sla_vencido).length,
            contatos_abertos: contatos.filter((k) => k.status !== "resolvido").length,
            ultimo_contato_em: maisNovo([
                ...estado.mensagens.filter((m) => idsChamados.has(m.ticket_id) && m.tipo === "publica" && doTime(m.autor_id)).map((m) => m.criado_em),
                ...s.contatos.tramites.filter((t) => idsContatos.has(t.contato_id) && t.tipo === "mensagem" && t.lado === "time").map((t) => t.criado_em),
            ]),
        };
    }

    if (b === "painel") {
        const p = Object.fromEntries([...q].filter(([, v]) => v !== ""));
        const linhas = [...estado.empresas.map((e) => ({ ...linhaDoCliente(completa(e)), ve_documentos: ctx.veDocumentos(e) })), ...pendentes.filter((v) => operador && !v.empresa_cliente_id).map(linhaDoConvite)];
        const filtradas = ordenarClientes(filtrarClientes(linhas, p), p.ordenar);
        const porPagina = Number(p.por_pagina) || 20, pagina = Number(p.pagina) || 1;
        return { dados: filtradas.slice((pagina - 1) * porPagina, pagina * porPagina), total: filtradas.length, convites: filtradas.filter((l) => l.tipo === "convite").length, pagina, por_pagina: porPagina,
            indicadores: indicadoresDe(linhas), pms, pode_definir_pm: operador };
    }

    const empresa = estado.empresas.find((e) => e.id === b);
    if (!empresa)
        throw erro(404, "nao_encontrado", "Empresa cliente não encontrada.");
    const podeEditar = () => operador || pmsDaEmpresa(s, estado, empresa.id)[0]?.id === u.id;
    const exigirEditar = () => { if (!podeEditar()) throw semPermissao("Só o Operador e a PM desta empresa mudam estas informações."); };

    function linhaDoTempo() {
        const daEmpresa = estado.usuarios.filter((x) => x.empresa_cliente_id === empresa.id && x.perfil === "cliente");
        const doItem = (nome, x, assunto, fim) => [
            { tipo: `${nome}_aberto`, em: x.criado_em, numero: x.numero, assunto, [`${nome}_id`]: x.id },
            ...(fim ? [{ tipo: `${nome}_encerrado`, em: fim, numero: x.numero, assunto, [`${nome}_id`]: x.id }] : []),
        ];
        return [
            ...(empresa.convite_aceito_em ? [{ tipo: "aceite", em: empresa.convite_aceito_em, pessoa: empresa.responsavel_nome ?? daEmpresa[0]?.nome ?? empresa.nome }] : []),
            ...s.empresasEventos.filter((ev) => ev.empresa_cliente_id === empresa.id),
            ...estado.tickets.filter((t) => t.empresa_cliente_id === empresa.id && ctx.visivel(t)).flatMap((t) => doItem("chamado", t, t.assunto, t.status === "fechado" ? t.fechado_em ?? t.resolvido_em : null)),
            ...s.contatos.contatos.filter((k) => daEmpresa.some((x) => x.id === k.cliente_id))
                .flatMap((k) => doItem("contato", k, s.contatos.assuntos.find((x) => x.id === k.assunto_id)?.nome, k.status === "resolvido" ? k.resolvido_em : null)),
        ].sort((x, y) => y.em.localeCompare(x.em)).slice(0, MAX_LINHA_DO_TEMPO)
            .map((ev) => ({ tipo: ev.tipo, em: ev.em, texto: textoDoEvento(ev), chamado_id: ev.chamado_id ?? null, contato_id: ev.contato_id ?? null }));
    }
    function ficha() {
        const e = completa(empresa);
        return {
            cliente: linhaDoCliente(e), cadastro: cadastroDe(e), empresa: ctx.fichaDe(empresa),
            informacoes: Object.fromEntries(INFORMACOES.map((k) => [k, e[k] ?? null])),
            checklist: checklistDe(e, s.empresasChecklist.filter((x) => x.empresa_cliente_id === e.id)), linha_do_tempo: linhaDoTempo(),
            pessoas: estado.usuarios.filter((x) => x.empresa_cliente_id === e.id && x.perfil === "cliente").sort((x, y) => Number(y.ativo) - Number(x.ativo))
                .map((x) => ({ id: x.id, nome: x.nome, email: x.email, telefone: x.telefone ?? null, cargo_na_empresa: x.cargo_na_empresa ?? null, ativo: x.ativo, criado_em: x.criado_em ?? null, ultimo_acesso_em: x.ultimo_acesso_em ?? null })),
            convites: !operador ? [] : pendentes.filter((v) => v.empresa_cliente_id === e.id).map(({ id, nome, email, criado_em, expira_em }) => ({ id, nome, email, criado_em, expira_em })),
            pode_editar: podeEditar(), pode_definir_pm: operador, pms: operador ? pms : [],
        };
    }

    if (d === "ficha" && metodo === "GET") {
        const f = ficha();
        if (operador && empresa.convite_aceito_em)
            empresa.ficha_vista_em ??= new Date().toISOString();
        return f;
    }
    if (d === "informacoes" && metodo === "PATCH") {
        const novo = {};
        for (const k of INFORMACOES.filter((x) => c[x] !== undefined)) {
            const v = typeof c[k] === "string" ? c[k].trim() || null : c[k];
            if (v && OPCOES[k] && !OPCOES[k][v])
                throw invalido(k, "Opção inválida.");
            if (v && k.startsWith("contrato_") && Number.isNaN(Date.parse(v)))
                throw invalido(k, "Data inválida. Use AAAA-MM-DD.");
            if (v && k === "link_grupo_projeto" && !/^https?:\/\/\S+$/i.test(v))
                throw invalido(k, "Informe o endereço completo, começando com https://.");
            if (k === "cadencia_contato_dias" && (!Number.isInteger(v) || v < 1 || v > 90))
                throw invalido(k, "A cadência vai de 1 a 90 dias.");
            if (v && k === "whatsapp_comercial" && !/^[\d\s()+-]{8,40}$/.test(v))
                throw invalido(k, "Telefone inválido. Use só números, espaços, parênteses e hífen.");
            novo[k] = v;
        }
        if (!Object.keys(novo).length)
            throw invalido("corpo", "Nada para alterar.");
        exigirEditar();
        const { contrato_inicio_em: inicio, contrato_renovacao_em: renovacao } = { ...empresa, ...novo };
        if (inicio && renovacao && renovacao < inicio)
            throw invalido("contrato_renovacao_em", "A renovação não pode ser antes do início do contrato.");
        Object.assign(empresa, novo);
        return ficha();
    }
    if (d === "checklist" && metodo === "PUT") {
        if (!ITENS_MANUAIS.includes(c.item))
            throw invalido("item", "Opção inválida.");
        if (typeof c.feito !== "boolean")
            throw invalido("feito", "feito precisa ser true ou false.");
        exigirEditar();
        const igual = (x) => x.empresa_cliente_id === empresa.id && x.item === c.item;
        if (s.empresasChecklist.some(igual) !== c.feito) {
            const em = new Date().toISOString();
            if (c.feito)
                s.empresasChecklist.push({ empresa_cliente_id: empresa.id, item: c.item, feito_em: em, feito_por: u.nome });
            else
                s.empresasChecklist = s.empresasChecklist.filter((x) => !igual(x));
            s.empresasEventos.push({ empresa_cliente_id: empresa.id, tipo: "checklist", em, autor: u.nome, item: c.item, feito: c.feito });
        }
        return ficha();
    }
    if (d === "pm" && metodo === "PUT") {
        if (!operador)
            throw semPermissao("Só o Operador define a PM do cliente.");
        const pmId = c.usuario_id ?? null;
        if (pmId && !pms.some((p) => p.id === pmId))
            throw invalido("usuario_id", "Escolha alguém ativo da equipe com o cargo Project Manager.");
        mudarPms(ctx, () => {
            const saem = pmsDaEmpresa(s, estado, empresa.id).map((p) => p.id);
            s.carteira[empresa.id] = [...(pmId ? [pmId] : []), ...(s.carteira[empresa.id] ?? []).filter((x) => x !== pmId && !saem.includes(x))];
        });
        return linhaDoCliente(completa(empresa));
    }
    return undefined;
}
