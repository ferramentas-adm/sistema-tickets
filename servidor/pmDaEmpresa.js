// A PM de cada empresa cliente: vem da carteira mais o cargo Project Manager (tickets.pms_da_empresa), no máximo uma por
// empresa. Quem muda a carteira ou os cargos passa por aqui, para o histórico e a mensagem de boas-vindas saírem sempre.
import { NOTIF_BOAS_VINDAS, textoBoasVindas } from "../compartilhado/clientes.js";
import { boasVindasDaPm } from "../compartilhado/emailConvite.js";
import { ErroApi } from "../compartilhado/http.js";
import { devolverContatos } from "./redistribuir.js";
import { enviarAgora } from "./rotas/emails.js";
import { urlTelas } from "./supabaseAuth.js";

/** Map empresa_id → PMs ([{ id, nome }]), na ordem da carteira. */
export async function pmsDasEmpresas(tx, empresaIds) {
    const linhas = await tx `
    select e.id as empresa_id, p.id, p.nome from unnest(${empresaIds}::uuid[]) e(id)
    cross join lateral tickets.pms_da_empresa(e.id) p order by p.ordem`;
    const mapa = new Map(empresaIds.map((id) => [id, []]));
    for (const { empresa_id, id, nome } of linhas)
        mapa.get(empresa_id).push({ id, nome });
    return mapa;
}

/**
 * Compara as PMs de antes com as de agora, na mesma transação: recusa a segunda PM, passa os contatos abertos de quem saiu
 * para a PM nova, grava a troca no histórico e prepara as boas-vindas. Devolve as mensagens para mandarBoasVindas, depois da transação.
 */
export async function aposMudarPms(tx, { contaId, autorId }, antes) {
    const depois = await pmsDasEmpresas(tx, [...antes.keys()]);
    const mensagens = [];
    for (const [empresaId, pms] of depois) {
        const anteriores = antes.get(empresaId);
        // Carteira antiga com duas PMs pode diminuir aos poucos; receber outra, não.
        if (pms.length > 1 && pms.some((p) => !anteriores.some((a) => a.id === p.id))) {
            const [e] = await tx `select nome from tickets.empresas_clientes where id = ${empresaId}`;
            throw new ErroApi(409, "pm_unica", `${e.nome} só pode ter uma PM. Troque a PM na aba Clientes.`);
        }
        for (const p of anteriores.filter((a) => !pms.some((b) => b.id === a.id)))
            await devolverContatos(tx, contaId, p.id, empresaId);
        const de = anteriores[0]?.id ?? null, para = pms[0]?.id ?? null;
        if (de === para)
            continue;
        await tx `
      insert into tickets.empresas_eventos (conta_id, empresa_cliente_id, tipo, autor_id, de_id, para_id)
      values (${contaId}, ${empresaId}, 'pm', ${autorId}, ${de}, ${para})`;
        const m = para && await prepararBoasVindas(tx, contaId, empresaId);
        if (m)
            mensagens.push(m);
    }
    return mensagens;
}

/**
 * Boas-vindas "Sua PM é ...", uma vez por empresa: quando já há PM e alguém do cliente com acesso. Grava o aviso no sino
 * e devolve o que vai por e-mail, ou null.
 */
export async function prepararBoasVindas(tx, contaId, empresaId) {
    const [pm] = await tx `select nome from tickets.pms_da_empresa(${empresaId}) order by ordem limit 1`;
    if (!pm)
        return null;
    const [e] = await tx `
    update tickets.empresas_clientes e set boas_vindas_enviadas_em = now()
    where e.id = ${empresaId} and e.ativa and e.boas_vindas_enviadas_em is null
      and exists (select 1 from tickets.usuarios u where u.empresa_cliente_id = e.id and u.perfil = 'cliente' and u.ativo)
    returning e.canal_preferido`;
    if (!e)
        return null;
    const frase = textoBoasVindas(pm.nome, e.canal_preferido);
    const pessoas = await tx `
    insert into tickets.notificacoes (conta_id, usuario_id, tipo, empresa_cliente_id, texto)
    select ${contaId}, u.id, ${NOTIF_BOAS_VINDAS}, ${empresaId}, ${frase}
    from tickets.usuarios u where u.empresa_cliente_id = ${empresaId} and u.perfil = 'cliente' and u.ativo
    returning usuario_id`;
    const destinos = await tx `select nome, email from tickets.usuarios where id = any(${pessoas.map((p) => p.usuario_id)}::uuid[]) and email is not null`;
    const [conta] = await tx `select nome from tickets.contas where id = ${contaId}`;
    return { frase, conta: conta.nome, destinos };
}

/** Manda os e-mails depois da transação: e-mail fora do ar não desfaz a troca de PM. */
export async function mandarBoasVindas(mensagens) {
    await Promise.all(mensagens.filter(Boolean).flatMap((m) => m.destinos.map((d) => enviarAgora({
        para: d.email, remetente_nome: m.conta, ...boasVindasDaPm({ nome: d.nome, empresa: m.conta, frase: m.frase, link: urlTelas() }),
    }))));
}
