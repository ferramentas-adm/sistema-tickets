// Sobe a API (servidor/main.js, com --watch) apontando para o Supabase LOCAL (Docker), sem mexer no
// servidor/.env, que continua apontando para a nuvem. As variáveis do ambiente têm prioridade sobre o .env.
// Pré-requisito: npm run db:start (Docker Desktop ligado).
// Uso: npm run dev:local
import { spawn, spawnSync } from "node:child_process";

const status = spawnSync("npx supabase status -o env", { encoding: "utf8", shell: true });
const local = Object.fromEntries(
  (status.stdout ?? "").split(/\r?\n/)
    .map((l) => l.match(/^([A-Z_]+)="?(.*?)"?$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
if (!local.DB_URL || !local.API_URL) {
  console.error("Supabase local fora do ar. Ligue o Docker Desktop e rode: npm run db:start");
  process.exit(1);
}

const env = {
  ...process.env,
  SUPABASE_DB_URL: local.DB_URL,
  SUPABASE_URL: local.API_URL,
  SUPABASE_PUBLISHABLE_KEY: local.PUBLISHABLE_KEY ?? "",
  SUPABASE_SECRET_KEY: local.SECRET_KEY ?? "",
  // Vazias para não usar as chaves antigas da nuvem, caso estejam no servidor/.env.
  SUPABASE_ANON_KEY: "",
  SUPABASE_SERVICE_ROLE_KEY: "",
  TICKETS_URL_PUBLICA: "",
  // Valor de TESTE do supabase/seed.sql (só ambiente local).
  TICKETS_CRON_SEGREDO: "cron_local_teste_0123456789abcdef0123",
  // E-mails do sistema caem no Mailpit local.
  EMAIL_PROVEDOR: "mailpit",
  EMAIL_MAILPIT_URL: local.MAILPIT_URL ?? "http://127.0.0.1:44324",
  EMAIL_ENVIO_NODE_SEGUNDOS: process.env.EMAIL_ENVIO_NODE_SEGUNDOS ?? "60",
};
console.log(`Supabase local: ${local.API_URL} · e-mails no Mailpit: ${env.EMAIL_MAILPIT_URL}`);
const filho = spawn(process.execPath, ["--watch", "servidor/main.js"], { env, stdio: "inherit" });
filho.on("exit", (codigo) => process.exit(codigo ?? 0));
