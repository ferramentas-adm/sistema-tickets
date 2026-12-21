// Chamados (escopo 7.1–7.3, 9.3): abrir, listar, detalhar, alterar, assumir, escalar,
// mensagens, resolver e confirmar. Chamado resolvido não reabre.
import { regraDaAvaliacao } from "../../compartilhado/avaliacao.js";
import { AVISO_SEGREDO, mascararSegredos } from "../../compartilhado/mascarar.js";
import { ErroApi, invalido, naoReabre, semPermissao, transicaoInvalida } from "../../compartilhado/http.js";
import { hojeNoFuso, motivoDataEsperada, prazoPassou } from "../../compartilhado/prazos.js";
import { comConta } from "../db.js";
import { distribuirTicket } from "../distribuicao.js";
import { evento, notificar, notificarCliente, notificarFila, notificarResponsavelOuFila } from "../eventos.js";
import { autorId, carregarTicket, ehAtendente, ehCliente, ehTime, exigir, exigirRespondeChamados, filtroVisibilidade, respondeChamados, tem, } from "../permissoes.js";
import { exigirOperador, quemRespondeChamados } from "./cargos.js";
import { politicas } from "./fase1.js";
import { helumAntesDeAbrir } from "../helum.js";
import { NIVEIS, ORIGENS, paginacao, PRIORIDADES, STATUS, texto, umDe, UUID, uuid } from "../util.js";

const ABERTOS = ["novo", "em_atendimento", "aguardando_cliente"];

/** Nome dos níveis em textos visíveis (o código continua N1/N2/N3). */
const NOME_NIVEL = { N1: "Básico", N2: "Intermediário", N3: "Avançado" };

function ticketSaida(t) {
    return {
        id: t.id,
        numero: t.numero,
        assunto: t.assunto,
        descricao: t.descricao,
        status: t.status,
        prioridade: t.prioridade,
        nivel: t.nivel,
        fila: { id: t.fila_id, nome: t.fila_nome },
        // Nulo quando quem abriu só escreveu o assunto (o normal nas telas).
        categoria: t.categoria_id ? { id: t.categoria_id, nome: t.categoria_nome } : null,
        // id_externo: o código da empresa e da pessoa na plataforma de origem, para ela achar o chamado.
        empresa_cliente: { id: t.empresa_cliente_id, nome: t.empresa_nome, id_externo: t.empresa_id_externo ?? null },
        aberto_por_id: t.aberto_por_id,
        aberto_por: t.aberto_por_id ? { id: t.aberto_por_id, nome: t.aberto_por_nome, id_externo: t.aberto_por_id_externo ?? null } : null,
        responsavel: t.responsavel_id ? { id: t.responsavel_id, nome: t.responsavel_nome } : null,
        campos_extras: t.campos_extras,
        origem: t.origem,
        sla: {
            vence_em: t.sla_vence_em,
            pausado: t.sla_pausado_em !== null,
            alerta: t.sla_alerta_enviado,
            vencido: t.sla_vencido,
        },
        // Para quando o cliente disse que precisa (AAAA-MM-DD). Não é prazo.
        expectativa_cliente_em: t.expectativa_cliente_em ? t.expectativa_cliente_em.toISOString().slice(0, 10) : null,
        primeira_resposta_em: t.primeira_resposta_em,
        resolvido_em: t.resolvido_em,
        fechado_em: t.fechado_em,
        motivo_fechamento: t.motivo_fechamento,
        reaberto_qtd: t.reaberto_qtd,
        criado_em: t.criado_em,
        atualizado_em: t.atualizado_em,
    };
}

/**
 * Chamado como o time vê: inclui o prazo original e quantas vezes ele foi prorrogado, o CNPJ, de qual e-mail veio e
 * se a empresa é cliente top no Helum (só o sim ou não). O cliente nunca recebe estes campos.
 */
function ticketDoTime(t) {
    const r = ticketSaida(t);
    return { ...r, empresa_cliente: { ...r.empresa_cliente, cnpj: t.empresa_cnpj ?? null }, email_origem: t.email_origem, cliente_top: t.empresa_helum_top === true, sla: { ...r.sla, vence_original_em: t.sla_vence_original_em, prorrogacoes: t.prorrogacoes_qtd } };
}

/** Política "Mostrar a previsão de retorno ao cliente". */
const clienteVePrazo = async (tx, c) => (await politicas(tx, c.contaId))["cliente.ver_prazo"];
const semPrazo = (t) => { const r = ticketSaida(t); return { ...r, sla: { vence_em: null, pausado: r.sla.pausado, alerta: false, vencido: false } }; };

/** Como quem pediu vê o chamado: o time com tudo; o cliente sem o prazo, se a conta o esconde. */
async function saidaPara(tx, c) {
    if (!ehCliente(c))
        return ticketDoTime;
    return await clienteVePrazo(tx, c) ? ticketSaida : semPrazo;
}

async function recarregar(tx, id) {
    const [t] = await tx `
    select t.*, f.nome as fila_nome, cat.nome as categoria_nome, e.nome as empresa_nome, r.nome as responsavel_nome,
           ab.nome as aberto_por_nome, e.id_externo as empresa_id_externo, ab.id_externo as aberto_por_id_externo,
           e.cnpj as empresa_cnpj, e.helum_top as empresa_helum_top
    from tickets.tickets t
    join tickets.filas f on f.id = t.fila_id
    left join tickets.categorias cat on cat.id = t.categoria_id
    join tickets.empresas_clientes e on e.id = t.empresa_cliente_id
    left join tickets.usuarios r on r.id = t.responsavel_id
      left join tickets.usuarios ab on ab.id = t.aberto_por_id
    where t.id = ${id}`;
    return t;
}

function mascarar(valor, avisos) {
    const r = mascararSegredos(valor);
    if (r.mascarado)
        avisos.mascarado = true;
    return r.texto;
}

const comAviso = (corpo, avisos) => avisos.mascarado ? { ...corpo, aviso: AVISO_SEGREDO } : corpo;

async function mudarStatus(tx, c, t, para, extra = {}, dados = {}) {
    await tx `update tickets.tickets set ${tx({ status: para, ...extra })} where id = ${t.id}`;
    await evento(tx, c, t, "status", t.status, para, dados);
    t.status = para;
}

