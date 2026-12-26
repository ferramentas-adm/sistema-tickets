// Login autônomo (docs/memos/login-autonomo.md e decisão 0018, cadastro interno): login, escolha de
// empresa, convite (equipe, Dono de empresa nova e cliente final) e "esqueci a senha".
// Não há cadastro público: as empresas nascem no painel da plataforma (rotas/plataforma.js) e as
// pessoas entram por convite.
//
// A identidade é do Supabase Auth (servidor/supabaseAuth.js). Depois de conferir a identidade,
// a API emite a MESMA sessão do SSO (auth.js › emitirSessao): conta, usuário e perfil. O gestor do produto
// da plataforma recebe outra sessão, sem conta (auth.js › emitirSessaoPlataforma).
// Antes de a pessoa escolher a empresa, as consultas passam por funções security definer (o RLS é por conta).
import {
    criarLimitador, expirado, MSG_EQUIPE_EM_OUTRA_EMPRESA, perfilDoPapel, rotuloPapel, tokenConviteValido,
    validarSenha, vinculosDoTipo,
} from "../../compartilhado/acesso.js";
import { classificarSituacao, NOTIF_CLIENTE_ACEITOU, NOTIF_CLIENTE_ACEITOU_SEM_PM, NOTIF_CLIENTE_CNPJ_REPETIDO, NOTIF_CNPJ_IRREGULAR } from "../../compartilhado/cnpj.js";
import { ErroApi, invalido, naoEncontrado, semPermissao } from "../../compartilhado/http.js";
import {
    emitirIdentidade, emitirSessao, emitirSessaoPlataforma, encerrarSessao, encerrarSessoesDaIdentidade, lerIdentidade, sessaoEncerrada,
    sessaoRenovavel, sha256Hex,
} from "../auth.js";
import { cnpjDoCorpo, consultarOuNulo } from "../cnpj.js";
import { comConta, semConta } from "../db.js";
import { bloqueioLigado, gravarReceita, notificarDono, telefoneDoCorpo, zerarLimitesCnpj } from "./cnpj.js";
import { criarIdentidadeConfirmada, definirSenha, entrarComSenha, recuperarSenha, urlTelas } from "../supabaseAuth.js";
import { mandarBoasVindas, prepararBoasVindas } from "../pmDaEmpresa.js";
import { email as emailValido, texto, umDe, uuid } from "../util.js";

// ---------------------------------------------------------------- limites por IP e por e-mail
// Na memória deste processo (ver criarLimitador): com várias instâncias, cada uma conta separado.
const LIMITES = {
    login: criarLimitador({ limite: 20, janelaMs: 5 * 60_000 }),
    // Senhas erradas para o mesmo e-mail, de qualquer endereço: barra o ataque que troca de IP. Acertar a senha zera.
    email: criarLimitador({ limite: 20, janelaMs: 15 * 60_000 }),
    senha: criarLimitador({ limite: 5, janelaMs: 60 * 60_000 }),
    convite: criarLimitador({ limite: 20, janelaMs: 15 * 60_000 }),
};

/** IP de quem chama. "x-ip-cliente" é preenchido pelo servidor (index.js › requestDaWeb), nunca pelo navegador. */
export function ipDe(req) {
    return req?.headers.get("x-ip-cliente") || "desconhecido";
}

function limitar(qual, req, chave = ipDe(req)) {
    const r = LIMITES[qual].consumir(`${qual}:${chave}`);
    if (!r.ok)
        throw new ErroApi(429, "limite_tentativas", "Muitas tentativas. Espere alguns minutos e tente de novo.", undefined, { "Retry-After": String(r.esperaSeg) });
}

/** Confere a senha contando a tentativa antes, para que muitos pedidos ao mesmo tempo não passem do limite. */
async function conferirSenha(email, senha, req) {
    limitar("email", req, email);
    const id = await entrarComSenha(email, senha);
    LIMITES.email.esquecer(`email:${email}`);
    return id;
}

/** Só para os testes de integração: zera os contadores. */
export function zerarLimites() {
    for (const l of Object.values(LIMITES))
        l.limpar();
    zerarLimitesCnpj();
}

