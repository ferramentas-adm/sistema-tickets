// Configurações do Operador (escopo 9.3): filas e membros, categorias, políticas de SLA,
// calendários, turnos, feriados e respostas padrão.
// Desativar = PATCH { "ativa": false }. DELETE só onde não quebra histórico
// (membros, turnos, feriados e respostas padrão).
import { invalido, naoEncontrado } from "../../compartilhado/http.js";
import { comConta } from "../db.js";
import { ehTime, exigir, exigirPerm } from "../permissoes.js";
import { NIVEIS, PRIORIDADES, UUID } from "../util.js";

function converter(tx, nome, campo, valor) {
    if (valor === null) {
        if (campo.nulo)
            return null;
        throw invalido(nome, `${nome} não pode ser nulo.`);
    }
    const erro = (msg) => invalido(nome, msg);
    switch (campo.tipo) {
        case "texto":
            if (typeof valor !== "string" || !valor.trim())
                throw erro(`${nome} precisa ser texto.`);
            return valor.trim();
        case "uuid":
            if (typeof valor !== "string" || !UUID.test(valor))
                throw erro(`${nome} precisa ser um id.`);
            return valor;
        case "bool":
            if (typeof valor !== "boolean")
                throw erro(`${nome} precisa ser verdadeiro ou falso.`);
            return valor;
        case "int":
            if (!Number.isInteger(valor))
                throw erro(`${nome} precisa ser inteiro.`);
            return valor;
        case "nivel":
            if (!NIVEIS.includes(valor))
                throw erro(`${nome} precisa ser N1, N2 ou N3.`);
            return valor;
        case "prioridade":
            if (!PRIORIDADES.includes(valor))
                throw erro(`${nome} inválida.`);
            return valor;
        case "lista":
            if (!Array.isArray(valor))
                throw erro(`${nome} precisa ser uma lista.`);
            return tx.json(valor);
        case "hora":
            if (typeof valor !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(valor))
                throw erro(`${nome} precisa ser hh:mm.`);
            return valor;
        case "data":
            if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor))
                throw erro(`${nome} precisa ser AAAA-MM-DD.`);
            return valor;
        case "fuso":
            try {
                new Intl.DateTimeFormat("pt-BR", { timeZone: String(valor) });
            }
            catch {
                throw erro(`${nome} não é um fuso válido (ex.: America/Sao_Paulo).`);
            }
            return valor;
    }
}

function lerCampos(tx, corpo, campos, criando) {
    const dados = {};
    for (const [nome, campo] of Object.entries(campos)) {
        if (corpo[nome] === undefined) {
            if (criando && campo.obrigatorio)
                throw invalido(nome, `O campo ${nome} é obrigatório.`);
            continue;
        }
        dados[nome] = converter(tx, nome, campo, corpo[nome]);
    }
    if (!criando && Object.keys(dados).length === 0)
        throw invalido("corpo", "Nenhum campo para alterar.");
    return dados;
}

export const RECURSOS = {
    filas: {
        tabela: "filas",
        campos: { nome: { tipo: "texto", obrigatorio: true }, nivel: { tipo: "nivel", obrigatorio: true }, ativa: { tipo: "bool" } },
        ordem: "nivel, nome",
        leituraPeloTime: true,
    },
    categorias: {
        tabela: "categorias",
        campos: {
            nome: { tipo: "texto", obrigatorio: true },
            descricao: { tipo: "texto", nulo: true },
            nivel_padrao: { tipo: "nivel", obrigatorio: true },
            fila_padrao_id: { tipo: "uuid", obrigatorio: true },
            campos_extras_schema: { tipo: "lista" },
            artigos_sugeridos: { tipo: "lista" },
            prioridade_padrao: { tipo: "prioridade", nulo: true },
            prioridade_cliente_top: { tipo: "prioridade", nulo: true },
            ordem: { tipo: "int" },
            ativa: { tipo: "bool" },
        },
        ordem: "ordem, nome",
    },
    "politicas-sla": {
        tabela: "politicas_sla",
        campos: {
            nivel: { tipo: "nivel", obrigatorio: true },
            prioridade: { tipo: "prioridade", nulo: true },
            prazo_resolucao_min: { tipo: "int", obrigatorio: true },
            prazo_primeira_resposta_min: { tipo: "int", nulo: true },
            alerta_percentual: { tipo: "int" },
            calendario_id: { tipo: "uuid", obrigatorio: true },
            ativa: { tipo: "bool" },
        },
        ordem: "nivel, prioridade nulls first",
        leituraPeloTime: true,
    },
    calendarios: {
        tabela: "calendarios",
        campos: { nome: { tipo: "texto", obrigatorio: true }, fuso: { tipo: "fuso" }, padrao: { tipo: "bool" } },
        ordem: "padrao desc, nome",
    },
    feriados: {
        tabela: "feriados",
        campos: {
            calendario_id: { tipo: "uuid", obrigatorio: true },
            data: { tipo: "data", obrigatorio: true },
            descricao: { tipo: "texto", obrigatorio: true },
            recorrente_anual: { tipo: "bool" },
        },
        ordem: "data",
        podeApagar: true,
    },
    "respostas-padrao": {
        tabela: "respostas_padrao",
        campos: {
            titulo: { tipo: "texto", obrigatorio: true },
            corpo: { tipo: "texto", obrigatorio: true },
            categoria_id: { tipo: "uuid", nulo: true },
            ativa: { tipo: "bool" },
        },
        ordem: "titulo",
        leituraPeloTime: true,
        podeApagar: true,
    },
};

