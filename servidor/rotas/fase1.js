// Sistema completo · Fase 1: papéis e permissões, equipe, status e pausas, políticas e
// configurações da conta, avaliações, log de acessos e auditoria.
import { ErroApi, invalido, naoEncontrado, semPermissao } from "../../compartilhado/http.js";
import { permissoesPorPerfil, TODAS_PERMISSOES } from "../../compartilhado/permissoes.js";
import { comConta } from "../db.js";
import { carregarTicket, ehCliente, ehTime, exigir, exigirPerm, tem } from "../permissoes.js";
import { email as emailValido, UUID } from "../util.js";

/** Módulos que já existem no back-end real (as telas mostram só estes fora da demonstração). */
export const MODULOS = ["chamados", "kanban", "papeis", "equipe", "status", "politicas", "conta", "avaliacoes", "auditoria", "chat", "chatbots", "inicio", "relatorios", "artigos", "distribuicao", "acesso", "cargos"];

// Valores padrão das configurações guardadas em JSON (mesmos da demonstração).
export const POLITICAS_PADRAO = {
    "cliente.pode_definir_prioridade": false, "cliente.ver_historico_status": true, "cliente.exigir_categoria": true, "cliente.ver_prazo": true,
    "cliente.membros_veem_chamados_da_empresa": true, "cliente.pode_encerrar": false,
    "avaliacao.chamado_ao_finalizar": true, "avaliacao.chat_ao_finalizar": true, "avaliacao.nps": true, "avaliacao.dias_para_responder": 7,
    "atendente.ve_todas_filas": false, "atendente.pode_transferir_chat": true, "atendente.pode_encerrar_chamado": false,
    "atendente.aprovacao_gestor_para_encerrar": false, "atendente.justificar_prazo_vencido": true, "atendente.email_ao_ser_atribuido": true, "atendente.cronometro": false,
    "email.criar_chamado_de_novos_remetentes": true, "email.apenas_clientes_cadastrados": false, "email.confirmacao_ao_criar": true, "email.reabrir_fechado_com_resposta": false,
    "email.usar_copias": true, "email.ocultar_copias": true, "email.notificar_criacao": true, "email.notificar_resposta": true, "email.notificar_status": true,
    "email.notificar_resolvido": true, "email.notificar_reaberto": true,
    "reabertura.permitida": true, "reabertura.dias": 7,
    "geral.mascarar_senhas": true, "geral.remover_avaliacao_ao_reabrir": true, "geral.atribuicao_automatica": "desativada", "geral.anexo_max_mb": 20,
    // Distribuição automática (editada em Administração › Distribuição; ver api/distribuicao.ts).
    "distribuicao.somente_online": false, "distribuicao.limite_por_atendente": 0, "distribuicao.ao_escalar": true,
    "geral.mensagem_finalizacao": "Chamado finalizado. Obrigado por falar com a gente!",
};
export const CHAT_PADRAO = {
    ativo: true, cor: "#1f5fbf", titulo: "Fale com o suporte", saudacao: "Olá! Como podemos ajudar?", posicao: "direita", chatbot_id: null,
    mensagem_offline: "Nosso time atende de segunda a sexta, das 9h às 18h. Deixe sua mensagem que respondemos assim que possível.",
    horario_inicio: "09:00", horario_fim: "18:00", dias: [1, 2, 3, 4, 5], limite_chats_por_atendente: 3, avaliacao_ao_final: true,
    motivos_pausa: ["Almoço", "Reunião", "Treinamento", "Pausa rápida"],
};
const SEGURANCA_PADRAO = { sessao_minutos: 60, exigir_2fa_admin: false, bloquear_apos_tentativas: 5 };

async function configuracoes(tx, contaId) {
    await tx `insert into tickets.configuracoes_conta (conta_id) values (${contaId}) on conflict (conta_id) do nothing`;
    const [cfg] = await tx `select * from tickets.configuracoes_conta`;
    return cfg;
}

/** Configuração do chat da conta (padrão + gravada). */
export async function configChat(tx, contaId) {
    const cfg = await configuracoes(tx, contaId);
    return { ...CHAT_PADRAO, ...cfg.chat_config };
}

