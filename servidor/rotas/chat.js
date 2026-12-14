// Sistema completo · Fase 2: chat ao vivo com fila de espera, chatbot e conversão em chamado.
//
// Lado do cliente (/chat/*): o cliente inicia a conversa, fala com o chatbot (se houver um
// ativo) e, quando o bot transfere, entra na fila. Lado do time (/chats/*): o atendente vê a
// fila das filas de que é membro, aceita até o limite de conversas, responde, transfere,
// encerra e abre chamado a partir da conversa. As telas consultam por polling.
import { executarBot, proximoBloco, rotuloDaOpcao, validarChatbot } from "../../compartilhado/chatbot.js";
import { artigosParaBot } from "./conhecimento.js";
import { ErroApi, invalido, naoEncontrado, transicaoInvalida } from "../../compartilhado/http.js";
import { mascararSegredos } from "../../compartilhado/mascarar.js";
import { comConta } from "../db.js";
import { ehCliente, ehTime, exigir, exigirPerm, tem } from "../permissoes.js";
import { UUID } from "../util.js";
import { configChat, politicas } from "./fase1.js";
import { abrirTicketDoChat } from "./tickets.js";

const ABERTOS = ["bot", "espera", "em_atendimento"];
const NOME_BOT = "Assistente";
/** Conversa encerrada sem nota continua "ativa" para o cliente por este tempo (para avaliar). */
const MINUTOS_PARA_AVALIAR = 10;

// ---------------------------------------------------------------- leitura

/** Conversas no formato da API (com posição na fila, espera estimada e não lidas). */
async function listar(tx, filtro, limite = 500) {
    return await tx `
    with fila as (
      select id, row_number() over (order by entrou_fila_em, numero) as pos from tickets.chats where status = 'espera'
    ), online as (
      select greatest(count(*), 1)::int as n from tickets.usuarios where perfil <> 'cliente' and ativo and status_atendimento = 'online'
    )
    select ch.id, ch.numero, ch.status, ch.fila_id, f.nome as fila_nome, ch.atendente_id, at.nome as atendente_nome,
           ch.entrou_fila_em, ch.atendido_em, ch.encerrado_em, ch.criado_em, ch.ticket_id,
           json_build_object('id', cli.id, 'nome', cli.nome, 'empresa', e.nome) as cliente,
           fila.pos::int as posicao_fila,
           case when fila.pos is null then null else greatest(1, round(fila.pos * 4.0 / (select n from online)))::int end as espera_estimada_min,
           av.nota, av.comentario as comentario_nota,
           (select count(*)::int from tickets.chat_mensagens m
             where m.chat_id = ch.id and m.autor = 'cliente' and m.criado_em > coalesce(ch.lida_atendente_ate, '-infinity')) as nao_lidas
    from tickets.chats ch
    join tickets.usuarios cli on cli.id = ch.cliente_id
    left join tickets.empresas_clientes e on e.id = cli.empresa_cliente_id
    left join tickets.filas f on f.id = ch.fila_id
    left join tickets.usuarios at on at.id = ch.atendente_id
    left join fila on fila.id = ch.id
    left join tickets.avaliacoes av on av.chat_id = ch.id and av.origem = 'chat'
    where true ${filtro}
    order by coalesce(ch.encerrado_em, ch.entrou_fila_em, ch.criado_em) desc
    limit ${limite}`;
}

async function umChat(tx, id) {
    const [c] = await listar(tx, tx `and ch.id = ${id}`, 1);
    if (!c)
        throw naoEncontrado("Conversa não encontrada.");
    return c;
}

async function mensagens(tx, chatId) {
    const ms = await tx `
    select id, chat_id, autor, autor_nome, texto, opcoes, criado_em
    from tickets.chat_mensagens where chat_id = ${chatId} order by criado_em, id`;
    return ms.map((m) => (m.opcoes ? m : { ...m, opcoes: undefined }));
}

async function comMensagens(tx, id) {
    return { chat: await umChat(tx, id), mensagens: await mensagens(tx, id) };
}

