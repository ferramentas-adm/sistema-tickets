// Perfis e permissões (escopo, seção 4).
import { naoEncontrado, semPermissao } from "../_shared/http.ts";
import type { Contexto } from "./auth.ts";
import type { Tx } from "./db.ts";

export const ehCliente = (c: Contexto) => c.usuario?.perfil === "cliente";
export const ehAtendente = (c: Contexto) => c.usuario?.perfil === "atendente";
/** Time: atendente, gestor ou sistema (token da conta). */
export const ehTime = (c: Contexto) => c.sistema || c.usuario?.perfil === "atendente" || c.usuario?.perfil === "gestor";
/** Gestor ou sistema. */
export const ehGestor = (c: Contexto) => c.sistema || c.usuario?.perfil === "gestor";

/** Tem a permissão do módulo? (token da conta tem todas). */
export const tem = (c: Contexto, perm: string) => c.sistema || !!c.usuario?.permissoes.includes(perm);
export function exigirPerm(c: Contexto, perm: string): void {
  if (!tem(c, perm)) throw semPermissao("Seu papel não tem permissão para esta ação.");
}

export function exigir(condicao: boolean, mensagem?: string): void {
  if (!condicao) throw semPermissao(mensagem);
}

export const autorId = (c: Contexto) => c.usuario?.id ?? null;

/**
 * Filtro de visibilidade de chamados (alias "t"):
 * - cliente: só da própria empresa cliente;
 * - atendente (sem chamados.ver_todos): os atribuídos a ele + os sem responsável das filas de que é membro;
 * - gestor e sistema: todos da conta (o RLS já limita à conta).
 */
export function filtroVisibilidade(tx: Tx, c: Contexto) {
  if (c.sistema || c.usuario?.permissoes.includes("chamados.ver_todos")) return tx``;
  if (c.usuario?.perfil === "cliente") return tx`and t.empresa_cliente_id = ${c.usuario.empresaClienteId}`;
  // Atendente: os chamados dele e os que ainda estão sem responsável nas filas dele.
  // Chamado de outro atendente só com chamados.ver_todos.
  const id = c.usuario!.id;
  return tx`and (t.responsavel_id = ${id} or (t.responsavel_id is null and t.fila_id in (
    select fm.fila_id from tickets.fila_membros fm where fm.usuario_id = ${id} and fm.ativo)))`;
}

/** Carrega o chamado se o usuário pode vê-lo; senão 404 (nunca revela que existe). */
export async function carregarTicket(tx: Tx, c: Contexto, id: string, travar = false) {
  const [t] = await tx`
    select t.* from tickets.tickets t
    where t.id = ${id} ${filtroVisibilidade(tx, c)}
    ${travar ? tx`for update of t` : tx``}`;
  if (!t) throw naoEncontrado("Chamado não encontrado.");
  return t;
}

/** Atendente é membro ativo da fila? */
export async function ehMembroDaFila(tx: Tx, usuarioId: string, filaId: string): Promise<boolean> {
  const [m] = await tx`select 1 from tickets.fila_membros where fila_id = ${filaId} and usuario_id = ${usuarioId} and ativo`;
  return !!m;
}
