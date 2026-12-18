// Perfis e permissões (escopo, seção 4).
import { MSG_DONO_PROTEGIDO, PAPEL_DONO } from "../compartilhado/acesso.js";
import { ErroApi, naoEncontrado, semPermissao } from "../compartilhado/http.js";

export const ehCliente = (c) => c.usuario?.perfil === "cliente";
export const ehAtendente = (c) => c.usuario?.perfil === "atendente";
/** Equipe: Colaborador (perfil atendente), Operador (perfil gestor) ou sistema (token da conta). */
export const ehTime = (c) => c.sistema || c.usuario?.perfil === "atendente" || c.usuario?.perfil === "gestor";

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

/** Responde chamados? Pelo cargo (Encarregado), seja qual for o papel. O token da conta responde. */
export const respondeChamados = (c) => c.sistema || !!c.usuario?.atendeChamados;
export function exigirRespondeChamados(c, mensagem = "Só quem tem o cargo Encarregado responde chamados.") {
    exigir(respondeChamados(c), mensagem);
}

export const autorId = (c) => c.usuario?.id ?? null;

/**
 * Filtro de visibilidade de chamados (alias "t"):
 * - cliente: só da própria empresa cliente;
 * - atendente (sem chamados.ver_todos): os atribuídos a ele e os sem responsável das filas de que é membro e das
 *   empresas da carteira dele. Quem responde chamados vê também todos os dos clientes da carteira dele e os sem
 *   responsável em que nem a carteira do cliente nem a fila têm quem responda (senão o chamado ficaria parado sem
 *   ninguém ver; é a mesma regra de quem recebe o aviso em notificarFila);
 * - Operador e sistema: todos da conta (o RLS já limita à conta).
 */
export function filtroVisibilidade(tx, c) {
    if (c.sistema || c.usuario?.permissoes.includes("chamados.ver_todos"))
        return tx ``;
    if (c.usuario?.perfil === "cliente")
        return tx `and t.empresa_cliente_id = ${c.usuario.empresaClienteId}`;
    const id = c.usuario.id;
    const naCarteira = tx `exists (select 1 from tickets.carteira_clientes cc
      where cc.empresa_cliente_id = t.empresa_cliente_id and cc.usuario_id = ${id})`;
    return tx `and (t.responsavel_id = ${id}
    or (t.responsavel_id is null and (${naCarteira} or t.fila_id in (
      select fm.fila_id from tickets.fila_membros fm where fm.usuario_id = ${id} and fm.ativo)))
    ${c.usuario.atendeChamados ? tx `or ${naCarteira} or (t.responsavel_id is null and not exists (
      select 1 from tickets.carteira_clientes cc
      where cc.empresa_cliente_id = t.empresa_cliente_id and tickets.responde_chamados(cc.usuario_id))
      and not exists (select 1 from tickets.fila_membros fm
      where fm.fila_id = t.fila_id and fm.ativo and tickets.responde_chamados(fm.usuario_id)))` : tx ``})`;
}

/**
 * Recusa (409 dono_protegido) o que tiraria o Operador da conta: virar cliente, ser desativado ou
 * anonimizado. Só ele faz a gestão (decisão 0022), então o papel precisa ser transferido antes.
 * Procura pelo id ou pelo id_externo (SSO e sincronização).
 */
export async function protegerOperador(tx, { id = null, idExterno = null }) {
    const [dono] = await tx `
    select 1 from tickets.usuarios u join tickets.papeis p on p.id = u.papel_id
    where (u.id = ${id}::uuid or u.id_externo = ${idExterno}::text) and p.nome = ${PAPEL_DONO} and u.ativo`;
    if (dono)
        throw new ErroApi(409, "dono_protegido", MSG_DONO_PROTEGIDO);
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

