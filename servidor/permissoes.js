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

/** Chamado (alias "t") aberto por esta pessoa ou por ninguém do lado do cliente: o do colega não entra. */
export const abertoPeloCliente = (tx, usuarioId) => tx `and (t.aberto_por_id = ${usuarioId}
      or not exists (select 1 from tickets.usuarios ab where ab.id = t.aberto_por_id and ab.perfil = 'cliente'))`;

/**
 * Filtro de visibilidade de chamados (alias "t"):
 * - cliente: só os que ele abriu, mais os da empresa dele que ninguém do lado do cliente abriu (time ou API, em nome dela);
 * - quem responde chamados (cargo Encarregado), Operador e sistema: todos da conta (o RLS já limita à conta);
 * - atendente sem o cargo: os atribuídos a ele e os sem responsável das filas de que é membro e das empresas da carteira.
 */
export function filtroVisibilidade(tx, c) {
    if (c.usuario?.perfil === "cliente")
        return tx `and t.empresa_cliente_id = ${c.usuario.empresaClienteId} ${abertoPeloCliente(tx, c.usuario.id)}`;
    if (respondeChamados(c) || tem(c, "chamados.ver_todos"))
        return tx ``;
    const id = c.usuario.id;
    return tx `and (t.responsavel_id = ${id} or (t.responsavel_id is null and (
      exists (select 1 from tickets.carteira_clientes cc where cc.empresa_cliente_id = t.empresa_cliente_id and cc.usuario_id = ${id})
      or exists (select 1 from tickets.fila_membros fm where fm.fila_id = t.fila_id and fm.usuario_id = ${id} and fm.ativo))))`;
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