const ORDENS = {
    "nivel, nome": (tx) => tx `nivel, nome`,
    "ordem, nome": (tx) => tx `ordem, nome`,
    "nivel, prioridade nulls first": (tx) => tx `nivel, prioridade nulls first`,
    "padrao desc, nome": (tx) => tx `padrao desc, nome`,
    "data": (tx) => tx `data`,
    "titulo": (tx) => tx `titulo`,
};

export async function listarRecurso(c, nome, url) {
    const r = RECURSOS[nome];
    if (r.leituraPeloTime)
        exigir(ehTime(c));
    else
        exigirPerm(c, "admin.estrutura");
    const calendario = url.searchParams.get("calendario_id");
    if (calendario && !UUID.test(calendario))
        throw invalido("calendario_id", "calendario_id inválido.");
    return await comConta(c.contaId, async (tx) => {
        const dados = await tx `
      select * from tickets.${tx(r.tabela)}
      where true ${nome === "feriados" && calendario ? tx `and calendario_id = ${calendario}` : tx ``}
      order by ${ORDENS[r.ordem](tx)}`;
        return { dados };
    });
}

export async function criarRecurso(c, nome, corpo) {
    const r = RECURSOS[nome];
    exigirPerm(c, "admin.estrutura");
    return await comConta(c.contaId, async (tx) => {
        const dados = lerCampos(tx, corpo, r.campos, true);
        if (nome === "calendarios" && dados.padrao === true) {
            await tx `update tickets.calendarios set padrao = false where padrao`;
        }
        const [linha] = await tx `
      insert into tickets.${tx(r.tabela)} ${tx({ ...dados, conta_id: c.contaId })} returning *`;
        return { status: 201, corpo: linha };
    });
}

export async function alterarRecurso(c, nome, id, corpo) {
    const r = RECURSOS[nome];
    exigirPerm(c, "admin.estrutura");
    return await comConta(c.contaId, async (tx) => {
        const dados = lerCampos(tx, corpo, r.campos, false);
        if (nome === "calendarios" && dados.padrao === true) {
            await tx `update tickets.calendarios set padrao = false where padrao and id <> ${id}`;
        }
        const [linha] = await tx `update tickets.${tx(r.tabela)} set ${tx(dados)} where id = ${id} returning *`;
        if (!linha)
            throw naoEncontrado();
        return linha;
    });
}

export async function apagarRecurso(c, nome, id) {
    const r = RECURSOS[nome];
    exigirPerm(c, "admin.estrutura");
    if (!r.podeApagar)
        throw naoEncontrado("Rota não encontrada.");
    return await comConta(c.contaId, async (tx) => {
        const [linha] = await tx `delete from tickets.${tx(r.tabela)} where id = ${id} returning id`;
        if (!linha)
            throw naoEncontrado();
        return { status: 204, corpo: null };
    });
}

// ---------------------------------------------------------------- membros de fila

