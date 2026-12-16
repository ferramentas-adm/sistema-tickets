// Preparação dos testes de integração: as duas contas que os testes usam (token da conta e SSO).
//
// Sem TESTE_DB_URL: usa as contas fixas do supabase/seed.sql (Supabase local no Docker), como sempre.
// Com TESTE_DB_URL (ex.: homologação): cada arquivo de teste (o node --test roda cada um num processo)
// cria, por conexão direta ao banco, duas contas novas "Teste automatizado <data> ..." com token da conta
// e segredo do SSO aleatórios desta rodada, e o mesmo conteúdo que o seed.sql dá a cada uma. No fim do
// arquivo, apaga essas contas e tudo delas, inclusive as contas, os gestores e as identidades que os
// testes do painel da plataforma criaram (scripts/limpar-contas-teste.mjs). Se a rodada cair no meio,
// rode esse script para limpar o que sobrou.
//
// A API testada precisa estar ligada ao mesmo banco de TESTE_DB_URL. TESTE_MANTER_CONTAS=1 não apaga
// nada no fim (para investigar uma falha; depois rode o script de limpeza).
import crypto from "node:crypto";
import { after } from "node:test";
import postgres from "postgres";
import { apagarDadosDeTeste, PREFIXO_NOME, PREFIXO_SLUG } from "../../scripts/limpar-contas-teste.mjs";

const DB = process.env.TESTE_DB_URL;
/** true quando as contas foram criadas por esta preparação (banco de TESTE_DB_URL). */
export const comAmbiente = !!DB;
/** Banco de TESTE_DB_URL fora desta máquina (homologação): rotinas globais do servidor ficam de fora. */
export const bancoCompartilhado = !!DB && !/@(127\.0\.0\.1|localhost)(:\d+)?\//.test(DB);

/** Ids registrados pelos testes do painel (_plataforma.mjs), apagados no fim do arquivo. */
export const criadosNoTeste = { gestores: [], identidades: [] };

// Valores de TESTE do supabase/seed.sql (só ambiente local).
const SEED = {
  conta: { id: "00000000-0000-4000-8000-000000000001", slug: "grupo-silva", token: "tk_local_teste_grupo_silva", sso: "sso_local_teste_grupo_silva_0123456789abcdef" },
  outra: { id: null, slug: "conta-teste", token: "tk_local_teste_outra_conta_0123456789abcdef", sso: "sso_local_teste_outra_conta_0123456789abcdef" },
};

const aleatorio = (bytes) => crypto.randomBytes(bytes).toString("hex");

// Calendário, filas e SLA vêm de tickets.criar_conta (o mesmo que o seed usa na segunda conta);
// feriados, categorias e o link do chamado são os do seed para a conta principal.
const FERIADOS = [
  ["2026-01-01", "Confraternização Universal", true], ["2026-04-21", "Tiradentes", true],
  ["2026-05-01", "Dia do Trabalho", true], ["2026-09-07", "Independência do Brasil", true],
  ["2026-10-12", "Nossa Senhora Aparecida", true], ["2026-11-02", "Finados", true],
  ["2026-11-15", "Proclamação da República", true], ["2026-11-20", "Dia Nacional de Zumbi e da Consciência Negra", true],
  ["2026-12-25", "Natal", true], ["2026-04-03", "Sexta-feira Santa", false], ["2027-03-26", "Sexta-feira Santa", false],
];
const CATEGORIAS = [
  [1, "Acesso ao Silva Connect", "N1", [{ chave: "email_usado", rotulo: "E-mail usado", tipo: "texto", obrigatorio: false }]],
  [2, "Dúvida de uso da plataforma", "N1", []],
  [3, "Relatórios e acompanhamento", "N1", [{ chave: "periodo", rotulo: "Período", tipo: "texto", obrigatorio: false }]],
  [4, "WhatsApp comercial", "N2", [{ chave: "numero_whatsapp", rotulo: "Número (mascarado)", tipo: "texto", obrigatorio: false }]],
  [5, "Integração de agenda/CRM", "N2", [{ chave: "sistema", rotulo: "Sistema", tipo: "texto", obrigatorio: false }]],
  [6, "IA de SDR", "N2", [{ chave: "numero_conectado", rotulo: "Número conectado", tipo: "texto", obrigatorio: false }]],
  [7, "Erro ou instabilidade da plataforma", "N3", [{ chave: "tela", rotulo: "Tela", tipo: "texto", obrigatorio: false }, { chave: "horario", rotulo: "Horário", tipo: "texto", obrigatorio: false }]],
  [8, "Outros", "N1", []],
];

