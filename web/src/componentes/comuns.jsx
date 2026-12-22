// Componentes pequenos usados em várias telas.
import { useEffect, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Check, ChevronsUpDown, Circle, CircleDot, CircleX, Pause, Square, TriangleAlert } from "lucide-react";
import { duracao, estadoSla, SLA_TEXTO, STATUS_TEXTO, STATUS_TEXTO_CLIENTE, } from "../util/formato";

/** Ícones para o status e o SLA não dependerem só de cor (acessibilidade). */
const STATUS_ICONE = { novo: Circle, em_atendimento: CircleDot, aguardando_cliente: Pause, resolvido: Check, fechado: Square };
const SLA_ICONE = { no_prazo: Check, alerta: TriangleAlert, vencido: CircleX, pausado: Pause, concluido: Square };

function IconePequeno({ icone: Icone }) {
    return Icone ? <Icone size={12} strokeWidth={2} aria-hidden="true" className="icone-etiqueta"/> : null;
}

export function IconeStatus({ status }) {
    return <IconePequeno icone={STATUS_ICONE[status]}/>;
}

export function Carregando({ texto = "Carregando…" }) {
    return <p className="carregando" role="status">{texto}</p>;
}

export function MensagemErro({ erro, aoTentar }) {
    if (!erro)
        return null;
    return (<div className="aviso aviso-erro" role="alert">
      <span>{erro.message}</span>
      {aoTentar && <button type="button" className="botao-link" onClick={aoTentar}>Tentar de novo</button>}
    </div>);
}

export function Aviso({ texto, tipo = "info" }) {
    if (!texto)
        return null;
    return <div className={`aviso aviso-${tipo}`} role="status">{texto}</div>;
}

export function EtiquetaStatus({ status, cliente = false }) {
    return (<span className={`etiqueta status-${status}`}>
      <IconeStatus status={status}/> {(cliente ? STATUS_TEXTO_CLIENTE : STATUS_TEXTO)[status]}
    </span>);
}

export function EtiquetaSla({ ticket, texto }) {
    const e = estadoSla(ticket);
    return (<span className={`etiqueta sla-${e}`} title={SLA_TEXTO[e]}>
      <IconePequeno icone={SLA_ICONE[e]}/> {texto ?? SLA_TEXTO[e]}
    </span>);
}

/**
 * Título da tela com a marca-texto do ClivDesk na palavra-chave (uma por tela).
 * Por padrão, a palavra-chave é a última palavra do título; `destaque` escolhe outro trecho.
 */
export function TituloMarcado({ titulo, destaque }) {
    if (typeof titulo !== "string" || !titulo.trim())
        return <>{titulo}</>;
    const chave = destaque && titulo.includes(destaque) ? destaque : titulo.trim().split(/\s+/).pop();
    const i = titulo.lastIndexOf(chave);
    return <>{titulo.slice(0, i)}<mark className="cd-marca-texto">{chave}</mark>{titulo.slice(i + chave.length)}</>;
}

export function Cabecalho({ titulo, destaque, aoVoltar, children }) {
    return (<header className="cabecalho-tela">
      {aoVoltar && <button type="button" className="botao-voltar" onClick={aoVoltar} aria-label="Voltar"><ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true"/> Voltar</button>}
      {/* Sem marca-texto nas telas internas (pedido do usuário em 15/12/2026); ela fica só nas telas públicas. `destaque` é ignorado. */}
      <h1>{titulo}</h1>
      <div className="cabecalho-acoes">{children}</div>
    </header>);
}

/**
 * Cabeçalho de coluna que ordena a tabela. `ordenar` é o valor da API ("campo" ou "-campo").
 * Clicar na coluna ativa inverte; numa coluna nova começa por `-campo` quando `primeiroDesc` (datas).
 */
export function ThOrdenar({ campo, ordenar, aoOrdenar, primeiroDesc = false, className, children }) {
    const ativo = ordenar.replace(/^-/, "") === campo;
    const desc = ordenar.startsWith("-");
    const proximo = ativo ? (desc ? campo : `-${campo}`) : primeiroDesc ? `-${campo}` : campo;
    const Seta = !ativo ? ChevronsUpDown : desc ? ArrowDown : ArrowUp;
    return (<th scope="col" className={className} aria-sort={ativo ? (desc ? "descending" : "ascending") : undefined}>
      <button type="button" className={`th-ordenar ${ativo ? "ativo" : ""}`} onClick={() => aoOrdenar(proximo)}>
        {children} <Seta size={14} strokeWidth={ativo ? 2 : 1.5} aria-hidden="true"/>
      </button>
    </th>);
}

/** Relógio que atualiza sozinho (a cada 30 s): tempo desde `desde` até agora (ou até `ate`, se encerrado). */
export function TempoCorrendo({ desde, ate }) {
    const [agora, setAgora] = useState(Date.now());
    useEffect(() => {
        if (ate)
            return;
        const t = setInterval(() => setAgora(Date.now()), 30_000);
        return () => clearInterval(t);
    }, [ate]);
    return <>{duracao((ate ? Date.parse(ate) : agora) - Date.parse(desde))}</>;
}

