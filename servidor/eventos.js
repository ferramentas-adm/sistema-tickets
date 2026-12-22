import { autorId } from "./permissoes.js";

export async function evento(tx, c, t, tipo, de = null, para = null, dados = {}) {
    await tx `
    insert into tickets.ticket_eventos (conta_id, ticket_id, autor_id, tipo, de, para, dados)
    values (${t.conta_id}, ${t.id}, ${autorId(c)}, ${tipo}, ${de}, ${para}, ${tx.json(dados)})`;
}

export async function notificar(tx, t, usuarioId, tipo, exceto) {
    if (!usuarioId || usuarioId === exceto)
        return;
    await tx `select tickets.notificar(${t.conta_id}, ${usuarioId}, ${t.id}, ${tipo})`;
}

/**
 * Quem pode responder o chamado sem responsável (menos quem fez a ação): os membros da fila com cargo de
 * chamados ou, se não houver nenhum, todos da conta com esse cargo.
 */
export async function notificarFila(tx, t, filaId, tipo, exceto) {
    await tx `
    insert into tickets.notificacoes (conta_id, usuario_id, ticket_id, tipo)
    with membros as (
      select fm.usuario_id from tickets.fila_membros fm
      where fm.fila_id = ${filaId} and fm.ativo and tickets.responde_chamados(fm.usuario_id))
    select ${t.conta_id}, u.id, ${t.id}, ${tipo}
    from tickets.usuarios u
    where u.id is distinct from ${exceto ?? null}::uuid
      and case when exists (select 1 from membros) then u.id in (select usuario_id from membros)
          else tickets.responde_chamados(u.id) end`;
}

/** Responsável; se não houver, a fila. */
export async function notificarResponsavelOuFila(tx, t, tipo, exceto) {
    if (t.responsavel_id)
        return notificar(tx, t, t.responsavel_id, tipo, exceto);
    return notificarFila(tx, t, t.fila_id, tipo, exceto);
}

/**
 * O cliente do chamado: quem abriu ou, se foi alguém do time em nome da empresa, todos os clientes ativos dela
 * (os mesmos que enxergam o chamado). Chamado criado pela API sem pessoa não avisa ninguém.
 */
export async function notificarCliente(tx, t, tipo, exceto) {
    if (!t.aberto_por_id)
        return;
    const [u] = await tx `select perfil from tickets.usuarios where id = ${t.aberto_por_id}`;
    if (u?.perfil === "cliente")
        return notificar(tx, t, t.aberto_por_id, tipo, exceto);
    await tx `
    insert into tickets.notificacoes (conta_id, usuario_id, ticket_id, tipo)
    select ${t.conta_id}, u.id, ${t.id}, ${tipo} from tickets.usuarios u
    where u.empresa_cliente_id = ${t.empresa_cliente_id} and u.perfil = 'cliente' and u.ativo and u.id is distinct from ${exceto ?? null}::uuid`;
}

