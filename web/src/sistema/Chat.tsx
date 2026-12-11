// Chat ao vivo: console do consultor, histórico, equipe e pausas, e o widget flutuante do cliente.
import { useEffect, useRef, useState } from "react";
import type { Categoria, Fila, Pagina, Usuario } from "../api/tipos";
import type { Chat, ConfigChat, MensagemChat } from "../api/tiposSistema";
import { Cabecalho, Carregando, MensagemErro } from "../componentes/comuns";
import { useCarregar, useSuporte } from "../contexto";
import { dataHora, relativo } from "../util/formato";
import { formatar } from "./graficos";
import { Icone } from "./icones";

const POLL_MS = 2000;
type Detalhe = { chat: Chat; mensagens: MensagemChat[]; respostas_bot?: Record<string, string>; outros_chamados?: { id: string; numero: number; assunto: string; status: string }[] };

function usePolling(fn: () => void, ms: number, deps: unknown[]) {
  useEffect(() => {
    fn();
    const t = setInterval(fn, ms);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export function Bolhas({ mensagens, eu }: { mensagens: MensagemChat[]; eu: "cliente" | "atendente" }) {
  const { fuso } = useSuporte();
  const fim = useRef<HTMLDivElement>(null);
  useEffect(() => { fim.current?.scrollIntoView({ block: "end" }); }, [mensagens.length]);
  return (
    <div className="bolhas" aria-live="polite">
      {mensagens.map((m) => m.autor === "sistema" ? (
        <p key={m.id} className="bolha-sistema">{m.texto}</p>
      ) : (
        <div key={m.id} className={`bolha ${m.autor === eu ? "minha" : "outra"} autor-${m.autor}`}>
          <span className="bolha-autor">{m.autor === "bot" ? "🤖 " : ""}{m.autor_nome ?? m.autor}</span>
          <p>{m.texto}</p>
          <time>{new Date(m.criado_em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: fuso })}</time>
        </div>
      ))}
      <div ref={fim} />
    </div>
  );
}

const espera = (iso: string | null) => (iso ? Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000)) : 0);

// ---------------------------------------------------------------- console do consultor

