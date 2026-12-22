// Meus documentos (desenho: docs/designs/meus-documentos.md, fase 1). Regras puras, sem banco e sem
// rede: quem pode o quê, nomes de pasta e de arquivo, árvore com contagem recursiva e ordem, e a
// conferência de ciclo ao mover. Usado pela API (servidor/rotas/documentos.js) e pelos testes.
import { PAPEL_DONO } from "./acesso.js";

export const NOME_PASTA_MAX = 120;
export const NOME_DOCUMENTO_MAX = 255;

export const TIPOS_EVENTO = [
    "pasta_criada", "pasta_renomeada", "pasta_movida", "pasta_lixeira", "pasta_restaurada", "pasta_apagada",
    "documento_criado", "documento_renomeado", "documento_movido", "documento_lixeira", "documento_restaurado", "documento_apagado",
];

// ---------------------------------------------------------------- permissões

/**
 * O que a sessão pode fazer com os documentos de uma empresa cliente.
 * - Token da conta (sistema): nada (as rotas respondem 403).
 * - Pessoa da empresa cliente: só na própria empresa; vê, baixa, sobe, renomeia, move e manda
 *   documentos para a lixeira. Não cria pasta, não vê a lixeira e não restaura.
 * - Equipe: documentos.gerenciar (ou ser o colaborador responsável pela empresa, ou o Dono) faz tudo
 *   menos apagar de vez; gerenciar implica ver. documentos.ver só vê (inclusive a lixeira).
 * - Apagar de vez: só o Dono ("Operador" nas telas).
 * @param c sessão ({ sistema, usuario: { id, perfil, papel, permissoes, empresaClienteId } })
 * @param empresa { id, colaborador_responsavel_id } (ou null)
 */
export function acessoDocumentos(c, empresa) {
    const nada = {
        mesmaEmpresa: false, cliente: false, responsavel: false, ver: false, enviar: false, organizarDocumentos: false,
        gerenciar: false, verLixeira: false, restaurar: false, criarPasta: false, apagarDeVez: false,
    };
    if (!c || c.sistema || !c.usuario)
        return nada;
    const u = c.usuario;
    if (u.perfil === "cliente") {
        const mesma = !!empresa && !!u.empresaClienteId && u.empresaClienteId === empresa.id;
        return { ...nada, mesmaEmpresa: mesma, cliente: true, ver: mesma, enviar: mesma, organizarDocumentos: mesma };
    }
    const permissoes = u.permissoes ?? [];
    const dono = u.papel === PAPEL_DONO;
    const responsavel = !!empresa && !!empresa.colaborador_responsavel_id && empresa.colaborador_responsavel_id === u.id;
    const gerenciar = dono || responsavel || permissoes.includes("documentos.gerenciar");
    const ver = gerenciar || permissoes.includes("documentos.ver");
    return {
        mesmaEmpresa: false, cliente: false, responsavel, ver, enviar: gerenciar, organizarDocumentos: gerenciar,
        gerenciar, verLixeira: ver, restaurar: gerenciar, criarPasta: gerenciar, apagarDeVez: dono,
    };
}

/** Resumo para as telas (snake_case), devolvido junto com a árvore. */
export function permissoesParaTela(a) {
    return {
        enviar: a.enviar, organizar: a.organizarDocumentos, criar_pasta: a.criarPasta, ver_lixeira: a.verLixeira,
        restaurar: a.restaurar, apagar_de_vez: a.apagarDeVez, responsavel: a.responsavel,
    };
}

// ---------------------------------------------------------------- nomes

const CONTROLE = /[\u0000-\u001f\u007f]/;

/**
 * Nome de pasta ou de documento: tira espaços das pontas e junta espaços repetidos.
 * Recusa vazio, "." e "..", caracteres de controle e "/" ou "\" (separadores de caminho no Drive e no disco).
 * Devolve { ok, valor } ou { ok: false, motivo }.
 */
export function validarNome(valor, { max = NOME_PASTA_MAX, rotulo = "o nome" } = {}) {
    if (typeof valor !== "string" || !valor.trim())
        return { ok: false, motivo: `Informe ${rotulo}.` };
    const v = valor.trim().replace(/\s+/g, " ");
    if (v === "." || v === "..")
        return { ok: false, motivo: "Nome inválido." };
    if (CONTROLE.test(v) || /[\\/]/.test(v))
        return { ok: false, motivo: "O nome não pode ter barras nem caracteres de controle." };
    if (v.length > max)
        return { ok: false, motivo: `O nome pode ter no máximo ${max} caracteres.` };
    return { ok: true, valor: v };
}

/** Mesmo nome sem diferenciar maiúsculas (igual ao índice único do banco, lower()). */
export const mesmoNome = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

// ---------------------------------------------------------------- árvore

const comparaNome = (a, b) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" }) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Ordem das pastas irmãs: as do modelo pela ordem do modelo (ordem_modelo), empate por nome; as
 * extras (ordem_modelo nulo) no fim, por nome.
 */
