// Quando alguém deixa de poder atender (perde o cargo, a PM da empresa, o papel de Operador ou o acesso), o que está
// aberto no nome da pessoa volta para quem pode: o contato vai para a PM do cliente e o chamado passa pela distribuição.
// Quem muda cargo, carteira, papel ou acesso chama estas funções na mesma transação.
import { distribuirTicket, lerConfig } from "./distribuicao.js";
import { evento, notificarFila } from "./eventos.js";
import { autorId } from "./permissoes.js";
import { aposMudarPms, pmsDasEmpresas } from "./pmDaEmpresa.js";

/** Contatos que continuam abertos e sem responsável: o Operador é avisado, uma vez por contato. */
async function avisarSemPm(tx, contatoIds) {
    await tx `
    insert into tickets.notificacoes (conta_id, usuario_id, contato_id, tipo)
    select k.conta_id, u.id, k.id, 'contato_sem_pm' from tickets.contatos k join tickets.usuarios u on u.conta_id = k.conta_id
    where k.id = any(${contatoIds}::uuid[]) and k.responsavel_id is null and k.status <> 'resolvido' and tickets.eh_operador(u.id)
      and not exists (select 1 from tickets.notificacoes n where n.usuario_id = u.id and n.contato_id = k.id and n.tipo = 'contato_sem_pm' and not n.lida)`;
}

/** Devolve os contatos abertos da pessoa (de uma empresa só ou de todas) para a PM de cada cliente. */
export async function devolverContatos(tx, contaId, pessoaId, empresaId = null) {
    // Mesma trava da entrega, antes das linhas: na ordem contrária, duas transações poderiam se esperar.
    await tx `select pg_advisory_xact_lock(hashtext(${`contatos:${contaId}`}))`;
    const soltos = await tx `
    update tickets.contatos set responsavel_id = null
    where responsavel_id = ${pessoaId} and status <> 'resolvido' ${empresaId ? tx `and empresa_cliente_id = ${empresaId}` : tx ``} returning id`;
    if (!soltos.length)
        return;
    await tx `select tickets.entregar_contatos(${contaId})`;
    await avisarSemPm(tx, soltos.map((k) => k.id));
}

/** Devolve os chamados abertos da pessoa à distribuição; sem ninguém para receber, a fila é avisada. Devolve quantos. */
export async function devolverChamados(tx, c, pessoaId, motivo) {
    const abertos = await tx `
    select * from tickets.tickets where responsavel_id = ${pessoaId} and status in ('novo', 'em_atendimento', 'aguardando_cliente')
    order by sla_vence_em nulls last, criado_em for update`;
    const cfg = abertos.length ? await lerConfig(tx, c.contaId) : null;
    for (const t of abertos) {
        await tx `update tickets.tickets set responsavel_id = null where id = ${t.id}`;
        await evento(tx, c, t, "responsavel", pessoaId, null, { motivo });
        t.responsavel_id = null;
        if (!(await distribuirTicket(tx, t, "saida", cfg)))
            await notificarFila(tx, t, t.fila_id, "chamado_aberto");
    }
    return abertos.length;
}

/**
 * Tira a pessoa da equipe: `mudar` é o que a desativa ou a transforma em cliente. O banco já limpa os cargos, a carteira e os
 * contatos (gatilho limpar_cargos_e_carteira); aqui ficam o histórico de PM, os chamados e o aviso ao Operador.
 * `mensagens` vai para mandarBoasVindas, depois da transação.
 */
export async function tirarDaEquipe(tx, c, pessoaId, mudar) {
    const empresas = await tx `select empresa_cliente_id as id from tickets.carteira_clientes where usuario_id = ${pessoaId}`;
    const antes = await pmsDasEmpresas(tx, empresas.map((e) => e.id));
    const contatos = await tx `select id from tickets.contatos where responsavel_id = ${pessoaId} and status <> 'resolvido'`;
    const resultado = await mudar();
    const mensagens = await aposMudarPms(tx, { contaId: c.contaId, autorId: autorId(c) }, antes);
    await avisarSemPm(tx, contatos.map((k) => k.id));
    const chamados = await devolverChamados(tx, c, pessoaId, "Saiu da equipe");
    const depois = await pmsDasEmpresas(tx, [...antes.keys()]);
    const orfas = [...antes].filter(([id, pms]) => pms.length && !depois.get(id).length).map(([id]) => id);
    const semPm = await tx `select id, nome from tickets.empresas_clientes where id = any(${orfas}::uuid[]) and ativa order by nome`;
    return { resultado, mensagens, chamados, semPm };
}