// ---------------------------------------------------------------- abrir

/**
 * Abre um chamado a partir de uma conversa do chat (pelo chatbot ou pelo atendente), dentro da
 * transação de quem chama. O cliente da conversa fica como quem abriu; com `responsavelId`, o chamado
 * já nasce assumido, se a pessoa responde chamados (senão, segue a distribuição). Categoria padrão: a primeira ativa da conta.
 */
export async function abrirTicketDoChat(tx, c, d) {
    const [cli] = await tx `select id, empresa_cliente_id from tickets.usuarios where id = ${d.clienteId}`;
    if (!cli?.empresa_cliente_id)
        throw invalido("cliente", "O cliente da conversa não tem empresa cadastrada.");
    const [cat] = d.categoriaId
        ? await tx `select * from tickets.categorias where id = ${d.categoriaId} and ativa`
        : await tx `select * from tickets.categorias where ativa order by ordem, nome limit 1`;
    if (!cat)
        throw invalido("categoria_id", "Categoria não encontrada.");
    const avisos = { mascarado: false };
    const [novo] = await tx `
    insert into tickets.tickets ${tx({
        conta_id: c.contaId, empresa_cliente_id: cli.empresa_cliente_id, aberto_por_id: cli.id,
        assunto: mascarar(d.assunto.slice(0, 150).padEnd(5, "."), avisos), descricao: mascarar(d.descricao.slice(0, 20000).padEnd(10, "."), avisos),
        categoria_id: cat.id, nivel: cat.nivel_padrao, fila_id: cat.fila_padrao_id, prioridade: "normal", origem: "chat",
    })}
    returning *`;
    await tx `select tickets.sla_iniciar(${novo.id})`;
    await evento(tx, c, novo, "criado", null, "novo", { origem: "chat" });
    await notificarCliente(tx, novo, "chamado_aberto");
    if (d.responsavelId && (await tx `select tickets.responde_chamados(${d.responsavelId}) as ok`)[0].ok) {
        await tx `update tickets.tickets set responsavel_id = ${d.responsavelId} where id = ${novo.id}`;
        await evento(tx, c, novo, "responsavel", null, d.responsavelId);
        await mudarStatus(tx, c, novo, "em_atendimento", {}, { gatilho: "chat" });
    }
    else if (!(await distribuirTicket(tx, novo, "abertura"))) {
        await notificarFila(tx, novo, novo.fila_id, "chamado_aberto", autorId(c));
    }
    return { id: novo.id, numero: novo.numero };
}

/** Nível, fila e campos extras do chamado: os da categoria enviada ou, sem categoria, a fila do nível Básico. */
async function destinoDoChamado(tx, categoriaId) {
    if (categoriaId) {
        const [cat] = await tx `select * from tickets.categorias where id = ${categoriaId} and ativa`;
        if (!cat)
            throw invalido("categoria_id", "Categoria não encontrada.");
        return cat;
    }
    const [fila] = await tx `select id from tickets.filas where nivel = 'N1' and ativa order by criado_em, nome limit 1`;
    if (!fila)
        throw new ErroApi(409, "configuracao_incompleta", `Não há fila ativa para o nível ${NOME_NIVEL.N1}.`);
    return { id: null, nivel_padrao: "N1", fila_padrao_id: fila.id, campos_extras_schema: [] };
}

/** Prioridade que a categoria dá ao chamado desta empresa: a de cliente top (Helum), a padrão ou normal. */
async function prioridadeDaCategoria(tx, cat, empresaId) {
    if (cat.prioridade_cliente_top) {
        const [e] = await tx `select helum_top from tickets.empresas_clientes where id = ${empresaId}`;
        if (e?.helum_top === true)
            return cat.prioridade_cliente_top;
    }
    return cat.prioridade_padrao ?? "normal";
}

/**
 * Grava o chamado, inicia o prazo, distribui e avisa a equipe e o cliente. É o caminho de quem abre pela tela, pela
 * API e por e-mail: quem chama já validou os dados e mascarou os segredos.
 * @param d { empresaId, categoriaId, assunto, descricao, origem, prioridade?, extras?, expectativa?, emailOrigem?, emailMessageId?, evento? }
 */
async function inserirChamado(tx, c, cat, d) {
    const [novo] = await tx `
      insert into tickets.tickets ${tx({
        conta_id: c.contaId,
        empresa_cliente_id: d.empresaId,
        aberto_por_id: autorId(c),
        assunto: d.assunto,
        descricao: d.descricao,
        categoria_id: cat.id,
        nivel: cat.nivel_padrao,
        fila_id: cat.fila_padrao_id,
        prioridade: d.prioridade ?? await prioridadeDaCategoria(tx, cat, d.empresaId),
        campos_extras: tx.json(d.extras ?? {}),
        expectativa_cliente_em: d.expectativa ?? null,
        origem: d.origem,
        email_origem: d.emailOrigem ?? null,
        email_message_id: d.emailMessageId ?? null,
    })}
      returning *`;
    await tx `select tickets.sla_iniciar(${novo.id})`;
    // Prioridade escolhida por quem abriu (equipe ou API): a rotina do Helum não mexe nela (helum.js).
    await evento(tx, c, novo, "criado", null, "novo", { origem: novo.origem, ...(d.prioridade ? { prioridade_escolhida: true } : {}), ...d.evento });
    // Distribuição automática (se a conta ligou); sem responsável, a fila toda é avisada.
    if (!(await distribuirTicket(tx, novo, "abertura")))
        await notificarFila(tx, novo, novo.fila_id, "chamado_aberto", autorId(c));
    await notificarCliente(tx, novo, "chamado_aberto");
    return novo;
}

/** Chamado de um e-mail recebido, na transação de quem chama. `c` é o cliente que escreveu. */
export async function abrirPorEmail(tx, c, d) {
    const cat = await destinoDoChamado(tx, d.categoriaId);
    return inserirChamado(tx, c, cat, {
        empresaId: c.usuario.empresaClienteId, assunto: d.assunto, descricao: d.descricao, origem: "email",
        emailOrigem: d.de, emailMessageId: d.messageId, evento: { motivo: `Criado por e-mail enviado para ${d.endereco}` },
    });
}

