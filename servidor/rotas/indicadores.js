// Sistema completo · Fase 3: indicadores (painel e início), relatórios do catálogo,
// relatórios personalizados e exportação em CSV/JSON.
//
// O SQL carrega as linhas do período (o dobro dele, para comparar com o período anterior),
// sempre dentro da conta (RLS). As contas dos KPIs, gráficos e relatórios ficam em
// compartilhado/metricas.js, o mesmo código que a demonstração usa.
import { ErroApi, invalido, naoEncontrado } from "../../compartilhado/http.js";
import * as M from "../../compartilhado/metricas.js";
import { comConta } from "../db.js";
import { ehTime, exigir, exigirPerm, tem } from "../permissoes.js";
import { UUID } from "../util.js";

/** Limite de linhas por exportação (evita respostas gigantes; a API devolve o arquivo inteiro). */
const LIMITE_EXPORTACAO = 50_000;

// ---------------------------------------------------------------- filtros

function lerFiltros(url, padraoDias = 30) {
    const q = url.searchParams;
    const dias = q.get("dias") ? Number(q.get("dias")) : padraoDias;
    if (!Number.isInteger(dias) || dias < 1 || dias > M.DIAS_MAXIMO)
        throw invalido("dias", `O período vai de 1 a ${M.DIAS_MAXIMO} dias.`);
    const f = { dias };
    for (const k of ["fila_id", "atendente_id", "empresa_id", "categoria_id"]) {
        const v = q.get(k);
        if (!v)
            continue;
        if (!UUID.test(v))
            throw invalido(k, `${k} inválido.`);
        f[k] = v;
    }
    const nivel = q.get("nivel");
    if (nivel) {
        if (!["N1", "N2", "N3"].includes(nivel))
            throw invalido("nivel", "nivel precisa ser N1, N2 ou N3.");
        f.nivel = nivel;
    }
    return f;
}

const iso = (v) => (v instanceof Date ? v.toISOString() : v ?? null);

// ---------------------------------------------------------------- carga dos dados

