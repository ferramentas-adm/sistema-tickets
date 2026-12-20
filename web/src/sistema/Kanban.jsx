// Quadro (kanban) dos chamados por status, mostrado dentro da tela Chamados (visualização "Quadro").
// Usa os mesmos filtros da lista. Arrastar um cartão chama a mesma API das telas,
// então valem as regras de transição (ex.: para Resolvido é obrigatório escrever a solução).
import { useState } from "react";
import { prazoPassou } from "../../../compartilhado/prazos.js";
import { consulta } from "../api/cliente";
import { Aviso, Carregando, EtiquetaSla, IconeStatus, MensagemErro } from "../componentes/comuns";
import { useCarregar, useSuporte } from "../contexto";
import { nomeNivel, relativo, STATUS_TEXTO, tempoRestante } from "../util/formato";

const COLUNAS = ["novo", "em_atendimento", "aguardando_cliente", "resolvido", "fechado"];

export function Kanban({ parametros }) {
    const { api, ir, me, pode } = useSuporte();
    // Igual à API: atender e resolver é de quem responde chamados (cargo Encarregado); encerrar, de quem tem a permissão.
    const podeMover = (para) => (para === "fechado" ? pode("chamados.encerrar") : !!me.responde?.chamados);
    const destinos = (de) => COLUNAS.filter((c) => c !== de && c !== "novo" && podeMover(c));
    const [arrastando, setArrastando] = useState(null);
    const [sobre, setSobre] = useState(null);
    const [resolver, setResolver] = useState(null);
    const [solucao, setSolucao] = useState("");
    const [justificativa, setJustificativa] = useState("");
    const pedeJustificativa = !!resolver && me.justificar_prazo_vencido && prazoPassou(resolver.sla.vence_em);
    const [erro, setErro] = useState(null);
    const [ok, setOk] = useState(null);
    const chave = JSON.stringify(parametros);
    const dados = useCarregar(async () => {
        const [abertos, fechados] = await Promise.all([
            api.get(`/tickets${consulta({ ...parametros, situacao: "abertos", por_pagina: 100, ordenar: "sla_vence_em" })}`),
            api.get(`/tickets${consulta({ ...parametros, status: "fechado", por_pagina: 15, ordenar: "-atualizado_em" })}`),
        ]);
        return [...abertos.dados, ...fechados.dados];
    }, [chave]);

    async function mover(t, para) {
        setErro(null);
        setOk(null);
        if (t.status === para)
            return;
        if (!podeMover(para)) {
            setErro(new Error(para === "fechado" ? "Seu papel não pode encerrar chamados manualmente." : "Só quem tem o cargo Encarregado atende e resolve chamados."));
            return;
        }
        try {
            if (para === "em_atendimento" && t.status === "novo")
                await api.post(`/tickets/${t.id}/assumir`);
            else if (para === "resolvido") {
                setResolver(t);
                setJustificativa("");
                setSolucao((v) => v || (me.mensagem_ao_resolver ?? ""));
                return;
            }
            else
                await api.patch(`/tickets/${t.id}`, { status: para, ...(para === "fechado" ? { motivo: "Encerrado pelo quadro" } : {}) });
            setOk(`#${t.numero} movido para ${STATUS_TEXTO[para]}.`);
            dados.recarregar();
        }
        catch (e) {
            setErro(e);
        }
    }

    return (<>
      <p className="discreto">Arraste os cartões entre as colunas (ou use o menu do cartão). As regras são as mesmas do chamado: resolver pede a mensagem de solução, e encerrar direto é só para quem pode encerrar chamados.</p>
      <MensagemErro erro={erro}/><Aviso texto={ok} tipo="sucesso"/>
      {resolver && (<form className="cartao painel-acao" onSubmit={async (e) => {
                e.preventDefault();
                try {
                    await api.post(`/tickets/${resolver.id}/resolver`, { mensagem: solucao, ...(pedeJustificativa ? { justificativa } : {}) });
                    setOk(`#${resolver.numero} resolvido.`);
                    setResolver(null);
                    setSolucao("");
                    dados.recarregar();
                }
                catch (x) {
                    setErro(x);
                }
            }}>
          <label className="campo"><span>Solução para o cliente (#{resolver.numero} · {resolver.assunto})</span><textarea rows={3} required value={solucao} onChange={(e) => setSolucao(e.target.value)}/></label>
          {pedeJustificativa && <label className="campo"><span>Por que passou do prazo? (só a equipe vê)</span><textarea rows={2} maxLength={1000} required value={justificativa} onChange={(e) => setJustificativa(e.target.value)}/></label>}
          <div className="acoes"><button type="button" className="botao-secundario" onClick={() => setResolver(null)}>Cancelar</button><button type="submit" className="botao-principal">Marcar como resolvido</button></div>
        </form>)}
      {dados.carregando && !dados.dados && <Carregando />}
      <div className="kanban">
        {COLUNAS.map((col) => {
            const itens = dados.dados?.filter((t) => t.status === col) ?? [];
            return (<section key={col} className={`kanban-coluna col-${col} ${sobre === col ? "sobre" : ""}`} aria-label={STATUS_TEXTO[col]} onDragOver={(e) => { e.preventDefault(); setSobre(col); }} onDragLeave={() => setSobre(null)} onDrop={(e) => { e.preventDefault(); setSobre(null); if (arrastando)
                mover(arrastando, col); setArrastando(null); }}>
              <header><IconeStatus status={col}/> {STATUS_TEXTO[col]} <span className="kanban-total">{itens.length}</span></header>
              <div className="kanban-cartoes">
                {itens.map((t) => (<article key={t.id} className="kanban-cartao" draggable onDragStart={() => setArrastando(t)} onDragEnd={() => setArrastando(null)}>
                    <button type="button" className="kanban-titulo" onClick={() => ir({ nome: "detalhe", id: t.id })}><span className="numero">#{t.numero}</span> {t.assunto}</button>
                    <p className="discreto">{t.empresa_cliente.nome} · {nomeNivel(t.nivel)}</p>
                    <footer>
                      <span className="avatar mini" title={t.responsavel?.nome ?? "Sem responsável"}>{t.responsavel ? t.responsavel.nome.split(" ").map((p) => p[0]).slice(0, 2).join("") : "—"}</span>
                      {col !== "fechado" ? <EtiquetaSla ticket={t} texto={tempoRestante(t)}/> : <span className="discreto">{relativo(t.atualizado_em)}</span>}
                      {destinos(col).length > 0 && <select aria-label={`Mover #${t.numero}`} value="" onChange={(e) => e.target.value && mover(t, e.target.value)}>
                        <option value="">Mover…</option>{destinos(col).map((c) => <option key={c} value={c}>{STATUS_TEXTO[c]}</option>)}
                      </select>}
                    </footer>
                  </article>))}
                {itens.length === 0 && <p className="discreto kanban-vazio">Nenhum chamado.</p>}
              </div>
            </section>);
        })}
      </div>
    </>);
}

