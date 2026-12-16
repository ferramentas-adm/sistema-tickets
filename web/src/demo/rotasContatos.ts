// Rotas da aba "Contatos" (solicitações de contato) na API de DEMONSTRAÇÃO. Definem o contrato
// que o back-end real vai seguir. Os dados ficam no estado da demonstração (navegador).
import type { AssuntoContato, Contato, ResumoContatos, StatusContato, TramiteContato } from "../api/tiposSistema";
import type { Ctx } from "./rotasSistema";

type ContatoDemo = Omit<Contato, "cliente" | "assunto" | "responsavel" | "tramites_qtd" | "ultimo_tramite_em"> & {
  cliente_id: string; assunto_id: string; responsavel_id: string | null;
};
type TramiteDemo = TramiteContato & { contato_id: string };
export type EstadoContatos = { assuntos: AssuntoContato[]; contatos: ContatoDemo[]; tramites: TramiteDemo[]; ultimoNumero: number };

type Corpo = Record<string, unknown>;
const HORA = 3_600_000;
const ORDEM_PRIORIDADE = { urgente: 0, alta: 1, normal: 2, baixa: 3 } as const;

const ASSUNTOS: AssuntoContato[] = [
  { id: "as-reclamacao", nome: "Reclamação", prioridade: "urgente", ativo: true },
  { id: "as-financeiro", nome: "Financeiro e cobrança", prioridade: "alta", ativo: true },
  { id: "as-contrato", nome: "Renovação ou mudança de contrato", prioridade: "alta", ativo: true },
  { id: "as-operacao", nome: "Alinhamento da operação", prioridade: "normal", ativo: true },
  { id: "as-resultados", nome: "Resultados e relatórios", prioridade: "normal", ativo: true },
  { id: "as-treinamento", nome: "Treinamento da equipe", prioridade: "baixa", ativo: true },
  { id: "as-outros", nome: "Outros", prioridade: "normal", ativo: true },
];

// [cliente (índice), assunto, valor, origem, horas atrás, trâmites (lado e texto), resolvido?]
const EXEMPLOS: [number, string, number | null, "cliente" | "time", number, ["cliente" | "time", string][], boolean][] = [
  [0, "as-financeiro", 4800, "cliente", 3, [["cliente", "Recebi duas cobranças da mensalidade de dezembro. Podem verificar?"]], false],
  [1, "as-contrato", 12500, "time", 26, [["time", "Olá! O contrato de vocês vence em 30 dias. Podemos marcar uma conversa sobre a renovação?"], ["cliente", "Podemos sim. Quinta às 10h funciona?"]], false],
  [2, "as-reclamacao", null, "cliente", 5, [["cliente", "O SDR não retornou três leads quentes de ontem. Preciso de um retorno hoje."], ["time", "Sentimos muito. Já estamos levantando os três leads e te retornamos até as 16h."]], false],
  [3, "as-operacao", 3200, "time", 50, [["time", "Queremos alinhar o novo roteiro de abordagem do closer. Pode revisar o anexo?"]], false],
  [4, "as-resultados", null, "cliente", 74, [["cliente", "Gostaria de entender a queda de agendamentos na última semana."], ["time", "Separei os números por canal. A queda veio do Instagram, que ficou 3 dias sem publicação."], ["cliente", "Entendi. Como evitamos isso?"]], false],
  [5, "as-treinamento", 900, "cliente", 120, [["cliente", "Entrou uma vendedora nova. Vocês fazem o treinamento no Silva Connect?"]], false],
  [6, "as-financeiro", 2100, "time", 8, [["time", "A nota fiscal de novembro foi reenviada para o e-mail do financeiro."]], false],
  [7, "as-outros", null, "cliente", 200, [["cliente", "Mudamos o endereço da empresa. Onde atualizo?"], ["time", "Já atualizamos aqui. Pode conferir na aba Empresa."], ["cliente", "Conferido, obrigado!"]], true],
  [8, "as-contrato", 18900, "time", 320, [["time", "Proposta do plano Terceirização + Marketing enviada."], ["cliente", "Aprovado, podem seguir."]], true],
  [9, "as-operacao", 1500, "cliente", 410, [["cliente", "Podemos mudar o horário do SDR para 8h às 17h?"], ["time", "Feito, vale a partir de segunda."]], true],
  [0, "as-resultados", null, "time", 500, [["time", "Segue o relatório mensal com 42 reuniões agendadas."], ["cliente", "Ótimo resultado, obrigado."]], true],
  [2, "as-treinamento", 600, "time", 610, [["time", "Treinamento da IA de SDR agendado para sexta."], ["cliente", "Combinado."]], true],
];

