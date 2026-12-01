// Quadro (kanban) dos chamados por status. Arrastar um cartão chama a mesma API das telas,
// então valem as regras de transição (ex.: para Resolvido é obrigatório escrever a solução).
import { useState } from "react";
import type { Fila, Pagina, Status, Ticket } from "../api/tipos";
import { Aviso, Cabecalho, Carregando, EtiquetaSla, MensagemErro } from "../componentes/comuns";
import { useCarregar, useSuporte } from "../contexto";
import { nomeNivel, relativo, STATUS_ICONE, STATUS_TEXTO, tempoRestante } from "../util/formato";

const COLUNAS: Status[] = ["novo", "em_atendimento", "aguardando_cliente", "resolvido", "fechado"];

export function Kanban() {
  const { api, me, ir } = useSuporte();
  const [fila, setFila] = useState("");
  const [meus, setMeus] = useState(false);
  const [arrastando, setArrastando] = useState<Ticket | null>(null);
  const [sobre, setSobre] = useState<Status | null>(null);
  const [resolver, setResolver] = useState<Ticket | null>(null);
  const [solucao, setSolucao] = useState("");
  const [erro, setErro] = useState<Error | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const filas = useCarregar(() => api.get<{ dados: Fila[] }>("/filas"), []);
  const dados = useCarregar(async () => {
    const q = `fila_id=${fila}${meus ? `&responsavel_id=${me.usuario?.id}` : ""}`;
    const [abertos, fechados] = await Promise.all([
      api.get<Pagina<Ticket>>(`/tickets?situacao=abertos&por_pagina=100&ordenar=sla_vence_em&${q}`),
      api.get<Pagina<Ticket>>(`/tickets?status=fechado&por_pagina=15&ordenar=-atualizado_em&${q}`),
    ]);
    return [...abertos.dados, ...fechados.dados];
  }, [fila, meus]);

  async function mover(t: Ticket, para: Status) {
    setErro(null); setOk(null);
    if (t.status === para) return;
    try {
      if (para === "em_atendimento" && t.status === "novo") await api.post(`/tickets/${t.id}/assumir`);
      else if (para === "resolvido") { setResolver(t); return; }
      else await api.patch(`/tickets/${t.id}`, { status: para, ...(para === "fechado" ? { motivo: "Encerrado pelo quadro" } : {}) });
      setOk(`#${t.numero} movido para ${STATUS_TEXTO[para]}.`);
      dados.recarregar();
    } catch (e) { setErro(e as Error); }
  }

  return (
    <div className="pagina pagina-kanban">
      <Cabecalho titulo="Quadro de chamados">
        <select aria-label="Fila" value={fila} onChange={(e) => setFila(e.target.value)}><option value="">Todas as filas</option>{filas.dados?.dados.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select>
        <label className="campo-check"><input type="checkbox" checked={meus} onChange={(e) => setMeus(e.target.checked)} /> Só os meus</label>
      </Cabecalho>
      <p className="discreto">Arraste os cartões entre as colunas (ou use o menu do cartão). As regras são as mesmas do chamado: resolver pede a mensagem de solução, e encerrar direto é só para gestor.</p>
      <MensagemErro erro={erro} /><Aviso texto={ok} tipo="sucesso" />
      {resolver && (
        <form className="cartao painel-acao" onSubmit={async (e) => {
          e.preventDefault();
          try { await api.post(`/tickets/${resolver.id}/resolver`, { mensagem: solucao }); setOk(`#${resolver.numero} resolvido.`); setResolver(null); setSolucao(""); dados.recarregar(); } catch (x) { setErro(x as Error); }
        }}>
          <label className="campo"><span>Solução para o cliente (#{resolver.numero} · {resolver.assunto})</span><textarea rows={3} required value={solucao} onChange={(e) => setSolucao(e.target.value)} /></label>
          <div className="acoes"><button type="button" className="botao-secundario" onClick={() => setResolver(null)}>Cancelar</button><button type="submit" className="botao-principal">Marcar como resolvido</button></div>
        </form>
      )}
      {dados.carregando && !dados.dados && <Carregando />}
      <div className="kanban">
        {COLUNAS.map((col) => {
          const itens = dados.dados?.filter((t) => t.status === col) ?? [];
          return (
            <section key={col} className={`kanban-coluna col-${col} ${sobre === col ? "sobre" : ""}`} aria-label={STATUS_TEXTO[col]}
              onDragOver={(e) => { e.preventDefault(); setSobre(col); }} onDragLeave={() => setSobre(null)}
              onDrop={(e) => { e.preventDefault(); setSobre(null); if (arrastando) mover(arrastando, col); setArrastando(null); }}>
              <header><span aria-hidden="true">{STATUS_ICONE[col]}</span> {STATUS_TEXTO[col]} <span className="kanban-total">{itens.length}</span></header>
              <div className="kanban-cartoes">
                {itens.map((t) => (
                  <article key={t.id} className={`kanban-cartao prio-${t.prioridade}`} draggable onDragStart={() => setArrastando(t)} onDragEnd={() => setArrastando(null)}>
                    <button type="button" className="kanban-titulo" onClick={() => ir({ nome: "detalhe", id: t.id })}><span className="numero">#{t.numero}</span> {t.assunto}</button>
                    <p className="discreto">{t.empresa_cliente.nome} · {nomeNivel(t.nivel)}</p>
                    <footer>
                      <span className="avatar mini" title={t.responsavel?.nome ?? "Sem responsável"}>{t.responsavel ? t.responsavel.nome.split(" ").map((p) => p[0]).slice(0, 2).join("") : "—"}</span>
                      {col !== "fechado" ? <EtiquetaSla ticket={t} texto={tempoRestante(t)} /> : <span className="discreto">{relativo(t.atualizado_em)}</span>}
                      <select aria-label={`Mover #${t.numero}`} value="" onChange={(e) => e.target.value && mover(t, e.target.value as Status)}>
                        <option value="">Mover…</option>{COLUNAS.filter((c) => c !== col).map((c) => <option key={c} value={c}>{STATUS_TEXTO[c]}</option>)}
                      </select>
                    </footer>
                  </article>
                ))}
                {itens.length === 0 && <p className="discreto kanban-vazio">Nenhum chamado.</p>}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
