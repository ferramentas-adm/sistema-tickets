// CNPJ, Etapa 1 (desenho: docs/designs/cadastro-cnpj.md): consulta do resumo (painel da plataforma e
// equipe), ficha e edição da empresa cliente e da conta assinante, "Atualizar da Receita" e a rotina de
// preenchimento (POST /interno/cnpj/revalidar e o agendador do Node). Sem cadastro público (decisão
// 0018), a consulta exige sessão e o cliente final não informa mais CNPJ.
import { timingSafeEqual } from "node:crypto";
import { criarLimitador, PAPEL_DONO, podeGerirClientes } from "../../compartilhado/acesso.js";
import { classificarSituacao, colunasDaReceita, fichaDaConsulta, NOTIF_CNPJ_IRREGULAR } from "../../compartilhado/cnpj.js";
import { validarEmail } from "../../compartilhado/email.js";
import { ErroApi, invalido, naoEncontrado, semPermissao } from "../../compartilhado/http.js";
import { autenticar, autenticarPlataforma } from "../auth.js";
import { cnpjDoCorpo, consultar, consultarOuNulo } from "../cnpj.js";
import { comConta, semConta } from "../db.js";
import { exigirPerm, tem } from "../permissoes.js";
import { texto, uuid } from "../util.js";

// Na memória deste processo, como os demais limites (compartilhado/acesso.js › criarLimitador).
const LIMITE_CONSULTA = criarLimitador({ limite: 30, janelaMs: 15 * 60_000 });
const LIMITE_ATUALIZAR = criarLimitador({ limite: 5, janelaMs: 60 * 60_000 });

export function zerarLimitesCnpj() {
    LIMITE_CONSULTA.limpar();
    LIMITE_ATUALIZAR.limpar();
}

function consumir(limitador, chave) {
    const r = limitador.consumir(chave);
    if (!r.ok)
        throw new ErroApi(429, "limite_tentativas", "Muitas consultas. Espere alguns minutos e tente de novo.", undefined, { "Retry-After": String(r.esperaSeg) });
}

const papelDe = (c) => c.usuario?.papel ?? null;

function exigirDono(c) {
    if (!podeGerirClientes(papelDe(c), c.sistema))
        throw semPermissao("Só o Operador da empresa faz isso.");
}

// ---------------------------------------------------------------- campos digitados

/** Telefone opcional do corpo, ou null. */
export function telefoneDoCorpo(corpo, campo) {
    const t = corpo[campo] === null ? null : texto(corpo, campo, { max: 40 }) ?? null;
    if (t && !/^[\d\s()+-]{8,40}$/.test(t))
        throw invalido(campo, "Telefone inválido. Use só números, espaços, parênteses e hífen.");
    return t;
}

/** Contato do responsável (opcional). Devolve só os campos enviados; null apaga. */
export function responsavelDoCorpo(corpo) {
    const r = {};
    if (corpo.responsavel_nome !== undefined)
        r.responsavel_nome = corpo.responsavel_nome === null ? null : texto(corpo, "responsavel_nome", { max: 200 }) ?? null;
    if (corpo.responsavel_email !== undefined) {
        if (corpo.responsavel_email === null || corpo.responsavel_email === "")
            r.responsavel_email = null;
        else {
            const e = validarEmail(corpo.responsavel_email);
            if (!e.ok)
                throw invalido("responsavel_email", e.motivo);
            r.responsavel_email = e.email;
        }
    }
    if (corpo.responsavel_telefone !== undefined)
        r.responsavel_telefone = telefoneDoCorpo(corpo, "responsavel_telefone");
    return r;
}

// ---------------------------------------------------------------- consulta do resumo

/** Quem consulta: gestor do produto ou equipe com clientes.editar. Devolve a chave do limite. */
async function chaveDaConsulta(req) {
    const cabecalho = req.headers.get("authorization") ?? "";
    let op = null;
    try {
        op = await autenticarPlataforma(req);
    }
    catch {
        op = null; // não é sessão da plataforma: tenta a da empresa
    }
    if (op)
        return `plataforma:${op.id}`;
    if (!cabecalho)
        throw new ErroApi(401, "nao_autenticado", "Token ausente.");
    const c = await autenticar(req);
    exigirPerm(c, "clientes.editar");
    return `conta:${c.contaId}`;
}

/** POST /cnpj/consultar { cnpj } — dados da Receita para os formulários (painel e Clientes), antes de salvar. */
export async function consultarFicha(corpo, req) {
    consumir(LIMITE_CONSULTA, await chaveDaConsulta(req));
    const cnpj = cnpjDoCorpo(corpo);
    const r = await consultar(cnpj);
    return fichaDaConsulta(r.dados);
}

