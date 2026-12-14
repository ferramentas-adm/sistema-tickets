// Roda os testes pgTAP (supabase/tests/database) direto no banco de SUPABASE_DB_URL (servidor/.env),
// sem Docker. Cada arquivo abre uma transação e termina em rollback: nada fica gravado.
// Uso: npm run test:db:nuvem
import { readFileSync, readdirSync, existsSync } from "node:fs";
import postgres from "postgres";

if (existsSync("servidor/.env")) process.loadEnvFile("servidor/.env");
if (!process.env.SUPABASE_DB_URL) {
  console.error("Defina SUPABASE_DB_URL em servidor/.env.");
  process.exit(1);
}

const sql = postgres(process.env.SUPABASE_DB_URL, { max: 1, onnotice: () => {} });
const pasta = "supabase/tests/database";
let falhas = 0;

/** Junta os textos de todas as linhas de todos os resultados (as linhas TAP do pgTAP). */
function textos(res) {
  const lista = Array.isArray(res) && res.some(Array.isArray) ? res : [res];
  return lista.flatMap((r) => (Array.isArray(r) ? r : []))
    .flatMap((linha) => Object.values(linha).filter((v) => typeof v === "string"));
}

for (const arq of readdirSync(pasta).filter((f) => f.endsWith(".sql")).sort()) {
  let linhas;
  try {
    linhas = textos(await sql.unsafe(readFileSync(`${pasta}/${arq}`, "utf8")));
  } catch (e) {
    linhas = [`not ok - erro: ${e.message}`];
    await sql.unsafe("rollback").catch(() => {});
  }
  const ok = linhas.filter((l) => /^ok /.test(l)).length;
  const ruins = linhas.filter((l) => /^not ok/.test(l) || /Looks like you/.test(l));
  falhas += ruins.length;
  console.log(`${ruins.length ? "✖" : "✔"} ${arq}: ${ok} ok${ruins.map((l) => `\n   ${l}`).join("")}`);
}

await sql.end();
process.exit(falhas ? 1 : 0);
