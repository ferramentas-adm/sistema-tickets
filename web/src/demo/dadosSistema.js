import { MOTIVOS_EMAIL } from "../../../compartilhado/emailEntrada.js";
import { colunasDaReceita, dadosFalsos, digitosCnpj } from "../../../compartilhado/cnpj.js";
import { PERMISSOES } from "../api/tiposSistema";
import { carteiraPorIndice, contatosIniciais } from "./rotasContatos.js";
import FAQ from "../../../dados/faq-grupo-silva.json";

/** PRNG com semente (mulberry32). */
function semente(seed) {
    return () => {
        seed |= 0;
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export const EQUIPE = {
    andre: "u-andre", gabriela: "u-gabriela", juliana: "u-juliana", marcos: "u-marcos", patricia: "u-patricia", rafael: "u-rafael",
};

// ---------------------------------------------------------------- CNPJ (docs/designs/cadastro-cnpj.md)
// CNPJs válidos gerados pelos dígitos verificadores; os dados vêm da consulta falsa (sem rede).
// Raiz começando com "99" = BAIXADA na Receita; um CNPJ alfanumérico (IN RFB 2.229/2024); uma empresa sem CNPJ
// e uma com o CNPJ informado pelo cliente, ainda sem dados da Receita.
const cnpjDe = (base12) => base12 + digitosCnpj(base12);
const CNPJ_DAS_EMPRESAS = {
    "emp-demo": ["112223330001", "administrador"],
    "emp-exemplo": ["990012340001", "administrador"],
    "emp-norte": ["223334440001", "integracao"],
    "emp-vale": ["334445550001", "integracao"],
    "emp-prime": ["12ABC3450001", "administrador"],
    "emp-urbana": ["445556660001", "cliente", "sem_dados"],
    "emp-alfa": ["556667770001", "integracao"],
    // "emp-bela" fica sem CNPJ
};
const RESPONSAVEIS = {
    "emp-demo": ["Carla Cliente", "carla@exemplo.com", "(11) 98888-0001"],
    "emp-exemplo": ["Bruno Cliente", "bruno@exemplo.com", null],
};

/** Campos de CNPJ e da Receita de uma empresa cliente ou da conta (mesmas colunas). */
export function camposCnpj(cnpj, { origem = null, comDados = true, quando = new Date().toISOString() } = {}) {
    const vazio = {
        razao_social: null, nome_fantasia: null, situacao_cadastral: null, situacao_em: null, cnae_principal: null, porte: null,
        capital_social: null, natureza_juridica: null, endereco: null, telefone_receita: null, email_receita: null,
    };
    if (!cnpj)
        return { cnpj: null, cnpj_origem: null, ...vazio, dados_receita_em: null };
    const dados = comDados ? dadosFalsos(cnpj) : null;
    return { cnpj, cnpj_origem: origem, ...(dados ? colunasDaReceita(dados) : vazio), dados_receita_em: dados ? quando : null };
}

const TODAS = PERMISSOES.map((p) => p.chave);
const PAPEIS = [
    // Só dois papéis (decisão 0022): "Dono" (nas telas, "Operador"), que faz a gestão, e "Atendente" ("Colaborador"), com cargos.
    { id: "papel-dono", nome: "Dono", descricao: "Operador da conta: faz a gestão. Tudo, inclusive conta, convites, permissões e logs.", sistema: true, permissoes: TODAS },
    { id: "papel-atendente", nome: "Atendente", descricao: "Colaborador: o cargo diz se responde contatos, chamados ou os dois.", sistema: true,
        permissoes: ["chamados.atender", "chat.atender", "clientes.ver"] },
];

// Cargos fixos da conta: o que cada pessoa responde (contatos, chamados ou os dois). Decisão 0021.
const CARGOS = [["Project Manager", true, false], ["Auditoria", true, false], ["TI", true, false], ["Analista de CRM", true, false], ["Encarregado", false, true]]
    .map(([nome, atende_contatos, atende_chamados], i) => ({ id: `cargo-${i + 1}`, nome, descricao: null, ordem: i + 1, atende_contatos, atende_chamados }));
// ---------------------------------------------------------------- aba Clientes (decisão 0026)

/** Duas empresas que aceitaram o convite há pouco: [id, nome, base do CNPJ, pessoa, e-mail, telefone, dias desde o aceite]. */
const EMPRESAS_NOVAS = [
    ["emp-vida", "Clínica Vida Plena", "667778880001", "Renata Campos", "renata@vidaplena.exemplo.com", "(21) 98888-0010", 1],
    ["emp-horizonte", "Horizonte Logística", "778889990001", "Otávio Braga", "otavio@horizonte.exemplo.com", "(41) 98888-0011", 4],
];
/** Informações do time: [produto, função, início e renovação (dias a partir de hoje), canal, horário, cadência, próxima reunião (dias), itens do checklist]. */
const INFORMACOES_DO_TIME = {
    "emp-demo": ["terceirizacao_comercial", "sdr", -210, 155, "whatsapp", "Manhã, até 11h", 7, 3, ["reuniao_boas_vindas", "whatsapp_conectado", "primeiro_relatorio"]],
    "emp-exemplo": ["terceirizacao_marketing", "closer", -120, 245, "reuniao", "Tarde", 7, 6, ["reuniao_boas_vindas", "whatsapp_conectado"]],
    "emp-norte": ["terceirizacao_comercial", "sdr", -330, 35, "whatsapp", "Das 9h às 12h", 7, 2, ["reuniao_boas_vindas", "whatsapp_conectado", "primeiro_relatorio"]],
    "emp-vale": ["terceirizacao_marketing", "vendedor", -90, 275, "ligacao", "Tarde, depois das 14h", 15, 9, ["reuniao_boas_vindas", "whatsapp_conectado", "primeiro_relatorio"]],
    "emp-prime": ["terceirizacao_comercial", "closer", -60, 305, "email", "Qualquer horário", 10, 5, ["reuniao_boas_vindas"]],
    "emp-urbana": ["terceirizacao_comercial", "sdr", -45, null, null, null, 7, null, ["reuniao_boas_vindas"]],
    "emp-alfa": ["terceirizacao_marketing", "sdr", -150, 215, "whatsapp", "Manhã", 7, 1, ["reuniao_boas_vindas", "whatsapp_conectado"]],
    "emp-horizonte": ["terceirizacao_comercial", "sdr", -2, 363, "whatsapp", "Manhã", 7, 4, []],
};

/** Completa as empresas e devolve a parte da aba Clientes do estado. Roda depois do histórico, para não mudar o sorteio dele. */
function dadosDosClientes(estado, agora) {
    const iso = (dias) => new Date(agora + dias * 86_400_000).toISOString();
    const nomeDe = (id) => estado.usuarios.find((u) => u.id === id).nome;
    const pms = estado.usuarios.filter((u) => CARGOS_DO_USUARIO[u.id]?.includes("cargo-1")).sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR")).map((u) => u.id);
    const pmDa = carteiraPorIndice(estado.empresas.map((x) => x.id), pms);
    const carteira = Object.fromEntries(estado.empresas.map((x, i) => [x.id, [...pmDa(x.id), i % 2 ? EQUIPE.rafael : EQUIPE.andre]]));
    estado.empresas.forEach((x, i) => { x.convite_aceito_em = iso(-200 + i * 20); });
    for (const [id, nome, base, pessoa, email, telefone, dias] of EMPRESAS_NOVAS) {
        estado.empresas.push({ id, id_externo: id.slice(4), nome, ativa: true, ...camposCnpj(cnpjDe(base), { origem: "cliente", quando: iso(-dias) }),
            responsavel_nome: pessoa, responsavel_email: email, responsavel_telefone: telefone, convite_aceito_em: iso(-dias) });
        estado.usuarios.push({ id: `u-${id}`, id_externo: id, nome: pessoa, email, telefone, perfil: "cliente", ativo: true, empresa_cliente_id: id, criado_em: iso(-dias), ultimo_acesso_em: iso(-dias / 2) });
    }
    carteira["emp-horizonte"] = [EQUIPE.juliana];
    const empresasEventos = [], empresasChecklist = [];
    estado.usuarios.filter((u) => u.perfil === "cliente").forEach((u, i) => { u.ultimo_acesso_em ??= iso(-(i % 6) - 0.2); });
    for (const x of estado.empresas) {
        const [produto, funcao, inicio, renovacao, canal, horario, cadencia, reuniao, feitos = []] = INFORMACOES_DO_TIME[x.id] ?? [];
        const aceite = (Date.parse(x.convite_aceito_em) - agora) / 86_400_000, dia = (d) => (d == null ? null : iso(d).slice(0, 10));
        Object.assign(x, {
            produto: produto ?? null, funcao_contratada: funcao ?? null, contrato_inicio_em: dia(inicio), contrato_renovacao_em: dia(renovacao),
            whatsapp_comercial: canal ? x.responsavel_telefone ?? "(11) 97777-0000" : null, link_grupo_projeto: canal ? `https://exemplo.com/grupos/${x.id_externo}` : null,
            canal_preferido: canal ?? null, horario_preferido: horario ?? null, cadencia_contato_dias: cadencia ?? 7, proxima_reuniao_em: reuniao ? iso(reuniao) : null,
            anotacoes_internas: x.id === "emp-demo" ? "Prefere receber os números antes da reunião." : null,
        });
        const pm = carteira[x.id]?.find((p) => pms.includes(p));
        if (x.id !== "emp-vida")
            x.ficha_vista_em = iso(aceite + 0.1);
        if (pm) {
            x.boas_vindas_enviadas_em = iso(aceite + 0.2);
            empresasEventos.push({ empresa_cliente_id: x.id, tipo: "pm", em: iso(aceite + 0.2), autor: nomeDe(EQUIPE.gabriela), de: null, para: nomeDe(pm) });
        }
        feitos.forEach((item, k) => {
            const em = iso(aceite + 2 + k * 3);
            empresasChecklist.push({ empresa_cliente_id: x.id, item, feito_em: em, feito_por: nomeDe(pm) });
            empresasEventos.push({ empresa_cliente_id: x.id, tipo: "checklist", em, autor: nomeDe(pm), item, feito: true });
        });
    }
    estado.notificacoes.push({ id: "n-vida", usuario_id: EQUIPE.gabriela, ticket_id: null, tipo: "cliente_aceitou_sem_pm", empresa_cliente_id: "emp-vida", lida: false, criado_em: iso(-1) });
    const convite = (id, nome, email, dias) => ({ id, email, nome, empresa_cliente_id: null, expira_em: iso(7 - dias), aceito_em: null, revogado_em: null, criado_em: iso(-dias), convidado_por_id: EQUIPE.gabriela });
    return { carteira, empresasEventos, empresasChecklist, convitesClientes: [
        convite("conv-1", "Sandra Maciel", "sandra@padariasol.exemplo.com", 2), convite("conv-2", "Igor Tavares", "igor@tavaresmoveis.exemplo.com", 5),
    ] };
}

const CARGOS_DO_USUARIO = {
    [EQUIPE.gabriela]: ["cargo-1", "cargo-5"], [EQUIPE.patricia]: ["cargo-2"], [EQUIPE.andre]: ["cargo-4", "cargo-5"],
    [EQUIPE.juliana]: ["cargo-1"], [EQUIPE.marcos]: ["cargo-3"], [EQUIPE.rafael]: ["cargo-5"],
};

export function gerarSistema(estado, slaVence) {
    const r = semente(20261201);
    const pick = (xs) => xs[Math.floor(r() * xs.length)];
    const agora = Date.now();
    const iso = (ms) => new Date(ms).toISOString();

    // ---------------------------------------------------------------- equipe e clientes
    estado.usuarios.push({ id: EQUIPE.juliana, id_externo: "juliana", nome: "Juliana Souza", email: "juliana@exemplo.com", perfil: "atendente", ativo: true, empresa_cliente_id: null }, { id: EQUIPE.marcos, id_externo: "marcos", nome: "Marcos Lima", email: "marcos@exemplo.com", perfil: "atendente", ativo: true, empresa_cliente_id: null }, { id: EQUIPE.patricia, id_externo: "patricia", nome: "Patrícia Rocha", email: "patricia@exemplo.com", perfil: "atendente", ativo: true, empresa_cliente_id: null }, { id: EQUIPE.rafael, id_externo: "rafael", nome: "Rafael Costa", email: "rafael@exemplo.com", perfil: "atendente", ativo: true, empresa_cliente_id: null });
    estado.membros.push({ fila_id: "fila-basico", usuario_id: EQUIPE.juliana, ativo: true }, { fila_id: "fila-intermediario", usuario_id: EQUIPE.marcos, ativo: true }, { fila_id: "fila-avancado", usuario_id: EQUIPE.marcos, ativo: true }, { fila_id: "fila-avancado", usuario_id: EQUIPE.rafael, ativo: true }, { fila_id: "fila-basico", usuario_id: EQUIPE.patricia, ativo: true });
    const empresas = [
        ["emp-norte", "Imobiliária Norte"], ["emp-vale", "Vale Energia Solar"], ["emp-prime", "Prime Odontologia"],
        ["emp-urbana", "Urbana Construtora"], ["emp-alfa", "Alfa Seguros"], ["emp-bela", "Bela Estética"],
    ];
    for (const [id, nome] of empresas)
        estado.empresas.push({ id, id_externo: id.slice(4), nome, ativa: true });
    // CNPJ e dados da Receita das empresas clientes (a consulta foi há 12 dias).
    for (const emp of estado.empresas) {
        const [base, origem, semDados] = CNPJ_DAS_EMPRESAS[emp.id] ?? [];
        const [rn, re, rt] = RESPONSAVEIS[emp.id] ?? [];
        Object.assign(emp, camposCnpj(base ? cnpjDe(base) : null, { origem, comDados: !semDados, quando: iso(agora - 12 * 86_400_000) }),
            { responsavel_nome: rn ?? null, responsavel_email: re ?? null, responsavel_telefone: rt ?? null });
    }
    // Os avisos de CNPJ vão só para o Operador da conta (papel Dono); a demonstração não tem Operador na barra.
    const nomes = ["Ana Paula", "Bruno Melo", "Camila Dias", "Diego Alves", "Elisa Prado", "Fábio Nunes", "Gisele Moura",
        "Heitor Reis", "Isabela Farias", "João Pedro", "Karina Lopes", "Leandro Pires", "Mariana Teles", "Nelson Brito"];
    nomes.forEach((nome, i) => {
        const emp = empresas[i % empresas.length][0];
        estado.usuarios.push({
            id: `u-cli-${i}`, id_externo: `cli-${i}`, nome, email: `${nome.split(" ")[0].toLowerCase()}@cliente.exemplo.com`,
            perfil: "cliente", ativo: true, empresa_cliente_id: emp,
        });
    });
    const clientes = estado.usuarios.filter((u) => u.perfil === "cliente");
    const membrosDe = (fila) => estado.membros.filter((m) => m.fila_id === fila && m.ativo).map((m) => m.usuario_id);
    const nomeDe = (id) => estado.usuarios.find((u) => u.id === id)?.nome ?? null;
    const empresaDe = (id) => {
        const u = estado.usuarios.find((x) => x.id === id);
        return estado.empresas.find((e) => e.id === u?.empresa_cliente_id)?.nome ?? null;
    };

    // Horário útil aleatório nos últimos `dias` (seg–sex, 9h–18h, fuso -03).
    const instanteUtil = (dias) => {
        for (;;) {
            const ms = agora - Math.floor(r() * dias * 86_400_000);
            const local = new Date(ms - 3 * 3600_000);
            const dow = local.getUTCDay(), h = local.getUTCHours();
            // Mais volume de manhã (pico 10h–11h) e no começo da semana.
            const pesoHora = h >= 9 && h < 18 ? (h === 10 || h === 11 ? 1 : h === 14 || h === 15 ? 0.8 : 0.55) : 0;
            const pesoDia = dow === 1 ? 1 : dow >= 2 && dow <= 5 ? 0.8 : 0;
            if (r() < pesoHora * pesoDia)
                return ms;
        }
    };

    // ---------------------------------------------------------------- histórico de chamados
    const assuntos = {
        "cat-1": ["Convite não chegou", "Não consigo acessar", "Erro de permissão no painel", "Redefinir senha"],
        "cat-2": ["Como cadastrar prospecção", "Dúvida sobre agenda", "Onde vejo as atividades"],
        "cat-3": ["Relatório semanal vazio", "Atividades não aparecem", "Exportar relatório"],
        "cat-4": ["WhatsApp desconectou", "QR Code não lê", "Número bloqueado", "Mensagens não chegam"],
        "cat-5": ["Google Agenda não sincroniza", "Integração com CRM falhou"],
        "cat-6": ["IA não responde", "IA não lê os campos", "Trocar chave da IA"],
        "cat-7": ["Tela não carrega", "Erro ao salvar", "Lentidão no painel"],
        "cat-8": ["Sugestão de melhoria", "Outro assunto"],
    };
    const pesosCat = ["cat-4", "cat-4", "cat-4", "cat-1", "cat-1", "cat-3", "cat-3", "cat-2", "cat-2", "cat-6", "cat-6", "cat-5", "cat-7", "cat-8"];
    const prioridades = ["normal", "normal", "normal", "normal", "alta", "alta", "baixa", "urgente"];
    const historicos = [];

    for (let i = 0; i < 320; i++) {
        const catId = pick(pesosCat);
        const cat = estado.categorias.find((c) => c.id === catId);
        const cli = pick(clientes);
        const criado = instanteUtil(60);
        let nivel = cat.nivel_padrao;
        let fila = cat.fila_padrao_id;
        const prazoMin = { N1: 1440, N2: 2880, N3: 4320 }[nivel];
        const resp = pick(membrosDe(fila).length ? membrosDe(fila) : [EQUIPE.andre]);
        const primeira = criado + (10 + Math.floor(r() * (nivel === "N1" ? 120 : 300))) * 60_000;
        const idadeDias = (agora - criado) / 86_400_000;
        const escalado = r() < 0.12 && nivel !== "N3";
        // Resolução: a maioria dentro do prazo; ~11% estoura.
        const fracao = r() < 0.89 ? 0.15 + r() * 0.8 : 1.05 + r() * 0.9;
        let resolvido = criado + fracao * prazoMin * 60_000 * (24 / 9); // aproximação em horas corridas
        let status = "fechado";
        if (resolvido > agora || idadeDias < 1.2) {
            resolvido = null;
            status = pick(["novo", "em_atendimento", "em_atendimento", "aguardando_cliente"]);
        }
        else if (agora - resolvido < 5 * 86_400_000 && r() < 0.35)
            status = "resolvido";
        if (escalado) {
            nivel = nivel === "N1" ? "N2" : "N3";
            fila = nivel === "N2" ? "fila-intermediario" : "fila-avancado";
        }
        const vence = slaVence(criado, nivel);
        const t = {
            id: `h-${i}`, numero: 0, empresa_cliente_id: cli.empresa_cliente_id, aberto_por_id: cli.id,
            assunto: pick(assuntos[cat.id]), descricao: "Chamado do histórico de demonstração.", categoria_id: cat.id,
            nivel, fila_id: fila, status, prioridade: pick(prioridades),
            responsavel_id: status === "novo" ? null : resp, campos_extras: {}, origem: r() < 0.15 ? "api" : "tela",
            sla_inicio_em: iso(criado), sla_vence_em: iso(vence), sla_alerta_em: null,
            sla_pausado_em: status === "aguardando_cliente" ? iso(primeira) : null, consumidos: 0,
            sla_alerta_enviado: false, sla_vencido: resolvido ? resolvido > vence : agora > vence,
            primeira_resposta_em: status === "novo" ? null : iso(primeira), resolvido_em: resolvido ? iso(resolvido) : null,
            fechado_em: status === "fechado" && resolvido ? iso(resolvido + 2 * 86_400_000) : null,
            motivo_fechamento: status === "fechado" ? "confirmado_pelo_cliente" : null, reaberto_qtd: 0,
            criado_em: iso(criado), atualizado_em: iso(resolvido ?? primeira),
        };
        historicos.push(t);
        // Mensagens públicas do time (1 = resolvido no primeiro contato).
        const respostas = status === "novo" ? 0 : r() < 0.42 ? 1 : 2 + Math.floor(r() * 3);
        for (let k = 0; k < respostas; k++) {
            estado.mensagens.push({ id: `hm-${i}-${k}`, ticket_id: t.id, autor_id: resp, tipo: "publica",
                corpo: k === 0 ? "Olá! Estamos verificando." : "Atualização do atendimento.", corpo_mascarado: false,
                criado_em: iso(primeira + k * 3_600_000) });
        }
        // Mudanças de situação, para o histórico do chamado.
        const situacoes = status === "novo" ? [] : [["novo", "em_atendimento", iso(primeira)], ...(status === "aguardando_cliente" ? [["em_atendimento", "aguardando_cliente", iso(primeira)]] : []),
            ...(t.resolvido_em ? [["em_atendimento", "resolvido", t.resolvido_em]] : []), ...(t.fechado_em ? [["resolvido", "fechado", t.fechado_em]] : [])];
        situacoes.forEach(([de, para, criado_em], k) => estado.eventos.push({ id: `hs-${i}-${k}`, ticket_id: t.id, autor_id: para === "fechado" ? cli.id : resp, tipo: "status", de, para, dados: {}, criado_em }));
        if (escalado)
            estado.eventos.push({ id: `he-${i}`, ticket_id: t.id, autor_id: resp, tipo: "nivel", de: cat.nivel_padrao, para: nivel, dados: {}, criado_em: iso(primeira) });
    }
    // Numera em ordem de criação, antes dos chamados de exemplo.
    historicos.sort((a, b) => a.criado_em.localeCompare(b.criado_em)).forEach((t, k) => (t.numero = k + 1));
    const deslocamento = historicos.length;
    estado.tickets.forEach((t) => (t.numero += deslocamento));
    estado.ultimoNumero += deslocamento;
    estado.tickets.unshift(...historicos);

    // ---------------------------------------------------------------- avaliações de chamados
    const avaliacoes = [];
    const comentariosBons = ["Resolveram rápido, obrigado!", "Atendimento excelente.", "Muito atenciosos.", "Explicou tudo com calma.", null, null];
    const comentariosRuins = ["Demorou para responder.", "Precisei pedir de novo.", "Não resolveu de primeira.", null];
    const notaAleatoria = () => { const x = r(); return x < 0.55 ? 5 : x < 0.8 ? 4 : x < 0.9 ? 3 : x < 0.96 ? 2 : 1; };
    for (const t of historicos.filter((x) => x.status === "fechado" && r() < 0.62)) {
        const nota = t.sla_vencido ? Math.max(1, notaAleatoria() - 1) : notaAleatoria();
        avaliacoes.push({
            id: `av-t-${t.id}`, origem: "chamado", referencia: t.id, numero: t.numero, cliente_nome: nomeDe(t.aberto_por_id) ?? "",
            empresa: empresaDe(t.aberto_por_id), atendente_id: t.responsavel_id, atendente_nome: nomeDe(t.responsavel_id),
            fila_nome: estado.filas.find((f) => f.id === t.fila_id)?.nome ?? null, nota,
            nps: r() < 0.5 ? (nota >= 5 ? 9 + Math.floor(r() * 2) : nota === 4 ? 7 + Math.floor(r() * 2) : Math.floor(r() * 7)) : null,
            comentario: nota >= 4 ? pick(comentariosBons) : pick(comentariosRuins), criado_em: t.fechado_em,
        });
    }

    // ---------------------------------------------------------------- histórico de chats
    const chats = [];
    const mensagensChat = [];
    const atendentesChat = [EQUIPE.andre, EQUIPE.juliana, EQUIPE.marcos, EQUIPE.patricia];
    for (let i = 0; i < 280; i++) {
        const cli = pick(clientes);
        const entrada = instanteUtil(60);
        const espera = (0.3 + r() * (r() < 0.8 ? 4 : 14)) * 60_000;
        const abandonou = r() < 0.08;
        const at = pick(atendentesChat);
        const atendido = abandonou ? null : entrada + espera;
        const duracao = (3 + r() * 22) * 60_000;
        const fim = abandonou ? entrada + espera : atendido + duracao;
        const fila = pick(["fila-basico", "fila-basico", "fila-intermediario"]);
        const c = {
            id: `hc-${i}`, numero: i + 1, cliente_id: cli.id, fila_id: fila, atendente_id: abandonou ? null : at,
            status: abandonou ? "abandonado" : "encerrado", entrou_fila_em: iso(entrada), atendido_em: atendido ? iso(atendido) : null,
            encerrado_em: iso(fim), criado_em: iso(entrada - 60_000), nota: null, comentario_nota: null,
            ticket_id: !abandonou && r() < 0.1 ? pick(historicos).id : null, bot_passo: null, bot_respostas: {}, lida_atendente_ate: iso(fim),
        };
        if (!abandonou && r() < 0.68) {
            c.nota = notaAleatoria();
            c.comentario_nota = c.nota >= 4 ? pick(comentariosBons) : pick(comentariosRuins);
            avaliacoes.push({
                id: `av-c-${c.id}`, origem: "chat", referencia: c.id, numero: c.numero, cliente_nome: cli.nome, empresa: empresaDe(cli.id),
                atendente_id: at, atendente_nome: nomeDe(at), fila_nome: estado.filas.find((f) => f.id === fila)?.nome ?? null,
                nota: c.nota, nps: null, comentario: c.comentario_nota, criado_em: c.encerrado_em,
            });
        }
        chats.push(c);
    }
    // Atendimentos que o chatbot resolveu sozinho (deflexão).
    const botResolvidos = Array.from({ length: 120 }, () => ({ em: iso(instanteUtil(60)) }));

    // Fila ao vivo: dois clientes esperando e um em atendimento com o André.
    const aoVivo = [
        ["u-cli-1", "fila-basico", "espera", null, 4],
        ["u-cli-6", "fila-intermediario", "espera", null, 2],
        ["u-cli-3", "fila-basico", "em_atendimento", EQUIPE.andre, 9],
    ];
    aoVivo.forEach(([cli, fila, status, at, min], k) => {
        const entrada = agora - min * 60_000;
        const c = {
            id: `chat-vivo-${k}`, numero: 281 + k, cliente_id: cli, fila_id: fila, atendente_id: at, status,
            entrou_fila_em: iso(entrada), atendido_em: at ? iso(entrada + 60_000) : null, encerrado_em: null, criado_em: iso(entrada - 60_000),
            nota: null, comentario_nota: null, ticket_id: null, bot_passo: null, bot_respostas: {}, lida_atendente_ate: null,
        };
        chats.push(c);
        const nome = nomeDe(cli);
        mensagensChat.push({ id: `mv-${k}-0`, chat_id: c.id, autor: "bot", autor_nome: "Assistente", texto: "Olá! Sou o assistente virtual do Grupo Silva. Sobre o que você quer falar?", criado_em: iso(entrada - 50_000) }, { id: `mv-${k}-1`, chat_id: c.id, autor: "cliente", autor_nome: nome, texto: k === 1 ? "Integração com a agenda" : "WhatsApp comercial", criado_em: iso(entrada - 30_000) }, { id: `mv-${k}-2`, chat_id: c.id, autor: "sistema", autor_nome: null, texto: "Cliente entrou na fila de atendimento.", criado_em: iso(entrada) }, { id: `mv-${k}-3`, chat_id: c.id, autor: "cliente", autor_nome: nome, texto: k === 1 ? "Os eventos não aparecem no Google Agenda desde ontem." : "Meu WhatsApp desconectou e não consigo ler o QR Code.", criado_em: iso(entrada + 20_000) });
        if (at)
            mensagensChat.push({ id: `mv-${k}-4`, chat_id: c.id, autor: "atendente", autor_nome: nomeDe(at), texto: "Oi! Vou te ajudar. Você está usando o celular cadastrado?", criado_em: iso(entrada + 90_000) });
    });

    // ---------------------------------------------------------------- acessos
    const logAcessos = Array.from({ length: 70 }, (_, i) => {
        const u = pick(estado.usuarios.filter((x) => x.ativo));
        const ok = r() > 0.06;
        return {
            id: `log-${i}`, usuario_id: u.id, usuario_nome: u.nome, perfil: u.perfil, acao: ok ? pick(["Login (SSO)", "Login (SSO)", "Renovação de sessão"]) : "Tentativa recusada (token expirado)",
            ip: `177.${Math.floor(r() * 255)}.${Math.floor(r() * 255)}.${Math.floor(r() * 255)}`,
            dispositivo: pick(["Chrome · Windows", "Edge · Windows", "Safari · iPhone", "Chrome · Android"]), criado_em: iso(instanteUtil(14)), sucesso: ok,
        };
    }).sort((a, b) => b.criado_em.localeCompare(a.criado_em));

    // FAQ real do Grupo Silva (dados/faq-grupo-silva.json), o mesmo arquivo importado no banco.
    const produtos = FAQ.produtos.map((p) => ({ id: `prod-${p.id_externo}`, id_externo: p.id_externo, nome: p.nome, descricao: p.descricao, ativo: true, ordem: p.ordem }));
    const artigos = FAQ.artigos.map((a) => ({
        id: `art-${a.codigo}`, codigo: a.codigo, titulo: a.titulo, resposta: a.resposta, secao: a.secao, url: null, categoria_id: null,
        palavras_chave: a.palavras_chave, produtos: a.produtos.map((p) => `prod-${p}`), ordem: a.ordem, publicado: a.publicado, a_validar: a.a_validar,
        visualizacoes: a.publicado ? 5 + Math.floor(r() * 120) : 0, util: a.publicado ? 60 + Math.floor(r() * 38) : null,
    }));
    // Carla (Empresa Demonstração) tem só a Terceirização Comercial; Bruno (Loja Exemplo), a Terceirização + Marketing.
    const produtosDaEmpresa = { [estado.empresas[0].id]: ["prod-terceirizacao"], [estado.empresas[1].id]: ["prod-terceirizacao_marketing"] };

    const chatbot = {
        id: "bot-1", nome: "Triagem do suporte", ativo: true, canal: "chat", inicio: "b-boas-vindas", atualizado_em: iso(agora - 5 * 86_400_000),
        blocos: [
            { id: "b-boas-vindas", tipo: "menu", texto: "Olá! Sou o assistente virtual do Grupo Silva. Sobre o que você quer falar?", opcoes: [
                    { rotulo: "WhatsApp comercial", proximo: "b-whats" },
                    { rotulo: "Acesso à plataforma", proximo: "b-acesso" },
                    { rotulo: "Relatórios", proximo: "b-relatorio" },
                    { rotulo: "Falar com um consultor", proximo: "b-nome" },
                ] },
            { id: "b-whats", tipo: "artigo", texto: "Veja o que fazer quando o número cai:", artigo_id: "art-C-65", proximo: "b-resolveu" },
            { id: "b-acesso", tipo: "artigo", texto: "Veja como resolver o acesso:", artigo_id: "art-C-71", proximo: "b-resolveu" },
            { id: "b-relatorio", tipo: "artigo", texto: "Sobre o relatório semanal:", artigo_id: "art-C-75", proximo: "b-resolveu" },
            { id: "b-resolveu", tipo: "menu", texto: "Isso resolveu?", opcoes: [
                    { rotulo: "Sim, resolveu", proximo: "b-fim" },
                    { rotulo: "Não, quero falar com alguém", proximo: "b-nome" },
                    { rotulo: "Prefiro abrir um chamado", proximo: "b-chamado" },
                ] },
            { id: "b-nome", tipo: "pergunta", texto: "Antes de te passar para um consultor: qual é o seu telefone com DDD?", variavel: "telefone", proximo: "b-transferir" },
            { id: "b-transferir", tipo: "transferir", texto: "Pronto! Já te coloquei na fila. Um consultor vai te atender em instantes.", fila_id: "fila-basico" },
            { id: "b-chamado", tipo: "abrir_chamado", texto: "Certo! Vou abrir um chamado para o time acompanhar.", categoria_id: "cat-8" },
            { id: "b-fim", tipo: "encerrar", texto: "Que bom! Se precisar, é só chamar." },
        ],
    };

    const papelDoUsuario = {
        [EQUIPE.gabriela]: "papel-dono", [EQUIPE.patricia]: "papel-atendente", [EQUIPE.andre]: "papel-atendente",
        [EQUIPE.juliana]: "papel-atendente", [EQUIPE.marcos]: "papel-atendente", [EQUIPE.rafael]: "papel-atendente",
    };

    const aba = dadosDosClientes(estado, agora);
    return {
        ...aba,
        papeis: PAPEIS.map((p) => ({ ...p, permissoes: [...p.permissoes] })),
        papelDoUsuario,
        cargos: CARGOS.map((c) => ({ ...c })),
        cargosDoUsuario: structuredClone(CARGOS_DO_USUARIO),
        contatos: contatosIniciais({
            clientes: estado.usuarios.filter((u) => u.perfil === "cliente"),
            equipe: [EQUIPE.andre, EQUIPE.gabriela, EQUIPE.marcos, EQUIPE.juliana].map((id) => estado.usuarios.find((u) => u.id === id)),
            pmsDoCliente: (clienteId) => aba.carteira[estado.usuarios.find((u) => u.id === clienteId)?.empresa_cliente_id] ?? [],
        }),
        status: { [EQUIPE.andre]: "online", [EQUIPE.juliana]: "online", [EQUIPE.marcos]: "pausa", [EQUIPE.patricia]: "online", [EQUIPE.gabriela]: "offline", [EQUIPE.rafael]: "offline" },
        pausaMotivo: { [EQUIPE.marcos]: "Almoço" },
        pausas: [{ id: "pausa-1", usuario_id: EQUIPE.marcos, motivo: "Almoço", inicio: iso(agora - 25 * 60_000), fim: null }],
        chats, mensagensChat, ultimoChat: chats.length, chatbots: [chatbot], avaliacoes, artigos, produtos, produtosDaEmpresa, logAcessos,
        politicas: {
            "cliente.ver_historico_status": true,
            "cliente.ver_prazo": true,
            "cliente.pode_encerrar": false,
            "avaliacao.chamado_ao_finalizar": true,
            "avaliacao.chat_ao_finalizar": true,
            "avaliacao.nps": true,
            "avaliacao.dias_para_responder": 7,
            "atendente.pode_transferir_chat": true,
            "geral.atribuicao_automatica": "desativada",
            "geral.mensagem_finalizacao": "Chamado finalizado. Obrigado por falar com a gente!",
            "atendente.justificar_prazo_vencido": true,
            "atendente.email_ao_ser_atribuido": true,
            "email.notificar_criacao": true,
            "email.notificar_resposta": true,
            "email.notificar_status": true,
            "email.notificar_resolvido": true,
        },
        configChat: {
            ativo: true, cor: "#1f5fbf", titulo: "Fale com o suporte", saudacao: "Olá! Como podemos ajudar?", posicao: "direita",
            chatbot_id: "bot-1", mensagem_offline: "Nosso time atende de segunda a sexta, das 9h às 18h. Deixe sua mensagem que respondemos assim que possível.",
            horario_inicio: "09:00", horario_fim: "18:00", dias: [1, 2, 3, 4, 5], limite_chats_por_atendente: 3, avaliacao_ao_final: true,
            motivos_pausa: ["Almoço", "Reunião", "Treinamento", "Pausa rápida"],
        },
        conta: {
            nome: "Grupo Silva", responsavel: "Felipe Silva", email: "suporte@exemplo.com", telefone: "(11) 0000-0000", site: "https://exemplo.com",
            segmento: "Software e Cloud", colaboradores: "10 a 49", idioma: "Português (Brasil)", fuso: "America/Sao_Paulo", formato_data: "DD/MM/AAAA",
            marca_cor: "#1f5fbf", marca_logo_url: "",
            // Ficha da conta assinante (GET /conta): CNPJ, dados da Receita, nicho e responsável.
            nicho: "Software e Cloud",
            ...camposCnpj(cnpjDe("123456780001"), { quando: iso(agora - 5 * 86_400_000) }),
            responsavel_nome: "Felipe Silva", responsavel_email: "felipe@exemplo.com", responsavel_telefone: "(11) 3000-0000",
        },
        relatoriosPersonalizados: [
            { id: "rp-1", nome: "Chamados por empresa (30 dias)", fonte: "chamados", agrupar_por: "empresa", metrica: "quantidade", periodo_dias: 30, visualizacao: "grafico", criado_em: iso(agora - 3 * 86_400_000) },
        ],
        botResolvidos,
        ultimaSimulacao: 0,
        email: {
            endereco_entrada: "suporte@grupo-silva.exemplo.com", remetente_nome: "Suporte Grupo Silva", remetente_endereco: "nao-responda@grupo-silva.exemplo.com",
            assinatura: "Equipe de Suporte · Grupo Silva", provedor: "Resend (a definir)", conectado: false,
        },
        emailsRecebidos: Array.from({ length: 24 }, (_, i) => {
            const t = pick(historicos);
            const res = pick(["chamado_criado", "chamado_criado", "resposta_adicionada", "resposta_adicionada", "recusado"]);
            const cli = estado.usuarios.find((u) => u.id === t.aberto_por_id);
            return {
                id: `er-${i}`, de: res === "recusado" ? "promo@spam.exemplo.com" : cli.email,
                assunto: res === "resposta_adicionada" ? `Re: [#${t.numero}] ${t.assunto}` : res === "recusado" ? "Oferta imperdível" : t.assunto,
                recebido_em: iso(instanteUtil(10)), resultado: res,
                detalhe: res === "recusado" ? "Remetente na lista de bloqueio" : res === "chamado_criado" ? "Novo chamado aberto pelo e-mail" : "Resposta adicionada ao chamado",
                ticket_numero: res === "recusado" ? null : t.numero,
            };
        }).sort((a, b) => b.recebido_em.localeCompare(a.recebido_em)),
        // O que não virou chamado nem trâmite (GET /emails-recebidos, decisão 0028).
        emailsRecusados: Array.from({ length: 31 }, (_, i) => {
            const fechado = historicos.find((t) => t.status === "fechado" && t.numero > i);
            const [de, assunto, status, motivo, ticket] = [
                ["jorge.almeida@exemplo.com", "Cancelamento urgente", "recusado", "remetente_nao_cadastrado"],
                ["mailer-daemon@exemplo.com", "Delivery Status Notification (Failure)", "ignorado", "resposta_automatica"],
                ["financeiro@exemplo.com", "Cancelamento dos dois contratos", "recusado", "remetente_ambiguo"],
                ["carla@exemplo.com", `Re: [#${fechado.numero}] ${fechado.assunto}`, "ignorado", "chamado_fechado", fechado],
                ["diretoria@exemplo.com", null, "recusado", "remetente_nao_confirmado"],
                ["ferias@exemplo.com", "Resposta automática: Fora do escritório", "ignorado", "resposta_automatica"],
            ][i % 6];
            return { id: `rec-${i}`, de, assunto, status, motivo, motivo_texto: MOTIVOS_EMAIL[motivo], recebido_em: iso(agora - (40 + i * 1290) * 60_000),
                ticket: ticket ? { id: ticket.id, numero: ticket.numero, assunto: ticket.assunto } : null };
        }),
        emailsEnviados: Array.from({ length: 30 }, (_, i) => {
            const t = pick(historicos);
            const ev = pick(["chamado_aberto", "mensagem_publica", "resolvido", "aguardando_cliente", "sla_alerta"]);
            const cli = estado.usuarios.find((u) => u.id === t.aberto_por_id);
            return { id: `ee-${i}`, para: cli.email, assunto: `[#${t.numero}] ${t.assunto}`, evento: ev, enviado_em: iso(instanteUtil(10)),
                status: r() < 0.93 ? "enviado" : "falhou", ticket_numero: t.numero };
        }).sort((a, b) => b.enviado_em.localeCompare(a.enviado_em)),
        modelosEmail: [
            { evento: "chamado_aberto", rotulo: "Chamado aberto", assunto: "[#{{numero}}] Recebemos seu chamado", corpo: "Olá, {{cliente_nome}}! Recebemos o chamado #{{numero}} ({{assunto}}). Previsão de retorno: {{previsao}}.\n\n{{link}}", ativo: true },
            { evento: "mensagem_publica", rotulo: "Nova resposta do time", assunto: "[#{{numero}}] Nova resposta", corpo: "Olá, {{cliente_nome}}! Respondemos o seu chamado. Para responder, é só responder este e-mail.\n\n{{mensagem}}\n\n{{link}}", ativo: true },
            { evento: "aguardando_cliente", rotulo: "Aguardando o cliente", assunto: "[#{{numero}}] Precisamos de uma informação", corpo: "Olá, {{cliente_nome}}! Para continuar, precisamos da sua resposta.\n\n{{link}}", ativo: true },
            { evento: "resolvido", rotulo: "Chamado resolvido", assunto: "[#{{numero}}] Chamado resolvido", corpo: "Olá, {{cliente_nome}}! Resolvemos o seu chamado. Avalie o atendimento: {{link_avaliacao}}", ativo: true },
            { evento: "fechado_automaticamente", rotulo: "Encerrado automaticamente", assunto: "[#{{numero}}] Chamado encerrado", corpo: "O chamado foi encerrado por falta de resposta. Se precisar, abra um novo.", ativo: true },
            { evento: "atribuido", rotulo: "Atribuído ao atendente (interno)", assunto: "[#{{numero}}] Novo chamado para você", corpo: "O chamado #{{numero}} foi atribuído a você.\n\n{{link}}", ativo: true },
        ],
        tokensApi: [
            { id: "tok-1", nome: "Silva Connect (produção)", prefixo: "tk_live_a1b2", escopos: ["chamados:ler", "chamados:escrever", "clientes:escrever"], criado_em: iso(agora - 20 * 86_400_000), ultimo_uso_em: iso(agora - 3600_000), ativo: true },
            { id: "tok-2", nome: "Integração BI", prefixo: "tk_live_c3d4", escopos: ["relatorios:ler"], criado_em: iso(agora - 9 * 86_400_000), ultimo_uso_em: iso(agora - 2 * 86_400_000), ativo: true },
        ],
        webhooks: [
            { id: "wh-1", url: "https://silvaconnect.exemplo.com/webhooks/tickets", eventos: ["ticket.criado", "ticket.status_alterado", "ticket.resolvido"], ativo: true, criado_em: iso(agora - 15 * 86_400_000), ultimo_status: 200 },
        ],
        entregasWebhook: Array.from({ length: 18 }, (_, i) => ({
            id: `ew-${i}`, webhook_id: "wh-1", evento: pick(["ticket.criado", "ticket.status_alterado", "ticket.resolvido"]),
            status: r() < 0.9 ? 200 : 500, tentativas: 1, em: iso(instanteUtil(7)),
        })).sort((a, b) => b.em.localeCompare(a.em)),
        blacklist: [{ id: "bl-1", valor: "spam.exemplo.com", tipo: "dominio", motivo: "Envio de propaganda", criado_em: iso(agora - 12 * 86_400_000) }],
        ipsPermitidos: [],
        seguranca: { sessao_minutos: 60, exigir_2fa_admin: false, bloquear_apos_tentativas: 5 },
        inativos: { aguardando_cliente_dias: 5, resolvido_dias: 7, ativo: true },
    };
}