/** Políticas da conta (padrão + gravadas). Usado também pelas regras de chamado. */
export async function politicas(tx, contaId) {
    const cfg = await configuracoes(tx, contaId);
    return { ...POLITICAS_PADRAO, ...cfg.politicas };
}

function filtrarChaves(entrada, permitidas) {
    const saida = {};
    for (const [k, v] of Object.entries(entrada)) {
        if (!(k in permitidas))
            continue;
        const tipo = typeof permitidas[k];
        if (Array.isArray(permitidas[k]) ? !Array.isArray(v) : tipo !== typeof v && permitidas[k] !== null)
            throw invalido(k, `Valor inválido para ${k}.`);
        saida[k] = v;
    }
    return saida;
}

// ---------------------------------------------------------------- status do atendente e pausas

export async function mudarStatus(c, corpo) {
    exigir(!!c.usuario && ehTime(c), "Só para o time.");
    const status = corpo.status;
    if (!["online", "pausa", "offline"].includes(status))
        throw invalido("status", "status precisa ser online, pausa ou offline.");
    const motivo = status === "pausa" ? String(corpo.motivo || "Pausa").slice(0, 60) : null;
    return await comConta(c.contaId, async (tx) => {
        await tx `update tickets.pausas set fim = now() where usuario_id = ${c.usuario.id} and fim is null`;
        if (status === "pausa")
            await tx `insert into tickets.pausas (conta_id, usuario_id, motivo) values (${c.contaId}, ${c.usuario.id}, ${motivo})`;
        await tx `update tickets.usuarios set status_atendimento = ${status}, pausa_motivo = ${motivo} where id = ${c.usuario.id}`;
        return { status, motivo };
    });
}

export async function statusEquipe(c) {
    exigir(ehTime(c), "Só para o time.");
    return await comConta(c.contaId, async (tx) => ({
        dados: await tx `
      select u.id, u.nome, u.status_atendimento as status, u.pausa_motivo as motivo_pausa,
             coalesce((select array_agg(f.nome order by f.nome) from tickets.fila_membros fm join tickets.filas f on f.id = fm.fila_id
                       where fm.usuario_id = u.id and fm.ativo), '{}') as filas,
             (select count(*)::int from tickets.chats ch where ch.atendente_id = u.id and ch.status = 'em_atendimento') as chats_ativos,
             (select count(*)::int from tickets.tickets t where t.responsavel_id = u.id and t.status in ('novo', 'em_atendimento', 'aguardando_cliente')) as chamados_abertos
      from tickets.usuarios u where u.perfil <> 'cliente' and u.ativo order by u.nome`,
        fila_espera: (await tx `select count(*)::int as n from tickets.chats where status = 'espera'`)[0].n,
    }));
}

/**
 * Atividade de um atendente para o supervisor: chamados em aberto (com o último envio ao cliente),
 * tratativas enviadas, conversas do chat e resumo. Supervisão vê qualquer um; o atendente, só a própria.
 */
