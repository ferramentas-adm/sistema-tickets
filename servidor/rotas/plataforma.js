// Painel da plataforma (decisão 0018, cadastro interno): os gestores do produto (Grupo Silva) cadastram as
// empresas assinantes e o Dono de cada uma recebe um convite por e-mail. Não há cadastro público.
// Todas as rotas daqui são "públicas" na lista do index.js e chamam autenticarPlataforma(): a sessão
// do gestor do produto não tem conta, então autenticar() a recusa e ela não abre nenhuma outra rota.
import {
    DIAS_CONVITE, expiraEm, gerarTokenConvite, linkConvite, MSG_EQUIPE_EM_OUTRA_EMPRESA, PAPEL_DONO, slugDaEmpresa,
    validarEmpresaNova,
} from "../../compartilhado/acesso.js";
import { classificarSituacao } from "../../compartilhado/cnpj.js";
import { conviteOperador } from "../../compartilhado/emailConvite.js";
import { ErroApi, invalido, naoEncontrado } from "../../compartilhado/http.js";
import { autenticarPlataforma, emitirSessaoPlataforma, encerrarSessao, sessaoRenovavel, sha256Hex } from "../auth.js";
import { consultar } from "../cnpj.js";
import { semConta } from "../db.js";
import { exigirDominioDeEmail } from "../dominioEmail.js";
import { urlTelas } from "../supabaseAuth.js";
import { email as emailValido, texto } from "../util.js";
import { enviarAgora } from "./emails.js";
import { CAMPOS_FICHA, gravarReceita, responsavelDoCorpo, saidaFicha } from "./cnpj.js";

/** Conta que não existe: equipe_em_outra_conta compara com ela quando a conta ainda não foi criada. */
const NENHUMA_CONTA = "00000000-0000-0000-0000-000000000000";

/** GET /plataforma/sessao — quem está no painel. */
export async function sessao(req) {
    const op = await autenticarPlataforma(req);
    return { gestor: { id: op.id, nome: op.nome, email: op.email } };
}

/** POST /plataforma/renovar — nova sessão de 60 min para o gestor do produto que ainda tem uma válida, até 12 horas depois do login. */
export async function renovar(req) {
    const op = await autenticarPlataforma(req);
    return await emitirSessaoPlataforma(op, sessaoRenovavel(op.sessao));
}

/** POST /plataforma/sair — encerra esta sessão no servidor. */
export async function sair(req) {
    const op = await autenticarPlataforma(req);
    await encerrarSessao(op.id, op.sessao);
    return { ok: true };
}

/** GET /plataforma/contas — empresas assinantes, com o Dono ou o convite pendente dele. */
export async function listarContas(req) {
    const op = await autenticarPlataforma(req);
    const linhas = await semConta((tx) => tx `select * from tickets.plataforma_contas(${op.id})`);
    return {
        dados: linhas.map((l) => ({
            ...l,
            situacao: classificarSituacao(l.situacao_cadastral),
            convite_vencido: l.convite_expira_em ? new Date(l.convite_expira_em).getTime() <= Date.now() : null,
        })),
    };
}

/**
 * GET /plataforma/contas/:id — ficha da empresa assinante: nome de usuário, dados da Receita,
 * contato, Operador (ou convite pendente) e contadores. Só leitura.
 */
export async function fichaConta(req, id) {
    const gestor = await autenticarPlataforma(req);
    return await semConta(async (tx) => {
        const [resumo] = await tx `select * from tickets.plataforma_contas(${gestor.id}) where id = ${id}`;
        if (!resumo)
            throw naoEncontrado("Empresa não encontrada.");
        // A RLS deixa ver só a conta de app.conta_id nesta transação.
        await tx`select set_config('app.conta_id', ${id}, true)`;
        const [conta] = await tx.unsafe(`select id, nome, slug, ativa, criado_em, nicho, ${CAMPOS_FICHA} from tickets.contas`);
        const [{ empresas }] = await tx`select count(*)::int as empresas from tickets.empresas_clientes where ativa`;
        return {
            ...saidaFicha(conta),
            operador: resumo.dono_email ? { nome: resumo.dono_nome, email: resumo.dono_email } : null,
            convite: resumo.convite_email
                ? { email: resumo.convite_email, expira_em: resumo.convite_expira_em, vencido: new Date(resumo.convite_expira_em).getTime() <= Date.now() }
                : null,
            equipe: resumo.equipe,
            clientes: resumo.clientes,
            empresas_clientes: empresas,
        };
    });
}