/** Cria os dados de exemplo na primeira vez que a aba é aberta (estado antigo não tem contatos). */
export function estadoContatos(ctx: Ctx): EstadoContatos {
  const s = ctx.s as typeof ctx.s & { contatos?: EstadoContatos };
  if (s.contatos) return s.contatos;
  const agora = Date.now();
  const clientes = ctx.estado.usuarios.filter((x) => x.perfil === "cliente" && x.ativo);
  const time = ctx.estado.usuarios.filter((x) => x.perfil !== "cliente" && x.ativo);
  const st: EstadoContatos = { assuntos: ASSUNTOS.map((a) => ({ ...a })), contatos: [], tramites: [], ultimoNumero: 0 };
  EXEMPLOS.forEach(([ci, assunto, valor, origem, horas, falas, resolvido], i) => {
    const cli = clientes[ci % Math.max(1, clientes.length)];
    if (!cli) return;
    const resp = time.length ? time[i % time.length] : null;
    const criado = agora - horas * HORA;
    const id = ctx.id();
    st.ultimoNumero += 1;
    falas.forEach(([lado, corpo], k) => st.tramites.push({
      id: ctx.id(), contato_id: id, lado, corpo, criado_em: new Date(criado + k * 2 * HORA).toISOString(),
      autor_nome: lado === "cliente" ? cli.nome : resp?.nome ?? "Time de suporte", email_enviado: lado === "time",
    }));
    const ultimo = falas[falas.length - 1][0];
    st.contatos.push({
      id, numero: st.ultimoNumero, origem, cliente_id: cli.id, assunto_id: assunto, valor, responsavel_id: resp?.id ?? null,
      status: resolvido ? "resolvido" : ultimo === "time" ? "aguardando_cliente" : falas.length === 1 ? "novo" : "aguardando_time",
      criado_em: new Date(criado).toISOString(),
      resolvido_em: resolvido ? new Date(criado + falas.length * 2 * HORA).toISOString() : null,
    });
  });
  s.contatos = st;
  return st;
}

function saida(ctx: Ctx, st: EstadoContatos, c: ContatoDemo): Contato {
  const cli = ctx.estado.usuarios.find((x) => x.id === c.cliente_id);
  const resp = ctx.estado.usuarios.find((x) => x.id === c.responsavel_id);
  const assunto = st.assuntos.find((a) => a.id === c.assunto_id) ?? ASSUNTOS[ASSUNTOS.length - 1];
  const trs = st.tramites.filter((t) => t.contato_id === c.id);
  return {
    id: c.id, numero: c.numero, origem: c.origem,
    cliente: { id: c.cliente_id, nome: cli?.nome ?? "Cliente removido", email: cli?.email ?? "", empresa: ctx.estado.empresas.find((e) => e.id === cli?.empresa_cliente_id)?.nome ?? null },
    assunto: { id: assunto.id, nome: assunto.nome, prioridade: assunto.prioridade },
    valor: c.valor, responsavel: resp ? { id: resp.id, nome: resp.nome } : null, status: c.status,
    criado_em: c.criado_em, ultimo_tramite_em: trs.length ? trs[trs.length - 1].criado_em : c.criado_em, tramites_qtd: trs.length,
    resolvido_em: c.resolvido_em,
  };
}

