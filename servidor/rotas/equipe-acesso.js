// Login autônomo, lado da empresa: convites de equipe, desvincular, transferir o papel de Dono,
// cadastro de empresa cliente e convite do cliente final por e-mail (decisão 0018: o código de
// cliente saiu). Regras de hierarquia em compartilhado/acesso.js.
import {
    DIAS_CONVITE, expiraEm, gerarTokenConvite, linkConvite, MSG_DONO_PROTEGIDO, MSG_EQUIPE_EM_OUTRA_EMPRESA,
    PAPEL_COLABORADOR, PAPEL_DONO, papeisConvidaveis, perfilDoPapel, podeConvidar, podeDesvincular, podeGerirClientes, rotuloPapel,
} from "../../compartilhado/acesso.js";
import { conviteCliente, conviteColaborador } from "../../compartilhado/emailConvite.js";
import { ErroApi, invalido, naoEncontrado, semPermissao } from "../../compartilhado/http.js";
import { sha256Hex } from "../auth.js";
import { comConta } from "../db.js";
import { exigirDominioDeEmail } from "../dominioEmail.js";
import { exigirPerm } from "../permissoes.js";
import { mandarBoasVindas } from "../pmDaEmpresa.js";
import { devolverContatos, tirarDaEquipe } from "../redistribuir.js";
import { urlTelas } from "../supabaseAuth.js";
import { email as emailValido, texto, uuid } from "../util.js";
import { enviarAgora } from "./emails.js";
import { cnpjDoCorpo, consultarOuNulo } from "../cnpj.js";
import { classificarSituacao } from "../../compartilhado/cnpj.js";
import { cargosDoCorpo } from "./cargos.js";
import { bloqueioLigado, exigirRegular, gravarReceita, responsavelDoCorpo, traduzirConflitoCnpj } from "./cnpj.js";

const papelDe = (c) => c.usuario?.papel ?? null;

function exigirGestaoDeClientes(c) {
    if (!podeGerirClientes(papelDe(c), c.sistema))
        throw semPermissao("Só o Operador da empresa convida clientes.");
}

// ---------------------------------------------------------------- convites

/** GET /equipe/convites — convites da conta e os papéis que quem pede pode convidar. */
export async function listarConvites(c) {
    exigirPerm(c, "admin.equipe");
    return await comConta(c.contaId, async (tx) => {
        const dados = await tx `
      select v.id, v.email, v.nome, p.nome as papel, v.expira_em, v.aceito_em, v.revogado_em, v.criado_em, v.email_devolvido_em, v.email_devolvido_motivo, u.nome as convidado_por,
             coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'nome', g.nome) order by g.ordem)
               from tickets.convite_cargos cv join tickets.cargos g on g.id = cv.cargo_id where cv.convite_id = v.id), '[]'::jsonb) as cargos,
             case when v.aceito_em is not null then 'aceito' when v.revogado_em is not null then 'revogado'
                  when v.expira_em <= now() then 'vencido' else 'pendente' end as situacao
      from tickets.convites_equipe v
      join tickets.papeis p on p.id = v.papel_id
      left join tickets.usuarios u on u.id = v.convidado_por_id
      order by v.criado_em desc limit 200`;
        const papeis = await tx `select id, nome from tickets.papeis order by sistema desc, nome`;
        return {
            dados: dados.map((d) => ({ ...d, papel_rotulo: rotuloPapel(d.papel) })),
            papeis_convidaveis: papeisConvidaveis(papelDe(c), papeis, c.sistema).map((p) => ({ id: p.id, nome: p.nome, rotulo: rotuloPapel(p.nome) })),
        };
    });
}

/**
 * POST /equipe/convites { email, cargo_ids, nome? } — e-mail com link de 7 dias, sempre para Colaborador.
 * Pelo menos um cargo. `papel_id` é opcional (quem já integrava manda): só vale o do Colaborador.
 */
