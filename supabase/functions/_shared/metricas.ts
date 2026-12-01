// Indicadores (KPIs), gráficos e relatórios: funções puras, usadas pela API (Deno) e pela
// demonstração (web). A API monta `Dados` com consultas SQL filtradas pela conta (RLS) e pelo
// período; a demonstração monta a partir do estado em memória. Assim as definições são as mesmas.

// ---------------------------------------------------------------- tipos

export type Kpi = {
  chave: string;
  rotulo: string;
  valor: number | null;
  formato: "numero" | "percentual" | "minutos" | "horas" | "nota";
  anterior: number | null;
  /** true quando subir é bom (ex.: CSAT); false quando descer é bom (ex.: TMR). */
  maior_melhor: boolean;
  definicao: string;
};

export type Serie = { nome: string; valores: (number | null)[] };

export type Grafico =
  | { tipo: "linha" | "barra"; categorias: string[]; series: Serie[]; unidade?: string }
  | { tipo: "barra_horizontal"; categorias: string[]; series: Serie[]; unidade?: string }
  | { tipo: "mapa_calor"; linhas: string[]; colunas: string[]; valores: number[][]; unidade?: string };

export type ResultadoRelatorio = {
  id: string;
  titulo: string;
  descricao: string;
  colunas: { chave: string; rotulo: string; formato?: Kpi["formato"] | "texto" | "data" }[];
  linhas: Record<string, string | number | null>[];
  grafico: Grafico | null;
  totais?: Record<string, string | number | null>;
};

export type ItemCatalogo = { id: string; grupo: string; subgrupo: string; titulo: string; descricao: string; grafico: boolean };

export type Filtros = { dias: number; fila_id?: string; nivel?: string; atendente_id?: string; empresa_id?: string; categoria_id?: string };

export type TicketM = {
  id: string; numero: number; assunto: string; status: string; prioridade: string; nivel: string;
  fila_id: string; categoria_id: string; empresa_cliente_id: string; aberto_por_id: string | null; responsavel_id: string | null;
  criado_em: string; primeira_resposta_em: string | null; resolvido_em: string | null;
  sla_vencido: boolean; sla_vence_em: string | null; reaberto_qtd: number;
  /** Respostas públicas do time no chamado (para "resolvido no 1º contato"). */
  respostas_time: number;
  /** O chamado mudou de nível alguma vez. */
  escalado: boolean;
};
export type ChatM = {
  id: string; numero: number; cliente_id: string; fila_id: string | null; atendente_id: string | null; status: string;
  entrou_fila_em: string | null; atendido_em: string | null; encerrado_em: string | null; nota: number | null;
};
export type AvaliacaoM = {
  origem: "chamado" | "chat"; numero: number; cliente_nome: string | null; empresa: string | null;
  atendente_id: string | null; atendente_nome: string | null; fila_nome: string | null;
  nota: number; nps: number | null; comentario: string | null; criado_em: string;
};
export type Dados = {
  tickets: TicketM[];
  escalacoes: { de: string | null; para: string | null; criado_em: string }[];
  usuarios: { id: string; nome: string; perfil: string; ativo: boolean; empresa_cliente_id: string | null; status: string }[];
  empresas: { id: string; nome: string; ultimo_chamado_em?: string | null }[];
  categorias: { id: string; nome: string }[];
  filas: { id: string; nome: string }[];
  chats: ChatM[];
  avaliacoes: AvaliacaoM[];
  pausas: { usuario_id: string; motivo: string; inicio: string; fim: string | null }[];
  logAcessos: { usuario_nome: string; perfil: string; acao: string; ip: string; dispositivo: string; criado_em: string; sucesso: boolean }[];
  emailsRecebidos: { recebido_em: string; resultado: "chamado_criado" | "resposta_adicionada" | "recusado" }[];
  botResolvidos: { em: string }[];
};
/** `agora` em ms; `offsetMs`: diferença do fuso da conta para UTC (São Paulo: −3h). */
export type Base = { d: Dados; agora: number; offsetMs: number };

// ---------------------------------------------------------------- utilitários

const DIA = 86_400_000;
const NIVEL = { N1: "Básico", N2: "Intermediário", N3: "Avançado" } as Record<string, string>;
const STATUS = { novo: "Novo", em_atendimento: "Em atendimento", aguardando_cliente: "Aguardando cliente", resolvido: "Resolvido", fechado: "Fechado" } as Record<string, string>;
const ABERTOS = ["novo", "em_atendimento", "aguardando_cliente"];
const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);
const media = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const pct = (a: number, b: number) => (b ? (100 * a) / b : null);
const r1 = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10);
const rotuloDia = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const local = (b: Base, t: number) => new Date(t + b.offsetMs);
const diaLocal = (b: Base, t: number) => local(b, t).toISOString().slice(0, 10);

/** Diferença do fuso para UTC no instante `quando` (ex.: America/Sao_Paulo → −10 800 000). */
export function offsetDoFuso(fuso: string, quando = Date.now()): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: fuso, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(quando)).map((x) => [x.type, x.value]));
  const comoUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((comoUtc - quando) / 60_000) * 60_000;
}

type GSerie = Grafico & { categorias: string[]; series: Serie[] };

function janela(f: { dias: number }, agora: number, deslocamento = 0) {
  const fim = agora - deslocamento * f.dias * DIA;
  return { ini: fim - f.dias * DIA, fim };
}
const dentro = (iso: string | null | undefined, j: { ini: number; fim: number }) => { const t = ms(iso); return t >= j.ini && t < j.fim; };

function filtraTickets(b: Base, f: Filtros) {
  return b.d.tickets.filter((t) =>
    (!f.fila_id || t.fila_id === f.fila_id) && (!f.nivel || t.nivel === f.nivel) &&
    (!f.atendente_id || t.responsavel_id === f.atendente_id) && (!f.empresa_id || t.empresa_cliente_id === f.empresa_id) &&
    (!f.categoria_id || t.categoria_id === f.categoria_id));
}
const fcrOk = (t: TicketM) => t.reaberto_qtd === 0 && t.respostas_time <= 1;
const nome = (b: Base, id: string | null) => b.d.usuarios.find((u) => u.id === id)?.nome ?? "Sem responsável";

/** Janela máxima que os relatórios aceitam (a API carrega o dobro, para comparar com o período anterior). */
export const DIAS_MAXIMO = 90;

// ---------------------------------------------------------------- KPIs

