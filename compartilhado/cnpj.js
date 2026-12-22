// CNPJ (desenho: docs/designs/cadastro-cnpj.md). Regras puras, sem banco e sem rede:
// formato (numérico e alfanumérico, IN RFB 2.229/2024), dígitos verificadores, máscara, raiz,
// conversão da resposta da BrasilAPI para a lista fixa de campos guardados, tratamento de
// MEI e empresário individual (LGPD), situação regular/irregular, resumo público e a regra de
// conferência do CNPJ que o cliente final informa ao entrar com o código.
// Usado pela API (servidor/cnpj.js), pelas telas (máscara e conferência local) e pela demonstração.

const FORMATO = /^[0-9A-Z]{12}[0-9]{2}$/;
const PESOS_1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const PESOS_2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

/** Remove pontuação e espaços e passa para maiúsculas. Não confere nada. */
export function limparCnpj(entrada) {
    return typeof entrada === "string" ? entrada.toUpperCase().replace(/[^0-9A-Z]/g, "") : "";
}

/** Valor de cada caractere no cálculo do dígito: código ASCII − 48 (vale para números e letras). */
function valor(ch) {
    return ch.charCodeAt(0) - 48;
}

function digito(base, pesos) {
    let soma = 0;
    for (let i = 0; i < pesos.length; i++)
        soma += valor(base[i]) * pesos[i];
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
}

/** Calcula os 2 dígitos verificadores dos 12 primeiros caracteres. */
export function digitosCnpj(base12) {
    const d1 = digito(base12, PESOS_1);
    const d2 = digito(base12 + d1, PESOS_2);
    return `${d1}${d2}`;
}

/** CNPJ normalizado (14 caracteres) se o formato e os dígitos conferem; senão null. */
export function normalizarCnpj(entrada) {
    const n = limparCnpj(entrada);
    if (!FORMATO.test(n))
        return null;
    // 14 caracteres iguais passam no cálculo, mas não existem.
    if (/^(.)\1{13}$/.test(n))
        return null;
    return digitosCnpj(n.slice(0, 12)) === n.slice(12) ? n : null;
}

export function cnpjValido(entrada) {
    return normalizarCnpj(entrada) !== null;
}

/** "12ABC34501DE35" → "12.ABC.345/01DE-35". Aceita parcial (máscara enquanto digita). */
export function formatarCnpj(entrada) {
    const n = limparCnpj(entrada).slice(0, 14);
    const partes = [n.slice(0, 2), n.slice(2, 5), n.slice(5, 8), n.slice(8, 12), n.slice(12, 14)];
    let s = partes[0];
    if (partes[1])
        s += `.${partes[1]}`;
    if (partes[2])
        s += `.${partes[2]}`;
    if (partes[3])
        s += `/${partes[3]}`;
    if (partes[4])
        s += `-${partes[4]}`;
    return s;
}

/** Os 8 primeiros caracteres: iguais na matriz e nas filiais. */
export function raizCnpj(cnpj) {
    return limparCnpj(cnpj).slice(0, 8);
}

// ---------------------------------------------------------------- situação

export const SITUACOES_IRREGULARES = ["BAIXADA", "INAPTA", "SUSPENSA", "NULA"];

/** "regular" (ATIVA), "irregular" (baixada, inapta, suspensa ou nula) ou null (desconhecida). */
export function classificarSituacao(situacao) {
    const s = typeof situacao === "string" ? situacao.trim().toUpperCase() : "";
    if (!s)
        return null;
    if (s === "ATIVA")
        return "regular";
    return SITUACOES_IRREGULARES.includes(s) ? "irregular" : null;
}

// ---------------------------------------------------------------- dados da Receita

/** Natureza jurídica 213-5 (Empresário Individual): o nome e o endereço costumam ser da pessoa. */
const NATUREZA_EMPRESARIO_INDIVIDUAL = "2135";

/** MEI ou empresário individual: CPF no nome e dados de contato da pessoa física. */
export function ehPessoaFisica(dados) {
    const codigo = String(dados?.natureza_juridica_codigo ?? "").replace(/\D/g, "");
    return dados?.mei === true || codigo === NATUREZA_EMPRESARIO_INDIVIDUAL;
}

