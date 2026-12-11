// Distribuição automática de chamados entre os membros da fila.
// A regra de escolha fica em _shared/distribuicao.ts (a mesma da demonstração). Aqui: ler a
// configuração da conta, carregar os candidatos do banco, gravar a atribuição e as rotas
// GET/PUT /admin/distribuicao e POST /admin/distribuicao/executar.
//
// Quando roda: ao abrir um chamado (tela, API e chat sem atendente), ao escalar (se ligado) e
// pelo botão "Distribuir agora" (chamados abertos que estão sem responsável).
import {
  type Candidato, type ConfigDistribuicao, DISTRIBUICAO_PADRAO, elegiveis, escolherResponsavel, validarDistribuicao,
} from "../_shared/distribuicao.ts";
import { ErroApi, invalido } from "../_shared/http.ts";
import type { Contexto } from "./auth.ts";
import { comConta, type Tx } from "./db.ts";
import { notificar } from "./eventos.ts";
import { exigirPerm } from "./permissoes.ts";
import { UUID } from "./util.ts";
import { politicas } from "./rotas/fase1.ts";

// deno-lint-ignore no-explicit-any
type Linha = Record<string, any>;

/** Chaves da configuração dentro das políticas da conta (JSON em configuracoes_conta.politicas). */
export const CHAVES_DISTRIBUICAO = {
  modo: "geral.atribuicao_automatica",
  somente_online: "distribuicao.somente_online",
  limite_por_atendente: "distribuicao.limite_por_atendente",
  ao_escalar: "distribuicao.ao_escalar",
} as const;

export async function lerConfig(tx: Tx, contaId: string): Promise<ConfigDistribuicao> {
  const p = await politicas(tx, contaId);
  const bruto: Linha = {};
  for (const [campo, chave] of Object.entries(CHAVES_DISTRIBUICAO)) if (p[chave] !== undefined) bruto[campo] = p[chave];
  return validarDistribuicao(bruto).cfg ?? { ...DISTRIBUICAO_PADRAO };
}

/** Membros ativos da fila com status, chamados abertos e quando receberam o último chamado. */
async function candidatos(tx: Tx, filaId: string): Promise<Candidato[]> {
  const linhas = await tx`
    select u.id, u.nome, u.status_atendimento as status,
      (select count(*)::int from tickets.tickets t
        where t.responsavel_id = u.id and t.status in ('novo', 'em_atendimento', 'aguardando_cliente')) as abertos,
      (select max(ev.criado_em) from tickets.ticket_eventos ev
        where ev.tipo = 'responsavel' and ev.para = u.id::text) as ultima_atribuicao
    from tickets.fila_membros fm
    join tickets.usuarios u on u.id = fm.usuario_id
    where fm.fila_id = ${filaId} and fm.ativo and u.ativo and u.perfil in ('atendente', 'gestor')
    order by u.nome`;
  return linhas.map((l) => ({
    id: l.id, nome: l.nome, status: l.status, abertos: l.abertos,
    ultima_atribuicao: l.ultima_atribuicao ? new Date(l.ultima_atribuicao).toISOString() : null,
  }));
}

/**
 * Tenta dar um responsável ao chamado (que precisa estar aberto e sem responsável).
 * Devolve o id escolhido ou null (distribuição desligada, ou ninguém pode receber agora).
 * O evento fica sem autor ("sistema") e com dados.automatico = true.
 */
export async function distribuirTicket(tx: Tx, t: Linha, gatilho: "abertura" | "escalacao" | "manual", cfgPronta?: ConfigDistribuicao): Promise<string | null> {
  const cfg = cfgPronta ?? await lerConfig(tx, t.conta_id);
  if (cfg.modo === "desativada" || (gatilho === "escalacao" && !cfg.ao_escalar)) return null;
  // Dois chamados abertos ao mesmo tempo na mesma fila não podem cair na mesma "vez" do rodízio.
  await tx`select pg_advisory_xact_lock(hashtext(${"distribuicao:" + t.fila_id}))`;
  const [atual] = await tx`select responsavel_id, status from tickets.tickets where id = ${t.id}`;
  if (!atual || atual.responsavel_id || !["novo", "em_atendimento", "aguardando_cliente"].includes(atual.status)) return null;
  const escolhido = escolherResponsavel(await candidatos(tx, t.fila_id), cfg);
  if (!escolhido) return null;
  await tx`update tickets.tickets set responsavel_id = ${escolhido.id} where id = ${t.id}`;
  await tx`
    insert into tickets.ticket_eventos (conta_id, ticket_id, autor_id, tipo, de, para, dados)
    values (${t.conta_id}, ${t.id}, null, 'responsavel', null, ${escolhido.id},
            ${tx.json({ automatico: true, modo: cfg.modo, gatilho, motivo: "Distribuição automática" })})`;
  await notificar(tx, t, escolhido.id, "atribuido");
  t.responsavel_id = escolhido.id;
  return escolhido.id;
}

