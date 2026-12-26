// API de tickets: servidor Express, versionado em /api/v1.
// URL: <servidor>/api/v1/<rota> (local: http://127.0.0.1:3000/api/v1).
//
// A autenticação é da própria API (token da conta, sessão e SSO), em auth.js.
// Este módulo só monta o app; quem sobe o servidor é servidor/main.js.
import express from "express";
import { Readable, Transform } from "node:stream";
import { cabecalhosCors, ErroApi, erroDoBanco, respostaErro, respostaJson } from "../compartilhado/http.js";
import { autenticar, trocarSso } from "./auth.js";
import * as acesso from "./rotas/acesso.js";
import * as admin from "./rotas/admin.js";
import * as distribuicao from "./distribuicao.js";
import * as equipeAcesso from "./rotas/equipe-acesso.js";
import { enviarAnexos, limiteDaConta, MAX_POR_ENVIO, urlDoAnexo } from "./rotas/anexos.js";
import * as cargos from "./rotas/cargos.js";
import * as chat from "./rotas/chat.js";
import * as emailEntrada from "./rotas/email-entrada.js";
import * as cnpj from "./rotas/cnpj.js";
import * as conhecimento from "./rotas/conhecimento.js";
import * as clientes from "./rotas/clientes.js";
import * as contatos from "./rotas/contatos.js";
import * as documentos from "./rotas/documentos.js";
import { processarEmails } from "./rotas/emails.js";
import * as fase1 from "./rotas/fase1.js";
import * as gerais from "./rotas/gerais.js";
import * as indicadores from "./rotas/indicadores.js";
import * as lgpd from "./rotas/lgpd.js";
import * as plataforma from "./rotas/plataforma.js";
import { saude } from "./rotas/saude.js";
import * as tickets from "./rotas/tickets.js";
import { comConta } from "./db.js";
import { lerJson, UUID } from "./util.js";
import { sincronizarInterno as sincronizarHelum } from "./helum.js";

const rotas = [];
function rota(metodo, caminho, fn, publica = false) {
    rotas.push({ metodo, partes: caminho.split("/").filter(Boolean), publica, fn });
}