function resumo(st: EstadoContatos): ResumoContatos {
  const desde = Date.now() - 30 * 24 * HORA;
  const resolvidos = st.contatos.filter((c) => c.resolvido_em && Date.parse(c.resolvido_em) >= desde);
  const horas = resolvidos.map((c) => (Date.parse(c.resolvido_em!) - Date.parse(c.criado_em)) / HORA);
  return {
    em_aberto: st.contatos.filter((c) => c.status !== "resolvido").length,
    aguardando_time: st.contatos.filter((c) => c.status === "novo" || c.status === "aguardando_time").length,
    resolvidos_30d: resolvidos.length,
    tempo_medio_resolucao_h: horas.length ? Math.round(horas.reduce((a, b) => a + b, 0) / horas.length) : null,
  };
}

const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function rotasContatos(ctx: Ctx, metodo: string, partes: string[], q: URLSearchParams, c: Corpo): unknown {
  if (ctx.u.perfil === "cliente") throw ctx.erro(403, "sem_permissao", "Só para o time.");
  const st = estadoContatos(ctx);
  const [, b, d] = partes;

  if (b === "assuntos" && metodo === "GET") return { dados: st.assuntos.filter((a) => a.ativo) };
  if (b === "resumo" && metodo === "GET") return resumo(st);
  if (b === "responsaveis" && metodo === "GET") {
    return { dados: ctx.estado.usuarios.filter((x) => x.perfil !== "cliente" && x.ativo).map((x) => ({ id: x.id, nome: x.nome })) };
  }
  if (b === "clientes" && metodo === "GET") {
    return { dados: ctx.estado.usuarios.filter((x) => x.perfil === "cliente" && x.ativo).map((x) => ({
      id: x.id, nome: x.nome, email: x.email, empresa: ctx.estado.empresas.find((e) => e.id === x.empresa_cliente_id)?.nome ?? null,
    })) };
  }

  if (!b && metodo === "GET") {
    const situacao = q.get("situacao") ?? "abertos";
    const busca = (q.get("busca") ?? "").trim().toLowerCase();
    const ordenar = q.get("ordenar") ?? "-criado_em";
    let lista = st.contatos.map((x) => saida(ctx, st, x)).filter((x) =>
      (situacao === "todos" || (situacao === "resolvidos" ? x.status === "resolvido" : x.status !== "resolvido"))
      && (!q.get("assunto_id") || x.assunto.id === q.get("assunto_id"))
      && (!q.get("origem") || x.origem === q.get("origem"))
      && (!q.get("responsavel_id") || (q.get("responsavel_id") === "sem" ? !x.responsavel : x.responsavel?.id === q.get("responsavel_id")))
      && (!busca || `#${x.numero} ${x.cliente.nome} ${x.cliente.empresa ?? ""} ${x.assunto.nome}`.toLowerCase().includes(busca)));
    const desc = ordenar.startsWith("-");
    const campo = ordenar.replace(/^-/, "");
    const chave = (x: Contato): string | number => {
      switch (campo) {
        case "nome": return x.cliente.nome.toLocaleLowerCase("pt-BR");
        case "assunto": return x.assunto.nome.toLocaleLowerCase("pt-BR");
        case "prioridade": return ORDEM_PRIORIDADE[x.assunto.prioridade];
        case "valor": return x.valor ?? -1;
        case "responsavel": return x.responsavel?.nome.toLocaleLowerCase("pt-BR") ?? "￿";
        case "ultimo_tramite_em": return x.ultimo_tramite_em;
        default: return x.criado_em;
      }
    };
    lista = lista.sort((x, y) => {
      const a = chave(x), z = chave(y);
      const r = typeof a === "number" && typeof z === "number" ? a - z : String(a).localeCompare(String(z), "pt-BR");
      return desc ? -r : r;
    });
    return { dados: lista, total: lista.length };
  }

  if (!b && metodo === "POST") {
    const cliente = ctx.estado.usuarios.find((x) => x.id === c.cliente_id && x.perfil === "cliente");
    if (!cliente) throw ctx.erro(400, "validacao", "Escolha o cliente.", "cliente_id");
    const assunto = st.assuntos.find((a) => a.id === c.assunto_id && a.ativo);
    if (!assunto) throw ctx.erro(400, "validacao", "Escolha o assunto.", "assunto_id");
    const mensagem = texto(c.mensagem);
    if (mensagem.length < 10) throw ctx.erro(400, "validacao", "Escreva a mensagem (mínimo de 10 caracteres).", "mensagem");
    const valor = c.valor === null || c.valor === undefined || c.valor === "" ? null : Number(c.valor);
    if (valor !== null && (!Number.isFinite(valor) || valor < 0)) throw ctx.erro(400, "validacao", "Valor inválido.", "valor");
    const resp = c.responsavel_id ? ctx.estado.usuarios.find((x) => x.id === c.responsavel_id && x.perfil !== "cliente") : ctx.u;
    const agora = new Date().toISOString();
    st.ultimoNumero += 1;
    const novo: ContatoDemo = {
      id: ctx.id(), numero: st.ultimoNumero, origem: "time", cliente_id: cliente.id, assunto_id: assunto.id, valor,
      responsavel_id: resp?.id ?? null, status: "aguardando_cliente", criado_em: agora, resolvido_em: null,
    };
    st.contatos.push(novo);
    st.tramites.push({ id: ctx.id(), contato_id: novo.id, lado: "time", autor_nome: ctx.u.nome, corpo: mensagem, email_enviado: c.avisar_email !== false, criado_em: agora });
    return saida(ctx, st, novo);
  }

  const contato = st.contatos.find((x) => x.id === b);
  if (!contato) throw ctx.erro(404, "nao_encontrado", "Contato não encontrado.");

  if (!d && metodo === "GET") {
    return { contato: saida(ctx, st, contato), tramites: st.tramites.filter((t) => t.contato_id === contato.id).map(({ contato_id: _, ...t }) => t) };
  }
  if (!d && metodo === "PATCH") {
    if ("responsavel_id" in c) contato.responsavel_id = (c.responsavel_id as string) || null;
    if (c.assunto_id) {
      if (!st.assuntos.some((a) => a.id === c.assunto_id)) throw ctx.erro(400, "validacao", "Assunto inválido.", "assunto_id");
      contato.assunto_id = String(c.assunto_id);
    }
    return saida(ctx, st, contato);
  }
  if (d === "tramites" && metodo === "POST") {
    const corpo = texto(c.corpo);
    if (corpo.length < 2) throw ctx.erro(400, "validacao", "Escreva a resposta.", "corpo");
    if (contato.status === "resolvido") throw ctx.erro(409, "contato_resolvido", "Reabra o contato antes de responder.");
    st.tramites.push({ id: ctx.id(), contato_id: contato.id, lado: "time", autor_nome: ctx.u.nome, corpo, email_enviado: true, criado_em: new Date().toISOString() });
    contato.status = "aguardando_cliente";
    if (!contato.responsavel_id) contato.responsavel_id = ctx.u.id;
    if (c.resolver === true) { contato.status = "resolvido"; contato.resolvido_em = new Date().toISOString(); }
    return saida(ctx, st, contato);
  }
  if ((d === "resolver" || d === "reabrir") && metodo === "POST") {
    const novo: StatusContato = d === "resolver" ? "resolvido" : "aguardando_time";
    if ((d === "resolver") === (contato.status === "resolvido")) throw ctx.erro(409, "transicao_invalida", d === "resolver" ? "O contato já está resolvido." : "O contato não está resolvido.");
    contato.status = novo;
    contato.resolvido_em = d === "resolver" ? new Date().toISOString() : null;
    return saida(ctx, st, contato);
  }
  throw ctx.erro(404, "nao_encontrado", "Rota não encontrada.");
}