/** Troca o CPF que aparece no nome (formatado ou não) por ***.***.***-**. */
export function mascararCpfNoNome(nome) {
    if (typeof nome !== "string")
        return nome ?? null;
    return nome.replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "***.***.***-**");
}

const textoOuNulo = (v, max = 300) => {
    if (v === undefined || v === null)
        return null;
    const s = String(v).trim();
    return s ? s.slice(0, max) : null;
};

function dataIso(v) {
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(v))
        return null;
    return v.slice(0, 10);
}

/**
 * Lista fixa de campos guardados (nas contas, nas empresas clientes e no cache). Nada fora dela.
 * MEI e empresário individual: CPF mascarado no nome; sem telefone, e-mail e endereço
 * (fica só município, UF e CEP).
 */
export function camposDaReceita(bruto) {
    const pf = ehPessoaFisica(bruto);
    const endereco = bruto?.endereco ?? {};
    const dados = {
        cnpj: normalizarCnpj(bruto?.cnpj) ?? limparCnpj(bruto?.cnpj),
        razao_social: textoOuNulo(pf ? mascararCpfNoNome(bruto?.razao_social) : bruto?.razao_social),
        nome_fantasia: textoOuNulo(pf ? mascararCpfNoNome(bruto?.nome_fantasia) : bruto?.nome_fantasia),
        situacao_cadastral: textoOuNulo(bruto?.situacao_cadastral, 40)?.toUpperCase() ?? null,
        situacao_em: dataIso(bruto?.situacao_em),
        cnae_principal: bruto?.cnae_codigo ? { codigo: String(bruto.cnae_codigo), descricao: textoOuNulo(bruto.cnae_descricao) } : null,
        porte: textoOuNulo(bruto?.porte, 80),
        capital_social: Number.isFinite(Number(bruto?.capital_social)) && bruto?.capital_social !== null && bruto?.capital_social !== "" ? Number(bruto.capital_social) : null,
        natureza_juridica: textoOuNulo(bruto?.natureza_juridica, 200),
        natureza_juridica_codigo: textoOuNulo(bruto?.natureza_juridica_codigo, 10),
        mei: bruto?.mei === true,
        endereco: pf
            ? { municipio: textoOuNulo(endereco.municipio), uf: textoOuNulo(endereco.uf, 2), cep: textoOuNulo(endereco.cep, 9) }
            : {
                logradouro: textoOuNulo(endereco.logradouro), numero: textoOuNulo(endereco.numero, 20),
                complemento: textoOuNulo(endereco.complemento), bairro: textoOuNulo(endereco.bairro),
                municipio: textoOuNulo(endereco.municipio), uf: textoOuNulo(endereco.uf, 2), cep: textoOuNulo(endereco.cep, 9),
            },
        telefone_receita: pf ? null : textoOuNulo(bruto?.telefone, 40),
        email_receita: pf ? null : textoOuNulo(bruto?.email, 200)?.toLowerCase() ?? null,
    };
    return dados;
}

/** Converte a resposta da BrasilAPI (GET /api/cnpj/v1/{cnpj}) para a lista fixa de campos. */
export function dadosDaBrasilApi(r) {
    const tipoLogradouro = textoOuNulo(r?.descricao_tipo_de_logradouro);
    const logradouro = textoOuNulo(r?.logradouro);
    const natureza = textoOuNulo(r?.natureza_juridica);
    return camposDaReceita({
        cnpj: r?.cnpj,
        razao_social: r?.razao_social,
        nome_fantasia: r?.nome_fantasia,
        situacao_cadastral: r?.descricao_situacao_cadastral,
        situacao_em: r?.data_situacao_cadastral,
        cnae_codigo: r?.cnae_fiscal,
        cnae_descricao: r?.cnae_fiscal_descricao,
        porte: r?.porte ?? r?.descricao_porte,
        capital_social: r?.capital_social,
        natureza_juridica: natureza,
        natureza_juridica_codigo: r?.codigo_natureza_juridica ?? natureza?.match(/^(\d{3})-?(\d)/)?.slice(1).join(""),
        mei: r?.opcao_pelo_mei === true,
        telefone: r?.ddd_telefone_1,
        email: r?.email,
        endereco: {
            logradouro: tipoLogradouro && logradouro && !logradouro.toUpperCase().startsWith(tipoLogradouro.toUpperCase())
                ? `${tipoLogradouro} ${logradouro}` : logradouro,
            numero: r?.numero, complemento: r?.complemento, bairro: r?.bairro,
            municipio: r?.municipio, uf: r?.uf, cep: r?.cep,
        },
    });
}

