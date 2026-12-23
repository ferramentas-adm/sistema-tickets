// Autenticação (escopo 9.2)
// - Token da conta (servidor a servidor): Authorization: Bearer <token>. Guardado só como hash.
// - SSO: a plataforma de origem gera um JWT HS256 assinado com o segredo da conta, com
//   iss = slug da conta, sub = id_externo, nome, email, perfil, empresa_id_externo (cliente), exp.
//   POST /auth/sso troca esse JWT por um token de sessão da API (JWT curto, 60 min).
// A conta (conta_id) sempre vem do token, nunca do corpo da requisição.
import { decodeJwt, jwtVerify, SignJWT } from "jose";
import { ErroApi, invalido } from "../compartilhado/http.js";
import { comConta, semConta } from "./db.js";
import { protegerOperador } from "./permissoes.js";
import { permissoesPorPerfil } from "../compartilhado/permissoes.js";
import { email as emailValido, PERFIS, texto } from "./util.js";

const EMISSOR = "tickets-api";
const DURACAO_SESSAO_MIN = 60;

const naoAutenticado = (mensagem = "Token ausente ou inválido.") => new ErroApi(401, "nao_autenticado", mensagem);

// Decisão pendente 16: limite por conta (configuracoes_conta.limite_requisicoes_min, padrão 600/min).
const limiteExcedido = (segundos) => new ErroApi(429, "limite_requisicoes", "Muitas requisições para esta conta. Tente de novo em instantes.", undefined, { "Retry-After": String(segundos) });

function segredoSessao() {
    const s = process.env.TICKETS_SESSAO_SEGREDO;
    if (!s || s.length < 32) {
        throw new ErroApi(500, "configuracao_ausente", "Segredo de sessão da API não configurado.");
    }
    return new TextEncoder().encode(s);
}

