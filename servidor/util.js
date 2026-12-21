// Leitura e validação de entrada.
import { ErroApi, invalido } from "../compartilhado/http.js";
import { validarEmail } from "../compartilhado/email.js";

/** E-mail válido e normalizado (sem espaços, minúsculo); senão 400 no campo. */
export function email(valor, campo = "email") {
    const r = validarEmail(valor);
    if (!r.ok)
        throw invalido(campo, r.motivo);
    return r.email;
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function lerJson(req) {
    try {
        const corpo = await req.json();
        if (corpo === null || typeof corpo !== "object" || Array.isArray(corpo))
            throw new Error();
        return corpo;
    }
    catch {
        throw new ErroApi(400, "json_invalido", "O corpo da requisição precisa ser um objeto JSON.");
    }
}

export function texto(corpo, campo, opcoes = {}) {
    const valor = corpo[campo];
    if (valor === undefined || valor === null || valor === "") {
        if (opcoes.obrigatorio)
            throw invalido(campo, `O campo ${campo} é obrigatório.`);
        return undefined;
    }
    if (typeof valor !== "string")
        throw invalido(campo, `O campo ${campo} precisa ser texto.`);
    const v = valor.trim();
    if (opcoes.min !== undefined && v.length < opcoes.min) {
        throw invalido(campo, `O campo ${campo} precisa ter pelo menos ${opcoes.min} caracteres.`);
    }
    if (opcoes.max !== undefined && v.length > opcoes.max) {
        throw invalido(campo, `O campo ${campo} pode ter no máximo ${opcoes.max} caracteres.`);
    }
    return v;
}

export function uuid(corpo, campo, obrigatorio = false) {
    const valor = corpo[campo];
    if (valor === undefined) {
        if (obrigatorio)
            throw invalido(campo, `O campo ${campo} é obrigatório.`);
        return undefined;
    }
    if (valor === null)
        return null;
    if (typeof valor !== "string" || !UUID.test(valor))
        throw invalido(campo, `O campo ${campo} precisa ser um id válido.`);
    return valor;
}

export function umDe(corpo, campo, valores, obrigatorio = false) {
    const valor = corpo[campo];
    if (valor === undefined || valor === null) {
        if (obrigatorio)
            throw invalido(campo, `O campo ${campo} é obrigatório.`);
        return undefined;
    }
    if (!valores.includes(valor)) {
        throw invalido(campo, `O campo ${campo} precisa ser um destes: ${valores.join(", ")}.`);
    }
    return valor;
}

export function paginacao(url) {
    const pagina = Math.max(1, Number.parseInt(url.searchParams.get("pagina") ?? "1") || 1);
    const porPagina = Math.min(100, Math.max(1, Number.parseInt(url.searchParams.get("por_pagina") ?? "25") || 25));
    return { pagina, porPagina, offset: (pagina - 1) * porPagina };
}

export const NIVEIS = ["N1", "N2", "N3"];
export const STATUS = ["novo", "em_atendimento", "aguardando_cliente", "resolvido", "fechado"];
export const PRIORIDADES = ["baixa", "normal", "alta", "urgente", "critica"];
export const ORIGENS = ["tela", "api", "email", "chat"];
export const PERFIS = ["cliente", "atendente", "gestor"];