function calcular(b: Base, f: Filtros, j: { ini: number; fim: number }) {
  const ts = filtraTickets(b, f);
  const criados = ts.filter((t) => dentro(t.criado_em, j));
  const resolvidos = ts.filter((t) => dentro(t.resolvido_em, j));
  const comResposta = criados.filter((t) => t.primeira_resposta_em);
  const chats = b.d.chats.filter((c) => dentro(c.entrou_fila_em, j) && (!f.atendente_id || c.atendente_id === f.atendente_id) && (!f.fila_id || c.fila_id === f.fila_id));
  const atendidos = chats.filter((c) => c.atendido_em);
  const encerrados = atendidos.filter((c) => c.encerrado_em && c.status === "encerrado");
  const avs = b.d.avaliacoes.filter((a) => dentro(a.criado_em, j) && (!f.atendente_id || a.atendente_id === f.atendente_id));
  const nps = avs.filter((a) => a.nps !== null);
  const bot = b.d.botResolvidos.filter((x) => dentro(x.em, j)).length;
  return {
    criados: criados.length,
    resolvidos: resolvidos.length,
    tmpr: media(comResposta.map((t) => (ms(t.primeira_resposta_em) - ms(t.criado_em)) / 60_000)),
    tmr: media(resolvidos.map((t) => (ms(t.resolvido_em) - ms(t.criado_em)) / 3_600_000)),
    sla: pct(resolvidos.filter((t) => !t.sla_vencido).length, resolvidos.length),
    fcr: pct(resolvidos.filter(fcrOk).length, resolvidos.length),
    reabertura: pct(resolvidos.filter((t) => t.reaberto_qtd > 0).length, resolvidos.length),
    escalacao: pct(criados.filter((t) => t.escalado).length, criados.length),
    csat: pct(avs.filter((a) => a.nota >= 4).length, avs.length),
    nota: media(avs.map((a) => a.nota)),
    nps: nps.length ? pct(nps.filter((a) => a.nps! >= 9).length - nps.filter((a) => a.nps! <= 6).length, nps.length) : null,
    tme: media(atendidos.map((c) => (ms(c.atendido_em) - ms(c.entrou_fila_em)) / 60_000)),
    tma: media(encerrados.map((c) => (ms(c.encerrado_em) - ms(c.atendido_em)) / 60_000)),
    abandono: pct(chats.filter((c) => c.status === "abandonado").length, chats.length),
    deflexao: pct(bot, bot + chats.length + criados.length),
    chats: chats.length,
  };
}

export function kpis(b: Base, f: Filtros): Kpi[] {
  const atual = calcular(b, f, janela(f, b.agora));
  const ant = calcular(b, f, janela(f, b.agora, 1));
  const backlog = filtraTickets(b, f).filter((t) => ABERTOS.includes(t.status)).length;
  const k = (chave: keyof typeof atual, rotulo: string, formato: Kpi["formato"], maior: boolean, definicao: string): Kpi =>
    ({ chave, rotulo, valor: r1(atual[chave]), anterior: r1(ant[chave]), formato, maior_melhor: maior, definicao });
  return [
    k("criados", "Chamados criados", "numero", false, "Chamados abertos no período (tela, API, e-mail e chat convertido)."),
    k("resolvidos", "Chamados resolvidos", "numero", true, "Chamados marcados como resolvidos no período."),
    { chave: "backlog", rotulo: "Backlog atual", valor: backlog, anterior: null, formato: "numero", maior_melhor: false, definicao: "Chamados abertos agora: Novo, Em atendimento e Aguardando cliente." },
    k("sla", "SLA cumprido", "percentual", true, "% dos chamados resolvidos dentro do prazo do nível (horas úteis)."),
    k("tmpr", "TMPR · 1ª resposta", "minutos", false, "Tempo médio entre a abertura e a primeira resposta pública do time."),
    k("tmr", "TMR · resolução", "horas", false, "Tempo médio entre a abertura e a resolução (horas corridas)."),
    k("fcr", "Resolvido no 1º contato", "percentual", true, "% resolvidos com uma única resposta do time e sem reabertura (FCR)."),
    k("reabertura", "Taxa de reabertura", "percentual", false, "% dos resolvidos que o cliente reabriu."),
    k("escalacao", "Taxa de escalação", "percentual", false, "% dos chamados criados que mudaram de nível (Básico → Intermediário → Avançado)."),
    k("csat", "CSAT", "percentual", true, "% das avaliações com nota 4 ou 5 (chamados e chats)."),
    k("nota", "Nota média", "nota", true, "Média das notas de 1 a 5 dadas pelos clientes."),
    k("nps", "NPS", "numero", true, "% de promotores (9–10) menos % de detratores (0–6), de −100 a 100."),
    k("tme", "TME · espera no chat", "minutos", false, "Tempo médio que o cliente espera na fila até ser atendido no chat."),
    k("tma", "TMA · duração do chat", "minutos", false, "Tempo médio de conversa, do atendimento ao encerramento."),
    k("abandono", "Abandono da fila", "percentual", false, "% dos clientes que saíram da fila do chat antes de serem atendidos."),
    k("deflexao", "Autoatendimento", "percentual", true, "% das demandas resolvidas pelo chatbot ou artigos, sem humano (deflexão)."),
  ];
}

// ---------------------------------------------------------------- gráficos do painel

export function serieDiaria(b: Base, f: Filtros): Grafico {
  const ts = filtraTickets(b, f);
  const dias: string[] = [];
  for (let i = f.dias - 1; i >= 0; i--) dias.push(diaLocal(b, b.agora - i * DIA));
  const conta = (campo: "criado_em" | "resolvido_em") => {
    const n = new Map<string, number>();
    for (const t of ts) if (t[campo]) { const d = diaLocal(b, ms(t[campo])); n.set(d, (n.get(d) ?? 0) + 1); }
    return dias.map((d) => n.get(d) ?? 0);
  };
  return { tipo: "linha", categorias: dias.map(rotuloDia), series: [{ nome: "Criados", valores: conta("criado_em") }, { nome: "Resolvidos", valores: conta("resolvido_em") }] };
}

export function slaPorNivel(b: Base, f: Filtros): Grafico {
  const j = janela(f, b.agora);
  const ts = filtraTickets(b, f).filter((t) => dentro(t.resolvido_em, j));
  const niveis = ["N1", "N2", "N3"];
  return { tipo: "barra", unidade: "%", categorias: niveis.map((n) => NIVEL[n]),
    series: [{ nome: "SLA cumprido", valores: niveis.map((n) => { const x = ts.filter((t) => t.nivel === n); return r1(pct(x.filter((t) => !t.sla_vencido).length, x.length)); }) }] };
}

