// Meus documentos, fase 1 (desenho: docs/designs/meus-documentos.md). Modelo de pastas (só o Dono,
// "Operador" nas telas), pastas e documentos de cada empresa cliente, lixeira e apagar de vez.
// Regras puras (quem pode o quê, nomes, árvore, ciclo) em compartilhado/documentos.js.
//
// - O token da conta (servidor a servidor) é recusado em todas as rotas (403).
// - Toda rota por item carrega a pasta ou o documento e confere a empresa dele: para a pessoa da
//   empresa cliente, item de outra empresa (ou na lixeira) devolve 404; para a equipe, vale a
//   permissão (documentos.ver / documentos.gerenciar) ou ser o colaborador responsável da empresa.
// - Toda escrita grava eventos em tickets.documentos_eventos na mesma transação.
// - O arquivo fica no banco, comprimido sem perda (tickets.documentos_arquivos, servidor/compactar.js),
//   na mesma transação do documento. Os antigos podem estar só no bucket documentos-clientes até
//   scripts/comprimir-documentos.mjs trazê-los; o download funciona nos dois casos.
import { PAPEL_DONO } from "../../compartilhado/acesso.js";
import {
    acessoDocumentos, arvoreDoModelo, criaCiclo, listaDeNomes, montarArvore, NOME_DOCUMENTO_MAX, NOME_PASTA_MAX,
    permissoesParaTela, validarNome,
} from "../../compartilhado/documentos.js";
import { ErroApi, invalido, naoEncontrado, semPermissao } from "../../compartilhado/http.js";
import { emitirLinkDocumento, lerLinkDocumento } from "../auth.js";
import { descompactar, gravarArquivo } from "../compactar.js";
import { comConta } from "../db.js";
import { apagarObjetos, lerArquivos, limiteDaConta, linkAssinado, validarArquivos, VALIDADE_URL_SEG } from "./anexos.js";
import { uuid } from "../util.js";

const BUCKET = "documentos-clientes";
const NOMES_UNICOS = new Set(["pastas_modelo_nome_unico", "pastas_documentos_nome_unico"]);

const nomeEmUso = (mensagem = "Já existe uma pasta com esse nome neste lugar.") => new ErroApi(409, "nome_em_uso", mensagem, "nome");
const pastaDoModelo = () => new ErroApi(409, "pasta_do_modelo", "Esta pasta faz parte do modelo de pastas e não pode ser renomeada, movida nem ir para a lixeira aqui. O Operador altera no modelo de pastas.");
const movimentoInvalido = () => new ErroApi(409, "movimento_invalido", "Não dá para mover uma pasta para dentro dela mesma ou de uma subpasta dela.", "pai_id");
const foraDaLixeira = () => new ErroApi(409, "fora_da_lixeira", "Este item não está na lixeira.");
const pastaNaoEncontrada = () => naoEncontrado("Pasta não encontrada.");
const documentoNaoEncontrado = () => naoEncontrado("Documento não encontrado.");
const destinoNaoEncontrado = () => naoEncontrado("Pasta de destino não encontrada.");

function recusarToken(c) {
    if (c.sistema)
        throw semPermissao("O token da conta não acessa documentos.");
}

/** Transação da conta; o índice de nome único vira 409 nome_em_uso. */
async function emConta(c, fn) {
    recusarToken(c);
    try {
        return await comConta(c.contaId, fn);
    }
    catch (e) {
        if (e?.code === "23505" && NOMES_UNICOS.has(e.constraint_name))
            throw nomeEmUso();
        throw e;
    }
}

function exigir(acesso, chave, mensagem = "Você não tem permissão para esta ação nos documentos desta empresa.") {
    if (!acesso[chave])
        throw semPermissao(mensagem);
}

function nomeDoCorpo(corpo, campo, max) {
    const r = validarNome(corpo[campo], { max, rotulo: "o nome" });
    if (!r.ok)
        throw invalido(campo, r.motivo);
    return r.valor;
}

/** Grava eventos ({ empresa, tipo, alvo, dados }) numa só instrução. */
async function eventos(tx, c, lista) {
    if (!lista.length)
        return;
    const linhas = lista.map((e) => ({ e: e.empresa, t: e.tipo, a: e.alvo, d: e.dados ?? {} }));
    await tx `
    insert into tickets.documentos_eventos (conta_id, empresa_cliente_id, tipo, alvo_id, autor_id, dados)
    select ${c.contaId}, x.e, x.t, x.a, ${c.usuario?.id ?? null}, coalesce(x.d, '{}'::jsonb)
    from jsonb_to_recordset(${tx.json(linhas)}) as x (e uuid, t text, a uuid, d jsonb)`;
}

