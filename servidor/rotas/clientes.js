// Aba Clientes (decisão 0026): a tabela que coordena tudo, a ficha, as informações do time, o checklist e a PM.
// O SQL só carrega; cadastro, situação, filtros e ordem são contas puras de compartilhado/clientes.js, as mesmas da
// demonstração (web/src/demo/rotasClientes.js). Nada daqui sai para o perfil cliente.
import { podeGerirClientes } from "../../compartilhado/acesso.js";
import {
    ABAS_CLIENTES, cadastroDe, CANAIS_CONTATO, CARGO_PM, checklistDe, filtrarClientes, FUNCOES_CONTRATADAS, INDICADORES_CLIENTES, indicadoresDe,
    ITENS_MANUAIS, linhaDoCliente, linhaDoConvite, ORDENS_CLIENTES, ordenarClientes, PRODUTOS_CLIENTE, SITUACOES_CLIENTE, textoDoEvento,
} from "../../compartilhado/clientes.js";
import { acessoDocumentos } from "../../compartilhado/documentos.js";
import { invalido, naoEncontrado } from "../../compartilhado/http.js";
import { comConta } from "../db.js";
import { autorId, ehTime, exigir, exigirPerm, filtroVisibilidade } from "../permissoes.js";
import { aposMudarPms, mandarBoasVindas, pmsDasEmpresas } from "../pmDaEmpresa.js";
import { paginacao, texto, umDe, UUID, uuid } from "../util.js";
import { exigirOperador } from "./cargos.js";
import { CAMPOS_FICHA, saidaFicha, telefoneDoCorpo } from "./cnpj.js";

const MAX_LINHA_DO_TEMPO = 60;
const ehOperador = (c) => podeGerirClientes(c.usuario?.papel ?? null, c.sistema);

function exigirTimeComClientes(c) {
    exigir(ehTime(c), "Só para o time.");
    exigirPerm(c, "clientes.ver");
}

// ---------------------------------------------------------------- carga

/** Empresas com tudo o que a tabela e a ficha calculam. Sem `empresaId`, a conta inteira. */
async function carregarEmpresas(tx, c, empresaId = null) {
    return await tx `
    select e.*,
      (select jsonb_build_object('id', p.id, 'nome', p.nome) from tickets.pms_da_empresa(e.id) p order by p.ordem limit 1) as pm,
      coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'nome', u.nome) order by u.nome)
        from tickets.carteira_clientes cc join tickets.usuarios u on u.id = cc.usuario_id
        where cc.empresa_cliente_id = e.id and tickets.responde_chamados(u.id)), '[]'::jsonb) as encarregados,
      exists (select 1 from tickets.carteira_clientes cc where cc.empresa_cliente_id = e.id and cc.usuario_id = ${autorId(c)}::uuid) as na_minha_carteira,
      coalesce(cl.qtd, 0) as pessoas_com_acesso, cl.nome as primeiro_cliente_nome, cl.email as primeiro_cliente_email,
      ${ehOperador(c) ? tx`coalesce(cv.qtd, 0)` : tx`0`} as convites_pendentes, coalesce(tk.abertos, 0) as chamados_abertos, coalesce(tk.vencidos, 0) as sla_vencidos,
      coalesce(ct.abertos, 0) as contatos_abertos, greatest(mt.ultima, mc.ultima) as ultimo_contato_em
    from tickets.empresas_clientes e
    left join (
      select empresa_cliente_id, count(*)::int as qtd, (array_agg(nome order by criado_em, nome))[1] as nome, (array_agg(email order by criado_em, nome))[1] as email
      from tickets.usuarios where perfil = 'cliente' and ativo group by 1) cl on cl.empresa_cliente_id = e.id
    left join (
      select empresa_cliente_id, count(*)::int as qtd from tickets.convites_equipe
      where tipo = 'cliente' and aceito_em is null and revogado_em is null and expira_em > now() group by 1) cv on cv.empresa_cliente_id = e.id
    left join (
      select empresa_cliente_id, count(*) filter (where status <> 'fechado')::int as abertos,
             count(*) filter (where status in ('novo', 'em_atendimento') and sla_vencido)::int as vencidos
      from tickets.tickets group by 1) tk on tk.empresa_cliente_id = e.id
    left join (
      select empresa_cliente_id, count(*) filter (where status <> 'resolvido')::int as abertos from tickets.contatos group by 1) ct on ct.empresa_cliente_id = e.id
    left join (
      select t.empresa_cliente_id, max(m.criado_em) as ultima from tickets.ticket_mensagens m
      join tickets.tickets t on t.id = m.ticket_id join tickets.usuarios u on u.id = m.autor_id
      where m.tipo = 'publica' and u.perfil <> 'cliente' group by 1) mt on mt.empresa_cliente_id = e.id
    left join (
      select k.empresa_cliente_id, max(t.criado_em) as ultima from tickets.contato_tramites t
      join tickets.contatos k on k.id = t.contato_id
      where t.tipo = 'mensagem' and t.lado = 'time' group by 1) mc on mc.empresa_cliente_id = e.id
    ${empresaId ? tx `where e.id = ${empresaId}` : tx ``}`;
}