function registrar(req, contaId, usuarioId, nome, perfil, acao, sucesso) {
    const dispositivo = req?.headers.get("user-agent") ?? null;
    return semConta((tx) => tx `select tickets.registrar_acesso(${contaId}, ${usuarioId}, ${nome}, ${perfil}, ${acao}, ${ipDe(req)}, ${dispositivo}, ${sucesso})`)
        .catch(() => undefined); // o log nunca derruba o login
}

function senhaInformada(corpo) {
    const s = corpo.senha;
    if (typeof s !== "string" || !s)
        throw invalido("senha", "Informe a senha.");
    return s;
}

// ---------------------------------------------------------------- vínculos e sessão

async function listarVinculos(authId) {
    return await semConta((tx) => tx `select * from tickets.vinculos_da_identidade(${authId})`);
}

function saidaVinculo(v) {
    return {
        usuario_id: v.usuario_id,
        conta_id: v.conta_id,
        conta_nome: v.conta_nome,
        marca_cor: v.marca_cor,
        perfil: v.perfil,
        papel: v.perfil === "cliente" ? null : rotuloPapel(v.papel),
        empresa_cliente_id: v.empresa_cliente_id,
        empresa_nome: v.empresa_nome,
    };
}

/** Emite a sessão de um vínculo da identidade e registra a entrada em log_acessos. */
async function sessaoDoVinculo(authId, vinculo, req, acao, anterior) {
    const [u] = await comConta(vinculo.conta_id, (tx) => tx `
    update tickets.usuarios set ultimo_acesso_em = now()
    where id = ${vinculo.usuario_id} and auth_id = ${authId} and ativo
    returning id, nome, email, perfil::text as perfil, empresa_cliente_id`);
    if (!u) {
        await registrar(req, vinculo.conta_id, vinculo.usuario_id, null, null, `Tentativa recusada (${acao}: usuário desativado)`, false);
        throw new ErroApi(403, "usuario_inativo", "Seu acesso a esta empresa foi desativado.");
    }
    await registrar(req, vinculo.conta_id, u.id, u.nome, u.perfil, acao, true);
    const sessao = await emitirSessao(vinculo.conta_id, u, anterior);
    return { ...sessao, conta: { id: vinculo.conta_id, nome: vinculo.conta_nome } };
}

/** Gestor do produto ativo com esta identidade, ou null. */
async function gestorDaIdentidade(authId) {
    const [o] = await semConta((tx) => tx `select * from tickets.gestor_produto(${authId}, null)`);
    return o ?? null;
}

/**
 * Depois de conferir a identidade: gestor do produto vai para o painel (login "empresa");
 * os demais entram no único vínculo do tipo ou escolhem entre vários. Sem vínculo: pede um convite.
 */
async function concluirLogin(id, tipo, req) {
    if (tipo === "empresa") {
        const op = await gestorDaIdentidade(id.authId);
        if (op)
            return { resultado: "sessao", sessao: await emitirSessaoPlataforma(op) };
    }
    const doTipo = vinculosDoTipo(await listarVinculos(id.authId), tipo);
    if (doTipo.length === 0) {
        throw new ErroApi(403, "sem_vinculo", tipo === "empresa"
            ? "Seu e-mail não faz parte da equipe de nenhuma empresa. Peça um convite ao Operador da sua empresa."
            : "Seu e-mail ainda não tem acesso a nenhuma empresa. Peça um convite à empresa que atende você.");
    }
    if (doTipo.length === 1)
        return { resultado: "sessao", sessao: await sessaoDoVinculo(id.authId, doTipo[0], req, "Login") };
    return { resultado: "escolher", token_identidade: await emitirIdentidade(id), nome: id.nome, vinculos: doTipo.map(saidaVinculo) };
}

function identidadeDoLogin(id) {
    return { ...id, termos: typeof id.meta?.termos_aceitos_em === "string" ? id.meta.termos_aceitos_em : null };
}

// ---------------------------------------------------------------- rotas públicas

/**
 * POST /auth/login { tipo: "empresa" | "cliente", email, senha }
 * Respostas: { resultado: "sessao", sessao } | { resultado: "escolher", token_identidade, vinculos }.
 * Gestor do produto (tipo "empresa"): sessão do painel, com sessao.plataforma = true.
 */
export async function login(corpo, req) {
    limitar("login", req);
    const tipo = umDe(corpo, "tipo", ["empresa", "cliente"], true);
    const email = emailValido(corpo.email);
    const senha = senhaInformada(corpo);
    const id = identidadeDoLogin(await conferirSenha(email, senha, req));
    return await concluirLogin(id, tipo, req);
}