/** Linhas da conta necessárias para calcular `dias` de indicadores (mais o período anterior). */
async function carregar(tx, dias) {
    const [conta] = await tx `select fuso_padrao from tickets.contas`;
    const desde = new Date(Date.now() - 2 * dias * 86_400_000);
    const [tickets, escalacoes, usuarios, empresas, categorias, filas, chats, avaliacoes, pausas, logAcessos, prorrogacoes] = await Promise.all([
        tx `
      select t.id, t.numero, t.assunto, t.status::text as status, t.prioridade::text as prioridade, t.nivel::text as nivel,
             t.fila_id, t.categoria_id, t.empresa_cliente_id, t.aberto_por_id, t.responsavel_id,
             t.criado_em, t.primeira_resposta_em, t.resolvido_em, t.sla_vencido, t.sla_vence_em, t.sla_vence_original_em, t.reaberto_qtd,
             (select count(*)::int from tickets.ticket_mensagens m join tickets.usuarios u on u.id = m.autor_id
               where m.ticket_id = t.id and m.tipo = 'publica' and u.perfil <> 'cliente') as respostas_time,
             exists (select 1 from tickets.ticket_eventos ev where ev.ticket_id = t.id and ev.tipo = 'nivel') as escalado
      from tickets.tickets t
      where t.criado_em >= ${desde} or t.resolvido_em >= ${desde} or t.status in ('novo', 'em_atendimento', 'aguardando_cliente')`,
        tx `select de, para, criado_em from tickets.ticket_eventos where tipo = 'nivel' and criado_em >= ${desde}`,
        tx `select id, nome, perfil::text as perfil, ativo, empresa_cliente_id, status_atendimento as status from tickets.usuarios`,
        tx `
      select e.id, e.nome, (select max(t.criado_em) from tickets.tickets t where t.empresa_cliente_id = e.id) as ultimo_chamado_em
      from tickets.empresas_clientes e where e.ativa`,
        tx `select id, nome from tickets.categorias`,
        tx `select id, nome from tickets.filas`,
        tx `
      select ch.id, ch.numero, ch.cliente_id, ch.fila_id, ch.atendente_id, ch.status, ch.entrou_fila_em, ch.atendido_em, ch.encerrado_em,
             ch.resolvido_pelo_bot, av.nota
      from tickets.chats ch
      left join tickets.avaliacoes av on av.chat_id = ch.id and av.origem = 'chat'
      where ch.entrou_fila_em >= ${desde} or ch.criado_em >= ${desde} or ch.status = 'em_atendimento'`,
        tx `
      select a.origem, coalesce(t.numero, ch.numero, 0) as numero, cli.nome as cliente_nome, e.nome as empresa,
             a.atendente_id, at.nome as atendente_nome, f.nome as fila_nome, a.nota, a.nps, a.comentario, a.criado_em
      from tickets.avaliacoes a
      left join tickets.tickets t on t.id = a.ticket_id
      left join tickets.chats ch on ch.id = a.chat_id
      left join tickets.usuarios cli on cli.id = a.usuario_id
      left join tickets.empresas_clientes e on e.id = coalesce(t.empresa_cliente_id, cli.empresa_cliente_id)
      left join tickets.usuarios at on at.id = a.atendente_id
      left join tickets.filas f on f.id = coalesce(t.fila_id, ch.fila_id)
      where a.criado_em >= ${desde}`,
        tx `select usuario_id, motivo, inicio, fim from tickets.pausas where inicio >= ${desde}`,
        tx `
      select coalesce(usuario_nome, '—') as usuario_nome, coalesce(perfil, '—') as perfil, acao, coalesce(ip, '—') as ip,
             coalesce(dispositivo, '—') as dispositivo, criado_em, sucesso
      from tickets.log_acessos where criado_em >= ${desde} order by criado_em desc limit 5000`,
        tx `select autor_id, criado_em from tickets.prazo_prorrogacoes where criado_em >= ${desde}`,
    ]);
    const d = {
        tickets: tickets.map((t) => ({ ...t, criado_em: iso(t.criado_em), primeira_resposta_em: iso(t.primeira_resposta_em), resolvido_em: iso(t.resolvido_em), sla_vence_em: iso(t.sla_vence_em), sla_vence_original_em: iso(t.sla_vence_original_em) })),
        prorrogacoes: prorrogacoes.map((p) => ({ ...p, criado_em: iso(p.criado_em) })),
        escalacoes: escalacoes.map((e) => ({ de: e.de, para: e.para, criado_em: iso(e.criado_em) })),
        usuarios: usuarios,
        empresas: empresas.map((e) => ({ id: e.id, nome: e.nome, ultimo_chamado_em: iso(e.ultimo_chamado_em) })),
        categorias: categorias,
        filas: filas,
        chats: chats.map((c) => ({ ...c, entrou_fila_em: iso(c.entrou_fila_em), atendido_em: iso(c.atendido_em), encerrado_em: iso(c.encerrado_em) })),
        avaliacoes: avaliacoes.map((a) => ({ ...a, criado_em: iso(a.criado_em) })),
        pausas: pausas.map((p) => ({ usuario_id: p.usuario_id, motivo: p.motivo, inicio: iso(p.inicio), fim: iso(p.fim) })),
        logAcessos: logAcessos.map((l) => ({ ...l, criado_em: iso(l.criado_em) })),
        // E-mails recebidos chegam com a fase 5 (entrada de e-mail).
        emailsRecebidos: [],
        botResolvidos: chats.filter((c) => c.resolvido_pelo_bot && c.encerrado_em).map((c) => ({ em: iso(c.encerrado_em) })),
    };
    const agora = Date.now();
    return { d, agora, offsetMs: M.offsetDoFuso(conta.fuso_padrao, agora) };
}

// ---------------------------------------------------------------- painel e início

export async function painel(c, url) {
    exigirPerm(c, "relatorios.ver");
    const f = lerFiltros(url);
    return await comConta(c.contaId, async (tx) => M.painel(await carregar(tx, f.dias), f));
}

