// Conferência do conteúdo dos anexos: função pura, usada pela API (Node) e pelos testes (Node).
// O tipo (MIME) vem do navegador do cliente e pode ser falso; por isso olhamos os primeiros
// bytes do arquivo (a "assinatura") antes de aceitar. SVG e HTML nunca entram: rodam script
// quando alguém abre o anexo no navegador.

/** Extensões que o navegador abre como página (risco de script), além das executáveis. */
export const EXTENSOES_DE_PAGINA = new Set(["html", "htm", "xhtml", "shtml", "svg", "svgz", "xml", "xsl", "mht", "mhtml", "hta"]);

const comeca = (b, assinatura, deslocamento = 0) => b.length >= deslocamento + assinatura.length && assinatura.every((x, i) => b[deslocamento + i] === x);
const ascii = (s) => [...s].map((ch) => ch.charCodeAt(0));

/** Texto puro: sem byte nulo e sem marcação de página no começo. */
function textoSeguro(b) {
    if (b.includes(0))
        return false;
    const inicio = new TextDecoder().decode(b).trimStart().slice(0, 200).toLowerCase();
    return !/^<(!doctype|html|head|body|script|svg|\?xml|iframe|object|embed)/.test(inicio) && !/<script|<svg|<html/.test(inicio);
}

/**
 * O começo do arquivo bate com o tipo declarado?
 * @param inicio os primeiros bytes do arquivo (512 bastam).
 */
export function conteudoConfere(mime, nome, inicio) {
    const extensao = nome.split(".").pop()?.toLowerCase() ?? "";
    if (EXTENSOES_DE_PAGINA.has(extensao) || mime === "image/svg+xml")
        return false;

    switch (mime) {
        case "image/png": return comeca(inicio, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
        case "image/jpeg": return comeca(inicio, [0xff, 0xd8, 0xff]);
        case "image/gif": return comeca(inicio, ascii("GIF8"));
        case "image/webp": return comeca(inicio, ascii("RIFF")) && comeca(inicio, ascii("WEBP"), 8);
        case "image/bmp": return comeca(inicio, ascii("BM"));
        case "image/heic":
        case "image/heif":
        case "image/avif": return comeca(inicio, ascii("ftyp"), 4);
        case "application/pdf": return comeca(inicio, ascii("%PDF"));
        case "text/plain":
        case "text/csv": return textoSeguro(inicio);
        case "application/msword":
        case "application/vnd.ms-powerpoint":
            return comeca(inicio, [0xd0, 0xcf, 0x11, 0xe0]);
        case "application/vnd.ms-excel":
            // O Windows manda .csv com este tipo.
            return comeca(inicio, [0xd0, 0xcf, 0x11, 0xe0]) || (extensao === "csv" && textoSeguro(inicio));
    }
    if (mime.startsWith("application/vnd.openxmlformats-officedocument.") || mime.startsWith("application/vnd.oasis.opendocument.")) {
        return comeca(inicio, [0x50, 0x4b, 0x03, 0x04]); // são arquivos zip
    }
    if (mime.startsWith("video/")) {
        return comeca(inicio, ascii("ftyp"), 4) || // mp4, mov, 3gp
            comeca(inicio, [0x1a, 0x45, 0xdf, 0xa3]) || // webm, mkv
            (comeca(inicio, ascii("RIFF")) && comeca(inicio, ascii("AVI "), 8));
    }
    return false; // tipo não previsto
}

