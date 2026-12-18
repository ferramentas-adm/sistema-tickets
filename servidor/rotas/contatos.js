// Contatos: a conversa do dia a dia entre o cliente e o time (docs/designs/contatos-atendimento.md).
// Cada mensagem é gravada no envio e nunca muda; encerrar só muda a situação, e a conversa inteira continua no banco.
// A PM do cliente e o Operador respondem, transferem e abrem contato; transferir é o que libera a resposta de outra
// pessoa. O banco entrega o contato na PM (tickets.entregar_contatos) e confere as regras de novo nos gatilhos.
// A demonstração tem as mesmas rotas em memória (web/src/demo/rotasContatos.js): ao mudar uma, confira a outra.
// Na API as mensagens se chamam "tramites"; nas telas, "mensagens".
import { podeGerirClientes } from "../../compartilhado/acesso.js";
import { extensaoDe, MAX_ANEXOS_CONTATO, recusaDoAnexo, TIPO_MIME_CONTATO } from "../../compartilhado/anexosContato.js";
import { conteudoConfere } from "../../compartilhado/arquivos.js";
import { MIN_BRIEFING, motivoDoBloqueio, PRIORIDADES_CONTATO, SO_A_PM, textoDoAviso } from "../../compartilhado/contatos.js";
import { ErroApi, invalido, naoEncontrado, semPermissao, transicaoInvalida } from "../../compartilhado/http.js";
import { AVISO_SEGREDO, mascararSegredos } from "../../compartilhado/mascarar.js";
import { comConta } from "../db.js";
import { autorId, ehCliente, ehTime, exigir } from "../permissoes.js";
import { urlTelas } from "../supabaseAuth.js";
import { lerJson, paginacao, texto, umDe, UUID, uuid } from "../util.js";
import { apagarObjetos, limiteDaConta, linkAssinado, storage, subirObjeto } from "./anexos.js";
import { exigirOperador } from "./cargos.js";
import { enviarAgora } from "./emails.js";

const BUCKET = "contatos-anexos";
const MAX_MENSAGEM = 20000;

const ehOperador = (c) => podeGerirClientes(c.usuario?.papel ?? null, c.sistema);
const respondeContatos = (c) => c.sistema || !!c.usuario?.atendeContatos;
const exigirTime = (c) => exigir(ehTime(c), "Só para o time.");

// ---------------------------------------------------------------- leitura

/** Linha completa (alias "k"). `cuida`: quem pede é a PM do cliente ou o Operador. */
const COLUNAS = (tx, c) => tx `
    k.id, k.numero, k.origem, k.status, k.criado_em, k.resolvido_em,
    jsonb_build_object('id', a.id, 'nome', a.nome, 'prioridade', a.prioridade, 'ordem', a.ordem) as assunto,
    jsonb_build_object('id', cl.id, 'nome', cl.nome, 'email', cl.email, 'empresa', e.nome) as cliente,
    case when r.id is not null then jsonb_build_object('id', r.id, 'nome', r.nome) end as responsavel,
    coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome) order by p.ordem) from tickets.pms_da_empresa(k.empresa_cliente_id) p), '[]'::jsonb) as pms,
    ${ehOperador(c) ? tx `true` : ehCliente(c) ? tx `false` : tx `tickets.cuida_do_cliente(${autorId(c)}, k.empresa_cliente_id)`} as cuida,
    case when p1.id is not null then coalesce(nullif(p1.corpo, ''),
      (select x.nome_arquivo from tickets.contato_anexos x where x.conta_id = k.conta_id and x.contato_id = k.id and x.tramite_id = p1.id order by x.criado_em, x.nome_arquivo limit 1)) end as mensagem,
    coalesce(m.qtd, 0) as tramites_qtd, coalesce(m.ultimo, k.criado_em) as ultimo_tramite_em, coalesce(m.respondido, false) as respondido`;
const ORIGEM = (tx) => tx `
    from tickets.contatos k
    join tickets.usuarios cl on cl.id = k.cliente_id
    join tickets.empresas_clientes e on e.id = k.empresa_cliente_id
    join tickets.assuntos_contato a on a.id = k.assunto_id
    left join tickets.usuarios r on r.id = k.responsavel_id
    left join lateral (
      select count(*)::int as qtd, max(t.criado_em) as ultimo, bool_or(t.lado = 'time') as respondido
      from tickets.contato_tramites t where t.conta_id = k.conta_id and t.contato_id = k.id and t.tipo = 'mensagem') m on true
    left join lateral (
      select t.id, t.corpo from tickets.contato_tramites t
      where t.conta_id = k.conta_id and t.contato_id = k.id and t.tipo = 'mensagem' order by t.seq limit 1) p1 on true`;

