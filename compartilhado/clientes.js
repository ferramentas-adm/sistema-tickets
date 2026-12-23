// Aba Clientes: opções dos campos, percentual do cadastro, linhas da tabela, filtros, ordem, checklist de entrada e
// textos. Usado pela API (servidor/rotas/clientes.js), pelas telas e pela demonstração. Sem banco e sem rede.
import { classificarSituacao } from "./cnpj.js";
import { MOTIVOS_DEVOLUCAO } from "./emailDevolvido.js";
import { saudeDoCliente } from "./saudeCliente.js";

export const PRODUTOS_CLIENTE = { terceirizacao_comercial: "Terceirização Comercial", terceirizacao_marketing: "Terceirização + Marketing" };
export const FUNCOES_CONTRATADAS = { sdr: "SDR", closer: "Closer", vendedor: "Vendedor" };
export const CANAIS_CONTATO = { whatsapp: "WhatsApp", email: "E-mail", ligacao: "Ligação", reuniao: "Reunião" };
export const CARGO_PM = "Project Manager";

/** Campos que contam no percentual do cadastro: [campo, rótulo]. */
export const CAMPOS_CADASTRO = [
    ["cnpj", "CNPJ"], ["razao_social", "Dados da Receita"],
    ["responsavel_nome", "Nome do contato"], ["responsavel_email", "E-mail do contato"], ["responsavel_telefone", "Telefone do contato"],
    ["produto", "Produto"], ["funcao_contratada", "Função contratada"], ["contrato_inicio_em", "Início do contrato"],
    ["contrato_renovacao_em", "Renovação do contrato"], ["whatsapp_comercial", "WhatsApp comercial"], ["link_grupo_projeto", "Link do grupo do projeto"],
    ["canal_preferido", "Canal preferido"], ["horario_preferido", "Horário preferido"], ["proxima_reuniao_em", "Próxima reunião"],
];

export function cadastroDe(empresa) {
    const faltam = CAMPOS_CADASTRO.filter(([campo]) => empresa[campo] === null || empresa[campo] === undefined || empresa[campo] === "").map(([, rotulo]) => rotulo);
    return { pct: Math.round((1 - faltam.length / CAMPOS_CADASTRO.length) * 100), faltam };
}

// ---------------------------------------------------------------- linhas da tabela

/** "Novo": aceitou o convite, e o Operador ainda não abriu a ficha nem definiu a PM. */
export const ehNovo = (e) => !!e.convite_aceito_em && !e.ficha_vista_em && !e.pm;

/**
 * Linha da tabela a partir da empresa carregada (colunas de empresas_clientes mais pm, encarregados, na_minha_carteira,
 * pessoas_com_acesso, convites_pendentes, ultimo_contato_em, chamados_abertos, contatos_abertos e sla_vencidos).
 * Só sai o que a tabela mostra: contrato e anotações ficam para a ficha.
 */
export function linhaDoCliente(e, agora = Date.now()) {
    const { pct } = cadastroDe(e);
    const saude = e.ativa ? saudeDoCliente({ ...e, tem_pm: !!e.pm, cadastro_pct: pct }, agora) : { situacao: "inativa", motivos: [] };
    return {
        id: e.id, tipo: "empresa", nome: e.nome, razao_social: e.razao_social ?? null, cnpj: e.cnpj ?? null, ativa: e.ativa, novo: ehNovo(e),
        contato: { nome: e.responsavel_nome ?? e.primeiro_cliente_nome ?? null, email: e.responsavel_email ?? e.primeiro_cliente_email ?? null },
        pm: e.pm ?? null, encarregados: e.encarregados ?? [], na_minha_carteira: !!e.na_minha_carteira, produto: e.produto ?? null,
        cadastro_pct: pct, convite_aceito_em: e.convite_aceito_em ?? null, pessoas_com_acesso: e.pessoas_com_acesso,
        convite_pendente: e.pessoas_com_acesso === 0 && e.convites_pendentes > 0,
        chamados_abertos: e.chamados_abertos, contatos_abertos: e.contatos_abertos, ultimo_contato_em: e.ultimo_contato_em ?? null, ...saude,
    };
}