export async function criarConvite(c, corpo) {
    exigirPerm(c, "admin.equipe");
    const email = emailValido(corpo.email);
    await exigirDominioDeEmail(email);
    const nome = texto(corpo, "nome", { max: 200 }) ?? null;
    const papelId = uuid(corpo, "papel_id");
    const token = gerarTokenConvite(crypto.getRandomValues(new Uint8Array(32)));
    const hash = await sha256Hex(token);

    const r = await comConta(c.contaId, async (tx) => {
        const [p] = await tx `select id, nome from tickets.papeis where ${papelId ? tx `id = ${papelId}` : tx `nome = ${PAPEL_COLABORADOR}`}`;
        if (!p)
            throw invalido("papel_id", "Papel não encontrado.");
        if (!podeConvidar(papelDe(c), p.nome, c.sistema)) {
            throw semPermissao(p.nome === PAPEL_DONO
                ? "O papel de Operador não é convidado: ele muda só por transferência."
                : `Seu papel não pode convidar para ${rotuloPapel(p.nome)}.`);
        }
        const cargos = await cargosDoCorpo(tx, corpo);
        const [ja] = await tx `select 1 from tickets.usuarios where lower(email) = ${email} and perfil <> 'cliente' and ativo`;
        if (ja)
            throw new ErroApi(409, "conflito", "Esta pessoa já faz parte da equipe.");
        const [outra] = await tx `select tickets.equipe_em_outra_conta(${email}, null, ${c.contaId}) as sim`;
        if (outra.sim)
            throw new ErroApi(409, "equipe_em_outra_empresa", MSG_EQUIPE_EM_OUTRA_EMPRESA);
        // Convite de cliente sem empresa e convite de equipe pendentes batem no mesmo índice único. O vencido sai; o que vale, não.
        const [doCliente] = await tx `
      select 1 from tickets.convites_equipe
      where email = ${email} and papel_id is null and empresa_cliente_id is null and aceito_em is null and revogado_em is null and expira_em > now()`;
        if (doCliente)
            throw new ErroApi(409, "conflito", "Este e-mail tem um convite de cliente pendente. Revogue esse convite antes.");
        await tx `
      update tickets.convites_equipe set revogado_em = now()
      where email = ${email} and empresa_cliente_id is null and aceito_em is null and revogado_em is null`;
        const [v] = await tx `
      insert into tickets.convites_equipe (conta_id, email, nome, papel_id, token_hash, convidado_por_id, expira_em)
      values (${c.contaId}, ${email}, ${nome}, ${p.id}, ${hash}, ${c.usuario?.id ?? null}, ${expiraEm(new Date(), DIAS_CONVITE)})
      returning id, email, nome, expira_em, criado_em`;
        await tx `
      insert into tickets.convite_cargos (conta_id, convite_id, cargo_id)
      select ${c.contaId}, ${v.id}, x from unnest(${cargos.map((x) => x.id)}::uuid[]) x`;
        const [conta] = await tx `select nome from tickets.contas`;
        return { convite: { ...v, cargos, papel: p.nome, papel_rotulo: rotuloPapel(p.nome), situacao: "pendente" }, conta: conta.nome };
    });

    const link = linkConvite(urlTelas(), token);
    const emailEnviado = await enviarAgora({
        para: email,
        convite_id: r.convite.id,
        remetente_nome: r.conta,
        ...conviteColaborador({
            nome, empresa: r.conta, cargos: r.convite.cargos.map((x) => x.nome), quem: c.usuario?.nome ?? r.conta,
            link, dias: DIAS_CONVITE, expiraEm: r.convite.expira_em,
        }),
    });
    // O link volta na resposta para quem convidou poder mandar por outro canal (ex.: e-mail desligado).
    return { status: 201, corpo: { ...r.convite, link, email_enviado: emailEnviado } };
}

/** DELETE /equipe/convites/:id — revoga um convite pendente. */
export async function revogarConvite(c, id) {
    exigirPerm(c, "admin.equipe");
    return await comConta(c.contaId, async (tx) => {
        const [v] = await tx `
      select v.id, p.nome as papel from tickets.convites_equipe v join tickets.papeis p on p.id = v.papel_id
      where v.id = ${id} and v.aceito_em is null and v.revogado_em is null`;
        if (!v)
            throw naoEncontrado("Convite não encontrado ou já encerrado.");
        if (!podeConvidar(papelDe(c), v.papel, c.sistema))
            throw semPermissao(`Seu papel não pode mexer em convites para ${rotuloPapel(v.papel)}.`);
        await tx `update tickets.convites_equipe set revogado_em = now() where id = ${id}`;
        return { status: 204, corpo: null };
    });
}

