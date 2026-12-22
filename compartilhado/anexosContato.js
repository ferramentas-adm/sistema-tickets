// Anexos leves da conversa de Contatos: a mesma regra na tela (antes de enviar) e na API.
// A extensão só barra o engano comum: o servidor confere também o conteúdo (compartilhado/arquivos.js).

export const MAX_ANEXOS_CONTATO = 5;
export const MAX_MB_CONTATO = 10;
export const EXTENSOES_IMAGEM = ["png", "jpg", "jpeg", "gif", "webp"];
export const EXTENSOES_CONTATO = [...EXTENSOES_IMAGEM, "pdf", "doc", "docx", "xls", "xlsx", "csv", "txt"];
/** Tipo gravado por extensão: o que o navegador declara varia (o Windows manda .csv como Excel) e pode ser falso. */
export const TIPO_MIME_CONTATO = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", pdf: "application/pdf",
    doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", csv: "text/csv", txt: "text/plain",
};
export const TIPOS_ACEITOS_TEXTO = "imagem, PDF, Word, Excel, CSV e texto";

export const extensaoDe = (nome) => (nome.includes(".") ? nome.split(".").pop().toLowerCase() : "");
export const ehImagem = (nome) => EXTENSOES_IMAGEM.includes(extensaoDe(nome));

/** Por que este arquivo não entra: { status, codigo, mensagem }, ou null quando pode. `limiteMb` é o da conta. */
export function recusaDoAnexo({ name, size }, limiteMb = MAX_MB_CONTATO) {
    const limite = Math.min(limiteMb, MAX_MB_CONTATO);
    if (!EXTENSOES_CONTATO.includes(extensaoDe(name)))
        return { status: 400, codigo: "validacao", mensagem: `${name} não é aceito. Envie ${TIPOS_ACEITOS_TEXTO}.` };
    if (!size)
        return { status: 400, codigo: "validacao", mensagem: `${name} está vazio.` };
    if (size > limite * 1024 * 1024)
        return { status: 413, codigo: "anexo_grande_demais", mensagem: `${name} passa do limite de ${limite} MB.` };
    return null;
}
