// Respostas HTTP padrão da API de tickets (escopo, seção 9.1).

export const cabecalhosCors: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-client-info, apikey",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
};

export function respostaJson(corpo: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(corpo), {
    status,
    headers: { ...cabecalhosCors, "Content-Type": "application/json; charset=utf-8" },
  });
}

/** Formato de erro: { "erro": { "codigo", "mensagem", "campo"? } } */
export function respostaErro(
  status: number,
  codigo: string,
  mensagem: string,
  campo?: string,
  cabecalhos: Record<string, string> = {},
): Response {
  const r = respostaJson({ erro: { codigo, mensagem, ...(campo ? { campo } : {}) } }, status);
  for (const [k, v] of Object.entries(cabecalhos)) r.headers.set(k, v);
  return r;
}

/** Erro de negócio: a API responde com o status e o código informados. */
// Campos declarados por extenso (sem "parameter properties") para o módulo rodar também
// nos testes unitários do Node, que só removem tipos.
export class ErroApi extends Error {
  status: number;
  codigo: string;
  campo?: string;
  cabecalhos: Record<string, string>;
  constructor(status: number, codigo: string, mensagem: string, campo?: string, cabecalhos: Record<string, string> = {}) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
    this.campo = campo;
    this.cabecalhos = cabecalhos;
  }
}

export const naoEncontrado = (mensagem = "Não encontrado.") =>
  new ErroApi(404, "nao_encontrado", mensagem);
export const semPermissao = (mensagem = "Sem permissão para esta ação.") =>
  new ErroApi(403, "sem_permissao", mensagem);
export const invalido = (campo: string, mensagem: string) =>
  new ErroApi(400, "validacao", mensagem, campo);
export const transicaoInvalida = (mensagem: string) =>
  new ErroApi(409, "transicao_invalida", mensagem, "status");

/** Converte erros do Postgres em erros da API (sem expor detalhes internos). */
export function erroDoBanco(erro: unknown): ErroApi | null {
  const codigo = (erro as { code?: string })?.code;
  switch (codigo) {
    case "23505":
      return new ErroApi(409, "conflito", "Já existe um registro com esses dados.");
    case "23503":
      return new ErroApi(400, "referencia_invalida", "Referência a um registro que não existe.");
    case "23514":
    case "22P02":
    case "22007":
    case "22008":
    case "23502":
      return new ErroApi(400, "validacao", "Valor inválido.");
    case "P0002":
      return new ErroApi(409, "configuracao_incompleta", "Não há política de SLA ativa para este nível.");
    default:
      return null;
  }
}