export async function criarTicket(c, corpo) {
    // Sem categoria, quem abre só escreve o assunto: o chamado nasce no nível Básico e quem cuida do cliente faz a triagem.
    const categoriaId = uuid(corpo, "categoria_id") ?? null;
    const avisos = { mascarado: false };
    const assunto = mascarar(texto(corpo, "assunto", { obrigatorio: true, min: 5, max: 150 }), avisos);
    const descricao = mascarar(texto(corpo, "descricao", { obrigatorio: true, min: 10, max: 20000 }), avisos);
    // Ninguém escolhe a prioridade nas telas: ela vem da categoria. O campo fica para integrações; o do cliente é ignorado.
    const prioridadePedida = umDe(corpo, "prioridade", PRIORIDADES);
    const expectativa = corpo.expectativa_cliente_em || corpo.expectativa_cliente_em === 0 ? corpo.expectativa_cliente_em : null;

    const extrasBrutos = corpo.campos_extras ?? {};
    if (typeof extrasBrutos !== "object" || extrasBrutos === null || Array.isArray(extrasBrutos)) {
        throw invalido("campos_extras", "campos_extras precisa ser um objeto.");
    }

    let empresaId;
    if (ehCliente(c)) {
        empresaId = c.usuario.empresaClienteId;
    }
    else {
        exigir(ehTime(c));
        empresaId = uuid(corpo, "empresa_cliente_id", true);
    }

    await helumAntesDeAbrir(c.contaId, empresaId, categoriaId);
    return await comConta(c.contaId, async (tx) => {
        if (expectativa !== null) {
            const [conta] = await tx `select fuso_padrao from tickets.contas where id = ${c.contaId}`;
            const motivo = motivoDataEsperada(expectativa, hojeNoFuso(conta.fuso_padrao));
            if (motivo)
                throw invalido("expectativa_cliente_em", motivo);
        }
        const cat = await destinoDoChamado(tx, categoriaId);
        const schema = cat.campos_extras_schema;
        const extras = {};
        for (const [chave, valor] of Object.entries(extrasBrutos)) {
            if (!schema.some((s) => s.chave === chave)) {
                throw invalido(`campos_extras.${chave}`, `Campo extra desconhecido: ${chave}.`);
            }
            if (valor === null || valor === undefined || valor === "")
                continue;
            if (!["string", "number", "boolean"].includes(typeof valor)) {
                throw invalido(`campos_extras.${chave}`, "Valor de campo extra inválido.");
            }
            extras[chave] = mascarar(String(valor), avisos);
        }
        for (const s of schema) {
            if (s.obrigatorio && !extras[s.chave]) {
                throw invalido(`campos_extras.${s.chave}`, `O campo extra ${s.chave} é obrigatório.`);
            }
        }

        if (!ehCliente(c)) {
            const [e] = await tx `select 1 from tickets.empresas_clientes where id = ${empresaId} and ativa`;
            if (!e)
                throw invalido("empresa_cliente_id", "Empresa cliente não encontrada.");
        }

        const novo = await inserirChamado(tx, c, cat, {
            empresaId, assunto, descricao, extras, expectativa, origem: c.sistema ? "api" : "tela", prioridade: ehCliente(c) ? undefined : prioridadePedida,
        });

        const t = await recarregar(tx, novo.id);
        return {
            status: 201,
            corpo: comAviso({
                id: t.id,
                numero: t.numero,
                status: t.status,
                nivel: t.nivel,
                prioridade: t.prioridade,
                fila: { id: t.fila_id, nome: t.fila_nome },
                responsavel: t.responsavel_id ? { id: t.responsavel_id, nome: t.responsavel_nome } : null,
                sla_vence_em: ehCliente(c) && !(await clienteVePrazo(tx, c)) ? null : t.sla_vence_em,
                criado_em: t.criado_em,
            }, avisos),
        };
    });
}

// ---------------------------------------------------------------- listar

