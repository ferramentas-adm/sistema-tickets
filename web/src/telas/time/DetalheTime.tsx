// Detalhe do chamado para o time (escopo 11.2). No topo, a solicitação do cliente explicada (motivo,
// quem pediu, por onde, a descrição inteira, o que ele preencheu e as provas) e o relógio do SLA.
// Depois, o resumo com prioridade e responsável e as ações (assumir, escalar, resolver, encerrar).
// Embaixo, abas: Conversa (com "Resposta ao cliente" e "Nota interna"), Cliente (quem é, empresa,
// produtos, números e chamados recentes) e Histórico.
import { useState } from "react";
import type { AvisoSegredo } from "../../api/cliente";
import type { Anexo, Categoria, Nivel, Pagina, Prioridade, TicketDetalhe, Usuario } from "../../api/tipos";
import { Aviso, Cabecalho, Carregando, EtiquetaSla, EtiquetaStatus, MensagemErro, TempoCorrendo } from "../../componentes/comuns";
import { CaixaResposta, Conversa } from "../../componentes/conversa";
import { useCarregar, useSuporte } from "../../contexto";
import { dataHora, NIVEIS, NIVEL_TEXTO, nomeNivel, previsao, relativo, STATUS_TEXTO, tamanho, tempoRestante } from "../../util/formato";

const EVENTO_TEXTO: Record<string, string> = {
  criado: "Chamado aberto", status: "Status", nivel: "Nível", responsavel: "Responsável", prioridade: "Prioridade",
  sla_recalculado: "Prazo recalculado", sla_alerta: "Alerta de prazo", sla_vencido: "Prazo vencido",
  reaberto: "Reaberto", mensagem: "Mensagem",
};

/** Por onde o cliente pediu, em palavras. */
const ORIGEM_TEXTO: Record<string, string> = { tela: "Portal de suporte", chat: "Chat ao vivo", email: "E-mail", api: "Integração (API)" };
const PRIORIDADE_TEXTO: Record<string, string> = { baixa: "Baixa", normal: "Normal", alta: "Alta", urgente: "Urgente" };

type Painel = null | "escalar" | "resolver" | "encerrar";
type Aba = "conversa" | "cliente" | "historico";

/**
 * Topo do chamado: o que o cliente está pedindo, de forma clara. Motivo (categoria e o que ela
 * significa), quem pediu e por onde, o assunto, a descrição inteira (com as quebras de linha), as
 * informações que ele preencheu (com o nome de cada campo), as provas e a última resposta enviada.
 */