// ---------------------------------------------------------------- notificações e bloqueio

/** Avisa o Dono ativo da conta da transação (tickets.notificacoes). Aviso igual ainda não lido não se repete. */
export async function notificarDono(tx, contaId, tipo, empresaId) {
    await tx `
    insert into tickets.notificacoes (conta_id, usuario_id, tipo, empresa_cliente_id)
    select u.conta_id, u.id, ${tipo}, ${empresaId}
    from tickets.usuarios u join tickets.papeis p on p.id = u.papel_id
    where u.conta_id = ${contaId} and u.ativo and u.perfil <> 'cliente' and p.nome = 'Dono'
      and not exists (select 1 from tickets.notificacoes n
        where n.usuario_id = u.id and n.tipo = ${tipo} and n.empresa_cliente_id = ${empresaId} and not n.lida)`;
}

export async function bloqueioLigado(tx) {
    const [cfg] = await tx `select bloquear_cnpj_irregular from tickets.configuracoes_conta`;
    return cfg?.bloquear_cnpj_irregular === true;
}

export function exigirRegular(dados, bloquear) {
    if (bloquear && classificarSituacao(dados?.situacao_cadastral) === "irregular")
        throw new ErroApi(409, "cnpj_irregular", `A Receita mostra este CNPJ como ${String(dados.situacao_cadastral).toLowerCase()}. A sua empresa bloqueia CNPJ irregular.`, "cnpj");
}

/** Grava os campos da Receita numa empresa cliente ou na conta (mesmas colunas). */
export async function gravarReceita(tx, tabela, id, dados) {
    const col = colunasDaReceita(dados);
    const valores = {
        ...col,
        cnae_principal: col.cnae_principal ? tx.json(col.cnae_principal) : null,
        endereco: col.endereco ? tx.json(col.endereco) : null,
        dados_receita_em: new Date(),
    };
    if (tabela === "contas")
        await tx `update tickets.contas set ${tx(valores)} where id = ${id}`;
    else
        await tx `update tickets.empresas_clientes set ${tx(valores)} where id = ${id}`;
}

const conflitoCnpj = () => new ErroApi(409, "cnpj_ja_cadastrado", "Já existe uma empresa cliente com este CNPJ nesta conta.", "cnpj");

/** Converte a violação do índice de CNPJ único por conta em cnpj_ja_cadastrado. */
export function traduzirConflitoCnpj(e) {
    if (e?.code === "23505" && e?.constraint_name === "empresas_clientes_cnpj_unico")
        return conflitoCnpj();
    return e;
}

// ---------------------------------------------------------------- saída das fichas

export const CAMPOS_FICHA = `cnpj, razao_social, nome_fantasia, situacao_cadastral, situacao_em, cnae_principal, porte, capital_social,
  natureza_juridica, endereco, telefone_receita, email_receita, dados_receita_em, responsavel_nome, responsavel_email, responsavel_telefone`;

export function saidaFicha(l) {
    return {
        ...l,
        capital_social: l.capital_social === null || l.capital_social === undefined ? null : Number(l.capital_social),
        // Coluna date: o postgres.js devolve meia-noite UTC; a tela em São Paulo mostraria o dia anterior.
        situacao_em: l.situacao_em instanceof Date ? l.situacao_em.toISOString().slice(0, 10) : l.situacao_em ?? null,
        situacao: classificarSituacao(l.situacao_cadastral),
    };
}

// ---------------------------------------------------------------- empresa cliente

// Ficha da empresa cliente: dados da Receita, contato do cliente e o colaborador responsável (Meus documentos).
const SELECT_EMPRESA = `select e.id, e.id_externo, e.nome, e.ativa, e.cnpj_origem, ${CAMPOS_FICHA.replace(/(^|,\s*)(\w)/g, "$1e.$2")},
  e.colaborador_responsavel_id, u.nome as colaborador_responsavel_nome
  from tickets.empresas_clientes e left join tickets.usuarios u on u.id = e.colaborador_responsavel_id
  where e.id = $1`;

/**
 * colaborador_responsavel_id do corpo: null tira; senão precisa ser usuário de equipe ativo da conta.
 * Definir o responsável dá acesso aos documentos da empresa: editarEmpresa exige clientes.editar E
 * documentos.gerenciar (ou o Dono), para ninguém se nomear responsável só com clientes.editar.
 */
async function colaboradorDoCorpo(tx, corpo) {
    if (corpo.colaborador_responsavel_id === undefined)
        return undefined;
    const id = uuid(corpo, "colaborador_responsavel_id");
    if (id === null)
        return null;
    const [u] = await tx `select id from tickets.usuarios where id = ${id} and perfil <> 'cliente' and ativo`;
    if (!u)
        throw invalido("colaborador_responsavel_id", "Escolha alguém ativo da equipe para ser o colaborador responsável.");
    return id;
}