async function dizer(tx, c, chatId, autor, texto, extra = {}) {
    await tx `
    insert into tickets.chat_mensagens (conta_id, chat_id, autor, autor_id, autor_nome, texto, opcoes)
    values (${c.contaId}, ${chatId}, ${autor}, ${extra.autorId ?? null}, ${extra.autorNome ?? null}, ${texto.slice(0, 5000)},
            ${extra.opcoes ? tx.json(extra.opcoes) : null})`;
}

/** Linha bruta da conversa, travada para alteração. */
async function travar(tx, id) {
    if (!UUID.test(id))
        throw naoEncontrado("Conversa não encontrada.");
    const [c] = await tx `select * from tickets.chats where id = ${id} for update`;
    if (!c)
        throw naoEncontrado("Conversa não encontrada.");
    return c;
}

// ---------------------------------------------------------------- horário e fila

async function horario(tx, cfg) {
    const [h] = await tx `
    select to_char(now() at time zone c.fuso_padrao, 'HH24:MI') as hm, extract(dow from now() at time zone c.fuso_padrao)::int as dia
    from tickets.contas c`;
    return cfg.dias.includes(h.dia) && h.hm >= cfg.horario_inicio && h.hm < cfg.horario_fim;
}

/** Fila de destino: a pedida (se existir e estiver ativa) ou a primeira fila Básico (N1). */
async function filaDestino(tx, filaId) {
    if (filaId && UUID.test(filaId)) {
        const [f] = await tx `select id from tickets.filas where id = ${filaId} and ativa`;
        if (f)
            return f.id;
    }
    const [f] = await tx `select id from tickets.filas where ativa order by (nivel = 'N1') desc, criado_em limit 1`;
    if (!f)
        throw new ErroApi(409, "sem_fila", "A conta não tem fila ativa para receber conversas.");
    return f.id;
}

async function entrarNaFila(tx, c, ch, filaId) {
    const fila = await filaDestino(tx, filaId);
    await tx `update tickets.chats set status = 'espera', fila_id = ${fila}, atendente_id = null, entrou_fila_em = now(), bot_passo = null where id = ${ch.id}`;
    await dizer(tx, c, ch.id, "sistema", "Você entrou na fila de atendimento. Um consultor já vai falar com você.");
}

// ---------------------------------------------------------------- chatbot

async function botDaConversa(tx, ch) {
    if (!ch.chatbot_id)
        return null;
    const [b] = await tx `select * from tickets.chatbots where id = ${ch.chatbot_id}`;
    return b ?? null;
}

async function rodarBot(tx, c, ch, bot, passo) {
    const falas = [];
    const artigos = await artigosParaBot(tx, bot, ch.cliente_id);
    const r = executarBot(bot, passo, (texto, opcoes) => falas.push({ texto, opcoes }), artigos);
    for (const f of falas)
        await dizer(tx, c, ch.id, "bot", f.texto, { autorNome: NOME_BOT, opcoes: f.opcoes });
    await tx `update tickets.chats set bot_passo = ${r.aguardando} where id = ${ch.id}`;
    await aplicarAcao(tx, c, ch, r.acao);
}

async function aplicarAcao(tx, c, ch, acao) {
    if (!acao)
        return;
    if (acao.tipo === "transferir")
        return entrarNaFila(tx, c, ch, acao.fila_id);
    if (acao.tipo === "abrir_chamado") {
        const falas = await tx `select texto from tickets.chat_mensagens where chat_id = ${ch.id} and autor = 'cliente' order by criado_em`;
        const t = await abrirTicketDoChat(tx, c, {
            clienteId: ch.cliente_id, categoriaId: acao.categoria_id && UUID.test(acao.categoria_id) ? acao.categoria_id : null,
            assunto: `Chamado aberto pelo chat #${ch.numero}`,
            descricao: `Aberto pelo chatbot a partir do chat #${ch.numero}.\n${falas.map((f) => f.texto).join("\n") || "(sem mensagens do cliente)"}`,
        });
        await tx `update tickets.chats set status = 'encerrado', encerrado_em = now(), ticket_id = ${t.id}, bot_passo = null where id = ${ch.id}`;
        await dizer(tx, c, ch.id, "sistema", `Chamado #${t.numero} aberto. Você acompanha em "Meus chamados".`);
        return;
    }
    await tx `update tickets.chats set status = 'encerrado', encerrado_em = now(), resolvido_pelo_bot = true, bot_passo = null where id = ${ch.id}`;
}