export function compararPastas(a, b) {
    const ma = a.ordem_modelo ?? null;
    const mb = b.ordem_modelo ?? null;
    if (ma !== null && mb === null)
        return -1;
    if (ma === null && mb !== null)
        return 1;
    if (ma !== null && mb !== null && ma !== mb)
        return ma - mb;
    return comparaNome(a, b);
}

const instante = (d) => (d instanceof Date ? d.toISOString() : d ?? null);

/**
 * Monta a árvore de pastas com os documentos de cada uma.
 * @param pastas [{ id, pai_id, nome, modelo_id, ordem_modelo, criado_em, ... }]
 * @param documentos [{ id, pasta_id, nome, criado_em, ... }] (só os que devem aparecer)
 * Cada pasta sai com { ...pasta, do_modelo, arquivos, ultimo_envio_em, documentos, subpastas }:
 * arquivos e ultimo_envio_em contam a pasta e todas as subpastas (recursivo).
 * Pasta cujo pai não está na lista (ex.: pai na lixeira) sobe para a raiz.
 */
export function montarArvore(pastas, documentos = []) {
    const nos = new Map();
    for (const p of pastas) {
        const { ordem_modelo: _o, ...resto } = p;
        nos.set(p.id, { ...resto, do_modelo: !!p.modelo_id, _ordem: p.ordem_modelo ?? null, arquivos: 0, ultimo_envio_em: null, documentos: [], subpastas: [] });
    }
    for (const d of documentos) {
        const no = nos.get(d.pasta_id);
        if (no)
            no.documentos.push(d);
    }
    const raiz = [];
    for (const no of nos.values()) {
        const pai = no.pai_id ? nos.get(no.pai_id) : null;
        (pai ? pai.subpastas : raiz).push(no);
    }
    const ordenar = (lista) => {
        lista.sort((a, b) => compararPastas({ ...a, ordem_modelo: a._ordem }, { ...b, ordem_modelo: b._ordem }));
        for (const no of lista) {
            no.documentos.sort((a, b) => comparaNome(a, b));
            ordenar(no.subpastas);
        }
    };
    ordenar(raiz);
    // Contagem recursiva (de baixo para cima).
    const visitados = new Set();
    const contar = (no) => {
        if (visitados.has(no.id))
            return; // proteção contra ciclo (o banco e a API já impedem)
        visitados.add(no.id);
        let total = no.documentos.length;
        let ultimo = null;
        for (const d of no.documentos) {
            const t = instante(d.criado_em);
            if (t && (!ultimo || t > ultimo))
                ultimo = t;
        }
        for (const f of no.subpastas) {
            contar(f);
            total += f.arquivos;
            if (f.ultimo_envio_em && (!ultimo || f.ultimo_envio_em > ultimo))
                ultimo = f.ultimo_envio_em;
        }
        no.arquivos = total;
        no.ultimo_envio_em = ultimo;
    };
    raiz.forEach(contar);
    const limpar = (no) => {
        delete no._ordem;
        no.subpastas.forEach(limpar);
        return no;
    };
    return raiz.map(limpar);
}

/** Árvore do modelo de pastas: [{ id, pai_id, nome, ordem, ... }] aninhada em subpastas, por ordem e nome. */
export function arvoreDoModelo(pastas) {
    const nos = new Map(pastas.map((p) => [p.id, { ...p, subpastas: [] }]));
    const raiz = [];
    for (const no of nos.values()) {
        const pai = no.pai_id ? nos.get(no.pai_id) : null;
        (pai ? pai.subpastas : raiz).push(no);
    }
    const ordenar = (lista) => {
        lista.sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || comparaNome(a, b));
        lista.forEach((no) => ordenar(no.subpastas));
        return lista;
    };
    return ordenar(raiz);
}

/** Ids da pasta e de todas as descendentes (lista plana de { id, pai_id }). */
export function idsDaSubarvore(pastas, raizId) {
    const filhos = new Map();
    for (const p of pastas) {
        if (!filhos.has(p.pai_id ?? null))
            filhos.set(p.pai_id ?? null, []);
        filhos.get(p.pai_id ?? null).push(p.id);
    }
    const ids = new Set([raizId]);
    const pilha = [raizId];
    while (pilha.length) {
        for (const f of filhos.get(pilha.pop()) ?? []) {
            if (!ids.has(f)) {
                ids.add(f);
                pilha.push(f);
            }
        }
    }
    return ids;
}

/**
 * Mover a pasta `origemId` para dentro de `destinoId` criaria um ciclo? (destino é a própria
 * pasta ou uma descendente dela). destinoId nulo = raiz, sempre válido.
 */
export function criaCiclo(pastas, origemId, destinoId) {
    if (!destinoId)
        return false;
    return idsDaSubarvore(pastas, origemId).has(destinoId);
}

/** Lista de nomes de empresas para mensagens de conflito ("A, B, C e mais 2"). */
export function listaDeNomes(nomes, max = 5) {
    const unicos = [...new Set(nomes)];
    if (unicos.length <= max)
        return unicos.join(", ");
    return `${unicos.slice(0, max).join(", ")} e mais ${unicos.length - max}`;
}