export function idadeBacklog(b: Base, f: Filtros): Grafico {
  const abertos = filtraTickets(b, f).filter((t) => ABERTOS.includes(t.status));
  const faixas: [string, number, number][] = [["< 1 dia", 0, 1], ["1–3 dias", 1, 3], ["3–7 dias", 3, 7], ["7–15 dias", 7, 15], ["> 15 dias", 15, 1e9]];
  return { tipo: "barra", categorias: faixas.map((x) => x[0]),
    series: [{ nome: "Chamados abertos", valores: faixas.map(([, a, z]) => abertos.filter((t) => { const d = (b.agora - ms(t.criado_em)) / DIA; return d >= a && d < z; }).length) }] };
}

export function horarioPico(b: Base, f: Filtros, fonte: "tudo" | "chat" = "tudo"): Grafico {
  const j = janela(f, b.agora);
  const horas = Array.from({ length: 11 }, (_, i) => 8 + i);
  const valores = [1, 2, 3, 4, 5].map(() => horas.map(() => 0));
  const marca = (iso: string | null) => {
    if (!dentro(iso, j)) return;
    const l = local(b, ms(iso));
    const d = l.getUTCDay(), h = l.getUTCHours();
    if (d >= 1 && d <= 5 && h >= 8 && h <= 18) valores[d - 1][h - 8]++;
  };
  if (fonte === "tudo") filtraTickets(b, f).forEach((t) => marca(t.criado_em));
  b.d.chats.forEach((c) => marca(c.entrou_fila_em));
  return { tipo: "mapa_calor", linhas: DIAS_SEMANA.slice(1, 6), colunas: horas.map((h) => `${h}h`), valores };
}

export function distribuicaoNotas(b: Base, f: Filtros): Grafico {
  const j = janela(f, b.agora);
  const avs = b.d.avaliacoes.filter((a) => dentro(a.criado_em, j) && (!f.atendente_id || a.atendente_id === f.atendente_id));
  return { tipo: "barra", categorias: ["1", "2", "3", "4", "5"], series: [{ nome: "Avaliações", valores: [1, 2, 3, 4, 5].map((n) => avs.filter((a) => a.nota === n).length) }] };
}

export function topCategorias(b: Base, f: Filtros): Grafico {
  const j = janela(f, b.agora);
  const ts = filtraTickets(b, f).filter((t) => dentro(t.criado_em, j));
  const lista = b.d.categorias.map((c) => [c.nome, ts.filter((t) => t.categoria_id === c.id).length] as const).sort((a, z) => z[1] - a[1]).slice(0, 6);
  return { tipo: "barra_horizontal", categorias: lista.map((x) => x[0]), series: [{ nome: "Chamados", valores: lista.map((x) => x[1]) }] };
}

export function equipe(b: Base, f: Filtros) {
  const j = janela(f, b.agora);
  return b.d.usuarios.filter((u) => u.perfil !== "cliente" && u.ativo).map((u) => {
    const ts = b.d.tickets.filter((t) => t.responsavel_id === u.id);
    const res = ts.filter((t) => dentro(t.resolvido_em, j));
    const avs = b.d.avaliacoes.filter((a) => a.atendente_id === u.id && dentro(a.criado_em, j));
    return {
      id: u.id, nome: u.nome, status: u.status,
      abertos: ts.filter((t) => ABERTOS.includes(t.status)).length,
      resolvidos: res.length,
      tmr_horas: r1(media(res.map((t) => (ms(t.resolvido_em) - ms(t.criado_em)) / 3_600_000))),
      nota: r1(media(avs.map((a) => a.nota))),
      chats_ativos: b.d.chats.filter((c) => c.atendente_id === u.id && c.status === "em_atendimento").length,
    };
  }).sort((a, z) => z.resolvidos - a.resolvidos);
}

/** Painel do gestor: KPIs, seis gráficos e a tabela da equipe. */
export function painel(b: Base, f: Filtros) {
  return {
    kpis: kpis(b, f), criados_resolvidos: serieDiaria(b, f), sla_por_nivel: slaPorNivel(b, f), backlog_idade: idadeBacklog(b, f),
    horario_pico: horarioPico(b, f), satisfacao: distribuicaoNotas(b, f), categorias: topCategorias(b, f), equipe: equipe(b, f),
  };
}

// ---------------------------------------------------------------- relatórios

