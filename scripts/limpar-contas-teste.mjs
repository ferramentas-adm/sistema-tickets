// Apaga os dados que os testes de integração (tests/api) criam num banco compartilhado (homologação).
//
// O que conta como dado de teste (nada além disso é apagado):
//   - conta criada pela preparação dos testes (tests/api/_ambiente.mjs): nome começando com
//     "Teste automatizado " E slug começando com "teste-automatizado-";
//   - conta cadastrada pelo painel da plataforma por um gestor do produto de teste (nome do gestor
//     começando com "Teste automatizado " e e-mail @exemplo.com, criado por tests/api/_plataforma.mjs);
//   - esses gestores do produto de teste;
//   - identidades do Supabase Auth com e-mail @exemplo.com que só tinham vínculo nessas contas, ou que
//     os testes criaram (user_metadata.teste_automatizado = true) e ficaram sem vínculo nenhum.
// De cada conta sai tudo: linhas de todas as tabelas com conta_id, o segredo do SSO no Vault, os arquivos
// dos buckets ticket-anexos, documentos-clientes e contatos-anexos sob "<conta_id>/". Sai também o cache de CNPJ do
// provedor "falso" (só de teste) que nenhuma conta nem empresa cliente usa.
//
// Uso (nuvem, com o servidor/.env; TESTE_DB_URL, TESTE_SUPABASE_URL e TESTE_SERVICE_ROLE_KEY vencem):
//   node --env-file=servidor/.env scripts/limpar-contas-teste.mjs --dry-run   # só lista
//   node --env-file=servidor/.env scripts/limpar-contas-teste.mjs             # apaga
// Não rode enquanto a suíte estiver rodando: apagaria as contas que ela está usando.
import { pathToFileURL } from "node:url";
import postgres from "postgres";
import { cabecalhosSupabase } from "../servidor/supabaseAuth.js";

export const PREFIXO_NOME = "Teste automatizado ";
export const PREFIXO_SLUG = "teste-automatizado-";
const BUCKETS = ["ticket-anexos", "documentos-clientes", "contatos-anexos"];
const LIKE_NOME = "Teste automatizado %";
const LIKE_SLUG = "teste-automatizado-%";
const LIKE_EMAIL = "%@exemplo.com";

/**
 * Contas de teste, com a origem. Contas fora dos critérios nunca voltam.
 * `ids` restringe as da preparação; `gestores` restringe as do painel às criadas por esses gestores.
 * null = sem restrição (uso do script).
 */
export async function contasDeTeste(sql, { ids = null, gestores = null } = {}) {
  return sql`
    select c.id, c.nome, c.slug, c.sso_segredo_id, c.criado_em,
           case when c.nome like ${LIKE_NOME} and c.slug like ${LIKE_SLUG} then 'preparação' else 'painel da plataforma' end as origem
    from tickets.contas c
    left join tickets.gestores_produto g on g.id = c.criada_por_gestor_id
    where (c.nome like ${LIKE_NOME} and c.slug like ${LIKE_SLUG}
           and (${ids}::uuid[] is null or c.id = any(${ids}::uuid[])))
       or (g.nome like ${LIKE_NOME} and g.email like ${LIKE_EMAIL}
           and (${gestores}::uuid[] is null or g.id = any(${gestores}::uuid[])))
    order by c.criado_em`;
}

/** Gestores do produto de teste (todos, ou só os ids dados). */
export async function gestoresDeTeste(sql, ids = null) {
  return sql`
    select id, auth_id, email, nome from tickets.gestores_produto
    where nome like ${LIKE_NOME} and email like ${LIKE_EMAIL}
      and (${ids}::uuid[] is null or id = any(${ids}::uuid[]))`;
}

async function objetosDasContas(sql, contaIds) {
  if (!contaIds.length) return [];
  const prefixos = contaIds.map((id) => `${id}/%`);
  return sql`
    select bucket_id, name from storage.objects
    where bucket_id = any(${BUCKETS}) and name like any(${prefixos})`;
}