// Públicas
rota("GET", "/saude", () => saude(), true);
rota("POST", "/auth/sso", async ({ req }) => trocarSso(await lerJson(req), req), true);
// Login autônomo (rotas/acesso.js): identidade no Supabase Auth, sessão desta API. Sem cadastro
// público (decisão 0018): as empresas nascem no painel da plataforma e as pessoas entram por convite.
rota("POST", "/auth/login", async ({ req }) => acesso.login(await lerJson(req), req), true);
rota("POST", "/auth/escolher", async ({ req }) => acesso.escolher(await lerJson(req), req), true);
rota("POST", "/auth/esqueci-senha", async ({ req }) => acesso.esqueciSenha(await lerJson(req), req), true);
rota("POST", "/auth/redefinir-senha", async ({ req }) => acesso.redefinirSenha(await lerJson(req), req), true);
rota("POST", "/auth/convite/consultar", async ({ req }) => acesso.consultarConvite(await lerJson(req), req), true);
rota("POST", "/auth/convite/aceitar", async ({ req }) => acesso.aceitarConvite(await lerJson(req), req), true);
rota("GET", "/auth/vinculos", ({ c }) => acesso.meusVinculos(c));
rota("POST", "/auth/trocar-empresa", async ({ c, req }) => acesso.trocarEmpresa(c, await lerJson(req), req));
rota("POST", "/auth/renovar", ({ c }) => acesso.renovar(c));
rota("POST", "/auth/sair", ({ c }) => acesso.sair(c));
// Interna: chamada pelo pg_cron com o segredo do cron (ver rotas/emails.ts).
rota("POST", "/interno/emails", ({ req }) => processarEmails(req), true);
// Resposta por e-mail (rotas/email-entrada.js): webhook do provedor, conferido pela assinatura.
rota("POST", "/webhooks/email", ({ req }) => emailEntrada.receberEmail(req), true);
// CNPJ (rotas/cnpj.js, docs/designs/cadastro-cnpj.md): resumo da Receita para os formulários (sessão do
// painel ou da equipe, conferida dentro da rota) e a rotina de preenchimento.
rota("POST", "/cnpj/consultar", async ({ req }) => cnpj.consultarFicha(await lerJson(req), req), true);
rota("POST", "/interno/cnpj/revalidar", ({ req }) => cnpj.revalidarInterno(req), true);
// Cliente top no Helum (servidor/helum.js): rotina chamada pelo pg_cron com o segredo do cron.
rota("POST", "/interno/helum/sincronizar", ({ req }) => sincronizarHelum(req), true);
// Painel da plataforma (rotas/plataforma.js): sessão do gestor do produto, sem conta, conferida dentro de cada rota.
rota("GET", "/plataforma/sessao", ({ req }) => plataforma.sessao(req), true);
rota("POST", "/plataforma/renovar", ({ req }) => plataforma.renovar(req), true);
rota("POST", "/plataforma/sair", ({ req }) => plataforma.sair(req), true);
rota("GET", "/plataforma/contas", ({ req }) => plataforma.listarContas(req), true);
rota("GET", "/plataforma/contas/:id", ({ req, p }) => plataforma.fichaConta(req, p.id), true);
rota("POST", "/plataforma/contas", async ({ req }) => plataforma.criarConta(req, await lerJson(req)), true);
rota("POST", "/plataforma/contas/:id/convite-dono", async ({ req, p }) => plataforma.reenviarConviteDono(req, p.id, await lerJson(req).catch(() => ({}))), true);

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
rota("POST", "/tickets/:id/prorrogar", async ({ c, p, req }) => tickets.prorrogarTicket(c, p.id, await lerJson(req)));
rota("POST", "/tickets/:id/resolver", async ({ c, p, req }) => tickets.resolverTicket(c, p.id, await lerJson(req)));
rota("POST", "/tickets/:id/confirmar", ({ c, p }) => tickets.confirmarTicket(c, p.id));
rota("POST", "/tickets/:id/encerrar", ({ c, p }) => tickets.encerrarPeloCliente(c, p.id));
rota("POST", "/tickets/:id/reabrir", ({ c, p }) => tickets.reabrirTicket(c, p.id));
rota("GET", "/anexos/:id", ({ c, p }) => urlDoAnexo(c, p.id));

// Notificações
rota("GET", "/notificacoes", ({ c, url }) => gerais.listarNotificacoes(c, url));
rota("POST", "/notificacoes/:id/lida", ({ c, p }) => gerais.marcarLida(c, p.id));