/** Convite só com o e-mail, ainda sem empresa: aparece na tabela até a pessoa aceitar e informar o CNPJ. */
export function linhaDoConvite(v) {
    return {
        id: `convite:${v.id}`, tipo: "convite", convite_id: v.id, nome: null, razao_social: null, cnpj: null, ativa: true, novo: false,
        contato: { nome: v.nome ?? null, email: v.email }, pm: null, encarregados: [], na_minha_carteira: false, produto: null,
        cadastro_pct: null, convite_aceito_em: null, pessoas_com_acesso: 0, convite_pendente: true, convite_enviado_em: v.criado_em, convite_expira_em: v.expira_em,
        chamados_abertos: null, contatos_abertos: null, ultimo_contato_em: null, situacao: "convite", email_devolvido_motivo: v.email_devolvido_motivo ?? null, motivos: [MOTIVOS_DEVOLUCAO[v.email_devolvido_motivo] ?? "Aguardando o aceite do convite"],
    };
}

// ---------------------------------------------------------------- filtros e ordem

const DIAS_ACEITE_RECENTE = 7;
const ehEmpresaAtiva = (l) => l.tipo === "empresa" && l.ativa;
const semPm = (l) => ehEmpresaAtiva(l) && !l.pm;

const INDICADORES = {
    aceitaram: (l, agora) => ehEmpresaAtiva(l) && !!l.convite_aceito_em && agora - Date.parse(l.convite_aceito_em) <= DIAS_ACEITE_RECENTE * 86_400_000,
    sem_pm: semPm,
    atencao: (l) => l.situacao === "atencao" || l.situacao === "em_risco",
    convite_pendente: (l) => l.ativa && l.convite_pendente,
    ativos: (l) => ehEmpresaAtiva(l) && l.pessoas_com_acesso > 0,
};
const ABAS = {
    todos: () => true,
    carteira: (l) => l.na_minha_carteira,
    novos: (l) => l.novo,
    sem_pm: semPm,
    convite_pendente: INDICADORES.convite_pendente,
};
export const ABAS_CLIENTES = Object.keys(ABAS);
export const INDICADORES_CLIENTES = Object.keys(INDICADORES);
export const ORDENS_CLIENTES = ["aceite", "nome", "-nome", "sem_contato"];
export const SITUACOES_CLIENTE = ["em_dia", "atencao", "em_risco", "inativa"];

export function indicadoresDe(linhas, agora = Date.now()) {
    return Object.fromEntries(Object.entries(INDICADORES).map(([k, f]) => [k, linhas.filter((l) => f(l, agora)).length]));
}

