// Sobe o sistema inteiro para os testes de tela, sem Docker, sem internet e sem servidor/.env:
//   - um Postgres temporário na memória (PGlite), com todas as migrations e o supabase/seed.sql;
//   - a caixa de entrada, o login e os arquivos do Supabase, imitados na memória (nuvem.mjs);
//   - o servidor Express de verdade, com as telas compiladas de web/dist.
// Quem chama é o Playwright (playwright.config.js). Para olhar à mão: node e2e/servidor.mjs
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import express from "express";
import postgres from "postgres";
import { abrirNuvem } from "./nuvem.mjs";
import { abrirPorta } from "./umPorVez.mjs";
import { DOMINIO_ENTRADA, PORTA_API, PORTA_BANCO, PORTA_CAIXA, SEGREDO_CRON, SEGREDO_SESSAO, SEGREDO_WEBHOOK, URL_BANCO, URL_CAIXA, URL_SITE } from "./ambiente.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const telas = join(raiz, "web", "dist");
if (!existsSync(join(telas, "index.html"))) {
  console.error("Faltam as telas compiladas em web/dist. Rode antes: npm run build");
  process.exit(1);
}

// ---------------------------------------------------------------- banco

/** O que o Supabase dá pronto e as migrations esperam encontrar. */
const DO_SUPABASE = `
  create role anon; create role authenticated; create role service_role;
  create schema extensions; create schema cron; create schema net; create schema vault; create schema storage; create schema auth;
  create function cron.schedule(text, text, text) returns bigint language sql as 'select 1::bigint';
  create function cron.unschedule(text) returns boolean language sql as 'select true';
  create table cron.job (jobid bigint, jobname text, schedule text, active boolean);
  create table cron.job_run_details (jobid bigint, start_time timestamptz, status text, return_message text);
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 1)
    returns bigint language sql as 'select 1::bigint';
  create table vault.secrets (id uuid primary key default gen_random_uuid(), name text, description text, secret text);
  create view vault.decrypted_secrets as select id, name, description, secret as decrypted_secret from vault.secrets;
  create function vault.create_secret(text, text default null, text default '') returns uuid language sql
    as 'insert into vault.secrets (secret, name, description) values ($1, $2, $3) returning id';
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid, bucket_id text, name text);
  create table auth.users (id uuid primary key, email text);`;

const pasta = join(raiz, "supabase", "migrations");
const seed = readFileSync(join(raiz, "supabase", "seed.sql"), "utf8");
const migrations = readdirSync(pasta).filter((x) => x.endsWith(".sql")).sort().map((f) => [f, readFileSync(join(pasta, f), "utf8")]);
// O banco pronto fica guardado: só refaz (uns 20 s) quando muda uma migration, o seed ou o que está aqui em cima.
const pronto = join(tmpdir(), `clivdesk-e2e-${createHash("sha256").update(JSON.stringify([DO_SUPABASE, migrations, seed])).digest("hex").slice(0, 16)}.tar`);
let db;
if (existsSync(pronto))
  db = await PGlite.create({ loadDataDir: new Blob([readFileSync(pronto)]) });
else {
  db = new PGlite();
  await db.exec(DO_SUPABASE);
  for (const [f, sql] of migrations)
    await db.exec(sql.replace(/create extension if not exists (pg_cron|pg_net)[^;]*;/g, "")).catch((e) => { throw new Error(`migration ${f}: ${e.message}`); });
  await db.exec(seed);
  await db.exec("alter role postgres password 'x'");
  const parcial = `${pronto}.${process.pid}`;
  writeFileSync(parcial, Buffer.from(await (await db.dumpDataDir("none")).arrayBuffer()));
  renameSync(parcial, pronto);
}
await new PGLiteSocketServer({ db, port: PORTA_BANCO + 1, host: "127.0.0.1", maxConnections: 20 }).start();
abrirPorta({ porta: PORTA_BANCO, portaDoBanco: PORTA_BANCO + 1 });

// ---------------------------------------------------------------- e-mails, login e arquivos

const sql = postgres(URL_BANCO, { prepare: false, max: 1, onnotice: () => {} });
abrirNuvem({
  porta: PORTA_CAIXA,
  aoCriarLogin: (id, email) => sql`insert into auth.users (id, email) values (${id}, ${email})`,
  aoApagarLogin: (id) => sql`delete from auth.users where id = ${id}`,
});

// ---------------------------------------------------------------- servidor

Object.assign(process.env, {
  TICKETS_DB_URL: URL_BANCO, TICKETS_CRON_SEGREDO: SEGREDO_CRON, TICKETS_SESSAO_SEGREDO: SEGREDO_SESSAO,
  TICKETS_URL_TELAS: URL_SITE, SUPABASE_URL: URL_CAIXA, SUPABASE_SERVICE_ROLE_KEY: "sb_secret_teste", SUPABASE_ANON_KEY: "sb_publishable_teste",
  CNPJ_PROVEDOR: "falso", TICKETS_PROXY_CONFIAVEL: "1", TICKETS_MEMORIA_ENVIOS_MB: "30",
  HELUM_API_URL: "http://127.0.0.1:47999", HELUM_API_CHAVE: "chave_helum_teste", // o Helum falso de tests/api/abertura-email.test.mjs
  EMAIL_PROVEDOR: "mailpit", EMAIL_MAILPIT_URL: URL_CAIXA, EMAIL_REMETENTE: "suporte@clivdesk.example",
  EMAIL_ENTRADA_PROVEDOR: "falso", EMAIL_ENTRADA_DOMINIO: DOMINIO_ENTRADA, EMAIL_WEBHOOK_SEGREDO: SEGREDO_WEBHOOK,
});
for (const k of ["EMAIL_API_KEY", "SUPABASE_DB_URL", "TICKETS_URL_PUBLICA", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"])
  delete process.env[k];
const { criarApp } = await import("../servidor/index.js");
const { cabecalhosDasTelas } = await import("../servidor/cabecalhos.js");
const app = criarApp();
app.use(cabecalhosDasTelas);
app.use(express.static(telas));
app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(join(telas, "index.html")));
app.listen(PORTA_API, "127.0.0.1", () => console.log(`Sistema de teste em ${URL_SITE}`));