/** POST /auth/escolher { token_identidade, usuario_id } — entra na empresa escolhida. */
export async function escolher(corpo, req) {
    const id = await lerIdentidade(corpo.token_identidade);
    const usuarioId = uuid(corpo, "usuario_id", true);
    const v = (await listarVinculos(id.authId)).find((x) => x.usuario_id === usuarioId);
    if (!v)
        throw naoEncontrado("Empresa não encontrada para este login.");
    // A senha mudou depois que a pessoa abriu a tela de escolha: entra de novo.
    const [u] = await comConta(v.conta_id, (tx) => tx `select to_jsonb(u) ->> 'sessoes_desde' as sessoes_desde from tickets.usuarios u where u.id = ${usuarioId}`);
    if (sessaoEncerrada({ id: null, emitida: id.emitida }, u?.sessoes_desde))
        throw new ErroApi(401, "nao_autenticado", "Entre de novo para continuar.");
    return { resultado: "sessao", sessao: await sessaoDoVinculo(id.authId, v, req, "Login") };
}

/** POST /auth/esqueci-senha { email } — sempre a mesma resposta, exista ou não o e-mail. */
export async function esqueciSenha(corpo, req) {
    limitar("senha", req);
    const email = emailValido(corpo.email);
    await recuperarSenha(email, `${urlTelas()}/?redefinir=1`);
    return { mensagem: "Se este e-mail tiver cadastro, enviamos um link para criar uma nova senha." };
}

/** POST /auth/redefinir-senha { token_recuperacao, senha } — token que veio no link do e-mail. Encerra as sessões abertas da pessoa. */
export async function redefinirSenha(corpo, req) {
    limitar("senha", req);
    const token = texto(corpo, "token_recuperacao", { obrigatorio: true, max: 8000 });
    const s = validarSenha(corpo.senha);
    if (!s.ok)
        throw invalido("senha", s.motivo);
    const { authId } = await definirSenha(token, corpo.senha);
    await encerrarSessoesDaIdentidade(authId);
    return { mensagem: "Senha alterada. Entre com a nova senha." };
}

// ---------------------------------------------------------------- convite (público)

const conviteInvalido = () => new ErroApi(400, "convite_invalido", "Convite inválido ou já usado. Peça um novo convite.");
const conviteVencido = () => new ErroApi(410, "convite_expirado", "Este convite venceu. Peça um novo a quem convidou você.");

async function conviteValido(token) {
    if (!tokenConviteValido(token))
        throw conviteInvalido();
    const hash = await sha256Hex(token);
    const [v] = await semConta((tx) => tx `select * from tickets.convite_por_hash(${hash})`);
    if (!v || v.aceito || v.revogado)
        throw conviteInvalido();
    if (expirado(v.expira_em))
        throw conviteVencido();
    return v;
}

/** Convite de cliente não tem papel (a tabela garante). */
const deCliente = (v) => !v.papel;

/**
 * POST /auth/convite/consultar { token }
 * tipo: "equipe" (papel) ou "cliente". pede_cnpj: convite de cliente sem empresa (decisão 0025). tem_login: a pessoa já tem senha no
 * sistema (a tela pede só a senha) ou vai criar uma.
 */
export async function consultarConvite(corpo, req) {
    limitar("convite", req);
    const v = await conviteValido(corpo.token);
    const [x] = await semConta((tx) => tx `select tickets.identidade_existe(${v.email}) as sim`);
    return {
        tipo: deCliente(v) ? "cliente" : "equipe",
        pede_cnpj: deCliente(v) && !v.empresa_cliente_id,
        conta: v.conta_nome,
        papel: v.papel ? rotuloPapel(v.papel) : null,
        empresa: v.empresa_nome ?? null,
        email: v.email,
        nome: v.nome,
        expira_em: v.expira_em,
        tem_login: x?.sim === true,
    };
}

/** Lê o convite com trava e confere de novo (dentro de comConta da conta do convite). */
async function travarConvite(tx, conviteId) {
    const [conv] = await tx `select * from tickets.convites_equipe where id = ${conviteId} for update`;
    if (!conv || conv.aceito_em || conv.revogado_em)
        throw conviteInvalido();
    if (expirado(conv.expira_em))
        throw conviteVencido();
    return conv;
}

