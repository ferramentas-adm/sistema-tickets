// Anexos (escopo 7.8): Supabase Storage em bucket privado, URL assinada e expirável.
import { ErroApi, invalido, naoEncontrado } from "../../compartilhado/http.js";
import { comConta } from "../db.js";
import { autorId, carregarTicket, ehCliente } from "../permissoes.js";
import { conteudoConfere } from "../../compartilhado/arquivos.js";
import { cabecalhosSupabase } from "../supabaseAuth.js";

export const BUCKET = "ticket-anexos";
export const MAX_POR_ENVIO = 10;
export const VALIDADE_URL_SEG = 300;

export const EXTENSOES_BLOQUEADAS = new Set([
    "exe", "bat", "cmd", "com", "msi", "scr", "dll", "ps1", "vbs", "js", "jar", "sh", "apk", "app", "reg", "lnk",
]);

export function tipoAceito(mime) {
    return mime.startsWith("image/") ||
        mime.startsWith("video/") ||
        mime === "application/pdf" ||
        mime === "text/plain" ||
        mime === "text/csv" ||
        mime === "application/msword" ||
        mime === "application/vnd.ms-excel" ||
        mime === "application/vnd.ms-powerpoint" ||
        mime.startsWith("application/vnd.openxmlformats-officedocument.") ||
        mime.startsWith("application/vnd.oasis.opendocument.");
}

export function storage() {
    const base = process.env.SUPABASE_URL;
    const chave = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
    if (!base || !chave)
        throw new ErroApi(500, "configuracao_ausente", "Storage não configurado.");
    // URL que o navegador do usuário consegue abrir (localmente o SUPABASE_URL é interno ao Docker).
    const publica = process.env.TICKETS_URL_PUBLICA || base;
    return { base, chave, publica };
}

function cabecalhos(chave, extra = {}) {
    return { ...cabecalhosSupabase(chave), ...extra };
}

// ---------------------------------------------------------------- ajudantes do Storage
// Também usados por Meus documentos (rotas/documentos.js), com o bucket documentos-clientes.

/** Lê os arquivos do campo "arquivo" (multipart/form-data): de 1 a MAX_POR_ENVIO. */
export async function lerArquivos(req) {
    let form;
    try {
        form = await req.formData();
    }
    catch {
        throw invalido("arquivo", "Envie os arquivos como multipart/form-data no campo arquivo.");
    }
    const arquivos = form.getAll("arquivo").filter((a) => a instanceof File);
    if (arquivos.length === 0)
        throw invalido("arquivo", "Nenhum arquivo enviado no campo arquivo.");
    if (arquivos.length > MAX_POR_ENVIO)
        throw invalido("arquivo", `Máximo de ${MAX_POR_ENVIO} arquivos por envio.`);
    return arquivos;
}

/** Limite por arquivo da conta (tamanho_max_anexo_mb, padrão 20 MB), em bytes. */
export async function limiteDaConta(tx, contaId) {
    const [cfg] = await tx `select tamanho_max_anexo_mb from tickets.configuracoes_conta where conta_id = ${contaId}`;
    return (cfg?.tamanho_max_anexo_mb ?? 20) * 1024 * 1024;
}

/** Tamanho, extensão, tipo e assinatura do conteúdo de cada arquivo; recusa o envio inteiro no primeiro erro. */
export async function validarArquivos(arquivos, limite) {
    for (const a of arquivos) {
        if (a.size > limite) {
            throw new ErroApi(413, "anexo_grande_demais", `O arquivo ${a.name} passa do limite de ${limite / 1024 / 1024} MB.`, "arquivo");
        }
        const extensao = a.name.split(".").pop()?.toLowerCase() ?? "";
        if (EXTENSOES_BLOQUEADAS.has(extensao) || !tipoAceito(a.type)) {
            throw invalido("arquivo", `Tipo de arquivo não aceito: ${a.name}.`);
        }
        // O tipo vem do navegador e pode ser falso: confere a assinatura do arquivo (SVG e HTML nunca entram).
        const inicio = new Uint8Array(await a.slice(0, 512).arrayBuffer());
        if (!conteudoConfere(a.type, a.name, inicio)) {
            throw invalido("arquivo", `O conteúdo de ${a.name} não confere com o tipo do arquivo ou não é aceito.`);
        }
    }
}

/** Grava o arquivo no bucket privado. Só sobrescreve quando quem chama repete o mesmo envio (anexo de e-mail). */
export async function subirObjeto(bucket, chaveStorage, arquivo, sobrescrever = false) {
    const { base, chave } = storage();
    const resp = await fetch(`${base}/storage/v1/object/${bucket}/${chaveStorage}`, {
        method: "POST",
        headers: cabecalhos(chave, { "Content-Type": arquivo.type, "x-upsert": String(sobrescrever) }),
        body: arquivo,
    });
    if (!resp.ok) {
        console.error("erro_storage_upload", resp.status);
        throw new ErroApi(502, "erro_storage", "Não foi possível guardar o arquivo. Tente novamente.");
    }
}