const saidaDocumento = (d) => ({
    id: d.id, pasta_id: d.pasta_id, nome: d.nome, tamanho_bytes: Number(d.tamanho_bytes), tipo_mime: d.tipo_mime,
    origem: d.origem, criado_em: d.criado_em,
    enviado_por: d.enviado_por_id ? { id: d.enviado_por_id, nome: d.enviado_por_nome ?? null } : null,
});

const saidaPasta = (p) => ({
    id: p.id, empresa_cliente_id: p.empresa_cliente_id, pai_id: p.pai_id, nome: p.nome, modelo_id: p.modelo_id,
    do_modelo: !!p.modelo_id, criado_em: p.criado_em, lixeira_em: p.lixeira_em ?? null,
});

// ---------------------------------------------------------------- carregar com conferência

async function empresaComAcesso(tx, c, empresaId) {
    const u = c.usuario;
    if (u?.perfil === "cliente" && u.empresaClienteId !== empresaId)
        throw naoEncontrado("Empresa cliente não encontrada.");
    const [e] = await tx `select id, nome, colaborador_responsavel_id from tickets.empresas_clientes where id = ${empresaId}`;
    if (!e)
        throw naoEncontrado("Empresa cliente não encontrada.");
    const acesso = acessoDocumentos(c, e);
    exigir(acesso, "ver", "Seu papel não tem permissão para ver os documentos desta empresa.");
    return { empresa: e, acesso };
}

async function pastaComAcesso(tx, c, id, travar = false) {
    const [p] = await tx `
    select p.*, e.colaborador_responsavel_id
    from tickets.pastas_documentos p join tickets.empresas_clientes e on e.id = p.empresa_cliente_id
    where p.id = ${id} ${travar ? tx `for update of p` : tx ``}`;
    if (!p)
        throw pastaNaoEncontrada();
    const acesso = acessoDocumentos(c, { id: p.empresa_cliente_id, colaborador_responsavel_id: p.colaborador_responsavel_id });
    // Cliente: item de outra empresa ou na lixeira não existe para ele.
    if (acesso.cliente && (!acesso.mesmaEmpresa || p.lixeira_em))
        throw pastaNaoEncontrada();
    exigir(acesso, "ver", "Seu papel não tem permissão para ver os documentos desta empresa.");
    return { pasta: p, acesso };
}

async function documentoComAcesso(tx, c, id, travar = false) {
    const [d] = await tx `
    select d.*, e.colaborador_responsavel_id
    from tickets.documentos d join tickets.empresas_clientes e on e.id = d.empresa_cliente_id
    where d.id = ${id} ${travar ? tx `for update of d` : tx ``}`;
    if (!d)
        throw documentoNaoEncontrado();
    const acesso = acessoDocumentos(c, { id: d.empresa_cliente_id, colaborador_responsavel_id: d.colaborador_responsavel_id });
    if (acesso.cliente && (!acesso.mesmaEmpresa || d.lixeira_em))
        throw documentoNaoEncontrado();
    exigir(acesso, "ver", "Seu papel não tem permissão para ver os documentos desta empresa.");
    return { documento: d, acesso };
}

/** Pasta de destino (mover, criar dentro): da mesma empresa e fora da lixeira; senão 404. */
async function destinoValido(tx, empresaId, pastaId) {
    const [p] = await tx `
    select id, pai_id from tickets.pastas_documentos
    where id = ${pastaId} and empresa_cliente_id = ${empresaId} and lixeira_em is null`;
    if (!p)
        throw destinoNaoEncontrado();
    return p;
}

// ---------------------------------------------------------------- árvore e lixeira

async function arvoreDaEmpresa(tx, c, empresaId) {
    const { empresa, acesso } = await empresaComAcesso(tx, c, empresaId);
    const pastas = await tx `
    select p.id, p.pai_id, p.nome, p.modelo_id, m.ordem as ordem_modelo, p.criado_em
    from tickets.pastas_documentos p left join tickets.pastas_modelo m on m.id = p.modelo_id
    where p.empresa_cliente_id = ${empresaId} and p.lixeira_em is null`;
    const docs = await tx `
    select d.id, d.pasta_id, d.nome, d.tamanho_bytes, d.tipo_mime, d.origem, d.criado_em, d.enviado_por_id, u.nome as enviado_por_nome
    from tickets.documentos d left join tickets.usuarios u on u.id = d.enviado_por_id
    where d.empresa_cliente_id = ${empresaId} and d.lixeira_em is null`;
    return {
        empresa: acesso.cliente
            ? { id: empresa.id, nome: empresa.nome }
            : { id: empresa.id, nome: empresa.nome, colaborador_responsavel_id: empresa.colaborador_responsavel_id },
        pastas: montarArvore(pastas, docs.map(saidaDocumento)),
        permissoes: permissoesParaTela(acesso),
    };
}