// ---------------------------------------------------------------- empresa que nasce no aceite (decisão 0025)

/** A conta já tem este CNPJ: ninguém entra sozinho na empresa de outra pessoa. O Operador fica sabendo. */
async function recusarCnpjRepetido(contaId, empresaId) {
    await comConta(contaId, (tx) => notificarDono(tx, contaId, NOTIF_CLIENTE_CNPJ_REPETIDO, empresaId));
    throw new ErroApi(409, "cnpj_ja_cadastrado", "Esta empresa já está cadastrada. Peça a quem te convidou um convite pela empresa.", "cnpj");
}

const empresaDoCnpj = async (tx, cnpj) => (await tx `select id from tickets.empresas_clientes where cnpj = ${cnpj}`)[0]?.id ?? null;

/**
 * Confere a empresa que o cliente informou, antes de criar o login dele: uma recusa não deixa identidade para trás.
 * Receita fora do ar: segue com o nome digitado, e a rotina de preenchimento completa os dados depois.
 */
async function empresaDoAceite(contaId, corpo) {
    const cnpj = cnpjDoCorpo(corpo);
    const telefone = telefoneDoCorpo(corpo, "telefone");
    const cargo = texto(corpo, "cargo_na_empresa", { max: 120 }) ?? null;
    const nomeDigitado = texto(corpo, "empresa_nome", { min: 2, max: 300 });
    const repetida = await comConta(contaId, (tx) => empresaDoCnpj(tx, cnpj));
    if (repetida)
        await recusarCnpjRepetido(contaId, repetida);
    const dados = (await consultarOuNulo(cnpj))?.dados ?? null;
    const nome = dados?.razao_social ?? dados?.nome_fantasia ?? nomeDigitado;
    if (!nome)
        throw new ErroApi(502, "servico_cnpj", "Não conseguimos consultar a Receita agora. Informe o nome da sua empresa para continuar.", "empresa_nome");
    const irregular = classificarSituacao(dados?.situacao_cadastral) === "irregular";
    if (irregular && await comConta(contaId, bloqueioLigado))
        throw new ErroApi(409, "cnpj_irregular", `A Receita mostra este CNPJ como ${String(dados.situacao_cadastral).toLowerCase()}. Fale com quem convidou você.`, "cnpj");
    return { cnpj, telefone, cargo, nome: nome.slice(0, 300), dados, irregular };
}

/** Cria a empresa cliente na transação do aceite. Devolve o id, ou null se outra pessoa cadastrou o CNPJ no meio do caminho. */
async function criarEmpresaDoAceite(tx, contaId, empresa, pessoa) {
    const [e] = await tx `
    insert into tickets.empresas_clientes (conta_id, id_externo, nome, cnpj, cnpj_origem, responsavel_nome, responsavel_email, responsavel_telefone)
    select ${contaId}, ${`local:${crypto.randomUUID()}`}, ${empresa.nome}, ${empresa.cnpj}, 'cliente', ${pessoa.nome}, ${pessoa.email}, ${empresa.telefone}
    on conflict (conta_id, cnpj) where cnpj is not null do nothing
    returning id`;
    if (!e)
        return null;
    if (empresa.dados)
        await gravarReceita(tx, "empresas_clientes", e.id, empresa.dados);
    if (empresa.irregular)
        await notificarDono(tx, contaId, NOTIF_CNPJ_IRREGULAR, e.id);
    return e.id;
}

/** Primeira pessoa da empresa a entrar: avisa o Operador, que define a PM se ainda não houver. */
async function avisarPrimeiroAceite(tx, contaId, empresaId, usuarioId) {
    const [x] = await tx `
    select exists (select 1 from tickets.usuarios where empresa_cliente_id = ${empresaId} and perfil = 'cliente' and id <> ${usuarioId}) as ja_tinha,
           exists (select 1 from tickets.pms_da_empresa(${empresaId})) as tem_pm`;
    if (!x.ja_tinha)
        await notificarDono(tx, contaId, x.tem_pm ? NOTIF_CLIENTE_ACEITOU : NOTIF_CLIENTE_ACEITOU_SEM_PM, empresaId);
}

