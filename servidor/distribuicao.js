// Distribuição automática de chamados. O chamado novo chega na PM do cliente (cargo Project Manager na carteira
// da empresa); numa conta sem PM, vai para os membros da fila. A regra de escolha fica em
// compartilhado/distribuicao.js (a mesma da demonstração). Aqui: ler a configuração da conta, carregar os
// candidatos do banco, gravar a atribuição e as rotas GET/PUT /admin/distribuicao e
// POST /admin/distribuicao/executar.
//
// A PM recebe mesmo com a distribuição da fila desligada: o modo só escolhe entre duas ou mais PMs.
// Na escalação, a fila do nível novo vem primeiro, como sempre; sem ninguém nela, o chamado volta para a PM.
//
// Quando roda: ao abrir um chamado (tela, API e chat sem atendente), ao escalar (se ligado) e
// pelo botão "Distribuir agora" (chamados abertos que estão sem responsável).
import { DISTRIBUICAO_PADRAO, elegiveis, escolherPm, escolherResponsavel, podeDesignar, validarDistribuicao, CARGO_PM, } from "../compartilhado/distribuicao.js";
import { ErroApi, invalido } from "../compartilhado/http.js";
import { comConta } from "./db.js";
import { notificar } from "./eventos.js";
import { exigirPerm } from "./permissoes.js";
import { UUID } from "./util.js";
import { politicas } from "./rotas/fase1.js";

/** Chaves da configuração dentro das políticas da conta (JSON em configuracoes_conta.politicas). */
export const CHAVES_DISTRIBUICAO = {
    modo: "geral.atribuicao_automatica",
    somente_online: "distribuicao.somente_online",
    limite_por_atendente: "distribuicao.limite_por_atendente",
    ao_escalar: "distribuicao.ao_escalar",
};

export async function lerConfig(tx, contaId) {
    const p = await politicas(tx, contaId);
    const bruto = {};
    for (const [campo, chave] of Object.entries(CHAVES_DISTRIBUICAO))
        if (p[chave] !== undefined)
            bruto[campo] = p[chave];
    return validarDistribuicao(bruto).cfg ?? { ...DISTRIBUICAO_PADRAO };
}

/** Status, chamados abertos e quando a pessoa (alias "u") recebeu o último chamado. */
const CARGA = (tx) => tx `u.id, u.nome, u.status_atendimento as status,
      (select count(*)::int from tickets.tickets t
        where t.responsavel_id = u.id and t.status in ('novo', 'em_atendimento', 'aguardando_cliente')) as abertos,
      (select max(ev.criado_em) from tickets.ticket_eventos ev
        where ev.tipo = 'responsavel' and ev.para = u.id::text) as ultima_atribuicao`;
const iso = (d) => (d ? new Date(d).toISOString() : null);

/** Membros ativos da fila. */
async function candidatos(tx, filaId) {
    const linhas = await tx `
    select ${CARGA(tx)}
    from tickets.fila_membros fm
    join tickets.usuarios u on u.id = fm.usuario_id
    where fm.fila_id = ${filaId} and fm.ativo and u.ativo and u.perfil in ('atendente', 'gestor')
    order by u.nome`;
    return linhas.map((l) => ({
        id: l.id, nome: l.nome, status: l.status, abertos: l.abertos,
        ultima_atribuicao: iso(l.ultima_atribuicao),
    }));
}

/** PMs ativas da conta, dizendo quais estão na carteira da empresa. */
async function pmsDaConta(tx, empresaId) {
    const linhas = await tx `
    select ${CARGA(tx)},
      exists (select 1 from tickets.carteira_clientes cc where cc.usuario_id = u.id and cc.empresa_cliente_id = ${empresaId}) as na_carteira
    from tickets.usuario_cargos uc
    join tickets.cargos g on g.id = uc.cargo_id and g.nome = ${CARGO_PM}
    join tickets.usuarios u on u.id = uc.usuario_id
    where u.ativo and u.perfil in ('atendente', 'gestor')`;
    return linhas.map((l) => ({ ...l, cargos: [CARGO_PM], ultima_atribuicao: iso(l.ultima_atribuicao) }));
}

/** A pessoa é a PM desta empresa (e por isso designa)? */
export async function ehPmDoCliente(tx, usuarioId, empresaId) {
    const pms = await pmsDaConta(tx, empresaId);
    const eu = pms.find((p) => p.id === usuarioId);
    return !!eu && podeDesignar(eu, pms.some((p) => p.na_carteira));
}

/** A pessoa está na carteira da empresa? */
export async function naCarteira(tx, usuarioId, empresaId) {
    const [x] = await tx `
    select 1 from tickets.carteira_clientes where empresa_cliente_id = ${empresaId} and usuario_id = ${usuarioId}`;
    return !!x;
}

/**
 * Tenta dar um responsável ao chamado (que precisa estar aberto e sem responsável).
 * Devolve o id escolhido ou null (conta sem PM e, na fila, distribuição desligada ou ninguém pode receber agora).
 * O evento fica sem autor ("sistema"), com dados.automatico = true e dados.regra ("pm_da_carteira", "pm" ou "fila").
 */