const semAcento = (t) => (t ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function encontra(l, busca) {
    const termo = semAcento(busca).trim();
    if (!termo)
        return true;
    // O CNPJ é guardado sem pontuação e pode ter letras; a busca aceita com ou sem a máscara.
    const cnpj = termo.replace(/[.\-/\s]/g, "");
    return [l.nome, l.razao_social, l.contato.nome, l.contato.email].some((x) => semAcento(x).includes(termo))
        || (cnpj.length > 0 && semAcento(l.cnpj).includes(cnpj));
}

export function filtrarClientes(linhas, { aba, indicador, busca, pm_id, produto, situacao } = {}, agora = Date.now()) {
    return linhas.filter((l) => (!aba || ABAS[aba](l)) && (!indicador || INDICADORES[indicador](l, agora))
        && (!pm_id || (pm_id === "sem" ? semPm(l) : l.pm?.id === pm_id))
        && (!produto || l.produto === produto) && (!situacao || l.situacao === situacao) && encontra(l, busca));
}

const nomeDaLinha = (l) => l.nome ?? l.contato.nome ?? l.contato.email ?? "";
const porNome = (a, b) => nomeDaLinha(a).localeCompare(nomeDaLinha(b), "pt-BR", { sensitivity: "base" });
const ultimoSinal = (l) => l.ultimo_contato_em ?? l.convite_aceito_em;
/** Datas em ordem; quem não tem data vai para o fim nos dois sentidos. */
const porData = (data, sentido) => (a, b) => {
    const x = data(a), y = data(b);
    return (x && y ? sentido * (Date.parse(x) - Date.parse(y)) : Number(!x) - Number(!y)) || Number(a.tipo === "convite") - Number(b.tipo === "convite") || porNome(a, b);
};

export function ordenarClientes(linhas, ordem = "aceite") {
    const compara = { aceite: porData((l) => l.convite_aceito_em, -1), nome: porNome, "-nome": (a, b) => porNome(b, a), sem_contato: porData(ultimoSinal, 1) }[ordem];
    return [...linhas].sort(compara);
}

// ---------------------------------------------------------------- checklist de entrada

/** [item, rótulo, regra do sistema?]. Sem regra, a PM ou o Operador marca. */
const CHECKLIST = [
    ["convite_aceito", "Convite aceito", (e) => !!e.convite_aceito_em || e.pessoas_com_acesso > 0],
    ["cnpj_conferido", "CNPJ conferido", (e) => !!e.cnpj && classificarSituacao(e.situacao_cadastral) === "regular"],
    ["pm_definida", "PM definida", (e) => !!e.pm],
    ["reuniao_boas_vindas", "Reunião de boas-vindas"],
    ["whatsapp_conectado", "WhatsApp conectado"],
    ["primeiro_relatorio", "Primeiro relatório"],
];
export const ITENS_MANUAIS = CHECKLIST.filter(([, , regra]) => !regra).map(([item]) => item);
const ROTULO_ITEM = Object.fromEntries(CHECKLIST);

/** `marcados`: [{ item, feito_em, feito_por }] dos itens que a pessoa marca. */
export function checklistDe(empresa, marcados) {
    return CHECKLIST.map(([item, rotulo, regra]) => {
        const m = marcados.find((x) => x.item === item);
        return { item, rotulo, automatico: !!regra, feito: regra ? regra(empresa) : !!m, feito_por: m?.feito_por ?? null, feito_em: m?.feito_em ?? null };
    });
}

// ---------------------------------------------------------------- textos

export const NOTIF_BOAS_VINDAS = "boas_vindas_pm";
const PELO_CANAL = { whatsapp: "pelo WhatsApp", email: "por e-mail", ligacao: "por ligação", reuniao: "por reunião" };

/** Mensagem que o cliente recebe quando a PM é definida pela primeira vez. */
export const textoBoasVindas = (nomePm, canal) => `Sua PM é ${nomePm}. Ela vai entrar em contato ${PELO_CANAL[canal] ?? "com você"}.`;

/** Linha do tempo da ficha. `ev`: { tipo, pessoa?, autor?, de?, para?, numero?, assunto?, item?, feito? } com nomes completos. */
export function textoDoEvento(ev) {
    const quem = ev.autor ?? "Sistema";
    switch (ev.tipo) {
        case "aceite": return `${ev.pessoa} aceitou o convite`;
        case "pm": return !ev.de ? `${quem} definiu ${ev.para} como PM` : !ev.para ? `${quem} tirou ${ev.de} de PM` : `${quem} trocou a PM: de ${ev.de} para ${ev.para}`;
        case "chamado_aberto": return `Chamado #${ev.numero} aberto: ${ev.assunto}`;
        case "chamado_encerrado": return `Chamado #${ev.numero} encerrado: ${ev.assunto}`;
        case "contato_aberto": return `Contato #${ev.numero} aberto: ${ev.assunto}`;
        case "contato_encerrado": return `Contato #${ev.numero} encerrado: ${ev.assunto}`;
        case "checklist": return `${quem} ${ev.feito ? "marcou" : "desmarcou"}: ${ROTULO_ITEM[ev.item] ?? ev.item}`;
        default: return "";
    }
}