export const CATALOGO: ItemCatalogo[] = [
  ["op-criados", "Chamados", "Operação", "Criados no período", "Lista detalhada dos chamados abertos no período."],
  ["op-situacoes", "Chamados", "Operação", "Situações", "Quantidade de chamados por status."],
  ["op-diario", "Chamados", "Operação", "Criados × resolvidos por dia", "Evolução diária da entrada e da saída de chamados."],
  ["op-atendentes", "Chamados", "Operação", "Por atendente", "Chamados assumidos, resolvidos e em aberto por atendente."],
  ["op-filas", "Chamados", "Operação", "Por fila e nível", "Volume e prazo por fila (Básico, Intermediário, Avançado)."],
  ["op-categorias", "Chamados", "Operação", "Por categoria", "Assuntos que mais geram chamados."],
  ["op-prioridade", "Chamados", "Operação", "Por prioridade", "Distribuição dos chamados por prioridade."],
  ["op-escalacoes", "Chamados", "Operação", "Escalações", "Chamados que subiram de nível e o motivo mais comum."],
  ["cli-empresas", "Chamados", "Clientes e empresas", "Estatísticas por empresa", "Chamados, tempo de resolução e satisfação por empresa."],
  ["cli-clientes", "Chamados", "Clientes e empresas", "Estatísticas por cliente", "Quem mais abre chamados e como foi atendido."],
  ["cli-sem-chamados", "Chamados", "Clientes e empresas", "Empresas sem chamados", "Empresas que não abriram chamados no período."],
  ["sla-atendentes", "Chamados", "SLA", "SLA cumprido × vencido por atendente", "Prazos cumpridos e estourados por atendente."],
  ["sla-niveis", "Chamados", "SLA", "SLA por nível", "Cumprimento do prazo em cada nível."],
  ["sla-categorias", "Chamados", "SLA", "SLA por categoria", "Categorias que mais estouram o prazo."],
  ["sla-vencidos", "Chamados", "SLA", "Abertos com prazo vencido", "Chamados em aberto que já passaram do prazo."],
  ["prod-tempos", "Chamados", "Produtividade", "Tempos por atendente", "TMPR, TMR e resolvidos no 1º contato por atendente."],
  ["prod-reabertura", "Chamados", "Produtividade", "Reabertura e 1º contato", "Taxa de reabertura e FCR por fila e atendente."],
  ["sat-atendentes", "Satisfação", "Satisfação", "Satisfação por atendente", "CSAT e nota média por atendente."],
  ["sat-notas", "Satisfação", "Satisfação", "Distribuição das notas", "Quantas avaliações de 1 a 5."],
  ["sat-nps", "Satisfação", "Satisfação", "NPS", "Promotores, neutros e detratores."],
  ["sat-comentarios", "Satisfação", "Satisfação", "Comentários dos clientes", "Últimos comentários das avaliações."],
  ["chat-diario", "Chat ao vivo", "Volume e horários", "Atendimentos por dia", "Chats atendidos e abandonados por dia."],
  ["chat-semana", "Chat ao vivo", "Volume e horários", "Atendimentos por dia da semana", "Volume do chat por dia da semana."],
  ["chat-pico", "Chat ao vivo", "Volume e horários", "Horários de pico do chat", "Em que dias e horários os chats chegam."],
  ["chat-tempos", "Chat ao vivo", "Tempos e pausas", "Tempos de atendimento", "TME e TMA por atendente."],
  ["chat-pausas", "Chat ao vivo", "Tempos e pausas", "Pausas no atendimento", "Pausas por atendente e motivo."],
  ["can-emails", "Canais e integrações", "E-mail", "E-mails recebidos", "Chamados criados e respostas recebidas por e-mail."],
  ["can-deflexao", "Canais e integrações", "Autoatendimento", "Chatbot e autoatendimento", "Quanto o chatbot resolveu sem humano."],
  ["ace-equipe", "Outros", "Acessos", "Log de acessos da equipe", "Logins de atendentes e gestores."],
  ["ace-clientes", "Outros", "Acessos", "Log de acessos de clientes", "Logins de clientes."],
].map(([id, grupo, subgrupo, titulo, descricao]) => ({ id, grupo, subgrupo, titulo, descricao, grafico: !["op-criados", "sat-comentarios", "sla-vencidos", "ace-equipe", "ace-clientes", "cli-sem-chamados"].includes(id) }));

type Linha = Record<string, string | number | null>;

function agrupar<T>(itens: T[], chave: (x: T) => string, cols: Record<string, (xs: T[]) => number | null>) {
  const mapa = new Map<string, T[]>();
  itens.forEach((x) => { const k = chave(x); mapa.set(k, [...(mapa.get(k) ?? []), x]); });
  return [...mapa.entries()].map(([k, xs]) => {
    const l: Linha = { grupo: k };
    for (const [c, fn] of Object.entries(cols)) l[c] = r1(fn(xs));
    return l;
  });
}

function graficoDe(linhas: Linha[], cat: string, series: [string, string][], tipo: "barra" | "linha" | "barra_horizontal" = "barra", unidade?: string): Grafico {
  return { tipo, unidade, categorias: linhas.map((l) => String(l[cat])), series: series.map(([k, n]) => ({ nome: n, valores: linhas.map((l) => (typeof l[k] === "number" ? (l[k] as number) : null)) })) };
}