async function criarConta(tx, rotulo, completa) {
  const marca = new Date().toISOString().slice(0, 19).replace("T", " ");
  const conta = {
    slug: `${PREFIXO_SLUG}${aleatorio(6)}`,
    token: `tk_teste_${aleatorio(24)}`,
    sso: `sso_teste_${aleatorio(24)}`,
  };
  const nome = `${PREFIXO_NOME}${marca} ${rotulo}`;
  [{ id: conta.id }] = await tx`select tickets.criar_conta(${nome}, ${conta.slug}, ${conta.token}, ${conta.sso}) as id`;
  if (!completa) return conta;

  await tx`update tickets.configuracoes_conta set url_chamado_modelo = 'http://localhost:3000/suporte/chamados/{id}' where conta_id = ${conta.id}`;
  const [cal] = await tx`select id from tickets.calendarios where conta_id = ${conta.id} and padrao`;
  for (const [data, descricao, recorrente] of FERIADOS) {
    await tx`insert into tickets.feriados (conta_id, calendario_id, data, descricao, recorrente_anual)
             values (${conta.id}, ${cal.id}, ${data}, ${descricao}, ${recorrente})`;
  }
  for (const [ordem, nomeCat, nivel, campos] of CATEGORIAS) {
    await tx`insert into tickets.categorias (conta_id, nome, nivel_padrao, fila_padrao_id, campos_extras_schema, ordem)
             select ${conta.id}, ${nomeCat}, ${nivel}::tickets.nivel_suporte, f.id, ${tx.json(campos)}, ${ordem}
             from tickets.filas f where f.conta_id = ${conta.id} and f.nivel = ${nivel}::tickets.nivel_suporte`;
  }
  return conta;
}

async function preparar() {
  const sql = postgres(DB, { prepare: false, max: 1, onnotice: () => {} });
  try {
    return await sql.begin(async (tx) => ({
      conta: await criarConta(tx, "principal", true),
      outra: await criarConta(tx, "outra conta", false),
    }));
  } finally {
    await sql.end();
  }
}

const contas = comAmbiente ? await preparar() : SEED;

if (comAmbiente && process.env.TESTE_MANTER_CONTAS !== "1") {
  after(async () => {
    const sql = postgres(DB, { prepare: false, max: 1, onnotice: () => {} });
    const url = (process.env.TESTE_SUPABASE_URL ?? "").replace(/\/+$/, "");
    const chave = process.env.TESTE_SERVICE_ROLE_KEY;
    try {
      await apagarDadosDeTeste({
        sql,
        supabase: url && chave ? { url, chave } : null,
        contas: [contas.conta.id, contas.outra.id],
        gestores: criadosNoTeste.gestores,
        identidades: criadosNoTeste.identidades,
        log: () => {},
      });
    } finally {
      await sql.end();
    }
  });
}

export const CONTA_ID = contas.conta.id;
export const OUTRA_CONTA_ID = contas.outra.id; // null no seed local (id gerado pelo banco)
export const SLUG_CONTA = contas.conta.slug;
export const SLUG_OUTRA_CONTA = contas.outra.slug;
export const TOKEN_CONTA = contas.conta.token;
export const TOKEN_OUTRA_CONTA = contas.outra.token;
export const SEGREDO_SSO = contas.conta.sso;
export const SEGREDO_SSO_OUTRA_CONTA = contas.outra.sso;
