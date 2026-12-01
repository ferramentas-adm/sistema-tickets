// Formatação em português do Brasil, no fuso da conta (datas da API vêm em UTC).
import type { Nivel, Status, Ticket } from "../api/tipos";

export function dataHora(iso: string | null, fuso: string): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: fuso, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(new Date(iso));
}

/** Previsão em linguagem simples: "quarta, 13h", "hoje, 16h30", "segunda, 14/12, 9h". */
export function previsao(iso: string | null, fuso: string, agora = new Date()): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: fuso, weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(d).map((p) => [p.type, p.value]),
  );
  const hora = `${Number(partes.hour)}h${partes.minute === "00" ? "" : partes.minute}`;
  const diaLocal = (x: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: fuso }).format(x);
  const dias = Math.round((Date.parse(diaLocal(d)) - Date.parse(diaLocal(agora))) / 86_400_000);
  const semana = partes.weekday.replace("-feira", "");
  if (dias === 0) return `hoje, ${hora}`;
  if (dias === 1) return `amanhã, ${hora}`;
  if (dias > 1 && dias < 7) return `${semana}, ${hora}`;
  return `${semana}, ${partes.day}/${partes.month}, ${hora}`;
}

export function relativo(iso: string, agora = Date.now()): string {
  const min = Math.round((agora - Date.parse(iso)) / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return `há ${d} ${d === 1 ? "dia" : "dias"}`;
}

export function tamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Nome dos níveis nas telas. Por dentro (banco e API) continuam N1, N2 e N3. */
export const NIVEL_TEXTO: Record<Nivel, string> = { N1: "Básico", N2: "Intermediário", N3: "Avançado" };
export const NIVEIS: Nivel[] = ["N1", "N2", "N3"];
export const nomeNivel = (n: string | null | undefined) => (n && n in NIVEL_TEXTO ? NIVEL_TEXTO[n as Nivel] : n ?? "—");

export const STATUS_TEXTO: Record<Status, string> = {
  novo: "Novo",
  em_atendimento: "Em atendimento",
  aguardando_cliente: "Aguardando cliente",
  resolvido: "Resolvido",
  fechado: "Fechado",
};

/** Mesmo status, do ponto de vista do cliente. */
export const STATUS_TEXTO_CLIENTE: Record<Status, string> = {
  novo: "Recebido",
  em_atendimento: "Em atendimento",
  aguardando_cliente: "Aguardando sua resposta",
  resolvido: "Resolvido",
  fechado: "Fechado",
};

/** Ícones para o status não depender só de cor (acessibilidade). */
export const STATUS_ICONE: Record<Status, string> = {
  novo: "●",
  em_atendimento: "◐",
  aguardando_cliente: "⏸",
  resolvido: "✓",
  fechado: "■",
};

export type EstadoSla = "no_prazo" | "alerta" | "vencido" | "pausado" | "concluido";

export function estadoSla(t: Ticket): EstadoSla {
  if (t.status === "resolvido" || t.status === "fechado") return "concluido";
  if (t.sla.pausado) return "pausado";
  if (t.sla.vencido) return "vencido";
  if (t.sla.alerta) return "alerta";
  return "no_prazo";
}

export const SLA_TEXTO: Record<EstadoSla, string> = {
  no_prazo: "No prazo",
  alerta: "Perto de vencer",
  vencido: "Vencido",
  pausado: "Pausado",
  concluido: "Concluído",
};

/** Tempo até o vencimento em horas corridas (aproximação para a fila; o prazo em si é em horas úteis). */
export function tempoRestante(t: Ticket, agora = Date.now()): string {
  const estado = estadoSla(t);
  if (estado === "pausado") return "Pausado";
  if (estado === "concluido" || !t.sla.vence_em) return "—";
  const min = Math.round((Date.parse(t.sla.vence_em) - agora) / 60_000);
  const texto = (m: number) => (m < 60 ? `${m} min` : m < 48 * 60 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} d`);
  return min >= 0 ? `em ${texto(min)}` : `vencido há ${texto(-min)}`;
}

/** Substitui {{cliente_nome}} e {{numero}} nas respostas padrão. */
export function aplicarVariaveis(texto: string, t: Ticket): string {
  return texto
    .replaceAll("{{cliente_nome}}", t.aberto_por?.nome ?? "")
    .replaceAll("{{numero}}", String(t.numero));
}

/** Duração legível: "45 min", "3 h 12 min", "2 d 5 h". */
export function duracao(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ${min % 60} min`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}
