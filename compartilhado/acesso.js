// Login autônomo (decisões: docs/memos/login-autonomo.md e 0018, cadastro interno). Regras puras, sem
// banco e sem rede: hierarquia Dono ("Operador" nas telas) > Colaborador, formato dos convites, prazos,
// senha, validação da empresa nova do painel da plataforma e o limitador de tentativas por IP.
// Usado pela API (servidor/rotas), pelas telas (web/src) e pelos testes unitários.
import { MSG_CNPJ_INVALIDO, normalizarCnpj } from "./cnpj.js";
import { validarEmail } from "./email.js";

// ---------------------------------------------------------------- papéis e hierarquia

export const PAPEL_DONO = "Dono";
/** O Colaborador é o papel Atendente que já existe. */
export const PAPEL_COLABORADOR = "Atendente";
/**
 * Só existem estes dois (decisão 0022): o Operador faz a gestão e o Colaborador tem os cargos, que dizem
 * o que ele responde. O banco recusa outro nome (papeis_operador_ou_colaborador).
 */
export const PAPEIS_DA_CONTA = [PAPEL_DONO, PAPEL_COLABORADOR];

/**
 * Nome mostrado nas telas. No banco e na API o Operador continua sendo o papel "Dono" e o
 * Colaborador, o papel "Atendente".
 */
export function rotuloPapel(nome) {
    if (nome === PAPEL_DONO)
        return "Operador";
    return nome === PAPEL_COLABORADOR ? "Colaborador" : (nome ?? "Sem papel");
}

/**
 * Nível na hierarquia: Dono 2, Colaborador 1. O token da conta (sistema) fica acima de todos: 3.
 * Só o Dono gere a equipe e os acessos de clientes.
 */
export function nivelPapel(nome, sistema = false) {
    if (sistema)
        return 3;
    if (nome === PAPEL_DONO)
        return 2;
    return 1;
}

/**
 * Quem convida quem: só o Dono (e o token da conta) convida, e só Colaboradores. Ninguém convida um
 * Dono: o papel só muda por transferência.
 */
export function podeConvidar(papelAtor, papelAlvo, sistema = false) {
    return papelAlvo === PAPEL_COLABORADOR && nivelPapel(papelAtor, sistema) >= 2;
}

/** Papéis que o ator pode escolher no convite (lista de { nome, ... }). */
export function papeisConvidaveis(papelAtor, papeis, sistema = false) {
    return papeis.filter((p) => podeConvidar(papelAtor, p.nome, sistema));
}

/**
 * Desvincular (desativar) alguém da equipe: só o Dono (e o token da conta), só para quem está abaixo.
 * O Dono nunca é desvinculado (precisa transferir o papel antes) e ninguém desvincula a si mesmo.
 */
export function podeDesvincular(papelAtor, papelAlvo, { sistema = false, mesmoUsuario = false } = {}) {
    if (mesmoUsuario || papelAlvo === PAPEL_DONO)
        return false;
    const ator = nivelPapel(papelAtor, sistema);
    return ator >= 2 && nivelPapel(papelAlvo) < ator;
}

/** Convidar clientes, cadastrar empresas clientes e cuidar da ficha da conta: Dono ou o token da conta. */
export function podeGerirClientes(papelAtor, sistema = false) {
    return nivelPapel(papelAtor, sistema) >= 2;
}

/** Perfil do vínculo de equipe pelo papel: só o Dono administra ("gestor"); o banco confere de novo. */
export function perfilDoPapel(papel) {
    return papel === PAPEL_DONO ? "gestor" : "atendente";
}

/** Vínculos do tipo pedido no login: "empresa" (equipe) ou "cliente". */
export function vinculosDoTipo(vinculos, tipo) {
    return vinculos.filter((v) => (tipo === "cliente" ? v.perfil === "cliente" : v.perfil !== "cliente"));
}

export const MSG_EQUIPE_EM_OUTRA_EMPRESA = "Esta pessoa já faz parte de outra empresa. Ela precisa ser desvinculada lá primeiro.";
export const MSG_DONO_PROTEGIDO = "O Operador não pode ser removido nem trocar de papel. Transfira o papel de Operador antes.";

