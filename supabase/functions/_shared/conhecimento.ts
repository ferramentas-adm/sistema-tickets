// Base de conhecimento (FAQ) por produto: funções puras, usadas pela API (Deno) e pela
// demonstração (web). Um artigo sem produto vale para todos os clientes; com produtos, só
// para clientes cuja empresa tem pelo menos um deles. Rascunho nunca aparece para o cliente.
import { invalido } from "./http.ts";

export type ArtigoBase = {
  titulo: string;
  resposta: string;
  secao: string | null;
  palavras_chave: string[];
  /** Ids dos produtos. Lista vazia = artigo geral (todos os clientes). */
  produtos: string[];
  publicado: boolean;
};

export function visivelParaCliente(artigo: Pick<ArtigoBase, "produtos" | "publicado">, produtosDaEmpresa: string[]): boolean {
  if (!artigo.publicado) return false;
  if (artigo.produtos.length === 0) return true;
  return artigo.produtos.some((p) => produtosDaEmpresa.includes(p));
}

export const normalizar = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * Busca simples para algumas centenas de artigos: todos os termos (3+ letras, sem acento)
 * contam; casar no título vale mais que na palavra-chave, que vale mais que na resposta.
 * Devolve só quem casou, do mais relevante para o menos.
 */
export function buscarArtigos<T extends Pick<ArtigoBase, "titulo" | "resposta" | "palavras_chave">>(artigos: T[], termo: string, limite = 20): T[] {
  // Raiz simples: palavras de 6+ letras perdem as 2 últimas (trocar → troc, cancelar → cancel),
  // para casar com outras formas da mesma palavra (troca, cancelamento).
  const termos = [...new Set(normalizar(termo).split(/[^\p{L}\p{N}]+/u).filter((p) => p.length >= 3)
    .map((p) => (p.length >= 6 ? p.slice(0, -2) : p)))];
  if (termos.length === 0) return [];
  const textos = artigos.map((a) => ({
    titulo: normalizar(a.titulo), chaves: normalizar(a.palavras_chave.join(" ")), resposta: normalizar(a.resposta),
  }));
  // Termo raro (aparece em poucos artigos) diz mais sobre a dúvida que um termo comum.
  const peso = new Map(termos.map((t) => {
    const comTermo = textos.filter((x) => x.titulo.includes(t) || x.chaves.includes(t) || x.resposta.includes(t)).length;
    return [t, Math.log(1 + artigos.length / Math.max(1, comTermo))];
  }));
  const pontuados = artigos.map((a, ordem) => {
    const { titulo, chaves, resposta } = textos[ordem];
    let pontos = 0;
    for (const t of termos) {
      const onde = titulo.includes(t) ? 5 : chaves.includes(t) ? 3 : resposta.includes(t) ? 1 : 0;
      pontos += onde * peso.get(t)!;
    }
    return { a, pontos, ordem };
  });
  return pontuados
    .filter((p) => p.pontos > 0)
    .sort((x, y) => y.pontos - x.pontos || x.ordem - y.ordem)
    .slice(0, limite)
    .map((p) => p.a);
}

export type ArtigoValidado = Partial<{
  codigo: string | null; titulo: string; resposta: string; secao: string | null; url: string | null;
  categoria_id: string | null; palavras_chave: string[]; produtos: string[]; publicado: boolean; a_validar: boolean; ordem: number;
}>;

function textoOpcional(v: unknown, campo: string, max: number): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "string") throw invalido(campo, `${campo} precisa ser texto.`);
  const t = v.trim();
  if (t.length > max) throw invalido(campo, `${campo} pode ter até ${max} caracteres.`);
  return t || null;
}

/** Valida o corpo de criação (parcial = false) ou de alteração (parcial = true). */
export function validarArtigo(corpo: Record<string, unknown>, parcial = false): ArtigoValidado {
  const v: ArtigoValidado = {};
  const tem = (k: string) => !parcial || k in corpo;
  if (tem("titulo")) {
    const t = textoOpcional(corpo.titulo, "titulo", 300);
    if (!t) throw invalido("titulo", "Informe a pergunta.");
    v.titulo = t;
  }
  if (tem("resposta")) {
    const r = textoOpcional(corpo.resposta, "resposta", 10000);
    if (!r) throw invalido("resposta", "Informe a resposta.");
    v.resposta = r;
  }
  if ("codigo" in corpo) v.codigo = textoOpcional(corpo.codigo, "codigo", 40);
  if ("secao" in corpo) v.secao = textoOpcional(corpo.secao, "secao", 100);
  if ("url" in corpo) {
    v.url = textoOpcional(corpo.url, "url", 1000);
    if (v.url && !/^https?:\/\//.test(v.url)) throw invalido("url", "O link precisa começar com http:// ou https://.");
  }
  if ("categoria_id" in corpo) v.categoria_id = textoOpcional(corpo.categoria_id, "categoria_id", 60);
  for (const k of ["palavras_chave", "produtos"] as const) {
    if (!(k in corpo) && parcial) continue;
    const lista = corpo[k] ?? [];
    if (!Array.isArray(lista) || lista.some((x) => typeof x !== "string")) throw invalido(k, `${k} precisa ser uma lista de textos.`);
    if (lista.length > 50) throw invalido(k, `${k} aceita até 50 itens.`);
    v[k] = [...new Set((lista as string[]).map((x) => x.trim()).filter(Boolean))];
  }
  for (const k of ["publicado", "a_validar"] as const) {
    if (!(k in corpo) && parcial) continue;
    if (corpo[k] !== undefined && typeof corpo[k] !== "boolean") throw invalido(k, `${k} precisa ser verdadeiro ou falso.`);
    v[k] = corpo[k] === true;
  }
  if ("ordem" in corpo) {
    const o = Number(corpo.ordem);
    if (!Number.isInteger(o) || o < 0 || o > 100000) throw invalido("ordem", "ordem precisa ser um número inteiro.");
    v.ordem = o;
  }
  return v;
}