/** O cliente só enxerga os próprios contatos; o time enxerga os da conta inteira. */
const visiveis = (tx, c) => (ehCliente(c) ? tx `and k.cliente_id = ${c.usuario.id}` : tx ``);

function podeResponder(c, { cuida, responsavelId }) {
    return ehCliente(c) || cuida || (respondeContatos(c) && responsavelId === autorId(c));
}

function saida(c, { cuida, pms, ...k }) {
    const base = {
        ...k, pode_responder: podeResponder(c, { cuida, responsavelId: k.responsavel?.id ?? null }), pode_designar: cuida,
        sem_pm: !k.responsavel && !pms.length,
    };
    // Campo interno novo não chega ao cliente sem passar por aqui.
    return ehCliente(c) ? { ...base, assunto: { id: k.assunto.id, nome: k.assunto.nome } } : { ...base, pms };
}

async function umContato(tx, c, id) {
    const [k] = await tx `select ${COLUNAS(tx, c)} ${ORIGEM(tx)} where k.id = ${id} ${visiveis(tx, c)}`;
    if (!k)
        throw naoEncontrado("Contato não encontrado.");
    return saida(c, k);
}

/** O contato para alterar, com `cuida`. 404 se a pessoa não pode vê-lo (nunca revela que existe). */
async function carregar(tx, c, id, travar = true) {
    const [k] = await tx `select k.* from tickets.contatos k where k.id = ${id} ${visiveis(tx, c)} ${travar ? tx `for update` : tx ``}`;
    if (!k)
        throw naoEncontrado("Contato não encontrado.");
    return { ...k, cuida: await cuidaDo(tx, c, k.empresa_cliente_id) };
}

async function cuidaDo(tx, c, empresaId) {
    if (ehCliente(c))
        return false;
    if (ehOperador(c))
        return true;
    const [{ cuida }] = await tx `select tickets.cuida_do_cliente(${autorId(c)}, ${empresaId}) as cuida`;
    return cuida;
}

function exigirResponder(c, k) {
    if (!podeResponder(c, { cuida: k.cuida, responsavelId: k.responsavel_id }))
        throw semPermissao(motivoDoBloqueio({ respondeContatos: respondeContatos(c), temResponsavel: !!k.responsavel_id }));
}

const ORDENS = {
    numero: (tx) => tx `k.numero`, nome: (tx) => tx `lower(cl.nome)`, assunto: (tx) => tx `lower(a.nome)`, prioridade: (tx) => tx `a.ordem`,
    responsavel: (tx) => tx `lower(r.nome)`, criado_em: (tx) => tx `k.criado_em`, ultimo_tramite_em: (tx) => tx `coalesce(m.ultimo, k.criado_em)`,
};

/** Escapa %, _ e \ para o termo valer ao pé da letra no ilike. */
const contem = (termo) => `%${termo.replace(/[\\%_]/g, "\\$&")}%`;

/** GET /contatos — lista do time (a conta inteira) ou do cliente (só os próprios). */
export async function listarContatos(c, url) {
    const q = url.searchParams;
    const { pagina, porPagina, offset } = paginacao(url);
    const situacao = q.get("situacao") || "abertos";
    if (!["abertos", "resolvidos", "todos"].includes(situacao))
        throw invalido("situacao", "situacao aceita: abertos, resolvidos ou todos.");
    const origem = q.get("origem");
    if (origem && !["cliente", "time"].includes(origem))
        throw invalido("origem", "origem aceita: cliente ou time.");
    const ordenar = q.get("ordenar") || "-criado_em";
    const campo = ordenar.replace(/^-/, "");
    if (!Object.hasOwn(ORDENS, campo))
        throw invalido("ordenar", `ordenar aceita: ${Object.keys(ORDENS).join(", ")} (com - para decrescente).`);
    const id = (nome) => {
        const v = q.get(nome);
        if (v && !UUID.test(v))
            throw invalido(nome, `${nome} precisa ser um id válido.`);
        return v || null;
    };
    const assuntoId = id("assunto_id");
    const semResponsavel = q.get("responsavel_id") === "sem";
    const responsavelId = semResponsavel ? null : id("responsavel_id");
    const busca = (q.get("busca") ?? "").trim().slice(0, 100);
    return await comConta(c.contaId, async (tx) => {
        const filtro = tx `where true ${visiveis(tx, c)}
        ${situacao === "abertos" ? tx `and k.status <> 'resolvido'` : situacao === "resolvidos" ? tx `and k.status = 'resolvido'` : tx ``}
        ${origem ? tx `and k.origem = ${origem}` : tx ``}
        ${assuntoId ? tx `and k.assunto_id = ${assuntoId}` : tx ``}
        ${semResponsavel ? tx `and k.responsavel_id is null` : responsavelId ? tx `and k.responsavel_id = ${responsavelId}` : tx ``}
        ${busca ? tx `and concat('#', k.numero, ' ', cl.nome, ' ', e.nome, ' ', a.nome) ilike ${contem(busca)}` : tx ``}`;
        const [{ total }] = await tx `
      select count(*)::int as total from tickets.contatos k
      join tickets.usuarios cl on cl.id = k.cliente_id
      join tickets.empresas_clientes e on e.id = k.empresa_cliente_id
      join tickets.assuntos_contato a on a.id = k.assunto_id ${filtro}`;
        const dados = await tx `
      select ${COLUNAS(tx, c)} ${ORIGEM(tx)} ${filtro}
      order by ${ORDENS[campo](tx)} ${ordenar.startsWith("-") ? tx `desc` : tx `asc`} nulls last, k.numero desc
      limit ${porPagina} offset ${offset}`;
        return { dados: dados.map((k) => saida(c, k)), pagina, por_pagina: porPagina, total };
    });
}

