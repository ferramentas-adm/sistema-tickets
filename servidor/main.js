// Sobe o servidor Express da API de tickets.
//   npm run dev     → node --watch (reinicia ao salvar)
//   npm start       → produção
//   Depurar no VS Code: "Run and Debug" › "servidor" (.vscode/launch.json) ou node --inspect servidor/main.js
//
// Variáveis em servidor/.env (modelo: servidor/.env.example). Nunca commitar o .env.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const aqui = dirname(fileURLToPath(import.meta.url));
const arquivoEnv = join(aqui, ".env");
if (existsSync(arquivoEnv)) process.loadEnvFile(arquivoEnv);

// Importa depois de carregar o .env: db.js lê SUPABASE_DB_URL ao ser carregado.
const { default: express } = await import("express");
const { criarApp } = await import("./index.js");
const { processarFilaEmails } = await import("./rotas/emails.js");
const { preencherPendentes } = await import("./rotas/cnpj.js");
const { sincronizarHelum } = await import("./helum.js");
const { cabecalhosDasTelas } = await import("./cabecalhos.js");
const { sql } = await import("./db.js");

const app = criarApp();

// Telas já compiladas (npm run web:build) servidas pelo mesmo servidor, se existirem.
const telas = join(aqui, "..", "web", "dist");
if (existsSync(telas)) {
  app.use(cabecalhosDasTelas);
  app.use(express.static(telas));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(join(telas, "index.html")));
}

const porta = Number(process.env.PORT || 3000);
const servidor = app.listen(porta, () => {
  console.log(`API de tickets em http://127.0.0.1:${porta}/api/v1 (saúde: /api/v1/saude)`);
});

// A hospedagem manda SIGTERM ao trocar de versão: termina os pedidos em andamento, fecha o banco e sai.
process.once("SIGTERM", () => {
  servidor.close(() => sql.end({ timeout: 5 }).finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 10_000).unref();
});

// Envio de e-mails pelo Node. Útil quando o pg_cron do Supabase não alcança este servidor
// (ex.: rodando no computador). Ligue com EMAIL_ENVIO_NODE_SEGUNDOS=60.
const intervalo = Number(process.env.EMAIL_ENVIO_NODE_SEGUNDOS || 0);
if (intervalo > 0) {
  setInterval(() => {
    processarFilaEmails().catch((e) => console.error("erro_fila_emails", e instanceof Error ? e.message : String(e)));
  }, intervalo * 1000);
  console.log(`Envio de e-mails pelo Node a cada ${intervalo}s.`);
}

// Preenchimento dos dados da Receita (CNPJ sem dados) pelo Node, enquanto a API não tem endereço
// público para o pg_cron chamar POST /interno/cnpj/revalidar. Ligue com CNPJ_REVALIDAR_NODE_HORAS=24.
const horasCnpj = Number(process.env.CNPJ_REVALIDAR_NODE_HORAS || 0);
if (horasCnpj > 0) {
  const rodar = () => preencherPendentes().catch((e) => console.error("erro_preencher_cnpj", e instanceof Error ? e.message : String(e)));
  setTimeout(rodar, 60_000);
  setInterval(rodar, horasCnpj * 3_600_000);
  console.log(`Preenchimento de CNPJ pelo Node a cada ${horasCnpj}h.`);
}

// Cliente top no Helum pelo Node, enquanto o pg_cron não alcança este servidor (POST /interno/helum/sincronizar).
// Ligue com HELUM_SINCRONIZAR_NODE_MINUTOS=15. Sem HELUM_API_URL, não faz nada.
const minutosHelum = Number(process.env.HELUM_SINCRONIZAR_NODE_MINUTOS || 0);
if (minutosHelum > 0) {
  setInterval(() => {
    sincronizarHelum().catch((e) => console.error("erro_helum", e instanceof Error ? e.message : String(e)));
  }, minutosHelum * 60_000);
  console.log(`Cliente top no Helum pelo Node a cada ${minutosHelum} min.`);
}