export async function listarMembros(c, filaId) {
    exigir(ehTime(c));
    return await comConta(c.contaId, async (tx) => {
        const [f] = await tx `select id from tickets.filas where id = ${filaId}`;
        if (!f)
            throw naoEncontrado("Fila não encontrada.");
        const dados = await tx `
      select u.id, u.nome, u.email, u.perfil, fm.ativo
      from tickets.fila_membros fm join tickets.usuarios u on u.id = fm.usuario_id
      where fm.fila_id = ${filaId} order by u.nome`;
        return { dados };
    });
}

export async function adicionarMembro(c, filaId, corpo) {
    exigirPerm(c, "admin.estrutura");
    const usuarioId = corpo.usuario_id;
    if (typeof usuarioId !== "string" || !UUID.test(usuarioId))
        throw invalido("usuario_id", "usuario_id inválido.");
    return await comConta(c.contaId, async (tx) => {
        const [f] = await tx `select id from tickets.filas where id = ${filaId}`;
        if (!f)
            throw naoEncontrado("Fila não encontrada.");
        const [u] = await tx `select perfil from tickets.usuarios where id = ${usuarioId} and ativo`;
        if (!u || u.perfil === "cliente")
            throw invalido("usuario_id", "Membro precisa ser alguém ativo da equipe.");
        const [m] = await tx `
      insert into tickets.fila_membros (conta_id, fila_id, usuario_id, ativo)
      values (${c.contaId}, ${filaId}, ${usuarioId}, true)
      on conflict (fila_id, usuario_id) do update set ativo = true
      returning fila_id, usuario_id, ativo`;
        return { status: 201, corpo: m };
    });
}

export async function removerMembro(c, filaId, usuarioId) {
    exigirPerm(c, "admin.estrutura");
    return await comConta(c.contaId, async (tx) => {
        const [m] = await tx `delete from tickets.fila_membros where fila_id = ${filaId} and usuario_id = ${usuarioId} returning usuario_id`;
        if (!m)
            throw naoEncontrado("Membro não encontrado.");
        return { status: 204, corpo: null };
    });
}

// ---------------------------------------------------------------- turnos do calendário

const CAMPOS_TURNO = {
    dia_semana: { tipo: "int", obrigatorio: true },
    inicio: { tipo: "hora", obrigatorio: true },
    fim: { tipo: "hora", obrigatorio: true },
};

export async function listarTurnos(c, calendarioId) {
    exigirPerm(c, "admin.estrutura");
    return await comConta(c.contaId, async (tx) => {
        const [cal] = await tx `select id from tickets.calendarios where id = ${calendarioId}`;
        if (!cal)
            throw naoEncontrado("Calendário não encontrado.");
        const dados = await tx `
      select id, dia_semana, to_char(inicio, 'HH24:MI') as inicio, to_char(fim, 'HH24:MI') as fim
      from tickets.calendario_turnos where calendario_id = ${calendarioId} order by dia_semana, inicio`;
        return { dados };
    });
}

export async function criarTurno(c, calendarioId, corpo) {
    exigirPerm(c, "admin.estrutura");
    return await comConta(c.contaId, async (tx) => {
        const dados = lerCampos(tx, corpo, CAMPOS_TURNO, true);
        if (dados.dia_semana < 0 || dados.dia_semana > 6) {
            throw invalido("dia_semana", "dia_semana vai de 0 (domingo) a 6 (sábado).");
        }
        if (dados.fim <= dados.inicio)
            throw invalido("fim", "fim precisa ser depois do início.");
        const [cal] = await tx `select id from tickets.calendarios where id = ${calendarioId}`;
        if (!cal)
            throw naoEncontrado("Calendário não encontrado.");
        const [t] = await tx `
      insert into tickets.calendario_turnos ${tx({ ...dados, conta_id: c.contaId, calendario_id: calendarioId })}
      returning id, dia_semana, to_char(inicio, 'HH24:MI') as inicio, to_char(fim, 'HH24:MI') as fim`;
        return { status: 201, corpo: t };
    });
}

export async function apagarTurno(c, calendarioId, turnoId) {
    exigirPerm(c, "admin.estrutura");
    return await comConta(c.contaId, async (tx) => {
        const [t] = await tx `
      delete from tickets.calendario_turnos where id = ${turnoId} and calendario_id = ${calendarioId} returning id`;
        if (!t)
            throw naoEncontrado("Turno não encontrado.");
        return { status: 204, corpo: null };
    });
}

