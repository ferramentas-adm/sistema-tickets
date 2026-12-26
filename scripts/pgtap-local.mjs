// Testes do banco (pgTAP) sem Docker e sem nuvem: sobe um Postgres temporário na memória, aplica as migrations e o seed e roda
// supabase/tests/database/*.sql. Uso, na raiz do projeto: npm run test:db:local [-- parte-do-nome]
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import * as mod from "@electric-sql/pglite-pgtap";
const raiz = ".", filtro = process.argv[2] ?? "";
const DO_SUPABASE = readFileSync("e2e/servidor.mjs", "utf8").match(/const DO_SUPABASE = `([\s\S]*?)`;/)[1];
const db = new PGlite({ extensions: { pgtap: mod.pgtap } });
await db.exec(DO_SUPABASE);
const m = `${raiz}/supabase/migrations`;
for (const f of readdirSync(m).filter((x) => x.endsWith(".sql")).sort())
  await db.exec(readFileSync(`${m}/${f}`, "utf8").replace(/create extension if not exists (pg_cron|pg_net)[^;]*;/g, ""));
await db.exec(readFileSync(`${raiz}/supabase/seed.sql`, "utf8"));
const t = `${raiz}/supabase/tests/database`;
let ruins = 0, bons = 0;
for (const f of readdirSync(t).filter((x) => x.endsWith(".sql") && x.includes(filtro)).sort()) {
  let linhas = [];
  try {
    const r = await db.exec(readFileSync(`${t}/${f}`, "utf8"));
    linhas = r.flatMap((x) => x.rows.flatMap((l) => Object.values(l))).filter((v) => typeof v === "string").flatMap((v) => v.split("\n"));
  } catch (e) { console.log(`${f}: PAROU: ${e.message}`); ruins++; await db.exec("rollback").catch(() => {}); continue; }
  const nao = linhas.filter((l) => /^not ok/.test(l)), ok = linhas.filter((l) => /^ok/.test(l)).length;
  bons += ok; ruins += nao.length;
  console.log(`${f}: ${ok} ok, ${nao.length} falhas`);
  if (nao.length) console.log(linhas.filter((l) => /^(not ok|#)/.test(l)).slice(0, 16).map((l) => "   " + l).join("\n"));
}
console.log(`total: ${bons} ok, ${ruins} falhas`);
process.exit(ruins ? 1 : 0);
