// Indicadores e relatórios da demonstração: adaptador do estado em memória para o módulo
// compartilhado com a API real (supabase/functions/_shared/metricas.ts). As definições de KPI,
// gráficos e relatórios ficam só lá; aqui só montamos os `Dados` a partir do estado.
import * as S from "../../../supabase/functions/_shared/metricas.ts";
import type { EstadoSistema } from "./dadosSistema";
import type { Estado } from "./dados";

export type Filtros = S.Filtros;
export const CATALOGO = S.CATALOGO;

type BaseDemo = { e: Estado; s: EstadoSistema; agora: number };

/** Fuso fixo de São Paulo (−3h, sem horário de verão), como a demonstração sempre usou. */
const OFFSET_SP = -3 * 3600_000;

function base(b: BaseDemo): S.Base {
  const { e, s } = b;
  const respostas = new Map<string, number>();
  const perfil = new Map(e.usuarios.map((u) => [u.id, u.perfil]));
  for (const m of e.mensagens) {
    if (m.tipo === "publica" && m.autor_id && perfil.get(m.autor_id) !== "cliente") respostas.set(m.ticket_id, (respostas.get(m.ticket_id) ?? 0) + 1);
  }
  const escalados = new Set(e.eventos.filter((ev) => ev.tipo === "nivel").map((ev) => ev.ticket_id));
  const d: S.Dados = {
    tickets: e.tickets.map((t) => ({ ...t, respostas_time: respostas.get(t.id) ?? 0, escalado: escalados.has(t.id) })),
    escalacoes: e.eventos.filter((ev) => ev.tipo === "nivel").map((ev) => ({ de: ev.de, para: ev.para, criado_em: ev.criado_em })),
    usuarios: e.usuarios.map((u) => ({ ...u, status: s.status[u.id] ?? "offline" })),
    empresas: e.empresas,
    categorias: e.categorias,
    filas: e.filas,
    chats: s.chats,
    avaliacoes: s.avaliacoes,
    pausas: s.pausas,
    logAcessos: s.logAcessos,
    emailsRecebidos: s.emailsRecebidos,
    botResolvidos: s.botResolvidos,
  };
  return { d, agora: b.agora, offsetMs: OFFSET_SP };
}

export const kpis = (b: BaseDemo, f: Filtros) => S.kpis(base(b), f);
export const serieDiaria = (b: BaseDemo, f: Filtros) => S.serieDiaria(base(b), f);
export const distribuicaoNotas = (b: BaseDemo, f: Filtros) => S.distribuicaoNotas(base(b), f);
export const painel = (b: BaseDemo, f: Filtros) => S.painel(base(b), f);
export function relatorio(b: BaseDemo, id: string, f: Filtros) {
  const r = S.relatorio(base(b), id, f);
  if (!r) throw new Error("Relatório não encontrado.");
  return r;
}
export const relatorioPersonalizado = (b: BaseDemo, cfg: S.ConfigPersonalizado) => S.relatorioPersonalizado(base(b), cfg);