/** Relatório do catálogo. Devolve null se o id não existir. */
export function relatorio(b: Base, id: string, f: Filtros): ResultadoRelatorio | null {
  const item = CATALOGO.find((c) => c.id === id);
  if (!item) return null;
  const j = janela(f, b.agora);
  const ts = filtraTickets(b, f);
  const criados = ts.filter((t) => dentro(t.criado_em, j));
  const resolvidos = ts.filter((t) => dentro(t.resolvido_em, j));
  const base = { id, titulo: item.titulo, descricao: item.descricao };
  const tmr = (xs: TicketM[]) => media(xs.filter((t) => t.resolvido_em).map((t) => (ms(t.resolvido_em) - ms(t.criado_em)) / 3_600_000));
  const sla = (xs: TicketM[]) => { const r = xs.filter((t) => t.resolvido_em); return pct(r.filter((t) => !t.sla_vencido).length, r.length); };
  const avsP = b.d.avaliacoes.filter((a) => dentro(a.criado_em, j));
  const chatsP = b.d.chats.filter((c) => dentro(c.entrou_fila_em, j));
  const empresa = (t: TicketM) => b.d.empresas.find((e) => e.id === t.empresa_cliente_id)?.nome ?? "—";
  const N = "numero" as const, P = "percentual" as const, H = "horas" as const, M = "minutos" as const;

  switch (id) {
    case "op-criados":
      return { ...base, colunas: [{ chave: "numero", rotulo: "Nº" }, { chave: "assunto", rotulo: "Assunto" }, { chave: "empresa", rotulo: "Empresa" }, { chave: "nivel", rotulo: "Nível" }, { chave: "status", rotulo: "Status" }, { chave: "responsavel", rotulo: "Responsável" }, { chave: "criado", rotulo: "Criado em", formato: "data" }],
        linhas: [...criados].sort((a, z) => z.criado_em.localeCompare(a.criado_em)).map((t) => ({ numero: `#${t.numero}`, assunto: t.assunto, empresa: empresa(t), nivel: NIVEL[t.nivel], status: STATUS[t.status], responsavel: nome(b, t.responsavel_id), criado: t.criado_em })),
        grafico: null, totais: { numero: `${criados.length} chamados` } };
    case "op-situacoes": {
      const linhas = Object.keys(STATUS).map((s) => ({ grupo: STATUS[s], qtd: criados.filter((t) => t.status === s).length }));
      return { ...base, colunas: [{ chave: "grupo", rotulo: "Status" }, { chave: "qtd", rotulo: "Chamados", formato: N }], linhas, grafico: graficoDe(linhas, "grupo", [["qtd", "Chamados"]]) };
    }
    case "op-diario": {
      const g = serieDiaria(b, f) as GSerie;
      const linhas = g.categorias.map((d, i) => ({ grupo: d, criados: g.series[0].valores[i], resolvidos: g.series[1].valores[i] }));
      return { ...base, colunas: [{ chave: "grupo", rotulo: "Dia" }, { chave: "criados", rotulo: "Criados", formato: N }, { chave: "resolvidos", rotulo: "Resolvidos", formato: N }], linhas, grafico: g };
    }
    case "op-atendentes": case "prod-tempos": case "sla-atendentes": case "sat-atendentes": {
      const time = b.d.usuarios.filter((u) => u.perfil !== "cliente");
      const linhas = time.map((u) => {
        const meus = ts.filter((t) => t.responsavel_id === u.id);
        const res = meus.filter((t) => dentro(t.resolvido_em, j));
        const avs = avsP.filter((a) => a.atendente_id === u.id);
        const tmpr = media(meus.filter((t) => dentro(t.criado_em, j) && t.primeira_resposta_em).map((t) => (ms(t.primeira_resposta_em) - ms(t.criado_em)) / 60_000));
        return { grupo: u.nome, assumidos: meus.filter((t) => dentro(t.criado_em, j)).length, resolvidos: res.length,
          abertos: meus.filter((t) => ABERTOS.includes(t.status)).length,
          no_prazo: res.filter((t) => !t.sla_vencido).length, vencidos: res.filter((t) => t.sla_vencido).length, sla: r1(sla(res)),
          tmpr: r1(tmpr), tmr: r1(tmr(res)), fcr: r1(pct(res.filter(fcrOk).length, res.length)),
          avaliacoes: avs.length, csat: r1(pct(avs.filter((a) => a.nota >= 4).length, avs.length)), nota: r1(media(avs.map((a) => a.nota))) };
      }).filter((l) => l.assumidos || l.resolvidos || l.avaliacoes);
      const cfg: Record<string, [ResultadoRelatorio["colunas"], [string, string][], string?]> = {
        "op-atendentes": [[{ chave: "assumidos", rotulo: "Assumidos", formato: N }, { chave: "resolvidos", rotulo: "Resolvidos", formato: N }, { chave: "abertos", rotulo: "Em aberto", formato: N }], [["resolvidos", "Resolvidos"], ["abertos", "Em aberto"]]],
        "prod-tempos": [[{ chave: "tmpr", rotulo: "TMPR (min)", formato: M }, { chave: "tmr", rotulo: "TMR (h)", formato: H }, { chave: "fcr", rotulo: "1º contato (%)", formato: P }, { chave: "resolvidos", rotulo: "Resolvidos", formato: N }], [["tmr", "TMR (h)"]], "h"],
        "sla-atendentes": [[{ chave: "no_prazo", rotulo: "No prazo", formato: N }, { chave: "vencidos", rotulo: "Vencidos", formato: N }, { chave: "sla", rotulo: "SLA cumprido (%)", formato: P }], [["no_prazo", "No prazo"], ["vencidos", "Vencidos"]]],
        "sat-atendentes": [[{ chave: "avaliacoes", rotulo: "Avaliações", formato: N }, { chave: "csat", rotulo: "CSAT (%)", formato: P }, { chave: "nota", rotulo: "Nota média", formato: "nota" }], [["csat", "CSAT (%)"]], "%"],
      };
      const [cols, series, unidade] = cfg[id];
      return { ...base, colunas: [{ chave: "grupo", rotulo: "Atendente" }, ...cols], linhas, grafico: graficoDe(linhas, "grupo", series, "barra_horizontal", unidade) };
    }
    case "op-filas": case "sla-niveis": case "prod-reabertura": {
      const linhas = b.d.filas.map((fl) => {
        const xs = criados.filter((t) => t.fila_id === fl.id), rs = resolvidos.filter((t) => t.fila_id === fl.id);
        return { grupo: `${fl.nome}`, criados: xs.length, resolvidos: rs.length, sla: r1(sla(rs)), tmr: r1(tmr(rs)),
          reabertura: r1(pct(rs.filter((t) => t.reaberto_qtd > 0).length, rs.length)), fcr: r1(pct(rs.filter(fcrOk).length, rs.length)) };
      });
      const series: Record<string, [string, string][]> = { "op-filas": [["criados", "Criados"], ["resolvidos", "Resolvidos"]], "sla-niveis": [["sla", "SLA cumprido (%)"]], "prod-reabertura": [["fcr", "1º contato (%)"], ["reabertura", "Reabertura (%)"]] };
      return { ...base, colunas: [{ chave: "grupo", rotulo: "Fila" }, { chave: "criados", rotulo: "Criados", formato: N }, { chave: "resolvidos", rotulo: "Resolvidos", formato: N }, { chave: "sla", rotulo: "SLA (%)", formato: P }, { chave: "tmr", rotulo: "TMR (h)", formato: H }, { chave: "fcr", rotulo: "1º contato (%)", formato: P }, { chave: "reabertura", rotulo: "Reabertura (%)", formato: P }],
        linhas, grafico: graficoDe(linhas, "grupo", series[id], "barra", id === "op-filas" ? undefined : "%") };
    }
    case "op-categorias": case "sla-categorias": {
      const linhas = agrupar(criados, (t) => b.d.categorias.find((c) => c.id === t.categoria_id)?.nome ?? "—", {
        qtd: (xs) => xs.length, sla: (xs) => sla(xs), tmr: (xs) => tmr(xs),
      }).sort((a, z) => (z.qtd as number) - (a.qtd as number));
      return { ...base, colunas: [{ chave: "grupo", rotulo: "Categoria" }, { chave: "qtd", rotulo: "Chamados", formato: N }, { chave: "sla", rotulo: "SLA (%)", formato: P }, { chave: "tmr", rotulo: "TMR (h)", formato: H }],
        linhas, grafico: graficoDe(linhas, "grupo", id === "op-categorias" ? [["qtd", "Chamados"]] : [["sla", "SLA cumprido (%)"]], "barra_horizontal", id === "op-categorias" ? undefined : "%") };
    }
    case "op-prioridade": {
      const ordem = ["urgente", "alta", "normal", "baixa"];
      const linhas = ordem.map((p) => ({ grupo: p[0].toUpperCase() + p.slice(1), qtd: criados.filter((t) => t.prioridade === p).length, sla: r1(sla(criados.filter((t) => t.prioridade === p))) }));
      return { ...base, colunas: [{ chave: "grupo", rotulo: "Prioridade" }, { chave: "qtd", rotulo: "Chamados", formato: N }, { chave: "sla", rotulo: "SLA (%)", formato: P }], linhas, grafico: graficoDe(linhas, "grupo", [["qtd", "Chamados"]]) };
    }
    case "op-escalacoes": {
      const esc = b.d.escalacoes.filter((ev) => dentro(ev.criado_em, j));
      const linhas = agrupar(esc, (ev) => `${NIVEL[ev.de ?? ""] ?? ev.de} → ${NIVEL[ev.para ?? ""] ?? ev.para}`, { qtd: (xs) => xs.length });
      return { ...base, colunas: [{ chave: "grupo", rotulo: "Escalação" }, { chave: "qtd", rotulo: "Chamados", formato: N }], linhas, grafico: graficoDe(linhas, "grupo", [["qtd", "Escalações"]]) };
    }
    case "cli-empresas": {
      const linhas = b.d.empresas.map((emp) => {
        const xs = criados.filter((t) => t.empresa_cliente_id === emp.id);
        const avs = avsP.filter((a) => a.empresa === emp.nome);
        return { grupo: emp.nome, qtd: xs.length, abertos: ts.filter((t) => t.empresa_cliente_id === emp.id && ABERTOS.includes(t.status)).length, tmr: r1(tmr(xs)), nota: r1(media(avs.map((a) => a.nota))) };
      }).sort((a, z) => z.qtd - a.qtd);
      return { ...base, colunas: [{ chave: "grupo", rotulo: "Empresa" }, { chave: "qtd", rotulo: "Chamados", formato: N }, { chave: "abertos", rotulo: "Em aberto", formato: N }, { chave: "tmr", rotulo: "TMR (h)", formato: H }, { chave: "nota", rotulo: "Nota média", formato: "nota" }],
        linhas, grafico: graficoDe(linhas, "grupo", [["qtd", "Chamados"]], "barra_horizontal") };
    }
    case "cli-clientes": {
      const linhas = b.d.usuarios.filter((u) => u.perfil === "cliente").map((u) => {
        const xs = criados.filter((t) => t.aberto_por_id === u.id);
        return { grupo: u.nome, empresa: b.d.empresas.find((e) => e.id === u.empresa_cliente_id)?.nome ?? "—", qtd: xs.length, tmr: r1(tmr(xs)) };
      }).filter((l) => l.qtd).sort((a, z) => z.qtd - a.qtd);
      return { ...base, colunas: [{ chave: "grupo", rotulo: "Cliente" }, { chave: "empresa", rotulo: "Empresa" }, { chave: "qtd", rotulo: "Chamados", formato: N }, { chave: "tmr", rotulo: "TMR (h)", formato: H }],
        linhas, grafico: graficoDe(linhas.slice(0, 10), "grupo", [["qtd", "Chamados"]], "barra_horizontal") };
    }
    case "cli-sem-chamados": {
      const linhas = b.d.empresas.filter((emp) => !criados.some((t) => t.empresa_cliente_id === emp.id)).map((emp) => ({
        grupo: emp.nome,
        ultimo: emp.ultimo_chamado_em !== undefined ? emp.ultimo_chamado_em : (ts.filter((t) => t.empresa_cliente_id === emp.id).map((t) => t.criado_em).sort().at(-1) ?? null),
      }));
      return { ...base, colunas: [{ chave: "grupo", rotulo: "Empresa" }, { chave: "ultimo", rotulo: "Último chamado", formato: "data" }], linhas, grafico: null };
    }
    case "sla-vencidos": {
      const linhas = ts.filter((t) => ["novo", "em_atendimento"].includes(t.status) && t.sla_vence_em && ms(t.sla_vence_em) < b.agora)
        .map((t) => ({ numero: `#${t.numero}`, assunto: t.assunto, nivel: NIVEL[t.nivel], responsavel: nome(b, t.responsavel_id), venceu: t.sla_vence_em }));
      return { ...base, colunas: [{ chave: "numero", rotulo: "Nº" }, { chave: "assunto", rotulo: "Assunto" }, { chave: "nivel", rotulo: "Nível" }, { chave: "responsavel", rotulo: "Responsável" }, { chave: "venceu", rotulo: "Venceu em", formato: "data" }], linhas, grafico: null };
    }
    case "sat-notas": {
      const g = distribuicaoNotas(b, f) as GSerie;
      const linhas = g.categorias.map((c, i) => ({ grupo: `Nota ${c}`, qtd: g.series[0].valores[i] }));
      return { ...base, colunas: [{ chave: "grupo", rotulo: "Nota" }, { chave: "qtd", rotulo: "Avaliações", formato: N }], linhas, grafico: g };
    }
    case "sat-nps": {
      const n = avsP.filter((a) => a.nps !== null);
      const linhas = [["Promotores (9–10)", n.filter((a) => a.nps! >= 9).length], ["Neutros (7–8)", n.filter((a) => a.nps! >= 7 && a.nps! <= 8).length], ["Detratores (0–6)", n.filter((a) => a.nps! <= 6).length]].map(([g, q]) => ({ grupo: g as string, qtd: q as number }));
      return { ...base, colunas: [{ chave: "grupo", rotulo: "Grupo" }, { chave: "qtd", rotulo: "Respostas", formato: N }], linhas, grafico: graficoDe(linhas, "grupo", [["qtd", "Respostas"]]),
        totais: { grupo: "NPS", qtd: r1(n.length ? pct(linhas[0].qtd - linhas[2].qtd, n.length) : null) } };
    }
    case "sat-comentarios": {
      const linhas = avsP.filter((a) => a.comentario).sort((a, z) => z.criado_em.localeCompare(a.criado_em)).slice(0, 50)
        .map((a) => ({ quando: a.criado_em, origem: a.origem === "chat" ? `Chat #${a.numero}` : `Chamado #${a.numero}`, cliente: a.cliente_nome, atendente: a.atendente_nome, nota: a.nota, comentario: a.comentario }));
      return { ...base, colunas: [{ chave: "quando", rotulo: "Quando", formato: "data" }, { chave: "origem", rotulo: "Origem" }, { chave: "cliente", rotulo: "Cliente" }, { chave: "atendente", rotulo: "Atendente" }, { chave: "nota", rotulo: "Nota", formato: "nota" }, { chave: "comentario", rotulo: "Comentário" }], linhas, grafico: null };
    }
    case "chat-diario": {
      const dias: string[] = [];
      for (let i = f.dias - 1; i >= 0; i--) dias.push(diaLocal(b, b.agora - i * DIA));
      const linhas = dias.map((d) => ({ grupo: rotuloDia(d), atendidos: chatsP.filter((c) => c.atendido_em && diaLocal(b, ms(c.entrou_fila_em)) === d).length, abandonados: chatsP.filter((c) => c.status === "abandonado" && diaLocal(b, ms(c.entrou_fila_em)) === d).length }));
      return { ...base, colunas: [{ chave: "grupo", rotulo: "Dia" }, { chave: "atendidos", rotulo: "Atendidos", formato: N }, { chave: "abandonados", rotulo: "Abandonados", formato: N }], linhas, grafico: graficoDe(linhas, "grupo", [["atendidos", "Atendidos"], ["abandonados", "Abandonados"]], "linha") };
    }
    case "chat-semana": {
      const linhas = DIAS_SEMANA.map((d, i) => ({ grupo: d, qtd: chatsP.filter((c) => local(b, ms(c.entrou_fila_em)).getUTCDay() === i).length }));
      return { ...base, colunas: [{ chave: "grupo", rotulo: "Dia da semana" }, { chave: "qtd", rotulo: "Chats", formato: N }], linhas, grafico: graficoDe(linhas, "grupo", [["qtd", "Chats"]]) };
    }
    case "chat-pico": {
      const g = horarioPico(b, f, "chat") as Extract<Grafico, { tipo: "mapa_calor" }>;
      const linhas = g.linhas.map((l, i) => { const x: Linha = { grupo: l }; g.colunas.forEach((c, k) => (x[c] = g.valores[i][k])); return x; });
      return { ...base, colunas: [{ chave: "grupo", rotulo: "Dia" }, ...g.colunas.map((c) => ({ chave: c, rotulo: c, formato: N }))], linhas, grafico: g };
    }
    case "chat-tempos": {
      const linhas = agrupar(chatsP.filter((c) => c.atendente_id), (c) => nome(b, c.atendente_id), {
        qtd: (xs) => xs.length,
        tme: (xs) => media(xs.filter((c) => c.atendido_em).map((c) => (ms(c.atendido_em) - ms(c.entrou_fila_em)) / 60_000)),
        tma: (xs) => media(xs.filter((c) => c.encerrado_em && c.atendido_em).map((c) => (ms(c.encerrado_em) - ms(c.atendido_em)) / 60_000)),
        nota: (xs) => media(xs.filter((c) => c.nota).map((c) => c.nota!)),
      });
      return { ...base, colunas: [{ chave: "grupo", rotulo: "Atendente" }, { chave: "qtd", rotulo: "Chats", formato: N }, { chave: "tme", rotulo: "TME (min)", formato: M }, { chave: "tma", rotulo: "TMA (min)", formato: M }, { chave: "nota", rotulo: "Nota média", formato: "nota" }],
        linhas, grafico: graficoDe(linhas, "grupo", [["tma", "TMA (min)"], ["tme", "TME (min)"]], "barra_horizontal", "min") };
    }
    case "chat-pausas": {
      const linhas = agrupar(b.d.pausas.filter((p) => dentro(p.inicio, j)), (p) => `${nome(b, p.usuario_id)} · ${p.motivo}`, { qtd: (xs) => xs.length, minutos: (xs) => xs.reduce((a, p) => a + ((p.fim ? ms(p.fim) : b.agora) - ms(p.inicio)) / 60_000, 0) });
      return { ...base, colunas: [{ chave: "grupo", rotulo: "Atendente · motivo" }, { chave: "qtd", rotulo: "Pausas", formato: N }, { chave: "minutos", rotulo: "Minutos", formato: M }], linhas, grafico: graficoDe(linhas, "grupo", [["minutos", "Minutos em pausa"]], "barra_horizontal", "min") };
    }
    case "can-emails": {
      const linhas = agrupar(b.d.emailsRecebidos.filter((x) => dentro(x.recebido_em, j)), (x) => ({ chamado_criado: "Chamado criado", resposta_adicionada: "Resposta adicionada", recusado: "Recusado" })[x.resultado], { qtd: (xs) => xs.length });
      return { ...base, colunas: [{ chave: "grupo", rotulo: "Resultado" }, { chave: "qtd", rotulo: "E-mails", formato: N }], linhas, grafico: graficoDe(linhas, "grupo", [["qtd", "E-mails"]]) };
    }
    case "can-deflexao": {
      const bot = b.d.botResolvidos.filter((x) => dentro(x.em, j)).length;
      const linhas = [{ grupo: "Resolvido pelo chatbot", qtd: bot }, { grupo: "Chat com consultor", qtd: chatsP.filter((c) => c.atendido_em).length }, { grupo: "Chamado aberto", qtd: criados.length }];
      return { ...base, colunas: [{ chave: "grupo", rotulo: "Canal" }, { chave: "qtd", rotulo: "Demandas", formato: N }], linhas, grafico: graficoDe(linhas, "grupo", [["qtd", "Demandas"]]),
        totais: { grupo: "Autoatendimento", qtd: r1(pct(bot, bot + linhas[1].qtd + linhas[2].qtd)) } };
    }
    case "ace-equipe": case "ace-clientes": {
      const cliente = id === "ace-clientes";
      const linhas = b.d.logAcessos.filter((l) => (l.perfil === "cliente") === cliente && dentro(l.criado_em, j))
        .map((l) => ({ quando: l.criado_em, usuario: l.usuario_nome, acao: l.acao, ip: l.ip, dispositivo: l.dispositivo, resultado: l.sucesso ? "OK" : "Recusado" }));
      return { ...base, colunas: [{ chave: "quando", rotulo: "Quando", formato: "data" }, { chave: "usuario", rotulo: "Usuário" }, { chave: "acao", rotulo: "Ação" }, { chave: "ip", rotulo: "IP" }, { chave: "dispositivo", rotulo: "Dispositivo" }, { chave: "resultado", rotulo: "Resultado" }], linhas, grafico: null };
    }
  }
  return null;
}