/** Link assinado de 5 minutos, que baixa o arquivo com o nome informado. */
export async function linkAssinado(bucket, chaveStorage, nomeArquivo) {
    const { base, chave, publica } = storage();
    const resp = await fetch(`${base}/storage/v1/object/sign/${bucket}/${chaveStorage}`, {
        method: "POST",
        headers: cabecalhos(chave, { "Content-Type": "application/json" }),
        body: JSON.stringify({ expiresIn: VALIDADE_URL_SEG }),
    });
    if (!resp.ok) {
        console.error("erro_storage_sign", resp.status);
        throw new ErroApi(502, "erro_storage", "Não foi possível gerar o link do arquivo.");
    }
    const { signedURL } = await resp.json();
    return {
        // download: o navegador baixa o arquivo em vez de abri-lo como página (defesa extra contra script).
        url: `${publica}/storage/v1${signedURL}&download=${encodeURIComponent(nomeArquivo)}`,
        expira_em: new Date(Date.now() + VALIDADE_URL_SEG * 1000).toISOString(),
    };
}

/** Apaga objetos do bucket (objeto que já não existe não é erro). */
export async function apagarObjetos(bucket, chaves) {
    if (!chaves.length)
        return;
    const { base, chave } = storage();
    for (let i = 0; i < chaves.length; i += 1000) {
        const resp = await fetch(`${base}/storage/v1/object/${bucket}`, {
            method: "DELETE",
            headers: cabecalhos(chave, { "Content-Type": "application/json" }),
            body: JSON.stringify({ prefixes: chaves.slice(i, i + 1000) }),
        });
        if (!resp.ok) {
            console.error("erro_storage_apagar", resp.status);
            throw new ErroApi(502, "erro_storage", "Não foi possível apagar o arquivo. Tente novamente.");
        }
    }
}

/** POST /tickets/{id}/anexos — multipart/form-data, campo "arquivo" (até 10). */
export async function enviarAnexos(c, ticketId, req) {
    const arquivos = await lerArquivos(req);
    storage(); // falha cedo (500) se o Storage não estiver configurado

    return await comConta(c.contaId, async (tx) => {
        const t = await carregarTicket(tx, c, ticketId);
        if (t.status === "fechado")
            throw new ErroApi(409, "transicao_invalida", "Chamado fechado.");
        await validarArquivos(arquivos, await limiteDaConta(tx, c.contaId));

        const criados = [];
        for (const a of arquivos) {
            const nomeSeguro = a.name.normalize("NFD").replace(/[^A-Za-z0-9._-]/g, "_").slice(-100);
            const chaveStorage = `${c.contaId}/${t.id}/${crypto.randomUUID()}-${nomeSeguro}`;
            await subirObjeto(BUCKET, chaveStorage, a);
            const [anexo] = await tx `
        insert into tickets.ticket_anexos (conta_id, ticket_id, nome_arquivo, chave_storage, tamanho_bytes, tipo_mime, enviado_por_id)
        values (${c.contaId}, ${t.id}, ${a.name.slice(0, 255)}, ${chaveStorage}, ${a.size}, ${a.type}, ${autorId(c)})
        returning id, nome_arquivo, tamanho_bytes, tipo_mime, criado_em`;
            criados.push(anexo);
        }
        // Os anexos ficam soltos até serem ligados a uma mensagem (anexo_ids em POST /tickets/{id}/mensagens).
        return { status: 201, corpo: { dados: criados } };
    });
}

/** GET /anexos/{id} — URL assinada temporária (5 minutos). */
export async function urlDoAnexo(c, id) {
    return await comConta(c.contaId, async (tx) => {
        const [a] = await tx `
      select a.*, m.tipo as tipo_mensagem from tickets.ticket_anexos a
      left join tickets.ticket_mensagens m on m.id = a.mensagem_id
      where a.id = ${id}`;
        if (!a)
            throw naoEncontrado("Anexo não encontrado.");
        await carregarTicket(tx, c, a.ticket_id); // 404 se não pode ver o chamado
        if (ehCliente(c)) {
            if (a.tipo_mensagem === "nota_interna")
                throw naoEncontrado("Anexo não encontrado.");
            if (!a.mensagem_id && a.enviado_por_id !== c.usuario.id)
                throw naoEncontrado("Anexo não encontrado.");
        }

        const link = await linkAssinado(BUCKET, a.chave_storage, a.nome_arquivo);
        return { ...link, nome_arquivo: a.nome_arquivo };
    });
}

