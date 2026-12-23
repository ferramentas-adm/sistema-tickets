// E-mail recebido: resposta do cliente (decisão 0020) e abertura de chamado (decisão 0028).
// POST /webhooks/email     aviso do provedor (email.received): vira trâmite do chamado ou chamado novo.
//                          email.bounced e email.suppressed: marcam o convite que não chegou.
// GET  /emails-recebidos   recusados e ignorados dos últimos 30 dias (só o Operador).
//
// Destino, depois da assinatura: 1) token do endereço de resposta (chamado+<token>@...); 2) sem token, resposta a um
// e-mail do sistema (In-Reply-To ou References) ou [#N] no assunto, para um endereço de abertura; 3) endereço de
// abertura (enderecos_abertura, no Para, no Cc ou em received_for, porque o e-mail chega encaminhado pelo Gmail);
// 4) nenhum: recusado só no log, porque não há conta para gravar.
// Resposta: remetente → resposta automática → texto novo → anexos → trâmite. Cada e-mail é gravado uma vez em emails_recebidos e processado uma vez: se algo falhar no
// meio, a resposta é erro, o provedor manda de novo e o processamento recomeça da linha "recebido".
import { enderecoDe, idsDosNossosEmails, messageIdSeguro, motivoAutomatico, motivoDoEmail, MOTIVOS_EMAIL, numeroNoAssunto, remetenteAutomatico, textoDaResposta,
    textoInteiro, tokenDosEnderecos } from "../../compartilhado/emailEntrada.js";
import { motivoDaDevolucao } from "../../compartilhado/emailDevolvido.js";
import { ErroApi, naoEncontrado } from "../../compartilhado/http.js";
import { mascararSegredos } from "../../compartilhado/mascarar.js";
import { comConta, semConta } from "../db.js";
import { assinaturaConfere, entradaDeEmail, lerEmail, listarAnexos, tokenDoServidor } from "../emailEntrada.js";
import { notificarResponsavelOuFila } from "../eventos.js";
import { helumAntesDeAbrir } from "../helum.js";
import { carregarTicket } from "../permissoes.js";
import { urlTelas } from "../supabaseAuth.js";
import { paginacao, UUID } from "../util.js";
import { apagarObjetos, BUCKET, limiteDaConta, MAX_POR_ENVIO, subirObjeto, validarArquivos } from "./anexos.js";
import { exigirOperador } from "./cargos.js";
import { processarFilaEmails } from "./emails.js";
import { abrirPorEmail, responderPorEmail } from "./tickets.js";

const LIMITE_REMETENTE = 20;
const JANELA_MIN = 10;
/** Imagem embutida menor que isto é logotipo de assinatura, não um print que o cliente colou. */
const LOGO_BYTES = 20 * 1024;

const recusado = (motivo) => ({ status: "recusado", motivo });
const ignorado = (motivo) => ({ status: "ignorado", motivo });

/** Grava o resultado final do e-mail. */
async function encerrar(tx, linha, r, mensagemId = null) {
    await tx `
    update tickets.emails_recebidos set status = ${r.status}, motivo = ${r.motivo ?? null}, mensagem_id = ${mensagemId}, processado_em = now()
    where id = ${linha.id}`;
    return r;
}

/** Linha do e-mail, ou null se ele já foi processado (aviso repetido ou mesmo Message-ID). */
async function registrar(tx, alvo, dados, de) {
    const [nova] = await tx `
    insert into tickets.emails_recebidos (conta_id, ticket_id, provedor_id, message_id, de, assunto)
    values (${alvo.conta_id}, ${alvo.ticket_id}, ${dados.email_id}, ${dados.message_id?.slice(0, 500) || null}, ${de}, ${dados.subject?.slice(0, 300) || null})
    on conflict do nothing returning id`;
    if (nova)
        return nova;
    const [pendente] = await tx `
    select id from tickets.emails_recebidos where provedor_id = ${dados.email_id} and status = 'recebido'`;
    return pendente ?? null;
}

/** Quem pode responder por e-mail: o cliente que abriu ou, se o time ou a API abriu em nome da empresa, qualquer cliente ativo dela. */
async function clienteDoEmail(tx, t, de) {
    const [u] = await tx `
    select u.id from tickets.usuarios u
    where lower(u.email) = ${de} and u.perfil = 'cliente' and u.ativo and u.empresa_cliente_id = ${t.empresa_cliente_id}
      and (u.id = ${t.aberto_por_id} or not exists (select 1 from tickets.usuarios ab where ab.id = ${t.aberto_por_id} and ab.perfil = 'cliente'))
    limit 1`;
    return u ?? null;
}

