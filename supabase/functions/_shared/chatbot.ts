// Motor do chatbot: funções puras, usadas pela API (Deno) e pela demonstração (web).
// Um chatbot é uma lista de blocos ligados por id. O motor executa blocos até precisar
// de uma resposta do cliente (menu ou pergunta) ou chegar numa ação final.

export type BlocoChatbot =
  | { id: string; tipo: "mensagem"; texto: string; proximo: string | null }
  | { id: string; tipo: "menu"; texto: string; opcoes: { rotulo: string; proximo: string | null }[] }
  | { id: string; tipo: "pergunta"; texto: string; variavel: string; proximo: string | null }
  | { id: string; tipo: "artigo"; texto: string; artigo_id: string | null; proximo: string | null }
  | { id: string; tipo: "transferir"; texto: string; fila_id: string | null }
  | { id: string; tipo: "abrir_chamado"; texto: string; categoria_id: string | null }
  | { id: string; tipo: "encerrar"; texto: string };

export type Chatbot = {
  id: string;
  nome: string;
  ativo: boolean;
  canal: "chat";
  inicio: string;
  blocos: BlocoChatbot[];
  atualizado_em: string;
};

export type OpcaoBot = { id: string; rotulo: string };
export type AcaoBot =
  | null
  | { tipo: "transferir"; fila_id: string | null }
  | { tipo: "abrir_chamado"; categoria_id: string | null }
  | { tipo: "encerrar" };

export type ArtigoDoBot = { id: string; titulo: string; resposta: string; url: string | null };

/** Executa blocos a partir de `passo` até precisar de uma resposta do cliente. */
export function executarBot(
  bot: Pick<Chatbot, "blocos">,
  passo: string | null,
  dizer: (texto: string, opcoes?: OpcaoBot[]) => void,
  /** Artigos do FAQ que este cliente pode ver (quem chama já filtra por produto). */
  artigos: ArtigoDoBot[] = [],
): { aguardando: string | null; acao: AcaoBot } {
  let atual = passo;
  for (let guarda = 0; atual && guarda < 30; guarda++) {
    const b = bot.blocos.find((x) => x.id === atual);
    if (!b) break;
    switch (b.tipo) {
      case "mensagem": dizer(b.texto); atual = b.proximo; break;
      case "artigo": {
        const a = artigos.find((x) => x.id === b.artigo_id);
        dizer(a ? `${b.texto}\n\n📄 ${a.titulo}\n${a.resposta}${a.url ? `\n${a.url}` : ""}` : b.texto);
        atual = b.proximo; break;
      }
      case "menu": dizer(b.texto, b.opcoes.map((o, i) => ({ id: String(i), rotulo: o.rotulo }))); return { aguardando: b.id, acao: null };
      case "pergunta": dizer(b.texto); return { aguardando: b.id, acao: null };
      case "transferir": dizer(b.texto); return { aguardando: null, acao: { tipo: "transferir", fila_id: b.fila_id } };
      case "abrir_chamado": dizer(b.texto); return { aguardando: null, acao: { tipo: "abrir_chamado", categoria_id: b.categoria_id } };
      case "encerrar": dizer(b.texto); return { aguardando: null, acao: { tipo: "encerrar" } };
    }
  }
  return { aguardando: null, acao: null };
}

/** Próximo bloco depois da resposta do cliente ao bloco `passo` (menu repete se a opção não existir). */
export function proximoBloco(bot: Pick<Chatbot, "blocos">, passo: string, texto: string, opcao?: string): { proximo: string | null; variavel?: [string, string] } {
  const b = bot.blocos.find((x) => x.id === passo);
  if (!b) return { proximo: null };
  if (b.tipo === "menu") {
    const t = texto.toLowerCase().trim();
    const idx = opcao !== undefined ? Number(opcao) : b.opcoes.findIndex((o, i) => o.rotulo.toLowerCase() === t || String(i + 1) === t);
    return { proximo: b.opcoes[idx]?.proximo ?? passo };
  }
  if (b.tipo === "pergunta") return { proximo: b.proximo, variavel: [b.variavel, texto] };
  return { proximo: null };
}

/** Rótulo da opção escolhida num menu (para registrar o que o cliente "disse"). */
export function rotuloDaOpcao(bot: Pick<Chatbot, "blocos">, passo: string | null, opcao?: string): string | undefined {
  if (!passo || opcao === undefined) return undefined;
  const b = bot.blocos.find((x) => x.id === passo);
  return b?.tipo === "menu" ? b.opcoes[Number(opcao)]?.rotulo : undefined;
}

const TIPOS = ["mensagem", "menu", "pergunta", "artigo", "transferir", "abrir_chamado", "encerrar"];

/** Valida a estrutura de um chatbot. Devolve a mensagem do primeiro problema, ou null. */
export function validarChatbot(inicio: unknown, blocos: unknown): string | null {
  if (!Array.isArray(blocos) || blocos.length === 0) return "O chatbot precisa de pelo menos um bloco.";
  if (blocos.length > 200) return "O chatbot pode ter no máximo 200 blocos.";
  const ids = new Set<string>();
  for (const b of blocos as Record<string, unknown>[]) {
    if (!b || typeof b !== "object") return "Bloco inválido.";
    if (typeof b.id !== "string" || !b.id || b.id.length > 40) return "Todo bloco precisa de um id (até 40 caracteres).";
    if (ids.has(b.id)) return `Id de bloco repetido: ${b.id}.`;
    ids.add(b.id);
    if (!TIPOS.includes(b.tipo as string)) return `Tipo de bloco desconhecido: ${String(b.tipo)}.`;
    if (typeof b.texto !== "string" || b.texto.length > 2000) return `O bloco ${b.id} precisa de um texto (até 2000 caracteres).`;
    if (b.tipo === "menu" && (!Array.isArray(b.opcoes) || b.opcoes.length === 0 || b.opcoes.length > 12)) return `O menu ${b.id} precisa de 1 a 12 opções.`;
    if (b.tipo === "pergunta" && (typeof b.variavel !== "string" || !/^[a-z_][a-z0-9_]{0,39}$/.test(b.variavel))) return `A pergunta ${b.id} precisa de uma variável (letras minúsculas, números e _).`;
  }
  if (typeof inicio !== "string" || !ids.has(inicio)) return "O bloco inicial não existe.";
  const destinos = (blocos as Record<string, unknown>[]).flatMap((b) =>
    b.tipo === "menu" ? (b.opcoes as { rotulo?: unknown; proximo?: unknown }[]).map((o) => o?.proximo) : "proximo" in b ? [b.proximo] : []);
  for (const d of destinos) if (d !== null && d !== undefined && (typeof d !== "string" || !ids.has(d))) return `Ligação para um bloco que não existe: ${String(d)}.`;
  for (const b of blocos as Record<string, unknown>[]) {
    if (b.tipo === "menu" && (b.opcoes as { rotulo?: unknown }[]).some((o) => typeof o?.rotulo !== "string" || !o.rotulo)) return `Toda opção do menu ${b.id} precisa de um rótulo.`;
  }
  return null;
}