export async function atividadeAtendente(c, id) {
    exigir(ehTime(c), "Só para o time.");
    exigir(tem(c, "chamados.ver_todos") || tem(c, "chat.supervisionar") || c.usuario?.id === id, "Seu papel não pode ver a atividade de outros atendentes.");
    return await comConta(c.contaId, async (tx) => {
        const [u] = await tx `
      select u.id, u.nome, u.email, u.status_atendimento as status, p.nome as papel
      from tickets.usuarios u left join tickets.papeis p on p.id = u.papel_id
      where u.id = ${id} and u.perfil <> 'cliente'`;
        if (!u)
            throw naoEncontrado("Atendente não encontrado.");
        const [resumo] = await tx `
      select
        (select count(*)::int from tickets.tickets where responsavel_id = ${id} and status in ('novo', 'em_atendimento', 'aguardando_cliente')) as abertos,
        (select count(*)::int from tickets.tickets where responsavel_id = ${id} and status = 'aguardando_cliente') as aguardando_cliente,
        (select count(*)::int from tickets.tickets where responsavel_id = ${id} and status in ('novo', 'em_atendimento', 'aguardando_cliente') and sla_vencido) as vencidos,
        (select count(*)::int from tickets.tickets where responsavel_id = ${id} and resolvido_em >= now() - interval '30 days') as resolvidos_30d,
        (select round((avg(extract(epoch from resolvido_em - criado_em)) / 3600)::numeric, 1)::float
           from tickets.tickets where responsavel_id = ${id} and resolvido_em >= now() - interval '30 days') as tmr_horas,
        (select round(avg(nota)::numeric, 1)::float from tickets.avaliacoes where atendente_id = ${id} and criado_em >= now() - interval '30 days') as nota_media,
        (select count(*)::int from tickets.chats where atendente_id = ${id} and status = 'em_atendimento') as chats_ativos`;
        const abertos = await tx `
      select t.id, t.numero, t.assunto, t.status::text as status, t.prioridade::text as prioridade, e.nome as empresa, cli.nome as cliente, t.criado_em,
             json_build_object('vence_em', t.sla_vence_em, 'vencido', t.sla_vencido, 'alerta', t.sla_alerta_enviado, 'pausado', t.sla_pausado_em is not null) as sla,
             (select json_build_object('texto', m.corpo, 'em', m.criado_em) from tickets.ticket_mensagens m
               where m.ticket_id = t.id and m.autor_id = ${id} and m.tipo = 'publica' order by m.criado_em desc limit 1) as ultimo_envio
      from tickets.tickets t
      join tickets.empresas_clientes e on e.id = t.empresa_cliente_id
      left join tickets.usuarios cli on cli.id = t.aberto_por_id
      where t.responsavel_id = ${id} and t.status in ('novo', 'em_atendimento', 'aguardando_cliente')
      order by t.criado_em limit 200`;
        const tratativas = await tx `
      select m.ticket_id, t.numero, t.assunto, cli.nome as cliente, m.corpo as texto, m.criado_em as em
      from tickets.ticket_mensagens m
      join tickets.tickets t on t.id = m.ticket_id
      left join tickets.usuarios cli on cli.id = t.aberto_por_id
      where m.autor_id = ${id} and m.tipo = 'publica'
      order by m.criado_em desc limit 30`;
        const chats = await tx `
      select ch.id, ch.numero, cli.nome as cliente, ch.status, ch.atendido_em, ch.encerrado_em
      from tickets.chats ch join tickets.usuarios cli on cli.id = ch.cliente_id
      where ch.atendente_id = ${id}
      order by coalesce(ch.atendido_em, ch.criado_em) desc limit 10`;
        return { usuario: u, resumo, chamados_abertos: abertos, tratativas, chats };
    });
}

export async function listarPausas(c) {
    exigirPerm(c, "chat.supervisionar");
    return await comConta(c.contaId, async (tx) => ({
        dados: await tx `
      select p.id, p.usuario_id, u.nome as usuario_nome, p.motivo, p.inicio, p.fim,
             round(extract(epoch from (coalesce(p.fim, now()) - p.inicio)) / 60)::int as minutos
      from tickets.pausas p join tickets.usuarios u on u.id = p.usuario_id
      order by p.inicio desc limit 200`,
    }));
}

// ---------------------------------------------------------------- papéis

/**
 * Quem administra a equipe só concede (ou mexe em) permissões que o próprio papel já tem.
 * Sem isso, quem tem só "admin.equipe" se dava todas as outras. O token da conta pode tudo.
 */
function exigirDentroDoQueTem(c, permissoes, mensagem) {
    if (c.sistema)
        return;
    const minhas = c.usuario?.permissoes ?? [];
    if (permissoes.some((p) => !minhas.includes(p)))
        throw semPermissao(mensagem);
}
const NAO_CONCEDE = "Você só pode conceder permissões que o seu papel já tem.";
const NAO_MEXE = "Este papel ou usuário tem permissões que o seu papel não tem.";