// ---------------------------------------------------------------- lado do cliente

export async function configPublica(c) {
    return await comConta(c.contaId, async (tx) => {
        const cfg = await configChat(tx, c.contaId);
        const dentro = await horario(tx, cfg);
        const [o] = await tx `select exists (select 1 from tickets.usuarios where perfil <> 'cliente' and ativo and status_atendimento = 'online') as ha`;
        const { motivos_pausa: _m, limite_chats_por_atendente: _l, ...publica } = cfg;
        return { ...publica, online: dentro && o.ha, dentro_horario: dentro };
    });
}

function exigirCliente(c) {
    exigir(ehCliente(c), "O chat do cliente é só para clientes.");
}

export async function chatAtivo(c) {
    exigirCliente(c);
    return await comConta(c.contaId, async (tx) => {
        const [ch] = await tx `
      select ch.id from tickets.chats ch
      where ch.cliente_id = ${c.usuario.id}
        and (ch.status in ('bot', 'espera', 'em_atendimento')
          or (ch.status = 'encerrado' and ch.encerrado_em > now() - make_interval(mins => ${MINUTOS_PARA_AVALIAR})
              and not exists (select 1 from tickets.avaliacoes a where a.chat_id = ch.id)))
      order by ch.criado_em desc limit 1`;
        return ch ? await comMensagens(tx, ch.id) : { chat: null, mensagens: [] };
    });
}

export async function iniciarChat(c) {
    exigirCliente(c);
    return await comConta(c.contaId, async (tx) => {
        const cfg = await configChat(tx, c.contaId);
        if (!cfg.ativo)
            throw new ErroApi(409, "chat_desativado", "O chat não está disponível nesta conta.");
        // Uma conversa aberta por cliente: se já existe, devolve a mesma.
        const [aberta] = await tx `select id from tickets.chats where cliente_id = ${c.usuario.id} and status in ('bot', 'espera', 'em_atendimento')`;
        if (aberta)
            return await comMensagens(tx, aberta.id);

        const [bot] = cfg.chatbot_id ? await tx `select * from tickets.chatbots where id = ${cfg.chatbot_id} and ativo` : [];
        const [ch] = await tx `
      insert into tickets.chats (conta_id, cliente_id, chatbot_id) values (${c.contaId}, ${c.usuario.id}, ${bot?.id ?? null}) returning *`;
        if (!(await horario(tx, cfg)))
            await dizer(tx, c, ch.id, "bot", cfg.mensagem_offline, { autorNome: NOME_BOT });
        if (bot) {
            await rodarBot(tx, c, ch, bot, bot.inicio);
        }
        else {
            await dizer(tx, c, ch.id, "bot", cfg.saudacao, { autorNome: NOME_BOT });
            await entrarNaFila(tx, c, ch, null);
        }
        return { status: 201, corpo: await comMensagens(tx, ch.id) };
    });
}

async function chatDoCliente(tx, c, id, travarLinha = false) {
    const ch = travarLinha ? await travar(tx, id) : (UUID.test(id) ? (await tx `select * from tickets.chats where id = ${id}`)[0] : null);
    // Nunca revela conversa de outro cliente.
    if (!ch || ch.cliente_id !== c.usuario.id)
        throw naoEncontrado("Conversa não encontrada.");
    return ch;
}

export async function verChatCliente(c, id) {
    exigirCliente(c);
    return await comConta(c.contaId, async (tx) => {
        await chatDoCliente(tx, c, id);
        return await comMensagens(tx, id);
    });
}

