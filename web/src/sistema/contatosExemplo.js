// Dados de EXEMPLO da tela Contatos no sistema real. O back-end de contatos ainda não existe: este módulo
// responde às rotas /contatos no próprio navegador, com as mesmas regras da demonstração
// (demo/rotasContatos.js). Nada vai para o banco e nenhum e-mail sai. Os dados duram enquanto a aba do
// navegador estiver aberta. Quando a API existir, Contatos.jsx passa a usar o `api` do contexto e este
// arquivo sai.
import { useMemo } from "react";
import { PERMS_ADMINISTRACAO } from "../../../compartilhado/permissoes.js";
import { ErroApi } from "../api/cliente";
import { useSuporte } from "../contexto";
import { contatosIniciais, rotearContatos } from "../demo/rotasContatos.js";

const CLIENTES = [
    ["Carla Cliente", "Empresa Demonstração"], ["Bruno Lima", "Clínica Exemplo"], ["Ana Paula", "Imobiliária Norte"],
    ["Diego Ramos", "Auto Peças Modelo"], ["Fernanda Alves", "Escola Horizonte"], ["Gustavo Reis", "Padaria Central"],
    ["Elisa Prado", "Alfa Seguros"], ["Helena Dias", "Studio Aurora"], ["Igor Nunes", "Construtora Base"], ["Joana Melo", "Pet Shop Amigo"],
].map(([nome, empresa], i) => ({ id: `cli-${i}`, nome, empresa, email: `${nome.split(" ")[0].toLowerCase()}@example.com` }));

const EQUIPE = [{ id: "eq-andre", nome: "André Atendente" }, { id: "eq-juliana", nome: "Juliana Souza" }];
const PM_EXEMPLO = "eq-juliana";

// Cliente sem PM nos exemplos: o Gustavo Reis, que tem um contato aberto, para o aviso "Cliente sem PM" aparecer.
const SEM_PM = "cli-5";

/** Carteira de exemplo: se você é PM, os 4 primeiros clientes são seus; a Juliana (PM) fica com os outros, menos o Gustavo, que fica sem PM. */
const carteiraExemplo = (euPm, eu) => (clienteId) => {
    const i = CLIENTES.findIndex((c) => c.id === clienteId);
    return i < 0 || clienteId === SEM_PM ? [] : euPm && i < 4 ? [eu] : [PM_EXEMPLO];
};

/** `api` de exemplo de Contatos: mesmos get/post/patch/put do cliente da API, respondidos no navegador. */
function apiContatosExemplo(me, administra) {
    const u = {
        id: me.usuario?.id ?? "eu", nome: me.usuario?.nome ?? "Você", administra,
        responde: !!me.responde?.contatos,
    };
    const pmsDoCliente = carteiraExemplo(u.responde && (me.cargos ?? []).includes("Project Manager"), u.id);
    const equipe = u.responde ? [EQUIPE[0], { id: u.id, nome: u.nome }, EQUIPE[1]] : EQUIPE;
    const chave = `clivdesk-contatos-exemplo-4:${u.id}`;
    let st = null;
    try {
        st = JSON.parse(sessionStorage.getItem(chave));
    }
    catch { /* sem storage ou valor inválido: começa do zero */ }
    if (!st?.assuntos)
        st = contatosIniciais({ clientes: CLIENTES, equipe, pmsDoCliente });

    async function responder(metodo, url, corpo) {
        const [caminho, query = ""] = url.split("?");
        const r = rotearContatos({
            st, u, equipe, pmsDoCliente, clientes: CLIENTES, arquivos: new Map(), limiteMb: 25, nomes: { ...Object.fromEntries(equipe.map((p) => [p.id, p.nome])), [u.id]: u.nome },
            id: () => `ct-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`, erro: (status, codigo, mensagem, campo) => new ErroApi(status, codigo, mensagem, campo),
        }, metodo, caminho.split("/").filter(Boolean), new URLSearchParams(query), corpo);
        try {
            sessionStorage.setItem(chave, JSON.stringify(st));
        }
        catch { /* sem storage */ }
        return structuredClone(r);
    }
    return {
        get: (url) => responder("GET", url),
        post: (url, corpo) => responder("POST", url, corpo),
        patch: (url, corpo) => responder("PATCH", url, corpo),
        put: (url, corpo) => responder("PUT", url, corpo),
    };
}

/** Na demonstração, a API dela; no sistema real, os dados de exemplo (`exemplo` pede o aviso na tela). */
export function useApiContatos() {
    const { api, me, pode } = useSuporte();
    const administra = PERMS_ADMINISTRACAO.some(pode);
    const exemplo = !me.demonstracao;
    return { exemplo, api: useMemo(() => (exemplo ? apiContatosExemplo(me, administra) : api), [exemplo, api, me, administra]) };
}

export const AVISO_EXEMPLO = "Dados de exemplo. O que você fizer aqui não é salvo no sistema nem enviado a ninguém.";