// Configurações do Operador
for (const nome of Object.keys(admin.RECURSOS)) {
    if (nome !== "categorias")
        rota("GET", `/${nome}`, ({ c, url }) => admin.listarRecurso(c, nome, url));
    rota("POST", `/${nome}`, async ({ c, req }) => admin.criarRecurso(c, nome, await lerJson(req)));
    rota("PATCH", `/${nome}/:id`, async ({ c, p, req }) => admin.alterarRecurso(c, nome, p.id, await lerJson(req)));
    if (admin.RECURSOS[nome].podeApagar)
        rota("DELETE", `/${nome}/:id`, ({ c, p }) => admin.apagarRecurso(c, nome, p.id));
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
// Aba Clientes (rotas/clientes.js). O caminho fixo vem antes de /empresas-clientes/:id.
rota("GET", "/empresas-clientes/painel", ({ c, url }) => clientes.painelClientes(c, url));
rota("GET", "/empresas-clientes/:id/ficha", ({ c, p }) => clientes.fichaCliente(c, p.id));
rota("PATCH", "/empresas-clientes/:id/informacoes", async ({ c, p, req }) => clientes.editarInformacoes(c, p.id, await lerJson(req)));
rota("PUT", "/empresas-clientes/:id/checklist", async ({ c, p, req }) => clientes.marcarChecklist(c, p.id, await lerJson(req)));
rota("PUT", "/empresas-clientes/:id/pm", async ({ c, p, req }) => clientes.definirPm(c, p.id, await lerJson(req)));
rota("GET", "/empresas-clientes/:id", ({ c, p }) => cnpj.fichaEmpresa(c, p.id));
rota("PATCH", "/empresas-clientes/:id", async ({ c, p, req }) => cnpj.editarEmpresa(c, p.id, await lerJson(req)));
rota("POST", "/empresas-clientes/:id/cnpj/atualizar", ({ c, p }) => cnpj.atualizarEmpresa(c, p.id));
// Conta assinante: ficha, edição e "Atualizar da Receita" (só o Dono, "Operador" nas telas).
rota("GET", "/conta", ({ c }) => cnpj.fichaConta(c));
rota("PATCH", "/conta", async ({ c, req }) => cnpj.editarConta(c, await lerJson(req)));
rota("POST", "/conta/cnpj/atualizar", ({ c }) => cnpj.atualizarConta(c));
rota("POST", "/usuarios", async ({ c, req }) => gerais.sincronizarUsuarios(c, await lerJson(req)));
rota("GET", "/usuarios", ({ c, url }) => gerais.listarUsuarios(c, url));

// Sistema completo · fase 1
rota("PUT", "/me/status", async ({ c, req }) => fase1.mudarStatus(c, await lerJson(req)));
rota("GET", "/equipe/status", ({ c }) => fase1.statusEquipe(c));
// Login autônomo, lado da empresa (rotas/equipe-acesso.js): convites de equipe e de clientes, desvincular e Dono.
rota("GET", "/equipe/convites", ({ c }) => equipeAcesso.listarConvites(c));
rota("POST", "/equipe/convites", async ({ c, req }) => equipeAcesso.criarConvite(c, await lerJson(req)));
rota("DELETE", "/equipe/convites/:id", ({ c, p }) => equipeAcesso.revogarConvite(c, p.id));
rota("POST", "/equipe/transferir-dono", async ({ c, req }) => equipeAcesso.transferirDono(c, await lerJson(req)));
rota("POST", "/equipe/:id/desvincular", ({ c, p }) => equipeAcesso.desvincular(c, p.id));
rota("POST", "/empresas-clientes/nova", async ({ c, req }) => equipeAcesso.criarEmpresaCliente(c, await lerJson(req)));
rota("GET", "/convites-clientes", ({ c }) => equipeAcesso.listarAcessosClientes(c));
rota("POST", "/convites-clientes", async ({ c, req }) => equipeAcesso.convidarCliente(c, await lerJson(req)));
rota("DELETE", "/convites-clientes/:id", ({ c, p }) => equipeAcesso.revogarConviteCliente(c, p.id));
rota("GET", "/equipe/:id/atividade", ({ c, p }) => fase1.atividadeAtendente(c, p.id));
rota("GET", "/pausas", ({ c }) => fase1.listarPausas(c));
rota("GET", "/admin/papeis", ({ c }) => fase1.listarPapeis(c));
rota("PUT", "/admin/papeis/:id", async ({ c, p, req }) => fase1.salvarPapel(c, p.id, await lerJson(req)));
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
rota("GET", "/admin/log-acessos", ({ c, url }) => fase1.logAcessos(c, url));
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

// Meus documentos, fase 1 (rotas/documentos.js, docs/designs/meus-documentos.md). Token da conta recusado (403).
rota("GET", "/documentos/modelo", ({ c }) => documentos.verModelo(c));
rota("POST", "/documentos/modelo/pastas", async ({ c, req }) => documentos.criarPastaModelo(c, await lerJson(req)));
rota("PATCH", "/documentos/modelo/pastas/:id", async ({ c, p, req }) => documentos.alterarPastaModelo(c, p.id, await lerJson(req)));
rota("POST", "/documentos/modelo/pastas/:id/arquivar", ({ c, p }) => documentos.arquivarPastaModelo(c, p.id));
rota("GET", "/meus-documentos", ({ c }) => documentos.meusDocumentos(c));
rota("GET", "/empresas-clientes/:id/documentos", ({ c, p }) => documentos.documentosDaEmpresa(c, p.id));
rota("GET", "/empresas-clientes/:id/documentos/lixeira", ({ c, p }) => documentos.lixeiraDaEmpresa(c, p.id));
rota("POST", "/empresas-clientes/:id/pastas", async ({ c, p, req }) => documentos.criarPasta(c, p.id, await lerJson(req)));
rota("POST", "/pastas-documentos/:id/arquivos", ({ c, p, req }) => documentos.enviarDocumentos(c, p.id, req));
rota("PATCH", "/pastas-documentos/:id", async ({ c, p, req }) => documentos.alterarPasta(c, p.id, await lerJson(req)));
rota("POST", "/pastas-documentos/:id/lixeira", ({ c, p }) => documentos.pastaParaLixeira(c, p.id));
rota("POST", "/pastas-documentos/:id/restaurar", ({ c, p }) => documentos.restaurarPasta(c, p.id));
rota("DELETE", "/pastas-documentos/:id", ({ c, p }) => documentos.apagarPasta(c, p.id));
rota("GET", "/documentos/:id/link", ({ c, p, url }) => documentos.linkDocumento(c, p.id, url.origin));
// Sem sessão: o navegador abre o link direto; vale o token de 5 minutos da rota acima.
rota("GET", "/documentos/:id/arquivo", ({ p, url }) => documentos.baixarDocumento(p.id, url.searchParams.get("token")), true);
rota("PATCH", "/documentos/:id", async ({ c, p, req }) => documentos.alterarDocumento(c, p.id, await lerJson(req)));
rota("POST", "/documentos/:id/lixeira", ({ c, p }) => documentos.documentoParaLixeira(c, p.id));
rota("POST", "/documentos/:id/restaurar", ({ c, p }) => documentos.restaurarDocumento(c, p.id));
rota("DELETE", "/documentos/:id", ({ c, p }) => documentos.apagarDocumento(c, p.id));

// Cargos e carteira de clientes (rotas/cargos.js, docs/memos/cargos-e-carteira.md).
rota("GET", "/cargos", ({ c }) => cargos.listarCargos(c));
rota("PUT", "/equipe/:id/cargos", async ({ c, p, req }) => cargos.trocarCargos(c, p.id, await lerJson(req)));
rota("GET", "/empresas-clientes/:id/atendentes", ({ c, p }) => cargos.listarAtendentes(c, p.id));
rota("PUT", "/empresas-clientes/:id/atendentes", async ({ c, p, req }) => cargos.trocarAtendentes(c, p.id, await lerJson(req)));

// Contatos (rotas/contatos.js, docs/designs/contatos-atendimento.md). Os caminhos fixos vêm antes de /contatos/:id.
rota("GET", "/contatos/assuntos", ({ c, url }) => contatos.listarAssuntos(c, url));
rota("POST", "/contatos/assuntos", async ({ c, req }) => contatos.criarAssunto(c, await lerJson(req)));
rota("PUT", "/contatos/assuntos/ordem", async ({ c, req }) => contatos.ordenarAssuntos(c, await lerJson(req)));
rota("PATCH", "/contatos/assuntos/:id", async ({ c, p, req }) => contatos.alterarAssunto(c, p.id, await lerJson(req)));
rota("GET", "/contatos/resumo", ({ c }) => contatos.resumoContatos(c));
rota("GET", "/contatos/responsaveis", ({ c }) => contatos.listarResponsaveis(c));
rota("GET", "/contatos/clientes", ({ c }) => contatos.listarClientes(c));
rota("GET", "/contatos", ({ c, url }) => contatos.listarContatos(c, url));
rota("POST", "/contatos", ({ c, req }) => contatos.criarContato(c, req));
rota("GET", "/contatos/:id", ({ c, p }) => contatos.verContato(c, p.id));
rota("PATCH", "/contatos/:id", async ({ c, p, req }) => contatos.transferirContato(c, p.id, await lerJson(req)));
rota("GET", "/contatos/:id/anexos/:anexo_id", ({ c, p }) => contatos.urlDoAnexoContato(c, p.id, p.anexo_id));
rota("POST", "/contatos/:id/tramites", ({ c, p, req }) => contatos.escreverNoContato(c, p.id, req));
rota("POST", "/contatos/:id/resolver", ({ c, p }) => contatos.encerrarContato(c, p.id));
rota("POST", "/contatos/:id/reabrir", ({ c, p }) => contatos.reabrirContato(c, p.id));

rota("GET", "/emails-recebidos", ({ c, url }) => emailEntrada.listarRecebidos(c, url));

// LGPD
rota("GET", "/usuarios/:id/exportacao", ({ c, p }) => lgpd.exportarUsuario(c, p.id));
rota("POST", "/usuarios/:id/anonimizar", ({ c, p }) => lgpd.anonimizarUsuario(c, p.id));


// ---------------------------------------------------------------------------
// Express: cada rota da lista acima vira uma rota do Express em /api/v1.
// Os manipuladores recebem um Request padrão da web (headers.get, json, formData),
// o mesmo formato que usavam nas Edge Functions, então as regras não mudaram.

const CHAVE = /^[a-z0-9-]{1,40}$/;

/** Ids malformados respondem 404, como um id inexistente; ":chave" aceita texto curto. */
function parametrosValidos(params) {
    for (const [nome, valor] of Object.entries(params)) {
        if (nome === "chave" ? !CHAVE.test(valor) : !UUID.test(valor))
            return false;
    }
    return true;
}

// Tamanho do corpo. Sem limite, um pedido gigante (até de quem não tem login) enche a memória e derruba o servidor.
const LIMITE_JSON = 2 * 1024 * 1024;
const corpoGrande = () => new ErroApi(413, "muito_grande", "O pedido passa do tamanho aceito.");

// Os arquivos passam inteiros pela memória: este é o máximo que todos os envios em andamento ocupam juntos.
const MEMORIA_ENVIOS = (Number(process.env.TICKETS_MEMORIA_ENVIOS_MB) || 250) * 1024 * 1024;
const enviosDemais = () => new ErroApi(429, "limite_requisicoes", "Muitos arquivos sendo enviados agora. Tente de novo em instantes.", undefined, { "Retry-After": "10" });
let emEnvio = 0;

/** Envio de arquivos de quem está logado: os anexos que a conta aceita num envio. O resto: 2 MB. */
async function limiteDoCorpo(req, c) {
    if (!c || !/^multipart\/form-data/i.test(req.headers["content-type"] ?? ""))
        return LIMITE_JSON;
    return Math.min(MEMORIA_ENVIOS, await comConta(c.contaId, (tx) => limiteDaConta(tx, c.contaId)) * MAX_POR_ENVIO + LIMITE_JSON);
}

/** O corpo do pedido, que para de ser lido quando passa de medida.limite (pedido sem Content-Length também) ou da memória dos envios. */
function corpoMedido(req, medida) {
    let lidos = 0;
    const medido = new Transform({
        transform(parte, _codificacao, pronto) {
            if (medida.fim)
                return pronto();
            lidos += parte.length;
            if (lidos > medida.limite)
                medida.recusa = corpoGrande();
            else if (medida.limite > LIMITE_JSON) { // envio de arquivos
                if (emEnvio + parte.length > MEMORIA_ENVIOS)
                    medida.recusa = enviosDemais();
                else {
                    emEnvio += parte.length;
                    medida.ocupado += parte.length;
                }
            }
            if (medida.recusa)
                return pronto(medida.recusa);
            pronto(null, parte);
        },
    });
    // O pipe não avisa quando a conexão cai: sem isto, o envio cancelado no meio ficaria na memória para sempre.
    req.once("close", () => {
        if (!req.complete)
            medido.destroy(new Error("envio interrompido"));
    });
    medido.on("error", () => { }); // quem lê o corpo já recebe o erro
    return req.pipe(medido);
}

/** Converte o pedido do Express num Request da web, sem ler o corpo antes da hora. */
function requestDaWeb(req, medida) {
    const url = new URL(req.originalUrl, `${req.protocol}://${req.get("host") ?? "localhost"}`);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
        if (v !== undefined)
            headers.set(k, Array.isArray(v) ? v.join(", ") : String(v));
    }
    // IP de quem chama, para os limites por IP (rotas/acesso.js). Sobrescreve o que vier do navegador.
    // Com "trust proxy" ligado, req.ip vem do X-Forwarded-For: só é confiável atrás de um proxy que o reescreva.
    headers.set("x-ip-cliente", req.ip ?? req.socket?.remoteAddress ?? "");
    const temCorpo = !["GET", "HEAD"].includes(req.method);
    return new Request(url, {
        method: req.method,
        headers,
        body: temCorpo ? Readable.toWeb(corpoMedido(req, medida)) : undefined,
        duplex: temCorpo ? "half" : undefined,
    });
}