export async function mensagemDoCliente(c, id, corpo) {
    exigirCliente(c);
    const opcao = corpo.opcao_id === undefined || corpo.opcao_id === null ? undefined : String(corpo.opcao_id);
    const bruto = typeof corpo.texto === "string" ? corpo.texto.trim() : "";
    if (!bruto && opcao === undefined)
        throw invalido("texto", "Escreva uma mensagem.");
    if (bruto.length > 5000)
        throw invalido("texto", "A mensagem pode ter até 5000 caracteres.");
    const { texto, mascarado } = mascararSegredos(bruto);
    return await comConta(c.contaId, async (tx) => {
        const ch = await chatDoCliente(tx, c, id, true);
        if (!ABERTOS.includes(ch.status))
            throw transicaoInvalida("A conversa foi encerrada.");
        const bot = ch.status === "bot" ? await botDaConversa(tx, ch) : null;
        const rotulo = bot ? rotuloDaOpcao(bot, ch.bot_passo, opcao) : undefined;
        if (!texto && !rotulo)
            throw invalido("opcao_id", "Opção inválida.");
        await dizer(tx, c, ch.id, "cliente", rotulo ?? texto, { autorId: c.usuario.id, autorNome: c.usuario.nome });
        if (ch.status === "bot") {
            if (bot && ch.bot_passo) {
                const prox = proximoBloco(bot, ch.bot_passo, texto || rotulo || "", opcao);
                if (prox.variavel) {
                    await tx `update tickets.chats set bot_respostas = bot_respostas || ${tx.json({ [prox.variavel[0]]: prox.variavel[1] })} where id = ${ch.id}`;
                }
                await rodarBot(tx, c, ch, bot, prox.proximo);
            }
            else {
                // Bot apagado ou sem próximo passo: vai para a fila em vez de deixar o cliente sem resposta.
                await entrarNaFila(tx, c, ch, null);
            }
        }
        const saida = await comMensagens(tx, ch.id);
        return mascarado ? { ...saida, aviso: "Não envie senhas ou chaves por aqui. Mascaramos o que parecia um segredo." } : saida;
    });
}

export async function clienteEncerra(c, id) {
    exigirCliente(c);
    return await comConta(c.contaId, async (tx) => {
        const ch = await chatDoCliente(tx, c, id, true);
        if (!ABERTOS.includes(ch.status))
            throw transicaoInvalida("A conversa já foi encerrada.");
        const novo = ch.status === "espera" ? "abandonado" : "encerrado";
        await tx `update tickets.chats set status = ${novo}, encerrado_em = now(), bot_passo = null where id = ${ch.id}`;
        await dizer(tx, c, ch.id, "sistema", "O cliente encerrou a conversa.");
        return await umChat(tx, ch.id);
    });
}

export async function avaliarChat(c, id, corpo) {
    exigirCliente(c);
    const nota = Number(corpo.nota);
    if (!Number.isInteger(nota) || nota < 1 || nota > 5)
        throw invalido("nota", "Escolha uma nota de 1 a 5.");
    const comentario = corpo.comentario ? String(corpo.comentario).slice(0, 2000) : null;
    return await comConta(c.contaId, async (tx) => {
        const ch = await chatDoCliente(tx, c, id, true);
        if (ch.status !== "encerrado")
            throw transicaoInvalida("Só é possível avaliar conversas encerradas.");
        const pol = await politicas(tx, c.contaId);
        const cfg = await configChat(tx, c.contaId);
        if (!pol["avaliacao.chat_ao_finalizar"] || !cfg.avaliacao_ao_final)
            throw new ErroApi(409, "desativado", "A avaliação do chat está desligada nesta conta.");
        await tx `
      insert into tickets.avaliacoes (conta_id, origem, chat_id, usuario_id, atendente_id, nota, comentario)
      values (${c.contaId}, 'chat', ${ch.id}, ${c.usuario.id}, ${ch.atendente_id}, ${nota}, ${comentario})
      on conflict (conta_id, chat_id) where origem = 'chat' do update set nota = excluded.nota, comentario = excluded.comentario, criado_em = now()`;
        return await umChat(tx, ch.id);
    });
}