/** GET /meus-documentos — árvore da empresa cliente da sessão (só a pessoa da empresa cliente). */
export async function meusDocumentos(c) {
    recusarToken(c);
    if (c.usuario?.perfil !== "cliente")
        throw semPermissao("Rota da pessoa da empresa cliente. A equipe usa GET /empresas-clientes/{id}/documentos.");
    return await emConta(c, (tx) => arvoreDaEmpresa(tx, c, c.usuario.empresaClienteId));
}

/** GET /empresas-clientes/:id/documentos — árvore de pastas e documentos (fora da lixeira). */
export async function documentosDaEmpresa(c, empresaId) {
    return await emConta(c, (tx) => arvoreDaEmpresa(tx, c, empresaId));
}

/** GET /empresas-clientes/:id/documentos/lixeira — pastas e documentos na lixeira (documentos.ver ou responsável). */
export async function lixeiraDaEmpresa(c, empresaId) {
    return await emConta(c, async (tx) => {
        const { acesso } = await empresaComAcesso(tx, c, empresaId);
        exigir(acesso, "verLixeira", "A lixeira fica com a equipe.");
        const pastas = await tx `
      select p.id, p.pai_id, p.nome, p.lixeira_em, p.lixeira_lote, (pai.lixeira_em is not null) as pai_na_lixeira,
        (select count(*)::int from tickets.documentos d where d.pasta_id = p.id) as arquivos
      from tickets.pastas_documentos p left join tickets.pastas_documentos pai on pai.id = p.pai_id
      where p.empresa_cliente_id = ${empresaId} and p.lixeira_em is not null
      order by p.lixeira_em desc, p.nome`;
        const docs = await tx `
      select d.id, d.pasta_id, d.nome, d.tamanho_bytes, d.tipo_mime, d.origem, d.criado_em, d.enviado_por_id,
        u.nome as enviado_por_nome, d.lixeira_em, d.lixeira_lote, d.lixeira_por_id, l.nome as lixeira_por_nome,
        p.nome as pasta_nome, (p.lixeira_em is not null) as pasta_na_lixeira
      from tickets.documentos d
      join tickets.pastas_documentos p on p.id = d.pasta_id
      left join tickets.usuarios u on u.id = d.enviado_por_id
      left join tickets.usuarios l on l.id = d.lixeira_por_id
      where d.empresa_cliente_id = ${empresaId} and d.lixeira_em is not null
      order by d.lixeira_em desc, d.nome`;
        return {
            pastas,
            documentos: docs.map((d) => ({
                ...saidaDocumento(d), pasta_nome: d.pasta_nome, pasta_na_lixeira: d.pasta_na_lixeira,
                lixeira_em: d.lixeira_em, lixeira_lote: d.lixeira_lote,
                lixeira_por: d.lixeira_por_id ? { id: d.lixeira_por_id, nome: d.lixeira_por_nome ?? null } : null,
            })),
            permissoes: permissoesParaTela(acesso),
        };
    });
}

// ---------------------------------------------------------------- pastas extras

/** POST /empresas-clientes/:id/pastas { nome, pai_id? } — pasta extra (documentos.gerenciar ou responsável). */
export async function criarPasta(c, empresaId, corpo) {
    recusarToken(c);
    const nome = nomeDoCorpo(corpo, "nome", NOME_PASTA_MAX);
    const paiId = uuid(corpo, "pai_id") ?? null;
    return await emConta(c, async (tx) => {
        const { acesso } = await empresaComAcesso(tx, c, empresaId);
        exigir(acesso, "criarPasta", "Só a equipe cria pastas.");
        if (paiId)
            await destinoValido(tx, empresaId, paiId);
        const [p] = await tx `
      insert into tickets.pastas_documentos (conta_id, empresa_cliente_id, pai_id, nome)
      values (${c.contaId}, ${empresaId}, ${paiId}, ${nome}) returning *`;
        await eventos(tx, c, [{ empresa: empresaId, tipo: "pasta_criada", alvo: p.id, dados: { nome, pai_id: paiId } }]);
        return { status: 201, corpo: saidaPasta(p) };
    });
}