export function ConsoleChat() {
  const { api, me, ir, fuso } = useSuporte();
  const [lista, setLista] = useState<{ dados: Chat[]; minha_capacidade: number; meu_status: string } | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [det, setDet] = useState<Detalhe | null>(null);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<Error | null>(null);
  const [painel, setPainel] = useState<null | "transferir" | "converter">(null);
  const apoio = useCarregar(async () => ({
    filas: (await api.get<{ dados: Fila[] }>("/filas")).dados,
    time: (await api.get<Pagina<Usuario>>("/usuarios?por_pagina=100")).dados.filter((u) => u.perfil !== "cliente" && u.ativo),
    categorias: (await api.get<{ dados: Categoria[] }>("/categorias")).dados,
  }), []);

  // Erro das consultas periódicas: some sozinho quando a consulta volta a funcionar.
  // O erro de uma ação (aceitar, enviar, encerrar...) fica até a próxima ação.
  const [erroConsulta, setErroConsulta] = useState<Error | null>(null);
  // Conversa selecionada agora: resposta de uma conversa anterior que chega atrasada é descartada.
  const selAtual = useRef(sel);
  selAtual.current = sel;
  const carregarDet = (id: string) => api.get<Detalhe>(`/chats/${id}`).then((d) => { if (selAtual.current === id) setDet(d); });

  useEffect(() => { setDet(null); setPainel(null); }, [sel]);
  usePolling(() => { api.get<typeof lista>("/chats?situacao=ativos").then((r) => { setLista(r); setErroConsulta(null); }).catch(setErroConsulta); }, POLL_MS, []);
  usePolling(() => { if (sel) carregarDet(sel).catch(setErroConsulta); }, POLL_MS, [sel]);

  const meus = lista?.dados.filter((c) => c.status === "em_atendimento") ?? [];
  const fila = lista?.dados.filter((c) => c.status === "espera") ?? [];
  async function acao(fn: () => Promise<unknown>) {
    try { await fn(); setErro(null); const r = await api.get<typeof lista>("/chats?situacao=ativos"); setLista(r); if (sel) await carregarDet(sel); } catch (e) { setErro(e as Error); }
  }
  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!texto.trim() || !sel) return;
    const t = texto; setTexto("");
    await acao(() => api.post(`/chats/${sel}/mensagens`, { texto: t }));
  }
  const c = det?.chat;
  const meu = c?.atendente_id === me.usuario?.id && c?.status === "em_atendimento";

  return (
    <div className="pagina pagina-chat">
      <Cabecalho titulo="Chat ao vivo">
        <span className="discreto">{meus.length} de {lista?.minha_capacidade ?? 3} conversas · status: {lista?.meu_status ?? "—"}</span>
      </Cabecalho>
      <MensagemErro erro={erro ?? erroConsulta} />
      <div className="console-chat">
        <aside className="console-lista">
          <h2 className="faixa faixa-verde">Em atendimento <span>{meus.length}</span></h2>
          <ul>
            {meus.map((x) => (
              <li key={x.id}><button type="button" className={`item-chat ${sel === x.id ? "ativo" : ""}`} onClick={() => setSel(x.id)}>
                <strong>{x.cliente.nome}</strong>{x.nao_lidas > 0 && <span className="menu-contador">{x.nao_lidas}</span>}
                <small>{x.cliente.empresa ?? "—"} · #{x.numero}</small>
              </button></li>
            ))}
            {meus.length === 0 && <li className="discreto vazio">Nenhuma conversa com você.</li>}
          </ul>
          <h2 className="faixa faixa-amarela">Em espera <span>{fila.length}</span></h2>
          <ul>
            {fila.map((x) => (
              <li key={x.id}><button type="button" className={`item-chat ${sel === x.id ? "ativo" : ""}`} onClick={() => setSel(x.id)}>
                <strong>{x.cliente.nome}</strong><span className="espera">{espera(x.entrou_fila_em)} min</span>
                <small>{x.fila_nome} · {x.posicao_fila}º da fila</small>
              </button></li>
            ))}
            {fila.length === 0 && <li className="discreto vazio">{me.demonstracao ? "Ninguém esperando. Novos clientes aparecem aqui sozinhos na demonstração." : "Ninguém esperando. Novas conversas aparecem aqui sozinhas."}</li>}
          </ul>
        </aside>

        <section className="console-conversa" aria-label="Conversa">
          {!c && <div className="vazio-grande"><Icone nome="chat" tamanho={40} /><p>Escolha uma conversa ao lado ou aceite alguém da fila.</p></div>}
          {c && (
            <>
              <header className="conversa-topo">
                <div><strong>{c.cliente.nome}</strong> <span className="discreto">· {c.cliente.empresa ?? "—"} · chat #{c.numero}</span></div>
                <div className="acoes-inline">
                  {c.status === "espera" && <button type="button" className="botao-principal" onClick={() => acao(() => api.post(`/chats/${c.id}/aceitar`))}>Aceitar conversa</button>}
                  {meu && <>
                    <button type="button" className="botao-secundario" onClick={() => setPainel(painel === "transferir" ? null : "transferir")}>Transferir</button>
                    <button type="button" className="botao-secundario" onClick={() => setPainel(painel === "converter" ? null : "converter")}>Abrir chamado</button>
                    <button type="button" className="botao-perigo" onClick={() => acao(() => api.post(`/chats/${c.id}/encerrar`))}>Encerrar</button>
                  </>}
                </div>
              </header>
              {painel === "transferir" && meu && (
                <div className="painel-inline">
                  <span>Transferir para:</span>
                  {apoio.dados?.filas.map((f) => <button key={f.id} type="button" className="botao-link" onClick={() => { setPainel(null); acao(() => api.post(`/chats/${c.id}/transferir`, { fila_id: f.id })); }}>fila {f.nome}</button>)}
                  {apoio.dados?.time.filter((u) => u.id !== me.usuario?.id).map((u) => <button key={u.id} type="button" className="botao-link" onClick={() => { setPainel(null); acao(() => api.post(`/chats/${c.id}/transferir`, { atendente_id: u.id })); }}>{u.nome}</button>)}
                </div>
              )}
              {painel === "converter" && meu && (
                <form className="painel-inline" onSubmit={async (e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  setPainel(null);
                  await acao(() => api.post(`/chats/${c.id}/converter`, { assunto: f.get("assunto"), categoria_id: f.get("categoria") }));
                }}>
                  <input name="assunto" placeholder="Assunto do chamado" required minLength={5} />
                  <select name="categoria">{apoio.dados?.categorias.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
                  <button type="submit" className="botao-principal">Criar chamado com a conversa</button>
                </form>
              )}
              <Bolhas mensagens={det!.mensagens} eu="atendente" />
              {meu ? (
                <form className="caixa-chat" onSubmit={enviar}>
                  <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva e tecle Enter…" aria-label="Mensagem" autoFocus />
                  <button type="submit" className="botao-principal" aria-label="Enviar"><Icone nome="enviar" /></button>
                </form>
              ) : c.status === "encerrado" || c.status === "abandonado" ? (
                <p className="discreto rodape-conversa">Conversa {c.status === "abandonado" ? "abandonada pelo cliente" : "encerrada"}{c.nota ? ` · nota ${c.nota}/5` : ""}.</p>
              ) : c.status === "em_atendimento" ? <p className="discreto rodape-conversa">Em atendimento com {c.atendente_nome}.</p> : null}
            </>
          )}
        </section>

        <aside className="console-info" aria-label="Informações do cliente">
          {c ? (
            <>
              <h2>Cliente</h2>
              <p><strong>{c.cliente.nome}</strong></p>
              <p className="discreto">{c.cliente.empresa ?? "Sem empresa"}</p>
              {det?.respostas_bot && Object.keys(det.respostas_bot).length > 0 && (
                <>
                  <h3>Respostas ao chatbot</h3>
                  <dl className="campos-extras">{Object.entries(det.respostas_bot).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
                </>
              )}
              <h3>Na fila desde</h3><p className="discreto">{c.entrou_fila_em ? `${dataHora(c.entrou_fila_em, fuso)} (${espera(c.entrou_fila_em)} min)` : "—"}</p>
              <h3>Chamados do cliente</h3>
              <ul className="lista-compacta">
                {det?.outros_chamados?.map((t) => <li key={t.id}><button type="button" className="botao-link" onClick={() => ir({ nome: "detalhe", id: t.id })}>#{t.numero} {t.assunto}</button></li>)}
                {!det?.outros_chamados?.length && <li className="discreto">Nenhum.</li>}
              </ul>
              {c.ticket_id && <p className="aviso aviso-info">Esta conversa virou chamado.</p>}
            </>
          ) : <p className="discreto">Selecione uma conversa.</p>}
        </aside>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- histórico

export function HistoricoChat() {
  const { api, pode } = useSuporte();
  const [meus, setMeus] = useState(!pode("chat.supervisionar"));
  const [busca, setBusca] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const lista = useCarregar(() => api.get<{ dados: Chat[] }>(`/chats?situacao=historico&meus=${meus ? 1 : 0}&busca=${encodeURIComponent(busca)}`), [meus, busca]);
  const det = useCarregar(async () => (sel ? api.get<Detalhe>(`/chats/${sel}`) : null), [sel]);
  return (
    <div className="pagina">
      <Cabecalho titulo="Histórico do chat" />
      <div className="filtros-barra">
        <input type="search" placeholder="Buscar cliente ou nº" value={busca} onChange={(e) => setBusca(e.target.value)} />
        {pode("chat.supervisionar") && (
          <div className="alternador" role="group">
            <button type="button" aria-pressed={!meus} onClick={() => setMeus(false)}>Toda a equipe</button>
            <button type="button" aria-pressed={meus} onClick={() => setMeus(true)}>Só os meus</button>
          </div>
        )}
      </div>
      <div className="grade-2 grade-historico">
        <div className="tabela-rolagem cartao">
          <table className="tabela">
            <thead><tr><th>Nº</th><th>Cliente</th><th>Atendente</th><th>Espera</th><th>Duração</th><th>Nota</th><th>Quando</th></tr></thead>
            <tbody>
              {lista.dados?.dados.map((c) => {
                const esp = c.atendido_em && c.entrou_fila_em ? (Date.parse(c.atendido_em) - Date.parse(c.entrou_fila_em)) / 60_000 : null;
                const dur = c.encerrado_em && c.atendido_em ? (Date.parse(c.encerrado_em) - Date.parse(c.atendido_em)) / 60_000 : null;
                return (
                  <tr key={c.id} tabIndex={0} className={sel === c.id ? "selecionada" : ""} onClick={() => setSel(c.id)} onKeyDown={(e) => e.key === "Enter" && setSel(c.id)}>
                    <td className="numero">#{c.numero}</td><td>{c.cliente.nome}</td><td>{c.atendente_nome ?? <span className="etiqueta sla-vencido">Abandonou</span>}</td>
                    <td>{formatar(esp, "minutos")}</td><td>{formatar(dur, "minutos")}</td><td>{c.nota ? `${"★".repeat(c.nota)}` : "—"}</td><td className="discreto">{relativo(c.encerrado_em ?? c.criado_em)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <section className="cartao">
          {!det.dados ? <p className="discreto">Clique numa conversa para ver as mensagens.</p> : (
            <>
              <h2>Chat #{det.dados.chat.numero} · {det.dados.chat.cliente.nome}</h2>
              {det.dados.chat.comentario_nota && <p className="aviso aviso-info">“{det.dados.chat.comentario_nota}” — nota {det.dados.chat.nota}/5</p>}
              <Bolhas mensagens={det.dados.mensagens} eu="atendente" />
            </>
          )}
        </section>
      </div>
      {lista.carregando && !lista.dados && <Carregando />}
    </div>
  );
}

// ---------------------------------------------------------------- equipe e pausas

/** Equipe e pausas: status de cada atendente agora e pausas recentes. Fica em Administração › Atendimento online. */
export function EquipeChat() {
  const { api, ir, fuso } = useSuporte();
  const [versao, setVersao] = useState(0);
  usePolling(() => setVersao((v) => v + 1), 5000, []);
  const st = useCarregar(() => api.get<{ dados: { id: string; nome: string; status: string; motivo_pausa: string | null; filas: string[]; chats_ativos: number; chamados_abertos: number }[]; fila_espera: number }>("/equipe/status"), [versao]);
  const pausas = useCarregar(() => api.get<{ dados: { id: string; usuario_nome: string; motivo: string; inicio: string; fim: string | null; minutos: number }[] }>("/pausas"), [versao]);
  const conta = (s: string) => st.dados?.dados.filter((x) => x.status === s).length ?? 0;
  return (
    <div>
      <div className="secao-topo"><div><h2>Equipe e pausas</h2><p className="discreto">Quem está online, em pausa ou offline agora, e as pausas recentes. Atualiza a cada 5 segundos.</p></div></div>
      <div className="atalhos">
        <div className="atalho"><strong>{st.dados?.dados.length ?? "—"}</strong><span>Atendentes</span></div>
        <div className="atalho"><strong>{conta("online")}</strong><span><span className="ponto-status st-online" /> Online</span></div>
        <div className="atalho"><strong>{conta("pausa")}</strong><span><span className="ponto-status st-pausa" /> Em pausa</span></div>
        <div className="atalho"><strong>{conta("offline")}</strong><span><span className="ponto-status st-offline" /> Offline</span></div>
        <div className={`atalho ${st.dados?.fila_espera ? "atencao" : ""}`}><strong>{st.dados?.fila_espera ?? "—"}</strong><span>Na fila do chat</span></div>
      </div>
      <div className="grade-2">
        <section className="cartao">
          <h2>Status agora</h2>
          <ul className="lista-equipe">
            {st.dados?.dados.map((u) => (
              <li key={u.id}>
                <span className="avatar">{u.nome.split(" ").map((p) => p[0]).slice(0, 2).join("")}</span>
                <span><strong><button type="button" className="botao-link" title="Ver chamados, tratativas e tempos" onClick={() => ir({ nome: "atendente", id: u.id })}>{u.nome}</button></strong><small>{u.filas.join(", ") || "Sem filas"}</small></span>
                <span className="discreto">{u.chats_ativos} chat(s) · {u.chamados_abertos} chamado(s)</span>
                <span className={`etiqueta st-et-${u.status}`}><span className={`ponto-status st-${u.status}`} /> {u.status === "pausa" ? `Pausa: ${u.motivo_pausa}` : u.status === "online" ? "Online" : "Offline"}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="cartao">
          <h2>Pausas recentes</h2>
          <table className="tabela">
            <thead><tr><th>Atendente</th><th>Motivo</th><th>Início</th><th className="num">Duração</th></tr></thead>
            <tbody>{pausas.dados?.dados.slice(0, 20).map((p) => (
              <tr key={p.id}><td>{p.usuario_nome}</td><td>{p.motivo}</td><td>{dataHora(p.inicio, fuso)}</td><td className="num">{p.fim ? `${p.minutos} min` : <span className="etiqueta st-et-pausa">em andamento · {p.minutos} min</span>}</td></tr>
            ))}</tbody>
          </table>
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- widget do cliente

/**
 * Chat do cliente. Sozinho, tem o próprio botão flutuante. Com controle (usado pelo menu
 * flutuante <MenuSuporte>), quem abre e fecha é o menu e o botão próprio não aparece.
 */
export function WidgetChat({ controle }: { controle?: { aberto: boolean; definir: (v: boolean) => void; posicao?: "direita" | "esquerda" } } = {}) {
  const { api } = useSuporte();
  const [abertoLocal, setAbertoLocal] = useState(false);
  const aberto = controle ? controle.aberto : abertoLocal;
  const setAberto = controle ? controle.definir : setAbertoLocal;
  const [cfg, setCfg] = useState<(ConfigChat & { online: boolean; dentro_horario: boolean }) | null>(null);
  const [det, setDet] = useState<Detalhe | null>(null);
  const [texto, setTexto] = useState("");
  const [nota, setNota] = useState(0);
  const [comentario, setComentario] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => { api.get<typeof cfg>("/chat/config").then(setCfg).catch(() => undefined); }, [api]);
  usePolling(() => {
    if (!aberto && !det) { api.get<{ chat: Chat | null; mensagens: MensagemChat[] }>("/chat/ativo").then((r) => r.chat && setDet(r as Detalhe)).catch(() => undefined); return; }
    if (det?.chat) api.get<Detalhe>(`/chat/${det.chat.id}`).then(setDet).catch(() => undefined);
  }, POLL_MS, [aberto, det?.chat.id]);

  if (!cfg?.ativo) return null;
  const c = det?.chat;
  const ultimaComOpcoes = det?.mensagens.filter((m) => m.autor !== "sistema").at(-1);

  async function iniciar() {
    try { setDet(await api.post<Detalhe>("/chat/iniciar")); setErro(null); } catch (e) { setErro((e as Error).message); }
  }
  async function enviar(t: string, opcao?: string) {
    if (!c) return;
    try { setDet(await api.post<Detalhe>(`/chat/${c.id}/mensagens`, opcao !== undefined ? { opcao_id: opcao } : { texto: t })); setTexto(""); } catch (e) { setErro((e as Error).message); }
  }
  async function avaliar() {
    if (!c) return;
    try { await api.post(`/chat/${c.id}/avaliar`, { nota, comentario }); setDet({ ...det!, chat: { ...c, nota } }); } catch (e) { setErro((e as Error).message); }
  }

  return (
    <div className={`widget-chat pos-${controle?.posicao ?? cfg.posicao}${controle ? " controlado" : ""}`} style={{ "--cor-widget": cfg.cor } as React.CSSProperties}>
      {aberto && (
        <section className="widget-janela" role="dialog" aria-label={cfg.titulo}>
          <header className="widget-topo">
            <div><strong>{cfg.titulo}</strong><small>{cfg.online ? "● Consultores online" : cfg.dentro_horario ? "Consultores ocupados: você entra na fila" : "Fora do horário de atendimento"}</small></div>
            <button type="button" className="botao-icone claro" aria-label="Minimizar" onClick={() => setAberto(false)}><Icone nome="fechar" /></button>
          </header>
          <div className="widget-corpo">
            {!c && (
              <div className="widget-boasvindas">
                <p>{cfg.saudacao}</p>
                {!cfg.dentro_horario && <p className="aviso aviso-atencao">{cfg.mensagem_offline}</p>}
                <button type="button" className="botao-principal" onClick={iniciar}>Iniciar conversa</button>
              </div>
            )}
            {c && (
              <>
                {c.status === "espera" && (
                  <div className="widget-fila" role="status">
                    <strong>Você é o {c.posicao_fila}º da fila</strong>
                    <span>Tempo estimado: ~{c.espera_estimada_min} min. Pode continuar navegando; avisamos aqui.</span>
                  </div>
                )}
                {c.status === "em_atendimento" && <div className="widget-fila atendendo" role="status">Em atendimento com <strong>{c.atendente_nome}</strong></div>}
                <Bolhas mensagens={det!.mensagens} eu="cliente" />
                {c.status === "bot" && ultimaComOpcoes?.opcoes && (
                  <div className="widget-opcoes">
                    {ultimaComOpcoes.opcoes.map((o) => <button key={o.id} type="button" className="botao-secundario" onClick={() => enviar(o.rotulo, o.id)}>{o.rotulo}</button>)}
                  </div>
                )}
                {(c.status === "encerrado" && c.atendente_id && !c.nota && cfg.avaliacao_ao_final) && (
                  <div className="widget-avaliacao">
                    <strong>Como foi o atendimento?</strong>
                    <div className="estrelas" role="radiogroup" aria-label="Nota">
                      {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={nota === n} aria-label={`${n} estrela${n > 1 ? "s" : ""}`} className={n <= nota ? "cheia" : ""} onClick={() => setNota(n)}>★</button>)}
                    </div>
                    <textarea rows={2} placeholder="Quer deixar um comentário? (opcional)" value={comentario} onChange={(e) => setComentario(e.target.value)} />
                    <button type="button" className="botao-principal" disabled={!nota} onClick={avaliar}>Enviar avaliação</button>
                  </div>
                )}
                {c.nota && <p className="bolha-sistema">Obrigado pela avaliação! ⭐ {c.nota}/5</p>}
              </>
            )}
            {erro && <p className="aviso aviso-erro">{erro}</p>}
          </div>
          {c && ["bot", "espera", "em_atendimento"].includes(c.status) && (
            <form className="widget-caixa" onSubmit={(e) => { e.preventDefault(); if (texto.trim()) enviar(texto); }}>
              <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva sua mensagem…" aria-label="Mensagem" />
              <button type="submit" className="botao-principal" aria-label="Enviar"><Icone nome="enviar" /></button>
            </form>
          )}
          {c && ["bot", "espera", "em_atendimento"].includes(c.status) && (
            <button type="button" className="botao-link widget-sair" onClick={async () => { try { await api.post(`/chat/${c.id}/encerrar`); setDet(await api.get<Detalhe>(`/chat/${c.id}`)); setErro(null); } catch (e) { setErro((e as Error).message); } }}>Encerrar conversa</button>
          )}
          {c && (c.status === "encerrado" || c.status === "abandonado") && (c.nota || !c.atendente_id) && (
            <button type="button" className="botao-link widget-sair" onClick={() => { setDet(null); setNota(0); setComentario(""); }}>Nova conversa</button>
          )}
        </section>
      )}
      {!controle && <button type="button" className="widget-botao" aria-label={aberto ? "Fechar chat" : "Abrir chat com o suporte"} aria-expanded={aberto} onClick={() => { if (!aberto) api.get<typeof cfg>("/chat/config").then(setCfg).catch(() => undefined); setAberto(!aberto); }}>
        <Icone nome={aberto ? "fechar" : "chat"} tamanho={26} />
        {!aberto && c && ["espera", "em_atendimento"].includes(c.status) && <span className="widget-ponto" />}
      </button>}
    </div>
  );
}