export async function listarTickets(c, url) {
    const q = url.searchParams;
    const { pagina, porPagina, offset } = paginacao(url);
    const p = Object.fromEntries(q.entries());

    const status = p.status ? umDe(p, "status", STATUS) : undefined;
    const nivel = p.nivel ? umDe(p, "nivel", NIVEIS) : undefined;
    const prioridade = p.prioridade ? umDe(p, "prioridade", PRIORIDADES) : undefined;
    const origem = p.origem ? umDe(p, "origem", ORIGENS) : undefined;
    const sla = p.sla ? umDe(p, "sla", ["no_prazo", "alerta", "vencido"]) : undefined;
    const situacao = p.situacao ? umDe(p, "situacao", ["abertos", "fechados"]) : undefined;
    const atribuicao = p.atribuicao ? umDe(p, "atribuicao", ["sem_responsavel", "com_responsavel"]) : undefined;
    for (const campo of ["fila_id", "responsavel_id", "empresa_cliente_id", "categoria_id"]) {
        if (p[campo] && !UUID.test(p[campo]))
            throw invalido(campo, `${campo} inválido.`);
    }
    // Para a plataforma de origem achar o chamado: número exato e os códigos dela (id_externo).
    if (p.numero && !/^#?\d{1,9}$/.test(p.numero))
        throw invalido("numero", "numero precisa ser o número do chamado (ex.: 123).");
    const numero = p.numero ? Number(p.numero.replace(/^#/, "")) : undefined;
    for (const campo of ["cliente_id_externo", "empresa_id_externo"]) {
        if (p[campo] !== undefined && (!p[campo].trim() || p[campo].length > 200))
            throw invalido(campo, `${campo} inválido.`);
    }
    for (const campo of ["criado_de", "criado_ate"]) {
        if (p[campo] && Number.isNaN(Date.parse(p[campo])))
            throw invalido(campo, `${campo} precisa ser uma data ISO 8601.`);
    }

    for (const campo of ["expectativa_de", "expectativa_ate"]) {
        if (p[campo] && (!/^\d{4}-\d{2}-\d{2}$/.test(p[campo]) || Number.isNaN(Date.parse(p[campo]))))
            throw invalido(campo, `${campo} precisa ser uma data AAAA-MM-DD.`);
    }

    const ordemPedida = p.ordenar ?? "sla_vence_em";
    const desc = ordemPedida.startsWith("-");
    const campoOrdem = desc ? ordemPedida.slice(1) : ordemPedida;

    return await comConta(c.contaId, async (tx) => {
        const colunas = {
            sla_vence_em: tx `t.sla_vence_em`,
            criado_em: tx `t.criado_em`,
            atualizado_em: tx `t.atualizado_em`,
            numero: tx `t.numero`,
            prioridade: tx `t.prioridade`,
            cliente: tx `lower(ab.nome)`,
            assunto: tx `lower(t.assunto)`,
            responsavel: tx `lower(r.nome)`,
            expectativa_cliente_em: tx `t.expectativa_cliente_em`,
        };
        const coluna = colunas[campoOrdem];
        if (!coluna)
            throw invalido("ordenar", `ordenar aceita: ${Object.keys(colunas).join(", ")} (com - para decrescente).`);
        const direcao = desc ? tx `desc nulls last` : tx `asc nulls last`;

        const busca = p.busca?.trim();
        const linhas = await tx `
      select t.*, f.nome as fila_nome, cat.nome as categoria_nome, e.nome as empresa_nome,
             r.nome as responsavel_nome, ab.nome as aberto_por_nome,
             e.id_externo as empresa_id_externo, ab.id_externo as aberto_por_id_externo,
             e.cnpj as empresa_cnpj, e.helum_top as empresa_helum_top, count(*) over () as total
      from tickets.tickets t
      join tickets.filas f on f.id = t.fila_id
      left join tickets.categorias cat on cat.id = t.categoria_id
      join tickets.empresas_clientes e on e.id = t.empresa_cliente_id
      left join tickets.usuarios r on r.id = t.responsavel_id
      left join tickets.usuarios ab on ab.id = t.aberto_por_id
      where true
        ${filtroVisibilidade(tx, c)}
        ${status ? tx `and t.status = ${status}` : tx ``}
        ${situacao === "abertos" ? tx `and t.status <> 'fechado'` : tx ``}
        ${situacao === "fechados" ? tx `and t.status = 'fechado'` : tx ``}
        ${nivel ? tx `and t.nivel = ${nivel}` : tx ``}
        ${prioridade ? tx `and t.prioridade = ${prioridade}` : tx ``}
        ${origem ? tx `and t.origem = ${origem}` : tx ``}
        ${p.fila_id ? tx `and t.fila_id = ${p.fila_id}` : tx ``}
        ${p.categoria_id ? tx `and t.categoria_id = ${p.categoria_id}` : tx ``}
        ${p.responsavel_id ? tx `and t.responsavel_id = ${p.responsavel_id}` : tx ``}
        ${atribuicao === "sem_responsavel" ? tx `and t.responsavel_id is null` : tx ``}
        ${atribuicao === "com_responsavel" ? tx `and t.responsavel_id is not null` : tx ``}
        ${p.empresa_cliente_id ? tx `and t.empresa_cliente_id = ${p.empresa_cliente_id}` : tx ``}
        ${numero !== undefined ? tx `and t.numero = ${numero}` : tx ``}
        ${p.cliente_id_externo ? tx `and ab.id_externo = ${p.cliente_id_externo.trim()}` : tx ``}
        ${p.empresa_id_externo ? tx `and e.id_externo = ${p.empresa_id_externo.trim()}` : tx ``}
        ${p.criado_de ? tx `and t.criado_em >= ${p.criado_de}` : tx ``}
        ${p.criado_ate ? tx `and t.criado_em <= ${p.criado_ate}` : tx ``}
        ${p.expectativa_de ? tx `and t.expectativa_cliente_em >= ${p.expectativa_de}` : tx ``}
        ${p.expectativa_ate ? tx `and t.expectativa_cliente_em <= ${p.expectativa_ate}` : tx ``}
        ${sla === "vencido" ? tx `and t.sla_vencido` : tx ``}
        ${sla === "alerta" ? tx `and t.sla_alerta_enviado and not t.sla_vencido` : tx ``}
        ${sla === "no_prazo" ? tx `and not t.sla_alerta_enviado and not t.sla_vencido` : tx ``}
        ${busca ? tx `and (t.assunto ilike ${"%" + busca + "%"} or t.numero::text = ${busca.replace(/^#/, "")})` : tx ``}
      order by ${coluna} ${direcao}, t.prioridade desc, t.numero
      limit ${porPagina} offset ${offset}`;

        return {
            dados: linhas.map(await saidaPara(tx, c)),
            pagina,
            por_pagina: porPagina,
            total: linhas.length ? Number(linhas[0].total) : 0,
        };
    });
}

// ---------------------------------------------------------------- detalhar

/** Nomes dos cargos da pessoa, na ordem da conta. */
const nomesDosCargos = (tx, usuario) => tx `array(select g.nome from tickets.usuario_cargos uc
  join tickets.cargos g on g.id = uc.cargo_id where uc.usuario_id = ${usuario} order by g.ordem)`;

/** A conta deixa o cliente ver as prorrogações e o motivo (padrão: sim)? */
async function prorrogacaoVisivel(tx) {
    const [cfg] = await tx `select prorrogacao_visivel_cliente from tickets.configuracoes_conta`;
    return cfg?.prorrogacao_visivel_cliente ?? true;
}

export async function detalharTicket(c, id) {
    return await comConta(c.contaId, async (tx) => {
        await carregarTicket(tx, c, id);
        const t = await recarregar(tx, id);
        const cliente = ehCliente(c);

        // Nota interna nunca aparece para o cliente.
        const mensagens = await tx `
      select m.id, m.tipo, m.corpo, m.corpo_mascarado, m.autor_id, u.nome as autor_nome, u.perfil as autor_perfil, m.origem, m.criado_em
        ${cliente ? tx `` : tx `, ${nomesDosCargos(tx, tx `m.autor_id`)} as autor_cargos,
        -- Situação do e-mail que levou esta mensagem ao cliente; com vários clientes, a pior delas. Nulo = não foi por e-mail.
        (select case when bool_or(x.status = 'falhou') then 'falhou' when bool_and(x.status = 'enviado') then 'enviado' else 'pendente' end
         from tickets.email_envios x where x.mensagem_id = m.id having count(*) > 0) as email_status`}
      from tickets.ticket_mensagens m left join tickets.usuarios u on u.id = m.autor_id
      where m.ticket_id = ${id} ${cliente ? tx `and m.tipo <> 'nota_interna'` : tx ``}
      order by m.criado_em, m.id`;

        const anexos = await tx `
      select a.id, a.mensagem_id, a.nome_arquivo, a.tamanho_bytes, a.tipo_mime, a.criado_em
      from tickets.ticket_anexos a left join tickets.ticket_mensagens m on m.id = a.mensagem_id
      where a.ticket_id = ${id}
        ${cliente ? tx `and m.tipo is distinct from 'nota_interna'
                       and (a.mensagem_id is not null or a.enviado_por_id = ${c.usuario.id})` : tx ``}
      order by a.criado_em`;

        const resposta = { ...(await saidaPara(tx, c))(t), mensagens, anexos };
        const pol = await politicas(tx, c.contaId);
        if (cliente) {
            resposta.avaliacao = regraDaAvaliacao(pol, t);
            resposta.pode_encerrar = pol["cliente.pode_encerrar"] && ABERTOS.includes(t.status);
            // Só a situação e quando mudou: sem autor e sem motivo, que podem ser conversa interna.
            if (pol["cliente.ver_historico_status"]) {
                resposta.historico_status = await tx `
          select ev.id, ev.de, ev.para, ev.criado_em from tickets.ticket_eventos ev
          where ev.ticket_id = ${id} and ev.tipo = 'status' order by ev.criado_em, ev.id`;
            }
        }
        if (!cliente || (pol["cliente.ver_prazo"] && await prorrogacaoVisivel(tx))) {
            resposta.prorrogacoes = await tx `
        select p.id, p.vence_antes_em, p.vence_depois_em, p.justificativa, u.nome as autor_nome, p.criado_em
        from tickets.prazo_prorrogacoes p left join tickets.usuarios u on u.id = p.autor_id
        where p.ticket_id = ${id} order by p.criado_em, p.vence_depois_em`;
        }
        if (!cliente) {
            resposta.eventos = await tx `
        select ev.id, ev.tipo, ev.de, ev.para, ev.dados, ev.autor_id, u.nome as autor_nome, ev.criado_em
        from tickets.ticket_eventos ev left join tickets.usuarios u on u.id = ev.autor_id
        where ev.ticket_id = ${id} order by ev.criado_em, ev.id`;
            if (resposta.responsavel) {
                const [r] = await tx `select ${nomesDosCargos(tx, tx `${t.responsavel_id}::uuid`)} as cargos`;
                resposta.responsavel.cargos = r.cargos;
            }
            resposta.pode_responder = respondeChamados(c);
            // Para onde vai a próxima resposta pública: a tela avisa antes de enviar. Vazio = a conta desligou este e-mail.
            resposta.emails_da_resposta = t.origem === "email" || pol["email.notificar_resposta"] !== false ? (await tx`
        select u.email from tickets.usuarios u
        where u.perfil = 'cliente' and u.ativo and (u.id = ${t.aberto_por_id}
          or (u.empresa_cliente_id = ${t.empresa_cliente_id} and exists (
            select 1 from tickets.usuarios ab where ab.id = ${t.aberto_por_id} and ab.perfil <> 'cliente')))
        order by u.nome`).map((u) => u.email) : [];
            // Quem administra e quem responde chamados passam o chamado para alguém que também responde.
            resposta.pode_designar = ABERTOS.includes(t.status) && (!ehAtendente(c) || respondeChamados(c));
            resposta.designaveis = resposta.pode_designar ? await quemRespondeChamados(tx, t.empresa_cliente_id) : [];
        }
        return resposta;
    });
}

// ---------------------------------------------------------------- informações do cliente (aba Cliente)

/**
 * GET /tickets/:id/cliente (só o time): quem pediu, a empresa e os produtos dela, um resumo
 * (chamados, chats e nota média) e os chamados e chats recentes. Os chamados recentes respeitam
 * a visibilidade de quem consulta; os números do resumo são só contagens.
 */
export async function clienteDoTicket(c, id) {
    exigir(ehTime(c));
    return await comConta(c.contaId, async (tx) => {
        const t = await carregarTicket(tx, c, id);
        const [cli] = await tx `
      select id, nome, email, ativo, criado_em, ultimo_acesso_em from tickets.usuarios
      where id = ${t.aberto_por_id} and perfil = 'cliente'`;
        const [emp] = await tx `select id, nome, ativa from tickets.empresas_clientes where id = ${t.empresa_cliente_id}`;
        const produtos = await tx `
      select p.id, p.nome from tickets.empresa_produtos ep join tickets.produtos p on p.id = ep.produto_id
      where ep.empresa_cliente_id = ${t.empresa_cliente_id} and p.ativo order by p.ordem, p.nome`;
        // Resumo da pessoa (ou da empresa, quando o chamado foi aberto pelo time ou pela API).
        const doCliente = cli ? tx `t.aberto_por_id = ${cli.id}` : tx `t.empresa_cliente_id = ${t.empresa_cliente_id}`;
        const [resumo] = await tx `
      select count(*)::int as chamados,
        count(*) filter (where t.status in ('novo', 'em_atendimento', 'aguardando_cliente'))::int as abertos,
        count(*) filter (where t.status in ('resolvido', 'fechado'))::int as resolvidos,
        count(*) filter (where t.reaberto_qtd > 0)::int as reabertos
      from tickets.tickets t where ${doCliente}`;
        const [chatsResumo] = cli ? await tx `select count(*)::int as chats from tickets.chats where cliente_id = ${cli.id}` : [{ chats: 0 }];
        const [nota] = await tx `
      select round(avg(a.nota)::numeric, 1)::float as media, count(*)::int as avaliacoes from tickets.avaliacoes a
      ${cli ? tx `where a.usuario_id = ${cli.id}` : tx `join tickets.tickets t on t.id = a.ticket_id where t.empresa_cliente_id = ${t.empresa_cliente_id}`}`;
        const chamados = await tx `
      select t.id, t.numero, t.assunto, t.status, t.criado_em, cat.nome as categoria
      from tickets.tickets t left join tickets.categorias cat on cat.id = t.categoria_id
      where ${doCliente} and t.id <> ${t.id} ${filtroVisibilidade(tx, c)}
      order by t.criado_em desc limit 10`;
        const chats = cli ? await tx `
      select ch.id, ch.numero, ch.status, ch.criado_em, at.nome as atendente, av.nota
      from tickets.chats ch
      left join tickets.usuarios at on at.id = ch.atendente_id
      left join tickets.avaliacoes av on av.chat_id = ch.id and av.origem = 'chat'
      where ch.cliente_id = ${cli.id} order by ch.criado_em desc limit 5` : [];
        return {
            cliente: cli ?? null,
            empresa: { ...emp, produtos },
            resumo: { ...resumo, chats: chatsResumo.chats, nota_media: nota.media, avaliacoes: nota.avaliacoes },
            chamados,
            chats,
        };
    });
}

// ---------------------------------------------------------------- ações do time

async function atribuir(tx, c, t, novo) {
    if (!ABERTOS.includes(t.status))
        throw transicaoInvalida("Só é possível atribuir chamados abertos.");
    if (novo) {
        const [u] = await tx `select tickets.responde_chamados(id) as ok from tickets.usuarios where id = ${novo}`;
        if (!u?.ok)
            throw invalido("responsavel_id", "Escolha alguém ativo da equipe com o cargo Encarregado.");
    }
    await tx `update tickets.tickets set responsavel_id = ${novo} where id = ${t.id}`;
    await evento(tx, c, t, "responsavel", t.responsavel_id, novo);
    await notificar(tx, t, novo, "atribuido", autorId(c));
    t.responsavel_id = novo;
}

async function escalar(tx, c, t, nivel, motivoBruto) {
    if (!motivoBruto)
        throw invalido("motivo", "O motivo da escalação é obrigatório.");
    if (!["novo", "em_atendimento"].includes(t.status)) {
        throw transicaoInvalida("Só é possível escalar chamados Novo ou Em atendimento.");
    }
    if (nivel === t.nivel)
        throw invalido("nivel", "O chamado já está neste nível.");
    const [fila] = await tx `select id from tickets.filas where nivel = ${nivel} and ativa order by nome limit 1`;
    if (!fila)
        throw new ErroApi(409, "configuracao_incompleta", `Não há fila ativa para o nível ${NOME_NIVEL[nivel]}.`);

    const avisos = { mascarado: false };
    const motivo = mascarar(motivoBruto, avisos);
    const nivelAnterior = t.nivel;

    await tx `update tickets.tickets set nivel = ${nivel}, fila_id = ${fila.id}, responsavel_id = null where id = ${t.id}`;
    await tx `select tickets.sla_iniciar(${t.id}, now(), 'escalacao', ${autorId(c)})`;
    await tx `
    insert into tickets.ticket_mensagens (conta_id, ticket_id, autor_id, tipo, corpo, corpo_mascarado)
    values (${t.conta_id}, ${t.id}, ${autorId(c)}, 'nota_interna',
            ${`Escalado de ${NOME_NIVEL[nivelAnterior]} para ${NOME_NIVEL[nivel]}. Motivo: ${motivo}`}, ${avisos.mascarado})`;
    await evento(tx, c, t, "nivel", nivelAnterior, nivel, { motivo });
    if (t.responsavel_id)
        await evento(tx, c, t, "responsavel", t.responsavel_id, null, { motivo: "escalacao" });
    t.nivel = nivel;
    t.fila_id = fila.id;
    t.responsavel_id = null;
    if (!(await distribuirTicket(tx, t, "escalacao")))
        await notificarFila(tx, t, fila.id, "escalado", autorId(c));
}

export async function alterarTicket(c, id, corpo) {
    if (ehCliente(c)) {
        if ("status" in corpo)
            throw transicaoInvalida("O cliente só pode confirmar a solução.");
        throw semPermissao();
    }
    exigir(ehTime(c));
    // Quem administra organiza a fila (nível, prioridade, responsável); o atendente precisa do cargo.
    if (ehAtendente(c))
        exigirRespondeChamados(c);
    const status = umDe(corpo, "status", STATUS);
    const nivel = umDe(corpo, "nivel", NIVEIS);
    const prioridade = umDe(corpo, "prioridade", PRIORIDADES);
    const responsavel = uuid(corpo, "responsavel_id");
    const motivo = texto(corpo, "motivo", { max: 2000 });

    return await comConta(c.contaId, async (tx) => {
        const t = await carregarTicket(tx, c, id, true);

        if (status && status !== t.status) {
            if (status !== "fechado")
                exigirRespondeChamados(c);
            if (t.status === "novo" && status === "em_atendimento") {
                await mudarStatus(tx, c, t, status);
            }
            else if (t.status === "em_atendimento" && status === "aguardando_cliente") {
                await mudarStatus(tx, c, t, status);
                await tx `select tickets.sla_pausar(${t.id})`;
                await notificarCliente(tx, t, "aguardando_cliente");
            }
            else if (status === "fechado" && [...ABERTOS, "resolvido"].includes(t.status)) {
                exigir(tem(c, "chamados.encerrar"), "Seu papel não pode encerrar chamados manualmente.");
                if (!motivo)
                    throw invalido("motivo", "O motivo do encerramento é obrigatório.");
                await mudarStatus(tx, c, t, "fechado", { fechado_em: new Date(), motivo_fechamento: motivo }, { motivo });
                await notificarCliente(tx, t, "fechado");
            }
            else {
                throw transicaoInvalida(`Transição de ${t.status} para ${status} não permitida. Use resolver ou confirmar quando for o caso.`);
            }
        }

        if (nivel && nivel !== t.nivel)
            await escalar(tx, c, t, nivel, motivo);

        if (prioridade && prioridade !== t.prioridade) {
            // No MVP a prioridade não altera o prazo; só ordena a fila.
            await tx `update tickets.tickets set prioridade = ${prioridade} where id = ${t.id}`;
            await evento(tx, c, t, "prioridade", t.prioridade, prioridade);
        }

        if (responsavel !== undefined && responsavel !== t.responsavel_id)
            await atribuir(tx, c, t, responsavel);

        return (await saidaPara(tx, c))(await recarregar(tx, id));
    });
}

export async function assumirTicket(c, id) {
    exigir(!!c.usuario && ehTime(c), "Só a equipe assume chamados.");
    exigirRespondeChamados(c, "Só quem tem o cargo Encarregado assume chamados.");
    return await comConta(c.contaId, async (tx) => {
        const t = await carregarTicket(tx, c, id, true);
        if (!ABERTOS.includes(t.status))
            throw transicaoInvalida("Só é possível assumir chamados abertos.");
        if (t.responsavel_id !== c.usuario.id) {
            await tx `update tickets.tickets set responsavel_id = ${c.usuario.id} where id = ${t.id}`;
            await evento(tx, c, t, "responsavel", t.responsavel_id, c.usuario.id);
        }
        if (t.status === "novo")
            await mudarStatus(tx, c, t, "em_atendimento", {}, { gatilho: "assumir" });
        return (await saidaPara(tx, c))(await recarregar(tx, id));
    });
}

export async function escalarTicket(c, id, corpo) {
    exigir(ehTime(c));
    if (ehAtendente(c))
        exigirRespondeChamados(c);
    const nivel = umDe(corpo, "nivel", NIVEIS, true);
    const motivo = texto(corpo, "motivo", { obrigatorio: true, max: 2000 });
    return await comConta(c.contaId, async (tx) => {
        const t = await carregarTicket(tx, c, id, true);
        await escalar(tx, c, t, nivel, motivo);
        return (await saidaPara(tx, c))(await recarregar(tx, id));
    });
}

// ---------------------------------------------------------------- prorrogar o prazo

const UM_ANO_MS = 366 * 86_400_000;

/** POST /tickets/:id/prorrogar { vence_em, justificativa } — muda o prazo, guardando o original. */
export async function prorrogarTicket(c, id, corpo) {
    exigir(ehTime(c), "Só o time prorroga o prazo.");
    return await comConta(c.contaId, async (tx) => {
        const t = await carregarTicket(tx, c, id, true);
        if (!c.usuario || t.responsavel_id !== c.usuario.id)
            exigirOperador(c, "Só o responsável pelo chamado ou o Operador prorroga o prazo.");
        if (!ABERTOS.includes(t.status))
            throw transicaoInvalida("Só é possível prorrogar chamados abertos.");

        const vence = new Date(typeof corpo.vence_em === "string" ? corpo.vence_em : NaN);
        if (Number.isNaN(vence.getTime()))
            throw invalido("vence_em", "Informe a nova data e hora (ISO 8601).");
        if (vence <= new Date() || vence <= t.sla_vence_em)
            throw invalido("vence_em", "O novo prazo precisa ser depois do prazo atual e de agora.");
        if (vence - Date.now() > UM_ANO_MS)
            throw invalido("vence_em", "O novo prazo pode ser no máximo daqui a 1 ano.");
        const avisos = { mascarado: false };
        const justificativa = mascarar(texto(corpo, "justificativa", { obrigatorio: true, min: 15, max: 1000 }), avisos);

        await tx `select tickets.sla_prorrogar(${t.id}, ${vence}, ${justificativa}, ${autorId(c)})`;
        if (await prorrogacaoVisivel(tx) && await clienteVePrazo(tx, c))
            await notificarCliente(tx, t, "prazo_prorrogado");
        return comAviso(ticketDoTime(await recarregar(tx, id)), avisos);
    });
}

// ---------------------------------------------------------------- mensagens

const origemDe = (c) => (c.sistema ? "api" : "tela");

async function inserirMensagem(tx, c, t, { tipo = "publica", corpo, mascarado, origem = origemDe(c) }) {
    const [m] = await tx `
      insert into tickets.ticket_mensagens (conta_id, ticket_id, autor_id, tipo, corpo, corpo_mascarado, origem)
      values (${t.conta_id}, ${t.id}, ${autorId(c)}, ${tipo}, ${corpo}, ${mascarado}, ${origem})
      returning id, tipo, corpo, corpo_mascarado, autor_id, origem, criado_em`;
    return m;
}

/** Resposta do cliente, pela tela ou por e-mail: tira da espera, retoma o SLA e avisa quem atende. */
async function aposMensagemDoCliente(tx, c, t) {
    if (t.status === "aguardando_cliente") {
        await mudarStatus(tx, c, t, "em_atendimento", {}, { gatilho: "mensagem_cliente" });
        await tx `select tickets.sla_retomar(${t.id}, now(), ${autorId(c)})`;
    }
    await notificarResponsavelOuFila(tx, t, "mensagem_cliente", autorId(c));
}

/** Resposta do cliente por e-mail num chamado já travado. Resolvido ou fechado não recebe mais resposta. */
export async function responderPorEmail(tx, c, t, { corpo, mascarado }) {
    if (t.status === "fechado")
        throw transicaoInvalida("Chamado fechado. Abra um novo chamado.");
    if (t.status === "resolvido")
        throw naoReabre();
    const m = await inserirMensagem(tx, c, t, { corpo, mascarado, origem: "email" });
    await evento(tx, c, t, "mensagem", null, null, { mensagem_id: m.id, tipo: "publica", origem: "email" });
    await aposMensagemDoCliente(tx, c, t);
    return m;
}

export async function criarMensagem(c, id, corpo) {
    const tipo = umDe(corpo, "tipo", ["publica", "nota_interna"]) ?? "publica";
    const textoBruto = texto(corpo, "corpo", { obrigatorio: true, min: 1, max: 20000 });
    const aguardar = corpo.aguardar_cliente === true;
    const anexoIds = corpo.anexo_ids ?? [];
    if (!Array.isArray(anexoIds) || anexoIds.length > 10 || anexoIds.some((a) => typeof a !== "string" || !UUID.test(a))) {
        throw invalido("anexo_ids", "anexo_ids precisa ser uma lista de até 10 ids.");
    }
    if (ehCliente(c) && tipo === "nota_interna")
        throw semPermissao();
    if (!ehCliente(c) && tipo === "publica")
        exigirRespondeChamados(c);
    if (aguardar && (ehCliente(c) || tipo !== "publica")) {
        throw invalido("aguardar_cliente", "aguardar_cliente só vale para resposta pública do time.");
    }

    const avisos = { mascarado: false };
    const textoFinal = mascarar(textoBruto, avisos);

    return await comConta(c.contaId, async (tx) => {
        const t = await carregarTicket(tx, c, id, true);
        if (t.status === "fechado")
            throw transicaoInvalida("Chamado fechado. Abra um novo chamado.");
        if (ehCliente(c) && t.status === "resolvido") {
            throw naoReabre();
        }

        const m = await inserirMensagem(tx, c, t, { tipo, corpo: textoFinal, mascarado: avisos.mascarado });

        for (const anexoId of anexoIds) {
            const [a] = await tx `
        update tickets.ticket_anexos set mensagem_id = ${m.id}
        where id = ${anexoId} and ticket_id = ${t.id} and mensagem_id is null
          and enviado_por_id is not distinct from ${autorId(c)}::uuid
        returning id`;
            if (!a)
                throw invalido("anexo_ids", `Anexo ${anexoId} inválido ou já usado.`);
        }

        await evento(tx, c, t, "mensagem", null, null, { mensagem_id: m.id, tipo });

        if (ehCliente(c)) {
            await aposMensagemDoCliente(tx, c, t);
        }
        else if (tipo === "publica") {
            if (!t.primeira_resposta_em && c.usuario) {
                await tx `update tickets.tickets set primeira_resposta_em = now() where id = ${t.id}`;
            }
            if (t.status === "novo")
                await mudarStatus(tx, c, t, "em_atendimento", {}, { gatilho: "primeira_resposta" });
            await notificarCliente(tx, t, "mensagem_publica");
            if (aguardar) {
                if (t.status !== "em_atendimento")
                    throw transicaoInvalida("Só é possível aguardar o cliente em chamados Em atendimento.");
                await mudarStatus(tx, c, t, "aguardando_cliente");
                await tx `select tickets.sla_pausar(${t.id})`;
                await notificarCliente(tx, t, "aguardando_cliente");
            }
        }

        return { status: 201, corpo: comAviso({ mensagem: m, status_ticket: t.status }, avisos) };
    });
}

// ---------------------------------------------------------------- resolver e confirmar

export async function resolverTicket(c, id, corpo) {
    exigir(ehTime(c));
    exigirRespondeChamados(c);
    const avisos = { mascarado: false };
    const mensagem = mascarar(texto(corpo, "mensagem", { obrigatorio: true, min: 1, max: 20000 }), avisos);
    const solucaoMascarada = avisos.mascarado;
    const porque = texto(corpo, "justificativa", { max: 1000 });
    return await comConta(c.contaId, async (tx) => {
        const t = await carregarTicket(tx, c, id, true);
        if (t.status !== "em_atendimento")
            throw transicaoInvalida("Só chamados Em atendimento podem ser resolvidos.");
        // Prazo vencido pede o porquê, só para a equipe. A integração (token da conta) não tem como justificar.
        const foraDoPrazo = prazoPassou(t.sla_vence_em);
        if (foraDoPrazo && !porque && c.usuario && (await politicas(tx, c.contaId))["atendente.justificar_prazo_vencido"])
            throw invalido("justificativa", "O prazo deste chamado venceu. Escreva a justificativa (só a equipe vê).");
        const dados = {};
        if (foraDoPrazo && porque) {
            const nota = { mascarado: false };
            dados.motivo = `Fora do prazo: ${mascarar(porque, nota)}`;
            await inserirMensagem(tx, c, t, { tipo: "nota_interna", corpo: `Resolvido fora do prazo. Justificativa: ${mascarar(porque, nota)}`, mascarado: nota.mascarado });
            avisos.mascarado ||= nota.mascarado;
        }
        await inserirMensagem(tx, c, t, { corpo: mensagem, mascarado: solucaoMascarada });
        if (!t.primeira_resposta_em && c.usuario) {
            await tx `update tickets.tickets set primeira_resposta_em = now() where id = ${t.id}`;
        }
        await mudarStatus(tx, c, t, "resolvido", { resolvido_em: new Date() }, dados);
        await notificarCliente(tx, t, "resolvido");
        return comAviso((await saidaPara(tx, c))(await recarregar(tx, id)), avisos);
    });
}

export async function confirmarTicket(c, id) {
    exigir(ehCliente(c), "Só o cliente confirma a solução.");
    return await comConta(c.contaId, async (tx) => {
        const t = await carregarTicket(tx, c, id, true);
        if (t.status !== "resolvido")
            throw transicaoInvalida("Só chamados Resolvidos podem ser confirmados.");
        await mudarStatus(tx, c, t, "fechado", { fechado_em: new Date(), motivo_fechamento: "confirmado_pelo_cliente" });
        await notificarResponsavelOuFila(tx, t, "confirmado", autorId(c));
        return (await saidaPara(tx, c))(await recarregar(tx, id));
    });
}

/** POST /tickets/:id/encerrar: o cliente desiste do chamado aberto, se a conta deixa (cliente.pode_encerrar). */
export async function encerrarPeloCliente(c, id) {
    exigir(ehCliente(c), "Só o cliente encerra por aqui. A equipe usa PATCH /tickets/:id.");
    return await comConta(c.contaId, async (tx) => {
        const t = await carregarTicket(tx, c, id, true);
        if (!(await politicas(tx, c.contaId))["cliente.pode_encerrar"])
            throw new ErroApi(409, "desativado", "O encerramento pelo cliente está desligado nesta conta.");
        if (!ABERTOS.includes(t.status))
            throw transicaoInvalida("Só é possível encerrar chamados abertos.");
        await mudarStatus(tx, c, t, "fechado", { fechado_em: new Date(), motivo_fechamento: "encerrado_pelo_cliente" }, { motivo: "Encerrado pelo cliente, sem resolução" });
        await notificarResponsavelOuFila(tx, t, "encerrado_pelo_cliente", autorId(c));
        return (await saidaPara(tx, c))(await recarregar(tx, id));
    });
}

/** POST /tickets/:id/reabrir. A rota ficou para quem já integrou: responde sempre 409. */
export async function reabrirTicket(c, id) {
    return await comConta(c.contaId, async (tx) => {
        await carregarTicket(tx, c, id);
        throw naoReabre();
    });
}