/** Dados da Receita, ou null quando o provedor está fora do ar ou ainda não conhece o CNPJ (empresa recém-aberta). */
async function receitaOuNula(cnpj) {
    try {
        return await consultar(cnpj);
    }
    catch (e) {
        if (e instanceof ErroApi && (e.codigo === "servico_cnpj" || e.codigo === "cnpj_invalido"))
            return null;
        throw e;
    }
}

/** Grava o convite do Dono na conta da transação (app.conta_id já definido) e devolve o token. */
async function novoConviteDono(tx, contaId, email, nome) {
    const [dono] = await tx `select id from tickets.papeis where nome = ${PAPEL_DONO}`;
    if (!dono)
        throw new ErroApi(409, "configuracao_incompleta", "A conta não tem o papel Dono.");
    await tx `
    update tickets.convites_equipe set revogado_em = now()
    where papel_id = ${dono.id} and aceito_em is null and revogado_em is null`;
    const token = gerarTokenConvite(crypto.getRandomValues(new Uint8Array(32)));
    const [v] = await tx `
    insert into tickets.convites_equipe (conta_id, email, nome, papel_id, token_hash, expira_em)
    values (${contaId}, ${email}, ${nome}, ${dono.id}, ${await sha256Hex(token)}, ${expiraEm(new Date(), DIAS_CONVITE)})
    returning email, nome, expira_em`;
    return { token, convite: v };
}

async function enviarConviteDono(email, nome, empresa, token, expiraEm) {
    const link = linkConvite(urlTelas(), token);
    const enviado = await enviarAgora({
        para: email,
        remetente_nome: "ClivDesk",
        ...conviteOperador({ nome, empresa, link, dias: DIAS_CONVITE, expiraEm }),
    });
    return { link, email_enviado: enviado };
}

/**
 * POST /plataforma/contas { cnpj, nome?, dono_nome, dono_email, nicho?, responsavel_* }
 * Cria a empresa assinante com a configuração padrão e convida o Dono. A Receita preenche a razão
 * social (que vira o nome, se não vier um); fora do ar ou sem o CNPJ ainda, o nome é obrigatório e
 * a rotina de preenchimento completa depois. CNPJ irregular só gera aviso.
 */