// ---------------------------------------------------------------- lado do time

function exigirAtendente(c) {
    exigir(!!c.usuario && ehTime(c), "Só para o time.");
    exigirPerm(c, "chat.atender");
}

const supervisiona = (c) => tem(c, "chat.supervisionar");

/** Filas de que o usuário é membro (o atendente vê a fila de espera só delas). */
function minhasFilas(tx, c) {
    return tx `(select fm.fila_id from tickets.fila_membros fm where fm.usuario_id = ${c.usuario.id} and fm.ativo)`;
}

export async function listarChats(c, url) {
    exigirAtendente(c);
    const situacao = url.searchParams.get("situacao") ?? "ativos";
    if (!["ativos", "historico", "em_atendimento"].includes(situacao))
        throw invalido("situacao", "situacao precisa ser ativos, historico ou em_atendimento.");
    const busca = (url.searchParams.get("busca") ?? "").trim().slice(0, 100);
    const me = c.usuario.id;
    const sup = supervisiona(c);
    return await comConta(c.contaId, async (tx) => {
        let filtro;
        if (situacao === "ativos") {
            const todos = sup && url.searchParams.get("todos") === "1";
            filtro = tx `and ((ch.status = 'espera' ${sup ? tx `` : tx `and ch.fila_id in ${minhasFilas(tx, c)}`})
                    or (ch.status = 'em_atendimento' ${todos ? tx `` : tx `and ch.atendente_id = ${me}`}))`;
        }
        else if (situacao === "historico") {
            const todos = sup && url.searchParams.get("meus") !== "1";
            filtro = tx `and ch.status in ('encerrado', 'abandonado') ${todos ? tx `` : tx `and ch.atendente_id = ${me}`}`;
        }
        else {
            filtro = tx `and ch.status = 'em_atendimento' ${sup ? tx `` : tx `and ch.atendente_id = ${me}`}`;
        }
        if (busca)
            filtro = tx `${filtro} and (cli.nome ilike ${"%" + busca.replace(/[%_\\]/g, "\\$&") + "%"} or ch.numero::text = ${busca})`;
        const dados = await listar(tx, filtro, situacao === "historico" ? 200 : 500);
        const cfg = await configChat(tx, c.contaId);
        const [u] = await tx `select status_atendimento from tickets.usuarios where id = ${me}`;
        return { dados, minha_capacidade: cfg.limite_chats_por_atendente, meu_status: u?.status_atendimento ?? "offline" };
    });
}

/** Conversa visível para o atendente: dele, de uma fila dele, ou qualquer uma para quem supervisiona. */
async function chatDoTime(tx, c, id, travarLinha = false) {
    const ch = travarLinha ? await travar(tx, id) : (UUID.test(id) ? (await tx `select * from tickets.chats where id = ${id}`)[0] : null);
    if (!ch)
        throw naoEncontrado("Conversa não encontrada.");
    if (supervisiona(c) || ch.atendente_id === c.usuario.id)
        return ch;
    if (ch.fila_id) {
        const [m] = await tx `select 1 from tickets.fila_membros where fila_id = ${ch.fila_id} and usuario_id = ${c.usuario.id} and ativo`;
        if (m)
            return ch;
    }
    throw naoEncontrado("Conversa não encontrada.");
}

export async function verChatTime(c, id) {
    exigirAtendente(c);
    return await comConta(c.contaId, async (tx) => {
        const ch = await chatDoTime(tx, c, id);
        if (ch.atendente_id === c.usuario.id)
            await tx `update tickets.chats set lida_atendente_ate = now() where id = ${ch.id}`;
        const outros = await tx `
      select id, numero, assunto, status from tickets.tickets where aberto_por_id = ${ch.cliente_id} order by criado_em desc limit 5`;
        return { ...(await comMensagens(tx, ch.id)), respostas_bot: ch.bot_respostas, outros_chamados: outros };
    });
}

