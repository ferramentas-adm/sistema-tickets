// Desempenho (escopo 12): listagem da fila em menos de 1 segundo com 10 mil chamados por conta.
// SÓ LOCAL. Rodar: npm run test:desempenho (com db:start e functions:serve no ar).
// Cria 10 mil chamados na "Conta de Teste" do seed (uma vez) e mede GET /tickets.
import { execFileSync } from "node:child_process";

const BASE = process.env.API_URL ?? "http://127.0.0.1:44321/functions/v1/api/v1";
const TOKEN = "tk_local_teste_outra_conta_0123456789abcdef"; // valor de TESTE do seed.sql
const CONTAINER = process.env.DB_CONTAINER ?? "supabase_db_sistema-tickets";
const LIMITE_MS = 1000;

const psql = (sql) => execFileSync("docker", ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-tA"],
  { input: sql, encoding: "utf8" }).trim();

const CARGA = `
do $$
declare
  v_conta uuid := (select id from tickets.contas where slug = 'conta-teste');
  v_fila uuid; v_cat uuid; v_emp uuid; v_pol uuid;
begin
  if (select count(*) from tickets.tickets where conta_id = v_conta) >= 10000 then return; end if;
  select id into v_fila from tickets.filas where conta_id = v_conta and nivel = 'N1';
  select id into v_pol from tickets.politicas_sla where conta_id = v_conta and nivel = 'N1';
  insert into tickets.categorias (conta_id, nome, nivel_padrao, fila_padrao_id)
  values (v_conta, 'Carga', 'N1', v_fila) on conflict (conta_id, nome) do update set nome = excluded.nome returning id into v_cat;
  insert into tickets.empresas_clientes (conta_id, id_externo, nome)
  select v_conta, 'carga-' || g, 'Empresa de carga ' || g from generate_series(1, 200) g
  on conflict (conta_id, id_externo) do nothing;
  insert into tickets.tickets (conta_id, empresa_cliente_id, assunto, descricao, categoria_id, nivel, fila_id,
                               status, prioridade, sla_politica_id, sla_inicio_em, sla_vence_em, sla_vencido, criado_em)
  select v_conta,
         (select id from tickets.empresas_clientes where conta_id = v_conta and id_externo = 'carga-' || (1 + g % 200)),
         'Chamado de carga ' || g, 'Descrição do chamado de carga número ' || g, v_cat, 'N1', v_fila,
         (array['novo','em_atendimento','aguardando_cliente','resolvido','fechado'])[1 + g % 5]::tickets.status_ticket,
         (array['baixa','normal','alta','urgente'])[1 + g % 4]::tickets.prioridade_ticket,
         v_pol, now() - (g || ' minutes')::interval, now() + ((g % 5000 - 1000) || ' minutes')::interval,
         g % 5000 < 1000, now() - (g || ' minutes')::interval
  from generate_series(1, 10000) g;
  analyze tickets.tickets;
end $$;
select count(*) from tickets.tickets where conta_id = (select id from tickets.contas where slug = 'conta-teste');`;

console.log("Preparando carga…");
console.log(`Chamados na conta de teste: ${psql(CARGA)}`);

async function medir(nome, caminho) {
  const tempos = [];
  for (let i = 0; i < 6; i++) {
    const t0 = performance.now();
    const r = await fetch(`${BASE}${caminho}`, { headers: { Authorization: `Bearer ${TOKEN}` } });
    await r.json();
    if (!r.ok) throw new Error(`${caminho} respondeu ${r.status}`);
    if (i > 0) tempos.push(performance.now() - t0); // a 1ª aquece a função
  }
  tempos.sort((a, b) => a - b);
  const mediana = tempos[Math.floor(tempos.length / 2)];
  console.log(`${mediana < LIMITE_MS ? "OK  " : "LENTO"} ${nome}: mediana ${mediana.toFixed(0)} ms (máx ${tempos.at(-1).toFixed(0)} ms)`);
  return mediana < LIMITE_MS;
}

const resultados = [
  await medir("fila padrão (abertos, por vencimento)", "/tickets?situacao=abertos&por_pagina=50"),
  await medir("filtro por status", "/tickets?status=novo&por_pagina=50"),
  await medir("SLA vencido", "/tickets?sla=vencido&por_pagina=50"),
  await medir("busca por assunto", "/tickets?busca=carga%209999&por_pagina=50"),
  await medir("página 100", "/tickets?pagina=100&por_pagina=50"),
  // Fase 3: indicadores calculados sobre as linhas do período.
  await medir("painel do gestor (30 dias)", "/painel?dias=30"),
  await medir("painel do gestor (90 dias)", "/painel?dias=90"),
  await medir("relatório por atendente (90 dias)", "/relatorios/op-atendentes?dias=90"),
];
if (resultados.includes(false)) {
  console.error(`\nAlguma listagem passou de ${LIMITE_MS} ms.`);
  process.exit(1);
}
console.log(`\nTodas as listagens abaixo de ${LIMITE_MS} ms.`);