export async function criarConta(req, corpo) {
    const op = await autenticarPlataforma(req);
    const v = validarEmpresaNova(corpo);
    if (!v.ok)
        throw invalido(v.erros[0].campo, v.erros[0].mensagem);
    const d = v.dados;
    const responsavel = responsavelDoCorpo(corpo);
    const nicho = texto(corpo, "nicho", { max: 200 }) ?? null;

    const [outra] = await semConta((tx) => tx `select tickets.equipe_em_outra_conta(${d.dono_email}, null, ${NENHUMA_CONTA}) as sim`);
    if (outra?.sim)
        throw new ErroApi(409, "equipe_em_outra_empresa", MSG_EQUIPE_EM_OUTRA_EMPRESA, "dono_email");

    await exigirDominioDeEmail(d.dono_email, "dono_email");
    const receita = await receitaOuNula(d.cnpj);
    const nome = d.nome ?? receita?.dados.razao_social ?? receita?.dados.nome_fantasia;
    if (!nome)
        throw new ErroApi(502, "servico_cnpj", "Não conseguimos os dados da Receita agora. Informe o nome de usuário para cadastrar assim mesmo.", "nome");
    const sufixo = Array.from(crypto.getRandomValues(new Uint8Array(3)), (b) => b.toString(16).padStart(2, "0")).join("");

    // Uma transação só: a conta nunca fica sem o convite do Dono.
    const r = await semConta(async (tx) => {
        let contaId;
        try {
            [{ id: contaId }] = await tx `select tickets.plataforma_criar_conta(${op.id}, ${nome.slice(0, 120)}, ${slugDaEmpresa(nome, sufixo)}, ${d.cnpj}) as id`;
        }
        catch (e) {
            if (e?.code === "P0001" && e?.hint === "cnpj_ja_cadastrado")
                throw new ErroApi(409, "cnpj_ja_cadastrado", "Já existe uma empresa assinante com este CNPJ.", "cnpj");
            throw e;
        }
        await tx `select set_config('app.conta_id', ${contaId}, true)`;
        await tx `update tickets.contas set ${tx({ nicho, ...responsavel })} where id = ${contaId}`;
        if (receita) {
            await gravarReceita(tx, "contas", contaId, receita.dados);
            if (!nicho && receita.dados.cnae_principal?.descricao)
                await tx `update tickets.contas set nicho = ${receita.dados.cnae_principal.descricao} where id = ${contaId}`;
        }
        const convite = await novoConviteDono(tx, contaId, d.dono_email, d.dono_nome);
        return { contaId, ...convite };
    });

    const envio = await enviarConviteDono(d.dono_email, d.dono_nome, nome, r.token, r.convite.expira_em);
    const irregular = receita && classificarSituacao(receita.dados.situacao_cadastral) === "irregular";
    return {
        status: 201,
        corpo: {
            conta: { id: r.contaId, nome, cnpj: d.cnpj, situacao_cadastral: receita?.dados.situacao_cadastral ?? null, dados_receita: !!receita },
            convite: r.convite,
            ...envio,
            aviso: irregular ? `A Receita mostra o CNPJ como ${String(receita.dados.situacao_cadastral).toLowerCase()}.` : null,
        },
    };
}

/**
 * POST /plataforma/contas/:id/convite-dono { email?, nome? } — manda um convite novo ao Dono (o
 * anterior deixa de valer). Sem e-mail, usa o do último convite. Recusa se a conta já tem Dono.
 */
export async function reenviarConviteDono(req, contaId, corpo) {
    await autenticarPlataforma(req);
    const emailNovo = corpo?.email ? emailValido(corpo.email) : null;
    const nomeNovo = texto(corpo ?? {}, "nome", { max: 200 }) ?? null;
    if (emailNovo)
        await exigirDominioDeEmail(emailNovo);
    const r = await semConta(async (tx) => {
        await tx `select set_config('app.conta_id', ${contaId}, true)`;
        const [conta] = await tx `select id, nome from tickets.contas where id = ${contaId}`;
        if (!conta)
            throw naoEncontrado("Empresa não encontrada.");
        const [dono] = await tx `
      select 1 from tickets.usuarios u join tickets.papeis p on p.id = u.papel_id
      where u.ativo and p.nome = ${PAPEL_DONO}`;
        if (dono)
            throw new ErroApi(409, "conflito", "Esta empresa já tem Operador. Ele entra normalmente pelo login.");
        const [ultimo] = await tx `
      select v.email, v.nome from tickets.convites_equipe v join tickets.papeis p on p.id = v.papel_id
      where p.nome = ${PAPEL_DONO} order by v.criado_em desc limit 1`;
        const email = emailNovo ?? ultimo?.email;
        if (!email)
            throw invalido("email", "Informe o e-mail do responsável pela conta.");
        const nome = nomeNovo ?? ultimo?.nome ?? null;
        const [outra] = await tx `select tickets.equipe_em_outra_conta(${email}, null, ${contaId}) as sim`;
        if (outra.sim)
            throw new ErroApi(409, "equipe_em_outra_empresa", MSG_EQUIPE_EM_OUTRA_EMPRESA, "email");
        return { conta, nome, ...(await novoConviteDono(tx, contaId, email, nome)) };
    });
    const envio = await enviarConviteDono(r.convite.email, r.nome, r.conta.nome, r.token, r.convite.expira_em);
    return { status: 201, corpo: { convite: r.convite, ...envio } };
}
