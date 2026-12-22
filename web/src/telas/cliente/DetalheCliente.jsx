// Detalhe do chamado para o cliente (escopo 11.1): conversa, anexos, status, previsão,
// caixa de resposta e "Confirmar solução" quando resolvido. Chamado não reabre: se não resolveu, abre um novo contato.
import { Star } from "lucide-react";
import { useState } from "react";
import { Aviso, Cabecalho, Carregando, EtiquetaStatus, MensagemErro } from "../../componentes/comuns";
import { EscreverTramite, Tramites } from "../../componentes/conversa";
import { useCarregar, useSuporte } from "../../contexto";
import { previsao } from "../../util/formato";

/** Nota ao final do atendimento (1 a 5), NPS opcional (0 a 10) e comentário. */
function AvaliarChamado({ id, regra }) {
    const { api } = useSuporte();
    const atual = useCarregar(() => api.get(`/tickets/${id}/avaliacao`), [id]);
    const [nota, setNota] = useState(0);
    const [nps, setNps] = useState(null);
    const [comentario, setComentario] = useState("");
    const [erro, setErro] = useState(null);
    if (atual.carregando)
        return null;
    if (atual.dados) {
        return <section className="bloco"><p>Obrigado pela avaliação! Nota <strong>{atual.dados.nota}/5</strong>{atual.dados.comentario ? ` — “${atual.dados.comentario}”` : ""}</p></section>;
    }
    if (!regra.pode)
        return null;
    return (<form className="bloco avaliar" onSubmit={async (e) => {
            e.preventDefault();
            try {
                await api.post(`/tickets/${id}/avaliar`, { nota, nps, comentario });
                atual.recarregar();
            }
            catch (x) {
                setErro(x);
            }
        }}>
      <h2>Como foi o atendimento?</h2>
      <div className="estrelas grandes" role="radiogroup" aria-label="Nota de 1 a 5">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={nota === n} aria-label={`${n} estrela${n > 1 ? "s" : ""}`} className={n <= nota ? "cheia" : ""} onClick={() => setNota(n)}><Star size={30} strokeWidth={1.5} fill={n <= nota ? "currentColor" : "none"} aria-hidden="true"/></button>)}
      </div>
      {regra.nps && (<>
          <p className="discreto">De 0 a 10, quanto você recomendaria o nosso suporte?</p>
          <div className="escala-nps" role="radiogroup" aria-label="NPS de 0 a 10">
            {Array.from({ length: 11 }, (_, n) => <button key={n} type="button" role="radio" aria-checked={nps === n} className={nps === n ? "ativo" : ""} onClick={() => setNps(n)}>{n}</button>)}
          </div>
        </>)}
      <label className="campo"><span>Comentário (opcional)</span><textarea rows={2} value={comentario} onChange={(e) => setComentario(e.target.value)}/></label>
      <MensagemErro erro={erro}/>
      <button type="submit" className="botao-principal" disabled={!nota}>Enviar avaliação</button>
    </form>);
}

export function DetalheCliente({ id }) {
    const { api, fuso, ir, voltar, me } = useSuporte();
    const t = useCarregar(() => api.get(`/tickets/${id}`), [id]);
    const [erro, setErro] = useState(null);
    const [aviso, setAviso] = useState(null);
    const [ocupado, setOcupado] = useState(false);
    const [encerrando, setEncerrando] = useState(false);

    async function acao(fn) {
        setOcupado(true);
        setErro(null);
        try {
            const r = (await fn());
            setAviso(r?.aviso ?? null);
            t.recarregar();
        }
        catch (e) {
            setErro(e);
        }
        finally {
            setOcupado(false);
        }
    }

    if (t.carregando && !t.dados)
        return <div className="tela"><Carregando /></div>;
    if (!t.dados)
        return <div className="tela"><Cabecalho titulo="Chamado" aoVoltar={voltar}/><MensagemErro erro={t.erro} aoTentar={t.recarregar}/></div>;
    const c = t.dados;
    const aberto = c.status !== "resolvido" && c.status !== "fechado";
    const comContatos = me.demonstracao || me.modulos?.includes("contatos");

    return (<div className="tela">
      <Cabecalho titulo={`#${c.numero} · ${c.assunto}`} aoVoltar={voltar}/>
      <section className="bloco resumo-chamado">
        <EtiquetaStatus status={c.status} cliente/>
        {c.categoria && <span>{c.categoria.nome}</span>}
        {aberto && !c.sla.pausado && c.sla.vence_em && <span className="destaque">Previsão de retorno até {previsao(c.sla.vence_em, fuso)}</span>}
        {c.status === "aguardando_cliente" && <span className="destaque">O time aguarda a sua resposta para continuar.</span>}
      </section>

      {aberto && <EscreverTramite ticket={c} modoTime={false} aoEnviar={t.recarregar}/>}
      <Tramites ticket={c} visaoCliente/>
      <MensagemErro erro={erro}/>
      <Aviso texto={aviso} tipo="atencao"/>

      {c.pode_encerrar && (<section className="bloco">
          <p>{encerrando ? "Encerrar este chamado? O nosso time para de trabalhar nele, e ele não reabre." : "Não precisa mais deste chamado?"}</p>
          <div className="acoes">
            {encerrando && <button type="button" className="botao-perigo" disabled={ocupado} onClick={() => acao(() => api.post(`/tickets/${id}/encerrar`))}>Sim, encerrar</button>}
            <button type="button" className="botao-secundario" disabled={ocupado} onClick={() => setEncerrando(!encerrando)}>{encerrando ? "Voltar" : "Encerrar chamado"}</button>
          </div>
        </section>)}

      {c.status === "resolvido" && (<section className="bloco">
          <p>O time marcou este chamado como resolvido. O problema foi resolvido?</p>
          <div className="acoes">
            <button type="button" className="botao-principal" disabled={ocupado} onClick={() => acao(() => api.post(`/tickets/${id}/confirmar`))}>Sim, confirmar solução</button>
            {comContatos ? <button type="button" className="botao-secundario" onClick={() => ir({ nome: "contatos", novo: true })}>Não, abrir novo contato</button>
              : <button type="button" className="botao-secundario" onClick={() => ir({ nome: "abrir", categoriaId: c.categoria?.id })}>Não, abrir novo chamado</button>}
          </div>
        </section>)}

      {c.status === "fechado" && (<section className="bloco">
          <p>Este chamado está encerrado. Precisa de mais ajuda?</p>
          <button type="button" className="botao-principal" onClick={() => ir({ nome: "abrir", categoriaId: c.categoria?.id })}>
            Abrir novo chamado
          </button>
        </section>)}

      {(me.demonstracao || me.modulos?.includes("avaliacoes")) && (c.status === "fechado" || c.status === "resolvido") && <AvaliarChamado id={id} regra={c.avaliacao}/>}
    </div>);
}