export async function distribuirTicket(tx, t, gatilho, cfgPronta) {
    const cfg = cfgPronta ?? await lerConfig(tx, t.conta_id);
    const daFila = async () => {
        if (cfg.modo === "desativada" || (gatilho === "escalacao" && !cfg.ao_escalar))
            return null;
        const escolhido = escolherResponsavel(await candidatos(tx, t.fila_id), cfg);
        return escolhido && { escolhido, regra: "fila" };
    };
    const daPm = async () => escolherPm(await pmsDaConta(tx, t.empresa_cliente_id), cfg);
    // Dois chamados abertos ao mesmo tempo não podem cair na mesma "vez" do rodízio.
    await tx `select pg_advisory_xact_lock(hashtext(${"distribuicao:" + t.conta_id}))`;
    const [atual] = await tx `select responsavel_id, status from tickets.tickets where id = ${t.id}`;
    if (!atual || atual.responsavel_id || !["novo", "em_atendimento", "aguardando_cliente"].includes(atual.status))
        return null;
    const r = gatilho === "escalacao" ? (await daFila()) ?? (await daPm()) : (await daPm()) ?? (await daFila());
    if (!r)
        return null;
    const { escolhido, regra } = r;
    await tx `update tickets.tickets set responsavel_id = ${escolhido.id} where id = ${t.id}`;
    await tx `
    insert into tickets.ticket_eventos (conta_id, ticket_id, autor_id, tipo, de, para, dados)
    values (${t.conta_id}, ${t.id}, null, 'responsavel', null, ${escolhido.id},
            ${tx.json({ automatico: true, regra, modo: cfg.modo, gatilho, motivo: "Distribuição automática" })})`;
    await notificar(tx, t, escolhido.id, "atribuido");
    t.responsavel_id = escolhido.id;
    return escolhido.id;
}

// ---------------------------------------------------------------- rotas

/** GET /admin/distribuicao: configuração e, por fila, quem pode receber agora e quem é o próximo. */
export async function verDistribuicao(c) {
    exigirPerm(c, "admin.estrutura");
    return await comConta(c.contaId, async (tx) => painel(tx, c.contaId));
}

async function painel(tx, contaId) {
    const config = await lerConfig(tx, contaId);
    const filas = await tx `
    select f.id, f.nome, f.nivel,
      (select count(*)::int from tickets.tickets t where t.fila_id = f.id and t.responsavel_id is null
         and t.status in ('novo', 'em_atendimento', 'aguardando_cliente')) as sem_responsavel
    from tickets.filas f where f.ativa order by f.nivel, f.nome`;
    const saida = [];
    for (const f of filas) {
        const membros = await candidatos(tx, f.id);
        const podem = new Set(elegiveis(membros, config).map((m) => m.id));
        const proximo = escolherResponsavel(membros, config);
        saida.push({ ...f, proximo: proximo ? { id: proximo.id, nome: proximo.nome } : null, membros: membros.map((m) => ({ ...m, pode_receber: podem.has(m.id) })) });
    }
    return { config, filas: saida };
}

/** PUT /admin/distribuicao: grava a configuração (só os campos enviados mudam). */
export async function salvarDistribuicao(c, corpo) {
    exigirPerm(c, "admin.estrutura");
    if (typeof corpo !== "object" || corpo === null)
        throw invalido("corpo", "Envie a configuração em JSON.");
    return await comConta(c.contaId, async (tx) => {
        const atual = await lerConfig(tx, c.contaId);
        const { cfg, erro } = validarDistribuicao({ ...atual, ...corpo });
        if (erro)
            throw invalido(erro.campo, erro.mensagem);
        const parcial = {};
        for (const [campo, chave] of Object.entries(CHAVES_DISTRIBUICAO))
            parcial[chave] = cfg[campo];
        await tx `insert into tickets.configuracoes_conta (conta_id) values (${c.contaId}) on conflict (conta_id) do nothing`;
        await tx `update tickets.configuracoes_conta set politicas = politicas || ${tx.json(parcial)} where conta_id = ${c.contaId}`;
        return painel(tx, c.contaId);
    });
}

/**
 * POST /admin/distribuicao/executar: distribui agora os chamados abertos sem responsável
 * (prazo mais próximo primeiro). Com { fila_id }, só os daquela fila.
 */
export async function executarDistribuicao(c, corpo = {}) {
    exigirPerm(c, "admin.estrutura");
    const filaId = corpo?.fila_id ?? null;
    if (filaId !== null && (typeof filaId !== "string" || !UUID.test(filaId)))
        throw invalido("fila_id", "fila_id inválido.");
    return await comConta(c.contaId, async (tx) => {
        const cfg = await lerConfig(tx, c.contaId);
        // Com PM na conta, há quem receba mesmo com a distribuição da fila desligada.
        if (cfg.modo === "desativada" && !(await pmsDaConta(tx, null)).length)
            throw new ErroApi(409, "distribuicao_desativada", "Ative a distribuição automática ou dê o cargo de Project Manager a alguém antes de distribuir.");
        const pendentes = await tx `
      select * from tickets.tickets
      where responsavel_id is null and status in ('novo', 'em_atendimento', 'aguardando_cliente')
        ${filaId ? tx `and fila_id = ${filaId}` : tx ``}
      order by sla_vence_em nulls last, criado_em limit 500`;
        let distribuidos = 0;
        for (const t of pendentes)
            if (await distribuirTicket(tx, t, "manual", cfg))
                distribuidos++;
        return { distribuidos, sem_responsavel: pendentes.length - distribuidos, ...(await painel(tx, c.contaId)) };
    });
}

