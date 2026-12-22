// Conferência do conteúdo dos anexos (não confia no tipo que o navegador do cliente declara).
import { test } from "node:test";
import assert from "node:assert/strict";
import { conteudoConfere } from "../../compartilhado/arquivos.js";

const bytes = (...b) => Uint8Array.from(b);
const texto = (s) => new TextEncoder().encode(s);

test("imagens de verdade passam pela assinatura do arquivo", () => {
    assert.equal(conteudoConfere("image/png", "a.png", bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)), true);
    assert.equal(conteudoConfere("image/jpeg", "a.jpg", bytes(0xff, 0xd8, 0xff, 0xe0)), true);
    assert.equal(conteudoConfere("image/gif", "a.gif", texto("GIF89a")), true);
    assert.equal(conteudoConfere("image/webp", "a.webp", texto("RIFF\0\0\0\0WEBP")), true);
});

test("SVG é sempre recusado, mesmo com outro nome", () => {
    const svg = texto('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    assert.equal(conteudoConfere("image/svg+xml", "a.svg", svg), false);
    assert.equal(conteudoConfere("image/png", "a.png", svg), false);
});

test("HTML disfarçado de imagem ou de texto é recusado", () => {
    assert.equal(conteudoConfere("image/png", "foto.png", texto("<html><script>alert(1)</script></html>")), false);
    assert.equal(conteudoConfere("text/plain", "log.txt", texto("  <!DOCTYPE html><html></html>")), false);
    assert.equal(conteudoConfere("text/plain", "p.html", texto("oi")), false);
    assert.equal(conteudoConfere("text/csv", "a.csv", texto("<script>alert(1)</script>")), false);
});

test("texto, CSV, PDF, Office e vídeo comuns passam", () => {
    assert.equal(conteudoConfere("text/plain", "log.txt", texto("conteudo de teste\nlinha 2")), true);
    assert.equal(conteudoConfere("text/csv", "a.csv", texto("nome;email\nAna;ana@x.com")), true);
    assert.equal(conteudoConfere("application/vnd.ms-excel", "a.csv", texto("nome;email")), true); // Windows manda CSV assim
    assert.equal(conteudoConfere("application/pdf", "a.pdf", texto("%PDF-1.7")), true);
    assert.equal(conteudoConfere("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "a.docx", bytes(0x50, 0x4b, 0x03, 0x04)), true);
    assert.equal(conteudoConfere("application/msword", "a.doc", bytes(0xd0, 0xcf, 0x11, 0xe0)), true);
    assert.equal(conteudoConfere("video/mp4", "a.mp4", bytes(0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70)), true);
    assert.equal(conteudoConfere("video/webm", "a.webm", bytes(0x1a, 0x45, 0xdf, 0xa3)), true);
});

test("assinatura que não bate com o tipo declarado é recusada", () => {
    assert.equal(conteudoConfere("application/pdf", "a.pdf", texto("não é pdf")), false);
    assert.equal(conteudoConfere("image/jpeg", "a.jpg", bytes(0x89, 0x50, 0x4e, 0x47)), false);
    assert.equal(conteudoConfere("text/plain", "a.txt", bytes(0x4d, 0x5a, 0x00, 0x00)), false); // binário com NUL
    assert.equal(conteudoConfere("image/x-icon", "a.ico", bytes(0, 0, 1, 0)), false); // tipo de imagem não previsto
});

