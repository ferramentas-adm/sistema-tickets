// LGPD (escopo, seção 12): exportar e anonimizar os dados de um usuário a pedido da conta.
// Só o Operador ou o token da conta. Chamados e mensagens não são apagados (histórico do atendimento);
// a anonimização troca nome, e-mail e id externo e desativa o usuário.
import { naoEncontrado, transicaoInvalida } from "../../compartilhado/http.js";
import { comConta } from "../db.js";
import { exigirPerm, protegerOperador } from "../permissoes.js";
import { mandarBoasVindas } from "../pmDaEmpresa.js";
import { tirarDaEquipe } from "../redistribuir.js";

/** GET /usuarios/{id}/exportacao — tudo o que o sistema guarda sobre o usuário. */
export async function exportarUsuario(c, id) {
    exigirPerm(c, "admin.equipe");
    return await comConta(c.contaId, async (tx) => {
        const [usuario] = await tx `
      select u.id, u.id_externo, u.nome, u.email, u.perfil, u.ativo, u.ultimo_acesso_em, u.criado_em,
             u.telefone, u.cargo_na_empresa, e.nome as empresa_cliente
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
        // Meus documentos: só os metadados (o documento pertence à empresa cliente, não à pessoa).
        const documentos = await tx `
      select d.id, d.nome, p.nome as pasta, e.nome as empresa_cliente, d.tamanho_bytes, d.tipo_mime, d.origem,
             d.criado_em, d.lixeira_em
      from tickets.documentos d
      join tickets.pastas_documentos p on p.id = d.pasta_id
      join tickets.empresas_clientes e on e.id = d.empresa_cliente_id
      where d.enviado_por_id = ${id} order by d.criado_em`;
        const contatos = await tx `
      select k.id, k.numero, a.nome as assunto, k.origem, k.status, k.criado_em, k.resolvido_em
      from tickets.contatos k join tickets.assuntos_contato a on a.id = k.assunto_id
      where k.cliente_id = ${id} or k.criado_por_id = ${id} order by k.criado_em`;
        const contatoMensagens = await tx `
      select t.id, k.numero as contato, t.corpo, t.criado_em
      from tickets.contato_tramites t join tickets.contatos k on k.id = t.contato_id
      where t.autor_id = ${id} and t.tipo = 'mensagem' order by t.seq`;
        const contatoAnexos = await tx `
      select x.id, k.numero as contato, x.nome_arquivo, x.tamanho_bytes, x.tipo_mime, x.criado_em
      from tickets.contato_anexos x join tickets.contatos k on k.id = x.contato_id
      where x.enviado_por_id = ${id} order by x.criado_em`;
        const notificacoes = await tx `
      select tipo, lida, criado_em from tickets.notificacoes where usuario_id = ${id} order by criado_em`;
        const emails = await tx `
      select para, assunto, status, criado_em, enviado_em from tickets.email_envios
      where usuario_id = ${id} order by criado_em`;
        const emailsRecebidos = await tx `
      select de, assunto, status, recebido_em from tickets.emails_recebidos
      where de = lower(${usuario.email}) order by recebido_em`;

        return {
            gerado_em: new Date().toISOString(),
            usuario,
            chamados_abertos: chamados,
            mensagens_escritas: mensagens,
            anexos_enviados: anexos,
            documentos_enviados: documentos.map((d) => ({ ...d, tamanho_bytes: Number(d.tamanho_bytes) })),
            contatos_abertos: contatos,
            contato_mensagens: contatoMensagens,
            contato_anexos: contatoAnexos,
            notificacoes,
            emails,
            emails_recebidos: emailsRecebidos,
            observacao: "Os arquivos anexados podem ser baixados pelo time em GET /anexos/{id} e, os de Contatos, em GET /contatos/{id}/anexos/{anexo_id}. Os documentos enviados pertencem à empresa cliente: o arquivo sai por GET /documentos/{id}/link e o pedido de exclusão é atendido pelo Operador com \"apagar de vez\".",
        };
    });
}

/** POST /usuarios/{id}/anonimizar — troca nome, e-mail e id externo, e desativa o usuário. */
export async function anonimizarUsuario(c, id) {
    exigirPerm(c, "admin.equipe");
    const { mensagens, ...corpo } = await comConta(c.contaId, async (tx) => {
        const [u] = await tx `select id, id_externo, email from tickets.usuarios where id = ${id} for update`;
        if (!u)
            throw naoEncontrado("Usuário não encontrado.");
        if (u.id_externo.startsWith("anonimizado-"))
            throw transicaoInvalida("Usuário já anonimizado.");
        await protegerOperador(tx, { id });

        const curto = id.slice(0, 8);
        const email = `anonimizado+${curto}@anonimizado.invalid`;
        const { resultado: [r], mensagens } = await tirarDaEquipe(tx, c, id, () => tx `
      update tickets.usuarios set
        nome = ${`Usuário anonimizado ${curto}`}, email = ${email}, id_externo = ${`anonimizado-${id}`},
        ativo = false, telefone = null, cargo_na_empresa = null
      where id = ${id}
      returning id, nome, email, ativo`);
        // O contato da empresa cliente pode ser esta pessoa.
        await tx `update tickets.empresas_clientes set responsavel_nome = null, responsavel_email = null, responsavel_telefone = null
      where lower(responsavel_email) = lower(${u.email})`;
        await tx `update tickets.email_envios set para = ${email} where usuario_id = ${id}`;
        await tx `update tickets.emails_recebidos set de = ${email} where de = lower(${u.email})`;
        await tx `update tickets.tickets set email_origem = ${email} where email_origem = lower(${u.email})`;
        // Registro de quem pediu (sem dados pessoais).
        console.log("lgpd_anonimizacao", JSON.stringify({ conta: c.contaId, usuario: id, por: c.usuario?.id ?? "sistema" }));
        return {
            ...r, mensagens,
            observacao: "Nome, e-mail e id externo foram trocados e o usuário foi desativado. O texto das mensagens não é alterado.",
        };
    });
    await mandarBoasVindas(mensagens);
    return corpo;
}