/** PATCH /pastas-documentos/:id { nome?, pai_id? } — renomear ou mover pasta extra. */
export async function alterarPasta(c, id, corpo) {
    recusarToken(c);
    const nome = corpo.nome === undefined ? undefined : nomeDoCorpo(corpo, "nome", NOME_PASTA_MAX);
    const mover = corpo.pai_id !== undefined;
    const paiId = mover ? uuid(corpo, "pai_id") : undefined;
    if (nome === undefined && !mover)
        throw invalido("corpo", "Nada para alterar.");
    return await emConta(c, async (tx) => {
        const { pasta, acesso } = await pastaComAcesso(tx, c, id, true);
        if (pasta.lixeira_em)
            throw pastaNaoEncontrada();
        exigir(acesso, "gerenciar", "Só a equipe organiza as pastas.");
        if (pasta.modelo_id)
            throw pastaDoModelo();
        const lista = [];
        const mudancas = {};
        if (nome !== undefined && nome !== pasta.nome) {
            mudancas.nome = nome;
            lista.push({ empresa: pasta.empresa_cliente_id, tipo: "pasta_renomeada", alvo: id, dados: { nome_anterior: pasta.nome, nome } });
        }
        if (mover && (paiId ?? null) !== (pasta.pai_id ?? null)) {
            if (paiId) {
                await destinoValido(tx, pasta.empresa_cliente_id, paiId);
                const todas = await tx `select id, pai_id from tickets.pastas_documentos where empresa_cliente_id = ${pasta.empresa_cliente_id}`;
                if (criaCiclo(todas, id, paiId))
                    throw movimentoInvalido();
            }
            mudancas.pai_id = paiId ?? null;
            lista.push({ empresa: pasta.empresa_cliente_id, tipo: "pasta_movida", alvo: id, dados: { pai_anterior: pasta.pai_id, pai_id: paiId ?? null } });
        }
        if (!lista.length)
            return saidaPasta(pasta);
        const [p] = await tx `update tickets.pastas_documentos set ${tx(mudancas)} where id = ${id} returning *`;
        await eventos(tx, c, lista);
        return saidaPasta(p);
    });
}

/** Ids da pasta e de todas as descendentes (no banco). */
async function subarvore(tx, pastaId) {
    return await tx `
    with recursive sub as (
      select id from tickets.pastas_documentos where id = ${pastaId}
      union all
      select f.id from tickets.pastas_documentos f join sub on f.pai_id = sub.id
    )
    select p.id, p.nome, p.modelo_id, p.lixeira_em, p.empresa_cliente_id
    from tickets.pastas_documentos p join sub on sub.id = p.id`;
}

/** POST /pastas-documentos/:id/lixeira — a pasta extra vai para a lixeira com tudo dentro (mesmo lote). */
export async function pastaParaLixeira(c, id) {
    return await emConta(c, async (tx) => {
        const { pasta, acesso } = await pastaComAcesso(tx, c, id, true);
        if (pasta.lixeira_em)
            throw pastaNaoEncontrada();
        exigir(acesso, "gerenciar", "Só a equipe manda pastas para a lixeira.");
        if (pasta.modelo_id)
            throw pastaDoModelo();
        const sub = await subarvore(tx, id);
        if (sub.some((p) => p.modelo_id))
            throw pastaDoModelo();
        const ids = sub.filter((p) => !p.lixeira_em).map((p) => p.id);
        const lote = crypto.randomUUID();
        const pastas = await tx `
      update tickets.pastas_documentos set lixeira_em = now(), lixeira_lote = ${lote}
      where id in ${tx(ids)} and lixeira_em is null returning id, nome`;
        const docs = await tx `
      update tickets.documentos set lixeira_em = now(), lixeira_lote = ${lote}, lixeira_por_id = ${c.usuario.id}
      where pasta_id in ${tx(ids)} and lixeira_em is null returning id, nome`;
        const empresa = pasta.empresa_cliente_id;
        await eventos(tx, c, [
            ...pastas.map((p) => ({ empresa, tipo: "pasta_lixeira", alvo: p.id, dados: { nome: p.nome, lote } })),
            ...docs.map((d) => ({ empresa, tipo: "documento_lixeira", alvo: d.id, dados: { nome: d.nome, lote } })),
        ]);
        return { id, lote, pastas: pastas.length, documentos: docs.length };
    });
}

/** Tira da lixeira a pasta e as pastas acima dela (a cadeia até a raiz). */
async function restaurarCadeia(tx, pastaId) {
    return await tx `
    with recursive cadeia as (
      select id, pai_id from tickets.pastas_documentos where id = ${pastaId}
      union all
      select p.id, p.pai_id from tickets.pastas_documentos p join cadeia on p.id = cadeia.pai_id
    )
    update tickets.pastas_documentos set lixeira_em = null, lixeira_lote = null
    where id in (select id from cadeia) and lixeira_em is not null
    returning id, nome`;
}