async function contadores(tx, c) {
    const me = c.usuario?.id ?? null;
    const [r] = await tx `
    select
      (select count(*)::int from tickets.tickets where responsavel_id = ${me} and status in ('novo', 'em_atendimento')) as meus_abertos,
      (select count(*)::int from tickets.tickets where responsavel_id = ${me} and status = 'aguardando_cliente') as meus_aguardando,
      (select count(*)::int from tickets.tickets where status = 'novo' and responsavel_id is null) as sem_responsavel,
      (select count(*)::int from tickets.tickets where status in ('novo', 'em_atendimento') and sla_vencido) as vencidos,
      (select count(*)::int from tickets.chats where status = 'espera') as chats_espera`;
    return r;
}

/** Contadores do menu (consulta leve; o menu consulta a cada 10 s). */
export async function contadoresMenu(c) {
    exigir(ehTime(c), "Só para o time.");
    return await comConta(c.contaId, async (tx) => ({ contadores: await contadores(tx, c) }));
}

/** Tela inicial do time: os 16 KPIs dos últimos 7 dias (só os próprios, sem chamados.ver_todos), gráfico de 14 dias e contadores. */
export async function inicio(c) {
    exigir(ehTime(c), "Só para o time.");
    return await comConta(c.contaId, async (tx) => {
        const b = await carregar(tx, 14);
        const proprios = !tem(c, "chamados.ver_todos") && c.usuario ? { atendente_id: c.usuario.id } : {};
        return {
            // Todos os indicadores: cada pessoa escolhe na tela quais quer ver no Início.
            kpis: M.kpis(b, { dias: 7, ...proprios }),
            grafico: M.serieDiaria(b, { dias: 14, ...proprios }),
            contadores: await contadores(tx, c),
        };
    });
}

// ---------------------------------------------------------------- relatórios

export function catalogo(c) {
    exigirPerm(c, "relatorios.ver");
    return { dados: M.CATALOGO };
}

export async function verRelatorio(c, id, url) {
    exigirPerm(c, "relatorios.ver");
    if (!M.CATALOGO.some((x) => x.id === id))
        throw naoEncontrado("Relatório não encontrado.");
    // Logs de acesso são dados de auditoria: pedem também a permissão de logs.
    if (id.startsWith("ace-"))
        exigirPerm(c, "admin.logs");
    const f = lerFiltros(url);
    return await comConta(c.contaId, async (tx) => M.relatorio(await carregar(tx, f.dias), id, f));
}

function lerPersonalizado(corpo) {
    const cfg = {
        nome: String(corpo.nome ?? "").trim().slice(0, 100),
        fonte: String(corpo.fonte ?? ""),
        agrupar_por: String(corpo.agrupar_por ?? ""),
        metrica: String(corpo.metrica ?? ""),
        periodo_dias: Number(corpo.periodo_dias ?? 30),
    };
    const erro = M.validarPersonalizado(cfg);
    if (erro)
        throw invalido("relatorio", erro);
    return cfg;
}

function personalizadoSaida(r) {
    return { id: r.id, nome: r.nome, fonte: r.fonte, agrupar_por: r.agrupar_por, metrica: r.metrica, periodo_dias: r.periodo_dias, visualizacao: r.visualizacao, criado_em: r.criado_em };
}

export async function rotasPersonalizados(c, metodo, id, corpo) {
    exigirPerm(c, "relatorios.ver");
    return await comConta(c.contaId, async (tx) => {
        if (!id && metodo === "GET") {
            return { dados: (await tx `select * from tickets.relatorios_personalizados order by criado_em desc`).map(personalizadoSaida) };
        }
        if (!id && metodo === "POST") {
            const cfg = lerPersonalizado(corpo);
            if (!cfg.nome)
                throw invalido("nome", "Dê um nome ao relatório.");
            const visualizacao = corpo.visualizacao === "tabela" ? "tabela" : "grafico";
            const [r] = await tx `
        insert into tickets.relatorios_personalizados (conta_id, nome, fonte, agrupar_por, metrica, periodo_dias, visualizacao, criado_por)
        values (${c.contaId}, ${cfg.nome}, ${cfg.fonte}, ${cfg.agrupar_por}, ${cfg.metrica}, ${cfg.periodo_dias}, ${visualizacao}, ${c.usuario?.id ?? null})
        returning *`;
            return { status: 201, corpo: personalizadoSaida(r) };
        }
        if (!id || !UUID.test(id))
            throw naoEncontrado("Relatório não encontrado.");
        const [r] = await tx `select * from tickets.relatorios_personalizados where id = ${id}`;
        if (!r)
            throw naoEncontrado("Relatório não encontrado.");
        if (metodo === "GET")
            return M.relatorioPersonalizado(await carregar(tx, r.periodo_dias), r);
        if (metodo === "DELETE") {
            await tx `delete from tickets.relatorios_personalizados where id = ${id}`;
            return { status: 204, corpo: null };
        }
        throw naoEncontrado("Rota não encontrada.");
    });
}