/** GET /contatos/resumo — números do topo da tela do time. */
export async function resumoContatos(c) {
    exigirTime(c);
    return await comConta(c.contaId, async (tx) => {
        const [r] = await tx `
      select count(*) filter (where status <> 'resolvido')::int as em_aberto,
             count(*) filter (where status in ('novo', 'aguardando_time'))::int as aguardando_time,
             count(*) filter (where resolvido_em >= now() - interval '30 days')::int as resolvidos_30d,
             round(avg(extract(epoch from resolvido_em - criado_em) / 3600)
               filter (where resolvido_em >= now() - interval '30 days'))::int as tempo_medio_resolucao_h
      from tickets.contatos`;
        return r;
    });
}

/** GET /contatos/:id — o contato e a conversa inteira. Abrir marca como lidos os avisos deste contato. */
export async function verContato(c, id) {
    return await comConta(c.contaId, async (tx) => {
        const contato = await umContato(tx, c, id);
        const linhas = await tx `
      select t.id, t.tipo, t.evento, t.lado, t.autor_id, t.corpo, t.avisado_email, t.criado_em,
             u.nome as autor, d.nome as de, p.nome as para,
             coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nome_arquivo', x.nome_arquivo, 'tamanho_bytes', x.tamanho_bytes, 'tipo_mime', x.tipo_mime) order by x.criado_em, x.id)
               from tickets.contato_anexos x where x.conta_id = t.conta_id and x.contato_id = t.contato_id and x.tramite_id = t.id), '[]'::jsonb) as anexos
      from tickets.contato_tramites t
      left join tickets.usuarios u on u.id = t.autor_id
      left join tickets.usuarios d on d.id = t.de_id
      left join tickets.usuarios p on p.id = t.para_id
      where t.contato_id = ${id} order by t.seq`;
        if (c.usuario)
            await tx `update tickets.notificacoes set lida = true where contato_id = ${id} and usuario_id = ${c.usuario.id} and not lida`;
        const tramites = linhas.map(({ autor, de, para, evento, ...t }) => (t.tipo === "sistema"
            ? { id: t.id, tipo: t.tipo, evento, lado: null, autor_id: null, autor_nome: null, corpo: textoDoAviso(evento, { quem: autor, de, para }), criado_em: t.criado_em }
            : { ...t, autor_nome: autor ?? "Equipe" }));
        return { contato, tramites };
    });
}

/** GET /contatos/:id/anexos/:anexo_id — link assinado de 5 minutos. */
export async function urlDoAnexoContato(c, id, anexoId) {
    const a = await comConta(c.contaId, async (tx) => {
        await carregar(tx, c, id, false);
        const [x] = await tx `select nome_arquivo, chave_storage from tickets.contato_anexos where id = ${anexoId} and contato_id = ${id}`;
        return x;
    });
    if (!a)
        throw naoEncontrado("Arquivo não encontrado.");
    return { ...await linkAssinado(BUCKET, a.chave_storage, a.nome_arquivo), nome_arquivo: a.nome_arquivo };
}

/** GET /contatos/responsaveis — quem tem cargo de contatos, com esses cargos. */
export async function listarResponsaveis(c) {
    exigirTime(c);
    return await comConta(c.contaId, async (tx) => ({
        dados: await tx `
      select u.id, u.nome,
             array(select g.nome from tickets.usuario_cargos uc join tickets.cargos g on g.id = uc.cargo_id
                   where uc.usuario_id = u.id and g.ativo and g.atende_contatos order by g.ordem) as cargos
      from tickets.usuarios u where tickets.responde_contatos(u.id) order by u.nome`,
    }));
}

