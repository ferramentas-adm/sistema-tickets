// Satisfação (avaliações), construtor de chatbot com simulador e base de conhecimento.
import { useEffect, useState } from "react";
import type { Categoria, Fila, Pagina, Usuario } from "../api/tipos";
import type { Artigo, Avaliacao, BlocoChatbot, Chatbot, Grafico, Kpi, Produto } from "../api/tiposSistema";
import { buscarArtigos } from "../../../supabase/functions/_shared/conhecimento.ts";
import { Aviso, Cabecalho, Carregando, MensagemErro } from "../componentes/comuns";
import { useCarregar, useSuporte } from "../contexto";
import { relativo } from "../util/formato";
import { KpiCard } from "./graficos";
import { Icone } from "./icones";
import { Cartao, GraficoComTabela } from "./Painel";

/** Avaliações dos clientes. Fica dentro de Relatórios › Satisfação (embutido): período e atendente vêm da tela de relatórios. */
export function Avaliacoes({ embutido = false, dias: diasFora, atendente: atendenteFora }: { embutido?: boolean; dias?: number; atendente?: string } = {}) {
  const { api } = useSuporte();
  const [diasProprio, setDias] = useState(30);
  const [origem, setOrigem] = useState("");
  const [atendenteProprio, setAtendente] = useState("");
  const dias = diasFora ?? diasProprio;
  const atendente = atendenteFora ?? atendenteProprio;
  const [nota, setNota] = useState(0);
  const time = useCarregar(async () => (await api.get<Pagina<Usuario>>("/usuarios?por_pagina=100")).dados.filter((u) => u.perfil !== "cliente"), []);
  const r = useCarregar(() => api.get<{ dados: Avaliacao[]; kpis: Kpi[]; distribuicao: Grafico; total: number }>(`/avaliacoes?dias=${dias}&origem=${origem}&atendente_id=${atendente}`), [dias, origem, atendente]);
  const lista = (r.dados?.dados ?? []).filter((a) => !nota || a.nota === nota);
  return (
    <div className={embutido ? "" : "pagina"}>
      {embutido ? <h2 className="titulo-secao">Avaliações dos clientes</h2> : <Cabecalho titulo="Avaliações dos clientes" />}
      <div className="filtros-barra">
        {!embutido && <div className="alternador" role="group" aria-label="Período">{[7, 30, 90].map((d) => <button key={d} type="button" aria-pressed={dias === d} onClick={() => setDias(d)}>{d} dias</button>)}</div>}
        <select aria-label="Origem" value={origem} onChange={(e) => setOrigem(e.target.value)}><option value="">Chamados e chats</option><option value="chamado">Só chamados</option><option value="chat">Só chats</option></select>
        {!embutido && <select aria-label="Atendente" value={atendente} onChange={(e) => setAtendente(e.target.value)}><option value="">Toda a equipe</option>{time.dados?.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select>}
        <select aria-label="Nota" value={nota} onChange={(e) => setNota(Number(e.target.value))}><option value={0}>Todas as notas</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{"★".repeat(n)} ({n})</option>)}</select>
      </div>
      {r.carregando && !r.dados && <Carregando />}
      <MensagemErro erro={r.erro} aoTentar={r.recarregar} />
      {r.dados && (
        <>
          {!embutido && <div className="grade-kpis">{r.dados.kpis.map((k) => <KpiCard key={k.chave} k={k} />)}
            <div className="kpi"><span className="kpi-rotulo">Avaliações recebidas</span><strong className="kpi-valor">{r.dados.total}</strong><span className="kpi-delta neutro">no período</span></div>
          </div>}
          {!embutido && <div className="grade-2">
            <Cartao titulo="Distribuição das notas"><GraficoComTabela g={r.dados.distribuicao} titulo="Notas" /></Cartao>
            <Cartao titulo="Como funciona">
              <ul className="lista-check">
                <li>Ao <strong>resolver um chamado</strong>, o cliente recebe o pedido de nota (1 a 5) e, se ligado, a pergunta de NPS (0 a 10).</li>
                <li>Ao <strong>encerrar um chat</strong>, o widget mostra as estrelas e o campo de comentário.</li>
                <li>Configure em Administração › Políticas de chamados › Avaliação.</li>
              </ul>
            </Cartao>
          </div>}
          <Cartao titulo={embutido ? "Comentários e notas" : "Avaliações"} subtitulo={`${lista.length} no filtro · ${r.dados.total} no período`}>
            <ul className="lista-avaliacoes">
              {lista.slice(0, 60).map((a) => (
                <li key={a.id}>
                  <span className={`nota-circulo n${a.nota}`} aria-label={`Nota ${a.nota}`}>{a.nota}</span>
                  <div>
                    <strong>{a.cliente_nome}</strong> <span className="discreto">· {a.empresa ?? "—"} · {a.origem === "chat" ? "Chat" : "Chamado"} #{a.numero} · {a.atendente_nome ?? "—"}</span>
                    {a.comentario ? <p>“{a.comentario}”</p> : <p className="discreto">Sem comentário.</p>}
                  </div>
                  <span className="discreto">{a.nps !== null ? `NPS ${a.nps} · ` : ""}{relativo(a.criado_em)}</span>
                </li>
              ))}
            </ul>
          </Cartao>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- chatbot

const TIPOS: Record<BlocoChatbot["tipo"], string> = {
  mensagem: "Mensagem", menu: "Menu de opções", pergunta: "Pedir um dado", artigo: "Sugerir artigo",
  transferir: "Passar para consultor", abrir_chamado: "Abrir chamado", encerrar: "Encerrar",
};
const novoBloco = (tipo: BlocoChatbot["tipo"], id: string): BlocoChatbot => {
  switch (tipo) {
    case "mensagem": return { id, tipo, texto: "Nova mensagem", proximo: null };
    case "menu": return { id, tipo, texto: "Escolha uma opção:", opcoes: [{ rotulo: "Opção 1", proximo: null }] };
    case "pergunta": return { id, tipo, texto: "Qual é o seu e-mail?", variavel: "email", proximo: null };
    case "artigo": return { id, tipo, texto: "Este artigo pode ajudar:", artigo_id: null, proximo: null };
    case "transferir": return { id, tipo, texto: "Vou te passar para um consultor.", fila_id: "fila-basico" };
    case "abrir_chamado": return { id, tipo, texto: "Vou abrir um chamado para você.", categoria_id: null };
    case "encerrar": return { id, tipo, texto: "Obrigado pelo contato!" };
  }
};

/** Construtor de chatbot. Fica em Administração › Atendimento online › Chatbots. */
export function Chatbots() {
  const { api } = useSuporte();
  const lista = useCarregar(() => api.get<{ dados: Chatbot[]; em_uso: string | null }>("/chatbots"), []);
  const apoio = useCarregar(async () => ({
    filas: (await api.get<{ dados: Fila[] }>("/filas")).dados,
    categorias: (await api.get<{ dados: Categoria[] }>("/categorias")).dados,
    artigos: (await api.get<{ dados: Artigo[] }>("/artigos")).dados,
  }), []);
  const [bot, setBot] = useState<Chatbot | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [erro, setErro] = useState<Error | null>(null);
  useEffect(() => { if (!bot && lista.dados?.dados[0]) setBot(structuredClone(lista.dados.dados[0])); }, [lista.dados]); // eslint-disable-line react-hooks/exhaustive-deps

  const atualizar = (i: number, b: BlocoChatbot) => setBot({ ...bot!, blocos: bot!.blocos.map((x, k) => (k === i ? b : x)) });
  async function salvar(usar = false) {
    try {
      await api.put(`/chatbots/${bot!.id}`, { ...bot, ...(usar ? { ativo: true, usar_no_chat: true } : {}) });
      setOk(usar ? "Chatbot publicado no chat do site." : "Rascunho salvo."); setErro(null); lista.recarregar();
    } catch (e) { setErro(e as Error); }
  }
  const destinos = bot?.blocos.map((b) => ({ id: b.id, rotulo: `${TIPOS[b.tipo]}: ${b.texto.slice(0, 30)}` })) ?? [];
  const SelDestino = ({ v, on }: { v: string | null; on: (x: string | null) => void }) => (
    <select value={v ?? ""} onChange={(e) => on(e.target.value || null)} aria-label="Próximo bloco">
      <option value="">— fim —</option>{destinos.map((d) => <option key={d.id} value={d.id}>{d.rotulo}</option>)}
    </select>
  );

  return (
    <div>
      <div className="secao-topo"><div><h2>Chatbots</h2><p className="discreto">Fluxo automático do chat do site: responde, sugere artigos e passa para um consultor.</p></div>
      <div className="acoes-inline">
        <select aria-label="Chatbot" value={bot?.id ?? ""} onChange={(e) => setBot(structuredClone(lista.dados!.dados.find((x) => x.id === e.target.value)!))}>
          {lista.dados?.dados.map((b) => <option key={b.id} value={b.id}>{b.nome}{lista.dados?.em_uso === b.id ? " (no ar)" : ""}</option>)}
        </select>
        <button type="button" className="botao-secundario" onClick={async () => { const n = await api.post<Chatbot>("/chatbots", { nome: "Novo chatbot" }); await lista.recarregar(); setBot(n); }}><Icone nome="mais" /> Novo</button>
      </div></div>
      <MensagemErro erro={erro} /><Aviso texto={ok} tipo="sucesso" />
      {lista.carregando && !bot && <Carregando />}
      {bot && (
        <div className="editor-bot">
          <section className="cartao">
            <div className="linha-campos">
              <label className="campo"><span>Nome</span><input value={bot.nome} onChange={(e) => setBot({ ...bot, nome: e.target.value })} /></label>
              <label className="campo"><span>Começa em</span><SelDestino v={bot.inicio} on={(x) => setBot({ ...bot, inicio: x ?? bot.blocos[0].id })} /></label>
            </div>
            <ol className="blocos">
              {bot.blocos.map((b, i) => (
                <li key={b.id} className={`bloco-bot tipo-${b.tipo} ${bot.inicio === b.id ? "inicio" : ""}`}>
                  <header>
                    <span className="selo-tipo">{TIPOS[b.tipo]}</span>{bot.inicio === b.id && <span className="selo-inicio">início</span>}
                    <span className="espaco" />
                    <button type="button" className="botao-link perigo" onClick={() => setBot({ ...bot, blocos: bot.blocos.filter((_, k) => k !== i) })}>remover</button>
                  </header>
                  <textarea rows={2} value={b.texto} onChange={(e) => atualizar(i, { ...b, texto: e.target.value } as BlocoChatbot)} aria-label="Texto do bloco" />
                  {b.tipo === "menu" && (
                    <div className="opcoes-bot">
                      {b.opcoes.map((o, k) => (
                        <div key={k} className="linha-campos">
                          <input value={o.rotulo} aria-label="Opção" onChange={(e) => atualizar(i, { ...b, opcoes: b.opcoes.map((x, j) => (j === k ? { ...x, rotulo: e.target.value } : x)) })} />
                          <span>→</span>
                          <SelDestino v={o.proximo} on={(x) => atualizar(i, { ...b, opcoes: b.opcoes.map((y, j) => (j === k ? { ...y, proximo: x } : y)) })} />
                          <button type="button" className="botao-link" onClick={() => atualizar(i, { ...b, opcoes: b.opcoes.filter((_, j) => j !== k) })}>×</button>
                        </div>
                      ))}
                      <button type="button" className="botao-link" onClick={() => atualizar(i, { ...b, opcoes: [...b.opcoes, { rotulo: `Opção ${b.opcoes.length + 1}`, proximo: null }] })}>+ opção</button>
                    </div>
                  )}
                  {b.tipo === "pergunta" && <label className="campo-linha"><span>Guardar em</span><input value={b.variavel} onChange={(e) => atualizar(i, { ...b, variavel: e.target.value.replace(/\W/g, "_") })} /><span>→</span><SelDestino v={b.proximo} on={(x) => atualizar(i, { ...b, proximo: x })} /></label>}
                  {(b.tipo === "mensagem") && <label className="campo-linha"><span>Depois</span><SelDestino v={b.proximo} on={(x) => atualizar(i, { ...b, proximo: x })} /></label>}
                  {b.tipo === "artigo" && (
                    <label className="campo-linha"><span>Artigo</span>
                      <select value={b.artigo_id ?? ""} onChange={(e) => atualizar(i, { ...b, artigo_id: e.target.value || null })}><option value="">Escolha…</option>{apoio.dados?.artigos.map((a) => <option key={a.id} value={a.id}>{a.titulo}</option>)}</select>
                      <span>→</span><SelDestino v={b.proximo} on={(x) => atualizar(i, { ...b, proximo: x })} />
                    </label>
                  )}
                  {b.tipo === "transferir" && <label className="campo-linha"><span>Fila</span><select value={b.fila_id ?? ""} onChange={(e) => atualizar(i, { ...b, fila_id: e.target.value })}>{apoio.dados?.filas.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select></label>}
                  {b.tipo === "abrir_chamado" && <label className="campo-linha"><span>Categoria</span><select value={b.categoria_id ?? ""} onChange={(e) => atualizar(i, { ...b, categoria_id: e.target.value || null })}><option value="">Outros</option>{apoio.dados?.categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>}
                </li>
              ))}
            </ol>
            <div className="acoes">
              <select aria-label="Adicionar bloco" value="" onChange={(e) => { if (e.target.value) setBot({ ...bot, blocos: [...bot.blocos, novoBloco(e.target.value as BlocoChatbot["tipo"], `b-${Date.now().toString(36)}`)] }); }}>
                <option value="">+ Adicionar bloco…</option>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <span className="espaco" />
              <button type="button" className="botao-secundario" onClick={() => salvar(false)}>Salvar rascunho</button>
              <button type="button" className="botao-principal" onClick={() => salvar(true)}>Publicar no chat</button>
            </div>
          </section>
          <Simulador bot={bot} />
        </div>
      )}
    </div>
  );
}

function Simulador({ bot }: { bot: Chatbot }) {
  const { api } = useSuporte();
  const [falas, setFalas] = useState<{ autor: string; texto: string; opcoes?: { id: string; rotulo: string }[] }[]>([]);
  const [passo, setPasso] = useState<string | null>(null);
  const [fim, setFim] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  async function rodar(entrada?: { texto?: string; opcao_id?: string; rotulo?: string }) {
    const r = await api.post<{ falas: typeof falas; aguardando: string | null; acao: { tipo: string } | null }>(`/chatbots/${bot.id}/simular`, { bot, passo: entrada ? passo : null, ...entrada });
    setFalas((f) => [...(entrada ? [...f, { autor: "cliente", texto: entrada.rotulo ?? entrada.texto ?? "" }] : []), ...r.falas]);
    setPasso(r.aguardando);
    setFim(r.acao ? ({ transferir: "➜ O cliente entra na fila do consultor.", abrir_chamado: "➜ Um chamado é aberto.", encerrar: "➜ Conversa encerrada (resolvido pelo bot)." } as Record<string, string>)[r.acao.tipo] : r.aguardando ? null : "➜ Fim do fluxo.");
  }
  useEffect(() => { rodar(); }, [bot.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const ultima = falas.at(-1);
  return (
    <aside className="cartao simulador">
      <header className="cartao-topo"><h2>Testar</h2><button type="button" className="botao-link" onClick={() => rodar()}>Reiniciar</button></header>
      <p className="discreto">Simula o fluxo atual (mesmo sem salvar).</p>
      <div className="bolhas">
        {falas.map((f, i) => <div key={i} className={`bolha ${f.autor === "cliente" ? "minha" : "outra"} autor-${f.autor}`}><p>{f.texto}</p></div>)}
        {fim && <p className="bolha-sistema">{fim}</p>}
      </div>
      {ultima?.opcoes && passo && <div className="widget-opcoes">{ultima.opcoes.map((o) => <button key={o.id} type="button" className="botao-secundario" onClick={() => rodar({ opcao_id: o.id, rotulo: o.rotulo })}>{o.rotulo}</button>)}</div>}
      {passo && !ultima?.opcoes && (
        <form className="widget-caixa" onSubmit={(e) => { e.preventDefault(); if (texto.trim()) { rodar({ texto }); setTexto(""); } }}>
          <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Responder como cliente…" /><button type="submit" className="botao-principal">Enviar</button>
        </form>
      )}
    </aside>
  );
}

// ---------------------------------------------------------------- base de conhecimento

export function Artigos() {
  const { api, pode } = useSuporte();
  const lista = useCarregar(() => api.get<{ dados: Artigo[] }>("/artigos"), []);
  const prods = useCarregar(() => api.get<{ dados: Produto[] }>("/produtos"), []);
  const cats = useCarregar(() => api.get<{ dados: Categoria[] }>("/categorias"), []);
  const [edit, setEdit] = useState<Partial<Artigo> | null>(null);
  const [erro, setErro] = useState<Error | null>(null);
  const [busca, setBusca] = useState("");
  const [produto, setProduto] = useState("");
  const [secao, setSecao] = useState("");
  const [situacao, setSituacao] = useState("");
  const podeEditar = pode("artigos.editar");
  const produtos = prods.dados?.dados ?? [];
  const nomeProduto = (id: string) => produtos.find((p) => p.id === id)?.nome ?? "?";
  const todos = lista.dados?.dados ?? [];
  const secoes = [...new Set(todos.map((a) => a.secao).filter(Boolean) as string[])];

  let filtrados = todos.filter((a) =>
    (!produto || a.produtos.length === 0 || a.produtos.includes(produto)) && (!secao || a.secao === secao) &&
    (!situacao || (situacao === "publicado" ? a.publicado : situacao === "a_validar" ? a.a_validar : !a.publicado)));
  if (busca.trim().length >= 3) filtrados = buscarArtigos(filtrados, busca, 200);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    const { id, visualizacoes: _v, util: _u, ...corpo } = edit!;
    try {
      if (id) await api.patch(`/artigos/${id}`, corpo); else await api.post("/artigos", corpo);
      setEdit(null); lista.recarregar();
    } catch (x) { setErro(x as Error); }
  }
  async function apagar(a: Partial<Artigo>) {
    if (!confirm(`Apagar a pergunta "${a.titulo}"? Não dá para desfazer.`)) return;
    try { await api.apagar(`/artigos/${a.id}`); setEdit(null); lista.recarregar(); } catch (x) { setErro(x as Error); }
  }
  const alternarProduto = (id: string) => {
    const atual = edit!.produtos ?? [];
    setEdit({ ...edit, produtos: atual.includes(id) ? atual.filter((p) => p !== id) : [...atual, id] });
  };
  const publicados = todos.filter((a) => a.publicado).length;
  const aValidar = todos.filter((a) => a.a_validar).length;
  const novo = () => setEdit({ titulo: "", resposta: "", secao: secao || null, produtos: produto ? [produto] : [], palavras_chave: [], publicado: false, a_validar: false, url: null, codigo: null, categoria_id: null });

  return (
    <div className="pagina">
      <Cabecalho titulo="Base de conhecimento (FAQ)">
        {podeEditar && <button type="button" className="botao-principal" onClick={novo}><Icone nome="mais" /> Nova pergunta</button>}
      </Cabecalho>
      <p className="discreto">
        Cada pergunta vale para os produtos marcados; sem produto marcado, vale para todos os clientes. O cliente só vê as
        publicadas do produto da empresa dele, na central de ajuda, ao abrir chamado e no chatbot.
      </p>
      {lista.dados && <p className="discreto">{todos.length} perguntas · {publicados} publicadas · {aValidar} a validar (rascunho: o cliente não vê)</p>}
      <MensagemErro erro={erro ?? lista.erro} />

      {edit && (
        <form className="cartao" onSubmit={salvar}>
          <div className="linha-campos">
            <label className="campo" style={{ flex: "0 0 120px" }}><span>Código</span><input value={edit.codigo ?? ""} maxLength={40} placeholder="C-01" onChange={(e) => setEdit({ ...edit, codigo: e.target.value || null })} /></label>
            <label className="campo"><span>Pergunta</span><input value={edit.titulo ?? ""} required maxLength={300} onChange={(e) => setEdit({ ...edit, titulo: e.target.value })} /></label>
          </div>
          <label className="campo"><span>Resposta</span><textarea rows={5} value={edit.resposta ?? ""} required maxLength={10000} onChange={(e) => setEdit({ ...edit, resposta: e.target.value })} /></label>
          <div className="linha-campos">
            <label className="campo"><span>Seção do FAQ</span><input list="secoes-faq" value={edit.secao ?? ""} maxLength={100} onChange={(e) => setEdit({ ...edit, secao: e.target.value || null })} />
              <datalist id="secoes-faq">{secoes.map((x) => <option key={x} value={x} />)}</datalist></label>
            <label className="campo"><span>Link (opcional)</span><input type="url" value={edit.url ?? ""} placeholder="https://" onChange={(e) => setEdit({ ...edit, url: e.target.value || null })} /></label>
            <label className="campo"><span>Sugerir ao abrir chamado em</span><select value={edit.categoria_id ?? ""} onChange={(e) => setEdit({ ...edit, categoria_id: e.target.value || null })}><option value="">Nenhuma categoria</option>{cats.dados?.dados.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
          </div>
          <fieldset><legend>Produtos (nenhum marcado = todos os clientes)</legend>
            {produtos.map((p) => <label key={p.id} className="campo-check"><input type="checkbox" checked={(edit.produtos ?? []).includes(p.id)} onChange={() => alternarProduto(p.id)} /> {p.nome}</label>)}
          </fieldset>
          <label className="campo"><span>Palavras-chave para a busca (separadas por vírgula)</span><input value={(edit.palavras_chave ?? []).join(", ")} onChange={(e) => setEdit({ ...edit, palavras_chave: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} /></label>
          <div className="linha-campos">
            <label className="campo-check"><input type="checkbox" checked={!!edit.publicado} onChange={(e) => setEdit({ ...edit, publicado: e.target.checked })} /> Publicada (o cliente vê)</label>
            <label className="campo-check"><input type="checkbox" checked={!!edit.a_validar} onChange={(e) => setEdit({ ...edit, a_validar: e.target.checked })} /> Resposta a validar</label>
          </div>
          {edit.publicado && edit.a_validar && <p className="aviso aviso-atencao">Esta resposta está marcada como "a validar" e vai aparecer para o cliente.</p>}
          <div className="acoes">
            {edit.id && <button type="button" className="botao-secundario" onClick={() => apagar(edit)}>Apagar</button>}
            <button type="button" className="botao-secundario" onClick={() => setEdit(null)}>Cancelar</button><button type="submit" className="botao-principal">Salvar</button>
          </div>
        </form>
      )}

      <div className="filtros">
        <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pergunta ou resposta" aria-label="Buscar" />
        <select value={produto} onChange={(e) => setProduto(e.target.value)} aria-label="Produto"><option value="">Todos os produtos</option>{produtos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
        <select value={secao} onChange={(e) => setSecao(e.target.value)} aria-label="Seção"><option value="">Todas as seções</option>{secoes.map((x) => <option key={x} value={x}>{x}</option>)}</select>
        <select value={situacao} onChange={(e) => setSituacao(e.target.value)} aria-label="Situação"><option value="">Todas as situações</option><option value="publicado">Publicadas</option><option value="rascunho">Rascunhos</option><option value="a_validar">A validar</option></select>
      </div>
      {lista.carregando && <Carregando />}
      <div className="tabela-rolagem cartao">
        <table className="tabela">
          <thead><tr><th>Código</th><th>Pergunta</th><th>Seção</th><th>Produtos</th><th className="num">Visualizações</th><th className="num">Achou útil</th><th>Situação</th><th /></tr></thead>
          <tbody>{filtrados.map((a) => (
            <tr key={a.id}>
              <td>{a.codigo ?? "—"}</td>
              <td><strong>{a.titulo}</strong><br /><small className="discreto">{a.resposta.length > 140 ? a.resposta.slice(0, 140) + "…" : a.resposta}</small></td>
              <td>{a.secao ?? "—"}</td>
              <td>{a.produtos.length === 0 ? <span className="selo-canal">Todos</span> : a.produtos.map((p) => <span key={p} className="selo-canal">{nomeProduto(p)}</span>)}</td>
              <td className="num">{a.visualizacoes ?? 0}</td><td className="num">{a.util == null ? "—" : `${a.util}%`}</td>
              <td>{a.publicado ? "Publicada" : "Rascunho"}{a.a_validar && <><br /><span className="selo-tipo">A validar</span></>}</td>
              <td>{podeEditar && <button type="button" className="botao-link" onClick={() => setEdit(a)}>editar</button>}</td>
            </tr>
          ))}</tbody>
        </table>
        {lista.dados && filtrados.length === 0 && <p className="discreto">Nenhuma pergunta com esses filtros.</p>}
      </div>
    </div>
  );
}