/**
 * POST /auth/convite/aceitar { token, senha, criar_conta?, nome?, aceite_termos? }
 * Convite de cliente sem empresa: também { cnpj, telefone?, cargo_na_empresa?, empresa_nome? (só com a Receita fora do ar) }.
 * Quem já tem login só informa a senha; quem não tem cria a senha (identidade já confirmada:
 * o link chegou no e-mail convidado). Convite de equipe recusa quem já é equipe ativa de outra
 * empresa; convite de cliente não (cliente pode ter várias empresas).
 */
export async function aceitarConvite(corpo, req) {
    limitar("convite", req);
    const v = await conviteValido(corpo.token);
    const senha = senhaInformada(corpo);
    const cria = corpo.criar_conta === true;
    const nome = cria ? texto(corpo, "nome", { min: 2, max: 200 }) ?? v.nome : null;
    if (cria) {
        const s = validarSenha(senha);
        if (!s.ok)
            throw invalido("senha", s.motivo);
        if (!nome)
            throw invalido("nome", "Informe o seu nome.");
        if (corpo.aceite_termos !== true)
            throw invalido("aceite_termos", "Para continuar, aceite os termos de uso e a política de privacidade.");
    }
    const empresa = deCliente(v) && !v.empresa_cliente_id ? await empresaDoAceite(v.conta_id, corpo) : null;
    let id;
    if (cria) {
        const termos = new Date().toISOString();
        id = { ...(await criarIdentidadeConfirmada(v.email, senha, { nome, cadastro: "convite", termos_aceitos_em: termos })), termos };
    }
    else {
        id = identidadeDoLogin(await conferirSenha(v.email, senha, req));
    }
    if (id.email !== v.email)
        throw new ErroApi(403, "email_diferente", "Este convite foi enviado para outro e-mail.");

    if (deCliente(v)) {
        const usuario = await comConta(v.conta_id, async (tx) => {
            const conv = await travarConvite(tx, v.convite_id);
            const nome = (id.nome || conv.nome || id.email.split("@")[0]).slice(0, 200);
            const empresaId = empresa ? await criarEmpresaDoAceite(tx, v.conta_id, empresa, { nome, email: id.email }) : v.empresa_cliente_id;
            if (!empresaId)
                return null;
            // Convite novo da empresa reativa um acesso de cliente desativado antes.
            const [u] = await tx `
        insert into tickets.usuarios (conta_id, id_externo, auth_id, empresa_cliente_id, nome, email, perfil, termos_aceitos_em)
        values (${v.conta_id}, ${`auth:${id.authId}:${empresaId}`}, ${id.authId}, ${empresaId}, ${nome}, ${id.email}, 'cliente', ${id.termos ?? null})
        on conflict (conta_id, id_externo) do update set
          ativo = true, auth_id = excluded.auth_id, nome = excluded.nome, email = excluded.email,
          termos_aceitos_em = coalesce(tickets.usuarios.termos_aceitos_em, excluded.termos_aceitos_em)
        returning id`;
            if (empresa)
                await tx `update tickets.usuarios set telefone = ${empresa.telefone}, cargo_na_empresa = ${empresa.cargo} where id = ${u.id}`;
            await tx `update tickets.convites_equipe set empresa_cliente_id = ${empresaId}, aceito_em = now(), aceito_por_id = ${u.id} where id = ${conv.id}`;
            await avisarPrimeiroAceite(tx, v.conta_id, empresaId, u.id);
            // A PM pode ter sido definida antes do aceite: as boas-vindas saem agora.
            return { ...u, boasVindas: await prepararBoasVindas(tx, v.conta_id, empresaId) };
        });
        if (!usuario)
            await recusarCnpjRepetido(v.conta_id, await comConta(v.conta_id, (tx) => empresaDoCnpj(tx, empresa.cnpj)));
        await mandarBoasVindas([usuario.boasVindas]);
        const sessao = await sessaoDoVinculo(id.authId, { conta_id: v.conta_id, conta_nome: v.conta_nome, usuario_id: usuario.id }, req, "Login (convite de cliente aceito)");
        return { resultado: "sessao", sessao };
    }

    const [outra] = await semConta((tx) => tx `select tickets.equipe_em_outra_conta(${v.email}, ${id.authId}, ${v.conta_id}) as sim`);
    if (outra?.sim)
        throw new ErroApi(409, "equipe_em_outra_empresa", MSG_EQUIPE_EM_OUTRA_EMPRESA);

    const idExterno = `auth:${id.authId}`;
    const usuario = await comConta(v.conta_id, async (tx) => {
        const conv = await travarConvite(tx, v.convite_id);
        const [ex] = await tx `select id, ativo from tickets.usuarios where id_externo = ${idExterno}`;
        if (ex?.ativo)
            throw new ErroApi(409, "conflito", "Você já faz parte da equipe desta empresa. Entre normalmente.");
        const [p] = await tx `select nome from tickets.papeis where id = ${conv.papel_id}`;
        const perfil = perfilDoPapel(p?.nome);
        const nome = (id.nome || conv.nome || id.email.split("@")[0]).slice(0, 200);
        const [u] = await tx `
      insert into tickets.usuarios (conta_id, id_externo, auth_id, nome, email, perfil, papel_id, termos_aceitos_em)
      values (${v.conta_id}, ${idExterno}, ${id.authId}, ${nome}, ${id.email}, ${perfil}, ${conv.papel_id}, ${id.termos ?? null})
      on conflict (conta_id, id_externo) do update set
        ativo = true, auth_id = excluded.auth_id, nome = excluded.nome, email = excluded.email,
        perfil = excluded.perfil, papel_id = excluded.papel_id,
        termos_aceitos_em = coalesce(tickets.usuarios.termos_aceitos_em, excluded.termos_aceitos_em)
      returning id`;
        // Cargos escolhidos pelo Operador no convite (o convite do próprio Operador não tem).
        await tx `
      insert into tickets.usuario_cargos (conta_id, usuario_id, cargo_id, atribuido_por_id)
      select conta_id, ${u.id}, cargo_id, ${conv.convidado_por_id ?? null} from tickets.convite_cargos where convite_id = ${conv.id}
      on conflict do nothing`;
        await tx `update tickets.convites_equipe set aceito_em = now(), aceito_por_id = ${u.id} where id = ${conv.id}`;
        return u;
    });
    const sessao = await sessaoDoVinculo(id.authId, { conta_id: v.conta_id, conta_nome: v.conta_nome, usuario_id: usuario.id }, req, "Login (convite aceito)");
    return { resultado: "sessao", sessao };
}