async function recusarEAvisar(tx, linha, t, motivo) {
    await notificarResponsavelOuFila(tx, t, "email_recusado");
    return encerrar(tx, linha, recusado(motivo));
}

/**
 * E-mail automático para quem respondeu a um chamado encerrado, com o link para abrir outro. Sai uma vez por dia
 * para cada pessoa: uma resposta automática sem os cabeçalhos do padrão responderia a ele, e os dois lados não
 * parariam. É o único e-mail de chamado sem notificação. O chamado já está travado, então dois avisos não passam juntos.
 */
async function avisarFechado(tx, t, usuarioId, para) {
    const [recente] = await tx `
    select 1 from tickets.email_envios
    where ticket_id = ${t.id} and usuario_id = ${usuarioId} and notificacao_id is null and criado_em > now() - interval '24 hours' limit 1`;
    if (recente)
        return;
    const [conta] = await tx `select nome from tickets.contas where id = ${t.conta_id}`;
    const id = crypto.randomUUID();
    await tx `
    insert into tickets.email_envios (id, conta_id, usuario_id, ticket_id, para, remetente_nome, assunto, corpo, para_cliente, conversa_id)
    values (${id}, ${t.conta_id}, ${usuarioId}, ${t.id}, ${para}, ${conta.nome}, ${`Chamado #${t.numero}: ${t.assunto}`},
            ${`Chamado #${t.numero} encerrado\n\nRecebemos o seu e-mail, mas este chamado já está encerrado e a resposta não foi registrada. Para continuar, abra um novo contato em ${urlTelas()}\n\n${conta.nome} · Suporte`},
            true, coalesce(tickets.conversa_do_email(${t.id}, ${usuarioId}), ${id}::uuid))`;
}

/**
 * Guarda os anexos aceitos no Storage. O nome do objeto vem do e-mail, então repetir o processamento sobrescreve
 * em vez de duplicar. Anexo que não passa nas regras da conta não barra a resposta: o nome dele entra no trâmite.
 */
async function guardarAnexos(lista, limite, pasta) {
    const aceitos = [];
    const naoAceitos = [];
    for (const [i, a] of lista.entries()) {
        if (i >= MAX_POR_ENVIO || a.tamanho > limite) {
            naoAceitos.push(a.nome);
            continue;
        }
        const arquivo = new File([await a.baixar()], a.nome, { type: a.tipo });
        try {
            await validarArquivos([arquivo], limite);
        }
        catch (e) {
            if (!(e instanceof ErroApi))
                throw e;
            naoAceitos.push(a.nome);
            continue;
        }
        const chave = `${pasta}-${i}-${a.nome.normalize("NFD").replace(/[^A-Za-z0-9._-]/g, "_").slice(-100)}`;
        await subirObjeto(BUCKET, chave, arquivo, true);
        aceitos.push({ chave, nome: a.nome.slice(0, 255), tamanho: arquivo.size, tipo: arquivo.type });
    }
    return { aceitos, naoAceitos };
}

/** Registro, limite por remetente e e-mail do próprio sistema: o começo de toda entrada. { linha } ou { fim }. */
async function comecar(tx, entrada, alvo, dados, de) {
    const linha = await registrar(tx, alvo, dados, de);
    if (!linha)
        return { fim: ignorado("repetido") };
    const [{ n }] = await tx `
      select count(*)::int as n from tickets.emails_recebidos
      where de = ${de} and recebido_em > now() - make_interval(mins => ${JANELA_MIN})`;
    if (n > LIMITE_REMETENTE)
        return { fim: await encerrar(tx, linha, ignorado("limite_remetente")) };
    const proprio = enderecoDe(process.env.EMAIL_REMETENTE);
    if (de === proprio || de.endsWith(`@${entrada.dominio}`))
        return { fim: await encerrar(tx, linha, ignorado("remetente_do_sistema")) };
    return { linha };
}

/** A confirmação do chamado sai na hora, sem esperar a rotina de envio. Falha aqui só atrasa até a próxima rodada. */
function enviarFilaAgora() {
    processarFilaEmails().catch((e) => console.error("erro_fila_emails", e instanceof Error ? e.message : String(e)));
}

async function processar(entrada, alvo, dados, de, conteudoLido) {
    // 1. Registro, limite por remetente e quem escreveu. Não precisa ler o e-mail no provedor.
    const inicio = await comConta(alvo.conta_id, async (tx) => {
        const r = await comecar(tx, entrada, alvo, dados, de);
        if (r.fim)
            return r;
        const { linha } = r;
        const [t] = await tx `select * from tickets.tickets where id = ${alvo.ticket_id}`;
        const cliente = await clienteDoEmail(tx, t, de);
        if (!cliente)
            return { fim: await recusarEAvisar(tx, linha, t, "remetente_desconhecido") };
        return { linha, t, cliente, limite: await limiteDaConta(tx, alvo.conta_id) };
    });
    if (inicio.fim)
        return inicio.fim;
    const { linha, t: antes, cliente, limite } = inicio;
    const terminar = (r) => comConta(alvo.conta_id, (tx) => encerrar(tx, linha, r));

    // 2. Conteúdo.
    const conteudo = conteudoLido ?? await lerEmail(entrada, dados);
    // O servidor de quem envia disse que o remetente é falso. O token no endereço não basta: ele pode ter vazado.
    if (conteudo.dmarc === "fail")
        return comConta(alvo.conta_id, (tx) => recusarEAvisar(tx, linha, antes, "remetente_nao_confirmado"));
    if (motivoAutomatico(conteudo.headers))
        return terminar(ignorado("resposta_automatica"));
    const texto = textoDaResposta(conteudo);
    const anexos = (await listarAnexos(entrada, dados)).filter((a) => !(a.embutido && a.tamanho < LOGO_BYTES));
    if (!texto && !anexos.length)
        return terminar(ignorado("sem_texto"));
    const { aceitos, naoAceitos } = await guardarAnexos(["resolvido", "fechado"].includes(antes.status) ? [] : anexos, limite, `${alvo.conta_id}/${alvo.ticket_id}/email-${linha.id}`);
    const { texto: limpo, mascarado } = mascararSegredos(texto.slice(0, 20_000));
    const corpo = [limpo || "Enviou anexos por e-mail.", naoAceitos.length && `Anexos não aceitos: ${naoAceitos.join(", ")}.`].filter(Boolean).join("\n\n");

    // 3. Trâmite, com as mesmas regras da resposta pela tela.
    const r = await comConta(alvo.conta_id, async (tx) => {
        const [atual] = await tx `select status from tickets.emails_recebidos where id = ${linha.id} for update`;
        if (atual?.status !== "recebido")
            return ignorado("repetido");
        const c = { contaId: alvo.conta_id, sistema: false, usuario: { id: cliente.id, perfil: "cliente", empresaClienteId: antes.empresa_cliente_id, permissoes: [] } };
        const t = await carregarTicket(tx, c, alvo.ticket_id, true);
        let m;
        try {
            m = await responderPorEmail(tx, c, t, { corpo, mascarado });
        }
        catch (e) {
            // Resolvido ou fechado: não reabre. Nada foi gravado até aqui.
            if (!(e instanceof ErroApi) || e.status !== 409)
                throw e;
            await avisarFechado(tx, t, cliente.id, de);
            return encerrar(tx, linha, ignorado("chamado_fechado"));
        }
        for (const a of aceitos) {
            await tx `
        insert into tickets.ticket_anexos (conta_id, ticket_id, mensagem_id, nome_arquivo, chave_storage, tamanho_bytes, tipo_mime, enviado_por_id)
        values (${t.conta_id}, ${t.id}, ${m.id}, ${a.nome}, ${a.chave}, ${a.tamanho}, ${a.tipo}, ${cliente.id})`;
        }
        return encerrar(tx, linha, { status: "processado" }, m.id);
    });
    // Aviso repetido usa os mesmos objetos do que foi aceito: só apaga o que não virou anexo de ninguém.
    if (r.motivo === "chamado_fechado")
        await apagarObjetos(BUCKET, aceitos.map((a) => a.chave));
    return r;
}

// ---------------------------------------------------------------- abertura de chamado

const AVISO_ASSUNTO = "Não conseguimos abrir seu chamado";
const avisoTexto = (de, conta) => `Olá. Recebemos seu e-mail, mas o endereço ${de} não está cadastrado na base de dados da empresa, por isso o chamado não foi aberto. Envie de novo pelo e-mail cadastrado ou peça ao responsável da sua empresa para cadastrar este endereço.\n\n${conta} · Suporte`;

/**
 * Aviso a quem escreveu de um e-mail que não é de cliente: no máximo um por endereço em 24 horas, para não conversar
 * com um robô que responde sem os cabeçalhos do padrão. É o único e-mail sem usuário (migration 20261227000200).
 */
async function avisarNaoCadastrado(tx, contaId, de, messageId) {
    await tx `select pg_advisory_xact_lock(hashtext(${`aviso-email:${contaId}:${de}`}))`;
    const [recente] = await tx `
    select 1 from tickets.email_envios
    where aviso = 'remetente_nao_cadastrado' and para = ${de} and criado_em > now() - interval '24 hours' limit 1`;
    if (recente)
        return;
    const [conta] = await tx `select nome from tickets.contas where id = ${contaId}`;
    await tx `
    insert into tickets.email_envios (conta_id, usuario_id, ticket_id, para, remetente_nome, assunto, corpo, aviso, em_resposta_a)
    values (${contaId}, null, null, ${de}, ${conta.nome}, ${AVISO_ASSUNTO}, ${avisoTexto(de, conta.nome)}, 'remetente_nao_cadastrado', ${messageId})`;
}

/** Aviso aos Operadores: o mesmo e-mail é de clientes de mais de uma empresa, então ninguém sabe de quem é o chamado. */
async function avisarAmbiguo(tx, contaId, de) {
    const texto = `O e-mail ${de} está cadastrado em mais de uma empresa cliente e tentou abrir um chamado. Deixe-o em uma empresa só.`.slice(0, 500);
    await tx `
    insert into tickets.notificacoes (conta_id, usuario_id, tipo, texto)
    select u.conta_id, u.id, 'email_remetente_ambiguo', ${texto}
    from tickets.usuarios u join tickets.papeis p on p.id = u.papel_id
    where u.conta_id = ${contaId} and u.ativo and u.perfil <> 'cliente' and p.nome = 'Dono'
      and not exists (select 1 from tickets.notificacoes n where n.usuario_id = u.id and n.texto = ${texto} and not n.lida)`;
}

/** Clientes ativos com este e-mail, em empresas ativas da conta. */
const clientesDoEmail = (tx, de) => tx `
  select u.id, u.empresa_cliente_id from tickets.usuarios u
  join tickets.empresas_clientes e on e.id = u.empresa_cliente_id and e.ativa
  where lower(u.email) = ${de} and u.perfil = 'cliente' and u.ativo
  order by u.criado_em, u.id`;

/** E-mail para um endereço de abertura: abre o chamado com o assunto (motivo), o texto (1º trâmite) e os anexos. */
async function processarAbertura(entrada, abertura, dados, de, conteudo) {
    const contaId = abertura.conta_id;
    const alvo = { conta_id: contaId, ticket_id: null };
    const inicio = await comConta(contaId, (tx) => comecar(tx, entrada, alvo, dados, de));
    if (inicio.fim)
        return inicio.fim;
    const { linha } = inicio;
    const terminar = (r) => comConta(contaId, (tx) => encerrar(tx, linha, r));
    const messageId = messageIdSeguro(dados.message_id);

    // Remetente falso, robô ou lista de e-mails: não abre e não responde (responder a um robô vira conversa sem fim).
    if (conteudo.dmarc === "fail")
        return terminar(recusado("remetente_nao_confirmado"));
    if (remetenteAutomatico(de, conteudo.headers))
        return terminar(ignorado("resposta_automatica"));
    const clientes = await comConta(contaId, (tx) => clientesDoEmail(tx, de));
    if (!clientes.length) {
        return comConta(contaId, async (tx) => {
            await avisarNaoCadastrado(tx, contaId, de, messageId);
            return encerrar(tx, linha, recusado("remetente_nao_cadastrado"));
        });
    }
    if (new Set(clientes.map((x) => x.empresa_cliente_id)).size > 1) {
        return comConta(contaId, async (tx) => {
            await avisarAmbiguo(tx, contaId, de);
            return encerrar(tx, linha, recusado("remetente_ambiguo"));
        });
    }
    const cliente = clientes[0];

    // Sem citação e sem assinatura; se só havia isso (um encaminhamento, por exemplo), o texto inteiro.
    const texto = textoDaResposta(conteudo) || textoInteiro(conteudo);
    const anexos = (await listarAnexos(entrada, dados)).filter((a) => !(a.embutido && a.tamanho < LOGO_BYTES));
    // Mascara antes de cortar: "senha: 12" vira "senha: ****" e passaria do limite de 150 do assunto.
    const motivo = mascararSegredos(motivoDoEmail(dados.subject, texto)).texto.slice(0, 150).trim();
    if (!texto && !anexos.length && motivo.startsWith("(sem assunto)"))
        return terminar(ignorado("sem_texto"));
    const limite = await comConta(contaId, (tx) => limiteDaConta(tx, contaId));
    const { aceitos, naoAceitos } = await guardarAnexos(anexos, limite, `${contaId}/email-${linha.id}`);
    const { texto: limpo } = mascararSegredos(texto.slice(0, 20_000));
    const descricao = [
        limpo || (aceitos.length ? "Enviou anexos por e-mail." : "O e-mail veio sem texto, só com o assunto."),
        naoAceitos.length && `Anexos não aceitos: ${naoAceitos.join(", ")}.`,
    ].filter(Boolean).join("\n\n");
    // Cliente top no Helum: no máximo 3 segundos; sem resposta, vale o último valor (helum.js).
    await helumAntesDeAbrir(contaId, cliente.empresa_cliente_id, abertura.categoria_id);

    const r = await comConta(contaId, async (tx) => {
        const [atual] = await tx `select status from tickets.emails_recebidos where id = ${linha.id} for update`;
        if (atual?.status !== "recebido")
            return ignorado("repetido");
        const c = { contaId, sistema: false, usuario: { id: cliente.id, perfil: "cliente", empresaClienteId: cliente.empresa_cliente_id, permissoes: [] } };
        const novo = await abrirPorEmail(tx, c, { categoriaId: abertura.categoria_id, assunto: motivo.padEnd(5, "."), descricao: descricao.padEnd(10, "."), de, messageId, endereco: abertura.endereco });
        for (const a of aceitos) {
            await tx `
        insert into tickets.ticket_anexos (conta_id, ticket_id, nome_arquivo, chave_storage, tamanho_bytes, tipo_mime, enviado_por_id)
        values (${contaId}, ${novo.id}, ${a.nome}, ${a.chave}, ${a.tamanho}, ${a.tipo}, ${cliente.id})`;
        }
        await tx `update tickets.emails_recebidos set ticket_id = ${novo.id} where id = ${linha.id}`;
        return { ...(await encerrar(tx, linha, { status: "processado" })), ticket: { id: novo.id, numero: novo.numero } };
    });
    if (r.status === "processado")
        enviarFilaAgora();
    return r;
}

/** Chamado de que o e-mail fala sem usar o token: resposta a um e-mail do sistema ou [#N] no assunto. */
async function chamadoCitado(entrada, abertura, dados, conteudo) {
    const ids = idsDosNossosEmails(conteudo.headers, entrada.dominio);
    if (ids.length) {
        const [alvo] = await semConta((tx) => tx `select conta_id, ticket_id from tickets.chamado_do_email_enviado(${ids}::uuid[])`);
        if (alvo)
            return alvo;
    }
    const numero = numeroNoAssunto(dados.subject);
    if (!abertura || !numero)
        return null;
    const [alvo] = await comConta(abertura.conta_id, (tx) => tx `select conta_id, id as ticket_id from tickets.tickets where numero = ${numero}`);
    return alvo ?? null;
}

/**
 * O chamado citado recebe este e-mail? Só se ele está aberto e quem escreveu pode responder nele (o [#N] de outra
 * empresa ou de um chamado encerrado não conta). Para um endereço de abertura, se não serve, o e-mail abre um chamado novo.
 */
async function citadoServe(alvo, abertura, de) {
    if (alvo.conta_id !== abertura.conta_id)
        return false;
    return comConta(alvo.conta_id, async (tx) => {
        const [t] = await tx `select * from tickets.tickets where id = ${alvo.ticket_id}`;
        return !!t && !["resolvido", "fechado"].includes(t.status) && !!(await clienteDoEmail(tx, t, de));
    });
}

/** Convite que não chegou. O aviso de outro e-mail, ou de um convite de outro ambiente (o Resend é o mesmo), não muda nada. */
async function registrarDevolucao(motivo, dados) {
    const convite = dados?.tags?.convite_id;
    const emails = [dados?.to].flat().map(enderecoDe).filter(Boolean);
    if (!UUID.test(convite ?? "") || !emails.length)
        return ignorado("outro_aviso");
    const [r] = await semConta((tx) => tx `select tickets.registrar_convite_devolvido(${convite}, ${emails}::text[], ${motivo}) as marcado`);
    return r.marcado ? { status: "processado" } : ignorado("outro_aviso");
}

/** POST /webhooks/email — responde 200 quando o e-mail teve um destino e erro quando vale tentar de novo. */
export async function receberEmail(req) {
    const entrada = entradaDeEmail();
    if (!entrada)
        throw naoEncontrado("Rota não encontrada.");
    const bruto = await req.text();
    const confere = assinaturaConfere({
        segredo: process.env.EMAIL_WEBHOOK_SEGREDO, corpo: bruto, id: req.headers.get("svix-id"),
        carimbo: req.headers.get("svix-timestamp"), assinaturas: req.headers.get("svix-signature"),
    });
    if (!confere)
        throw new ErroApi(401, "nao_autenticado", "Assinatura do webhook inválida.");
    const aviso = JSON.parse(bruto);
    const dados = aviso.data;
    const devolucao = motivoDaDevolucao(aviso);
    if (devolucao)
        return registrarDevolucao(devolucao, dados);
    if (aviso.type !== "email.received" || typeof dados?.email_id !== "string")
        return ignorado("outro_aviso");

    const de = enderecoDe(dados.from);
    const destinos = [dados.to, dados.cc, dados.received_for].flat().filter(Boolean);
    const token = tokenDosEnderecos(destinos, entrada.dominio);
    if (!de) {
        console.warn("email_recusado", "sem_remetente", dados.email_id);
        return recusado("sem_remetente");
    }
    if (token) {
        const [alvo] = await semConta((tx) => tx `select conta_id, ticket_id from tickets.chamado_do_email_token(${token})`);
        // O token é refeito com o segredo do servidor: um valor gravado no banco por outro caminho não abre nada.
        if (!alvo || tokenDoServidor(alvo.conta_id, alvo.ticket_id) !== token) {
            console.warn("email_recusado", "token_invalido", dados.email_id);
            return recusado("token_invalido");
        }
        return processar(entrada, alvo, dados, de);
    }
    const enderecos = [...new Set(destinos.map(enderecoDe).filter(Boolean))];
    const [abertura] = enderecos.length ? await semConta((tx) => tx `select * from tickets.endereco_de_abertura(${enderecos}::text[])`) : [];
    const conteudo = await lerEmail(entrada, dados);
    const alvo = await chamadoCitado(entrada, abertura, dados, conteudo);
    if (alvo && (!abertura || await citadoServe(alvo, abertura, de)))
        return processar(entrada, alvo, dados, de, conteudo);
    if (abertura)
        return processarAbertura(entrada, abertura, dados, de, conteudo);
    console.warn("email_recusado", "destino_desconhecido", dados.email_id);
    return recusado("destino_desconhecido");
}

/** GET /emails-recebidos — o que chegou e não virou trâmite nos últimos 30 dias, com o motivo. */
export async function listarRecebidos(c, url) {
    exigirOperador(c, "Só o Operador vê os e-mails recusados.");
    const { pagina, porPagina, offset } = paginacao(url);
    return await comConta(c.contaId, async (tx) => {
        const linhas = await tx `
      select e.id, e.de, e.assunto, e.status, e.motivo, e.recebido_em, t.id as ticket_id, t.numero, t.assunto as ticket_assunto, count(*) over ()::int as total
      from tickets.emails_recebidos e left join tickets.tickets t on t.id = e.ticket_id
      where e.status in ('recusado', 'ignorado') and e.recebido_em > now() - interval '30 days'
      order by e.recebido_em desc, e.id limit ${porPagina} offset ${offset}`;
        return {
            dados: linhas.map((l) => ({
                id: l.id, de: l.de, assunto: l.assunto, status: l.status, motivo: l.motivo, motivo_texto: MOTIVOS_EMAIL[l.motivo] ?? l.motivo,
                recebido_em: l.recebido_em, ticket: l.ticket_id ? { id: l.ticket_id, numero: l.numero, assunto: l.ticket_assunto } : null,
            })),
            pagina, por_pagina: porPagina, total: linhas[0]?.total ?? 0,
        };
    });
}