// ---------------------------------------------------------------- desvincular e transferir

/**
 * POST /equipe/:id/desvincular — desativa o vínculo de equipe. A pessoa fica livre para entrar
 * na equipe de outra empresa. Só o Dono, só para quem está abaixo; o Dono é protegido.
 * O que estava aberto com ela é devolvido: `chamados_devolvidos` e `empresas_sem_pm` contam o que pede atenção.
 */
export async function desvincular(c, id) {
    exigirPerm(c, "admin.equipe");
    const { mensagens, ...corpo } = await comConta(c.contaId, async (tx) => {
        const [alvo] = await tx `
      select u.id, u.nome, u.ativo, p.nome as papel from tickets.usuarios u left join tickets.papeis p on p.id = u.papel_id
      where u.id = ${id} and u.perfil <> 'cliente'`;
        if (!alvo)
            throw naoEncontrado("Pessoa da equipe não encontrada.");
        if (alvo.papel === PAPEL_DONO)
            throw new ErroApi(409, "dono_protegido", MSG_DONO_PROTEGIDO);
        if (alvo.id === c.usuario?.id)
            throw new ErroApi(409, "conflito", "Você não pode desvincular a si mesmo.");
        if (!podeDesvincular(papelDe(c), alvo.papel, { sistema: c.sistema }))
            throw semPermissao(`Seu papel não pode desvincular ${rotuloPapel(alvo.papel)}.`);
        if (!alvo.ativo)
            return { id, ativo: false, chamados_devolvidos: 0, empresas_sem_pm: [], mensagens: [] };
        const r = await tirarDaEquipe(tx, c, id, async () => {
            await tx `update tickets.pausas set fim = now() where usuario_id = ${id} and fim is null`;
            await tx `update tickets.usuarios set ativo = false, status_atendimento = 'offline', pausa_motivo = null where id = ${id}`;
        });
        return { id, ativo: false, chamados_devolvidos: r.chamados, empresas_sem_pm: r.semPm, mensagens: r.mensagens };
    });
    await mandarBoasVindas(mensagens);
    return corpo;
}

/** POST /equipe/transferir-dono { usuario_id } — o Dono passa o papel; ele vira Colaborador, com os cargos que já tem. */
export async function transferirDono(c, corpo) {
    if (!c.sistema && papelDe(c) !== PAPEL_DONO)
        throw semPermissao("Só o Operador pode transferir o papel de Operador.");
    const usuarioId = uuid(corpo, "usuario_id", true);
    if (usuarioId === c.usuario?.id)
        throw new ErroApi(409, "conflito", "Você já é o Operador.");
    return await comConta(c.contaId, async (tx) => {
        // "for update" enfileira transferências simultâneas (ex.: clique duplo): sem isso, a conta podia ficar com dois Donos.
        const papeis = await tx `select id, nome from tickets.papeis where nome in (${PAPEL_DONO}, ${PAPEL_COLABORADOR}) for update`;
        const dono = papeis.find((p) => p.nome === PAPEL_DONO);
        const colaborador = papeis.find((p) => p.nome === PAPEL_COLABORADOR);
        if (!dono || !colaborador)
            throw new ErroApi(409, "configuracao_incompleta", "A conta não tem os papéis Dono (Operador) e Atendente (Colaborador).");
        const [alvo] = await tx `select id, nome from tickets.usuarios where id = ${usuarioId} and perfil <> 'cliente' and ativo`;
        if (!alvo)
            throw naoEncontrado("Escolha alguém ativo da equipe.");
        const antigos = await tx `
      update tickets.usuarios set papel_id = ${colaborador.id}, perfil = ${perfilDoPapel(PAPEL_COLABORADOR)}
      where papel_id = ${dono.id} and id <> ${alvo.id} returning id`;
        await tx `update tickets.usuarios set papel_id = ${dono.id}, perfil = ${perfilDoPapel(PAPEL_DONO)} where id = ${alvo.id}`;
        // Sem um cargo de contatos, quem deixou de ser o Operador não responde mais: os contatos dele vão para a PM do cliente.
        for (const { id } of antigos) {
            const [{ responde }] = await tx `select tickets.responde_contatos(${id}) as responde`;
            if (!responde)
                await devolverContatos(tx, c.contaId, id);
        }
        return { dono: { id: alvo.id, nome: alvo.nome } };
    });
}