/** GET /contatos/clientes — pessoas com quem quem pede pode abrir contato: a carteira da PM ou, para o Operador, todas. */
export async function listarClientes(c) {
    exigirTime(c);
    return await comConta(c.contaId, async (tx) => ({
        dados: await tx `
      select u.id, u.nome, u.email, e.nome as empresa
      from tickets.usuarios u join tickets.empresas_clientes e on e.id = u.empresa_cliente_id
      where u.ativo and u.perfil = 'cliente' and e.ativa
        ${ehOperador(c) ? tx `` : tx `and exists (select 1 from tickets.pms_da_empresa(e.id) p where p.id = ${autorId(c)})`}
      order by u.nome`,
    }));
}

// ---------------------------------------------------------------- assuntos

const COLUNAS_ASSUNTO = (tx) => tx `id, nome, prioridade, pede_briefing, ordem, ativo`;
const assuntosAtivos = (tx) => tx `select ${COLUNAS_ASSUNTO(tx)} from tickets.assuntos_contato where ativo order by ordem, nome`;

/** GET /contatos/assuntos — ativos, na ordem de prioridade; o Operador pede os desativados com ?incluir_inativos=true. */
export async function listarAssuntos(c, url) {
    const todos = ehOperador(c) && url.searchParams.get("incluir_inativos") === "true";
    return await comConta(c.contaId, async (tx) => {
        const dados = todos ? await tx `select ${COLUNAS_ASSUNTO(tx)} from tickets.assuntos_contato order by ordem, nome` : await assuntosAtivos(tx);
        return { dados: ehCliente(c) ? dados.map(({ id, nome, pede_briefing }) => ({ id, nome, pede_briefing })) : dados };
    });
}

/** Só uma edição da lista por vez: a ordem e o "último ativo" dependem de todos os assuntos. */
async function editarAssuntos(c, fn) {
    exigirOperador(c, "Só o Operador edita os assuntos.");
    try {
        return await comConta(c.contaId, async (tx) => {
            await tx `select pg_advisory_xact_lock(hashtext(${`assuntos-contato:${c.contaId}`}))`;
            return await fn(tx);
        });
    }
    catch (erro) {
        if (erro?.code === "23505" && erro.constraint_name === "assuntos_contato_nome_unico")
            throw new ErroApi(409, "conflito", "Já existe um assunto com este nome.", "nome");
        throw erro;
    }
}

/** Os ativos ficam de 1 a N, na ordem dada; os desativados vão para o fim. */
async function numerar(tx, ids) {
    await tx `
    update tickets.assuntos_contato a set ordem = n.ordem
    from (select x.id, row_number() over (order by i.pos nulls last, x.ordem, x.nome) as ordem
          from tickets.assuntos_contato x left join unnest(${ids}::uuid[]) with ordinality i(id, pos) on i.id = x.id) n
    where a.id = n.id and a.ordem <> n.ordem`;
}

function dadosDoAssunto(corpo, novo) {
    const dados = {};
    if (novo || corpo.nome !== undefined)
        dados.nome = texto(corpo, "nome", { obrigatorio: true, min: 3, max: 60 });
    const prioridade = umDe(corpo, "prioridade", PRIORIDADES_CONTATO);
    if (prioridade)
        dados.prioridade = prioridade;
    for (const campo of ["pede_briefing", "ativo"]) {
        if (corpo[campo] === undefined)
            continue;
        if (typeof corpo[campo] !== "boolean")
            throw invalido(campo, `${campo} precisa ser verdadeiro ou falso.`);
        dados[campo] = corpo[campo];
    }
    return dados;
}

/** POST /contatos/assuntos { nome, prioridade?, pede_briefing? } — entra no fim da lista. */
export async function criarAssunto(c, corpo) {
    return await editarAssuntos(c, async (tx) => {
        const { ativo: _a, ...dados } = dadosDoAssunto(corpo, true);
        const ativos = await assuntosAtivos(tx);
        const [{ id }] = await tx `insert into tickets.assuntos_contato ${tx({ conta_id: c.contaId, ...dados })} returning id`;
        await numerar(tx, [...ativos.map((a) => a.id), id]);
        const [novo] = await tx `select ${COLUNAS_ASSUNTO(tx)} from tickets.assuntos_contato where id = ${id}`;
        return { status: 201, corpo: novo };
    });
}