/** Copia um Response da web para a resposta do Express. */
async function enviar(res, resposta) {
    res.status(resposta.status);
    resposta.headers.forEach((valor, nome) => res.setHeader(nome, valor));
    const corpo = Buffer.from(await resposta.arrayBuffer());
    res.end(corpo.length ? corpo : undefined);
}

async function responderErro(res, erro) {
    if (erro instanceof ErroApi)
        return enviar(res, respostaErro(erro.status, erro.codigo, erro.message, erro.campo, erro.cabecalhos));
    const doBanco = erroDoBanco(erro);
    if (doBanco)
        return enviar(res, respostaErro(doBanco.status, doBanco.codigo, doBanco.message, doBanco.campo));
    // Nunca registrar corpo da requisição nem cabeçalhos (podem ter segredos).
    console.error("erro_interno", erro instanceof Error ? erro.message : String(erro));
    return enviar(res, respostaErro(500, "erro_interno", "Erro interno. Tente novamente."));
}

/** Monta o roteador da API (montado em /api/v1 por criarApp). */
export function criarRoteadorApi() {
    const roteador = express.Router({ strict: false });
    for (const r of rotas) {
        const caminho = "/" + r.partes.join("/");
        roteador[r.metodo.toLowerCase()](caminho, async (req, res, next) => {
            if (!parametrosValidos(req.params))
                return next(); // tenta a próxima rota; se nenhuma servir, cai no 404
            const medida = { limite: LIMITE_JSON, ocupado: 0, recusa: null, fim: false };
            try {
                const webReq = requestDaWeb(req, medida);
                const url = new URL(webReq.url);
                const c = r.publica ? null : await autenticar(webReq);
                medida.limite = await limiteDoCorpo(req, c);
                if (Number(req.headers["content-length"]) > medida.limite)
                    throw corpoGrande();
                const resultado = await r.fn({ req: webReq, url, p: { ...req.params }, c });
                if (resultado instanceof Response) // arquivo
                    return await enviar(res, resultado);
                if (resultado && typeof resultado === "object" && "status" in resultado && "corpo" in resultado) {
                    return await enviar(res, respostaJson(resultado.corpo, resultado.status));
                }
                return await enviar(res, respostaJson(resultado));
            }
            catch (erro) {
                const recusa = medida.recusa ?? (erro instanceof ErroApi && erro.status === 413 ? erro : null);
                if (!recusa)
                    return responderErro(res, erro);
                // Joga fora o resto do corpo sem guardar: quem enviou recebe a resposta em vez de uma conexão cortada.
                req.unpipe();
                req.resume();
                return responderErro(res, recusa);
            }
            finally {
                medida.fim = true;
                emEnvio -= medida.ocupado;
            }
        });
    }
    return roteador;
}

