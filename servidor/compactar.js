// Compressão sem perda dos documentos das empresas clientes (tickets.documentos_arquivos).
// Usada pela API (rotas/documentos.js) e por scripts/comprimir-documentos.mjs.
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { brotliCompress, brotliDecompress, constants } from "node:zlib";

const comprimir = promisify(brotliCompress);
const descomprimir = promisify(brotliDecompress);
// Nível 5: em 20 MB de texto, quase o mesmo ganho do nível 9 em um quarto do tempo.
const NIVEL = 5;

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest();

/** Bytes do arquivo → colunas de documentos_arquivos. JPG, vídeo e afins já vêm comprimidos: ficam como vieram. */
export async function compactar(bytes) {
    const menor = await comprimir(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: NIVEL, [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length } });
    const vale = menor.length < bytes.length;
    return { conteudo: vale ? menor : bytes, compressao: vale ? "brotli" : "nenhuma", tamanho_original: bytes.length, sha256: sha256(bytes) };
}

/** Linha de documentos_arquivos → bytes originais, conferidos pelo SHA-256. */
export async function descompactar(a) {
    const bytes = a.compressao === "brotli"
        ? await descomprimir(a.conteudo, { maxOutputLength: Math.max(1, Number(a.tamanho_original)) })
        : a.conteudo;
    if (!sha256(bytes).equals(a.sha256))
        throw new Error("documento_corrompido");
    return bytes;
}

/** Grava o arquivo de um documento. false = o documento já tinha arquivo no banco (nada muda). */
export async function gravarArquivo(tx, contaId, documentoId, bytes) {
    const a = await compactar(bytes);
    const r = await tx `
    insert into tickets.documentos_arquivos (conta_id, documento_id, conteudo, compressao, tamanho_original, sha256)
    values (${contaId}, ${documentoId}, ${a.conteudo}, ${a.compressao}, ${a.tamanho_original}, ${a.sha256})
    on conflict do nothing`;
    return r.count === 1;
}