/** PATCH /contatos/assuntos/:id — assunto se desativa, não se apaga. O reativado volta para o fim da lista. */
export async function alterarAssunto(c, id, corpo) {
    return await editarAssuntos(c, async (tx) => {
        const dados = dadosDoAssunto(corpo, false);
        const [antes] = await tx `select ativo from tickets.assuntos_contato where id = ${id}`;
        if (!antes)
            throw naoEncontrado("Assunto não encontrado.");
        if (!Object.keys(dados).length)
            throw invalido("nome", "Envie o que deve mudar.");
        const ativos = (await assuntosAtivos(tx)).map((a) => a.id);
        if (antes.ativo && dados.ativo === false && ativos.length === 1)
            throw new ErroApi(409, "conflito", "Deixe pelo menos um assunto ativo: sem assunto, o cliente não abre contato.", "ativo");
        await tx `update tickets.assuntos_contato set ${tx(dados)} where id = ${id}`;
        if (dados.ativo !== undefined && dados.ativo !== antes.ativo)
            await numerar(tx, dados.ativo ? [...ativos, id] : ativos.filter((x) => x !== id));
        const [a] = await tx `select ${COLUNAS_ASSUNTO(tx)} from tickets.assuntos_contato where id = ${id}`;
        return a;
    });
}

/** PUT /contatos/assuntos/ordem { ids } — todos os ativos, uma vez cada, na nova ordem. */
export async function ordenarAssuntos(c, corpo) {
    return await editarAssuntos(c, async (tx) => {
        const ids = corpo.ids, ativos = await assuntosAtivos(tx);
        if (!Array.isArray(ids) || ids.length !== ativos.length || !ativos.every((a) => ids.includes(a.id)))
            throw invalido("ids", "Envie todos os assuntos ativos, uma vez cada, na nova ordem.");
        await numerar(tx, ids);
        return { dados: await assuntosAtivos(tx) };
    });
}

// ---------------------------------------------------------------- arquivos

/** Corpo em JSON ou em multipart/form-data, com os arquivos no campo "arquivo". */
async function lerEnvio(req) {
    if (!(req.headers.get("content-type") ?? "").startsWith("multipart/form-data"))
        return { corpo: await lerJson(req), arquivos: [] };
    let form;
    try {
        form = await req.formData();
    }
    catch {
        throw invalido("arquivo", "Envie os arquivos como multipart/form-data no campo arquivo.");
    }
    // Campo de arquivo em branco chega como arquivo sem nome: não é anexo.
    const arquivos = form.getAll("arquivo").filter((a) => a instanceof File && a.name);
    if (arquivos.length > MAX_ANEXOS_CONTATO)
        throw invalido("arquivo", `Envie até ${MAX_ANEXOS_CONTATO} arquivos por mensagem.`);
    return { corpo: Object.fromEntries([...form].filter(([, v]) => typeof v === "string")), arquivos };
}

/** Confere todos antes de subir o primeiro. O tipo sai da extensão, não do que o navegador declara. */
async function conferirArquivos(arquivos, limiteBytes) {
    for (const a of arquivos) {
        const recusa = recusaDoAnexo(a, limiteBytes / 1024 / 1024);
        if (recusa)
            throw new ErroApi(recusa.status, recusa.codigo, recusa.mensagem, "arquivo");
        const inicio = new Uint8Array(await a.slice(0, 512).arrayBuffer());
        if (!conteudoConfere(TIPO_MIME_CONTATO[extensaoDe(a.name)], a.name, inicio))
            throw invalido("arquivo", `O conteúdo de ${a.name} não confere com o tipo do arquivo ou não é aceito.`);
    }
}

/**
 * Sobe os arquivos antes da transação que grava a mensagem (o envio é lento e não pode segurar o contato travado).
 * Se a gravação falhar, os arquivos saem do Storage.
 */
async function comArquivos(c, contatoId, arquivos, gravar) {
    if (!arquivos.length)
        return await gravar([]);
    storage(); // falha cedo (500) se o Storage não estiver configurado
    const prontos = arquivos.map((a) => {
        const mime = TIPO_MIME_CONTATO[extensaoDe(a.name)];
        const nomeSeguro = a.name.normalize("NFD").replace(/[^A-Za-z0-9._-]/g, "_").slice(-100);
        return { conteudo: new File([a], a.name, { type: mime }), nome_arquivo: a.name.slice(-255), tamanho_bytes: a.size, tipo_mime: mime,
            chave_storage: `${c.contaId}/${contatoId}/${crypto.randomUUID()}-${nomeSeguro}` };
    });
    try {
        for (const a of prontos)
            await subirObjeto(BUCKET, a.chave_storage, a.conteudo);
        return await gravar(prontos.map(({ conteudo: _c, ...a }) => a));
    }
    catch (erro) {
        await apagarObjetos(BUCKET, prontos.map((a) => a.chave_storage)).catch(() => undefined);
        throw erro;
    }
}

// ---------------------------------------------------------------- escrita

