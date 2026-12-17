// Perfis e permissões (escopo, seção 4).
import { CARGO_PM } from "../compartilhado/distribuicao.js";
import { naoEncontrado, semPermissao } from "../compartilhado/http.js";

export const ehCliente = (c) => c.usuario?.perfil === "cliente";
export const ehAtendente = (c) => c.usuario?.perfil === "atendente";
/** Time: atendente, gestor ou sistema (token da conta). */
export const ehTime = (c) => c.sistema || c.usuario?.perfil === "atendente" || c.usuario?.perfil === "gestor";
/** Gestor ou sistema. */
export const ehGestor = (c) => c.sistema || c.usuario?.perfil === "gestor";

/** Tem a permissão do módulo? (token da conta tem todas). */
export const tem = (c, perm) => c.sistema || !!c.usuario?.permissoes.includes(perm);
export function exigirPerm(c, perm) {
    if (!tem(c, perm))
        throw semPermissao("Seu papel não tem permissão para esta ação.");
}

export function exigir(condicao, mensagem) {
    if (!condicao)
        throw semPermissao(mensagem);
}

export const autorId = (c) => c.usuario?.id ?? null;

/**
 * Filtro de visibilidade de chamados (alias "t"):
 * - cliente: só da própria empresa cliente;
 * - atendente (sem chamados.ver_todos): os atribuídos a ele, os sem responsável das filas de que é membro e das
 *   empresas da carteira dele e, se for a PM do cliente, todos os do cliente (ela acompanha quem designou);
 * - gestor e sistema: todos da conta (o RLS já limita à conta).
 */
export function filtroVisibilidade(tx, c) {
    if (c.sistema || c.usuario?.permissoes.includes("chamados.ver_todos"))
        return tx ``;
    if (c.usuario?.perfil === "cliente")
        return tx `and t.empresa_cliente_id = ${c.usuario.empresaClienteId}`;
    // Atendente: os chamados dele e os que ainda estão sem responsável nas filas e na carteira dele.
    // Chamado de outro atendente só com chamados.ver_todos ou sendo a PM do cliente: a da carteira ou, sem PM
    // na carteira, qualquer PM da conta (mesma regra de podeDesignar, em compartilhado/distribuicao.js).
    const id = c.usuario.id;
    const naCarteira = tx `exists (select 1 from tickets.carteira_clientes cc
      where cc.empresa_cliente_id = t.empresa_cliente_id and cc.usuario_id = ${id})`;
    return tx `and (t.responsavel_id = ${id}
    or (t.responsavel_id is null and (${naCarteira} or t.fila_id in (
      select fm.fila_id from tickets.fila_membros fm where fm.usuario_id = ${id} and fm.ativo)))
    or (exists (select 1 from tickets.usuario_cargos uc join tickets.cargos g on g.id = uc.cargo_id
          where uc.usuario_id = ${id} and g.nome = ${CARGO_PM})
        and (${naCarteira} or not exists (
          select 1 from tickets.carteira_clientes cc join tickets.usuario_cargos uc on uc.usuario_id = cc.usuario_id
          join tickets.cargos g on g.id = uc.cargo_id
          where cc.empresa_cliente_id = t.empresa_cliente_id and g.nome = ${CARGO_PM}))))`;
}

/** Carrega o chamado se o usuário pode vê-lo; senão 404 (nunca revela que existe). */
export async function carregarTicket(tx, c, id, travar = false) {
    const [t] = await tx `
    select t.* from tickets.tickets t
    where t.id = ${id} ${filtroVisibilidade(tx, c)}
    ${travar ? tx `for update of t` : tx ``}`;
    if (!t)
        throw naoEncontrado("Chamado não encontrado.");
    return t;
}

/** Atendente é membro ativo da fila? */
export async function ehMembroDaFila(tx, usuarioId, filaId) {
    const [m] = await tx `select 1 from tickets.fila_membros where fila_id = ${filaId} and usuario_id = ${usuarioId} and ativo`;
    return !!m;
}