// ---------------------------------------------------------------- convites de equipe

export const DIAS_CONVITE = 7;

const B64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Token do convite: 32 bytes aleatórios em base64url (43 caracteres). O banco guarda só o hash. */
export function gerarTokenConvite(bytes) {
    if (!bytes || bytes.length < 32)
        throw new Error("gerarTokenConvite precisa de 32 bytes aleatórios");
    let bits = 0;
    let valor = 0;
    let s = "";
    for (let i = 0; i < 32; i++) {
        valor = (valor << 8) | bytes[i];
        bits += 8;
        while (bits >= 6) {
            bits -= 6;
            s += B64URL[(valor >> bits) & 63];
        }
        valor &= (1 << bits) - 1;
    }
    if (bits > 0)
        s += B64URL[(valor << (6 - bits)) & 63];
    return s;
}

export function tokenConviteValido(token) {
    return typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);
}

export function linkConvite(base, token) {
    return `${String(base).replace(/\/+$/, "")}/?convite=${encodeURIComponent(token)}`;
}

// ---------------------------------------------------------------- prazos

/** Data de expiração: agora + dias corridos. */
export function expiraEm(agora, dias) {
    return new Date(new Date(agora).getTime() + dias * 86_400_000);
}

export function expirado(dataExpiracao, agora = new Date()) {
    return new Date(dataExpiracao).getTime() <= new Date(agora).getTime();
}

// ---------------------------------------------------------------- cadastro

export const SENHA_MIN = 8;
// O Supabase Auth usa bcrypt, que só considera os primeiros 72 bytes.
export const SENHA_MAX = 72;

export function validarSenha(senha) {
    if (typeof senha !== "string" || senha.length === 0)
        return { ok: false, motivo: "Informe a senha." };
    if (senha.length < SENHA_MIN)
        return { ok: false, motivo: `A senha precisa ter pelo menos ${SENHA_MIN} caracteres.` };
    if (new TextEncoder().encode(senha).length > SENHA_MAX)
        return { ok: false, motivo: `A senha pode ter no máximo ${SENHA_MAX} caracteres.` };
    // Letra, número e um caractere especial (qualquer símbolo que não seja letra, número ou espaço).
    if (!/[A-Za-zÀ-ÿ]/.test(senha) || !/\d/.test(senha) || !/[^A-Za-zÀ-ÿ0-9\s]/.test(senha))
        return { ok: false, motivo: "A senha precisa ter letras, números e um caractere especial (ex.: ! @ # $ %)." };
    return { ok: true };
}

function nomeValido(valor, rotulo, max) {
    if (typeof valor !== "string" || !valor.trim())
        return { ok: false, motivo: `Informe ${rotulo}.` };
    const v = valor.trim().replace(/\s+/g, " ");
    if (v.length < 2)
        return { ok: false, motivo: `${rotulo[0].toUpperCase()}${rotulo.slice(1)} precisa ter pelo menos 2 caracteres.` };
    if (v.length > max)
        return { ok: false, motivo: `${rotulo[0].toUpperCase()}${rotulo.slice(1)} pode ter no máximo ${max} caracteres.` };
    return { ok: true, valor: v };
}

/**
 * Valida o formulário "Nova empresa" do painel da plataforma (não há cadastro público: decisão 0018).
 * Campos: cnpj (obrigatório), nome (opcional: sem ele vale a razão social da Receita), dono_nome e
 * dono_email (o Dono recebe o convite). Devolve { ok, dados } ou { ok: false, erros: [{ campo, mensagem }] }.
 */