async function carregarEmpresa(tx, c, id) {
    const [e] = await carregarEmpresas(tx, c, id);
    if (!e)
        throw naoEncontrado("Empresa cliente não encontrada.");
    return e;
}

/** Quem pode ser PM: pessoas ativas do time com o cargo. */
const listarPms = (tx) => tx `
    select u.id, u.nome from tickets.usuarios u
    where u.ativo and u.perfil <> 'cliente' and exists (select 1 from tickets.usuario_cargos uc join tickets.cargos g on g.id = uc.cargo_id
      where uc.usuario_id = u.id and g.ativo and g.nome = ${CARGO_PM}) order by u.nome`;

// ---------------------------------------------------------------- tabela

/**
 * GET /empresas-clientes/painel — a tabela da aba Clientes, com os indicadores da conta inteira.
 * ve_documentos: se quem pede pode abrir as pastas daquele cliente ("Ver pastas").
 * Filtros: aba, indicador, busca, pm_id (id ou "sem"), produto, situacao; ordenar; pagina e por_pagina.
 */
export async function painelClientes(c, url) {
    exigirTimeComClientes(c);
    const p = Object.fromEntries([...url.searchParams].filter(([, v]) => v !== ""));
    const filtros = {
        aba: umDe(p, "aba", ABAS_CLIENTES), indicador: umDe(p, "indicador", INDICADORES_CLIENTES), busca: texto(p, "busca", { max: 200 }),
        produto: umDe(p, "produto", Object.keys(PRODUTOS_CLIENTE)), situacao: umDe(p, "situacao", SITUACOES_CLIENTE), pm_id: p.pm_id,
    };
    if (p.pm_id && p.pm_id !== "sem" && !UUID.test(p.pm_id))
        throw invalido("pm_id", "pm_id precisa ser um id válido ou \"sem\".");
    const ordem = umDe(p, "ordenar", ORDENS_CLIENTES) ?? "aceite";
    const { pagina, porPagina, offset } = paginacao(url);
    return await comConta(c.contaId, async (tx) => {
        const agora = Date.now();
        // Convite é assunto só do Operador: para o Colaborador, o cliente aparece quando aceita.
        const convites = !ehOperador(c) ? [] : await tx `
      select id, nome, email, criado_em, expira_em, email_devolvido_motivo from tickets.convites_equipe
      where tipo = 'cliente' and empresa_cliente_id is null and aceito_em is null and revogado_em is null and expira_em > now()`;
        const linhas = [...(await carregarEmpresas(tx, c)).map((e) => ({ ...linhaDoCliente(e, agora), ve_documentos: acessoDocumentos(c, e).ver })), ...convites.map(linhaDoConvite)];
        const filtradas = ordenarClientes(filtrarClientes(linhas, filtros, agora), ordem);
        return {
            dados: filtradas.slice(offset, offset + porPagina), total: filtradas.length, convites: filtradas.filter((l) => l.tipo === "convite").length, pagina, por_pagina: porPagina,
            indicadores: indicadoresDe(linhas, agora), pms: await listarPms(tx), pode_definir_pm: ehOperador(c),
        };
    });
}

// ---------------------------------------------------------------- ficha