export async function rotasPapeis(c, metodo, id, corpo) {
    exigirPerm(c, "admin.equipe");
    return await comConta(c.contaId, async (tx) => {
        if (!id && metodo === "GET") {
            return { dados: await tx `
        select p.*, (select count(*)::int from tickets.usuarios u where u.papel_id = p.id) as usuarios
        from tickets.papeis p order by p.sistema desc, p.nome` };
        }
        const permissoes = corpo.permissoes;
        if (permissoes !== undefined && (!Array.isArray(permissoes) || permissoes.some((x) => !TODAS_PERMISSOES.includes(x)))) {
            throw invalido("permissoes", "Lista de permissões inválida.");
        }
        if (!id && metodo === "POST") {
            const nome = String(corpo.nome ?? "").trim();
            if (!nome)
                throw invalido("nome", "O nome do papel é obrigatório.");
            exigirDentroDoQueTem(c, permissoes ?? [], NAO_CONCEDE);
            const [p] = await tx `insert into tickets.papeis (conta_id, nome, descricao, permissoes) values (${c.contaId}, ${nome}, ${String(corpo.descricao ?? "")}, ${permissoes ?? []}) returning *`;
            return { status: 201, corpo: p };
        }
        if (!id || !UUID.test(id))
            throw naoEncontrado("Papel não encontrado.");
        const [p] = await tx `select * from tickets.papeis where id = ${id}`;
        if (!p)
            throw naoEncontrado("Papel não encontrado.");
        if (metodo === "PUT" || metodo === "DELETE")
            exigirDentroDoQueTem(c, p.permissoes, NAO_MEXE);
        if (metodo === "PUT") {
            exigirDentroDoQueTem(c, permissoes ?? [], NAO_CONCEDE);
            // O Dono (login autônomo) mantém todas as permissões.
            if (p.nome === "Dono" && permissoes && TODAS_PERMISSOES.some((x) => !permissoes.includes(x))) {
                throw new ErroApi(409, "conflito", "O Operador mantém todas as permissões.");
            }
            const [n] = await tx `
        update tickets.papeis set nome = ${p.sistema ? p.nome : String(corpo.nome ?? p.nome)}, descricao = ${String(corpo.descricao ?? p.descricao)},
          permissoes = ${permissoes ?? p.permissoes} where id = ${id} returning *`;
            return n;
        }
        if (metodo === "DELETE") {
            if (p.sistema)
                throw new ErroApi(409, "conflito", "Papéis padrão não podem ser apagados.");
            const [{ n }] = await tx `select count(*)::int as n from tickets.usuarios where papel_id = ${id}`;
            if (n > 0)
                throw new ErroApi(409, "conflito", `Há ${n} usuário(s) com este papel. Troque o papel deles antes.`);
            await tx `delete from tickets.papeis where id = ${id}`;
            return { status: 204, corpo: null };
        }
        throw naoEncontrado("Rota não encontrada.");
    });
}

// ---------------------------------------------------------------- equipe

async function equipeSaida(tx, filtroId) {
    return await tx `
    select u.id, u.nome, u.email, u.perfil, u.papel_id, coalesce(p.nome, 'Sem papel') as papel_nome, u.ativo, u.status_atendimento as status,
           coalesce((select array_agg(fm.fila_id) from tickets.fila_membros fm where fm.usuario_id = u.id and fm.ativo), '{}') as filas,
           coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'nome', g.nome) order by g.ordem)
             from tickets.usuario_cargos uc join tickets.cargos g on g.id = uc.cargo_id where uc.usuario_id = u.id), '[]'::jsonb) as cargos,
           u.ultimo_acesso_em,
           (select count(*)::int from tickets.tickets t where t.responsavel_id = u.id and t.status in ('novo', 'em_atendimento', 'aguardando_cliente')) as chamados_abertos,
           (select count(*)::int from tickets.chats ch where ch.atendente_id = u.id and ch.status = 'em_atendimento') as chats_ativos,
           coalesce((cfg.chat_config ->> 'limite_chats_por_atendente')::int, 3) as limite_chats
    from tickets.usuarios u
    left join tickets.papeis p on p.id = u.papel_id
    left join tickets.configuracoes_conta cfg on cfg.conta_id = u.conta_id
    where u.perfil <> 'cliente' ${filtroId ? tx `and u.id = ${filtroId}` : tx ``}
    order by u.ativo desc, u.nome`;
}

