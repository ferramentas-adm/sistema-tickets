// Detalhe do chamado para o time (escopo 11.2): cabeçalho com relógio do SLA, conversa com abas
// "Resposta ao cliente" e "Nota interna", respostas padrão, ações (assumir, escalar, aguardar cliente,
// resolver, prioridade, responsável, encerrar) e lateral com cliente, outros chamados e histórico.
import { useState } from "react";
import type { AvisoSegredo } from "../../api/cliente";
import type { Anexo, Nivel, Pagina, Prioridade, RespostaPadrao, Ticket, TicketDetalhe, Usuario } from "../../api/tipos";
import { Aviso, Cabecalho, Carregando, EtiquetaSla, EtiquetaStatus, MensagemErro, TempoCorrendo } from "../../componentes/comuns";
import { CaixaResposta, Conversa } from "../../componentes/conversa";
import { useCarregar, useSuporte } from "../../contexto";
import { dataHora, NIVEIS, NIVEL_TEXTO, nomeNivel, previsao, relativo, STATUS_TEXTO, tamanho, tempoRestante } from "../../util/formato";

const EVENTO_TEXTO: Record<string, string> = {
  criado: "Chamado aberto", status: "Status", nivel: "Nível", responsavel: "Responsável", prioridade: "Prioridade",
  sla_recalculado: "Prazo recalculado", sla_alerta: "Alerta de prazo", sla_vencido: "Prazo vencido",
  reaberto: "Reaberto", mensagem: "Mensagem",
};

type Painel = null | "escalar" | "resolver" | "encerrar";

/**
 * Topo do chamado: a solicitação do cliente inteira (quem pediu, empresa, assunto, explicação e
 * provas), o tempo que o chamado está correndo e a última resposta enviada ao cliente.
 * Fica acima de tudo para o atendente entender o pedido sem rolar a conversa.
 */
function SolicitacaoCliente({ c }: { c: TicketDetalhe }) {
  const { api, fuso } = useSuporte();
  const [erro, setErro] = useState<Error | null>(null);
  const encerradoEm = c.status === "fechado" ? c.fechado_em : c.status === "resolvido" ? c.resolvido_em : null;
  // Provas: anexos enviados pelo cliente (na abertura ou nas respostas dele).
  const doCliente = new Set(c.mensagens.filter((m) => m.autor_perfil === "cliente" || (c.aberto_por && m.autor_id === c.aberto_por.id)).map((m) => m.id));
  const provas = c.anexos.filter((a) => !a.mensagem_id || doCliente.has(a.mensagem_id));
  const ultimaAoCliente = [...c.mensagens].reverse().find((m) => m.tipo === "publica" && m.autor_perfil !== "cliente");
  async function abrir(a: Anexo) {
    try { window.open((await api.get<{ url: string }>(`/anexos/${a.id}`)).url, "_blank", "noopener"); } catch (e) { setErro(e as Error); }
  }
  const icone = (a: Anexo) => (a.tipo_mime.startsWith("image/") ? "🖼️" : a.tipo_mime.startsWith("video/") ? "🎬" : "📎");
  return (
    <section className="bloco solicitacao" aria-label="Solicitação do cliente">
      <div className="solicitacao-topo">
        <div>
          <span className="rotulo">Solicitação do cliente</span>
          <h2>{c.assunto}</h2>
          <p className="discreto">
            <strong>{c.aberto_por?.nome ?? "Sistema (API)"}</strong> · {c.empresa_cliente.nome} · {c.categoria.nome} · aberto em {dataHora(c.criado_em, fuso)}
          </p>
        </div>
        <div className={`relogio ${encerradoEm ? "" : c.sla.vencido ? "critico" : c.sla.alerta ? "atencao" : ""}`} title="Tempo desde a abertura do chamado">
          <span className="rotulo">{encerradoEm ? "Tempo total" : "Em aberto há"}</span>
          <strong><TempoCorrendo desde={c.criado_em} ate={encerradoEm} /></strong>
        </div>
      </div>
      <p className="solicitacao-texto">{c.descricao}</p>
      {Object.keys(c.campos_extras).length > 0 && (
        <dl className="campos-extras">
          {Object.entries(c.campos_extras).map(([k, v]) => <div key={k}><dt>{k.replaceAll("_", " ")}</dt><dd>{v}</dd></div>)}
        </dl>
      )}
      <div className="solicitacao-provas">
        <span className="rotulo">Prints e provas ({provas.length})</span>
        {provas.length ? (
          <ul className="lista-anexos">
            {provas.map((a) => (
              <li key={a.id}><button type="button" className="botao-link" onClick={() => abrir(a)}>{icone(a)} {a.nome_arquivo} <span className="discreto">({tamanho(a.tamanho_bytes)})</span></button></li>
            ))}
          </ul>
        ) : <p className="discreto">O cliente não anexou prints nem vídeos.</p>}
      </div>
      <p className="discreto solicitacao-ultima">
        {ultimaAoCliente
          ? <>Última resposta ao cliente: <strong>{ultimaAoCliente.autor_nome}</strong>, {relativo(ultimaAoCliente.criado_em)} (portal e e-mail)</>
          : <>Ainda sem resposta ao cliente.</>}
      </p>
      <MensagemErro erro={erro} />
    </section>
  );
}