export async function previaPersonalizado(c, corpo) {
    exigirPerm(c, "relatorios.ver");
    const cfg = lerPersonalizado({ ...corpo, nome: corpo.nome || "Prévia" });
    return await comConta(c.contaId, async (tx) => M.relatorioPersonalizado(await carregar(tx, cfg.periodo_dias), cfg));
}

// ---------------------------------------------------------------- exportação

const hoje = () => new Date().toISOString().slice(0, 10);

/** Exportação para planilha (CSV com ";") ou cópia de segurança (JSON). Nunca inclui segredos. */
export async function exportar(c, tipo) {
    exigirPerm(c, "relatorios.exportar");
    const tipos = ["clientes", "chamados", "chats", "avaliacoes", "backup"];
    if (!tipos.includes(tipo))
        throw naoEncontrado("Tipo de exportação inválido.");
    if (tipo === "backup")
        exigirPerm(c, "admin.conta");
    return await comConta(c.contaId, async (tx) => {
        const arquivo = (conteudo, ext = "csv") => ({
            nome_arquivo: `${tipo}-${hoje()}.${ext}`, tipo: ext === "json" ? "application/json" : "text/csv", conteudo,
        });
        if (tipo === "clientes") {
            const linhas = await tx `
        select u.nome, u.email, coalesce(e.nome, '') as empresa, case when u.ativo then 'sim' else 'não' end as ativo,
               (select count(*)::int from tickets.tickets t where t.aberto_por_id = u.id) as chamados,
               (select count(*)::int from tickets.chats ch where ch.cliente_id = u.id) as chats
        from tickets.usuarios u left join tickets.empresas_clientes e on e.id = u.empresa_cliente_id
        where u.perfil = 'cliente' order by u.nome limit ${LIMITE_EXPORTACAO}`;
            return arquivo(M.csv(linhas, ["nome", "email", "empresa", "ativo", "chamados", "chats"]));
        }
        if (tipo === "chamados") {
            const linhas = await tx `
        select t.numero, t.assunto, e.nome as empresa, cat.nome as categoria, f.nome as fila,
               case t.nivel when 'N1' then 'Básico' when 'N2' then 'Intermediário' else 'Avançado' end as nivel,
               t.status::text as status, t.prioridade::text as prioridade, t.origem::text as origem, r.nome as responsavel,
               t.criado_em, t.primeira_resposta_em, t.resolvido_em, t.fechado_em, case when t.sla_vencido then 'sim' else 'não' end as sla_vencido,
               t.sla_vence_em, t.sla_vence_original_em as prazo_original_em, t.prorrogacoes_qtd, t.expectativa_cliente_em, t.reaberto_qtd
        from tickets.tickets t
        join tickets.empresas_clientes e on e.id = t.empresa_cliente_id
        left join tickets.categorias cat on cat.id = t.categoria_id
        join tickets.filas f on f.id = t.fila_id
        left join tickets.usuarios r on r.id = t.responsavel_id
        order by t.numero desc limit ${LIMITE_EXPORTACAO}`;
            return arquivo(M.csv(linhas.map((l) => ({ ...l, criado_em: iso(l.criado_em), primeira_resposta_em: iso(l.primeira_resposta_em), resolvido_em: iso(l.resolvido_em), fechado_em: iso(l.fechado_em), sla_vence_em: iso(l.sla_vence_em), prazo_original_em: iso(l.prazo_original_em), expectativa_cliente_em: iso(l.expectativa_cliente_em)?.slice(0, 10) ?? null })), ["numero", "assunto", "empresa", "categoria", "fila", "nivel", "status", "prioridade", "origem", "responsavel", "criado_em", "primeira_resposta_em", "resolvido_em", "fechado_em", "sla_vencido", "sla_vence_em", "prazo_original_em", "prorrogacoes_qtd", "expectativa_cliente_em", "reaberto_qtd"]));
        }
        if (tipo === "chats") {
            const linhas = await tx `
        select ch.numero, cli.nome as cliente, f.nome as fila, at.nome as atendente, ch.status, ch.entrou_fila_em, ch.atendido_em, ch.encerrado_em,
               av.nota, case when ch.resolvido_pelo_bot then 'sim' else 'não' end as resolvido_pelo_bot
        from tickets.chats ch
        join tickets.usuarios cli on cli.id = ch.cliente_id
        left join tickets.filas f on f.id = ch.fila_id
        left join tickets.usuarios at on at.id = ch.atendente_id
        left join tickets.avaliacoes av on av.chat_id = ch.id and av.origem = 'chat'
        order by ch.numero desc limit ${LIMITE_EXPORTACAO}`;
            return arquivo(M.csv(linhas.map((l) => ({ ...l, entrou_fila_em: iso(l.entrou_fila_em), atendido_em: iso(l.atendido_em), encerrado_em: iso(l.encerrado_em) })), ["numero", "cliente", "fila", "atendente", "status", "entrou_fila_em", "atendido_em", "encerrado_em", "nota", "resolvido_pelo_bot"]));
        }
        if (tipo === "avaliacoes") {
            const linhas = await tx `
        select a.origem, coalesce(t.numero, ch.numero) as numero, cli.nome as cliente, at.nome as atendente, a.nota, a.nps, a.comentario, a.criado_em
        from tickets.avaliacoes a
        left join tickets.tickets t on t.id = a.ticket_id
        left join tickets.chats ch on ch.id = a.chat_id
        left join tickets.usuarios cli on cli.id = a.usuario_id
        left join tickets.usuarios at on at.id = a.atendente_id
        order by a.criado_em desc limit ${LIMITE_EXPORTACAO}`;
            return arquivo(M.csv(linhas.map((l) => ({ ...l, criado_em: iso(l.criado_em) })), ["origem", "numero", "cliente", "atendente", "nota", "nps", "comentario", "criado_em"]));
        }
        // Cópia de segurança da conta (só administrador). Sem tokens, segredos nem anexos (só os metadados).
        const [conta] = await tx `select id, nome, slug, fuso_padrao, criado_em from tickets.contas`;
        const [chamados, mensagens, empresas, usuarios, chats, mensagensChat, avaliacoes] = await Promise.all([
            tx `select * from tickets.tickets order by numero limit ${LIMITE_EXPORTACAO}`,
            tx `select id, ticket_id, autor_id, tipo, corpo, criado_em from tickets.ticket_mensagens order by criado_em limit ${LIMITE_EXPORTACAO * 4}`,
            tx `select id, id_externo, nome, ativa from tickets.empresas_clientes order by nome`,
            tx `select id, id_externo, nome, email, perfil, ativo, empresa_cliente_id from tickets.usuarios order by nome`,
            tx `select * from tickets.chats order by numero limit ${LIMITE_EXPORTACAO}`,
            tx `select id, chat_id, autor, autor_nome, texto, criado_em from tickets.chat_mensagens order by criado_em limit ${LIMITE_EXPORTACAO * 4}`,
            tx `select * from tickets.avaliacoes order by criado_em`,
        ]);
        if (chamados.length >= LIMITE_EXPORTACAO) {
            throw new ErroApi(413, "muito_grande", "A conta é grande demais para a cópia em um arquivo. Peça a exportação completa ao suporte.");
        }
        return arquivo(JSON.stringify({ gerado_em: new Date().toISOString(), conta, chamados, mensagens, empresas, usuarios, chats, mensagens_chat: mensagensChat, avaliacoes }, null, 2), "json");
    });
}