/** POST /pastas-documentos/:id/restaurar — restaura o lote da pasta e as pastas acima dela. */
export async function restaurarPasta(c, id) {
    return await emConta(c, async (tx) => {
        const { pasta, acesso } = await pastaComAcesso(tx, c, id, true);
        exigir(acesso, "restaurar", "Só a equipe restaura da lixeira.");
        if (!pasta.lixeira_em)
            throw foraDaLixeira();
        const lote = pasta.lixeira_lote;
        const cadeia = await restaurarCadeia(tx, id);
        const doLote = await tx `
      update tickets.pastas_documentos set lixeira_em = null, lixeira_lote = null
      where lixeira_lote = ${lote} and empresa_cliente_id = ${pasta.empresa_cliente_id} returning id, nome`;
        const docs = await tx `
      update tickets.documentos set lixeira_em = null, lixeira_lote = null, lixeira_por_id = null
      where lixeira_lote = ${lote} and empresa_cliente_id = ${pasta.empresa_cliente_id} returning id, nome`;
        const empresa = pasta.empresa_cliente_id;
        const pastas = [...cadeia, ...doLote];
        await eventos(tx, c, [
            ...pastas.map((p) => ({ empresa, tipo: "pasta_restaurada", alvo: p.id, dados: { nome: p.nome } })),
            ...docs.map((d) => ({ empresa, tipo: "documento_restaurado", alvo: d.id, dados: { nome: d.nome } })),
        ]);
        return { id, pastas: pastas.length, documentos: docs.length };
    });
}

/** DELETE /pastas-documentos/:id — apaga de vez (só o Dono, só da lixeira) a pasta, as subpastas e os documentos. */
export async function apagarPasta(c, id) {
    return await emConta(c, async (tx) => {
        const { pasta, acesso } = await pastaComAcesso(tx, c, id, true);
        exigir(acesso, "apagarDeVez", "Só o Operador apaga de vez.");
        if (!pasta.lixeira_em)
            throw foraDaLixeira();
        const sub = await subarvore(tx, id);
        if (sub.some((p) => !p.lixeira_em))
            throw foraDaLixeira();
        const ids = sub.map((p) => p.id);
        const docs = await tx `
      delete from tickets.documentos where pasta_id in ${tx(ids)} returning id, nome, chave_storage, lixeira_em`;
        await tx `delete from tickets.pastas_documentos where id in ${tx(ids)}`;
        const empresa = pasta.empresa_cliente_id;
        await eventos(tx, c, [
            ...docs.map((d) => ({ empresa, tipo: "documento_apagado", alvo: d.id, dados: { nome: d.nome } })),
            ...sub.map((p) => ({ empresa, tipo: "pasta_apagada", alvo: p.id, dados: { nome: p.nome } })),
        ]);
        // Dentro da transação: se o Storage falhar, nada é apagado do banco e o Operador tenta de novo.
        await apagarObjetos(BUCKET, docs.map((d) => d.chave_storage).filter(Boolean));
        return { id, pastas: sub.length, documentos: docs.length };
    });
}

// ---------------------------------------------------------------- documentos

/** POST /pastas-documentos/:id/arquivos — multipart, campo "arquivo" (até 10). */
export async function enviarDocumentos(c, pastaId, req) {
    recusarToken(c);
    const arquivos = await lerArquivos(req);
    return await emConta(c, async (tx) => {
        const { pasta, acesso } = await pastaComAcesso(tx, c, pastaId);
        if (pasta.lixeira_em)
            throw pastaNaoEncontrada();
        exigir(acesso, "enviar", "Você não pode enviar documentos para esta empresa.");
        await validarArquivos(arquivos, await limiteDaConta(tx, c.contaId));
        const criados = [];
        for (const a of arquivos) {
            const nomeOk = validarNome(a.name, { max: NOME_DOCUMENTO_MAX });
            const nome = nomeOk.ok ? nomeOk.valor : a.name.replace(/[\\/\u0000-\u001f\u007f]/g, "_").trim().slice(-NOME_DOCUMENTO_MAX) || "arquivo";
            const id = crypto.randomUUID();
            const [d] = await tx `
        insert into tickets.documentos (id, conta_id, empresa_cliente_id, pasta_id, nome, tamanho_bytes, tipo_mime, enviado_por_id)
        values (${id}, ${c.contaId}, ${pasta.empresa_cliente_id}, ${pastaId}, ${nome}, ${a.size}, ${a.type}, ${c.usuario.id})
        returning *`;
            await gravarArquivo(tx, c.contaId, id, Buffer.from(await a.arrayBuffer()));
            criados.push(saidaDocumento({ ...d, enviado_por_nome: c.usuario.nome }));
        }
        await eventos(tx, c, criados.map((d) => ({
            empresa: pasta.empresa_cliente_id, tipo: "documento_criado", alvo: d.id,
            dados: { nome: d.nome, pasta_id: pastaId, tamanho_bytes: d.tamanho_bytes, tipo_mime: d.tipo_mime },
        })));
        return { status: 201, corpo: { dados: criados } };
    });
}