/** Valores do histórico em português (nível e status). */
function fmtValor(tipo: string, v: string | null): string {
  if (!v) return "—";
  if (tipo === "nivel") return nomeNivel(v);
  if ((tipo === "status" || tipo === "criado" || tipo === "reaberto") && v in STATUS_TEXTO) {
    return STATUS_TEXTO[v as keyof typeof STATUS_TEXTO];
  }
  return v;
}

export function DetalheTime({ id }: { id: string }) {
  const { api, me, fuso, ir, voltar, pode } = useSuporte();
  // A API exige a permissão chamados.encerrar (não o perfil gestor).
  const podeEncerrar = pode("chamados.encerrar");
  const t = useCarregar(() => api.get<TicketDetalhe>(`/tickets/${id}`), [id]);
  const apoio = useCarregar(async () => {
    const [respostas, usuarios] = await Promise.all([
      api.get<{ dados: RespostaPadrao[] }>("/respostas-padrao"),
      api.get<Pagina<Usuario>>("/usuarios?por_pagina=100"),
    ]);
    return { respostas: respostas.dados.filter((r) => r.ativa), time: usuarios.dados.filter((u) => u.perfil !== "cliente" && u.ativo) };
  }, []);
  const outros = useCarregar(async () => {
    if (!t.dados) return null;
    return api.get<Pagina<Ticket>>(`/tickets?empresa_cliente_id=${t.dados.empresa_cliente.id}&por_pagina=6&ordenar=-criado_em`);
  }, [t.dados?.empresa_cliente.id]);

  const [painel, setPainel] = useState<Painel>(null);
  const [texto, setTexto] = useState("");
  const [nivel, setNivel] = useState<Nivel>("N2");
  const [erro, setErro] = useState<Error | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function acao(fn: () => Promise<unknown>) {
    setOcupado(true);
    setErro(null);
    setAviso(null);
    try {
      const r = (await fn()) as AvisoSegredo;
      setAviso(r?.aviso ?? null);
      setPainel(null);
      setTexto("");
      t.recarregar();
      outros.recarregar();
    } catch (e) {
      setErro(e as Error);
    } finally {
      setOcupado(false);
    }
  }

  if (t.carregando && !t.dados) return <div className="tela"><Carregando /></div>;
  if (!t.dados) return <div className="tela"><Cabecalho titulo="Chamado" aoVoltar={voltar} /><MensagemErro erro={t.erro} aoTentar={t.recarregar} /></div>;
  const c = t.dados;
  const aberto = ["novo", "em_atendimento", "aguardando_cliente"].includes(c.status);
  const souResponsavel = c.responsavel?.id === me.usuario?.id;
  const respostas = (apoio.dados?.respostas ?? []).filter((r) => !r.categoria_id || r.categoria_id === c.categoria.id);

  return (
    <div className="tela tela-larga">
      <Cabecalho titulo={`#${c.numero} · ${c.assunto}`} aoVoltar={voltar} />
      <SolicitacaoCliente c={c} />

      <section className="cabecalho-chamado bloco" aria-label="Resumo do chamado">
        <div><span className="rotulo">Empresa</span>{c.empresa_cliente.nome}</div>
        <div><span className="rotulo">Status</span><EtiquetaStatus status={c.status} /></div>
        <div>
          <span className="rotulo">Nível</span>
          {nomeNivel(c.nivel)}{c.fila.nome !== nomeNivel(c.nivel) && <span className="discreto"> · fila {c.fila.nome}</span>}
        </div>
        <div>
          <span className="rotulo">Prioridade</span>
          <select aria-label="Prioridade" value={c.prioridade} disabled={!aberto || ocupado}
            onChange={(e) => acao(() => api.patch(`/tickets/${id}`, { prioridade: e.target.value as Prioridade }))}>
            <option value="baixa">Baixa</option><option value="normal">Normal</option>
            <option value="alta">Alta</option><option value="urgente">Urgente</option>
          </select>
        </div>
        <div>
          <span className="rotulo">Responsável</span>
          <select aria-label="Responsável" value={c.responsavel?.id ?? ""} disabled={!aberto || ocupado}
            onChange={(e) => acao(() => api.patch(`/tickets/${id}`, { responsavel_id: e.target.value || null }))}>
            <option value="">Sem responsável</option>
            {apoio.dados?.time.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
          </select>
        </div>
        <div>
          <span className="rotulo">SLA</span>
          <EtiquetaSla ticket={c} texto={tempoRestante(c)} />
          {c.sla.vence_em && aberto && !c.sla.pausado && <span className="discreto"> vence {previsao(c.sla.vence_em, fuso)}</span>}
        </div>
      </section>

      <div className="acoes barra-acoes">
        {aberto && !souResponsavel && (
          <button type="button" className="botao-principal" disabled={ocupado} onClick={() => acao(() => api.post(`/tickets/${id}/assumir`))}>Assumir</button>
        )}
        {(c.status === "novo" || c.status === "em_atendimento") && (
          <button type="button" className="botao-secundario" onClick={() => {
            setNivel(NIVEIS.find((n) => n !== c.nivel) ?? "N2");
            setPainel(painel === "escalar" ? null : "escalar");
          }}>Escalar</button>
        )}
        {c.status === "em_atendimento" && (
          <button type="button" className="botao-secundario" onClick={() => setPainel(painel === "resolver" ? null : "resolver")}>Resolver</button>
        )}
        {podeEncerrar && c.status !== "fechado" && (
          <button type="button" className="botao-perigo" onClick={() => setPainel(painel === "encerrar" ? null : "encerrar")}>Encerrar</button>
        )}
      </div>

      {painel === "escalar" && (
        <form className="bloco painel-acao" onSubmit={(e) => { e.preventDefault(); acao(() => api.post(`/tickets/${id}/escalar`, { nivel, motivo: texto })); }}>
          <label className="campo-linha"><span>Novo nível</span>
            <select value={nivel} onChange={(e) => setNivel(e.target.value as Nivel)}>
              {NIVEIS.filter((n) => n !== c.nivel).map((n) => <option key={n} value={n}>{NIVEL_TEXTO[n]}</option>)}
            </select>
          </label>
          <label className="campo"><span>Motivo (vira nota interna)</span><textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} required /></label>
          <p className="dica">O chamado vai para a fila do novo nível, sem responsável, e o prazo recomeça.</p>
          <div className="acoes"><button type="submit" className="botao-principal" disabled={ocupado || !texto.trim() || nivel === c.nivel}>Escalar</button></div>
        </form>
      )}
      {painel === "resolver" && (
        <form className="bloco painel-acao" onSubmit={(e) => { e.preventDefault(); acao(() => api.post(`/tickets/${id}/resolver`, { mensagem: texto })); }}>
          <label className="campo"><span>Mensagem de solução para o cliente</span><textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={4} required /></label>
          <div className="acoes"><button type="submit" className="botao-principal" disabled={ocupado || !texto.trim()}>Marcar como resolvido</button></div>
        </form>
      )}
      {painel === "encerrar" && (
        <form className="bloco painel-acao" onSubmit={(e) => { e.preventDefault(); acao(() => api.patch(`/tickets/${id}`, { status: "fechado", motivo: texto })); }}>
          <label className="campo"><span>Motivo do encerramento (ex.: duplicado, indevido)</span><input value={texto} onChange={(e) => setTexto(e.target.value)} required /></label>
          <div className="acoes"><button type="submit" className="botao-perigo" disabled={ocupado || !texto.trim()}>Encerrar chamado</button></div>
        </form>
      )}
      <MensagemErro erro={erro} />
      <Aviso texto={aviso} tipo="atencao" />

      <div className="duas-colunas">
        <div className="coluna-principal">
          <Conversa ticket={c} visaoCliente={false} />
          {c.status !== "fechado" && <CaixaResposta ticket={c} modoTime respostasPadrao={respostas} aoEnviar={t.recarregar} />}
        </div>

        <aside className="lateral" aria-label="Informações do chamado">
          <section className="bloco">
            <h2>Cliente</h2>
            <p><strong>{c.empresa_cliente.nome}</strong></p>
            <p>Aberto por: {c.aberto_por?.nome ?? "Sistema (API)"}</p>
            <p className="discreto">Aberto em {dataHora(c.criado_em, fuso)} · origem {c.origem}</p>
            {c.reaberto_qtd > 0 && <p className="discreto">Reaberto {c.reaberto_qtd}×</p>}
          </section>

          <section className="bloco">
            <h2>Outros chamados da empresa</h2>
            <ul className="lista-compacta">
              {outros.dados?.dados.filter((o) => o.id !== c.id).slice(0, 5).map((o) => (
                <li key={o.id}>
                  <button type="button" className="botao-link" onClick={() => ir({ nome: "detalhe", id: o.id })}>#{o.numero} {o.assunto}</button>
                  <span className="discreto"> · {STATUS_TEXTO[o.status]}</span>
                </li>
              ))}
              {outros.dados && outros.dados.dados.filter((o) => o.id !== c.id).length === 0 && <li className="discreto">Nenhum.</li>}
            </ul>
          </section>

          <section className="bloco">
            <h2>Histórico</h2>
            <ol className="historico">
              {(c.eventos ?? []).filter((e) => e.tipo !== "mensagem").map((e) => (
                <li key={e.id}>
                  <span>{EVENTO_TEXTO[e.tipo] ?? e.tipo}</span>
                  {(e.de || e.para) && e.tipo !== "sla_recalculado" && e.tipo !== "responsavel" && (
                    <span className="discreto"> {fmtValor(e.tipo, e.de)} → {fmtValor(e.tipo, e.para)}</span>
                  )}
                  {e.tipo === "sla_recalculado" && e.para && <span className="discreto"> novo prazo {dataHora(e.para, fuso)}</span>}
                  {typeof e.dados.motivo === "string" && <span className="discreto"> · {e.dados.motivo}</span>}
                  <br /><time className="discreto">{dataHora(e.criado_em, fuso)}{e.autor_nome ? ` · ${e.autor_nome}` : " · sistema"}</time>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}