async function apagarObjetos(supabase, objetos) {
  for (const bucket of BUCKETS) {
    const nomes = objetos.filter((o) => o.bucket_id === bucket).map((o) => o.name);
    for (let i = 0; i < nomes.length; i += 1000) {
      const r = await fetch(`${supabase.url}/storage/v1/object/${bucket}`, {
        method: "DELETE",
        headers: { ...cabecalhosSupabase(supabase.chave), "Content-Type": "application/json" },
        body: JSON.stringify({ prefixes: nomes.slice(i, i + 1000) }),
      });
      if (!r.ok) throw new Error(`Storage recusou apagar em ${bucket}: ${r.status}`);
    }
  }
}

async function apagarIdentidade(supabase, id) {
  const r = await fetch(`${supabase.url}/auth/v1/admin/users/${id}`, { method: "DELETE", headers: cabecalhosSupabase(supabase.chave) });
  if (!r.ok && r.status !== 404) throw new Error(`Auth recusou apagar a identidade ${id}: ${r.status}`);
}

/** Tabelas do schema tickets com conta_id (todas, menos as exceções globais). */
async function tabelasComConta(tx) {
  return (await tx`
    select c.relname as tabela from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'tickets' and c.relkind in ('r', 'p')
      and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'conta_id' and not a.attisdropped)
    order by 1`).map((r) => r.tabela);
}

/** Apaga as linhas das contas, respeitando as FKs (repete as tabelas que ainda têm dependentes). */
async function apagarLinhas(tx, contaIds) {
  let pendentes = await tabelasComConta(tx);
  for (let volta = 0; pendentes.length && volta < 30; volta++) {
    const travadas = [];
    for (const tabela of pendentes) {
      try {
        await tx.savepoint(async (sp) => {
          // ticket_eventos é imutável por gatilho: só aqui, e só para estas contas, os gatilhos ficam de fora.
          if (tabela === "ticket_eventos") await sp`set local session_replication_role = replica`;
          await sp`delete from ${sp("tickets." + tabela)} where conta_id = any(${contaIds}::uuid[])`;
          if (tabela === "ticket_eventos") await sp`set local session_replication_role = origin`;
        });
      } catch (e) {
        if (e.code !== "23503") throw e; // só a FK de quem ainda aponta para a linha espera a próxima volta
        travadas.push(tabela);
      }
    }
    pendentes = travadas;
  }
  if (pendentes.length) throw new Error(`Não consegui apagar (FK): ${pendentes.join(", ")}`);
}

/**
 * Apaga contas e gestores de teste e o que é deles.
 * Sem `contas`/`gestores`: tudo o que os critérios acima reconhecem (uso do script).
 * Com eles (uso da preparação dos testes): só esses ids, e ainda assim só se baterem com os critérios.
 * `identidades`: ids do Auth criados pelos testes; sem eles, usa user_metadata.teste_automatizado.
 */