export async function aceitarChat(c, id) {
    exigirAtendente(c);
    const me = c.usuario.id;
    return await comConta(c.contaId, async (tx) => {
        // Trava o atendente: dois aceites simultâneos não passam do limite.
        await tx `select id from tickets.usuarios where id = ${me} for update`;
        const ch = await chatDoTime(tx, c, id, true);
        if (ch.status !== "espera")
            throw transicaoInvalida("Esta conversa já foi atendida.");
        const cfg = await configChat(tx, c.contaId);
        const [{ n }] = await tx `select count(*)::int as n from tickets.chats where atendente_id = ${me} and status = 'em_atendimento'`;
        if (n >= cfg.limite_chats_por_atendente) {
            throw new ErroApi(409, "limite_chats", `Você já está em ${n} conversas (limite ${cfg.limite_chats_por_atendente}).`);
        }
        await tx `update tickets.chats set status = 'em_atendimento', atendente_id = ${me}, atendido_em = now(), lida_atendente_ate = now() where id = ${ch.id}`;
        await tx `update tickets.usuarios set status_atendimento = 'online', pausa_motivo = null where id = ${me} and status_atendimento <> 'online'`;
        await tx `update tickets.pausas set fim = now() where usuario_id = ${me} and fim is null`;
        await dizer(tx, c, ch.id, "sistema", `${c.usuario.nome} entrou na conversa.`);
        return await umChat(tx, ch.id);
    });
}

export async function mensagemDoAtendente(c, id, corpo) {
    exigirAtendente(c);
    const bruto = typeof corpo.texto === "string" ? corpo.texto.trim() : "";
    if (!bruto)
        throw invalido("texto", "Escreva uma mensagem.");
    if (bruto.length > 5000)
        throw invalido("texto", "A mensagem pode ter até 5000 caracteres.");
    const { texto } = mascararSegredos(bruto);
    return await comConta(c.contaId, async (tx) => {
        const ch = await chatDoTime(tx, c, id, true);
        if (ch.status !== "em_atendimento" || ch.atendente_id !== c.usuario.id)
            throw transicaoInvalida("Aceite a conversa antes de responder.");
        await dizer(tx, c, ch.id, "atendente", texto, { autorId: c.usuario.id, autorNome: c.usuario.nome });
        await tx `update tickets.chats set lida_atendente_ate = now() where id = ${ch.id}`;
        return await umChat(tx, ch.id);
    });
}

export async function transferirChat(c, id, corpo) {
    exigirAtendente(c);
    return await comConta(c.contaId, async (tx) => {
        const ch = await chatDoTime(tx, c, id, true);
        if (!["espera", "em_atendimento"].includes(ch.status))
            throw transicaoInvalida("Só é possível transferir conversas abertas.");
        const sup = supervisiona(c);
        exigir(sup || ch.atendente_id === c.usuario.id, "Só quem está na conversa pode transferi-la.");
        if (!sup && !(await politicas(tx, c.contaId))["atendente.pode_transferir_chat"])
            exigir(false, "Esta conta não permite que atendentes transfiram conversas.");
        if (corpo.atendente_id) {
            const alvo = String(corpo.atendente_id);
            if (!UUID.test(alvo))
                throw invalido("atendente_id", "Atendente inválido.");
            const [u] = await tx `select id, nome from tickets.usuarios where id = ${alvo} and perfil <> 'cliente' and ativo`;
            if (!u)
                throw invalido("atendente_id", "Atendente não encontrado.");
            await tx `update tickets.chats set status = 'em_atendimento', atendente_id = ${u.id}, atendido_em = coalesce(atendido_em, now()), lida_atendente_ate = null where id = ${ch.id}`;
            await dizer(tx, c, ch.id, "sistema", `Conversa transferida para ${u.nome}.`);
        }
        else {
            const filaId = corpo.fila_id ? String(corpo.fila_id) : ch.fila_id;
            if (!filaId || !UUID.test(filaId))
                throw invalido("fila_id", "Informe a fila ou o atendente.");
            const [f] = await tx `select id, nome from tickets.filas where id = ${filaId} and ativa`;
            if (!f)
                throw invalido("fila_id", "Fila não encontrada.");
            await tx `update tickets.chats set status = 'espera', fila_id = ${f.id}, atendente_id = null, entrou_fila_em = now() where id = ${ch.id}`;
            await dizer(tx, c, ch.id, "sistema", `Conversa transferida para a fila ${f.nome}.`);
        }
        return await umChat(tx, ch.id);
    });
}

