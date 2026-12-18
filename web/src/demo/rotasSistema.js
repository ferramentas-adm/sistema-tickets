// Rotas dos módulos do sistema completo na API de DEMONSTRAÇÃO. Definem o contrato que o
// back-end real vai seguir (docs/api.md, seção "Protótipo").
import { executarBot, proximoBloco } from "../../../compartilhado/chatbot.js";
import { buscarArtigos, validarArtigo, visivelParaCliente } from "../../../compartilhado/conhecimento.js";
import { validarEmail } from "../../../compartilhado/email.js";
import { PERMS_ADMINISTRACAO } from "../../../compartilhado/permissoes.js";
import * as M from "./metricas";
import { carteiraPorIndice, rotearContatos } from "./rotasContatos.js";
const agoraIso = () => new Date().toISOString();
const DIA = 86_400_000;

const CLIENTES_SIMULADOS = ["u-cli-0", "u-cli-2", "u-cli-4", "u-cli-5", "u-cli-7", "u-cli-8", "u-cli-9", "u-cli-10", "u-cli-11", "u-cli-12"];
const FALAS_CLIENTE = [
    ["Oi! A IA de SDR parou de responder os leads.", "Desde hoje de manhã.", "Já reiniciei o painel.", "Perfeito, funcionou! Obrigado."],
    ["Bom dia, não consigo ver o relatório semanal.", "Aparece tudo zerado.", "Sim, é a semana atual.", "Agora apareceu, valeu!"],
    ["Olá, o convite da nova vendedora não chegou.", "O e-mail é vendas@cliente.exemplo.com.", "Ela vai olhar o spam.", "Chegou! Obrigada."],
];

function exigir(ctx, perm) {
    const papel = ctx.s.papeis.find((p) => p.id === ctx.s.papelDoUsuario[ctx.u.id]);
    if (ctx.u.perfil === "cliente" || !papel?.permissoes.includes(perm))
        throw ctx.erro(403, "sem_permissao", "Seu papel não tem permissão para esta ação.");
}
export function permissoesDe(s, u) {
    if (u.perfil === "cliente")
        return { papel: null, permissoes: [] };
    const papel = s.papeis.find((p) => p.id === s.papelDoUsuario[u.id]);
    return { papel: papel?.nome ?? null, permissoes: papel?.permissoes ?? [] };
}

/** Cargos da pessoa, na ordem da conta, e o que ela responde (mesma regra da API, decisão 0021). */
export const cargosDe = (s, id) => s.cargos.filter((g) => s.cargosDoUsuario[id]?.includes(g.id));
export const respondeDe = (s, u) => {
    const cargos = u.ativo && u.perfil !== "cliente" ? cargosDe(s, u.id) : [];
    return { contatos: cargos.some((g) => g.atende_contatos), chamados: cargos.some((g) => g.atende_chamados) };
};

/** PMs de cada cliente na demonstração: quem tem o cargo Project Manager, dividido entre as empresas (rotasContatos.js). */
export function pmsDoClienteDemo(s, e) {
    const pms = e.usuarios.filter((x) => x.ativo && x.perfil !== "cliente" && cargosDe(s, x.id).some((g) => g.nome === "Project Manager"))
        .sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR")).map((x) => x.id);
    const daEmpresa = carteiraPorIndice(e.empresas.map((x) => x.id), pms);
    return (clienteId) => daEmpresa(e.usuarios.find((x) => x.id === clienteId)?.empresa_cliente_id);
}

const filtros = (q) => ({
    dias: Math.min(90, Math.max(1, Number(q.get("dias")) || 30)),
    fila_id: q.get("fila_id") || undefined, nivel: q.get("nivel") || undefined, atendente_id: q.get("atendente_id") || undefined,
    empresa_id: q.get("empresa_id") || undefined, categoria_id: q.get("categoria_id") || undefined,
});

// ---------------------------------------------------------------- chat

function chatSaida(ctx, c) {
    const cli = ctx.estado.usuarios.find((x) => x.id === c.cliente_id);
    const espera = ctx.s.chats.filter((x) => x.status === "espera").sort((a, z) => (a.entrou_fila_em ?? "").localeCompare(z.entrou_fila_em ?? ""));
    const pos = c.status === "espera" ? espera.findIndex((x) => x.id === c.id) + 1 : null;
    const online = Object.values(ctx.s.status).filter((x) => x === "online").length || 1;
    const ultimaLida = c.lida_atendente_ate ?? "";
    return {
        id: c.id, numero: c.numero, cliente: { id: c.cliente_id, nome: cli?.nome ?? "Visitante", empresa: ctx.estado.empresas.find((e) => e.id === cli?.empresa_cliente_id)?.nome ?? null },
        fila_id: c.fila_id, fila_nome: ctx.estado.filas.find((f) => f.id === c.fila_id)?.nome ?? null,
        atendente_id: c.atendente_id, atendente_nome: ctx.estado.usuarios.find((u) => u.id === c.atendente_id)?.nome ?? null,
        status: c.status, entrou_fila_em: c.entrou_fila_em, atendido_em: c.atendido_em, encerrado_em: c.encerrado_em, criado_em: c.criado_em,
        posicao_fila: pos, espera_estimada_min: pos ? Math.max(1, Math.round((pos * 4) / online)) : null,
        nota: c.nota, comentario_nota: c.comentario_nota, ticket_id: c.ticket_id,
        nao_lidas: ctx.s.mensagensChat.filter((m) => m.chat_id === c.id && m.autor === "cliente" && m.criado_em > ultimaLida).length,
    };
}

function msgChat(ctx, c, autor, texto, extra = {}) {
    ctx.s.mensagensChat.push({ id: ctx.id(), chat_id: c.id, autor, autor_nome: extra.autor_nome ?? null, texto, opcoes: extra.opcoes, criado_em: agoraIso() });
}

function botAtivo(ctx) {
    return ctx.s.chatbots.find((b) => b.id === ctx.s.configChat.chatbot_id && b.ativo) ?? null;
}

// Motor do chatbot: o mesmo da API real (compartilhado/chatbot.js).
export { executarBot, proximoBloco };

function aplicarAcaoBot(ctx, c, acao) {
    if (!acao)
        return;
    if (acao.tipo === "transferir") {
        c.status = "espera";
        c.fila_id = acao.fila_id ?? "fila-basico";
        c.entrou_fila_em = agoraIso();
        msgChat(ctx, c, "sistema", "Cliente entrou na fila de atendimento.");
    }
    else if (acao.tipo === "abrir_chamado") {
        const cli = ctx.estado.usuarios.find((u) => u.id === c.cliente_id);
        const historico = ctx.s.mensagensChat.filter((m) => m.chat_id === c.id && m.autor === "cliente").map((m) => m.texto).join("\n");
        const t = ctx.novoTicket({ categoria_id: acao.categoria_id ?? "cat-8", empresa: cli.empresa_cliente_id ?? "emp-demo", autor: cli.id, assunto: "Chamado aberto pelo chatbot",
            descricao: `Aberto a partir do chat #${c.numero}.\n${historico || "(sem mensagens)"}`.padEnd(12, "."), prioridade: "normal", extras: {}, origem: "tela", quando: Date.now() });
        c.ticket_id = t.id;
        c.status = "encerrado";
        c.encerrado_em = agoraIso();
        msgChat(ctx, c, "sistema", `Chamado #${t.numero} aberto. Você acompanha em "Meus chamados".`);
    }
    else {
        c.status = "encerrado";
        c.encerrado_em = agoraIso();
        ctx.s.botResolvidos.push({ em: agoraIso() });
    }
}

function dentroDoHorario(ctx) {
    const l = new Date(Date.now() - 3 * 3600_000);
    const hm = `${String(l.getUTCHours()).padStart(2, "0")}:${String(l.getUTCMinutes()).padStart(2, "0")}`;
    const cfg = ctx.s.configChat;
    return cfg.dias.includes(l.getUTCDay()) && hm >= cfg.horario_inicio && hm < cfg.horario_fim;
}

