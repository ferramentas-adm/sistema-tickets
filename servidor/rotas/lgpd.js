// LGPD (escopo, seção 12): exportar e anonimizar os dados de um usuário a pedido da conta.
// Só gestor ou token da conta. Chamados e mensagens não são apagados (histórico do atendimento);
// a anonimização troca nome, e-mail e id externo e desativa o usuário.
import { naoEncontrado, transicaoInvalida } from "../../compartilhado/http.js";
import { comConta } from "../db.js";
import { exigirPerm } from "../permissoes.js";

/** GET /usuarios/{id}/exportacao — tudo o que o sistema guarda sobre o usuário. */
export async function exportarUsuario(c, id) {
    exigirPerm(c, "admin.equipe");
    return await comConta(c.contaId, async (tx) => {
        const [usuario] = await tx `
      select u.id, u.id_externo, u.nome, u.email, u.perfil, u.ativo, u.ultimo_acesso_em, u.criado_em,
             e.nome as empresa_cliente
      from tickets.usuarios u left join tickets.empresas_clientes e on e.id = u.empresa_cliente_id
      where u.id = ${id}`;
        if (!usuario)
            throw naoEncontrado("Usuário não encontrado.");

        const chamados = await tx `
      select id, numero, assunto, descricao, status, campos_extras, criado_em, fechado_em
      from tickets.tickets where aberto_por_id = ${id} order by criado_em`;
        const mensagens = await tx `
      select m.id, t.numero as chamado, m.tipo, m.corpo, m.criado_em
      from tickets.ticket_mensagens m join tickets.tickets t on t.id = m.ticket_id
      where m.autor_id = ${id} order by m.criado_em`;
        const anexos = await tx `
      select a.id, t.numero as chamado, a.nome_arquivo, a.tamanho_bytes, a.tipo_mime, a.criado_em
      from tickets.ticket_anexos a join tickets.tickets t on t.id = a.ticket_id
      where a.enviado_por_id = ${id} order by a.criado_em`;
        const notificacoes = await tx `
      select tipo, lida, criado_em from tickets.notificacoes where usuario_id = ${id} order by criado_em`;
        const emails = await tx `
      select para, assunto, status, criado_em, enviado_em from tickets.email_envios
      where usuario_id = ${id} order by criado_em`;

        return {
            gerado_em: new Date().toISOString(),
            usuario,
            chamados_abertos: chamados,
            mensagens_escritas: mensagens,
            anexos_enviados: anexos,
            notificacoes,
            emails,
            observacao: "Os arquivos anexados podem ser baixados pelo time em GET /anexos/{id}.",
        };
    });
}

/** POST /usuarios/{id}/anonimizar — troca nome, e-mail e id externo, e desativa o usuário. */
export async function anonimizarUsuario(c, id) {
    exigirPerm(c, "admin.equipe");
    return await comConta(c.contaId, async (tx) => {
        const [u] = await tx `select id, id_externo from tickets.usuarios where id = ${id} for update`;
        if (!u)
            throw naoEncontrado("Usuário não encontrado.");
        if (u.id_externo.startsWith("anonimizado-"))
            throw transicaoInvalida("Usuário já anonimizado.");

        const curto = id.slice(0, 8);
        const email = `anonimizado+${curto}@anonimizado.invalid`;
        const [r] = await tx `
      update tickets.usuarios set
        nome = ${`Usuário anonimizado ${curto}`}, email = ${email}, id_externo = ${`anonimizado-${id}`},
        ativo = false
      where id = ${id}
      returning id, nome, email, ativo`;
        await tx `update tickets.email_envios set para = ${email} where usuario_id = ${id}`;
        // Registro de quem pediu (sem dados pessoais).
        console.log("lgpd_anonimizacao", JSON.stringify({ conta: c.contaId, usuario: id, por: c.usuario?.id ?? "sistema" }));
        return {
            ...r,
            observacao: "Nome, e-mail e id externo foram trocados e o usuário foi desativado. O texto das mensagens não é alterado.",
        };
    });
}

