// Roda comandos do Supabase CLI contra o projeto de homologação.
// Lê as variáveis do .env (veja .env.example). Nunca imprime segredos.
//
// Uso: node scripts/homolog.mjs <link|migrations|deploy>
//   link       liga este repositório ao projeto de homologação (uma vez)
//   migrations envia as migrations pendentes (supabase db push) ao projeto ligado
//   deploy     publica a Edge Function api
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

const ref = process.env.SUPABASE_PROJECT_REF_HOMOLOG;
if (!ref || !/^[a-z0-9]+$/.test(ref)) {
  console.error("Defina SUPABASE_PROJECT_REF_HOMOLOG no .env (veja .env.example).");
  process.exit(1);
}

const comandos = {
  link: ["link", "--project-ref", ref],
  // Usa o projeto ligado pelo "link"; a senha do banco vem de SUPABASE_DB_PASSWORD.
  migrations: ["db", "push", "--linked"],
  deploy: ["functions", "deploy", "api", "--project-ref", ref],
};

const acao = process.argv[2];
if (!comandos[acao]) {
  console.error(`Ação inválida. Use: ${Object.keys(comandos).join(" | ")}`);
  process.exit(1);
}

const resultado = spawnSync("npx", ["supabase", ...comandos[acao]], {
  stdio: "inherit",
  shell: process.platform === "win32",
});
process.exit(resultado.status ?? 1);