/** GET /documentos/:id/link — link assinado de 5 minutos para baixar. */
export async function linkDocumento(c, id, origem) {
    return await emConta(c, async (tx) => {
        const { documento } = await documentoComAcesso(tx, c, id);
        const [noBanco] = await tx `select 1 from tickets.documentos_arquivos where conta_id = ${c.contaId} and documento_id = ${id}`;
        if (!noBanco) // ainda só no Storage
            return { ...await linkAssinado(BUCKET, documento.chave_storage, documento.nome), nome: documento.nome };
        return {
            url: `${origem}/api/v1/documentos/${id}/arquivo?token=${await emitirLinkDocumento(c.contaId, id, VALIDADE_URL_SEG)}`,
            expira_em: new Date(Date.now() + VALIDADE_URL_SEG * 1000).toISOString(),
            nome: documento.nome,
        };
    });
}

/** GET /documentos/:id/arquivo?token= — baixa o arquivo. Sem sessão: vale o token do link, só deste documento. */
export async function baixarDocumento(id, token) {
    const contaId = await lerLinkDocumento(token, id);
    const a = await comConta(contaId, async (tx) => (await tx `
    select d.nome, d.tipo_mime, a.conteudo, a.compressao, a.tamanho_original, a.sha256
    from tickets.documentos d join tickets.documentos_arquivos a on a.conta_id = d.conta_id and a.documento_id = d.id
    where d.id = ${id}`)[0]);
    if (!a)
        throw documentoNaoEncontrado();
    return new Response(await descompactar(a), {
        headers: {
            "Content-Type": a.tipo_mime,
            // attachment, nosniff e sandbox: o navegador baixa, nunca abre como página (defesa contra script).
            "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(a.nome).replace(/['()*]/g, (x) => `%${x.charCodeAt(0).toString(16).toUpperCase()}`)}`,
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "sandbox; default-src 'none'",
            "Cache-Control": "private, no-store",
            "Referrer-Policy": "no-referrer",
        },
    });
}

/** PATCH /documentos/:id { nome?, pasta_id? } — renomear ou mover (cliente da empresa, gerenciar ou responsável). */
export async function alterarDocumento(c, id, corpo) {
    recusarToken(c);
    const nome = corpo.nome === undefined ? undefined : nomeDoCorpo(corpo, "nome", NOME_DOCUMENTO_MAX);
    const pastaId = corpo.pasta_id === undefined ? undefined : uuid(corpo, "pasta_id", true);
    if (corpo.pasta_id === null)
        throw invalido("pasta_id", "Todo documento fica numa pasta.");
    if (nome === undefined && pastaId === undefined)
        throw invalido("corpo", "Nada para alterar.");
    return await emConta(c, async (tx) => {
        const { documento: d, acesso } = await documentoComAcesso(tx, c, id, true);
        if (d.lixeira_em)
            throw documentoNaoEncontrado();
        exigir(acesso, "organizarDocumentos", "Você não pode alterar documentos desta empresa.");
        const mudancas = {};
        const lista = [];
        if (nome !== undefined && nome !== d.nome) {
            mudancas.nome = nome;
            lista.push({ empresa: d.empresa_cliente_id, tipo: "documento_renomeado", alvo: id, dados: { nome_anterior: d.nome, nome } });
        }
        if (pastaId !== undefined && pastaId !== d.pasta_id) {
            await destinoValido(tx, d.empresa_cliente_id, pastaId);
            mudancas.pasta_id = pastaId;
            lista.push({ empresa: d.empresa_cliente_id, tipo: "documento_movido", alvo: id, dados: { pasta_anterior: d.pasta_id, pasta_id: pastaId } });
        }
        let atual = d;
        if (lista.length) {
            [atual] = await tx `update tickets.documentos set ${tx(mudancas)} where id = ${id} returning *`;
            await eventos(tx, c, lista);
        }
        const [u] = atual.enviado_por_id ? await tx `select nome from tickets.usuarios where id = ${atual.enviado_por_id}` : [];
        return saidaDocumento({ ...atual, enviado_por_nome: u?.nome });
    });
}

/** POST /documentos/:id/lixeira — manda o documento para a lixeira. */
export async function documentoParaLixeira(c, id) {
    return await emConta(c, async (tx) => {
        const { documento: d, acesso } = await documentoComAcesso(tx, c, id, true);
        if (d.lixeira_em)
            throw documentoNaoEncontrado();
        exigir(acesso, "organizarDocumentos", "Você não pode mandar documentos desta empresa para a lixeira.");
        const lote = crypto.randomUUID();
        await tx `update tickets.documentos set lixeira_em = now(), lixeira_lote = ${lote}, lixeira_por_id = ${c.usuario.id} where id = ${id}`;
        await eventos(tx, c, [{ empresa: d.empresa_cliente_id, tipo: "documento_lixeira", alvo: id, dados: { nome: d.nome, lote } }]);
        return { id, lote };
    });
}

