// Componentes pequenos usados em várias telas.
import { useEffect, useState } from "react";
import type { Status, Ticket } from "../api/tipos";
import {
  duracao, estadoSla, SLA_TEXTO, STATUS_ICONE, STATUS_TEXTO, STATUS_TEXTO_CLIENTE,
} from "../util/formato";

export function Carregando({ texto = "Carregando…" }: { texto?: string }) {
  return <p className="carregando" role="status">{texto}</p>;
}

export function MensagemErro({ erro, aoTentar }: { erro: Error | null; aoTentar?: () => void }) {
  if (!erro) return null;
  return (
    <div className="aviso aviso-erro" role="alert">
      <span>{erro.message}</span>
      {aoTentar && <button type="button" className="botao-link" onClick={aoTentar}>Tentar de novo</button>}
    </div>
  );
}

export function Aviso({ texto, tipo = "info" }: { texto?: string | null; tipo?: "info" | "atencao" | "sucesso" }) {
  if (!texto) return null;
  return <div className={`aviso aviso-${tipo}`} role="status">{texto}</div>;
}

export function EtiquetaStatus({ status, cliente = false }: { status: Status; cliente?: boolean }) {
  return (
    <span className={`etiqueta status-${status}`}>
      <span aria-hidden="true">{STATUS_ICONE[status]}</span> {(cliente ? STATUS_TEXTO_CLIENTE : STATUS_TEXTO)[status]}
    </span>
  );
}

const SLA_ICONE = { no_prazo: "✓", alerta: "!", vencido: "✕", pausado: "⏸", concluido: "■" } as const;

export function EtiquetaSla({ ticket, texto }: { ticket: Ticket; texto?: string }) {
  const e = estadoSla(ticket);
  return (
    <span className={`etiqueta sla-${e}`} title={SLA_TEXTO[e]}>
      <span aria-hidden="true">{SLA_ICONE[e]}</span> {texto ?? SLA_TEXTO[e]}
    </span>
  );
}

export function Cabecalho({ titulo, aoVoltar, children }: { titulo: string; aoVoltar?: () => void; children?: React.ReactNode }) {
  return (
    <header className="cabecalho-tela">
      {aoVoltar && <button type="button" className="botao-voltar" onClick={aoVoltar} aria-label="Voltar">← Voltar</button>}
      <h1>{titulo}</h1>
      <div className="cabecalho-acoes">{children}</div>
    </header>
  );
}

/** Relógio que atualiza sozinho (a cada 30 s): tempo desde `desde` até agora (ou até `ate`, se encerrado). */
export function TempoCorrendo({ desde, ate }: { desde: string; ate?: string | null }) {
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => {
    if (ate) return;
    const t = setInterval(() => setAgora(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [ate]);
  return <>{duracao((ate ? Date.parse(ate) : agora) - Date.parse(desde))}</>;
}