/** Coluna date: o postgres.js devolve meia-noite UTC; a tela espera AAAA-MM-DD. */
const dia = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d ?? null);

const informacoesDe = (e) => ({
    produto: e.produto, funcao_contratada: e.funcao_contratada, contrato_inicio_em: dia(e.contrato_inicio_em), contrato_renovacao_em: dia(e.contrato_renovacao_em),
    whatsapp_comercial: e.whatsapp_comercial, link_grupo_projeto: e.link_grupo_projeto, canal_preferido: e.canal_preferido, horario_preferido: e.horario_preferido,
    cadencia_contato_dias: e.cadencia_contato_dias, proxima_reuniao_em: e.proxima_reuniao_em, anotacoes_internas: e.anotacoes_internas,
});
const CAMPOS_DA_RECEITA = CAMPOS_FICHA.split(",").map((x) => x.trim());

/** Tudo o que aconteceu com a empresa, do mais novo para o mais velho. Chamados seguem a visibilidade de quem pede. */
async function linhaDoTempo(tx, c, empresaId) {
    const aceites = await tx `
    select v.aceito_em as em, coalesce(u.nome, v.nome, v.email) as pessoa from tickets.convites_equipe v left join tickets.usuarios u on u.id = v.aceito_por_id
    where v.empresa_cliente_id = ${empresaId} and v.aceito_em is not null order by v.aceito_em desc limit ${MAX_LINHA_DO_TEMPO}`;
    const eventos = await tx `
    select ev.tipo, ev.criado_em as em, a.nome as autor, de.nome as de, pa.nome as para, ev.item, ev.feito
    from tickets.empresas_eventos ev
    left join tickets.usuarios a on a.id = ev.autor_id left join tickets.usuarios de on de.id = ev.de_id left join tickets.usuarios pa on pa.id = ev.para_id
    where ev.empresa_cliente_id = ${empresaId} order by ev.criado_em desc limit ${MAX_LINHA_DO_TEMPO}`;
    const chamados = await tx `
    select t.id, t.numero, t.assunto, t.criado_em, case when t.status = 'fechado' then coalesce(t.fechado_em, t.resolvido_em) end as encerrado_em
    from tickets.tickets t where t.empresa_cliente_id = ${empresaId} ${filtroVisibilidade(tx, c)} order by t.atualizado_em desc limit ${MAX_LINHA_DO_TEMPO}`;
    const contatos = await tx `
    select k.id, k.numero, a.nome as assunto, k.criado_em, case when k.status = 'resolvido' then k.resolvido_em end as encerrado_em
    from tickets.contatos k join tickets.assuntos_contato a on a.id = k.assunto_id
    where k.empresa_cliente_id = ${empresaId} order by k.atualizado_em desc limit ${MAX_LINHA_DO_TEMPO}`;
    const doItem = (nome, x) => [
        { tipo: `${nome}_aberto`, em: x.criado_em, numero: x.numero, assunto: x.assunto, [`${nome}_id`]: x.id },
        ...(x.encerrado_em ? [{ tipo: `${nome}_encerrado`, em: x.encerrado_em, numero: x.numero, assunto: x.assunto, [`${nome}_id`]: x.id }] : []),
    ];
    return [
        ...aceites.map((a) => ({ tipo: "aceite", ...a })), ...eventos,
        ...chamados.flatMap((t) => doItem("chamado", t)), ...contatos.flatMap((k) => doItem("contato", k)),
    ].sort((a, b) => b.em - a.em).slice(0, MAX_LINHA_DO_TEMPO)
        .map((ev) => ({ tipo: ev.tipo, em: ev.em, texto: textoDoEvento(ev), chamado_id: ev.chamado_id ?? null, contato_id: ev.contato_id ?? null }));
}

const checklistDaEmpresa = async (tx, e) => checklistDe(e, await tx `
    select k.item, k.feito_em, u.nome as feito_por from tickets.empresas_checklist k left join tickets.usuarios u on u.id = k.feito_por_id
    where k.empresa_cliente_id = ${e.id}`);

