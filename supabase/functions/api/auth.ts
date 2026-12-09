// Autenticação (escopo 9.2)
// - Token da conta (servidor a servidor): Authorization: Bearer <token>. Guardado só como hash.
// - SSO: a plataforma de origem gera um JWT HS256 assinado com o segredo da conta, com
//   iss = slug da conta, sub = id_externo, nome, email, perfil, empresa_id_externo (cliente), exp.
//   POST /auth/sso troca esse JWT por um token de sessão da API (JWT curto, 60 min).
// A conta (conta_id) sempre vem do token, nunca do corpo da requisição.
import { decodeJwt, jwtVerify, SignJWT } from "jose";
import { ErroApi, invalido } from "../_shared/http.ts";
import { comConta, semConta } from "./db.ts";
import { permissoesPorPerfil } from "../_shared/permissoes.ts";
import { email as emailValido, PERFIS, texto } from "./util.ts";

export type Perfil = "cliente" | "atendente" | "gestor";

export type Contexto = {
  contaId: string;
  /** Verdadeiro quando autenticado pelo token da conta (perfil "sistema"). */
  sistema: boolean;
  usuario: null | {
    id: string;
    perfil: Perfil;
    empresaClienteId: string | null;
    nome: string;
    email: string;
    /** Papel e permissões por módulo (vazio para cliente). */
    papel: string | null;
    permissoes: string[];
  };
};

const EMISSOR = "tickets-api";
const DURACAO_SESSAO_MIN = 60;

const naoAutenticado = (mensagem = "Token ausente ou inválido.") =>
  new ErroApi(401, "nao_autenticado", mensagem);

// Decisão pendente 16: limite por conta (configuracoes_conta.limite_requisicoes_min, padrão 600/min).
const limiteExcedido = (segundos: number) =>
  new ErroApi(429, "limite_requisicoes", "Muitas requisições para esta conta. Tente de novo em instantes.",
    undefined, { "Retry-After": String(segundos) });

function segredoSessao(): Uint8Array {
  const s = Deno.env.get("TICKETS_SESSAO_SEGREDO");
  if (!s || s.length < 32) {
    throw new ErroApi(500, "configuracao_ausente", "Segredo de sessão da API não configurado.");
  }
  return new TextEncoder().encode(s);
}

