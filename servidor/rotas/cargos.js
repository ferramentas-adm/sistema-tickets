// Cargos fixos da conta, cargos de cada pessoa da equipe e carteira de clientes (quem atende cada empresa).
// O papel diz o que a pessoa pode ver e fazer; o cargo diz o que ela responde (contatos, chamados ou os dois).
// Só o Operador grava. Cada empresa tem no máximo uma PM (../pmDaEmpresa.js). Decisões: 0019, 0021 e 0026 (docs/decisoes).
import { podeGerirClientes } from "../../compartilhado/acesso.js";
import { invalido, naoEncontrado, semPermissao } from "../../compartilhado/http.js";
import { comConta } from "../db.js";
import { autorId, ehTime, exigir, exigirPerm } from "../permissoes.js";
import { aposMudarPms, mandarBoasVindas, pmsDasEmpresas } from "../pmDaEmpresa.js";
import { devolverChamados, devolverContatos } from "../redistribuir.js";
import { UUID } from "../util.js";

export function exigirOperador(c, mensagem) {
    if (!podeGerirClientes(c.usuario?.papel ?? null, c.sistema))
        throw semPermissao(mensagem);
}

/** Lista de ids do corpo, sem repetir. */
function listaDeIds(corpo, campo, minimo, mensagemMinimo) {
    const v = corpo[campo];
    if (!Array.isArray(v) || v.length > 100 || v.some((x) => typeof x !== "string" || !UUID.test(x)))
        throw invalido(campo, `${campo} precisa ser uma lista de ids.`);
    const ids = [...new Set(v.map((x) => x.toLowerCase()))];
    if (ids.length < minimo)
        throw invalido(campo, mensagemMinimo);
    return ids;
}

/** cargo_ids do corpo (mínimo 1), todos da conta. Cargo de outra conta é tratado como inexistente. */
export async function cargosDoCorpo(tx, corpo) {
    const ids = listaDeIds(corpo, "cargo_ids", 1, "Escolha pelo menos um cargo.");
    const cargos = await tx `select id, nome from tickets.cargos where id = any(${ids}::uuid[]) and ativo order by ordem`;
    if (cargos.length !== ids.length)
        throw invalido("cargo_ids", "Cargo não encontrado.");
    return cargos;
}

/** GET /cargos — cargos ativos da conta (todo o time). */
export async function listarCargos(c) {
    exigir(ehTime(c));
    return await comConta(c.contaId, async (tx) => ({
        dados: await tx `select id, nome, descricao, ordem, atende_contatos, atende_chamados from tickets.cargos where ativo order by ordem, nome`,
    }));
}

/**
 * PUT /equipe/:id/cargos { cargo_ids } — troca a lista de cargos da pessoa. O que estava aberto no nome dela e os cargos novos
 * não respondem mais volta para a PM do cliente (contatos) ou para a distribuição (chamados).
 */
export async function trocarCargos(c, id, corpo) {
    exigirOperador(c, "Só o Operador define os cargos da equipe.");
    const { pessoa, mensagens } = await comConta(c.contaId, async (tx) => {
        const cargos = await cargosDoCorpo(tx, corpo);
        const [u] = await tx `select id from tickets.usuarios where id = ${id} and perfil <> 'cliente' and ativo for no key update`;
        if (!u)
            throw naoEncontrado("Pessoa da equipe não encontrada.");
        const ids = cargos.map((x) => x.id);
        // Ganhar ou perder o cargo Project Manager muda a PM das empresas da carteira da pessoa.
        const empresas = await tx `select empresa_cliente_id as id from tickets.carteira_clientes where usuario_id = ${id}`;
        const antes = await pmsDasEmpresas(tx, empresas.map((e) => e.id));
        await tx `delete from tickets.usuario_cargos where usuario_id = ${id} and cargo_id <> all(${ids}::uuid[])`;
        await tx `
      insert into tickets.usuario_cargos (conta_id, usuario_id, cargo_id, atribuido_por_id)
      select ${c.contaId}, ${id}, x, ${autorId(c)} from unnest(${ids}::uuid[]) x on conflict do nothing`;
        // Ex-PM que ficou na carteira sem responder chamados volta a ser PM sem bater em quem assumiu a empresa depois dela.
        const outraPm = [...antes].filter(([, pms]) => pms.length && !pms.some((p) => p.id === id.toLowerCase())).map(([empresa]) => empresa);
        await tx `
      delete from tickets.carteira_clientes cc where cc.usuario_id = ${id} and cc.empresa_cliente_id = any(${outraPm}::uuid[])
        and not tickets.responde_chamados(${id}) and exists (select 1 from tickets.pms_da_empresa(cc.empresa_cliente_id) p where p.id = ${id})`;
        const mensagens = await aposMudarPms(tx, { contaId: c.contaId, autorId: autorId(c) }, antes);
        const [pode] = await tx `select tickets.responde_contatos(${id}) or tickets.eh_operador(${id}) as contatos, tickets.responde_chamados(${id}) as chamados`;
        if (!pode.contatos)
            await devolverContatos(tx, c.contaId, id);
        if (!pode.chamados)
            await devolverChamados(tx, c, id, "Deixou o cargo Encarregado");
        return { pessoa: { id, cargos }, mensagens };
    });
    await mandarBoasVindas(mensagens);
    return pessoa;
}

