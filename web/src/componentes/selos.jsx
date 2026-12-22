// Selos do chamado para a equipe: prioridade (de Baixa a Crítica), origem por e-mail e cliente top no Helum (decisão
// 0028). Prévia aprovada: docs/designs/previas/chamados-email-helum.html. O cliente nunca vê estes selos.
import { Flame, Mail, Star } from "lucide-react";
import { PRIORIDADE_TEXTO } from "../util/formato";

export function EtiquetaPrioridade({ prioridade }) {
    return (<span className={`etiqueta etiqueta-prio-${prioridade}`}>
      {prioridade === "critica" && <Flame size={13} strokeWidth={1.5} aria-hidden="true"/>}{PRIORIDADE_TEXTO[prioridade] ?? prioridade}
    </span>);
}

export function SeloClienteTop() {
    return <span className="etiqueta selo-top"><Star size={13} strokeWidth={1.5} aria-hidden="true"/>Cliente top</span>;
}

export function SeloEmail({ texto = "E-mail" }) {
    return <span className="etiqueta selo-email"><Mail size={13} strokeWidth={1.5} aria-hidden="true"/>{texto}</span>;
}
