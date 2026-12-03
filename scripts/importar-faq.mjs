// Importa o FAQ (produtos + artigos) de um arquivo JSON pela API: POST /artigos/importar.
// Reimportar atualiza pelos códigos (C-01, M-01...), sem duplicar.
//
// Uso:
//   TICKETS_API_URL=http://127.0.0.1:44321/functions/v1/api/v1 TICKETS_TOKEN_CONTA=<token da conta> \
//     node scripts/importar-faq.mjs [dados/faq-grupo-silva.json]
//
// No PowerShell:
//   $env:TICKETS_API_URL = "..."; $env:TICKETS_TOKEN_CONTA = "..."; node scripts/importar-faq.mjs
//
// O token da conta nunca vai para o repositório: passe por variável de ambiente.
import fs from "node:fs";

const arquivo = process.argv[2] ?? "dados/faq-grupo-silva.json";
const base = process.env.TICKETS_API_URL;
const token = process.env.TICKETS_TOKEN_CONTA;
if (!base || !token) {
  console.error("Defina TICKETS_API_URL e TICKETS_TOKEN_CONTA.");
  process.exit(1);
}

const { produtos, artigos } = JSON.parse(fs.readFileSync(arquivo, "utf8"));
const r = await fetch(`${base.replace(/\/$/, "")}/artigos/importar`, {
  method: "POST",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify({ produtos, artigos }),
});
const corpo = await r.text();
if (!r.ok) {
  console.error(`Falhou (${r.status}): ${corpo}`);
  process.exit(1);
}
const res = JSON.parse(corpo);
const rascunhos = artigos.filter((a) => !a.publicado).length;
console.log(`FAQ importado: ${res.importados} artigos (${rascunhos} como rascunho "a validar") e ${res.produtos} produtos.`);