/** GET /empresas-clientes/:id — ficha com os dados da Receita (Clientes › empresa). */
export async function fichaEmpresa(c, id) {
    exigirPerm(c, "clientes.ver");
    return await comConta(c.contaId, async (tx) => {
        const [e] = await tx.unsafe(SELECT_EMPRESA, [id]);
        if (!e)
            throw naoEncontrado("Empresa cliente não encontrada.");
        return saidaFicha(e);
    });
}

/**
 * PATCH /empresas-clientes/:id { nome?, cnpj?, responsavel_*, colaborador_responsavel_id? } (permissão clientes.editar;
 * colaborador_responsavel_id também exige documentos.gerenciar ou o Dono).
 */
export async function editarEmpresa(c, id, corpo) {
    exigirPerm(c, "clientes.editar");
    const alteracoes = { ...responsavelDoCorpo(corpo) };
    const nome = texto(corpo, "nome", { min: 2, max: 300 });
    if (nome !== undefined)
        alteracoes.nome = nome;
    const cnpj = cnpjDoCorpo(corpo, "cnpj", false);
    if (corpo.colaborador_responsavel_id !== undefined) {
        if (!c.sistema && papelDe(c) !== PAPEL_DONO && !tem(c, "documentos.gerenciar"))
            throw semPermissao("Definir o colaborador responsável exige a permissão de gerenciar documentos.");
        uuid(corpo, "colaborador_responsavel_id"); // formato (400) antes de consultar a Receita
    }
    // Consulta antes da transação (a rede não segura a transação aberta).
    const receita = cnpj ? await consultarOuNulo(cnpj) : null;
    if (!Object.keys(alteracoes).length && !cnpj && corpo.colaborador_responsavel_id === undefined)
        throw invalido("corpo", "Nada para alterar.");
    return await comConta(c.contaId, async (tx) => {
        const [e] = await tx `select id, cnpj from tickets.empresas_clientes where id = ${id} for update`;
        if (!e)
            throw naoEncontrado("Empresa cliente não encontrada.");
        const colaborador = await colaboradorDoCorpo(tx, corpo);
        if (colaborador !== undefined)
            alteracoes.colaborador_responsavel_id = colaborador;
        if (cnpj && cnpj !== e.cnpj) {
            exigirRegular(receita?.dados, await bloqueioLigado(tx));
            alteracoes.cnpj = cnpj;
            alteracoes.cnpj_origem = "administrador";
            alteracoes.dados_receita_em = null;
        }
        try {
            if (Object.keys(alteracoes).length)
                await tx `update tickets.empresas_clientes set ${tx(alteracoes)} where id = ${id}`;
        }
        catch (err) {
            throw traduzirConflitoCnpj(err);
        }
        if (cnpj && cnpj !== e.cnpj && receita)
            await gravarReceita(tx, "empresas_clientes", id, receita.dados);
        const [f] = await tx.unsafe(SELECT_EMPRESA, [id]);
        return saidaFicha(f);
    });
}

/** POST /empresas-clientes/:id/cnpj/atualizar — "Atualizar da Receita" (só o Dono, 5 por hora por conta). */
export async function atualizarEmpresa(c, id) {
    exigirDono(c);
    const [e] = await comConta(c.contaId, (tx) => tx `select cnpj from tickets.empresas_clientes where id = ${id}`);
    if (!e)
        throw naoEncontrado("Empresa cliente não encontrada.");
    if (!e.cnpj)
        throw invalido("cnpj", "Esta empresa cliente ainda não tem CNPJ. Informe o CNPJ primeiro.");
    consumir(LIMITE_ATUALIZAR, `atualizar:${c.contaId}`);
    const r = await consultar(e.cnpj, { forcar: true });
    return await comConta(c.contaId, async (tx) => {
        await gravarReceita(tx, "empresas_clientes", id, r.dados);
        const [f] = await tx.unsafe(SELECT_EMPRESA, [id]);
        return saidaFicha(f);
    });
}

// ---------------------------------------------------------------- conta assinante

async function lerConta(tx) {
    const [conta] = await tx.unsafe(`select id, nome, nicho, ${CAMPOS_FICHA} from tickets.contas`);
    return saidaFicha(conta);
}

/** GET /conta — ficha da conta assinante (Admin › Conta). */
export async function fichaConta(c) {
    exigirDono(c);
    return await comConta(c.contaId, lerConta);
}

