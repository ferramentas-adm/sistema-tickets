import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
    camposDaReceita, classificarSituacao, cnpjValido, dadosDaBrasilApi, dadosFalsos, digitosCnpj,
    ehPessoaFisica, formatarCnpj, limparCnpj, mascararCpfNoNome, normalizarCnpj, raizCnpj, fichaDaConsulta,
} from "../../compartilhado/cnpj.js";

describe("cnpj: formato e dígitos", () => {
    it("aceita CNPJ numérico com ou sem pontuação", () => {
        assert.equal(normalizarCnpj("11.222.333/0001-81"), "11222333000181");
        assert.equal(normalizarCnpj("11222333000181"), "11222333000181");
        assert.equal(normalizarCnpj(" 11 222 333 0001 81 "), "11222333000181");
    });
    it("recusa dígito verificador errado", () => {
        assert.equal(normalizarCnpj("11.222.333/0001-82"), null);
        assert.equal(cnpjValido("11222333000180"), false);
    });
    it("aceita CNPJ alfanumérico (IN RFB 2.229/2024), inclusive em minúsculas", () => {
        assert.equal(normalizarCnpj("12.ABC.345/01DE-35"), "12ABC34501DE35");
        assert.equal(normalizarCnpj("12abc34501de35"), "12ABC34501DE35");
        assert.equal(normalizarCnpj("12.ABC.345/01DE-36"), null);
    });
    it("calcula os dígitos com ASCII − 48", () => {
        assert.equal(digitosCnpj("12ABC34501DE"), "35");
        assert.equal(digitosCnpj("112223330001"), "81");
    });
    it("recusa tamanho errado, letras nos dígitos e sequência repetida", () => {
        assert.equal(normalizarCnpj("1122233300018"), null);
        assert.equal(normalizarCnpj("12ABC34501DEA5"), null);
        assert.equal(normalizarCnpj("00000000000000"), null);
        assert.equal(normalizarCnpj(null), null);
    });
    it("formata enquanto digita e extrai a raiz", () => {
        assert.equal(formatarCnpj("11222333000181"), "11.222.333/0001-81");
        assert.equal(formatarCnpj("12abc3"), "12.ABC.3");
        assert.equal(formatarCnpj(""), "");
        assert.equal(raizCnpj("11.222.333/0002-62"), "11222333");
        assert.equal(limparCnpj("12.abc"), "12ABC");
    });
});

describe("cnpj: situação", () => {
    it("ATIVA é regular; baixada, inapta, suspensa e nula são irregulares", () => {
        assert.equal(classificarSituacao("ATIVA"), "regular");
        for (const s of ["BAIXADA", "inapta", "Suspensa", "NULA"])
            assert.equal(classificarSituacao(s), "irregular");
        assert.equal(classificarSituacao(""), null);
        assert.equal(classificarSituacao("OUTRA"), null);
    });
});

const BRASILAPI = {
    cnpj: "11222333000181", razao_social: "EXEMPLO COMERCIO LTDA", nome_fantasia: "EXEMPLO",
    descricao_situacao_cadastral: "ATIVA", data_situacao_cadastral: "2005-11-03", cnae_fiscal: 4751201,
    cnae_fiscal_descricao: "Comércio varejista", porte: "DEMAIS", capital_social: 100000,
    natureza_juridica: "Sociedade Empresária Limitada", codigo_natureza_juridica: 2062, opcao_pelo_mei: false,
    descricao_tipo_de_logradouro: "RUA", logradouro: "DAS FLORES", numero: "10", complemento: "", bairro: "CENTRO",
    municipio: "CAMPINAS", uf: "SP", cep: "13010000", ddd_telefone_1: "1932321000", email: "CONTATO@EXEMPLO.COM.BR",
    qsa: [{ nome_socio: "FULANO", cnpj_cpf_do_socio: "***123456**" }],
};

describe("cnpj: dados da Receita", () => {
    it("converte a BrasilAPI para a lista fixa e descarta o quadro de sócios", () => {
        const d = dadosDaBrasilApi(BRASILAPI);
        assert.equal(d.razao_social, "EXEMPLO COMERCIO LTDA");
        assert.equal(d.situacao_cadastral, "ATIVA");
        assert.equal(d.situacao_em, "2005-11-03");
        assert.deepEqual(d.cnae_principal, { codigo: "4751201", descricao: "Comércio varejista" });
        assert.equal(d.endereco.logradouro, "RUA DAS FLORES");
        assert.equal(d.endereco.complemento, null);
        assert.equal(d.telefone_receita, "1932321000");
        assert.equal(d.email_receita, "contato@exemplo.com.br");
        assert.equal("qsa" in d, false);
        assert.equal(JSON.stringify(d).includes("FULANO"), false);
    });
    it("MEI e empresário individual: CPF mascarado, sem contato e só município, UF e CEP", () => {
        const d = dadosDaBrasilApi({ ...BRASILAPI, razao_social: "JOAO SOUZA 123.456.789-09", opcao_pelo_mei: true });
        assert.equal(d.razao_social, "JOAO SOUZA ***.***.***-**");
        assert.equal(d.telefone_receita, null);
        assert.equal(d.email_receita, null);
        assert.deepEqual(Object.keys(d.endereco).sort(), ["cep", "municipio", "uf"]);
        const ei = dadosDaBrasilApi({ ...BRASILAPI, razao_social: "ANA LIMA 12345678909", codigo_natureza_juridica: 2135 });
        assert.equal(ehPessoaFisica(ei), true);
        assert.equal(ei.razao_social, "ANA LIMA ***.***.***-**");
    });
    it("mascara o CPF em qualquer formato", () => {
        assert.equal(mascararCpfNoNome("X 12345678909"), "X ***.***.***-**");
        assert.equal(mascararCpfNoNome("X 123.456.789-09"), "X ***.***.***-**");
        assert.equal(mascararCpfNoNome("Sem CPF"), "Sem CPF");
    });
    it("ficha da consulta: os campos que o cadastro grava, com a situação", () => {
        const r = fichaDaConsulta(dadosDaBrasilApi(BRASILAPI));
        assert.deepEqual(Object.keys(r).sort(), ["capital_social", "cnae_principal", "cnpj", "email_receita", "endereco", "natureza_juridica",
            "nome_fantasia", "porte", "razao_social", "situacao", "situacao_cadastral", "situacao_em", "telefone_receita"]);
        assert.equal(r.situacao, "regular");
        assert.equal(r.endereco.municipio, "CAMPINAS");
    });
    it("consulta falsa: determinística, com baixada e MEI pela raiz", () => {
        assert.equal(dadosFalsos("11222333000181").situacao_cadastral, "ATIVA");
        const baixada = `990000000001${digitosCnpj("990000000001")}`;
        assert.equal(dadosFalsos(baixada).situacao_cadastral, "BAIXADA");
        const mei = `980000000001${digitosCnpj("980000000001")}`;
        assert.match(dadosFalsos(mei).razao_social, /\*\*\*\.\*\*\*\.\*\*\*-\*\*/);
        assert.equal(dadosFalsos("123"), null);
        assert.equal(camposDaReceita({ cnpj: "11222333000181" }).situacao_cadastral, null);
    });
});

