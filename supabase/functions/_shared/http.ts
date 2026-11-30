// Respostas HTTP padrão da API de tickets (escopo, seção 9.1).

export const cabecalhosCors: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-client-info, apikey",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
};

export function respostaJson(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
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
): Response {
  return respostaJson({ erro: { codigo, mensagem, ...(campo ? { campo } : {}) } }, status);
}