// ---------------------------------------------------------------- carteira

export async function atendentesDaEmpresa(tx, empresaId) {
    return await tx `
    select u.id, u.nome, u.email,
           coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'nome', g.nome) order by g.ordem)
             from tickets.usuario_cargos uc join tickets.cargos g on g.id = uc.cargo_id where uc.usuario_id = u.id), '[]'::jsonb) as cargos
    from tickets.carteira_clientes cc join tickets.usuarios u on u.id = cc.usuario_id
    where cc.empresa_cliente_id = ${empresaId} order by u.nome`;
}

/** Quem pode ser o responsável pelo chamado: todos com cargo de chamados, os da carteira da empresa primeiro. */
export async function quemRespondeChamados(tx, empresaId) {
    return await tx `
    select u.id, u.nome, cc.usuario_id is not null as na_carteira,
           array(select g.nome from tickets.usuario_cargos uc join tickets.cargos g on g.id = uc.cargo_id
                 where uc.usuario_id = u.id order by g.ordem) as cargos
    from tickets.usuarios u
    left join tickets.carteira_clientes cc on cc.usuario_id = u.id and cc.empresa_cliente_id = ${empresaId}
    where tickets.responde_chamados(u.id) order by na_carteira desc, u.nome`;
}

async function exigirEmpresa(tx, id) {
    const [e] = await tx `select id from tickets.empresas_clientes where id = ${id} for share`;
    if (!e)
        throw naoEncontrado("Empresa cliente não encontrada.");
}

/** GET /empresas-clientes/:id/atendentes — colaboradores da carteira, com os cargos. */
export async function listarAtendentes(c, empresaId) {
    exigirPerm(c, "clientes.ver");
    return await comConta(c.contaId, async (tx) => {
        await exigirEmpresa(tx, empresaId);
        return { dados: await atendentesDaEmpresa(tx, empresaId) };
    });
}

/** PUT /empresas-clientes/:id/atendentes { usuario_ids } — troca a carteira da empresa (lista vazia limpa). Duas PMs: 409 pm_unica. */
export async function trocarAtendentes(c, empresaId, corpo) {
    exigirOperador(c, "Só o Operador define quem atende cada empresa.");
    const ids = listaDeIds(corpo, "usuario_ids", 0);
    const { dados, mensagens } = await comConta(c.contaId, async (tx) => {
        await exigirEmpresa(tx, empresaId);
        const ok = await tx `select id from tickets.usuarios where id = any(${ids}::uuid[]) and perfil <> 'cliente' and ativo for share`;
        if (ok.length !== ids.length)
            throw invalido("usuario_ids", "Escolha só pessoas ativas da equipe.");
        const antes = await pmsDasEmpresas(tx, [empresaId]);
        await tx `delete from tickets.carteira_clientes where empresa_cliente_id = ${empresaId} and usuario_id <> all(${ids}::uuid[])`;
        await tx `
      insert into tickets.carteira_clientes (conta_id, empresa_cliente_id, usuario_id, atribuido_por_id)
      select ${c.contaId}, ${empresaId}, x, ${autorId(c)} from unnest(${ids}::uuid[]) x on conflict do nothing`;
        const mensagens = await aposMudarPms(tx, { contaId: c.contaId, autorId: autorId(c) }, antes);
        return { dados: await atendentesDaEmpresa(tx, empresaId), mensagens };
    });
    await mandarBoasVindas(mensagens);
    return { dados };
}
