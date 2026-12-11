// Distribuição automática de chamados: regra pura de escolha do responsável.
// A API (api/distribuicao.ts) carrega os candidatos do banco e a demonstração usa a mesma regra.
//
// Modos:
// - "desativada": ninguém é escolhido; o chamado espera na fila (Sem responsável).
// - "rodizio": vez de quem recebeu chamado há mais tempo (quem nunca recebeu vem primeiro).
// - "menos_ocupado": quem tem menos chamados abertos; empate vai para o rodízio.
// Filtros: só membros ativos da fila; opcionalmente só quem está online; e um limite de abertos por pessoa.

export type ModoDistribuicao = "desativada" | "rodizio" | "menos_ocupado";
export const MODOS_DISTRIBUICAO: ModoDistribuicao[] = ["desativada", "rodizio", "menos_ocupado"];

export type ConfigDistribuicao = {
  modo: ModoDistribuicao;
  /** Só distribui para quem está com status Online. */
  somente_online: boolean;
  /** Máximo de chamados abertos por pessoa (0 = sem limite). */
  limite_por_atendente: number;
  /** Ao escalar, o chamado já cai para alguém da nova fila. */
  ao_escalar: boolean;
};

export const DISTRIBUICAO_PADRAO: ConfigDistribuicao = { modo: "desativada", somente_online: false, limite_por_atendente: 0, ao_escalar: true };

export type Candidato = {
  id: string;
  nome: string;
  status: "online" | "pausa" | "offline";
  /** Chamados abertos (Novo, Em atendimento, Aguardando cliente) com esta pessoa. */
  abertos: number;
  /** Quando recebeu o último chamado (ISO) ou null se nunca recebeu. */
  ultima_atribuicao: string | null;
};

/** Valida e completa a configuração (valores fora do esperado voltam ao padrão). Devolve o erro, se houver. */
export function validarDistribuicao(entrada: Record<string, unknown>): { cfg?: ConfigDistribuicao; erro?: { campo: string; mensagem: string } } {
  const cfg = { ...DISTRIBUICAO_PADRAO };
  if (entrada.modo !== undefined) {
    if (!MODOS_DISTRIBUICAO.includes(entrada.modo as ModoDistribuicao)) return { erro: { campo: "modo", mensagem: "modo precisa ser desativada, rodizio ou menos_ocupado." } };
    cfg.modo = entrada.modo as ModoDistribuicao;
  }
  for (const campo of ["somente_online", "ao_escalar"] as const) {
    if (entrada[campo] === undefined) continue;
    if (typeof entrada[campo] !== "boolean") return { erro: { campo, mensagem: `${campo} precisa ser verdadeiro ou falso.` } };
    cfg[campo] = entrada[campo] as boolean;
  }
  if (entrada.limite_por_atendente !== undefined) {
    const n = entrada.limite_por_atendente;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 500) {
      return { erro: { campo: "limite_por_atendente", mensagem: "O limite vai de 0 (sem limite) a 500 chamados." } };
    }
    cfg.limite_por_atendente = n;
  }
  return { cfg };
}

/** Quem pode receber agora (passa nos filtros de status e de limite). */
export function elegiveis(candidatos: Candidato[], cfg: ConfigDistribuicao): Candidato[] {
  return candidatos.filter((c) =>
    (!cfg.somente_online || c.status === "online") &&
    (cfg.limite_por_atendente <= 0 || c.abertos < cfg.limite_por_atendente));
}

const tempo = (iso: string | null) => (iso ? Date.parse(iso) : -Infinity);

/** Escolhe o responsável pela regra da conta; null quando a distribuição está desligada ou ninguém pode receber. */
export function escolherResponsavel(candidatos: Candidato[], cfg: ConfigDistribuicao): Candidato | null {
  if (cfg.modo === "desativada") return null;
  const lista = elegiveis(candidatos, cfg);
  if (!lista.length) return null;
  const rodizio = (a: Candidato, b: Candidato) => tempo(a.ultima_atribuicao) - tempo(b.ultima_atribuicao) || a.nome.localeCompare(b.nome, "pt-BR") || a.id.localeCompare(b.id);
  const ordem = cfg.modo === "menos_ocupado" ? (a: Candidato, b: Candidato) => a.abertos - b.abertos || rodizio(a, b) : rodizio;
  return [...lista].sort(ordem)[0];
}