export async function rotasEquipe(c, metodo, id, corpo) {
    exigirPerm(c, "admin.equipe");
    return await comConta(c.contaId, async (tx) => {
        if (!id && metodo === "GET")
            return { dados: await equipeSaida(tx) };
        const papelId = corpo.papel_id;
        let perfil;
        if (papelId !== undefined) {
            if (!UUID.test(papelId))
                throw invalido("papel_id", "Papel inválido.");
            const [p] = await tx `select nome, permissoes from tickets.papeis where id = ${papelId}`;
            if (!p)
                throw invalido("papel_id", "Papel não encontrado.");
            if (!c.sistema && id && id === c.usuario?.id)
                throw semPermissao("Você não pode trocar o próprio papel.");
            exigirDentroDoQueTem(c, p.permissoes, NAO_CONCEDE);
            // O papel de Dono só muda por POST /equipe/transferir-dono (login autônomo).
            if (p.nome === "Dono")
                throw new ErroApi(409, "conflito", "O papel de Operador só muda pela transferência.");
            // Perfil "gestor" para papéis com administração; o resto é "atendente".
            perfil = p.permissoes.some((x) => ["admin.equipe", "admin.estrutura", "admin.conta"].includes(x)) ? "gestor" : "atendente";
        }
        const filas = corpo.filas;
        if (filas !== undefined && (!Array.isArray(filas) || filas.some((x) => typeof x !== "string" || !UUID.test(x))))
            throw invalido("filas", "Lista de filas inválida.");

        if (!id && metodo === "POST") {
            const nome = String(corpo.nome ?? "").trim();
            if (!nome)
                throw invalido("nome", "Informe o nome.");
            const email = emailValido(corpo.email);
            // id_externo: o mesmo que o Silva Connect manda no SSO (sub). Sem ele, usa o e-mail.
            const idExterno = String(corpo.id_externo || email);
            const [u] = await tx `
        insert into tickets.usuarios (conta_id, id_externo, nome, email, perfil, papel_id)
        values (${c.contaId}, ${idExterno}, ${nome}, ${email}, ${perfil ?? "atendente"}, ${papelId ?? null}) returning id`;
            for (const f of filas ?? [])
                await tx `insert into tickets.fila_membros (conta_id, fila_id, usuario_id) values (${c.contaId}, ${f}, ${u.id}) on conflict do nothing`;
            return { status: 201, corpo: (await equipeSaida(tx, u.id))[0] };
        }
        if (!id || !UUID.test(id))
            throw naoEncontrado("Usuário não encontrado.");
        const [alvo] = await tx `
      select u.id, u.perfil, p.nome as papel, p.permissoes from tickets.usuarios u left join tickets.papeis p on p.id = u.papel_id
      where u.id = ${id} and u.perfil <> 'cliente'`;
        if (!alvo)
            throw naoEncontrado("Usuário não encontrado.");
        exigirDentroDoQueTem(c, alvo.permissoes ?? permissoesPorPerfil(alvo.perfil), NAO_MEXE);
        if (metodo === "PATCH") {
            // O Dono não é desativado nem troca de papel sem transferir o papel antes.
            if (alvo.papel === "Dono" && ((typeof corpo.ativo === "boolean" && !corpo.ativo) || papelId))
                throw new ErroApi(409, "dono_protegido", "O Operador não pode ser removido nem trocar de papel. Transfira o papel de Operador antes.");
            if (typeof corpo.ativo === "boolean") {
                if (!corpo.ativo && id === c.usuario?.id)
                    throw new ErroApi(409, "conflito", "Você não pode desativar o próprio acesso.");
                await tx `update tickets.usuarios set ativo = ${corpo.ativo} where id = ${id}`;
            }
            if (papelId)
                await tx `update tickets.usuarios set papel_id = ${papelId}, perfil = ${perfil} where id = ${id}`;
            if (filas) {
                await tx `delete from tickets.fila_membros where usuario_id = ${id}`;
                for (const f of filas)
                    await tx `insert into tickets.fila_membros (conta_id, fila_id, usuario_id) values (${c.contaId}, ${f}, ${id})`;
            }
            return (await equipeSaida(tx, id))[0];
        }
        throw naoEncontrado("Rota não encontrada.");
    });
}

// ---------------------------------------------------------------- configurações em JSON

/** Fuso IANA que o sistema conhece (ex.: America/Sao_Paulo). */
function fusoValido(fuso) {
    if (typeof fuso !== "string" || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(fuso))
        return false;
    try {
        new Intl.DateTimeFormat("pt-BR", { timeZone: fuso });
        return true;
    }
    catch {
        return false;
    }
}