/** POST /documentos/:id/restaurar — restaura o documento e as pastas acima dele que estiverem na lixeira. */
export async function restaurarDocumento(c, id) {
    return await emConta(c, async (tx) => {
        const { documento: d, acesso } = await documentoComAcesso(tx, c, id, true);
        exigir(acesso, "restaurar", "Só a equipe restaura da lixeira.");
        if (!d.lixeira_em)
            throw foraDaLixeira();
        const cadeia = await restaurarCadeia(tx, d.pasta_id);
        await tx `update tickets.documentos set lixeira_em = null, lixeira_lote = null, lixeira_por_id = null where id = ${id}`;
        await eventos(tx, c, [
            ...cadeia.map((p) => ({ empresa: d.empresa_cliente_id, tipo: "pasta_restaurada", alvo: p.id, dados: { nome: p.nome } })),
            { empresa: d.empresa_cliente_id, tipo: "documento_restaurado", alvo: id, dados: { nome: d.nome } },
        ]);
        return { id, pastas_restauradas: cadeia.length };
    });
}

/** DELETE /documentos/:id — apaga de vez (só o Dono, só da lixeira): linha, arquivo e evento. */
export async function apagarDocumento(c, id) {
    return await emConta(c, async (tx) => {
        const { documento: d, acesso } = await documentoComAcesso(tx, c, id, true);
        exigir(acesso, "apagarDeVez", "Só o Operador apaga de vez.");
        if (!d.lixeira_em)
            throw foraDaLixeira();
        await tx `delete from tickets.documentos where id = ${id}`;
        await eventos(tx, c, [{ empresa: d.empresa_cliente_id, tipo: "documento_apagado", alvo: id, dados: { nome: d.nome } }]);
        await apagarObjetos(BUCKET, [d.chave_storage].filter(Boolean));
        return { id, apagado: true };
    });
}

// ---------------------------------------------------------------- modelo de pastas (só o Dono)

function exigirDono(c) {
    recusarToken(c);
    if (c.usuario?.papel !== PAPEL_DONO)
        throw semPermissao("Só o Operador cuida do modelo de pastas.");
}

const saidaModelo = (m) => ({ id: m.id, pai_id: m.pai_id, nome: m.nome, ordem: m.ordem, criado_em: m.criado_em });

async function modeloAtivo(tx, id, travar = false) {
    const [m] = await tx `
    select * from tickets.pastas_modelo where id = ${id} and arquivada_em is null ${travar ? tx `for update` : tx ``}`;
    if (!m)
        throw naoEncontrado("Pasta do modelo não encontrada.");
    return m;
}

/** GET /documentos/modelo — árvore do modelo e quantas empresas clientes ele alcança. */
export async function verModelo(c) {
    exigirDono(c);
    return await emConta(c, async (tx) => {
        const pastas = await tx `select id, pai_id, nome, ordem, criado_em from tickets.pastas_modelo where arquivada_em is null`;
        const [n] = await tx `select count(*)::int as total from tickets.empresas_clientes`;
        return { pastas: arvoreDoModelo(pastas.map(saidaModelo)), empresas_clientes: n.total };
    });
}

/** POST /documentos/modelo/pastas { nome, pai_id?, ordem? } — cria no modelo e em todas as empresas clientes. */
export async function criarPastaModelo(c, corpo) {
    exigirDono(c);
    const nome = nomeDoCorpo(corpo, "nome", NOME_PASTA_MAX);
    const paiId = uuid(corpo, "pai_id") ?? null;
    if (corpo.ordem !== undefined && !Number.isInteger(corpo.ordem))
        throw invalido("ordem", "A ordem precisa ser um número inteiro.");
    return await emConta(c, async (tx) => {
        if (paiId)
            await modeloAtivo(tx, paiId);
        let ordem = corpo.ordem;
        if (ordem === undefined) {
            const [o] = await tx `
        select coalesce(max(ordem), 0) + 1 as proxima from tickets.pastas_modelo
        where arquivada_em is null and pai_id is not distinct from ${paiId}::uuid`;
            ordem = o.proxima;
        }
        const [m] = await tx `
      insert into tickets.pastas_modelo (conta_id, pai_id, nome, ordem)
      values (${c.contaId}, ${paiId}, ${nome}, ${ordem}) returning *`;
        const [r] = await tx `select tickets.materializar_modelo(${c.contaId}, null, ${c.usuario.id}) as criadas`;
        return { status: 201, corpo: { ...saidaModelo(m), pastas_criadas: r.criadas } };
    });
}