// ---------------------------------------------------------------- rotas

/** GET /admin/distribuicao: configuração e, por fila, quem pode receber agora e quem é o próximo. */
export async function verDistribuicao(c: Contexto) {
  exigirPerm(c, "admin.estrutura");
  return await comConta(c.contaId, async (tx) => painel(tx, c.contaId));
}

async function painel(tx: Tx, contaId: string) {
  const config = await lerConfig(tx, contaId);
  const filas = await tx`
    select f.id, f.nome, f.nivel,
      (select count(*)::int from tickets.tickets t where t.fila_id = f.id and t.responsavel_id is null
         and t.status in ('novo', 'em_atendimento', 'aguardando_cliente')) as sem_responsavel
    from tickets.filas f where f.ativa order by f.nivel, f.nome`;
  const saida = [];
  for (const f of filas) {
    const membros = await candidatos(tx, f.id);
    const podem = new Set(elegiveis(membros, config).map((m) => m.id));
    const proximo = escolherResponsavel(membros, config);
    saida.push({ ...f, proximo: proximo ? { id: proximo.id, nome: proximo.nome } : null, membros: membros.map((m) => ({ ...m, pode_receber: podem.has(m.id) })) });
  }
  return { config, filas: saida };
}

/** PUT /admin/distribuicao: grava a configuração (só os campos enviados mudam). */
export async function salvarDistribuicao(c: Contexto, corpo: Linha) {
  exigirPerm(c, "admin.estrutura");
  if (typeof corpo !== "object" || corpo === null) throw invalido("corpo", "Envie a configuração em JSON.");
  return await comConta(c.contaId, async (tx) => {
    const atual = await lerConfig(tx, c.contaId);
    const { cfg, erro } = validarDistribuicao({ ...atual, ...corpo });
    if (erro) throw invalido(erro.campo, erro.mensagem);
    const parcial: Linha = {};
    for (const [campo, chave] of Object.entries(CHAVES_DISTRIBUICAO)) parcial[chave] = cfg![campo as keyof ConfigDistribuicao];
    await tx`insert into tickets.configuracoes_conta (conta_id) values (${c.contaId}) on conflict (conta_id) do nothing`;
    await tx`update tickets.configuracoes_conta set politicas = politicas || ${tx.json(parcial)} where conta_id = ${c.contaId}`;
    return painel(tx, c.contaId);
  });
}

/**
 * POST /admin/distribuicao/executar: distribui agora os chamados abertos sem responsável
 * (prazo mais próximo primeiro). Com { fila_id }, só os daquela fila.
 */
export async function executarDistribuicao(c: Contexto, corpo: Linha = {}) {
  exigirPerm(c, "admin.estrutura");
  const filaId = corpo?.fila_id ?? null;
  if (filaId !== null && (typeof filaId !== "string" || !UUID.test(filaId))) throw invalido("fila_id", "fila_id inválido.");
  return await comConta(c.contaId, async (tx) => {
    const cfg = await lerConfig(tx, c.contaId);
    if (cfg.modo === "desativada") throw new ErroApi(409, "distribuicao_desativada", "Ative a distribuição automática antes de distribuir.");
    const pendentes = await tx`
      select * from tickets.tickets
      where responsavel_id is null and status in ('novo', 'em_atendimento', 'aguardando_cliente')
        ${filaId ? tx`and fila_id = ${filaId}` : tx``}
      order by sla_vence_em nulls last, criado_em limit 500`;
    let distribuidos = 0;
    for (const t of pendentes) if (await distribuirTicket(tx, t, "manual", cfg)) distribuidos++;
    return { distribuidos, sem_responsavel: pendentes.length - distribuidos, ...(await painel(tx, c.contaId)) };
  });
}