async function montarFicha(tx, c, e) {
    const pessoas = await tx `
    select id, nome, email, telefone, cargo_na_empresa, ativo, criado_em, ultimo_acesso_em from tickets.usuarios
    where empresa_cliente_id = ${e.id} and perfil = 'cliente' order by ativo desc, criado_em, nome`;
    // Convite é assunto só do Operador, como na tabela da aba.
    const convites = ehOperador(c) ? await tx `
    select id, nome, email, criado_em, expira_em, email_devolvido_motivo from tickets.convites_equipe
    where empresa_cliente_id = ${e.id} and tipo = 'cliente' and aceito_em is null and revogado_em is null and expira_em > now() order by criado_em desc` : [];
    return {
        cliente: linhaDoCliente(e), cadastro: cadastroDe(e),
        empresa: { id: e.id, nome: e.nome, cnpj_origem: e.cnpj_origem, ...saidaFicha(Object.fromEntries(CAMPOS_DA_RECEITA.map((k) => [k, e[k]]))) },
        informacoes: informacoesDe(e), checklist: await checklistDaEmpresa(tx, e), linha_do_tempo: await linhaDoTempo(tx, c, e.id), pessoas, convites,
        pode_editar: podeEditar(c, e), pode_definir_pm: ehOperador(c), pms: ehOperador(c) ? await listarPms(tx) : [],
    };
}

/** GET /empresas-clientes/:id/ficha — a gaveta da aba Clientes. O Operador que abre tira a etiqueta "Novo". */
export async function fichaCliente(c, id) {
    exigirTimeComClientes(c);
    return await comConta(c.contaId, async (tx) => {
        const e = await carregarEmpresa(tx, c, id);
        const ficha = await montarFicha(tx, c, e);
        if (c.usuario && ehOperador(c) && e.convite_aceito_em && !e.ficha_vista_em)
            await tx `update tickets.empresas_clientes set ficha_vista_em = now() where id = ${id}`;
        return ficha;
    });
}

// ---------------------------------------------------------------- informações do time

/** Edita a empresa: o Operador e a PM dela. */
const podeEditar = (c, e) => ehOperador(c) || (!!e.pm && e.pm.id === c.usuario?.id);

async function empresaParaEditar(tx, c, id) {
    await tx `select 1 from tickets.empresas_clientes where id = ${id} for update`;
    const e = await carregarEmpresa(tx, c, id);
    exigir(podeEditar(c, e), "Só o Operador e a PM desta empresa mudam estas informações.");
    return e;
}

function diaDoCorpo(corpo, campo) {
    const v = texto(corpo, campo) ?? null;
    if (v && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v))
        throw invalido(campo, "Data inválida. Use AAAA-MM-DD.");
    return v;
}
function momentoDoCorpo(corpo, campo) {
    const v = texto(corpo, campo) ?? null;
    if (v && Number.isNaN(Date.parse(v)))
        throw invalido(campo, "Data e hora inválidas.");
    return v && new Date(v);
}
function linkDoCorpo(corpo, campo) {
    const v = texto(corpo, campo, { max: 500 }) ?? null;
    if (v && !/^https?:\/\/\S+$/i.test(v))
        throw invalido(campo, "Informe o endereço completo, começando com https://.");
    return v;
}
function cadenciaDoCorpo(corpo, campo) {
    const v = corpo[campo];
    if (!Number.isInteger(v) || v < 1 || v > 90)
        throw invalido(campo, "A cadência vai de 1 a 90 dias.");
    return v;
}
const opcao = (lista) => (corpo, campo) => (corpo[campo] === "" ? null : umDe(corpo, campo, Object.keys(lista)) ?? null);
const livre = (max) => (corpo, campo) => texto(corpo, campo, { max }) ?? null;

const INFORMACOES = {
    produto: opcao(PRODUTOS_CLIENTE), funcao_contratada: opcao(FUNCOES_CONTRATADAS), contrato_inicio_em: diaDoCorpo, contrato_renovacao_em: diaDoCorpo,
    whatsapp_comercial: (corpo, campo) => telefoneDoCorpo({ [campo]: corpo[campo] || null }, campo), link_grupo_projeto: linkDoCorpo,
    canal_preferido: opcao(CANAIS_CONTATO), horario_preferido: livre(120), cadencia_contato_dias: cadenciaDoCorpo,
    proxima_reuniao_em: momentoDoCorpo, anotacoes_internas: livre(5000),
};