/** PATCH /documentos/modelo/pastas/:id { nome?, pai_id?, ordem? } — vale para todas as empresas clientes. */
export async function alterarPastaModelo(c, id, corpo) {
    exigirDono(c);
    const nome = corpo.nome === undefined ? undefined : nomeDoCorpo(corpo, "nome", NOME_PASTA_MAX);
    const mover = corpo.pai_id !== undefined;
    const paiId = mover ? uuid(corpo, "pai_id") ?? null : undefined;
    if (corpo.ordem !== undefined && !Number.isInteger(corpo.ordem))
        throw invalido("ordem", "A ordem precisa ser um número inteiro.");
    if (nome === undefined && !mover && corpo.ordem === undefined)
        throw invalido("corpo", "Nada para alterar.");
    return await emConta(c, async (tx) => {
        const m = await modeloAtivo(tx, id, true);
        const renomear = nome !== undefined && nome !== m.nome;
        const moverDeFato = mover && paiId !== (m.pai_id ?? null);
        if (moverDeFato && paiId) {
            await modeloAtivo(tx, paiId);
            const todas = await tx `select id, pai_id from tickets.pastas_modelo where arquivada_em is null`;
            if (criaCiclo(todas, id, paiId))
                throw movimentoInvalido();
        }
        const mudancas = {};
        if (renomear)
            mudancas.nome = nome;
        if (moverDeFato)
            mudancas.pai_id = paiId;
        if (corpo.ordem !== undefined)
            mudancas.ordem = corpo.ordem;
        if (!Object.keys(mudancas).length)
            return saidaModelo(m);
        const [novo] = await tx `update tickets.pastas_modelo set ${tx(mudancas)} where id = ${id} returning *`;
        if (renomear || moverDeFato) {
            // Garante as pastas reais do modelo (inclusive do novo pai) em todas as empresas antes de conferir.
            await tx `select tickets.materializar_modelo(${c.contaId}, null, ${c.usuario.id})`;
            const novoNome = novo.nome;
            const novoPai = novo.pai_id;
            const colisoes = await tx `
        select distinct e.nome
        from tickets.pastas_documentos p
        join tickets.empresas_clientes e on e.id = p.empresa_cliente_id
        join tickets.pastas_documentos o
          on o.empresa_cliente_id = p.empresa_cliente_id and o.id <> p.id and o.lixeira_em is null
         and lower(o.nome) = lower(${novoNome})
         and o.pai_id is not distinct from (
           case when ${moverDeFato}::boolean
             then (select x.id from tickets.pastas_documentos x
                   where x.empresa_cliente_id = p.empresa_cliente_id and x.modelo_id = ${novoPai}::uuid)
             else p.pai_id end)
        where p.modelo_id = ${id}
        order by e.nome`;
            if (colisoes.length)
                throw nomeEmUso(`Já existe uma pasta com esse nome nesse lugar nas empresas: ${listaDeNomes(colisoes.map((x) => x.nome))}. Renomeie ou mova essas pastas antes.`);
            const antes = await tx `select id, nome, pai_id from tickets.pastas_documentos where modelo_id = ${id}`;
            const depois = await tx `
        update tickets.pastas_documentos p set
          nome = ${novoNome},
          pai_id = case when ${moverDeFato}::boolean
            then (select x.id from tickets.pastas_documentos x
                  where x.empresa_cliente_id = p.empresa_cliente_id and x.modelo_id = ${novoPai}::uuid)
            else p.pai_id end
        where p.modelo_id = ${id}
        returning p.id, p.empresa_cliente_id, p.nome, p.pai_id`;
            const anterior = new Map(antes.map((a) => [a.id, a]));
            const lista = [];
            for (const d of depois) {
                const a = anterior.get(d.id);
                if (a && a.nome !== d.nome)
                    lista.push({ empresa: d.empresa_cliente_id, tipo: "pasta_renomeada", alvo: d.id, dados: { nome_anterior: a.nome, nome: d.nome, modelo_id: id } });
                if (a && (a.pai_id ?? null) !== (d.pai_id ?? null))
                    lista.push({ empresa: d.empresa_cliente_id, tipo: "pasta_movida", alvo: d.id, dados: { pai_anterior: a.pai_id, pai_id: d.pai_id, modelo_id: id } });
            }
            await eventos(tx, c, lista);
        }
        return saidaModelo(novo);
    });
}

/** POST /documentos/modelo/pastas/:id/arquivar — tira a pasta (e as subpastas) do modelo. */
export async function arquivarPastaModelo(c, id) {
    exigirDono(c);
    return await emConta(c, async (tx) => {
        await modeloAtivo(tx, id, true);
        const [r] = await tx `select tickets.arquivar_pasta_modelo(${c.contaId}, ${id}, ${c.usuario.id}) as resultado`;
        if (!r.resultado)
            throw naoEncontrado("Pasta do modelo não encontrada.");
        return { id, ...r.resultado };
    });
}