// ---------------------------------------------------------------- empresa cliente

/**
 * POST /empresas-clientes/nova { cnpj, responsavel_email, nome?, responsavel_nome?, responsavel_telefone? } — cadastra uma empresa cliente (sem plataforma de origem).
 * O CNPJ é obrigatório: a Receita preenche a razão social, que vira o nome (editável). Com a Receita fora
 * do ar, o nome digitado é obrigatório e a rotina de preenchimento completa os dados depois.
 */
export async function criarEmpresaCliente(c, corpo) {
    exigirPerm(c, "clientes.editar");
    const cnpj = cnpjDoCorpo(corpo);
    const nomeDigitado = texto(corpo, "nome", { min: 2, max: 300 });
    const responsavel = responsavelDoCorpo(corpo);
    if (!responsavel.responsavel_email)
        throw invalido("responsavel_email", "Informe o e-mail do contato do cliente.");
    const receita = await consultarOuNulo(cnpj);
    const nome = nomeDigitado ?? receita?.dados.razao_social ?? receita?.dados.nome_fantasia;
    if (!nome)
        throw new ErroApi(502, "servico_cnpj", "Não conseguimos consultar a Receita agora. Informe o nome de usuário para cadastrar assim mesmo.", "nome");
    return await comConta(c.contaId, async (tx) => {
        exigirRegular(receita?.dados, await bloqueioLigado(tx));
        let e;
        try {
            [e] = await tx `
      insert into tickets.empresas_clientes (conta_id, id_externo, nome, cnpj, cnpj_origem, responsavel_nome, responsavel_email, responsavel_telefone)
      values (${c.contaId}, ${`local:${crypto.randomUUID()}`}, ${nome.slice(0, 300)}, ${cnpj}, 'administrador',
              ${responsavel.responsavel_nome ?? null}, ${responsavel.responsavel_email ?? null}, ${responsavel.responsavel_telefone ?? null})
      returning id, nome, ativa, cnpj`;
        }
        catch (err) {
            throw traduzirConflitoCnpj(err);
        }
        if (receita)
            await gravarReceita(tx, "empresas_clientes", e.id, receita.dados);
        return { status: 201, corpo: { ...e, situacao: classificarSituacao(receita?.dados.situacao_cadastral), dados_receita: !!receita } };
    });
}


// ---------------------------------------------------------------- convite do cliente final

const SITUACAO_CONVITE = `case when v.aceito_em is not null then 'aceito' when v.revogado_em is not null then 'revogado'
                  when v.expira_em <= now() then 'vencido' else 'pendente' end`;

/**
 * GET /convites-clientes — empresas clientes (com quantos clientes têm acesso) e os convites de
 * clientes. Tela Clientes › Acessos de clientes.
 */
export async function listarAcessosClientes(c) {
    exigirGestaoDeClientes(c);
    return await comConta(c.contaId, async (tx) => {
        const empresas = await tx `
      select e.id, e.nome, e.razao_social, e.ativa, e.cnpj, e.situacao_cadastral,
             (select count(*)::int from tickets.usuarios u where u.empresa_cliente_id = e.id and u.perfil = 'cliente' and u.ativo) as clientes
      from tickets.empresas_clientes e order by e.ativa desc, e.nome`;
        const convites = await tx.unsafe(`
      select v.id, v.email, v.nome, v.empresa_cliente_id, e.nome as empresa, v.expira_em, v.aceito_em, v.revogado_em,
             v.criado_em, v.email_devolvido_em, v.email_devolvido_motivo, u.nome as convidado_por, ${SITUACAO_CONVITE} as situacao
      from tickets.convites_equipe v
      left join tickets.empresas_clientes e on e.id = v.empresa_cliente_id
      left join tickets.usuarios u on u.id = v.convidado_por_id
      where v.papel_id is null
      order by v.criado_em desc limit 300`);
        return {
            empresas: empresas.map((e) => ({ ...e, situacao: classificarSituacao(e.situacao_cadastral) })),
            convites,
        };
    });
}