// ---------------------------------------------------------------- relatório personalizado

export type ConfigPersonalizado = { nome: string; fonte: string; agrupar_por: string; metrica: string; periodo_dias: number };

/** Combinações aceitas: fonte → agrupamentos e métricas. */
export const OPCOES_PERSONALIZADO: Record<string, { agrupar_por: string[]; metricas: string[] }> = {
  chamados: { agrupar_por: ["empresa", "categoria", "atendente", "fila", "nivel", "prioridade", "status", "dia"], metricas: ["quantidade", "tmr_horas", "tmpr_min", "sla_pct"] },
  chats: { agrupar_por: ["atendente", "fila", "dia"], metricas: ["quantidade", "tme_min", "tma_min"] },
  avaliacoes: { agrupar_por: ["atendente", "empresa", "fila", "dia"], metricas: ["quantidade", "nota_media", "csat_pct"] },
};

/** Valida a configuração; devolve a mensagem do problema ou null. */
export function validarPersonalizado(c: Partial<ConfigPersonalizado>): string | null {
  const op = OPCOES_PERSONALIZADO[c.fonte ?? ""];
  if (!op) return "Fonte inválida: use chamados, chats ou avaliacoes.";
  if (!op.agrupar_por.includes(c.agrupar_por ?? "")) return `Agrupamento inválido para ${c.fonte}: ${op.agrupar_por.join(", ")}.`;
  if (!op.metricas.includes(c.metrica ?? "")) return `Métrica inválida para ${c.fonte}: ${op.metricas.join(", ")}.`;
  if (!Number.isInteger(c.periodo_dias) || c.periodo_dias! < 1 || c.periodo_dias! > DIAS_MAXIMO) return `O período vai de 1 a ${DIAS_MAXIMO} dias.`;
  return null;
}

