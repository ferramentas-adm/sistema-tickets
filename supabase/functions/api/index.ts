// API de tickets: ponto de entrada único, versionado em /api/v1.
// URL pública: <projeto>/functions/v1/api/v1/<rota>
//
// A verificação de JWT do Supabase está desligada para esta função
// (config.jsonc > functions.api.verify_jwt = false): a autenticação é da própria API
// (token da conta e SSO), em auth.ts.
import "@supabase/functions-js/edge-runtime.d.ts";
import { cabecalhosCors, ErroApi, erroDoBanco, respostaErro, respostaJson } from "../_shared/http.ts";
import { autenticar, type Contexto, trocarSso } from "./auth.ts";
import * as admin from "./rotas/admin.ts";
import * as distribuicao from "./distribuicao.ts";
import { enviarAnexos, urlDoAnexo } from "./rotas/anexos.ts";
import * as chat from "./rotas/chat.ts";
import * as conhecimento from "./rotas/conhecimento.ts";
import { processarEmails } from "./rotas/emails.ts";
import * as fase1 from "./rotas/fase1.ts";
import * as gerais from "./rotas/gerais.ts";
import * as indicadores from "./rotas/indicadores.ts";
import * as lgpd from "./rotas/lgpd.ts";
import { saude } from "./rotas/saude.ts";
import * as tickets from "./rotas/tickets.ts";
import { lerJson, UUID } from "./util.ts";

type Entrada = { req: Request; url: URL; p: Record<string, string>; c: Contexto };
type Manipulador = (e: Entrada) => Promise<unknown>;
type Rota = { metodo: string; partes: string[]; publica: boolean; fn: Manipulador };

const rotas: Rota[] = [];
function rota(metodo: string, caminho: string, fn: Manipulador, publica = false) {
  rotas.push({ metodo, partes: caminho.split("/").filter(Boolean), publica, fn });
}

// Públicas
rota("GET", "/saude", () => saude(), true);
rota("POST", "/auth/sso", async ({ req }) => trocarSso(await lerJson(req), req), true);
// Interna: chamada pelo pg_cron com o segredo do cron (ver rotas/emails.ts).
rota("POST", "/interno/emails", ({ req }) => processarEmails(req), true);

// Usuário e categorias
rota("GET", "/me", ({ c }) => gerais.me(c));
rota("GET", "/categorias", ({ c, url }) => gerais.listarCategorias(c, url));

// Chamados
rota("POST", "/tickets", async ({ c, req }) => tickets.criarTicket(c, await lerJson(req)));
rota("GET", "/tickets", ({ c, url }) => tickets.listarTickets(c, url));
rota("GET", "/tickets/:id", ({ c, p }) => tickets.detalharTicket(c, p.id));
rota("GET", "/tickets/:id/cliente", ({ c, p }) => tickets.clienteDoTicket(c, p.id));
rota("PATCH", "/tickets/:id", async ({ c, p, req }) => tickets.alterarTicket(c, p.id, await lerJson(req)));
rota("POST", "/tickets/:id/assumir", ({ c, p }) => tickets.assumirTicket(c, p.id));
rota("POST", "/tickets/:id/escalar", async ({ c, p, req }) => tickets.escalarTicket(c, p.id, await lerJson(req)));
rota("POST", "/tickets/:id/mensagens", async ({ c, p, req }) => tickets.criarMensagem(c, p.id, await lerJson(req)));
rota("POST", "/tickets/:id/anexos", ({ c, p, req }) => enviarAnexos(c, p.id, req));
rota("POST", "/tickets/:id/resolver", async ({ c, p, req }) => tickets.resolverTicket(c, p.id, await lerJson(req)));
rota("POST", "/tickets/:id/confirmar", ({ c, p }) => tickets.confirmarTicket(c, p.id));
rota("POST", "/tickets/:id/reabrir", async ({ c, p, req }) => tickets.reabrirTicket(c, p.id, await lerJson(req)));
rota("GET", "/anexos/:id", ({ c, p }) => urlDoAnexo(c, p.id));

// Notificações
rota("GET", "/notificacoes", ({ c, url }) => gerais.listarNotificacoes(c, url));
rota("POST", "/notificacoes/:id/lida", ({ c, p }) => gerais.marcarLida(c, p.id));

