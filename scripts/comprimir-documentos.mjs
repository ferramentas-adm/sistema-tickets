// Traz para o banco, comprimidos, os documentos das pastas dos clientes que ainda estão no Storage
// (bucket documentos-clientes). Os envios novos já entram comprimidos pela API.
//
// Cada arquivo é baixado, comprimido sem perda, gravado em tickets.documentos_arquivos, lido de volta
// e comparado com o original antes de valer. Pode rodar de novo: quem já está no banco é pulado.
// O original continua no Storage até você rodar com --apagar-originais, que só apaga o que
// conferir byte a byte com o banco. Essa exclusão é permanente.
//
// Uso (banco e Storage do servidor/.env):
//   node --env-file=servidor/.env scripts/comprimir-documentos.mjs --simular            # só conta
//   node --env-file=servidor/.env scripts/comprimir-documentos.mjs                      # traz e comprime
//   node --env-file=servidor/.env scripts/comprimir-documentos.mjs --apagar-originais   # libera o Storage
import { pathToFileURL } from "node:url";
import postgres from "postgres";
import { descompactar, gravarArquivo } from "../servidor/compactar.js";
import { cabecalhosSupabase } from "../servidor/supabaseAuth.js";

const BUCKET = "documentos-clientes";

async function baixar(supabase, chave) {
  const r = await fetch(`${supabase.url}/storage/v1/object/${BUCKET}/${chave}`, { headers: cabecalhosSupabase(supabase.chave) });
  if (!r.ok) throw new Error(`o Storage respondeu ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

async function apagar(supabase, chave) {
  const r = await fetch(`${supabase.url}/storage/v1/object/${BUCKET}`, {
    method: "DELETE",
    headers: { ...cabecalhosSupabase(supabase.chave), "Content-Type": "application/json" },
    body: JSON.stringify({ prefixes: [chave] }),
  });
  if (!r.ok) throw new Error(`o Storage recusou apagar: ${r.status}`);
}

const lerDoBanco = async (tx, d) => {
  const [a] = await tx`
    select conteudo, compressao, tamanho_original, sha256 from tickets.documentos_arquivos
    where conta_id = ${d.conta_id} and documento_id = ${d.id}`;
  return a ? await descompactar(a) : null;
};

/** `contas`: só estas contas (usado nos testes); sem elas, todas. Um arquivo por vez, para caber na memória. */
export async function comprimirDocumentos({ sql, supabase, contas = null, simular = false, apagarOriginais = false, log = console.log }) {
  const lista = await sql`
    select d.id, d.conta_id, d.chave_storage, d.tamanho_bytes, (a.documento_id is not null) as no_banco
    from tickets.documentos d
    left join tickets.documentos_arquivos a on a.conta_id = d.conta_id and a.documento_id = d.id
    where d.chave_storage is not null and (${contas}::uuid[] is null or d.conta_id = any(${contas}::uuid[]))
    order by d.criado_em`;
  const faltam = lista.filter((d) => !d.no_banco);
  if (simular) {
    const mb = faltam.reduce((s, d) => s + Number(d.tamanho_bytes), 0) / 1024 / 1024;
    log(`${faltam.length} documento(s) para trazer ao banco (${mb.toFixed(2)} MB). ${lista.length - faltam.length} já no banco, com o original ainda no Storage.`);
    return { trazidos: 0, apagados: 0, falhas: 0, faltam: faltam.length };
  }

  const total = { trazidos: 0, apagados: 0, falhas: 0, faltam: 0 };
  for (const d of lista) {
    try {
      const original = !d.no_banco || apagarOriginais ? await baixar(supabase, d.chave_storage) : null;
      if (!d.no_banco) {
        if (original.length !== Number(d.tamanho_bytes)) throw new Error(`tamanho ${original.length}, esperado ${d.tamanho_bytes}`);
        const gravou = await sql.begin(async (tx) => {
          // Trava o documento: se alguém o apagou de vez no meio do caminho, não há o que gravar.
          const [vivo] = await tx`select id from tickets.documentos where conta_id = ${d.conta_id} and id = ${d.id} for update`;
          if (!vivo) return false;
          await gravarArquivo(tx, d.conta_id, d.id, original);
          if (!original.equals(await lerDoBanco(tx, d))) throw new Error("o arquivo gravado não confere com o original");
          return true;
        });
        if (!gravou) continue;
        total.trazidos++;
      }
      if (apagarOriginais) {
        const guardado = await lerDoBanco(sql, d);
        if (!guardado || !original.equals(guardado)) throw new Error("o banco não confere com o original, que foi mantido");
        await apagar(supabase, d.chave_storage);
        await sql`update tickets.documentos set chave_storage = null where conta_id = ${d.conta_id} and id = ${d.id}`;
        total.apagados++;
      }
    } catch (e) {
      total.falhas++;
      log(`falhou ${d.id}: ${e.message}`); // sem o nome do arquivo: pode ter dado do cliente
    }
  }
  const [t] = await sql`
    select count(*)::int as n, coalesce(sum(tamanho_original), 0)::bigint as antes, coalesce(sum(tamanho_guardado), 0)::bigint as depois
    from tickets.documentos_arquivos where (${contas}::uuid[] is null or conta_id = any(${contas}::uuid[]))`;
  const ganho = Number(t.antes) ? Math.round((1 - Number(t.depois) / Number(t.antes)) * 100) : 0;
  log(`${total.trazidos} trazido(s), ${total.apagados} original(is) apagado(s) do Storage, ${total.falhas} falha(s).`);
  log(`No banco: ${t.n} documento(s), de ${t.antes} para ${t.depois} bytes (${ganho}% menor).`);
  return total;
}

// ---------------------------------------------------------------- uso pela linha de comando
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const opcoes = process.argv.slice(2);
  const estranha = opcoes.find((o) => !["--simular", "--apagar-originais"].includes(o));
  const url = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (estranha || !process.env.SUPABASE_DB_URL || !url || !chave) {
    console.error(estranha ? `Opção desconhecida: ${estranha}.` : "Faltam SUPABASE_DB_URL, SUPABASE_URL ou a chave secreta.");
    console.error("Uso: node --env-file=servidor/.env scripts/comprimir-documentos.mjs [--simular] [--apagar-originais]");
    process.exit(1);
  }
  const sql = postgres(process.env.SUPABASE_DB_URL, { prepare: false, max: 1, onnotice: () => {} });
  try {
    const r = await comprimirDocumentos({ sql, supabase: { url, chave }, simular: opcoes.includes("--simular"), apagarOriginais: opcoes.includes("--apagar-originais") });
    if (r.falhas) process.exitCode = 1;
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}
