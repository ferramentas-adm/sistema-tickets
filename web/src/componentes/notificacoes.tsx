// Sininho de notificações na plataforma (escopo, seção 10).
import { useEffect, useRef, useState } from "react";
import type { Notificacao, Pagina } from "../api/tipos";
import { useSuporte } from "../contexto";
import { relativo } from "../util/formato";

const TEXTO: Record<string, string> = {
  chamado_aberto: "Chamado aberto",
  mensagem_publica: "Nova resposta do suporte",
  mensagem_cliente: "Nova mensagem do cliente",
  aguardando_cliente: "Aguardando sua resposta",
  lembrete_resposta: "Lembrete: chamado aguardando resposta",
  atribuido: "Chamado atribuído a você",
  escalado: "Chamado escalado para sua fila",
  resolvido: "Chamado resolvido",
  confirmado: "Cliente confirmou a solução",
  reaberto: "Chamado reaberto",
  fechado: "Chamado encerrado",
  fechado_automaticamente: "Chamado encerrado automaticamente",
  sla_alerta: "Prazo perto de vencer",
  sla_vencido: "Prazo vencido",
};

const INTERVALO_MS = 60_000;

export function Sino() {
  const { api, ir } = useSuporte();
  const [itens, setItens] = useState<Notificacao[]>([]);
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);

  async function carregar() {
    try {
      const r = await api.get<Pagina<Notificacao>>("/notificacoes?lida=false&por_pagina=20");
      setItens(r.dados);
    } catch {
      /* falha silenciosa: tenta de novo no próximo intervalo */
    }
  }

  useEffect(() => {
    carregar();
    const t = setInterval(carregar, INTERVALO_MS);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const fechar = (e: MouseEvent) => caixa.current && !caixa.current.contains(e.target as Node) && setAberto(false);
    document.addEventListener("click", fechar);
    return () => document.removeEventListener("click", fechar);
  }, []);

  async function abrir(n: Notificacao) {
    setAberto(false);
    setItens((xs) => xs.filter((x) => x.id !== n.id));
    api.post(`/notificacoes/${n.id}/lida`).catch(() => undefined);
    if (n.ticket_id) ir({ nome: "detalhe", id: n.ticket_id });
  }

  return (
    <div className="sino" ref={caixa}>
      <button
        type="button"
        className="botao-sino"
        aria-label={`Notificações: ${itens.length} não lidas`}
        aria-expanded={aberto}
        onClick={() => setAberto(!aberto)}
      >
        🔔{itens.length > 0 && <span className="contador">{itens.length}</span>}
      </button>
      {aberto && (
        <div className="sino-lista" role="menu">
          {itens.length === 0 && <p className="discreto">Nenhuma notificação nova.</p>}
          {itens.map((n) => (
            <button type="button" role="menuitem" key={n.id} className="sino-item" onClick={() => abrir(n)}>
              <strong>{TEXTO[n.tipo] ?? n.tipo}</strong>
              {n.ticket_numero && <span>#{n.ticket_numero} · {n.ticket_assunto}</span>}
              <span className="discreto">{relativo(n.criado_em)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