/** Simulação para a demonstração: novos clientes entram na fila e clientes simulados respondem. */
function simular(ctx) {
    const agora = Date.now();
    for (const c of ctx.s.chats.filter((x) => x.status === "em_atendimento" && CLIENTES_SIMULADOS.includes(x.cliente_id))) {
        const msgs = ctx.s.mensagensChat.filter((m) => m.chat_id === c.id);
        const ultima = msgs.at(-1);
        if (ultima?.autor === "atendente" && agora - Date.parse(ultima.criado_em) > 3500) {
            const roteiro = FALAS_CLIENTE[c.numero % FALAS_CLIENTE.length];
            const ditas = msgs.filter((m) => m.autor === "cliente").length;
            const cli = ctx.estado.usuarios.find((u) => u.id === c.cliente_id);
            msgChat(ctx, c, "cliente", roteiro[Math.min(ditas, roteiro.length - 1)], { autor_nome: cli?.nome });
        }
    }
    const esperando = ctx.s.chats.filter((x) => x.status === "espera").length;
    if (esperando < 3 && agora - ctx.s.ultimaSimulacao > 75_000) {
        ctx.s.ultimaSimulacao = agora;
        const cliId = CLIENTES_SIMULADOS[Math.floor(Math.random() * CLIENTES_SIMULADOS.length)];
        if (ctx.s.chats.some((x) => x.cliente_id === cliId && ["bot", "espera", "em_atendimento"].includes(x.status)))
            return;
        const c = { id: ctx.id(), numero: ++ctx.s.ultimoChat, cliente_id: cliId, fila_id: "fila-basico", atendente_id: null, status: "espera",
            entrou_fila_em: agoraIso(), atendido_em: null, encerrado_em: null, criado_em: agoraIso(), nota: null, comentario_nota: null, ticket_id: null,
            bot_passo: null, bot_respostas: {}, lida_atendente_ate: null };
        ctx.s.chats.push(c);
        const cli = ctx.estado.usuarios.find((u) => u.id === cliId);
        msgChat(ctx, c, "sistema", "Cliente entrou na fila de atendimento.");
        msgChat(ctx, c, "cliente", FALAS_CLIENTE[c.numero % FALAS_CLIENTE.length][0], { autor_nome: cli?.nome });
    }
}

function chatDoCliente(ctx, cid) {
    const c = ctx.s.chats.find((x) => x.id === cid);
    if (!c || (ctx.u.perfil === "cliente" && c.cliente_id !== ctx.u.id))
        throw ctx.erro(404, "nao_encontrado", "Conversa não encontrada.");
    return c;
}

// ---------------------------------------------------------------- CSV