/** PATCH /conta { nome?, nicho?, responsavel_*, cnpj? } — só o Dono. */
export async function editarConta(c, corpo) {
    exigirDono(c);
    const alteracoes = { ...responsavelDoCorpo(corpo) };
    const nome = texto(corpo, "nome", { min: 2, max: 120 });
    if (nome !== undefined)
        alteracoes.nome = nome;
    if (corpo.nicho !== undefined)
        alteracoes.nicho = corpo.nicho === null ? null : texto(corpo, "nicho", { max: 200 }) ?? null;
    const cnpj = cnpjDoCorpo(corpo, "cnpj", false);
    if (cnpj && !c.sistema && papelDe(c) !== PAPEL_DONO)
        throw semPermissao("Só o Operador informa ou troca o CNPJ da empresa.");
    const receita = cnpj ? await consultarOuNulo(cnpj) : null;
    if (!Object.keys(alteracoes).length && !cnpj)
        throw invalido("corpo", "Nada para alterar.");
    return await comConta(c.contaId, async (tx) => {
        const [atual] = await tx `select cnpj from tickets.contas for update`;
        if (cnpj && cnpj !== atual.cnpj) {
            alteracoes.cnpj = cnpj;
            alteracoes.dados_receita_em = null;
        }
        if (Object.keys(alteracoes).length)
            await tx `update tickets.contas set ${tx(alteracoes)} where id = ${c.contaId}`;
        if (cnpj && cnpj !== atual.cnpj && receita) {
            await gravarReceita(tx, "contas", c.contaId, receita.dados);
            if (corpo.nicho === undefined && receita.dados.cnae_principal?.descricao)
                await tx `update tickets.contas set nicho = coalesce(nicho, ${receita.dados.cnae_principal.descricao}) where id = ${c.contaId}`;
        }
        return await lerConta(tx);
    });
}

/** POST /conta/cnpj/atualizar — "Atualizar da Receita" da conta (5 por hora por conta). */
export async function atualizarConta(c) {
    exigirDono(c);
    const [conta] = await comConta(c.contaId, (tx) => tx `select cnpj from tickets.contas`);
    if (!conta?.cnpj)
        throw invalido("cnpj", "A empresa ainda não tem CNPJ. O Operador informa o CNPJ primeiro.");
    consumir(LIMITE_ATUALIZAR, `atualizar:${c.contaId}`);
    const r = await consultar(conta.cnpj, { forcar: true });
    return await comConta(c.contaId, async (tx) => {
        await gravarReceita(tx, "contas", c.contaId, r.dados);
        return await lerConta(tx);
    });
}

// ---------------------------------------------------------------- rotina de preenchimento

/**
 * Completa os dados da Receita das contas e empresas clientes ativas com CNPJ e sem dados.
 * Etapa 1: só o provedor principal; para no primeiro "fora do ar" (tenta de novo na próxima rodada).
 */
export async function preencherPendentes(limite = 50) {
    const pendentes = await semConta((tx) => tx `select * from tickets.cnpj_pendentes(${limite})`);
    let preenchidos = 0;
    let falhas = 0;
    for (const p of pendentes) {
        let r;
        try {
            r = await consultar(p.cnpj, { forcar: true });
        }
        catch (e) {
            falhas++;
            if (e instanceof ErroApi && e.codigo === "servico_cnpj")
                break;
            continue; // CNPJ que não existe na Receita: fica sem dados (o administrador corrige).
        }
        const aplicado = await semConta(async (tx) => {
            const [x] = await tx `select tickets.cnpj_aplicar(${p.tipo}, ${p.id}, ${p.cnpj}, ${tx.json(r.dados)}) as ok`;
            return x.ok;
        });
        if (!aplicado)
            continue;
        preenchidos++;
        // CNPJ informado pelo cliente final que a Receita mostra como irregular: avisa a empresa.
        if (p.tipo === "empresa" && p.cnpj_origem === "cliente" && classificarSituacao(r.dados.situacao_cadastral) === "irregular")
            await comConta(p.conta_id, (tx) => notificarDono(tx, p.conta_id, NOTIF_CNPJ_IRREGULAR, p.id));
    }
    return { pendentes: pendentes.length, preenchidos, falhas };
}

/** POST /interno/cnpj/revalidar — rotina de preenchimento (cabeçalho X-Tickets-Cron = TICKETS_CRON_SEGREDO). */
export async function revalidarInterno(req) {
    const segredo = process.env.TICKETS_CRON_SEGREDO ?? "";
    const recebido = req.headers.get("x-tickets-cron") ?? "";
    const a = Buffer.from(recebido);
    const b = Buffer.from(segredo);
    if (segredo.length < 32 || a.length !== b.length || !timingSafeEqual(a, b))
        throw new ErroApi(401, "nao_autenticado", "Rota interna.");
    return await preencherPendentes(50);
}