async function falar(tx, c, contatoId, corpo, anexos) {
    const [{ id }] = await tx `
    insert into tickets.contato_tramites (conta_id, contato_id, tipo, lado, autor_id, corpo)
    values (${c.contaId}, ${contatoId}, 'mensagem', ${ehCliente(c) ? "cliente" : "time"}, ${autorId(c)}, ${corpo}) returning id`;
    // Um milissegundo entre um arquivo e outro: a ordem de envio é a ordem na tela.
    const agora = Date.now();
    if (anexos.length)
        await tx `insert into tickets.contato_anexos ${tx(anexos.map((a, i) => ({ ...a, conta_id: c.contaId, contato_id: contatoId, tramite_id: id, enviado_por_id: autorId(c), criado_em: new Date(agora + i) })))}`;
    return id;
}

async function registrar(tx, c, contatoId, evento, deId = null, paraId = null) {
    await tx `
    insert into tickets.contato_tramites (conta_id, contato_id, tipo, evento, autor_id, de_id, para_id)
    values (${c.contaId}, ${contatoId}, 'sistema', ${evento}, ${autorId(c)}, ${deId}, ${paraId})`;
}

/**
 * Aviso no sino, menos para quem fez a ação. O aviso do mesmo tipo que a pessoa ainda não leu não se repete.
 * Devolve se algum aviso novo saiu.
 */
async function avisar(tx, c, quem, contatoId, tipo) {
    const r = await tx `
    insert into tickets.notificacoes (conta_id, usuario_id, contato_id, tipo)
    select u.conta_id, u.id, ${contatoId}, ${tipo} from tickets.usuarios u
    where ${quem === "operador" ? tx `tickets.eh_operador(u.id)` : tx `u.id = ${quem}::uuid and u.ativo`} and u.id is distinct from ${autorId(c)}::uuid
      and not exists (select 1 from tickets.notificacoes n where n.usuario_id = u.id and n.contato_id = ${contatoId} and n.tipo = ${tipo} and not n.lida)
    returning id`;
    return r.length > 0;
}

/**
 * E-mail ao cliente, na hora e fora da fila: com o envio desligado nada se acumula. Só quando o contato pede e o
 * cliente ainda não tinha aviso por ler. A mensagem já está gravada: falha aqui não desfaz nada.
 */
async function avisarPorEmail(c, { contatoId, tramiteId, corpo }) {
    try {
        const d = await comConta(c.contaId, async (tx) => (await tx `
      select k.numero, a.nome as assunto, cl.nome, cl.email, ct.nome as conta
      from tickets.contatos k join tickets.usuarios cl on cl.id = k.cliente_id
      join tickets.assuntos_contato a on a.id = k.assunto_id join tickets.contas ct on ct.id = k.conta_id
      where k.id = ${contatoId} and k.avisar_email and cl.ativo`)[0]);
        if (!d)
            return;
        const enviado = await enviarAgora({
            para: d.email, remetente_nome: d.conta, assunto: `${d.conta}: ${d.assunto}`,
            corpo: [`Olá, ${d.nome}!`, "", `${c.usuario?.nome ?? d.conta} escreveu para você sobre "${d.assunto}":`, "", corpo || "(mensagem com arquivo)", "",
                `Para responder, entre em ${urlTelas()}/entrar e abra Contatos (contato #${d.numero}).`].join("\n"),
        });
        if (enviado)
            await comConta(c.contaId, (tx) => tx `update tickets.contato_tramites set avisado_email = true where id = ${tramiteId}`);
    }
    catch (erro) {
        console.error("erro_email_contato", erro instanceof Error ? erro.message : String(erro));
    }
}

async function encerrar(tx, c, k) {
    await tx `update tickets.contatos set status = 'resolvido', resolvido_em = now() where id = ${k.id}`;
    await registrar(tx, c, k.id, "resolvido");
    await avisar(tx, c, k.cliente_id, k.id, "contato_resolvido");
}

/** Só entra quem tem cargo de contatos. */
async function escolherResponsavel(tx, id) {
    const [u] = await tx `select id from tickets.usuarios where id = ${id} and tickets.responde_contatos(id)`;
    if (!u)
        throw invalido("responsavel_id", "Escolha alguém da equipe que responde contatos.");
    return u.id;
}

/**
 * POST /contatos — cliente: { assunto_id, briefing? }; time: { cliente_id, assunto_id, mensagem, responsavel_id?, avisar_email? }.
 * JSON ou multipart (com "arquivo"). O do cliente chega na PM dele; o do time fica com quem abriu ou com quem ele escolher.
 */