/** PATCH /empresas-clientes/:id/informacoes — só os campos enviados; null ou vazio apaga. A PM muda em PUT .../pm. */
export async function editarInformacoes(c, id, corpo) {
    exigirTimeComClientes(c);
    const mudancas = Object.fromEntries(Object.entries(INFORMACOES).filter(([campo]) => corpo[campo] !== undefined).map(([campo, ler]) => [campo, ler(corpo, campo)]));
    if (!Object.keys(mudancas).length)
        throw invalido("corpo", "Nada para alterar.");
    return await comConta(c.contaId, async (tx) => {
        const atual = informacoesDe(await empresaParaEditar(tx, c, id));
        const { contrato_inicio_em: inicio, contrato_renovacao_em: renovacao } = { ...atual, ...mudancas };
        if (inicio && renovacao && renovacao < inicio)
            throw invalido("contrato_renovacao_em", "A renovação não pode ser antes do início do contrato.");
        await tx `update tickets.empresas_clientes set ${tx(mudancas)} where id = ${id}`;
        return await montarFicha(tx, c, await carregarEmpresa(tx, c, id));
    });
}

/** PUT /empresas-clientes/:id/checklist { item, feito } — só os itens que a pessoa marca; os outros o sistema calcula. */
export async function marcarChecklist(c, id, corpo) {
    exigirTimeComClientes(c);
    const item = umDe(corpo, "item", ITENS_MANUAIS, true);
    if (typeof corpo.feito !== "boolean")
        throw invalido("feito", "feito precisa ser true ou false.");
    return await comConta(c.contaId, async (tx) => {
        await empresaParaEditar(tx, c, id);
        const mudou = corpo.feito
            ? await tx `
        insert into tickets.empresas_checklist (conta_id, empresa_cliente_id, item, feito_por_id) values (${c.contaId}, ${id}, ${item}, ${autorId(c)})
        on conflict do nothing returning item`
            : await tx `delete from tickets.empresas_checklist where empresa_cliente_id = ${id} and item = ${item} returning item`;
        if (mudou.length)
            await tx `
        insert into tickets.empresas_eventos (conta_id, empresa_cliente_id, tipo, autor_id, item, feito)
        values (${c.contaId}, ${id}, 'checklist', ${autorId(c)}, ${item}, ${corpo.feito})`;
        return await montarFicha(tx, c, await carregarEmpresa(tx, c, id));
    });
}

// ---------------------------------------------------------------- PM

/** PUT /empresas-clientes/:id/pm { usuario_id | null } — troca só a PM; o resto da carteira continua. */
export async function definirPm(c, id, corpo) {
    exigirOperador(c, "Só o Operador define a PM do cliente.");
    const pmId = uuid(corpo, "usuario_id", true);
    const { linha, mensagens } = await comConta(c.contaId, async (tx) => {
        const [e] = await tx `select id from tickets.empresas_clientes where id = ${id} for update`;
        if (!e)
            throw naoEncontrado("Empresa cliente não encontrada.");
        if (pmId && !(await listarPms(tx)).some((p) => p.id === pmId.toLowerCase()))
            throw invalido("usuario_id", "Escolha alguém ativo da equipe com o cargo Project Manager.");
        const antes = await pmsDasEmpresas(tx, [id]);
        const saem = antes.get(id).map((p) => p.id).filter((x) => x !== pmId?.toLowerCase());
        await tx `delete from tickets.carteira_clientes where empresa_cliente_id = ${id} and usuario_id = any(${saem}::uuid[])`;
        if (pmId)
            await tx `
        insert into tickets.carteira_clientes (conta_id, empresa_cliente_id, usuario_id, atribuido_por_id)
        values (${c.contaId}, ${id}, ${pmId}, ${autorId(c)}) on conflict do nothing`;
        const mensagens = await aposMudarPms(tx, { contaId: c.contaId, autorId: autorId(c) }, antes);
        return { linha: linhaDoCliente(await carregarEmpresa(tx, c, id)), mensagens };
    });
    await mandarBoasVindas(mensagens);
    return linha;
}