// Configurações do gestor
for (const nome of Object.keys(admin.RECURSOS)) {
  if (nome !== "categorias") rota("GET", `/${nome}`, ({ c, url }) => admin.listarRecurso(c, nome, url));
  rota("POST", `/${nome}`, async ({ c, req }) => admin.criarRecurso(c, nome, await lerJson(req)));
  rota("PATCH", `/${nome}/:id`, async ({ c, p, req }) => admin.alterarRecurso(c, nome, p.id, await lerJson(req)));
  if (admin.RECURSOS[nome].podeApagar) rota("DELETE", `/${nome}/:id`, ({ c, p }) => admin.apagarRecurso(c, nome, p.id));
}
rota("GET", "/filas/:id/membros", ({ c, p }) => admin.listarMembros(c, p.id));
rota("POST", "/filas/:id/membros", async ({ c, p, req }) => admin.adicionarMembro(c, p.id, await lerJson(req)));
rota("DELETE", "/filas/:id/membros/:usuario_id", ({ c, p }) => admin.removerMembro(c, p.id, p.usuario_id));
rota("GET", "/calendarios/:id/turnos", ({ c, p }) => admin.listarTurnos(c, p.id));
rota("POST", "/calendarios/:id/turnos", async ({ c, p, req }) => admin.criarTurno(c, p.id, await lerJson(req)));
rota("DELETE", "/calendarios/:id/turnos/:turno_id", ({ c, p }) => admin.apagarTurno(c, p.id, p.turno_id));
rota("GET", "/configuracoes", ({ c }) => gerais.lerConfiguracoes(c));
rota("PUT", "/configuracoes", async ({ c, req }) => gerais.salvarConfiguracoes(c, await lerJson(req)));

// Sincronização com a plataforma de origem (token da conta)
rota("POST", "/empresas-clientes", async ({ c, req }) => gerais.sincronizarEmpresas(c, await lerJson(req)));
rota("GET", "/empresas-clientes", ({ c }) => gerais.listarEmpresas(c));
rota("POST", "/usuarios", async ({ c, req }) => gerais.sincronizarUsuarios(c, await lerJson(req)));
rota("GET", "/usuarios", ({ c, url }) => gerais.listarUsuarios(c, url));

// Sistema completo · fase 1
rota("PUT", "/me/status", async ({ c, req }) => fase1.mudarStatus(c, await lerJson(req)));
rota("GET", "/equipe/status", ({ c }) => fase1.statusEquipe(c));
rota("GET", "/equipe/:id/atividade", ({ c, p }) => fase1.atividadeAtendente(c, p.id));
rota("GET", "/pausas", ({ c }) => fase1.listarPausas(c));
rota("GET", "/admin/papeis", ({ c }) => fase1.rotasPapeis(c, "GET", undefined, {}));
rota("POST", "/admin/papeis", async ({ c, req }) => fase1.rotasPapeis(c, "POST", undefined, await lerJson(req)));
rota("PUT", "/admin/papeis/:id", async ({ c, p, req }) => fase1.rotasPapeis(c, "PUT", p.id, await lerJson(req)));
rota("DELETE", "/admin/papeis/:id", ({ c, p }) => fase1.rotasPapeis(c, "DELETE", p.id, {}));
rota("GET", "/admin/equipe", ({ c }) => fase1.rotasEquipe(c, "GET", undefined, {}));
rota("POST", "/admin/equipe", async ({ c, req }) => fase1.rotasEquipe(c, "POST", undefined, await lerJson(req)));
rota("PATCH", "/admin/equipe/:id", async ({ c, p, req }) => fase1.rotasEquipe(c, "PATCH", p.id, await lerJson(req)));
for (const qual of ["politicas", "conta", "chat-config", "seguranca", "inativos"]) {
  rota("GET", `/admin/${qual}`, ({ c }) => fase1.rotasConfigJson(c, "GET", qual, {}));
  rota("PUT", `/admin/${qual}`, async ({ c, req }) => fase1.rotasConfigJson(c, "PUT", qual, await lerJson(req)));
}
rota("POST", "/tickets/:id/avaliar", async ({ c, p, req }) => fase1.avaliarTicket(c, p.id, await lerJson(req)));
rota("GET", "/tickets/:id/avaliacao", ({ c, p }) => fase1.avaliacaoDoTicket(c, p.id));
rota("GET", "/avaliacoes", ({ c, url }) => fase1.listarAvaliacoes(c, url));
rota("GET", "/admin/distribuicao", ({ c }) => distribuicao.verDistribuicao(c));
rota("PUT", "/admin/distribuicao", async ({ c, req }) => distribuicao.salvarDistribuicao(c, await lerJson(req)));
rota("POST", "/admin/distribuicao/executar", async ({ c, req }) => distribuicao.executarDistribuicao(c, await lerJson(req).catch(() => ({}))));
rota("GET", "/admin/log-acessos", ({ c }) => fase1.logAcessos(c));
rota("GET", "/admin/auditoria", ({ c }) => fase1.auditoria(c));