export function relatorioPersonalizado(b: Base, cfg: ConfigPersonalizado): ResultadoRelatorio {
  const j = janela({ dias: cfg.periodo_dias }, b.agora);
  const chaveTicket = (t: TicketM): string => ({
    empresa: b.d.empresas.find((e) => e.id === t.empresa_cliente_id)?.nome ?? "—",
    categoria: b.d.categorias.find((c) => c.id === t.categoria_id)?.nome ?? "—",
    atendente: nome(b, t.responsavel_id), fila: b.d.filas.find((fl) => fl.id === t.fila_id)?.nome ?? "—",
    nivel: NIVEL[t.nivel], prioridade: t.prioridade, status: STATUS[t.status], dia: rotuloDia(diaLocal(b, ms(t.criado_em))),
  } as Record<string, string>)[cfg.agrupar_por] ?? "—";
  let linhas: Linha[] = [];
  if (cfg.fonte === "chamados") {
    const xs = b.d.tickets.filter((t) => dentro(t.criado_em, j));
    linhas = agrupar(xs, chaveTicket, { valor: (g) => ({
      quantidade: g.length,
      tmr_horas: media(g.filter((t) => t.resolvido_em).map((t) => (ms(t.resolvido_em) - ms(t.criado_em)) / 3_600_000)),
      tmpr_min: media(g.filter((t) => t.primeira_resposta_em).map((t) => (ms(t.primeira_resposta_em) - ms(t.criado_em)) / 60_000)),
      sla_pct: pct(g.filter((t) => t.resolvido_em && !t.sla_vencido).length, g.filter((t) => t.resolvido_em).length),
    } as Record<string, number | null>)[cfg.metrica] ?? g.length });
  } else if (cfg.fonte === "chats") {
    const xs = b.d.chats.filter((c) => dentro(c.entrou_fila_em, j));
    linhas = agrupar(xs, (c) => (cfg.agrupar_por === "atendente" ? nome(b, c.atendente_id) : cfg.agrupar_por === "dia" ? rotuloDia(diaLocal(b, ms(c.entrou_fila_em))) : b.d.filas.find((fl) => fl.id === c.fila_id)?.nome ?? "—"),
      { valor: (g) => ({ quantidade: g.length, tme_min: media(g.filter((c) => c.atendido_em).map((c) => (ms(c.atendido_em) - ms(c.entrou_fila_em)) / 60_000)), tma_min: media(g.filter((c) => c.encerrado_em && c.atendido_em).map((c) => (ms(c.encerrado_em) - ms(c.atendido_em)) / 60_000)) } as Record<string, number | null>)[cfg.metrica] ?? g.length });
  } else {
    const xs = b.d.avaliacoes.filter((a) => dentro(a.criado_em, j));
    linhas = agrupar(xs, (a) => (cfg.agrupar_por === "atendente" ? a.atendente_nome ?? "—" : cfg.agrupar_por === "empresa" ? a.empresa ?? "—" : cfg.agrupar_por === "dia" ? rotuloDia(diaLocal(b, ms(a.criado_em))) : a.fila_nome ?? "—"),
      { valor: (g) => ({ quantidade: g.length, nota_media: media(g.map((a) => a.nota)), csat_pct: pct(g.filter((a) => a.nota >= 4).length, g.length) } as Record<string, number | null>)[cfg.metrica] ?? g.length });
  }
  if (cfg.agrupar_por !== "dia") linhas.sort((a, z) => ((z.valor as number) ?? 0) - ((a.valor as number) ?? 0));
  else linhas.sort((a, z) => String(a.grupo).slice(3).localeCompare(String(z.grupo).slice(3)) || String(a.grupo).localeCompare(String(z.grupo)));
  const rotuloMetrica = ({ quantidade: "Quantidade", tmr_horas: "TMR (h)", tmpr_min: "TMPR (min)", sla_pct: "SLA (%)", tme_min: "TME (min)", tma_min: "TMA (min)", nota_media: "Nota média", csat_pct: "CSAT (%)" } as Record<string, string>)[cfg.metrica] ?? cfg.metrica;
  return {
    id: "personalizado", titulo: cfg.nome, descricao: `Fonte: ${cfg.fonte} · agrupado por ${cfg.agrupar_por} · últimos ${cfg.periodo_dias} dias.`,
    colunas: [{ chave: "grupo", rotulo: cfg.agrupar_por[0].toUpperCase() + cfg.agrupar_por.slice(1) }, { chave: "valor", rotulo: rotuloMetrica, formato: "numero" }],
    linhas, grafico: graficoDe(linhas.slice(0, 20), "grupo", [["valor", rotuloMetrica]], cfg.agrupar_por === "dia" ? "linha" : "barra_horizontal"),
  };
}

// ---------------------------------------------------------------- CSV

/** CSV com ";" (abre direto no Excel em português). Quem baixa o arquivo acrescenta o BOM. */
export function csv(linhas: Record<string, unknown>[], colunas?: string[]): string {
  const cols = colunas ?? (linhas.length ? Object.keys(linhas[0]) : []);
  if (!cols.length) return "";
  const esc = (v: unknown) => {
    let s = v === null || v === undefined ? "" : String(v);
    // Evita fórmulas no Excel (injeção de CSV).
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[";\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return [cols.join(";"), ...linhas.map((l) => cols.map((c) => esc(l[c])).join(";"))].join("\n");
}
