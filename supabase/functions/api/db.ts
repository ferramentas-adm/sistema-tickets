// Conexão direta com o Postgres (schema tickets não é exposto pelo PostgREST).
// Toda operação de negócio roda numa transação com o papel tickets_api e a conta do token:
// o RLS garante que nenhuma linha de outra conta é lida ou gravada.
import postgres from "postgres";

// TICKETS_DB_URL substitui a URL padrão quando preciso. Localmente o host injetado
// (supabase_db_<projeto>) tem "_" e o resolvedor do Deno recusa; usa-se o apelido "db".
const url = Deno.env.get("TICKETS_DB_URL") ?? Deno.env.get("SUPABASE_DB_URL");
if (!url) console.error("configuracao_ausente", "SUPABASE_DB_URL não definida");

export const sql = postgres(url ?? "", {
  prepare: false,
  max: 5,
  idle_timeout: 20,
  connection: { application_name: "tickets-api" },
});

export type Tx = postgres.TransactionSql;

/** Transação como tickets_api, com app.conta_id = contaId (sempre vindo do token). */
export async function comConta<T>(contaId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return (await sql.begin(async (tx) => {
    await tx`set local role tickets_api`;
    await tx`select set_config('app.conta_id', ${contaId}, true)`;
    return await fn(tx);
  })) as T;
}

/** Transação como tickets_api sem conta (só para as funções de autenticação). */
export async function semConta<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return (await sql.begin(async (tx) => {
    await tx`set local role tickets_api`;
    return await fn(tx);
  })) as T;
}