// Sistema completo · fase 2: chat ao vivo e chatbot
rota("GET", "/chat/config", ({ c }) => chat.configPublica(c));
rota("GET", "/chat/ativo", ({ c }) => chat.chatAtivo(c));
rota("POST", "/chat/iniciar", ({ c }) => chat.iniciarChat(c));
rota("GET", "/chat/:id", ({ c, p }) => chat.verChatCliente(c, p.id));
rota("POST", "/chat/:id/mensagens", async ({ c, p, req }) => chat.mensagemDoCliente(c, p.id, await lerJson(req)));
rota("POST", "/chat/:id/encerrar", ({ c, p }) => chat.clienteEncerra(c, p.id));
rota("POST", "/chat/:id/avaliar", async ({ c, p, req }) => chat.avaliarChat(c, p.id, await lerJson(req)));
rota("GET", "/chats", ({ c, url }) => chat.listarChats(c, url));
rota("GET", "/chats/:id", ({ c, p }) => chat.verChatTime(c, p.id));
rota("POST", "/chats/:id/aceitar", ({ c, p }) => chat.aceitarChat(c, p.id));
rota("POST", "/chats/:id/mensagens", async ({ c, p, req }) => chat.mensagemDoAtendente(c, p.id, await lerJson(req)));
rota("POST", "/chats/:id/transferir", async ({ c, p, req }) => chat.transferirChat(c, p.id, await lerJson(req)));
rota("POST", "/chats/:id/encerrar", ({ c, p }) => chat.atendenteEncerra(c, p.id));
rota("POST", "/chats/:id/converter", async ({ c, p, req }) => chat.converterChat(c, p.id, await lerJson(req)));
rota("GET", "/chatbots", ({ c }) => chat.rotasChatbots(c, "GET", undefined, {}));
rota("POST", "/chatbots", async ({ c, req }) => chat.rotasChatbots(c, "POST", undefined, await lerJson(req)));
rota("PUT", "/chatbots/:id", async ({ c, p, req }) => chat.rotasChatbots(c, "PUT", p.id, await lerJson(req)));
rota("DELETE", "/chatbots/:id", ({ c, p }) => chat.rotasChatbots(c, "DELETE", p.id, {}));
rota("POST", "/chatbots/:id/simular", async ({ c, p, req }) => chat.simularChatbot(c, p.id, await lerJson(req)));

// Sistema completo · fase 3: indicadores, relatórios e exportação
rota("GET", "/painel", ({ c, url }) => indicadores.painel(c, url));
rota("GET", "/inicio", ({ c }) => indicadores.inicio(c));
rota("GET", "/inicio/contadores", ({ c }) => indicadores.contadoresMenu(c));
rota("GET", "/relatorios/catalogo", ({ c }) => Promise.resolve(indicadores.catalogo(c)));
rota("GET", "/relatorios/:chave", ({ c, p, url }) => indicadores.verRelatorio(c, p.chave, url));
rota("GET", "/relatorios-personalizados", ({ c }) => indicadores.rotasPersonalizados(c, "GET", undefined, {}));
rota("POST", "/relatorios-personalizados", async ({ c, req }) => indicadores.rotasPersonalizados(c, "POST", undefined, await lerJson(req)));
rota("POST", "/relatorios-personalizados/previa", async ({ c, req }) => indicadores.previaPersonalizado(c, await lerJson(req)));
rota("GET", "/relatorios-personalizados/:id/resultado", ({ c, p }) => indicadores.rotasPersonalizados(c, "GET", p.id, {}));
rota("DELETE", "/relatorios-personalizados/:id", ({ c, p }) => indicadores.rotasPersonalizados(c, "DELETE", p.id, {}));
rota("GET", "/exportar/:chave", ({ c, p }) => indicadores.exportar(c, p.chave));