/**
 * Consulta falsa, sem rede (CNPJ_PROVEDOR=falso, testes e demonstração). Determinística pela raiz:
 * raiz começando com "99" volta BAIXADA; com "98", MEI. O resto: ATIVA, empresa de exemplo.
 */
export function dadosFalsos(cnpj) {
    const n = normalizarCnpj(cnpj);
    if (!n)
        return null;
    const raiz = raizCnpj(n);
    const baixada = raiz.startsWith("99");
    const mei = raiz.startsWith("98");
    return camposDaReceita({
        cnpj: n,
        razao_social: mei ? `MARIA DA SILVA 12345678909` : `EMPRESA EXEMPLO ${raiz} LTDA`,
        nome_fantasia: mei ? "Doces da Maria" : `Exemplo ${raiz.slice(0, 4)}`,
        situacao_cadastral: baixada ? "BAIXADA" : "ATIVA",
        situacao_em: "2020-01-15",
        cnae_codigo: "6201501",
        cnae_descricao: "Desenvolvimento de programas de computador sob encomenda",
        porte: mei ? "MICRO EMPRESA" : "EMPRESA DE PEQUENO PORTE",
        capital_social: mei ? 1000 : 50000,
        natureza_juridica: mei ? "213-5 - Empresário (Individual)" : "206-2 - Sociedade Empresária Limitada",
        natureza_juridica_codigo: mei ? "2135" : "2062",
        mei,
        telefone: "1130000000",
        email: `contato@exemplo-${raiz.toLowerCase()}.com.br`,
        endereco: { logradouro: "Avenida Paulista", numero: "1000", complemento: "Sala 1", bairro: "Bela Vista", municipio: "São Paulo", uf: "SP", cep: "01310100" },
    });
}

/**
 * Ficha da consulta (POST /cnpj/consultar, só com sessão de gestor do produto ou da equipe com
 * clientes.editar): os mesmos campos que o cadastro grava, para o formulário mostrar antes de salvar.
 * MEI e empresário individual já chegam sem telefone, e-mail e endereço completo (camposDaReceita).
 */
export function fichaDaConsulta(dados) {
    return { cnpj: dados.cnpj, ...colunasDaReceita(dados), situacao: classificarSituacao(dados.situacao_cadastral) };
}

/** Colunas da tabela a partir dos campos (contas e empresas_clientes têm as mesmas). */
export function colunasDaReceita(dados) {
    return {
        razao_social: dados.razao_social,
        nome_fantasia: dados.nome_fantasia,
        situacao_cadastral: dados.situacao_cadastral,
        situacao_em: dados.situacao_em,
        cnae_principal: dados.cnae_principal,
        porte: dados.porte,
        capital_social: dados.capital_social,
        natureza_juridica: dados.natureza_juridica,
        endereco: dados.endereco,
        telefone_receita: dados.telefone_receita,
        email_receita: dados.email_receita,
    };
}

export const MSG_CNPJ_INVALIDO = "CNPJ inválido. Confira os números.";

/**
 * Notificação para o Dono ("Operador" nas telas) (tickets.notificacoes.tipo): empresa cliente com CNPJ
 * irregular. O tipo "cnpj_informado_cliente" (CNPJ informado pelo cliente final) parou de nascer com
 * o convite por e-mail (decisão 0018); as notificações antigas continuam válidas.
 */
export const NOTIF_CNPJ_IRREGULAR = "cnpj_irregular_cliente";
/** Avisos do aceite do convite de cliente (decisão 0025), também para o Operador. */
export const NOTIF_CLIENTE_ACEITOU = "cliente_aceitou";
export const NOTIF_CLIENTE_ACEITOU_SEM_PM = "cliente_aceitou_sem_pm";
export const NOTIF_CLIENTE_CNPJ_REPETIDO = "cliente_cnpj_repetido";