function SolicitacaoCliente({ c, categoria }: { c: TicketDetalhe; categoria?: Categoria }) {
  const { api, fuso } = useSuporte();
  const [erro, setErro] = useState<Error | null>(null);
  const encerradoEm = c.status === "fechado" ? c.fechado_em : c.status === "resolvido" ? c.resolvido_em : null;
  // Provas: anexos enviados pelo cliente (na abertura ou nas respostas dele).
  const doCliente = new Set(c.mensagens.filter((m) => m.autor_perfil === "cliente" || (c.aberto_por && m.autor_id === c.aberto_por.id)).map((m) => m.id));
  const provas = c.anexos.filter((a) => !a.mensagem_id || doCliente.has(a.mensagem_id));
  const ultimaAoCliente = [...c.mensagens].reverse().find((m) => m.tipo === "publica" && m.autor_perfil !== "cliente");
  const respostasDoCliente = c.mensagens.filter((m) => m.tipo === "publica" && doCliente.has(m.id)).length;
  // Nome legível de cada campo extra (o rótulo vem da configuração da categoria).
  const rotulo = (chave: string) => categoria?.campos_extras_schema.find((s) => s.chave === chave)?.rotulo ?? chave.replaceAll("_", " ");
  const extras = Object.entries(c.campos_extras).filter(([, v]) => v !== "" && v !== null && v !== undefined);
  async function abrir(a: Anexo) {
    try { window.open((await api.get<{ url: string }>(`/anexos/${a.id}`)).url, "_blank", "noopener"); } catch (e) { setErro(e as Error); }
  }
  const icone = (a: Anexo) => (a.tipo_mime.startsWith("image/") ? "🖼️" : a.tipo_mime.startsWith("video/") ? "🎬" : "📎");
  return (
    <section className="bloco solicitacao" aria-label="Solicitação do cliente">
      <div className="solicitacao-topo">
        <div>
          <span className="rotulo">O que o cliente está pedindo</span>
          <h2>{c.assunto}</h2>
        </div>
        <div className={`relogio ${encerradoEm ? "" : c.sla.vencido ? "critico" : c.sla.alerta ? "atencao" : ""}`} title="Tempo desde a abertura do chamado">
          <span className="rotulo">{encerradoEm ? "Tempo total" : "Em aberto há"}</span>
          <strong><TempoCorrendo desde={c.criado_em} ate={encerradoEm} /></strong>
        </div>
      </div>

      <dl className="solicitacao-fatos">
        <div className="fato-motivo">
          <dt>Motivo do chamado</dt>
          <dd><strong>{c.categoria.nome}</strong>{categoria?.descricao && <span className="discreto"> — {categoria.descricao}</span>}</dd>
        </div>
        <div><dt>Quem pediu</dt><dd>{c.aberto_por?.nome ?? "Sistema (API)"}<span className="discreto"> · {c.empresa_cliente.nome}</span></dd></div>
        <div><dt>Por onde</dt><dd>{ORIGEM_TEXTO[c.origem] ?? c.origem}</dd></div>
        <div><dt>Quando</dt><dd>{dataHora(c.criado_em, fuso)}</dd></div>
        <div><dt>Nível e prioridade</dt><dd>{nomeNivel(c.nivel)} · {PRIORIDADE_TEXTO[c.prioridade] ?? c.prioridade}</dd></div>
      </dl>

      <div className="solicitacao-descricao">
        <span className="rotulo">Descrição do cliente, nas palavras dele</span>
        <p className="solicitacao-texto">{c.descricao}</p>
      </div>

      {extras.length > 0 && (
        <div>
          <span className="rotulo">Informações que o cliente preencheu</span>
          <dl className="campos-extras">
            {extras.map(([k, v]) => <div key={k}><dt>{rotulo(k)}</dt><dd>{v}</dd></div>)}
          </dl>
        </div>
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
        {respostasDoCliente > 0 && <> · o cliente escreveu {respostasDoCliente} vez{respostasDoCliente > 1 ? "es" : ""} depois de abrir</>}
      </p>
      <MensagemErro erro={erro} />
    </section>
  );
}

type InfoCliente = {
  cliente: { id: string; nome: string; email: string; ativo: boolean; criado_em: string; ultimo_acesso_em: string | null } | null;
  empresa: { id: string; nome: string; ativa: boolean; produtos: { id: string; nome: string }[] };
  resumo: { chamados: number; abertos: number; resolvidos: number; reabertos: number; chats: number; nota_media: number | null; avaliacoes: number };
  chamados: { id: string; numero: number; assunto: string; status: keyof typeof STATUS_TEXTO; criado_em: string; categoria: string }[];
  chats: { id: string; numero: number; status: string; criado_em: string; atendente: string | null; nota: number | null }[];
};
const CHAT_STATUS: Record<string, string> = { bot: "Com o chatbot", espera: "Na fila", em_atendimento: "Em atendimento", encerrado: "Encerrado", abandonado: "Saiu da fila" };

/** Aba Cliente: quem é, a empresa e os produtos contratados, números e o que pediu antes. */
function ClienteDoChamado({ id }: { id: string }) {
  const { api, fuso, ir } = useSuporte();
  const r = useCarregar(() => api.get<InfoCliente>(`/tickets/${id}/cliente`), [id]);
  if (!r.dados) return r.carregando ? <Carregando /> : <MensagemErro erro={r.erro} aoTentar={r.recarregar} />;
  const { cliente, empresa, resumo, chamados, chats } = r.dados;
  return (
    <div className="info-cliente">
      <div className="info-cliente-topo">
        <section className="bloco">
          <span className="rotulo">{cliente ? "Cliente" : "Aberto pelo time ou pela API"}</span>
          {cliente ? (
            <>
              <h3>{cliente.nome} {!cliente.ativo && <span className="etiqueta">inativo</span>}</h3>
              <p><a href={`mailto:${cliente.email}`}>{cliente.email}</a></p>
              <p className="discreto">Cliente desde {dataHora(cliente.criado_em, fuso)}{cliente.ultimo_acesso_em ? ` · último acesso ${relativo(cliente.ultimo_acesso_em)}` : ""}</p>
            </>
          ) : <p className="discreto">Este chamado não tem uma pessoa cliente como autora.</p>}
        </section>
        <section className="bloco">
          <span className="rotulo">Empresa</span>
          <h3>{empresa.nome} {!empresa.ativa && <span className="etiqueta">inativa</span>}</h3>
          <span className="rotulo">Produtos contratados</span>
          {empresa.produtos.length
            ? <ul className="chips-produtos">{empresa.produtos.map((p) => <li key={p.id}>{p.nome}</li>)}</ul>
            : <p className="discreto">Nenhum produto informado pela plataforma de origem.</p>}
        </section>
      </div>
      <div className="atalhos">
        <div className="atalho"><strong>{resumo.chamados}</strong><span>Chamados no total</span></div>
        <div className={`atalho ${resumo.abertos > 1 ? "atencao" : ""}`}><strong>{resumo.abertos}</strong><span>Em aberto</span></div>
        <div className="atalho"><strong>{resumo.resolvidos}</strong><span>Resolvidos</span></div>
        <div className="atalho"><strong>{resumo.chats}</strong><span>Chats</span></div>
        <div className="atalho"><strong>{resumo.nota_media ?? "—"}</strong><span>Nota média{resumo.avaliacoes ? ` (${resumo.avaliacoes})` : ""}</span></div>
      </div>
      <div className="grade-2">
        <section className="bloco">
          <h3>Outros chamados {cliente ? "desta pessoa" : "da empresa"}</h3>
          <ul className="lista-compacta">
            {chamados.map((o) => (
              <li key={o.id}>
                <button type="button" className="botao-link" onClick={() => ir({ nome: "detalhe", id: o.id })}>#{o.numero} {o.assunto}</button>
                <span className="discreto"> · {o.categoria} · {STATUS_TEXTO[o.status]} · {relativo(o.criado_em)}</span>
              </li>
            ))}
            {chamados.length === 0 && <li className="discreto">Nenhum outro chamado que você possa ver.</li>}
          </ul>
        </section>
        <section className="bloco">
          <h3>Chats recentes</h3>
          <ul className="lista-compacta">
            {chats.map((x) => (
              <li key={x.id}>Chat #{x.numero} <span className="discreto">· {CHAT_STATUS[x.status] ?? x.status}{x.atendente ? ` · ${x.atendente}` : ""}{x.nota ? ` · nota ${x.nota}` : ""} · {relativo(x.criado_em)}</span></li>
            ))}
            {chats.length === 0 && <li className="discreto">Nenhum chat.</li>}
          </ul>
        </section>
      </div>
    </div>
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
  const { api, me, fuso, voltar, pode } = useSuporte();
  // A API exige a permissão chamados.encerrar (não o perfil gestor).
  const podeEncerrar = pode("chamados.encerrar");
  const t = useCarregar(() => api.get<TicketDetalhe>(`/tickets/${id}`), [id]);
  const apoio = useCarregar(async () => {
    const [usuarios, categorias] = await Promise.all([
      api.get<Pagina<Usuario>>("/usuarios?por_pagina=100"),
      api.get<{ dados: Categoria[] }>("/categorias?incluir_inativas=true").catch(() => ({ dados: [] as Categoria[] })),
    ]);
    return { time: usuarios.dados.filter((u) => u.perfil !== "cliente" && u.ativo), categorias: categorias.dados };
  }, []);

  const [aba, setAba] = useState<Aba>("conversa");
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
  const categoria = apoio.dados?.categorias.find((x) => x.id === c.categoria.id);
  const nomeDe = (uid: string | null) => (uid ? apoio.dados?.time.find((u) => u.id === uid)?.nome ?? (uid === c.responsavel?.id ? c.responsavel.nome : "outra pessoa") : "ninguém");
  const eventos = (c.eventos ?? []).filter((e) => e.tipo !== "mensagem");

  return (
    <div className="tela tela-larga">
      <Cabecalho titulo={`#${c.numero} · ${c.assunto}`} aoVoltar={voltar} />
      <SolicitacaoCliente c={c} categoria={categoria} />

      <section className="cabecalho-chamado bloco" aria-label="Resumo do chamado">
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
            {c.responsavel && !apoio.dados?.time.some((u) => u.id === c.responsavel!.id) && <option value={c.responsavel.id}>{c.responsavel.nome}</option>}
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
          <p className="dica">O chamado vai para a fila do novo nível e o prazo recomeça. Se a distribuição automática estiver ligada, já cai para alguém dessa fila.</p>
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

      <div className="abas" role="tablist" aria-label="Seções do chamado">
        <button type="button" role="tab" aria-selected={aba === "conversa"} onClick={() => setAba("conversa")}>Conversa</button>
        <button type="button" role="tab" aria-selected={aba === "cliente"} onClick={() => setAba("cliente")}>Cliente</button>
        <button type="button" role="tab" aria-selected={aba === "historico"} onClick={() => setAba("historico")}>Histórico <span className="aba-contador">{eventos.length}</span></button>
      </div>

      {aba === "conversa" && (
        <div role="tabpanel" aria-label="Conversa">
          <Conversa ticket={c} visaoCliente={false} />
          {c.status !== "fechado" && <CaixaResposta ticket={c} modoTime aoEnviar={t.recarregar} />}
        </div>
      )}
      {aba === "cliente" && <div role="tabpanel" aria-label="Cliente"><ClienteDoChamado id={c.id} /></div>}
      {aba === "historico" && (
        <section className="bloco" role="tabpanel" aria-label="Histórico">
          <ol className="historico">
            {eventos.map((e) => (
              <li key={e.id}>
                <span>{EVENTO_TEXTO[e.tipo] ?? e.tipo}</span>
                {e.tipo === "responsavel" && <span className="discreto"> {nomeDe(e.de)} → {nomeDe(e.para)}</span>}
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
      )}
    </div>
  );
}