export async function apagarDadosDeTeste({ sql, supabase = null, contas = null, gestores = null, identidades = null, simular = false, log = console.log }) {
  if ((contas === null) !== (gestores === null)) throw new Error("Informe contas e gestores juntos (listas) ou nenhum dos dois.");
  const lista = await contasDeTeste(sql, { ids: contas, gestores });
  const listaGestores = await gestoresDeTeste(sql, gestores);
  const contaIds = lista.map((c) => c.id);
  const objetos = await objetosDasContas(sql, contaIds);

  const authContas = contaIds.length
    ? (await sql`select distinct auth_id from tickets.usuarios where conta_id = any(${contaIds}::uuid[]) and auth_id is not null`).map((r) => r.auth_id)
    : [];
  const authMarcadas = identidades ?? (await sql`
    select id from auth.users where raw_user_meta_data ->> 'teste_automatizado' = 'true' and email like ${LIKE_EMAIL}`).map((r) => r.id);
  const candidatas = [...new Set([...authContas, ...listaGestores.map((g) => g.auth_id), ...authMarcadas].filter(Boolean))];

  if (simular) {
    for (const c of lista) log(`conta  ${c.id}  ${c.nome}  (${c.origem}, ${c.criado_em.toISOString()})`);
    for (const g of listaGestores) log(`gestor ${g.id}  ${g.nome}  ${g.email}`);
    const [{ n: cache }] = await sql`select count(*)::int as n from tickets.cnpj_consultas q where q.fonte = 'falso'
      and not exists (select 1 from tickets.contas c where c.cnpj = q.cnpj)
      and not exists (select 1 from tickets.empresas_clientes e where e.cnpj = q.cnpj)`;
    log(`${lista.length} conta(s), ${listaGestores.length} gestor(es), ${objetos.length} arquivo(s) no Storage, até ${candidatas.length} identidade(s) do Auth, ${cache} CNPJ(s) no cache do provedor falso.`);
    return { contas: lista.length, gestores: listaGestores.length, objetos: objetos.length, identidades: candidatas.length };
  }

  if (objetos.length) {
    if (!supabase) throw new Error("Há arquivos no Storage destas contas: informe a URL e a chave secreta do Supabase.");
    await apagarObjetos(supabase, objetos);
  }

  await sql.begin(async (tx) => {
    const segredos = lista.map((c) => c.sso_segredo_id).filter(Boolean);
    if (contaIds.length) {
      await apagarLinhas(tx, contaIds);
      await tx`delete from tickets.contas where id = any(${contaIds}::uuid[])`;
    }
    if (segredos.length) await tx`delete from vault.secrets where id = any(${segredos}::uuid[])`;
    // Cache de CNPJ: só o que o provedor falso (CNPJ_PROVEDOR=falso, só de teste) gravou e que
    // nenhuma conta nem empresa cliente usa. Inclui CNPJs consultados que nunca viraram cadastro.
    await tx`
      delete from tickets.cnpj_consultas q where q.fonte = 'falso'
        and not exists (select 1 from tickets.contas c where c.cnpj = q.cnpj)
        and not exists (select 1 from tickets.empresas_clientes e where e.cnpj = q.cnpj)`;
    const gIds = listaGestores.map((g) => g.id);
    if (gIds.length) {
      await tx`
        delete from tickets.gestores_produto g where g.id = any(${gIds}::uuid[])
          and not exists (select 1 from tickets.contas c where c.criada_por_gestor_id = g.id)`;
    }
  });

  // Identidade só sai se o e-mail é de teste e não sobrou vínculo nem gestor com ela.
  let apagadas = 0;
  if (candidatas.length) {
    const livres = (await sql`
      select u.id from auth.users u
      where u.id = any(${candidatas}::uuid[]) and u.email like ${LIKE_EMAIL}
        and not exists (select 1 from tickets.usuarios v where v.auth_id = u.id)
        and not exists (select 1 from tickets.gestores_produto g where g.auth_id = u.id)`).map((r) => r.id);
    if (livres.length && !supabase) log(`Aviso: ${livres.length} identidade(s) de teste ficaram no Auth (sem URL ou chave do Supabase).`);
    else for (const id of livres) { await apagarIdentidade(supabase, id); apagadas++; }
  }
  return { contas: lista.length, gestores: listaGestores.length, objetos: objetos.length, identidades: apagadas };
}

// ---------------------------------------------------------------- uso pela linha de comando
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const simular = process.argv.includes("--dry-run");
  const dbUrl = process.env.TESTE_DB_URL || process.env.SUPABASE_DB_URL;
  const url = (process.env.TESTE_SUPABASE_URL || process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const chave = process.env.TESTE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!dbUrl) {
    console.error("Falta TESTE_DB_URL ou SUPABASE_DB_URL. Uso: node --env-file=servidor/.env scripts/limpar-contas-teste.mjs [--dry-run]");
    process.exit(1);
  }
  const sql = postgres(dbUrl, { prepare: false, max: 1, onnotice: () => {} });
  try {
    const r = await apagarDadosDeTeste({ sql, supabase: url && chave ? { url, chave } : null, simular });
    if (!simular) console.log(`Apagado: ${r.contas} conta(s), ${r.gestores} gestor(es), ${r.objetos} arquivo(s), ${r.identidades} identidade(s).`);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}