export async function criarContato(c, req) {
    const { corpo, arquivos } = await lerEnvio(req);
    const doCliente = ehCliente(c);
    if (!doCliente && !ehOperador(c) && !respondeContatos(c))
        throw semPermissao("Seu cargo não responde contatos.");
    const assuntoId = uuid(corpo, "assunto_id", true);
    const clienteId = doCliente ? c.usuario.id : uuid(corpo, "cliente_id", true);
    const pedido = doCliente ? null : uuid({ responsavel_id: corpo.responsavel_id || null }, "responsavel_id");
    const campo = doCliente ? "briefing" : "mensagem";
    const bruto = texto(corpo, campo, { max: MAX_MENSAGEM }) ?? "";

    const { pede, limite } = await comConta(c.contaId, async (tx) => {
        const [cliente] = await tx `
      select u.empresa_cliente_id from tickets.usuarios u join tickets.empresas_clientes e on e.id = u.empresa_cliente_id
      where u.id = ${clienteId} and u.perfil = 'cliente' and u.ativo and e.ativa`;
        if (!cliente)
            throw invalido("cliente_id", "Escolha o cliente.");
        if (!doCliente && !await cuidaDo(tx, c, cliente.empresa_cliente_id))
            throw semPermissao("Só a PM do cliente ou o Operador abre um contato com ele.");
        const [assunto] = await tx `select pede_briefing from tickets.assuntos_contato where id = ${assuntoId} and ativo`;
        if (!assunto)
            throw invalido("assunto_id", "Escolha o assunto.");
        return { pede: !doCliente || assunto.pede_briefing, limite: await limiteDaConta(tx, c.contaId) };
    });
    // Cliente: o briefing só existe se o assunto pedir. Time: a mensagem é sempre obrigatória.
    if (pede && bruto.length < MIN_BRIEFING)
        throw invalido(campo, `Escreva ${doCliente ? "o briefing" : "a mensagem"} (mínimo de ${MIN_BRIEFING} caracteres).`);
    const msg = mascararSegredos(pede ? bruto : "");
    const enviados = pede ? arquivos : [];
    await conferirArquivos(enviados, limite);

    const id = crypto.randomUUID();
    const r = await comArquivos(c, id, enviados, (anexos) => comConta(c.contaId, async (tx) => {
        const responsavelId = doCliente ? null : pedido && pedido !== autorId(c) ? await escolherResponsavel(tx, pedido) : autorId(c);
        await tx `
      insert into tickets.contatos (id, conta_id, origem, empresa_cliente_id, cliente_id, criado_por_id, assunto_id, responsavel_id, status, avisar_email)
      select ${id}, u.conta_id, ${doCliente ? "cliente" : "time"}, u.empresa_cliente_id, u.id, ${autorId(c)}, ${assuntoId}, ${responsavelId},
             ${doCliente ? "novo" : "aguardando_cliente"}, ${String(corpo.avisar_email) !== "false"}
      from tickets.usuarios u where u.id = ${clienteId}`;
        if (responsavelId) {
            await registrar(tx, c, id, "entrou", null, responsavelId);
            await avisar(tx, c, responsavelId, id, "contato_atribuido");
        }
        else {
            const [{ entregues }] = await tx `select tickets.entregar_contatos(k.conta_id, k.empresa_cliente_id) as entregues from tickets.contatos k where k.id = ${id}`;
            if (!entregues)
                await avisar(tx, c, "operador", id, "contato_sem_pm");
        }
        const tramiteId = pede ? await falar(tx, c, id, msg.texto, anexos) : null;
        const avisado = !doCliente && await avisar(tx, c, clienteId, id, "contato_mensagem_time");
        return { contato: await umContato(tx, c, id), tramiteId, avisado };
    }));
    if (r.avisado)
        await avisarPorEmail(c, { contatoId: id, tramiteId: r.tramiteId, corpo: msg.texto });
    return { status: 201, corpo: { ...r.contato, ...(msg.mascarado ? { aviso: AVISO_SEGREDO } : {}) } };
}

/** PATCH /contatos/:id { responsavel_id } — transferir o atendimento (PM do cliente ou Operador). */
export async function transferirContato(c, id, corpo) {
    return await comConta(c.contaId, async (tx) => {
        const k = await carregar(tx, c, id);
        if (!k.cuida)
            throw semPermissao(SO_A_PM);
        if (k.status === "resolvido")
            throw transicaoInvalida("Atendimento encerrado. Reabra para transferir.");
        const pedido = uuid(corpo, "responsavel_id");
        if (!pedido)
            throw invalido("responsavel_id", "Escolha quem fica com o atendimento.");
        if (pedido !== k.responsavel_id) {
            const novo = await escolherResponsavel(tx, pedido);
            await tx `update tickets.contatos set responsavel_id = ${novo} where id = ${id}`;
            await (k.responsavel_id ? registrar(tx, c, id, "transferiu", k.responsavel_id, novo) : registrar(tx, c, id, "entrou", null, novo));
            await avisar(tx, c, novo, id, "contato_atribuido");
        }
        return await umContato(tx, c, id);
    });
}