/** Empresa cliente que pode receber convite: existe, está ativa, regular (se a conta bloqueia) e a pessoa ainda não tem acesso. */
async function empresaParaConvite(tx, empresaId, email) {
    const [e] = await tx `select id, nome, ativa, situacao_cadastral from tickets.empresas_clientes where id = ${empresaId}`;
    if (!e)
        throw invalido("empresa_cliente_id", "Empresa cliente não encontrada.");
    if (!e.ativa)
        throw new ErroApi(409, "desativado", "Empresa cliente inativa. Ative-a antes de convidar.");
    // Bloqueio de CNPJ irregular (configuração da conta): não convida para empresa irregular.
    exigirRegular(e, await bloqueioLigado(tx));
    const [ja] = await tx `
      select 1 from tickets.usuarios
      where lower(email) = ${email} and empresa_cliente_id = ${empresaId} and perfil = 'cliente' and ativo`;
    if (ja)
        throw new ErroApi(409, "conflito", "Esta pessoa já tem acesso por esta empresa cliente.");
    return e;
}

/**
 * POST /convites-clientes { email, nome?, empresa_cliente_id? } — e-mail com link de 7 dias.
 * Sem a empresa, o link pede o CNPJ e a empresa cliente nasce no aceite (decisão 0025).
 */
export async function convidarCliente(c, corpo) {
    exigirGestaoDeClientes(c);
    const email = emailValido(corpo.email);
    await exigirDominioDeEmail(email);
    const nome = texto(corpo, "nome", { max: 200 }) ?? null;
    const empresaId = uuid(corpo, "empresa_cliente_id") ?? null;
    const token = gerarTokenConvite(crypto.getRandomValues(new Uint8Array(32)));
    const hash = await sha256Hex(token);

    const r = await comConta(c.contaId, async (tx) => {
        const e = empresaId ? await empresaParaConvite(tx, empresaId, email) : null;
        if (!empresaId) {
            // O convite de equipe também não tem empresa: os dois pendentes bateriam no mesmo índice único.
            const [equipe] = await tx `
      select 1 from tickets.convites_equipe
      where email = ${email} and papel_id is not null and aceito_em is null and revogado_em is null and expira_em > now()`;
            if (equipe)
                throw new ErroApi(409, "conflito", "Este e-mail tem um convite de equipe pendente. Revogue esse convite antes.");
        }
        await tx `
      update tickets.convites_equipe set revogado_em = now()
      where email = ${email} and empresa_cliente_id is not distinct from ${empresaId}::uuid
        and aceito_em is null and revogado_em is null`;
        const [v] = await tx `
      insert into tickets.convites_equipe (conta_id, email, nome, tipo, empresa_cliente_id, token_hash, convidado_por_id, expira_em)
      values (${c.contaId}, ${email}, ${nome}, 'cliente', ${empresaId}, ${hash}, ${c.usuario?.id ?? null}, ${expiraEm(new Date(), DIAS_CONVITE)})
      returning id, email, nome, empresa_cliente_id, expira_em, criado_em`;
        const [conta] = await tx `select nome from tickets.contas`;
        return { convite: { ...v, empresa: e?.nome ?? null, situacao: "pendente" }, conta: conta.nome };
    });

    const link = linkConvite(urlTelas(), token);
    const emailEnviado = await enviarAgora({
        para: email,
        convite_id: r.convite.id,
        remetente_nome: r.conta,
        ...conviteCliente({
            nome, empresa: r.conta, empresaCliente: r.convite.empresa, quem: c.usuario?.nome ?? r.conta,
            link, dias: DIAS_CONVITE, expiraEm: r.convite.expira_em,
        }),
    });
    // O link volta na resposta para quem convidou poder mandar por outro canal (ex.: e-mail desligado).
    return { status: 201, corpo: { ...r.convite, link, email_enviado: emailEnviado } };
}

/** DELETE /convites-clientes/:id — revoga um convite de cliente pendente. */
export async function revogarConviteCliente(c, id) {
    exigirGestaoDeClientes(c);
    return await comConta(c.contaId, async (tx) => {
        const r = await tx `
      update tickets.convites_equipe set revogado_em = now()
      where id = ${id} and papel_id is null and aceito_em is null and revogado_em is null returning id`;
        if (!r.length)
            throw naoEncontrado("Convite não encontrado ou já encerrado.");
        return { status: 204, corpo: null };
    });
}