// Base de conhecimento (FAQ) por produto
rota("GET", "/produtos", ({ c }) => conhecimento.listarProdutos(c));
rota("POST", "/produtos", async ({ c, req }) => conhecimento.salvarProdutos(c, await lerJson(req)));
rota("PATCH", "/produtos/:id", async ({ c, p, req }) => conhecimento.alterarProduto(c, p.id, await lerJson(req)));
rota("PUT", "/empresas-clientes/:id/produtos", async ({ c, p, req }) => conhecimento.trocarProdutosDaEmpresa(c, p.id, await lerJson(req)));
rota("GET", "/artigos", ({ c, url }) => conhecimento.listarArtigos(c, url));
rota("POST", "/artigos", async ({ c, req }) => conhecimento.criarArtigo(c, await lerJson(req)));
rota("POST", "/artigos/importar", async ({ c, req }) => conhecimento.importarArtigos(c, await lerJson(req)));
rota("GET", "/artigos/:id", ({ c, p }) => conhecimento.verArtigo(c, p.id));
rota("PATCH", "/artigos/:id", async ({ c, p, req }) => conhecimento.alterarArtigo(c, p.id, await lerJson(req)));
rota("DELETE", "/artigos/:id", ({ c, p }) => conhecimento.apagarArtigo(c, p.id));
rota("POST", "/artigos/:id/util", async ({ c, p, req }) => conhecimento.votarArtigo(c, p.id, await lerJson(req)));

// LGPD
rota("GET", "/usuarios/:id/exportacao", ({ c, p }) => lgpd.exportarUsuario(c, p.id));
rota("POST", "/usuarios/:id/anonimizar", ({ c, p }) => lgpd.anonimizarUsuario(c, p.id));

/** Tira o prefixo "/api/v1" do caminho. Retorna null se não for v1. */
function caminhoV1(url: URL): string | null {
  const caminho = url.pathname.replace(/^\/api/, "").replace(/\/+$/, "");
  if (!caminho.startsWith("/v1")) return null;
  return caminho.slice(3) || "/";
}

function encontrar(metodo: string, caminho: string): { rota: Rota; p: Record<string, string> } | null {
  const partes = caminho.split("/").filter(Boolean);
  for (const r of rotas) {
    if (r.metodo !== metodo || r.partes.length !== partes.length) continue;
    const p: Record<string, string> = {};
    let ok = true;
    for (let i = 0; i < partes.length && ok; i++) {
      const esperado = r.partes[i];
      if (esperado === ":chave") {
        // Chave textual (ex.: id de relatório do catálogo): letras minúsculas, números e "-".
        if (!/^[a-z0-9-]{1,40}$/.test(partes[i])) ok = false;
        else p.chave = partes[i];
      } else if (esperado.startsWith(":")) {
        // Ids malformados respondem 404, como um id inexistente.
        if (!UUID.test(partes[i])) ok = false;
        else p[esperado.slice(1)] = partes[i];
      } else if (esperado !== partes[i]) ok = false;
    }
    if (ok) return { rota: r, p };
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cabecalhosCors });
  }

  const url = new URL(req.url);
  const caminho = caminhoV1(url);
  const achada = caminho === null ? null : encontrar(req.method, caminho);
  if (!achada) {
    return respostaErro(404, "nao_encontrado", "Rota não encontrada.");
  }

  try {
    const c = achada.rota.publica ? (null as unknown as Contexto) : await autenticar(req);
    const resultado = await achada.rota.fn({ req, url, p: achada.p, c });
    if (resultado && typeof resultado === "object" && "status" in resultado && "corpo" in resultado) {
      const r = resultado as { status: number; corpo: unknown };
      return respostaJson(r.corpo, r.status);
    }
    return respostaJson(resultado);
  } catch (erro) {
    if (erro instanceof ErroApi) return respostaErro(erro.status, erro.codigo, erro.message, erro.campo, erro.cabecalhos);
    const doBanco = erroDoBanco(erro);
    if (doBanco) return respostaErro(doBanco.status, doBanco.codigo, doBanco.message, doBanco.campo);
    // Nunca registrar corpo da requisição nem cabeçalhos (podem ter segredos).
    console.error("erro_interno", erro instanceof Error ? erro.message : String(erro));
    return respostaErro(500, "erro_interno", "Erro interno. Tente novamente.");
  }
});