export function validarEmpresaNova(entrada) {
    const erros = [];
    const dados = {};
    if (entrada?.cnpj === undefined || entrada?.cnpj === null || entrada?.cnpj === "")
        erros.push({ campo: "cnpj", mensagem: "Informe o CNPJ da empresa." });
    else {
        const c = normalizarCnpj(entrada.cnpj);
        if (c)
            dados.cnpj = c;
        else
            erros.push({ campo: "cnpj", mensagem: MSG_CNPJ_INVALIDO });
    }
    if (entrada?.nome !== undefined && entrada?.nome !== null && String(entrada.nome).trim() !== "") {
        const e = nomeValido(entrada.nome, "o nome da empresa", 120);
        if (e.ok)
            dados.nome = e.valor;
        else
            erros.push({ campo: "nome", mensagem: e.motivo });
    }
    const n = nomeValido(entrada?.dono_nome, "o nome do responsável pela conta", 200);
    if (n.ok)
        dados.dono_nome = n.valor;
    else
        erros.push({ campo: "dono_nome", mensagem: n.motivo });
    const em = validarEmail(entrada?.dono_email);
    if (em.ok)
        dados.dono_email = em.email;
    else
        erros.push({ campo: "dono_email", mensagem: em.motivo });
    return erros.length ? { ok: false, erros } : { ok: true, dados };
}

/** Slug da conta a partir do nome da empresa, com sufixo aleatório (o banco exige slug único). */
export function slugDaEmpresa(nome, sufixo) {
    const base = String(nome).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
        .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
    return [base || "empresa", String(sufixo).toLowerCase().replace(/[^a-z0-9]/g, "")].filter(Boolean).join("-");
}

// ---------------------------------------------------------------- limite de tentativas por IP

/**
 * Janela fixa por chave (ex.: "codigo:<ip>"). consumir() devolve { ok: true } ou { ok: false, esperaSeg }.
 * Fica na memória de UM processo: com mais de uma instância do servidor, cada uma conta separado
 * (o limite real vira limite × instâncias). Para escalar, trocar por um contador no banco ou no Redis.
 */
export function criarLimitador({ limite, janelaMs, maxChaves = 50_000 }) {
    const contagens = new Map();
    return {
        consumir(chave, agora = Date.now()) {
            let c = contagens.get(chave);
            if (!c || agora >= c.fim) {
                if (contagens.size >= maxChaves) {
                    for (const [k, v] of contagens)
                        if (agora >= v.fim)
                            contagens.delete(k);
                    // Ainda cheio (ataque com muitos IPs): descarta as mais antigas.
                    while (contagens.size >= maxChaves)
                        contagens.delete(contagens.keys().next().value);
                }
                c = { n: 0, fim: agora + janelaMs };
                contagens.set(chave, c);
            }
            c.n++;
            if (c.n > limite)
                return { ok: false, esperaSeg: Math.max(1, Math.ceil((c.fim - agora) / 1000)) };
            return { ok: true };
        },
        /** Zera uma chave (ex.: a senha estava certa). */
        esquecer(chave) {
            contagens.delete(chave);
        },
        limpar() {
            contagens.clear();
        },
    };
}

// ---------------------------------------------------------------- respostas do Supabase Auth

/**
 * Classifica o erro devolvido pelo Supabase Auth (GoTrue) num motivo nosso.
 * Formatos conhecidos: { error_code, msg }, { code, msg } e { error, error_description }.
 */
export function motivoErroAuth(status, corpo) {
    const codigo = String(corpo?.error_code ?? (typeof corpo?.code === "string" ? corpo.code : "") ?? "");
    const texto = String(corpo?.msg ?? corpo?.error_description ?? corpo?.message ?? corpo?.error ?? "").toLowerCase();
    if (codigo === "email_not_confirmed" || texto.includes("email not confirmed"))
        return "email_nao_confirmado";
    if (codigo === "invalid_credentials" || texto.includes("invalid login credentials"))
        return "credenciais_invalidas";
    // Antes da senha fraca: a frase "New password should be different..." também tem "password should".
    if (codigo === "same_password" || texto.includes("should be different from the old password"))
        return "senha_igual";
    if (codigo === "weak_password" || texto.includes("password should"))
        return "senha_fraca";
    if (codigo === "user_already_exists" || codigo === "email_exists" || texto.includes("already been registered") || texto.includes("already registered"))
        return "identidade_existente";
    if (status === 429 || codigo.startsWith("over_") || texto.includes("rate limit"))
        return "limite";
    if (status === 401 || status === 403 || codigo === "bad_jwt" || codigo === "session_not_found")
        return "token_invalido";
    return "outro";
}