/** POST /contatos/:id/tramites { corpo, resolver? } — mensagem dos dois lados, em JSON ou multipart (com "arquivo"). */
export async function escreverNoContato(c, id, req) {
    const { corpo, arquivos } = await lerEnvio(req);
    const doCliente = ehCliente(c);
    const msg = mascararSegredos(texto(corpo, "corpo", { max: MAX_MENSAGEM }) ?? "");
    const conferir = (k) => {
        exigirResponder(c, k);
        if (k.status === "resolvido")
            throw transicaoInvalida(doCliente ? "Atendimento encerrado. Abra um novo contato para continuar." : "Atendimento encerrado. Reabra para continuar a conversa.");
        if (!msg.texto && !arquivos.length)
            throw invalido("corpo", "Escreva a mensagem ou anexe um arquivo.");
    };
    if (arquivos.length) {
        // Confere antes de subir: quem não pode responder não grava arquivo nenhum.
        const limite = await comConta(c.contaId, async (tx) => {
            conferir(await carregar(tx, c, id, false));
            return await limiteDaConta(tx, c.contaId);
        });
        await conferirArquivos(arquivos, limite);
    }
    const r = await comArquivos(c, id, arquivos, (anexos) => comConta(c.contaId, async (tx) => {
        const k = await carregar(tx, c, id);
        conferir(k);
        // Responder não toma o atendimento: a PM e o Operador escrevem e o responsável continua o mesmo.
        const tramiteId = await falar(tx, c, id, msg.texto, anexos);
        // Enquanto ninguém do time respondeu, o contato continua novo.
        const status = !doCliente ? "aguardando_cliente" : k.status === "novo" ? "novo" : "aguardando_time";
        await tx `update tickets.contatos set status = ${status} where id = ${id}`;
        const avisado = doCliente ? await avisar(tx, c, k.responsavel_id ?? "operador", id, "contato_mensagem_cliente")
            : await avisar(tx, c, k.cliente_id, id, "contato_mensagem_time");
        if (!doCliente && String(corpo.resolver) === "true")
            await encerrar(tx, c, k);
        return { contato: await umContato(tx, c, id), tramiteId, avisado: avisado && !doCliente };
    }));
    if (r.avisado)
        await avisarPorEmail(c, { contatoId: id, tramiteId: r.tramiteId, corpo: msg.texto });
    return { status: 201, corpo: { ...r.contato, ...(msg.mascarado ? { aviso: AVISO_SEGREDO } : {}) } };
}

/** POST /contatos/:id/resolver — "Encerrar atendimento". A conversa continua no banco. */
export async function encerrarContato(c, id) {
    return await comConta(c.contaId, async (tx) => {
        const k = await doTimeQueResponde(tx, c, id);
        if (k.status === "resolvido")
            throw transicaoInvalida("O atendimento já está encerrado.");
        await encerrar(tx, c, k);
        return await umContato(tx, c, id);
    });
}

/** POST /contatos/:id/reabrir. Se quem atendia não responde mais contatos, o atendimento volta para uma PM do cliente. */
export async function reabrirContato(c, id) {
    return await comConta(c.contaId, async (tx) => {
        // Mesma trava da entrega, antes da linha: na ordem contrária, duas transações poderiam se esperar.
        await tx `select pg_advisory_xact_lock(hashtext(${`contatos:${c.contaId}`}))`;
        const k = await doTimeQueResponde(tx, c, id);
        if (k.status !== "resolvido")
            throw transicaoInvalida("O atendimento já está em aberto.");
        await tx `
      update tickets.contatos set status = 'aguardando_time', resolvido_em = null,
        responsavel_id = case when tickets.responde_contatos(responsavel_id) or tickets.eh_operador(responsavel_id) then responsavel_id end
      where id = ${id}`;
        await registrar(tx, c, id, "reaberto");
        await tx `select tickets.entregar_contatos(${c.contaId}, ${k.empresa_cliente_id})`;
        if (k.responsavel_id)
            await avisar(tx, c, k.responsavel_id, id, "contato_reaberto");
        await avisar(tx, c, k.cliente_id, id, "contato_reaberto");
        return await umContato(tx, c, id);
    });
}

async function doTimeQueResponde(tx, c, id) {
    const k = await carregar(tx, c, id);
    if (ehCliente(c))
        throw semPermissao("Só a equipe encerra e reabre atendimentos.");
    exigirResponder(c, k);
    return k;
}
