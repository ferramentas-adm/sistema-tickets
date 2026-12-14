// Todo código de erro que a API devolve precisa estar na tabela de erros do guia de integração
// (docs/guia-integracao.html, seção "Tabela de erros"), para quem integra não ficar com dúvida.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function arquivos(dir) {
    return readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? arquivos(p) : p.endsWith(".js") ? [p] : [];
    });
}

test("todo código de erro da API está na tabela de erros do guia", () => {
    const codigos = new Set();
    for (const f of [...arquivos("servidor"), ...arquivos("compartilhado")]) {
        const texto = readFileSync(f, "utf8");
        for (const m of texto.matchAll(/(?:ErroApi|respostaErro)\(\s*\d{3},\s*"([a-z_]+)"/g))
            codigos.add(m[1]);
    }
    assert.ok(codigos.size > 10, "esperava encontrar os códigos de erro no código da API");
    const guia = readFileSync("docs/guia-integracao.html", "utf8");
    const tabela = guia.slice(guia.indexOf("Tabela de erros</h2>"), guia.indexOf("</table>", guia.indexOf("Tabela de erros</h2>")));
    const faltando = [...codigos].filter((c) => !tabela.includes(`<code>${c}</code>`)).sort();
    assert.deepEqual(faltando, [], `Códigos sem documentação na tabela de erros: ${faltando.join(", ")}`);
});