export async function sha256Hex(valor: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(valor));
  return Array.from(new Uint8Array(bytes)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function autenticar(req: Request): Promise<Contexto> {
  const cabecalho = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(\S+)$/i.exec(cabecalho);
  if (!m) throw naoAutenticado("Token ausente.");
  const token = m[1];

  // Sessão de usuário (JWT emitido por esta API)
  if (token.split(".").length === 3) {
    let payload;
    try {
      ({ payload } = await jwtVerify(token, segredoSessao(), { algorithms: ["HS256"], issuer: EMISSOR }));
    } catch (e) {
      if (e instanceof ErroApi) throw e;
      throw naoAutenticado("Sessão inválida ou expirada.");
    }
    const contaId = String(payload.conta ?? "");
    const usuarioId = String(payload.sub ?? "");
    const [u] = await comConta(contaId, (tx) => tx`
      select u.id, u.perfil, u.empresa_cliente_id, u.nome, u.email, p.nome as papel, p.permissoes,
             tickets.consumir_requisicao(u.conta_id) as espera
      from tickets.usuarios u join tickets.contas c on c.id = u.conta_id
      left join tickets.papeis p on p.id = u.papel_id
      where u.id = ${usuarioId} and u.ativo and c.ativa`);
    if (!u) throw naoAutenticado("Usuário inativo ou inexistente.");
    if (u.espera !== null) throw limiteExcedido(u.espera);
    return {
      contaId,
      sistema: false,
      usuario: {
        id: u.id, perfil: u.perfil, empresaClienteId: u.empresa_cliente_id, nome: u.nome, email: u.email,
        papel: u.perfil === "cliente" ? null : (u.papel ?? null),
        permissoes: u.perfil === "cliente" ? [] : (u.permissoes ?? permissoesPorPerfil(u.perfil)),
      },
    };
  }

  // Token da conta
  const hash = await sha256Hex(token);
  const [linha] = await semConta((tx) => tx`
    select conta_id, case when conta_id is null then null else tickets.consumir_requisicao(conta_id) end as espera
    from (select tickets.autenticar_token_conta(${hash}) as conta_id) x`);
  if (!linha?.conta_id) throw naoAutenticado();
  if (linha.espera !== null) throw limiteExcedido(linha.espera);
  return { contaId: linha.conta_id, sistema: true, usuario: null };
}

/** POST /auth/sso — troca o JWT da plataforma de origem por um token de sessão. */
export async function trocarSso(corpo: Record<string, unknown>, req?: Request) {
  const jwt = texto(corpo, "token", { obrigatorio: true })!;
  const ip = req?.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? null;
  const dispositivo = req?.headers.get("user-agent") ?? null;
  const registrar = (contaId: string, usuarioId: string | null, nome: string | null, perfilU: string | null, acao: string, sucesso: boolean) =>
    semConta((tx) => tx`select tickets.registrar_acesso(${contaId}, ${usuarioId}, ${nome}, ${perfilU}, ${acao}, ${ip}, ${dispositivo}, ${sucesso})`)
      .catch(() => undefined); // o log nunca derruba o login

  let slug: string | undefined;
  try {
    slug = decodeJwt(jwt).iss;
  } catch {
    throw naoAutenticado("Token SSO malformado.");
  }
  if (!slug) throw naoAutenticado("Token SSO sem o emissor (iss = slug da conta).");

  const [conta] = await semConta((tx) => tx`select conta_id, segredo from tickets.sso_da_conta(${slug})`);
  if (!conta?.segredo) throw naoAutenticado("Conta não encontrada ou sem SSO configurado.");

  let claims;
  try {
    ({ payload: claims } = await jwtVerify(jwt, new TextEncoder().encode(conta.segredo), {
      algorithms: ["HS256"],
      requiredClaims: ["sub", "exp"],
    }));
  } catch {
    await registrar(conta.conta_id, null, null, null, "Tentativa recusada (token SSO inválido ou expirado)", false);
    throw naoAutenticado("Token SSO inválido ou expirado.");
  }

  const nome = texto(claims as Record<string, unknown>, "nome", { obrigatorio: true, max: 200 })!;
  const email = emailValido((claims as Record<string, unknown>).email);
  const perfil = claims.perfil as Perfil;
  if (!PERFIS.includes(perfil)) throw invalido("perfil", "Perfil do token SSO inválido.");
  const empresaExterna = claims.empresa_id_externo as string | undefined;
  if (perfil === "cliente" && !empresaExterna) {
    throw invalido("empresa_id_externo", "Cliente precisa de empresa_id_externo no token SSO.");
  }

  // Provisionamento just-in-time: cria ou atualiza o usuário pelo id_externo.
  const usuario = await comConta(conta.conta_id, async (tx) => {
    let empresaId: string | null = null;
    if (perfil === "cliente") {
      const [e] = await tx`select id from tickets.empresas_clientes where id_externo = ${empresaExterna!} and ativa`;
      if (!e) {
        throw new ErroApi(400, "empresa_nao_sincronizada",
          "A empresa do usuário ainda não foi sincronizada. Envie-a em POST /empresas-clientes.",
          "empresa_id_externo");
      }
      empresaId = e.id;
    }
    const [u] = await tx`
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
    if (u.perfil === "cliente") await tx`delete from tickets.fila_membros where usuario_id = ${u.id}`;
    return u;
  });
  if (!usuario.ativo) {
    await registrar(conta.conta_id, usuario.id, usuario.nome, usuario.perfil, "Tentativa recusada (usuário desativado)", false);
    throw new ErroApi(403, "usuario_inativo", "Usuário desativado nesta conta.");
  }
  await registrar(conta.conta_id, usuario.id, usuario.nome, usuario.perfil, "Login (SSO)", true);

  const expiraEm = new Date(Date.now() + DURACAO_SESSAO_MIN * 60_000);
  const tokenSessao = await new SignJWT({ conta: conta.conta_id, perfil: usuario.perfil })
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