export async function atendenteEncerra(c, id) {
    exigirAtendente(c);
    return await comConta(c.contaId, async (tx) => {
        const ch = await chatDoTime(tx, c, id, true);
        if (!["espera", "em_atendimento"].includes(ch.status))
            throw transicaoInvalida("A conversa já foi encerrada.");
        exigir(supervisiona(c) || ch.atendente_id === c.usuario.id, "Só quem está na conversa pode encerrá-la.");
        await tx `update tickets.chats set status = 'encerrado', encerrado_em = now() where id = ${ch.id}`;
        const cfg = await configChat(tx, c.contaId);
        await dizer(tx, c, ch.id, "sistema", cfg.avaliacao_ao_final ? "Conversa encerrada. Que tal avaliar o atendimento?" : "Conversa encerrada.");
        return await umChat(tx, ch.id);
    });
}

export async function converterChat(c, id, corpo) {
    exigirAtendente(c);
    const categoriaId = corpo.categoria_id ? String(corpo.categoria_id) : null;
    if (categoriaId && !UUID.test(categoriaId))
        throw invalido("categoria_id", "Categoria inválida.");
    return await comConta(c.contaId, async (tx) => {
        const ch = await chatDoTime(tx, c, id, true);
        exigir(supervisiona(c) || ch.atendente_id === c.usuario.id, "Só quem está na conversa pode abrir o chamado.");
        if (ch.ticket_id)
            throw new ErroApi(409, "conflito", "Esta conversa já virou chamado.");
        const falas = await tx `select autor, autor_nome, texto from tickets.chat_mensagens where chat_id = ${ch.id} and autor <> 'sistema' order by criado_em`;
        const t = await abrirTicketDoChat(tx, c, {
            clienteId: ch.cliente_id, categoriaId,
            assunto: String(corpo.assunto || `Atendimento do chat #${ch.numero}`),
            descricao: `Conversa do chat #${ch.numero}:\n${falas.map((f) => `${f.autor_nome ?? f.autor}: ${f.texto}`).join("\n")}`,
            responsavelId: c.usuario.id,
        });
        await tx `update tickets.chats set ticket_id = ${t.id} where id = ${ch.id}`;
        await dizer(tx, c, ch.id, "sistema", `Chamado #${t.numero} aberto a partir desta conversa.`);
        return { status: 201, corpo: { ticket_id: t.id, numero: t.numero } };
    });
}

// ---------------------------------------------------------------- chatbots

const BOT_INICIAL = (filaId) => ({
    inicio: "b1",
    blocos: [
        { id: "b1", tipo: "menu", texto: "Olá! Como posso ajudar?", opcoes: [{ rotulo: "Falar com um consultor", proximo: "b2" }] },
        { id: "b2", tipo: "transferir", texto: "Vou te passar para um consultor.", fila_id: filaId },
    ],
});

function botSaida(b) {
    return { id: b.id, nome: b.nome, ativo: b.ativo, canal: "chat", inicio: b.inicio, blocos: b.blocos, atualizado_em: b.atualizado_em };
}

