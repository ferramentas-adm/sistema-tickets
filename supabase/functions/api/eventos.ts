// Eventos de auditoria (ticket_eventos) e notificações na plataforma (notificacoes).
import type { Contexto } from "./auth.ts";
import type { Tx } from "./db.ts";
import { autorId } from "./permissoes.ts";

// deno-lint-ignore no-explicit-any
type Ticket = Record<string, any>;

export async function evento(
  tx: Tx, c: Contexto, t: Ticket, tipo: string,
  de: string | null = null, para: string | null = null, dados: Record<string, unknown> = {},
) {
  await tx`
    insert into tickets.ticket_eventos (conta_id, ticket_id, autor_id, tipo, de, para, dados)
    values (${t.conta_id}, ${t.id}, ${autorId(c)}, ${tipo}, ${de}, ${para}, ${tx.json(dados as never)})`;
}

export async function notificar(tx: Tx, t: Ticket, usuarioId: string | null, tipo: string, exceto?: string | null) {
  if (!usuarioId || usuarioId === exceto) return;
  await tx`select tickets.notificar(${t.conta_id}, ${usuarioId}, ${t.id}, ${tipo})`;
}

/** Membros ativos da fila (menos quem fez a ação). */
export async function notificarFila(tx: Tx, t: Ticket, filaId: string, tipo: string, exceto?: string | null) {
  await tx`
    insert into tickets.notificacoes (conta_id, usuario_id, ticket_id, tipo)
    select ${t.conta_id}, fm.usuario_id, ${t.id}, ${tipo}
    from tickets.fila_membros fm
    where fm.fila_id = ${filaId} and fm.ativo
      and fm.usuario_id is distinct from ${exceto ?? null}::uuid`;
}

/** Responsável; se não houver, a fila. */
export async function notificarResponsavelOuFila(tx: Tx, t: Ticket, tipo: string, exceto?: string | null) {
  if (t.responsavel_id) return notificar(tx, t, t.responsavel_id, tipo, exceto);
  return notificarFila(tx, t, t.fila_id, tipo, exceto);
}

/** Cliente que abriu o chamado (se quem abriu for cliente). */
export async function notificarCliente(tx: Tx, t: Ticket, tipo: string, exceto?: string | null) {
  if (!t.aberto_por_id) return;
  const [u] = await tx`select perfil from tickets.usuarios where id = ${t.aberto_por_id}`;
  if (u?.perfil === "cliente") await notificar(tx, t, t.aberto_por_id, tipo, exceto);
}
