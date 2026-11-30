// API de tickets: ponto de entrada único, versionado em /api/v1.
// URL pública: <projeto>/functions/v1/api/v1/<rota>
//
// A verificação de JWT do Supabase está desligada para esta função
// (config.jsonc > functions.api.verify_jwt = false): a autenticação é
// da própria API (token da conta e SSO), a partir da etapa 4.
import "@supabase/functions-js/edge-runtime.d.ts";
import { cabecalhosCors, respostaErro, respostaJson } from "../_shared/http.ts";

type Rota = (req: Request) => Response | Promise<Response>;

const rotas: Record<string, Rota> = {
  "GET /saude": () => respostaJson({ status: "ok", versao: "v1" }),
};

/** Tira o prefixo "/api/v1" do caminho. Retorna null se não for v1. */
function caminhoV1(url: URL): string | null {
  const caminho = url.pathname.replace(/^\/api/, "").replace(/\/+$/, "");
  if (!caminho.startsWith("/v1")) return null;
  return caminho.slice(3) || "/";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cabecalhosCors });
  }

  const caminho = caminhoV1(new URL(req.url));
  const rota = caminho === null ? undefined : rotas[`${req.method} ${caminho}`];
  if (!rota) {
    return respostaErro(404, "nao_encontrado", "Rota não encontrada.");
  }

  try {
    return await rota(req);
  } catch (erro) {
    // Nunca registrar corpo da requisição nem cabeçalhos (podem ter segredos).
    console.error("erro_interno", erro instanceof Error ? erro.message : String(erro));
    return respostaErro(500, "erro_interno", "Erro interno. Tente novamente.");
  }
});
