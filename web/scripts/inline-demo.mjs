// Junta o JS e o CSS do build da demonstração dentro de um único HTML:
// web/dist-demo/demo.html → web/dist-demo/sistema-tickets-demonstracao.html
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = "dist-demo";
let html = readFileSync(join(dir, "demo.html"), "utf8");

html = html.replace(/<link rel="stylesheet"[^>]*href="\.?\/?([^"]+\.css)"[^>]*>/g, (_m, arquivo) =>
  `<style>\n${readFileSync(join(dir, arquivo), "utf8")}\n</style>`);

html = html.replace(/<script type="module"[^>]*src="\.?\/?([^"]+\.js)"[^>]*><\/script>/g, (_m, arquivo) => {
  const js = readFileSync(join(dir, arquivo), "utf8").replaceAll("</script", "<\\/script");
  return `<script type="module">\n${js}\n</script>`;
});

if (/src="\.?\/?assets\//.test(html) || /href="\.?\/?assets\//.test(html)) {
  throw new Error("Sobrou referência a arquivo externo no HTML da demonstração.");
}
const saida = join(dir, "sistema-tickets-demonstracao.html");
writeFileSync(saida, html);
console.log(`Gerado ${saida} (${(Buffer.byteLength(html) / 1024).toFixed(0)} KB)`);