/** App completo: CORS, /api/v1 e 404 padrão. As telas (web/dist), se existirem, são servidas por main.js. */
export function criarApp() {
    const app = express();
    app.disable("x-powered-by");
    // Só confia no X-Forwarded-For quando há um proxy de verdade na frente (ex.: TICKETS_PROXY_CONFIAVEL=1).
    // Desligado, req.ip é o IP da conexão e ninguém consegue falsificá-lo para driblar o limite de tentativas.
    const proxy = process.env.TICKETS_PROXY_CONFIAVEL;
    app.set("trust proxy", proxy ? (/^\d+$/.test(proxy) ? Number(proxy) : proxy) : false);
    app.use((req, res, next) => {
        for (const [k, v] of Object.entries(cabecalhosCors))
            res.setHeader(k, v);
        res.setHeader("X-Content-Type-Options", "nosniff");
        if (req.method === "OPTIONS")
            return res.status(204).end();
        next();
    });
    // Respostas da API têm dados pessoais: nem o navegador nem um proxy guardam cópia.
    app.use("/api", (_req, res, next) => {
        res.setHeader("Cache-Control", "no-store");
        next();
    });
    app.use("/api/v1", criarRoteadorApi());
    app.use("/api", (_req, res) => enviar(res, respostaErro(404, "nao_encontrado", "Rota não encontrada.")));
    return app;
}

export { rotas };