export async function rotasChatbots(c, metodo, id, corpo) {
    exigirPerm(c, "chatbot.editar");
    return await comConta(c.contaId, async (tx) => {
        const cfg = await configChat(tx, c.contaId);
        if (!id && metodo === "GET") {
            return { dados: (await tx `select * from tickets.chatbots order by nome`).map(botSaida), em_uso: cfg.chatbot_id ?? null };
        }
        if (!id && metodo === "POST") {
            const nome = String(corpo.nome ?? "Novo chatbot").trim().slice(0, 80) || "Novo chatbot";
            const base = corpo.blocos !== undefined ? { inicio: corpo.inicio, blocos: corpo.blocos } : BOT_INICIAL(await filaDestino(tx, null).catch(() => null));
            const erro = validarChatbot(base.inicio, base.blocos);
            if (erro)
                throw invalido("blocos", erro);
            const [b] = await tx `
        insert into tickets.chatbots (conta_id, nome, inicio, blocos) values (${c.contaId}, ${nome}, ${base.inicio}, ${tx.json(base.blocos)}) returning *`;
            return { status: 201, corpo: botSaida(b) };
        }
        if (!id || !UUID.test(id))
            throw naoEncontrado("Chatbot não encontrado.");
        const [b] = await tx `select * from tickets.chatbots where id = ${id}`;
        if (!b)
            throw naoEncontrado("Chatbot não encontrado.");
        if (metodo === "PUT") {
            const inicio = corpo.inicio ?? b.inicio;
            const blocos = corpo.blocos ?? b.blocos;
            const erro = validarChatbot(inicio, blocos);
            if (erro)
                throw invalido("blocos", erro);
            const ativo = typeof corpo.ativo === "boolean" ? corpo.ativo : b.ativo;
            const nome = corpo.nome !== undefined ? String(corpo.nome).trim().slice(0, 80) || b.nome : b.nome;
            const [n] = await tx `
        update tickets.chatbots set nome = ${nome}, ativo = ${ativo}, inicio = ${inicio}, blocos = ${tx.json(blocos)} where id = ${id} returning *`;
            // "usar_no_chat": passa a ser o chatbot do widget; desativar o que está em uso tira do widget.
            if (corpo.usar_no_chat === true && ativo)
                await tx `update tickets.configuracoes_conta set chat_config = chat_config || ${tx.json({ chatbot_id: id })} where conta_id = ${c.contaId}`;
            if ((!ativo || corpo.usar_no_chat === false) && cfg.chatbot_id === id) {
                await tx `update tickets.configuracoes_conta set chat_config = chat_config || ${tx.json({ chatbot_id: null })} where conta_id = ${c.contaId}`;
            }
            return botSaida(n);
        }
        if (metodo === "DELETE") {
            if (cfg.chatbot_id === id)
                await tx `update tickets.configuracoes_conta set chat_config = chat_config || ${tx.json({ chatbot_id: null })} where conta_id = ${c.contaId}`;
            await tx `delete from tickets.chatbots where id = ${id}`;
            return { status: 204, corpo: null };
        }
        throw naoEncontrado("Rota não encontrada.");
    });
}

/** Simula o chatbot (salvo ou rascunho enviado em `bot`) sem gravar nada. */
export async function simularChatbot(c, id, corpo) {
    exigirPerm(c, "chatbot.editar");
    return await comConta(c.contaId, async (tx) => {
        const [b] = await tx `select * from tickets.chatbots where id = ${id}`;
        if (!b)
            throw naoEncontrado("Chatbot não encontrado.");
        const rascunho = (corpo.bot && typeof corpo.bot === "object" ? corpo.bot : b);
        const erro = validarChatbot(rascunho.inicio, rascunho.blocos);
        if (erro)
            throw invalido("bot", erro);
        const falas = [];
        let passo = corpo.passo ? String(corpo.passo) : rascunho.inicio;
        if (corpo.passo)
            passo = proximoBloco(rascunho, passo, String(corpo.texto ?? ""), corpo.opcao_id === undefined ? undefined : String(corpo.opcao_id)).proximo;
        const r = executarBot(rascunho, passo, (texto, opcoes) => falas.push({ autor: "bot", texto, opcoes }), await artigosParaBot(tx, rascunho, null));
        return { falas, aguardando: r.aguardando, acao: r.acao };
    });
}