export async function sha256Hex(valor) {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(valor));
    return Array.from(new Uint8Array(bytes)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function autenticar(req) {
    const cabecalho = req.headers.get("authorization") ?? "";
    const m = /^Bearer\s+(\S+)$/i.exec(cabecalho);
    if (!m)
        throw naoAutenticado("Token ausente.");
    const token = m[1];

    // Sessão de usuário (JWT emitido por esta API)
    if (token.split(".").length === 3) {
        let payload;
        try {
            ({ payload } = await jwtVerify(token, segredoSessao(), { algorithms: ["HS256"], issuer: EMISSOR }));
        }
        catch (e) {
            if (e instanceof ErroApi)
                throw e;
            throw naoAutenticado("Sessão inválida ou expirada.");
        }
        const contaId = String(payload.conta ?? "");
        const usuarioId = String(payload.sub ?? "");
        const [u] = await comConta(contaId, (tx) => tx `
      select u.id, u.perfil, u.empresa_cliente_id, u.nome, u.email, p.nome as papel, p.permissoes,
             array(select g.nome from tickets.usuario_cargos uc join tickets.cargos g on g.id = uc.cargo_id
                   where uc.usuario_id = u.id and g.ativo order by g.ordem) as cargos,
             exists (select 1 from tickets.usuario_cargos uc join tickets.cargos g on g.id = uc.cargo_id
                     where uc.usuario_id = u.id and g.ativo and g.atende_contatos) as atende_contatos,
             tickets.responde_chamados(u.id) as atende_chamados,
             tickets.consumir_requisicao(u.conta_id) as espera
      from tickets.usuarios u join tickets.contas c on c.id = u.conta_id
      left join tickets.papeis p on p.id = u.papel_id
      where u.id = ${usuarioId} and u.ativo and c.ativa`);
        if (!u)
            throw naoAutenticado("Usuário inativo ou inexistente.");
        if (u.espera !== null)
            throw limiteExcedido(u.espera);
        return {
            contaId,
            sistema: false,
            usuario: {
                id: u.id, perfil: u.perfil, empresaClienteId: u.empresa_cliente_id, nome: u.nome, email: u.email,
                papel: u.perfil === "cliente" ? null : (u.papel ?? null),
                permissoes: u.perfil === "cliente" ? [] : (u.permissoes ?? permissoesPorPerfil(u.perfil)),
                cargos: u.cargos, atendeContatos: u.atende_contatos, atendeChamados: u.atende_chamados,
            },
        };
    }

    // Token da conta
    const hash = await sha256Hex(token);
    const [linha] = await semConta((tx) => tx `
    select conta_id, case when conta_id is null then null else tickets.consumir_requisicao(conta_id) end as espera
    from (select tickets.autenticar_token_conta(${hash}) as conta_id) x`);
    if (!linha?.conta_id)
        throw naoAutenticado();
    if (linha.espera !== null)
        throw limiteExcedido(linha.espera);
    return { contaId: linha.conta_id, sistema: true, usuario: null };
}

/** POST /auth/sso — troca o JWT da plataforma de origem por um token de sessão. */
export async function trocarSso(corpo, req) {
    const jwt = texto(corpo, "token", { obrigatorio: true });
    const ip = req?.headers.get("x-ip-cliente") || null; // IP da conexão (servidor/index.js), não um cabeçalho que o navegador forja
    const dispositivo = req?.headers.get("user-agent") ?? null;
    const registrar = (contaId, usuarioId, nome, perfilU, acao, sucesso) => semConta((tx) => tx `select tickets.registrar_acesso(${contaId}, ${usuarioId}, ${nome}, ${perfilU}, ${acao}, ${ip}, ${dispositivo}, ${sucesso})`)
        .catch(() => undefined); // o log nunca derruba o login

    let slug;
    try {
        slug = decodeJwt(jwt).iss;
    }
    catch {
        throw naoAutenticado("Token SSO malformado.");
    }
    if (!slug)
        throw naoAutenticado("Token SSO sem o emissor (iss = slug da conta).");

    const [conta] = await semConta((tx) => tx `select conta_id, segredo from tickets.sso_da_conta(${slug})`);
    if (!conta?.segredo)
        throw naoAutenticado("Conta não encontrada ou sem SSO configurado.");

    let claims;
    try {
        ({ payload: claims } = await jwtVerify(jwt, new TextEncoder().encode(conta.segredo), {
            algorithms: ["HS256"],
            requiredClaims: ["sub", "exp"],
        }));
    }
    catch {
        await registrar(conta.conta_id, null, null, null, "Tentativa recusada (token SSO inválido ou expirado)", false);
        throw naoAutenticado("Token SSO inválido ou expirado.");
    }

    const nome = texto(claims, "nome", { obrigatorio: true, max: 200 });
    const email = emailValido(claims.email);
    const perfil = claims.perfil;
    if (!PERFIS.includes(perfil))
        throw invalido("perfil", "Perfil do token SSO inválido.");
    const empresaExterna = claims.empresa_id_externo;
    if (perfil === "cliente" && !empresaExterna) {
        throw invalido("empresa_id_externo", "Cliente precisa de empresa_id_externo no token SSO.");
    }

    // Provisionamento just-in-time: cria ou atualiza o usuário pelo id_externo.
    const usuario = await comConta(conta.conta_id, async (tx) => {
        let empresaId = null;
        if (perfil === "cliente") {
            await protegerOperador(tx, { idExterno: String(claims.sub) });
            const [e] = await tx `select id from tickets.empresas_clientes where id_externo = ${empresaExterna} and ativa`;
            if (!e) {
                throw new ErroApi(400, "empresa_nao_sincronizada", "A empresa do usuário ainda não foi sincronizada. Envie-a em POST /empresas-clientes.", "empresa_id_externo");
            }
            empresaId = e.id;
        }
        const [u] = await tx `
      insert into tickets.usuarios (conta_id, id_externo, empresa_cliente_id, nome, email, perfil, ultimo_acesso_em)
      values (${conta.conta_id}, ${String(claims.sub)}, ${empresaId}, ${nome}, ${email}, ${perfil}, now())
      on conflict (conta_id, id_externo) do update set
        empresa_cliente_id = excluded.empresa_cliente_id, nome = excluded.nome, email = excluded.email,
        ultimo_acesso_em = now(),
        -- Perfil: o SSO só diz se é cliente ou do time; dentro do time vale o papel do Ticket.
        perfil = case
          when excluded.perfil = 'cliente' then excluded.perfil
          when tickets.usuarios.perfil = 'cliente' then 'atendente'::tickets.perfil_usuario
          else tickets.usuarios.perfil end,
        papel_id = case when excluded.perfil = 'cliente' then null else tickets.usuarios.papel_id end
      returning id, nome, email, perfil, empresa_cliente_id, ativo`;
        if (u.perfil === "cliente")
            await tx `delete from tickets.fila_membros where usuario_id = ${u.id}`;
        return u;
    });
    if (!usuario.ativo) {
        await registrar(conta.conta_id, usuario.id, usuario.nome, usuario.perfil, "Tentativa recusada (usuário desativado)", false);
        throw new ErroApi(403, "usuario_inativo", "Usuário desativado nesta conta.");
    }
    await registrar(conta.conta_id, usuario.id, usuario.nome, usuario.perfil, "Login (SSO)", true);
    return await emitirSessao(conta.conta_id, usuario);
}

/**
 * Token de sessão da API (JWT HS256, 60 min): sub = usuarios.id, conta, perfil.
 * Usado pelo SSO e pelo login autônomo (rotas/acesso.js); autenticar() aceita os dois igual.
 */
export async function emitirSessao(contaId, usuario) {
    const expiraEm = new Date(Date.now() + DURACAO_SESSAO_MIN * 60_000);
    const tokenSessao = await new SignJWT({ conta: contaId, perfil: usuario.perfil })
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(usuario.id)
        .setIssuer(EMISSOR)
        .setIssuedAt()
        .setExpirationTime(Math.floor(expiraEm.getTime() / 1000))
        .sign(segredoSessao());

    return {
        token_sessao: tokenSessao,
        expira_em: expiraEm.toISOString(),
        usuario: {
            id: usuario.id,
            nome: usuario.nome,
            email: usuario.email,
            perfil: usuario.perfil,
            empresa_cliente_id: usuario.empresa_cliente_id,
        },
    };
}

// Token de identidade do login autônomo: prova que a pessoa entrou no Supabase Auth, enquanto ela
// escolhe a empresa ou digita o código. Emissor diferente: autenticar() não o aceita como sessão.
const EMISSOR_IDENTIDADE = "tickets-api:identidade";
const DURACAO_IDENTIDADE_MIN = 30;

export async function emitirIdentidade({ authId, email, nome, termos }) {
    return await new SignJWT({ email, nome, termos: termos ?? null })
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(authId)
        .setIssuer(EMISSOR_IDENTIDADE)
        .setIssuedAt()
        .setExpirationTime(`${DURACAO_IDENTIDADE_MIN}m`)
        .sign(segredoSessao());
}

export async function lerIdentidade(token) {
    if (typeof token !== "string" || token.split(".").length !== 3)
        throw naoAutenticado("Entre de novo para continuar.");
    try {
        const { payload } = await jwtVerify(token, segredoSessao(), { algorithms: ["HS256"], issuer: EMISSOR_IDENTIDADE });
        return { authId: String(payload.sub), email: String(payload.email ?? ""), nome: String(payload.nome ?? ""), termos: payload.termos ?? null };
    }
    catch (e) {
        if (e instanceof ErroApi)
            throw e;
        throw naoAutenticado("Sua entrada expirou. Entre de novo para continuar.");
    }
}

// ---------------------------------------------------------------- link de documento

// Link de download (GET /documentos/:id/arquivo): curto, só de um documento e de uma conta. Emissor
// próprio: não serve como sessão, e a sessão não serve como link.
const EMISSOR_DOCUMENTO = "tickets-api:documento";

export async function emitirLinkDocumento(contaId, documentoId, segundos) {
    return await new SignJWT({ conta: contaId })
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(documentoId)
        .setIssuer(EMISSOR_DOCUMENTO)
        .setIssuedAt()
        .setExpirationTime(`${segundos}s`)
        .sign(segredoSessao());
}

/** Conta do link; token vencido, de outro documento ou de outro tipo: 401. */
export async function lerLinkDocumento(token, documentoId) {
    try {
        const { payload } = await jwtVerify(token ?? "", segredoSessao(), { algorithms: ["HS256"], issuer: EMISSOR_DOCUMENTO, subject: documentoId });
        return String(payload.conta);
    }
    catch (e) {
        if (e instanceof ErroApi)
            throw e;
        throw naoAutenticado("Este link expirou. Baixe o documento de novo.");
    }
}

// ---------------------------------------------------------------- painel da plataforma

// Sessão do gestor do produto (decisão 0018): emissor próprio, sem conta. autenticar() recusa
// este token (o emissor é outro) e as rotas /plataforma só aceitam ele (autenticarPlataforma).
const EMISSOR_PLATAFORMA = "tickets-api:plataforma";

export async function emitirSessaoPlataforma(gestor) {
    const expiraEm = new Date(Date.now() + DURACAO_SESSAO_MIN * 60_000);
    const tokenSessao = await new SignJWT({ plataforma: true })
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(gestor.id)
        .setIssuer(EMISSOR_PLATAFORMA)
        .setIssuedAt()
        .setExpirationTime(Math.floor(expiraEm.getTime() / 1000))
        .sign(segredoSessao());
    return {
        token_sessao: tokenSessao,
        expira_em: expiraEm.toISOString(),
        plataforma: true,
        usuario: { id: gestor.id, nome: gestor.nome, email: gestor.email, perfil: "plataforma", empresa_cliente_id: null },
    };
}

/** Confere a sessão da plataforma e devolve o gestor do produto ativo ({ id, auth_id, email, nome }). */
export async function autenticarPlataforma(req) {
    const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "");
    if (!m || m[1].split(".").length !== 3)
        throw naoAutenticado("Token ausente.");
    let payload;
    try {
        ({ payload } = await jwtVerify(m[1], segredoSessao(), { algorithms: ["HS256"], issuer: EMISSOR_PLATAFORMA }));
    }
    catch (e) {
        if (e instanceof ErroApi)
            throw e;
        throw naoAutenticado("Sessão inválida ou expirada.");
    }
    const [o] = await semConta((tx) => tx `select * from tickets.gestor_produto(null, ${String(payload.sub ?? "")}::uuid)`);
    if (!o)
        throw naoAutenticado("Gestor do produto inativo ou inexistente.");
    return o;
}