function csv(linhas) {
    if (!linhas.length)
        return "";
    const cols = Object.keys(linhas[0]);
    const esc = (v) => { const s = v === null || v === undefined ? "" : String(v); return /[";\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
    return [cols.join(";"), ...linhas.map((l) => cols.map((c) => esc(l[c])).join(";"))].join("\n");
}

// ---------------------------------------------------------------- roteador

export function rotearSistema(ctx, metodo, partes, q, c) {
    const { estado: e, s, u } = ctx;
    const [a, b, d, f] = partes;
    const base = { e, s, agora: Date.now() };
    const time = u.perfil !== "cliente";

    // ---------- cargos e contatos
    if (a === "cargos" && metodo === "GET") {
        if (!time)
            throw ctx.erro(403, "sem_permissao", "Só para o time.");
        return { dados: s.cargos };
    }
    if (a === "equipe" && d === "cargos" && metodo === "PUT") {
        if (permissoesDe(s, u).papel !== "Dono")
            throw ctx.erro(403, "sem_permissao", "Só o Operador define os cargos da equipe.");
        const ids = [...new Set(c.cargo_ids ?? [])];
        if (!ids.length)
            throw ctx.erro(400, "validacao", "Escolha pelo menos um cargo.", "cargo_ids");
        if (ids.some((x) => !s.cargos.some((g) => g.id === x)))
            throw ctx.erro(400, "validacao", "Cargo não encontrado.", "cargo_ids");
        if (!e.usuarios.some((x) => x.id === b && x.perfil !== "cliente" && x.ativo))
            throw ctx.erro(404, "nao_encontrado", "Pessoa da equipe não encontrada.");
        s.cargosDoUsuario[b] = ids;
        return { id: b, cargos: cargosDe(s, b).map(({ id, nome }) => ({ id, nome })) };
    }
    if (a === "contatos") {
        const { permissoes } = permissoesDe(s, u);
        const equipe = e.usuarios.filter((x) => x.perfil !== "cliente");
        return rotearContatos({
            st: s.contatos, id: ctx.id, erro: ctx.erro, pmsDoCliente: pmsDoClienteDemo(s, e),
            u: { id: u.id, nome: u.nome, cliente: !time, responde: respondeDe(s, u).contatos,
                administra: time && PERMS_ADMINISTRACAO.some((p) => permissoes.includes(p)) },
            arquivos: ctx.arquivos, limiteMb: e.config.tamanho_max_anexo_mb,
            clientes: e.usuarios.filter((x) => x.perfil === "cliente" && x.ativo).map((x) => ({ id: x.id, nome: x.nome, email: x.email, empresa: e.empresas.find((y) => y.id === x.empresa_cliente_id)?.nome ?? null })),
            equipe: equipe.filter((x) => respondeDe(s, x).contatos).map((x) => ({ id: x.id, nome: x.nome })).sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR")),
            nomes: Object.fromEntries(equipe.map((x) => [x.id, x.nome])),
        }, metodo, partes, q, ctx.corpo);
    }

    // ---------- painel e relatórios
    if (a === "painel" && metodo === "GET") {
        exigir(ctx, "relatorios.ver");
        const fl = filtros(q);
        return M.painel(base, fl);
    }
    if (a === "inicio" && metodo === "GET") {
        if (!time)
            throw ctx.erro(403, "sem_permissao", "Só para o time.");
        const fl = { dias: 7 };
        const meus = e.tickets.filter((t) => t.responsavel_id === u.id);
        return {
            kpis: M.kpis(base, { ...fl, ...(permissoesDe(s, u).permissoes.includes("chamados.ver_todos") ? {} : { atendente_id: u.id }) }),
            grafico: M.serieDiaria(base, { dias: 14 }),
            contadores: {
                meus_abertos: meus.filter((t) => ["novo", "em_atendimento"].includes(t.status)).length,
                meus_aguardando: meus.filter((t) => t.status === "aguardando_cliente").length,
                sem_responsavel: e.tickets.filter((t) => t.status === "novo" && !t.responsavel_id).length,
                vencidos: e.tickets.filter((t) => ["novo", "em_atendimento"].includes(t.status) && t.sla_vencido).length,
                chats_espera: s.chats.filter((x) => x.status === "espera").length,
            },
        };
    }
    if (a === "relatorios" && b === "catalogo") {
        exigir(ctx, "relatorios.ver");
        return { dados: M.CATALOGO };
    }
    if (a === "relatorios" && b && metodo === "GET") {
        exigir(ctx, "relatorios.ver");
        return M.relatorio(base, b, filtros(q));
    }
    if (a === "relatorios-personalizados") {
        exigir(ctx, "relatorios.ver");
        if (b === "previa" && metodo === "POST")
            return M.relatorioPersonalizado(base, c);
        if (!b && metodo === "GET")
            return { dados: s.relatoriosPersonalizados };
        if (!b && metodo === "POST") {
            const r = { id: ctx.id(), nome: String(c.nome || "Relatório sem nome"), fonte: c.fonte, agrupar_por: c.agrupar_por, metrica: c.metrica, periodo_dias: Number(c.periodo_dias) || 30, visualizacao: c.visualizacao ?? "grafico", criado_em: agoraIso() };
            s.relatoriosPersonalizados.push(r);
            return r;
        }
        const rp = s.relatoriosPersonalizados.find((x) => x.id === b);
        if (!rp)
            throw ctx.erro(404, "nao_encontrado", "Relatório não encontrado.");
        if (d === "resultado")
            return M.relatorioPersonalizado(base, rp);
        if (metodo === "DELETE") {
            s.relatoriosPersonalizados = s.relatoriosPersonalizados.filter((x) => x.id !== b);
            return null;
        }
    }
    if (a === "exportar" && b) {
        exigir(ctx, "relatorios.exportar");
        const empresa = (id) => e.empresas.find((x) => x.id === id)?.nome ?? "";
        const dados = {
            clientes: () => csv(e.usuarios.filter((x) => x.perfil === "cliente").map((x) => ({ nome: x.nome, email: x.email, empresa: empresa(x.empresa_cliente_id), ativo: x.ativo ? "sim" : "não", chamados: e.tickets.filter((t) => t.aberto_por_id === x.id).length }))),
            chamados: () => csv(e.tickets.map((t) => ({ numero: t.numero, assunto: t.assunto, empresa: empresa(t.empresa_cliente_id), nivel: t.nivel, status: t.status, prioridade: t.prioridade, criado_em: t.criado_em, resolvido_em: t.resolvido_em ?? "", sla_vencido: t.sla_vencido ? "sim" : "não" }))),
            chats: () => csv(s.chats.map((x) => ({ numero: x.numero, cliente: e.usuarios.find((y) => y.id === x.cliente_id)?.nome, status: x.status, entrou_fila_em: x.entrou_fila_em ?? "", atendido_em: x.atendido_em ?? "", encerrado_em: x.encerrado_em ?? "", nota: x.nota ?? "" }))),
            avaliacoes: () => csv(s.avaliacoes.map((x) => ({ origem: x.origem, numero: x.numero, cliente: x.cliente_nome, atendente: x.atendente_nome ?? "", nota: x.nota, nps: x.nps ?? "", comentario: x.comentario ?? "", criado_em: x.criado_em }))),
            backup: () => JSON.stringify({ gerado_em: agoraIso(), conta: s.conta, chamados: e.tickets, mensagens: e.mensagens.filter((m) => m.tipo !== "nota_interna" || true), clientes: e.usuarios, empresas: e.empresas, chats: s.chats, avaliacoes: s.avaliacoes }, null, 2),
        };
        if (!dados[b])
            throw ctx.erro(404, "nao_encontrado", "Tipo de exportação inválido.");
        return { nome_arquivo: `${b}-${new Date().toISOString().slice(0, 10)}.${b === "backup" ? "json" : "csv"}`, tipo: b === "backup" ? "application/json" : "text/csv", conteudo: dados[b]() };
    }

    // ---------- chat: lado do cliente
    if (a === "chat") {
        if (b === "config") {
            const cfg = s.configChat;
            return { ...cfg, online: dentroDoHorario(ctx) && Object.values(s.status).includes("online"), dentro_horario: dentroDoHorario(ctx) };
        }
        if (b === "ativo") {
            const c2 = s.chats.filter((x) => x.cliente_id === u.id && (["bot", "espera", "em_atendimento"].includes(x.status) || (x.status === "encerrado" && !x.nota && Date.now() - Date.parse(x.encerrado_em ?? "") < 10 * 60_000)))
                .sort((x, y) => y.criado_em.localeCompare(x.criado_em))[0];
            return c2 ? { chat: chatSaida(ctx, c2), mensagens: s.mensagensChat.filter((m) => m.chat_id === c2.id) } : { chat: null, mensagens: [] };
        }
        if (b === "iniciar" && metodo === "POST") {
            const novo = { id: ctx.id(), numero: ++s.ultimoChat, cliente_id: u.id, fila_id: null, atendente_id: null, status: "bot",
                entrou_fila_em: null, atendido_em: null, encerrado_em: null, criado_em: agoraIso(), nota: null, comentario_nota: null, ticket_id: null,
                bot_passo: null, bot_respostas: {}, lida_atendente_ate: null };
            s.chats.push(novo);
            const bot = botAtivo(ctx);
            if (!dentroDoHorario(ctx)) {
                msgChat(ctx, novo, "bot", s.configChat.mensagem_offline, { autor_nome: "Assistente" });
            }
            if (bot) {
                const r = executarBot(bot, bot.inicio, (texto, opcoes) => msgChat(ctx, novo, "bot", texto, { autor_nome: "Assistente", opcoes }), s.artigos.filter((x) => visivelParaCliente(x, s.produtosDaEmpresa[u.empresa_cliente_id ?? ""] ?? [])));
                novo.bot_passo = r.aguardando;
                aplicarAcaoBot(ctx, novo, r.acao);
            }
            else {
                msgChat(ctx, novo, "bot", s.configChat.saudacao, { autor_nome: "Assistente" });
                aplicarAcaoBot(ctx, novo, { tipo: "transferir", fila_id: "fila-basico" });
            }
            return { chat: chatSaida(ctx, novo), mensagens: s.mensagensChat.filter((m) => m.chat_id === novo.id) };
        }
        const c2 = chatDoCliente(ctx, b);
        if (!d && metodo === "GET")
            return { chat: chatSaida(ctx, c2), mensagens: s.mensagensChat.filter((m) => m.chat_id === c2.id) };
        if (d === "mensagens" && metodo === "POST") {
            const texto = String(c.texto ?? "").trim();
            const opcao = c.opcao_id === undefined ? undefined : String(c.opcao_id);
            if (!texto && opcao === undefined)
                throw ctx.erro(400, "validacao", "Escreva uma mensagem.", "texto");
            if (c2.status === "encerrado" || c2.status === "abandonado")
                throw ctx.erro(409, "transicao_invalida", "A conversa foi encerrada.");
            const bot = botAtivo(ctx);
            const rotulo = opcao !== undefined && c2.bot_passo ? bot?.blocos.find((x) => x.id === c2.bot_passo)?.opcoes[Number(opcao)]?.rotulo : undefined;
            msgChat(ctx, c2, "cliente", rotulo ?? texto, { autor_nome: u.nome });
            if (c2.status === "bot" && bot && c2.bot_passo) {
                const prox = proximoBloco(bot, c2.bot_passo, texto || rotulo || "", opcao);
                if (prox.variavel)
                    c2.bot_respostas[prox.variavel[0]] = prox.variavel[1];
                const r = executarBot(bot, prox.proximo, (t, opcoes) => msgChat(ctx, c2, "bot", t, { autor_nome: "Assistente", opcoes }), s.artigos.filter((x) => visivelParaCliente(x, s.produtosDaEmpresa[u.empresa_cliente_id ?? ""] ?? [])));
                c2.bot_passo = r.aguardando;
                aplicarAcaoBot(ctx, c2, r.acao);
            }
            return { chat: chatSaida(ctx, c2), mensagens: s.mensagensChat.filter((m) => m.chat_id === c2.id) };
        }
        if (d === "encerrar" && metodo === "POST") {
            if (c2.status === "espera")
                c2.status = "abandonado";
            else
                c2.status = "encerrado";
            c2.encerrado_em = agoraIso();
            msgChat(ctx, c2, "sistema", "O cliente encerrou a conversa.");
            return chatSaida(ctx, c2);
        }
        if (d === "avaliar" && metodo === "POST") {
            const nota = Number(c.nota);
            if (!(nota >= 1 && nota <= 5))
                throw ctx.erro(400, "validacao", "Escolha uma nota de 1 a 5.", "nota");
            c2.nota = nota;
            c2.comentario_nota = c.comentario || null;
            s.avaliacoes.push({ id: ctx.id(), origem: "chat", referencia: c2.id, numero: c2.numero, cliente_nome: u.nome,
                empresa: e.empresas.find((x) => x.id === u.empresa_cliente_id)?.nome ?? null, atendente_id: c2.atendente_id,
                atendente_nome: e.usuarios.find((x) => x.id === c2.atendente_id)?.nome ?? null, fila_nome: e.filas.find((x) => x.id === c2.fila_id)?.nome ?? null,
                nota, nps: null, comentario: c2.comentario_nota, criado_em: agoraIso() });
            return chatSaida(ctx, c2);
        }
    }

    // ---------- chat: lado do consultor
    if (a === "chats") {
        if (!time)
            throw ctx.erro(403, "sem_permissao", "Só para o time.");
        simular(ctx);
        if (!b && metodo === "GET") {
            const filtro = q.get("situacao") ?? "ativos";
            let lista = s.chats;
            if (filtro === "ativos")
                lista = lista.filter((x) => x.status === "espera" || (x.status === "em_atendimento" && (x.atendente_id === u.id || q.get("todos") === "1")));
            else if (filtro === "historico") {
                const todos = permissoesDe(s, u).permissoes.includes("chat.supervisionar") && q.get("meus") !== "1";
                lista = lista.filter((x) => (x.status === "encerrado" || x.status === "abandonado") && (todos || x.atendente_id === u.id));
            }
            else if (filtro === "em_atendimento")
                lista = lista.filter((x) => x.status === "em_atendimento");
            const busca = q.get("busca")?.toLowerCase();
            const saida = lista.map((x) => chatSaida(ctx, x)).filter((x) => !busca || x.cliente.nome.toLowerCase().includes(busca) || String(x.numero) === busca)
                .sort((x, y) => (y.encerrado_em ?? y.entrou_fila_em ?? y.criado_em).localeCompare(x.encerrado_em ?? x.entrou_fila_em ?? x.criado_em));
            return { dados: filtro === "historico" ? saida.slice(0, 200) : saida, minha_capacidade: s.configChat.limite_chats_por_atendente, meu_status: s.status[u.id] ?? "offline" };
        }
        const c2 = s.chats.find((x) => x.id === b);
        if (!c2)
            throw ctx.erro(404, "nao_encontrado", "Conversa não encontrada.");
        if (!d && metodo === "GET") {
            if (c2.atendente_id === u.id)
                c2.lida_atendente_ate = agoraIso();
            const cli = e.usuarios.find((x) => x.id === c2.cliente_id);
            return { chat: chatSaida(ctx, c2), mensagens: s.mensagensChat.filter((m) => m.chat_id === c2.id), respostas_bot: c2.bot_respostas,
                outros_chamados: e.tickets.filter((t) => t.aberto_por_id === cli?.id).slice(-5).reverse().map((t) => ({ id: t.id, numero: t.numero, assunto: t.assunto, status: t.status })) };
        }
        if (d === "aceitar" && metodo === "POST") {
            if (c2.status !== "espera")
                throw ctx.erro(409, "transicao_invalida", "Esta conversa já foi atendida.");
            const meus = s.chats.filter((x) => x.atendente_id === u.id && x.status === "em_atendimento").length;
            if (meus >= s.configChat.limite_chats_por_atendente)
                throw ctx.erro(409, "limite_chats", `Você já está em ${meus} conversas (limite ${s.configChat.limite_chats_por_atendente}).`);
            c2.status = "em_atendimento";
            c2.atendente_id = u.id;
            c2.atendido_em = agoraIso();
            c2.lida_atendente_ate = agoraIso();
            if (s.status[u.id] !== "online")
                s.status[u.id] = "online";
            msgChat(ctx, c2, "sistema", `${u.nome} entrou na conversa.`);
            return chatSaida(ctx, c2);
        }
        if (d === "mensagens" && metodo === "POST") {
            if (c2.status !== "em_atendimento" || c2.atendente_id !== u.id)
                throw ctx.erro(409, "transicao_invalida", "Aceite a conversa antes de responder.");
            const texto = String(c.texto ?? "").trim();
            if (!texto)
                throw ctx.erro(400, "validacao", "Escreva uma mensagem.", "texto");
            msgChat(ctx, c2, "atendente", texto, { autor_nome: u.nome });
            c2.lida_atendente_ate = agoraIso();
            return chatSaida(ctx, c2);
        }
        if (d === "transferir" && metodo === "POST") {
            if (c.atendente_id) {
                c2.atendente_id = String(c.atendente_id);
                msgChat(ctx, c2, "sistema", `Conversa transferida para ${e.usuarios.find((x) => x.id === c.atendente_id)?.nome}.`);
            }
            else {
                c2.fila_id = String(c.fila_id ?? c2.fila_id);
                c2.atendente_id = null;
                c2.status = "espera";
                c2.entrou_fila_em = agoraIso();
                msgChat(ctx, c2, "sistema", `Conversa transferida para a fila ${e.filas.find((x) => x.id === c2.fila_id)?.nome}.`);
            }
            return chatSaida(ctx, c2);
        }
        if (d === "encerrar" && metodo === "POST") {
            c2.status = "encerrado";
            c2.encerrado_em = agoraIso();
            msgChat(ctx, c2, "sistema", s.configChat.avaliacao_ao_final ? "Conversa encerrada. Que tal avaliar o atendimento?" : "Conversa encerrada.");
            return chatSaida(ctx, c2);
        }
        if (d === "converter" && metodo === "POST") {
            const cli = e.usuarios.find((x) => x.id === c2.cliente_id);
            const texto = s.mensagensChat.filter((m) => m.chat_id === c2.id && m.autor !== "sistema").map((m) => `${m.autor_nome ?? m.autor}: ${m.texto}`).join("\n");
            const t = ctx.novoTicket({ categoria_id: String(c.categoria_id ?? "cat-8"), empresa: cli.empresa_cliente_id ?? "emp-demo", autor: cli.id,
                assunto: String(c.assunto || `Atendimento do chat #${c2.numero}`).slice(0, 150), descricao: `Conversa do chat #${c2.numero}:\n${texto}`.padEnd(12, "."), prioridade: "normal", extras: {}, origem: "tela", quando: Date.now() });
            // Só nasce assumido se quem abriu responde chamados (igual à API).
            if (respondeDe(s, u).chamados)
                t.responsavel_id = u.id;
            c2.ticket_id = t.id;
            msgChat(ctx, c2, "sistema", `Chamado #${t.numero} aberto a partir desta conversa.`);
            return { ticket_id: t.id, numero: t.numero };
        }
        void f;
    }
    if (a === "equipe" && b && d === "atividade" && metodo === "GET") {
        const perms = permissoesDe(s, u).permissoes;
        if (!(perms.includes("chamados.ver_todos") || perms.includes("chat.supervisionar") || b === u.id))
            throw ctx.erro(403, "sem_permissao", "Seu papel não pode ver a atividade de outros atendentes.");
        const alvo = e.usuarios.find((x) => x.id === b && x.perfil !== "cliente");
        if (!alvo)
            throw ctx.erro(404, "nao_encontrado", "Atendente não encontrado.");
        const ABERTOS = ["novo", "em_atendimento", "aguardando_cliente"];
        const nomeDe = (id) => e.usuarios.find((x) => x.id === id)?.nome ?? null;
        const empresaDe = (id) => e.empresas.find((x) => x.id === id)?.nome ?? "—";
        const meus = e.tickets.filter((t) => t.responsavel_id === alvo.id);
        const desde30 = Date.now() - 30 * DIA;
        const resolvidos = meus.filter((t) => t.resolvido_em && Date.parse(t.resolvido_em) >= desde30);
        const avs = s.avaliacoes.filter((x) => x.atendente_id === alvo.id && Date.parse(x.criado_em) >= desde30);
        const enviados = e.mensagens.filter((m) => m.autor_id === alvo.id && m.tipo === "publica").sort((x, y) => y.criado_em.localeCompare(x.criado_em));
        const r1 = (v) => (v === null ? null : Math.round(v * 10) / 10);
        return {
            usuario: { id: alvo.id, nome: alvo.nome, email: alvo.email, status: s.status[alvo.id] ?? "offline", papel: s.papeis.find((p) => p.id === s.papelDoUsuario[alvo.id])?.nome ?? null },
            resumo: {
                abertos: meus.filter((t) => ABERTOS.includes(t.status)).length,
                aguardando_cliente: meus.filter((t) => t.status === "aguardando_cliente").length,
                vencidos: meus.filter((t) => ABERTOS.includes(t.status) && t.sla_vencido).length,
                resolvidos_30d: resolvidos.length,
                tmr_horas: r1(resolvidos.length ? resolvidos.reduce((acc, t) => acc + (Date.parse(t.resolvido_em) - Date.parse(t.criado_em)) / 3_600_000, 0) / resolvidos.length : null),
                nota_media: r1(avs.length ? avs.reduce((acc, x) => acc + x.nota, 0) / avs.length : null),
                chats_ativos: s.chats.filter((c) => c.atendente_id === alvo.id && c.status === "em_atendimento").length,
            },
            chamados_abertos: meus.filter((t) => ABERTOS.includes(t.status)).sort((x, y) => x.criado_em.localeCompare(y.criado_em)).map((t) => {
                const ult = enviados.find((m) => m.ticket_id === t.id);
                return {
                    id: t.id, numero: t.numero, assunto: t.assunto, status: t.status, prioridade: t.prioridade, empresa: empresaDe(t.empresa_cliente_id),
                    cliente: nomeDe(t.aberto_por_id), criado_em: t.criado_em,
                    sla: { vence_em: t.sla_vence_em, vencido: t.sla_vencido, alerta: t.sla_alerta_enviado, pausado: t.sla_pausado_em !== null },
                    ultimo_envio: ult ? { texto: ult.corpo, em: ult.criado_em } : null,
                };
            }),
            tratativas: enviados.slice(0, 30).map((m) => {
                const t = e.tickets.find((x) => x.id === m.ticket_id);
                return { ticket_id: m.ticket_id, numero: t?.numero ?? 0, assunto: t?.assunto ?? "", cliente: nomeDe(t?.aberto_por_id ?? null), texto: m.corpo, em: m.criado_em };
            }),
            chats: s.chats.filter((c) => c.atendente_id === alvo.id).sort((x, y) => (y.atendido_em ?? y.criado_em).localeCompare(x.atendido_em ?? x.criado_em)).slice(0, 10)
                .map((c) => ({ id: c.id, numero: c.numero, cliente: nomeDe(c.cliente_id) ?? "Cliente", status: c.status, atendido_em: c.atendido_em, encerrado_em: c.encerrado_em })),
        };
    }
    if (a === "equipe" && b === "status") {
        if (!time)
            throw ctx.erro(403, "sem_permissao", "Só para o time.");
        return { dados: e.usuarios.filter((x) => x.perfil !== "cliente" && x.ativo).map((x) => ({
                id: x.id, nome: x.nome, status: s.status[x.id] ?? "offline", motivo_pausa: s.pausaMotivo[x.id] ?? null,
                filas: e.membros.filter((m) => m.usuario_id === x.id && m.ativo).map((m) => e.filas.find((fl) => fl.id === m.fila_id)?.nome),
                chats_ativos: s.chats.filter((ch) => ch.atendente_id === x.id && ch.status === "em_atendimento").length,
                chamados_abertos: e.tickets.filter((t) => t.responsavel_id === x.id && ["novo", "em_atendimento", "aguardando_cliente"].includes(t.status)).length,
            })), fila_espera: s.chats.filter((x) => x.status === "espera").length };
    }
    if (a === "me" && b === "status" && metodo === "PUT") {
        const novo = String(c.status);
        const aberta = s.pausas.find((p) => p.usuario_id === u.id && !p.fim);
        if (aberta)
            aberta.fim = agoraIso();
        s.status[u.id] = novo;
        s.pausaMotivo[u.id] = novo === "pausa" ? String(c.motivo || "Pausa") : null;
        if (novo === "pausa")
            s.pausas.push({ id: ctx.id(), usuario_id: u.id, motivo: s.pausaMotivo[u.id], inicio: agoraIso(), fim: null });
        return { status: novo, motivo: s.pausaMotivo[u.id] };
    }
    if (a === "pausas") {
        exigir(ctx, "chat.supervisionar");
        return { dados: s.pausas.map((p) => ({ ...p, usuario_nome: e.usuarios.find((x) => x.id === p.usuario_id)?.nome, minutos: Math.round(((p.fim ? Date.parse(p.fim) : Date.now()) - Date.parse(p.inicio)) / 60_000) })).sort((x, y) => y.inicio.localeCompare(x.inicio)) };
    }

    // ---------- chatbots
    if (a === "chatbots") {
        exigir(ctx, "chatbot.editar");
        if (!b && metodo === "GET")
            return { dados: s.chatbots, em_uso: s.configChat.chatbot_id };
        if (!b && metodo === "POST") {
            const bot = { id: ctx.id(), nome: String(c.nome || "Novo chatbot"), ativo: false, canal: "chat", inicio: "b1", atualizado_em: agoraIso(),
                blocos: [{ id: "b1", tipo: "menu", texto: "Olá! Como posso ajudar?", opcoes: [{ rotulo: "Falar com um consultor", proximo: "b2" }] }, { id: "b2", tipo: "transferir", texto: "Vou te passar para um consultor.", fila_id: "fila-basico" }] };
            s.chatbots.push(bot);
            return bot;
        }
        const bot = s.chatbots.find((x) => x.id === b);
        if (!bot)
            throw ctx.erro(404, "nao_encontrado", "Chatbot não encontrado.");
        if (d === "simular" && metodo === "POST") {
            const falas = [];
            const dizer = (texto, opcoes) => falas.push({ autor: "bot", texto, opcoes });
            const rascunho = c.bot ?? bot;
            let passo = c.passo ? String(c.passo) : rascunho.inicio;
            if (c.passo) {
                const p = proximoBloco(rascunho, passo, String(c.texto ?? ""), c.opcao_id === undefined ? undefined : String(c.opcao_id));
                passo = p.proximo ?? "";
            }
            const r = executarBot(rascunho, passo || null, dizer, s.artigos);
            return { falas, aguardando: r.aguardando, acao: r.acao };
        }
        if (metodo === "PUT") {
            Object.assign(bot, c, { id: bot.id, atualizado_em: agoraIso() });
            if (c.ativo && c.usar_no_chat)
                s.configChat.chatbot_id = bot.id;
            return bot;
        }
        if (metodo === "DELETE") {
            s.chatbots = s.chatbots.filter((x) => x.id !== b);
            if (s.configChat.chatbot_id === b)
                s.configChat.chatbot_id = null;
            return null;
        }
    }

    // ---------- satisfação
    if (a === "avaliacoes") {
        exigir(ctx, "satisfacao.ver");
        const fl = filtros(q);
        const desde = Date.now() - fl.dias * DIA;
        const origem = q.get("origem");
        const lista = s.avaliacoes.filter((x) => Date.parse(x.criado_em) >= desde && (!origem || x.origem === origem) && (!fl.atendente_id || x.atendente_id === fl.atendente_id))
            .sort((x, y) => y.criado_em.localeCompare(x.criado_em));
        return { dados: lista.slice(0, 200), kpis: M.kpis(base, fl).filter((k) => ["csat", "nota", "nps"].includes(k.chave)), distribuicao: M.distribuicaoNotas(base, fl), total: lista.length };
    }
    if (a === "tickets" && d === "avaliar" && metodo === "POST") {
        const t = ctx.ticketVisivel(b);
        if (u.perfil !== "cliente")
            throw ctx.erro(403, "sem_permissao", "Só o cliente avalia.");
        const nota = Number(c.nota);
        if (!(nota >= 1 && nota <= 5))
            throw ctx.erro(400, "validacao", "Escolha uma nota de 1 a 5.", "nota");
        s.avaliacoes = s.avaliacoes.filter((x) => !(x.origem === "chamado" && x.referencia === t.id));
        s.avaliacoes.push({ id: ctx.id(), origem: "chamado", referencia: t.id, numero: t.numero, cliente_nome: u.nome, empresa: e.empresas.find((x) => x.id === t.empresa_cliente_id)?.nome ?? null,
            atendente_id: t.responsavel_id, atendente_nome: e.usuarios.find((x) => x.id === t.responsavel_id)?.nome ?? null, fila_nome: e.filas.find((x) => x.id === t.fila_id)?.nome ?? null,
            nota, nps: c.nps === undefined || c.nps === null ? null : Number(c.nps), comentario: c.comentario || null, criado_em: agoraIso() });
        return { ok: true };
    }
    if (a === "tickets" && d === "avaliacao" && metodo === "GET") {
        const t = ctx.ticketVisivel(b);
        return s.avaliacoes.find((x) => x.origem === "chamado" && x.referencia === t.id) ?? null;
    }

    // ---------- base de conhecimento (FAQ) por produto: mesmas regras da API real
    //  (compartilhado/conhecimento.js): cliente vê só publicados do produto da empresa dele.
    const meusProdutos = () => s.produtosDaEmpresa[u.empresa_cliente_id ?? ""] ?? [];
    const paraCliente = (x) => { const { publicado: _p, a_validar: _a, visualizacoes: _v, util: _u, ...resto } = x; return resto; };
    const artigoVisivel = (id) => {
        const art = s.artigos.find((x) => x.id === id);
        if (!art || (!time && !visivelParaCliente(art, meusProdutos())))
            throw ctx.erro(404, "nao_encontrado", "Artigo não encontrado.");
        return art;
    };
    const resolverProdutos = (lista) => {
        if (!Array.isArray(lista))
            throw ctx.erro(400, "validacao", "produtos precisa ser uma lista.", "produtos");
        return [...new Set(lista.map((p) => {
                const prod = s.produtos.find((x) => x.id === p || x.id_externo === p);
                if (!prod)
                    throw ctx.erro(400, "produto_nao_encontrado", `Produto ${String(p)} não cadastrado.`, "produtos");
                return prod.id;
            }))];
    };
    if (a === "produtos") {
        if (metodo === "GET")
            return { dados: time ? s.produtos : s.produtos.filter((p) => p.ativo && meusProdutos().includes(p.id)) };
        exigir(ctx, "admin.estrutura");
        if (!b && metodo === "POST") {
            const p = { id: ctx.id(), id_externo: String(c.id_externo ?? ""), nome: String(c.nome ?? ""), descricao: c.descricao ?? null, ativo: c.ativo !== false, ordem: Number(c.ordem ?? s.produtos.length + 1) };
            if (!p.id_externo || !p.nome)
                throw ctx.erro(400, "validacao", "Informe o código e o nome do produto.", "nome");
            const existente = s.produtos.find((x) => x.id_externo === p.id_externo);
            if (existente) {
                Object.assign(existente, { ...p, id: existente.id });
                return { dados: [existente] };
            }
            s.produtos.push(p);
            return { dados: [p] };
        }
        const prod = s.produtos.find((x) => x.id === b);
        if (!prod)
            throw ctx.erro(404, "nao_encontrado", "Produto não encontrado.");
        if (metodo === "PATCH") {
            Object.assign(prod, c, { id: prod.id });
            return prod;
        }
    }
    if (a === "empresas-clientes" && d === "produtos" && metodo === "PUT") {
        exigir(ctx, "clientes.editar");
        if (!e.empresas.some((x) => x.id === b))
            throw ctx.erro(404, "nao_encontrado", "Empresa não encontrada.");
        s.produtosDaEmpresa[b] = resolverProdutos(c.produtos);
        return { empresa_cliente_id: b, produtos: s.produtosDaEmpresa[b] };
    }
    if (a === "artigos") {
        if (metodo === "GET" && !b) {
            let lista = s.artigos.slice().sort((x, y) => x.ordem - y.ordem || x.titulo.localeCompare(y.titulo));
            if (!time)
                lista = lista.filter((x) => visivelParaCliente(x, meusProdutos()));
            else if (q.get("produto"))
                lista = lista.filter((x) => x.produtos.length === 0 || x.produtos.includes(q.get("produto")));
            if (q.get("secao"))
                lista = lista.filter((x) => x.secao === q.get("secao"));
            if (q.get("busca")?.trim())
                lista = buscarArtigos(lista, q.get("busca"), 30);
            return { dados: time ? lista : lista.map(paraCliente) };
        }
        if (metodo === "GET" && b) {
            const art = artigoVisivel(b);
            if (!time) {
                art.visualizacoes = (art.visualizacoes ?? 0) + 1;
                return paraCliente(art);
            }
            return art;
        }
        if (metodo === "POST" && d === "util") {
            artigoVisivel(b);
            return { ok: true };
        }
        exigir(ctx, "artigos.editar");
        const gravar = (corpo, parcial, alvo) => {
            let v;
            try {
                v = validarArtigo(corpo, parcial);
            }
            catch (x) {
                const er = x;
                throw ctx.erro(400, "validacao", er.message, er.campo);
            }
            const produtos = v.produtos ? resolverProdutos(v.produtos) : undefined;
            const art = alvo ?? { id: ctx.id(), codigo: null, titulo: "", resposta: "", secao: null, url: null, categoria_id: null, palavras_chave: [], produtos: [], ordem: 0, publicado: false, a_validar: false, visualizacoes: 0, util: null };
            Object.assign(art, v, produtos ? { produtos } : {});
            if (art.codigo && s.artigos.some((x) => x !== art && x.codigo === art.codigo))
                throw ctx.erro(409, "codigo_em_uso", "Já existe um artigo com este código.", "codigo");
            if (!alvo)
                s.artigos.push(art);
            return art;
        };
        if (b === "importar" && metodo === "POST") {
            const lista = c.artigos ?? [];
            for (const item of lista)
                gravar(item, false, s.artigos.find((x) => x.codigo && x.codigo === item.codigo));
            return { importados: lista.length, produtos: 0 };
        }
        if (!b && metodo === "POST")
            return gravar(c, false);
        const art = s.artigos.find((x) => x.id === b);
        if (!art)
            throw ctx.erro(404, "nao_encontrado", "Artigo não encontrado.");
        if (metodo === "PATCH")
            return gravar(c, true, art);
        if (metodo === "DELETE") {
            s.artigos = s.artigos.filter((x) => x.id !== b);
            return null;
        }
    }

    // ---------- clientes e empresas
    if (a === "clientes") {
        exigir(ctx, "clientes.ver");
        if (b === "importar" && metodo === "POST") {
            exigir(ctx, "clientes.editar");
            const linhas = c.linhas ?? [];
            let criados = 0, atualizados = 0;
            const erros = [];
            linhas.forEach((l, i) => {
                const em = validarEmail(l.email);
                if (!l.nome || !em.ok) {
                    erros.push(`Linha ${i + 2}: nome e e-mail válidos são obrigatórios.`);
                    return;
                }
                l.email = em.email;
                let emp = e.empresas.find((x) => x.nome.toLowerCase() === (l.empresa ?? "").toLowerCase());
                if (!emp) {
                    emp = { id: ctx.id(), id_externo: ctx.id().slice(0, 8), nome: l.empresa || "Sem empresa", ativa: true };
                    e.empresas.push(emp);
                }
                const ex = e.usuarios.find((x) => x.email.toLowerCase() === l.email.toLowerCase());
                if (ex) {
                    ex.nome = l.nome;
                    ex.empresa_cliente_id = emp.id;
                    atualizados++;
                }
                else {
                    e.usuarios.push({ id: ctx.id(), id_externo: ctx.id().slice(0, 8), nome: l.nome, email: l.email, perfil: "cliente", ativo: true, empresa_cliente_id: emp.id });
                    criados++;
                }
            });
            return { criados, atualizados, erros };
        }
        if (!b && metodo === "GET") {
            const busca = q.get("busca")?.toLowerCase();
            const emp = q.get("empresa_id");
            return { dados: e.usuarios.filter((x) => x.perfil === "cliente" && (!emp || x.empresa_cliente_id === emp) && (!busca || x.nome.toLowerCase().includes(busca) || x.email.toLowerCase().includes(busca)))
                    .map((x) => ({ id: x.id, nome: x.nome, email: x.email, ativo: x.ativo, empresa_id: x.empresa_cliente_id, empresa: e.empresas.find((y) => y.id === x.empresa_cliente_id)?.nome ?? "—",
                    chamados: e.tickets.filter((t) => t.aberto_por_id === x.id).length, abertos: e.tickets.filter((t) => t.aberto_por_id === x.id && !["resolvido", "fechado"].includes(t.status)).length,
                    chats: s.chats.filter((ch) => ch.cliente_id === x.id).length, ultimo: e.tickets.filter((t) => t.aberto_por_id === x.id).map((t) => t.criado_em).sort().at(-1) ?? null })) };
        }
        exigir(ctx, "clientes.editar");
        if (!b && metodo === "POST") {
            if (!c.nome || !c.email)
                throw ctx.erro(400, "validacao", "Nome e e-mail são obrigatórios.", "nome");
            const novo = { id: ctx.id(), id_externo: ctx.id().slice(0, 8), nome: String(c.nome), email: String(c.email), perfil: "cliente", ativo: true, empresa_cliente_id: String(c.empresa_id ?? e.empresas[0].id) };
            e.usuarios.push(novo);
            return novo;
        }
        const cli = e.usuarios.find((x) => x.id === b && x.perfil === "cliente");
        if (!cli)
            throw ctx.erro(404, "nao_encontrado", "Cliente não encontrado.");
        if (metodo === "PATCH") {
            if (c.nome)
                cli.nome = String(c.nome);
            if (c.email)
                cli.email = String(c.email);
            if (c.empresa_id)
                cli.empresa_cliente_id = String(c.empresa_id);
            if (typeof c.ativo === "boolean")
                cli.ativo = c.ativo;
            return cli;
        }
    }
    if (a === "empresas") {
        exigir(ctx, "clientes.ver");
        if (!b && metodo === "GET")
            return { dados: e.empresas.map((x) => ({ ...x, produtos: s.produtosDaEmpresa[x.id] ?? [], clientes: e.usuarios.filter((y) => y.empresa_cliente_id === x.id && y.perfil === "cliente").length,
                    chamados: e.tickets.filter((t) => t.empresa_cliente_id === x.id).length, abertos: e.tickets.filter((t) => t.empresa_cliente_id === x.id && !["resolvido", "fechado"].includes(t.status)).length })) };
        exigir(ctx, "clientes.editar");
        if (!b && metodo === "POST") {
            const emp = { id: ctx.id(), id_externo: String(c.id_externo || ctx.id().slice(0, 8)), nome: String(c.nome), ativa: true };
            e.empresas.push(emp);
            return emp;
        }
        const emp = e.empresas.find((x) => x.id === b);
        if (!emp)
            throw ctx.erro(404, "nao_encontrado", "Empresa não encontrada.");
        if (metodo === "PATCH") {
            Object.assign(emp, c, { id: emp.id });
            return emp;
        }
    }

    // ---------- administração
    if (a === "admin") {
        if (b === "equipe") {
            exigir(ctx, "admin.equipe");
            const saida = (x) => ({
                id: x.id, nome: x.nome, email: x.email, perfil: x.perfil, cargos: cargosDe(s, x.id).map(({ id, nome }) => ({ id, nome })), papel_id: s.papelDoUsuario[x.id] ?? "papel-atendente",
                papel_nome: s.papeis.find((p) => p.id === (s.papelDoUsuario[x.id] ?? "papel-atendente"))?.nome ?? "Atendente", ativo: x.ativo, status: s.status[x.id] ?? "offline",
                filas: e.membros.filter((m) => m.usuario_id === x.id && m.ativo).map((m) => m.fila_id), ultimo_acesso_em: s.logAcessos.find((l) => l.usuario_nome === x.nome && l.sucesso)?.criado_em ?? null,
                chamados_abertos: e.tickets.filter((t) => t.responsavel_id === x.id && ["novo", "em_atendimento", "aguardando_cliente"].includes(t.status)).length,
                chats_ativos: s.chats.filter((ch) => ch.atendente_id === x.id && ch.status === "em_atendimento").length, limite_chats: s.configChat.limite_chats_por_atendente,
            });
            if (!d && metodo === "GET")
                return { dados: e.usuarios.filter((x) => x.perfil !== "cliente").map(saida) };
            if (!d && metodo === "POST") {
                if (!c.nome || !c.email)
                    throw ctx.erro(400, "validacao", "Nome e e-mail são obrigatórios.", "nome");
                const papel = s.papeis.find((p) => p.id === c.papel_id) ?? s.papeis[3];
                const novo = { id: ctx.id(), id_externo: ctx.id().slice(0, 8), nome: String(c.nome), email: String(c.email), perfil: papel.id === "papel-atendente" ? "atendente" : "gestor", ativo: true, empresa_cliente_id: null };
                e.usuarios.push(novo);
                s.papelDoUsuario[novo.id] = papel.id;
                s.status[novo.id] = "offline";
                for (const fl of c.filas ?? [])
                    e.membros.push({ fila_id: fl, usuario_id: novo.id, ativo: true });
                return saida(novo);
            }
            const alvo = e.usuarios.find((x) => x.id === d && x.perfil !== "cliente");
            if (!alvo)
                throw ctx.erro(404, "nao_encontrado", "Usuário não encontrado.");
            if (metodo === "PATCH") {
                if (c.papel_id) {
                    s.papelDoUsuario[alvo.id] = String(c.papel_id);
                    alvo.perfil = c.papel_id === "papel-atendente" ? "atendente" : "gestor";
                }
                if (typeof c.ativo === "boolean") {
                    if (!c.ativo && alvo.id === u.id)
                        throw ctx.erro(409, "conflito", "Você não pode desativar o próprio acesso.");
                    alvo.ativo = c.ativo;
                }
                if (Array.isArray(c.filas)) {
                    e.membros = e.membros.filter((m) => m.usuario_id !== alvo.id);
                    for (const fl of c.filas)
                        e.membros.push({ fila_id: fl, usuario_id: alvo.id, ativo: true });
                }
                return saida(alvo);
            }
        }
        if (b === "papeis") {
            exigir(ctx, "admin.equipe");
            if (!d && metodo === "GET")
                return { dados: s.papeis.map((p) => ({ ...p, usuarios: Object.values(s.papelDoUsuario).filter((x) => x === p.id).length })) };
            if (!d && metodo === "POST") {
                const p = { id: ctx.id(), nome: String(c.nome || "Novo papel"), descricao: String(c.descricao ?? ""), sistema: false, permissoes: c.permissoes ?? [] };
                s.papeis.push(p);
                return p;
            }
            const p = s.papeis.find((x) => x.id === d);
            if (!p)
                throw ctx.erro(404, "nao_encontrado", "Papel não encontrado.");
            if (metodo === "PUT") {
                if (p.id === "papel-dono" && Array.isArray(c.permissoes) && !c.permissoes.includes("admin.equipe"))
                    throw ctx.erro(409, "conflito", "O Operador precisa manter a gestão de usuários.");
                Object.assign(p, { nome: c.nome ?? p.nome, descricao: c.descricao ?? p.descricao, permissoes: c.permissoes ?? p.permissoes });
                return p;
            }
            if (metodo === "DELETE") {
                if (p.sistema)
                    throw ctx.erro(409, "conflito", "Papéis padrão não podem ser apagados.");
                s.papeis = s.papeis.filter((x) => x.id !== d);
                return null;
            }
        }
        if (b === "log-acessos") {
            exigir(ctx, "admin.logs");
            return { dados: s.logAcessos };
        }
        if (b === "auditoria") {
            exigir(ctx, "admin.logs");
            return { dados: e.eventos.slice(-300).reverse().map((ev) => ({ id: ev.id, quando: ev.criado_em, quem: e.usuarios.find((x) => x.id === ev.autor_id)?.nome ?? "Sistema",
                    chamado: e.tickets.find((t) => t.id === ev.ticket_id)?.numero ?? null, acao: ev.tipo, de: ev.de, para: ev.para })) };
        }
        const simples = {
            politicas: ["admin.conta", () => s.politicas, (v) => Object.assign(s.politicas, v)],
            conta: ["admin.conta", () => s.conta, (v) => Object.assign(s.conta, v)],
            "chat-config": ["admin.estrutura", () => s.configChat, (v) => Object.assign(s.configChat, v)],
            email: ["admin.conta", () => s.email, (v) => Object.assign(s.email, v)],
            seguranca: ["admin.conta", () => s.seguranca, (v) => Object.assign(s.seguranca, v)],
            inativos: ["admin.estrutura", () => s.inativos, (v) => Object.assign(s.inativos, v)],
        };
        if (simples[b] && !d) {
            exigir(ctx, simples[b][0]);
            if (metodo === "GET")
                return simples[b][1]();
            if (metodo === "PUT")
                return simples[b][2](c);
        }
        if (b === "email") {
            exigir(ctx, "admin.conta");
            if (d === "recebidos")
                return { dados: s.emailsRecebidos };
            if (d === "enviados")
                return { dados: s.emailsEnviados };
            if (d === "modelos" && metodo === "GET")
                return { dados: s.modelosEmail };
            if (d === "modelos" && metodo === "PUT") {
                const m = s.modelosEmail.find((x) => x.evento === c.evento);
                if (m)
                    Object.assign(m, c);
                return m;
            }
            if (d === "simular-recebimento" && metodo === "POST") {
                const de = String(c.de ?? "").trim().toLowerCase(), assunto = String(c.assunto ?? "").trim(), corpo = String(c.corpo ?? "").trim();
                const registrar = (resultado, detalhe, numero) => {
                    const reg = { id: ctx.id(), de, assunto, recebido_em: agoraIso(), resultado, detalhe, ticket_numero: numero };
                    s.emailsRecebidos.unshift(reg);
                    return reg;
                };
                if (s.blacklist.some((x) => (x.tipo === "email" ? de === x.valor : de.endsWith("@" + x.valor))))
                    return registrar("recusado", "Remetente na lista de bloqueio.", null);
                const cli = e.usuarios.find((x) => x.email.toLowerCase() === de);
                const ref = /\[#(\d+)\]/.exec(assunto);
                if (ref) {
                    const t = e.tickets.find((x) => x.numero === Number(ref[1]));
                    if (t && t.status !== "fechado") {
                        ctx.mensagemTicket(t, cli?.id ?? null, "publica", corpo || "(e-mail sem texto)");
                        ctx.notificar(t.responsavel_id, t, "mensagem_cliente");
                        return registrar("resposta_adicionada", "Resposta adicionada ao chamado.", t.numero);
                    }
                    if (t && !s.politicas["email.reabrir_fechado_com_resposta"]) { /* cai para novo chamado */ }
                }
                if (!cli && s.politicas["email.apenas_clientes_cadastrados"])
                    return registrar("recusado", "Remetente não é cliente cadastrado.", null);
                let cliente = cli;
                if (!cliente) {
                    cliente = { id: ctx.id(), id_externo: ctx.id().slice(0, 8), nome: de.split("@")[0], email: de, perfil: "cliente", ativo: true, empresa_cliente_id: e.empresas[0].id };
                    e.usuarios.push(cliente);
                }
                const t = ctx.novoTicket({ categoria_id: "cat-8", empresa: cliente.empresa_cliente_id, autor: cliente.id, assunto: (assunto || "Chamado por e-mail").padEnd(5, ".").slice(0, 150),
                    descricao: (corpo || "Chamado aberto por e-mail.").padEnd(10, "."), prioridade: "normal", extras: {}, origem: "email", quando: Date.now() });
                if (s.politicas["email.confirmacao_ao_criar"])
                    s.emailsEnviados.unshift({ id: ctx.id(), para: de, assunto: `[#${t.numero}] Recebemos seu chamado`, evento: "chamado_aberto", enviado_em: agoraIso(), status: "na_fila", ticket_numero: t.numero });
                return registrar("chamado_criado", "Novo chamado aberto pelo e-mail.", t.numero);
            }
        }
        if (b === "api") {
            exigir(ctx, "admin.conta");
            if (d === "tokens" && metodo === "GET")
                return { dados: s.tokensApi };
            if (d === "tokens" && metodo === "POST") {
                const segredo = `tk_live_${Array.from(crypto.getRandomValues(new Uint8Array(18))).map((x) => x.toString(16).padStart(2, "0")).join("")}`;
                const tok = { id: ctx.id(), nome: String(c.nome || "Novo token"), prefixo: segredo.slice(0, 12), escopos: c.escopos ?? ["chamados:ler"], criado_em: agoraIso(), ultimo_uso_em: null, ativo: true };
                s.tokensApi.push(tok);
                return { ...tok, token: segredo, aviso: "Copie agora: o token completo não é mostrado de novo (guardamos só o hash)." };
            }
            if (d === "tokens" && partes[3] && metodo === "DELETE") {
                const tok = s.tokensApi.find((x) => x.id === partes[3]);
                if (tok)
                    tok.ativo = false;
                return null;
            }
        }
        if (b === "webhooks") {
            exigir(ctx, "admin.conta");
            if (d === "entregas")
                return { dados: s.entregasWebhook };
            if (!d && metodo === "GET")
                return { dados: s.webhooks };
            if (!d && metodo === "POST") {
                if (!/^https:\/\/\S+$/.test(String(c.url ?? "")))
                    throw ctx.erro(400, "validacao", "Use uma URL https.", "url");
                const w = { id: ctx.id(), url: String(c.url), eventos: c.eventos ?? ["ticket.criado"], ativo: true, criado_em: agoraIso(), ultimo_status: null };
                s.webhooks.push(w);
                return { ...w, segredo: `whsec_${ctx.id().replaceAll("-", "").slice(0, 24)}` };
            }
            const w = s.webhooks.find((x) => x.id === d);
            if (!w)
                throw ctx.erro(404, "nao_encontrado", "Webhook não encontrado.");
            if (partes[3] === "testar") {
                const st = Math.random() < 0.85 ? 200 : 500;
                w.ultimo_status = st;
                s.entregasWebhook.unshift({ id: ctx.id(), webhook_id: w.id, evento: "ticket.teste", status: st, tentativas: 1, em: agoraIso() });
                return { status: st };
            }
            if (metodo === "PATCH") {
                Object.assign(w, c, { id: w.id });
                return w;
            }
            if (metodo === "DELETE") {
                s.webhooks = s.webhooks.filter((x) => x.id !== d);
                return null;
            }
        }
        if (b === "blacklist" || b === "ips") {
            exigir(ctx, "admin.conta");
            const lista = b === "blacklist" ? s.blacklist : s.ipsPermitidos;
            if (!d && metodo === "GET")
                return { dados: lista };
            if (!d && metodo === "POST") {
                const item = b === "blacklist" ? { id: ctx.id(), valor: String(c.valor).toLowerCase(), tipo: String(c.valor).includes("@") ? "email" : "dominio", motivo: String(c.motivo ?? ""), criado_em: agoraIso() } : { id: ctx.id(), faixa: String(c.faixa), descricao: String(c.descricao ?? "") };
                lista.push(item);
                return item;
            }
            if (d && metodo === "DELETE") {
                if (b === "blacklist")
                    s.blacklist = s.blacklist.filter((x) => x.id !== d);
                else
                    s.ipsPermitidos = s.ipsPermitidos.filter((x) => x.id !== d);
                return null;
            }
        }
    }
    return undefined; // rota não tratada aqui
}

