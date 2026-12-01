// Detalhe do chamado para o cliente (escopo 11.1): conversa, anexos, status, previsão,
// caixa de resposta e botões "Confirmar solução" e "Reabrir" quando resolvido.
import { useState } from "react";
import type { AvisoSegredo } from "../../api/cliente";
import type { TicketDetalhe } from "../../api/tipos";
import { Aviso, Cabecalho, Carregando, EtiquetaStatus, MensagemErro } from "../../componentes/comuns";
import { CaixaResposta, Conversa } from "../../componentes/conversa";
import { useCarregar, useSuporte } from "../../contexto";
import { previsao } from "../../util/formato";

/** Nota ao final do atendimento (1 a 5), NPS opcional (0 a 10) e comentário. */
function AvaliarChamado({ id }: { id: string }) {
  const { api } = useSuporte();
  const atual = useCarregar(() => api.get<{ nota: number; nps: number | null; comentario: string | null } | null>(`/tickets/${id}/avaliacao`), [id]);
  const [nota, setNota] = useState(0);
  const [nps, setNps] = useState<number | null>(null);
  const [comentario, setComentario] = useState("");
  const [erro, setErro] = useState<Error | null>(null);
  if (atual.carregando) return null;
  if (atual.dados) {
    return <section className="bloco"><p>Obrigado pela avaliação! <strong>{"★".repeat(atual.dados.nota)}</strong> ({atual.dados.nota}/5){atual.dados.comentario ? ` — “${atual.dados.comentario}”` : ""}</p></section>;
  }
  return (
    <form className="bloco avaliar" onSubmit={async (e) => {
      e.preventDefault();
      try { await api.post(`/tickets/${id}/avaliar`, { nota, nps, comentario }); atual.recarregar(); } catch (x) { setErro(x as Error); }
    }}>
      <h2>Como foi o atendimento?</h2>
      <div className="estrelas grandes" role="radiogroup" aria-label="Nota de 1 a 5">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={nota === n} aria-label={`${n} estrela${n > 1 ? "s" : ""}`} className={n <= nota ? "cheia" : ""} onClick={() => setNota(n)}>★</button>)}
      </div>
      <p className="discreto">De 0 a 10, quanto você recomendaria o nosso suporte?</p>
      <div className="escala-nps" role="radiogroup" aria-label="NPS de 0 a 10">
        {Array.from({ length: 11 }, (_, n) => <button key={n} type="button" role="radio" aria-checked={nps === n} className={nps === n ? "ativo" : ""} onClick={() => setNps(n)}>{n}</button>)}
      </div>
      <label className="campo"><span>Comentário (opcional)</span><textarea rows={2} value={comentario} onChange={(e) => setComentario(e.target.value)} /></label>
      <MensagemErro erro={erro} />
      <button type="submit" className="botao-principal" disabled={!nota}>Enviar avaliação</button>
    </form>
  );
}

export function DetalheCliente({ id }: { id: string }) {
  const { api, fuso, ir, voltar, me } = useSuporte();
  const t = useCarregar(() => api.get<TicketDetalhe>(`/tickets/${id}`), [id]);
  const [reabrindo, setReabrindo] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<Error | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function acao(fn: () => Promise<AvisoSegredo | unknown>) {
    setOcupado(true);
    setErro(null);
    try {
      const r = (await fn()) as AvisoSegredo;
      setAviso(r?.aviso ?? null);
      setReabrindo(false);
      setMotivo("");
      t.recarregar();
    } catch (e) {
      setErro(e as Error);
    } finally {
      setOcupado(false);
    }
  }

  if (t.carregando && !t.dados) return <div className="tela"><Carregando /></div>;
  if (!t.dados) return <div className="tela"><Cabecalho titulo="Chamado" aoVoltar={voltar} /><MensagemErro erro={t.erro} aoTentar={t.recarregar} /></div>;
  const c = t.dados;
  const aberto = c.status !== "resolvido" && c.status !== "fechado";

  return (
    <div className="tela">
      <Cabecalho titulo={`#${c.numero} · ${c.assunto}`} aoVoltar={voltar} />
      <section className="bloco resumo-chamado">
        <EtiquetaStatus status={c.status} cliente />
        <span>{c.categoria.nome}</span>
        {aberto && !c.sla.pausado && c.sla.vence_em && <span className="destaque">Previsão de retorno até {previsao(c.sla.vence_em, fuso)}</span>}
        {c.status === "aguardando_cliente" && <span className="destaque">O time aguarda a sua resposta para continuar.</span>}
      </section>

      <Conversa ticket={c} visaoCliente />
      <MensagemErro erro={erro} />
      <Aviso texto={aviso} tipo="atencao" />

      {c.status === "resolvido" && (
        <section className="bloco">
          <p>O time marcou este chamado como resolvido. O problema foi resolvido?</p>
          {!reabrindo ? (
            <div className="acoes">
              <button type="button" className="botao-principal" disabled={ocupado}
                onClick={() => acao(() => api.post(`/tickets/${id}/confirmar`))}>Sim, confirmar solução</button>
              <button type="button" className="botao-secundario" onClick={() => setReabrindo(true)}>Não, reabrir</button>
            </div>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); acao(() => api.post(`/tickets/${id}/reabrir`, { motivo })); }}>
              <label className="campo">
                <span>Por que você quer reabrir?</span>
                <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} required />
              </label>
              <div className="acoes">
                <button type="button" className="botao-secundario" onClick={() => setReabrindo(false)}>Cancelar</button>
                <button type="submit" className="botao-principal" disabled={ocupado || !motivo.trim()}>Reabrir chamado</button>
              </div>
            </form>
          )}
        </section>
      )}

      {c.status === "fechado" && (
        <section className="bloco">
          <p>Este chamado está encerrado. Precisa de mais ajuda?</p>
          <button type="button" className="botao-principal" onClick={() => ir({ nome: "abrir", categoriaId: c.categoria.id })}>
            Abrir novo chamado
          </button>
        </section>
      )}

      {(me.demonstracao || me.modulos?.includes("avaliacoes")) && (c.status === "fechado" || c.status === "resolvido") && <AvaliarChamado id={id} />}
      {aberto && <CaixaResposta ticket={c} modoTime={false} aoEnviar={t.recarregar} />}
    </div>
  );
}