// ---------------------------------------------------------------- com sessão

async function authIdDaSessao(c) {
    if (!c.usuario)
        return null;
    const [u] = await comConta(c.contaId, (tx) => tx `select auth_id from tickets.usuarios where id = ${c.usuario.id}`);
    return u?.auth_id ?? null;
}

/** GET /auth/vinculos — empresas em que a pessoa logada pode entrar (troca de empresa). */
export async function meusVinculos(c) {
    const authId = await authIdDaSessao(c);
    const dados = authId ? (await listarVinculos(authId)).map(saidaVinculo) : [];
    return { dados, atual: c.usuario?.id ?? null };
}

/** POST /auth/trocar-empresa { usuario_id } — nova sessão em outro vínculo da mesma identidade. */
export async function trocarEmpresa(c, corpo, req) {
    const usuarioId = uuid(corpo, "usuario_id", true);
    const authId = await authIdDaSessao(c);
    if (!authId)
        throw semPermissao("Este acesso não tem login próprio para trocar de empresa.");
    const v = (await listarVinculos(authId)).find((x) => x.usuario_id === usuarioId);
    if (!v)
        throw naoEncontrado("Empresa não encontrada para este login.");
    return { resultado: "sessao", sessao: await sessaoDoVinculo(authId, v, req, "Troca de empresa", sessaoRenovavel(c.sessao)) };
}

/** POST /auth/renovar — nova sessão de 60 min para quem ainda tem uma válida (o usuário segue ativo), até 12 horas depois do login. */
export async function renovar(c) {
    if (!c.usuario)
        throw semPermissao("Só para sessões de usuário.");
    return await emitirSessao(c.contaId, {
        id: c.usuario.id, nome: c.usuario.nome, email: c.usuario.email, perfil: c.usuario.perfil, empresa_cliente_id: c.usuario.empresaClienteId,
    }, sessaoRenovavel(c.sessao));
}

/** POST /auth/sair — encerra esta sessão no servidor: o token para de valer mesmo se alguém o copiou. */
export async function sair(c) {
    if (!c.usuario)
        throw semPermissao("Só para sessões de usuário.");
    await encerrarSessao(c.usuario.id, c.sessao);
    return { ok: true };
}