const CONTA_PADRAO = (nome) => ({
    nome, responsavel: "", email: "", telefone: "", site: "", segmento: "", colaboradores: "1 a 9",
    idioma: "Português (Brasil)", fuso: "America/Sao_Paulo", formato_data: "DD/MM/AAAA", marca_cor: "#1f5fbf", marca_logo_url: "",
});

export async function rotasConfigJson(c, metodo, qual, corpo) {
    const perm = qual === "chat-config" || qual === "inativos" ? "admin.estrutura" : "admin.conta";
    exigirPerm(c, perm);
    return await comConta(c.contaId, async (tx) => {
        const cfg = await configuracoes(tx, c.contaId);
        const [conta] = await tx `select nome, marca_cor, marca_logo_url, fuso_padrao from tickets.contas`;
        if (qual === "politicas") {
            if (metodo === "PUT") {
                const novo = { ...cfg.politicas, ...filtrarChaves(corpo, POLITICAS_PADRAO) };
                await tx `update tickets.configuracoes_conta set politicas = ${tx.json(novo)} where conta_id = ${c.contaId}`;
                return { ...POLITICAS_PADRAO, ...novo };
            }
            return { ...POLITICAS_PADRAO, ...cfg.politicas };
        }
        if (qual === "conta") {
            const atual = { ...CONTA_PADRAO(conta.nome), marca_cor: conta.marca_cor ?? "#1f5fbf", marca_logo_url: conta.marca_logo_url ?? "", fuso: conta.fuso_padrao, ...cfg.dados_conta };
            if (metodo === "PUT") {
                const novo = { ...atual, ...filtrarChaves(corpo, CONTA_PADRAO("")) };
                if (novo.marca_cor && !/^#[0-9a-fA-F]{6}$/.test(novo.marca_cor))
                    throw invalido("marca_cor", "Use uma cor no formato #RRGGBB.");
                // Fuso inválido derrubava o chat e o painel (o banco não sabe converter a hora).
                if (novo.fuso && !fusoValido(novo.fuso))
                    throw invalido("fuso", "Fuso inválido. Use um fuso como America/Sao_Paulo.");
                await tx `update tickets.configuracoes_conta set dados_conta = ${tx.json(novo)} where conta_id = ${c.contaId}`;
                // Nome, marca e fuso também ficam na conta (usados pelas telas e e-mails).
                await tx `update tickets.contas set nome = ${novo.nome || conta.nome}, marca_cor = ${novo.marca_cor || null}, marca_logo_url = ${novo.marca_logo_url || null}, fuso_padrao = ${novo.fuso || conta.fuso_padrao}`;
                return novo;
            }
            return atual;
        }
        if (qual === "chat-config") {
            if (metodo === "PUT") {
                const novo = { ...cfg.chat_config, ...filtrarChaves(corpo, CHAT_PADRAO) };
                if (novo.chatbot_id !== undefined && novo.chatbot_id !== null) {
                    if (typeof novo.chatbot_id !== "string" || !UUID.test(novo.chatbot_id))
                        throw invalido("chatbot_id", "Chatbot inválido.");
                    const [b] = await tx `select 1 from tickets.chatbots where id = ${novo.chatbot_id}`;
                    if (!b)
                        throw invalido("chatbot_id", "Chatbot não encontrado.");
                }
                for (const k of ["horario_inicio", "horario_fim"]) {
                    if (novo[k] !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(novo[k]))
                        throw invalido(k, "Use o formato HH:MM.");
                }
                if (novo.limite_chats_por_atendente !== undefined && !(Number.isInteger(novo.limite_chats_por_atendente) && novo.limite_chats_por_atendente >= 1 && novo.limite_chats_por_atendente <= 20)) {
                    throw invalido("limite_chats_por_atendente", "O limite vai de 1 a 20 conversas.");
                }
                if (novo.dias !== undefined && !novo.dias.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) {
                    throw invalido("dias", "Dias da semana vão de 0 (domingo) a 6 (sábado).");
                }
                await tx `update tickets.configuracoes_conta set chat_config = ${tx.json(novo)} where conta_id = ${c.contaId}`;
                return { ...CHAT_PADRAO, ...novo };
            }
            return { ...CHAT_PADRAO, ...cfg.chat_config };
        }
        if (qual === "seguranca") {
            if (metodo === "PUT") {
                const novo = { ...cfg.seguranca, ...filtrarChaves(corpo, SEGURANCA_PADRAO) };
                await tx `update tickets.configuracoes_conta set seguranca = ${tx.json(novo)} where conta_id = ${c.contaId}`;
                return { ...SEGURANCA_PADRAO, ...novo };
            }
            return { ...SEGURANCA_PADRAO, ...cfg.seguranca };
        }
        if (qual === "inativos") {
            if (metodo === "PUT") {
                for (const k of ["aguardando_cliente_dias", "resolvido_dias"]) {
                    if (corpo[k] !== undefined && !(Number.isInteger(corpo[k]) && corpo[k] > 0))
                        throw invalido(k, `${k} precisa ser inteiro positivo.`);
                }
                await tx `update tickets.configuracoes_conta set
          dias_encerramento_auto = ${corpo.aguardando_cliente_dias ?? cfg.dias_encerramento_auto},
          dias_reabertura = ${corpo.resolvido_dias ?? cfg.dias_reabertura},
          politicas = politicas || ${tx.json({ "inativos.ativo": corpo.ativo ?? cfg.politicas["inativos.ativo"] ?? true })}
          where conta_id = ${c.contaId}`;
            }
            const [n] = await tx `select dias_encerramento_auto, dias_reabertura, politicas from tickets.configuracoes_conta`;
            return { ativo: n.politicas["inativos.ativo"] ?? true, aguardando_cliente_dias: n.dias_encerramento_auto, resolvido_dias: n.dias_reabertura };
        }
        throw naoEncontrado("Rota não encontrada.");
    });
}

// ---------------------------------------------------------------- avaliações

export async function avaliarTicket(c, id, corpo) {
    exigir(ehCliente(c), "Só o cliente avalia o atendimento.");
    const nota = Number(corpo.nota);
    if (!Number.isInteger(nota) || nota < 1 || nota > 5)
        throw invalido("nota", "Escolha uma nota de 1 a 5.");
    const nps = corpo.nps === undefined || corpo.nps === null ? null : Number(corpo.nps);
    if (nps !== null && (!Number.isInteger(nps) || nps < 0 || nps > 10))
        throw invalido("nps", "O NPS vai de 0 a 10.");
    const comentario = corpo.comentario ? String(corpo.comentario).slice(0, 2000) : null;
    return await comConta(c.contaId, async (tx) => {
        const t = await carregarTicket(tx, c, id);
        if (!["resolvido", "fechado"].includes(t.status))
            throw new ErroApi(409, "transicao_invalida", "Só é possível avaliar chamados resolvidos ou fechados.");
        const pol = await politicas(tx, c.contaId);
        if (!pol["avaliacao.chamado_ao_finalizar"])
            throw new ErroApi(409, "desativado", "A avaliação de chamados está desligada nesta conta.");
        const [a] = await tx `
      insert into tickets.avaliacoes (conta_id, origem, ticket_id, usuario_id, atendente_id, nota, nps, comentario)
      values (${c.contaId}, 'chamado', ${t.id}, ${c.usuario.id}, ${t.responsavel_id}, ${nota}, ${nps}, ${comentario})
      on conflict (conta_id, ticket_id) where origem = 'chamado' do update set nota = excluded.nota, nps = excluded.nps, comentario = excluded.comentario, criado_em = now()
      returning id, nota, nps, comentario, criado_em`;
        return { status: 201, corpo: a };
    });
}

export async function avaliacaoDoTicket(c, id) {
    return await comConta(c.contaId, async (tx) => {
        await carregarTicket(tx, c, id);
        const [a] = await tx `select nota, nps, comentario, criado_em from tickets.avaliacoes where origem = 'chamado' and ticket_id = ${id}`;
        return a ?? null;
    });
}

export async function listarAvaliacoes(c, url) {
    exigirPerm(c, "satisfacao.ver");
    const dias = Math.min(365, Math.max(1, Number(url.searchParams.get("dias")) || 30));
    const origem = url.searchParams.get("origem");
    const atendente = url.searchParams.get("atendente_id");
    if (origem && !["chamado", "chat"].includes(origem))
        throw invalido("origem", "origem precisa ser chamado ou chat.");
    if (atendente && !UUID.test(atendente))
        throw invalido("atendente_id", "atendente_id inválido.");
    return await comConta(c.contaId, async (tx) => {
        const filtro = tx `${origem ? tx `and a.origem = ${origem}` : tx ``} ${atendente ? tx `and a.atendente_id = ${atendente}` : tx ``}`;
        const dados = await tx `
      select a.id, a.origem, coalesce(a.ticket_id, a.chat_id) as referencia, coalesce(t.numero, ch.numero, 0) as numero,
             cli.nome as cliente_nome, e.nome as empresa, a.atendente_id, at.nome as atendente_nome, f.nome as fila_nome,
             a.nota, a.nps, a.comentario, a.criado_em
      from tickets.avaliacoes a
      left join tickets.tickets t on t.id = a.ticket_id
      left join tickets.chats ch on ch.id = a.chat_id
      left join tickets.usuarios cli on cli.id = a.usuario_id
      left join tickets.empresas_clientes e on e.id = coalesce(t.empresa_cliente_id, cli.empresa_cliente_id)
      left join tickets.usuarios at on at.id = a.atendente_id
      left join tickets.filas f on f.id = coalesce(t.fila_id, ch.fila_id)
      where a.criado_em >= now() - make_interval(days => ${dias}) ${filtro}
      order by a.criado_em desc limit 200`;
        const periodo = async (de, ate) => (await tx `
      select count(*)::int as total,
             round(100.0 * count(*) filter (where a.nota >= 4) / nullif(count(*), 0), 1)::float as csat,
             round(avg(a.nota), 2)::float as nota,
             round(100.0 * (count(*) filter (where a.nps >= 9) - count(*) filter (where a.nps <= 6)) / nullif(count(a.nps), 0), 1)::float as nps
      from tickets.avaliacoes a
      where a.criado_em >= now() - make_interval(days => ${de}) and a.criado_em < now() - make_interval(days => ${ate}) ${filtro}`)[0];
        const atual = await periodo(dias, 0), anterior = await periodo(dias * 2, dias);
        const dist = await tx `select a.nota, count(*)::int as n from tickets.avaliacoes a where a.criado_em >= now() - make_interval(days => ${dias}) ${filtro} group by a.nota`;
        const k = (chave, rotulo, formato, definicao) => ({ chave, rotulo, valor: atual[chave], anterior: anterior[chave], formato, maior_melhor: true, definicao });
        return {
            dados, total: atual.total,
            kpis: [
                k("csat", "CSAT", "percentual", "% das avaliações com nota 4 ou 5."),
                k("nota", "Nota média", "nota", "Média das notas de 1 a 5."),
                k("nps", "NPS", "numero", "% de promotores (9–10) menos % de detratores (0–6)."),
            ],
            distribuicao: { tipo: "barra", categorias: ["1", "2", "3", "4", "5"], series: [{ nome: "Avaliações", valores: [1, 2, 3, 4, 5].map((n) => dist.find((d) => d.nota === n)?.n ?? 0) }] },
        };
    });
}

// ---------------------------------------------------------------- logs e auditoria

export async function logAcessos(c) {
    exigirPerm(c, "admin.logs");
    return await comConta(c.contaId, async (tx) => ({
        dados: await tx `
      select id, coalesce(usuario_nome, '—') as usuario_nome, coalesce(perfil, '—') as perfil, acao, coalesce(ip, '—') as ip,
             coalesce(dispositivo, '—') as dispositivo, criado_em, sucesso
      from tickets.log_acessos order by criado_em desc limit 300`,
    }));
}

export async function auditoria(c) {
    exigirPerm(c, "admin.logs");
    return await comConta(c.contaId, async (tx) => ({
        dados: await tx `
      select ev.id, ev.criado_em as quando, coalesce(u.nome, 'Sistema') as quem, t.numero as chamado, ev.tipo as acao, ev.de, ev.para
      from tickets.ticket_eventos ev
      join tickets.tickets t on t.id = ev.ticket_id
      left join tickets.usuarios u on u.id = ev.autor_id
      order by ev.criado_em desc limit 300`,
    }));
}

