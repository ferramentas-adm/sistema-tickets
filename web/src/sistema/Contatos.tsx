// Aba "Contatos" do time (solicitações de contato). Fonte: quadro "Contato – Our side" no Confluence.
// Novo contato → conversa em trâmites (como troca de e-mail) → resolvido vira estatística.
// Tabela com ordenação (mais novo/mais antigo, A→Z, Z→A) e colunas: nome, assunto, data do contato,
// data do último trâmite e responsável.
import { useEffect, useMemo, useState } from "react";
import type { AssuntoContato, Contato, ResumoContatos, StatusContato, TramiteContato } from "../api/tiposSistema";
import { Cabecalho, Carregando, MensagemErro } from "../componentes/comuns";
import { useCarregar, useSuporte } from "../contexto";
import { dataHora, relativo } from "../util/formato";
import { Icone } from "./icones";

type Pessoa = { id: string; nome: string };
type ClienteOpcao = Pessoa & { email: string; empresa: string | null };
type Situacao = "abertos" | "resolvidos" | "todos";

export const PRIORIDADE_TEXTO = { urgente: "Urgente", alta: "Alta", normal: "Normal", baixa: "Baixa" } as const;
export const STATUS_CONTATO: Record<StatusContato, { texto: string; icone: string }> = {
  novo: { texto: "Novo", icone: "●" },
  aguardando_time: { texto: "Aguardando nós", icone: "↩" },
  aguardando_cliente: { texto: "Aguardando cliente", icone: "⏸" },
  resolvido: { texto: "Resolvido", icone: "✓" },
};
const ORDENS: { valor: string; texto: string }[] = [
  { valor: "-criado_em", texto: "Mais novo → mais antigo" },
  { valor: "criado_em", texto: "Mais antigo → mais novo" },
  { valor: "nome", texto: "Nome A → Z" },
  { valor: "-nome", texto: "Nome Z → A" },
  { valor: "-ultimo_tramite_em", texto: "Último trâmite mais recente" },
  { valor: "prioridade", texto: "Prioridade (urgente primeiro)" },
];
const COLUNA_TEXTO: Record<string, string> = {
  nome: "nome", assunto: "assunto", criado_em: "data do contato", ultimo_tramite_em: "último trâmite", responsavel: "responsável", valor: "valor",
};

const reais = (v: number | null) => (v === null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));

export function EtiquetaPrioridade({ p }: { p: Contato["assunto"]["prioridade"] }) {
  return <span className={`etiqueta prio-${p}`}><span aria-hidden="true">{p === "urgente" ? "!!" : p === "alta" ? "!" : "·"}</span> {PRIORIDADE_TEXTO[p]}</span>;
}
export function EtiquetaStatusContato({ s }: { s: StatusContato }) {
  return <span className={`etiqueta st-contato-${s}`}><span aria-hidden="true">{STATUS_CONTATO[s].icone}</span> {STATUS_CONTATO[s].texto}</span>;
}

export function Contatos() {
  const { api, me } = useSuporte();
  const [situacao, setSituacao] = useState<Situacao>("abertos");
  const [busca, setBusca] = useState("");
  const [assunto, setAssunto] = useState("");
  const [responsavel, setResponsavel] = useState("");
  const [origem, setOrigem] = useState("");
  const [ordenar, setOrdenar] = useState("-criado_em");
  const [novo, setNovo] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const recarregar = () => setVersao((v) => v + 1);

  const assuntos = useCarregar(() => api.get<{ dados: AssuntoContato[] }>("/contatos/assuntos"), []);
  const equipe = useCarregar(() => api.get<{ dados: Pessoa[] }>("/contatos/responsaveis"), []);
  const resumo = useCarregar(() => api.get<ResumoContatos>("/contatos/resumo"), [versao]);
  const qs = new URLSearchParams({ situacao, busca, assunto_id: assunto, responsavel_id: responsavel, origem, ordenar }).toString();
  const lista = useCarregar(() => api.get<{ dados: Contato[]; total: number }>(`/contatos?${qs}`), [qs, versao]);

  /** Clique no cabeçalho: ordena pela coluna; clicar de novo inverte. */
  function ordenarPor(campo: string) {
    setOrdenar((o) => (o === campo ? `-${campo}` : o === `-${campo}` ? campo : campo === "criado_em" || campo === "ultimo_tramite_em" ? `-${campo}` : campo));
  }
  const ordemAtual = ordenar.replace(/^-/, "");
  const Th = ({ campo, children, className }: { campo: string; children: React.ReactNode; className?: string }) => {
    const ativo = ordemAtual === campo;
    const desc = ordenar.startsWith("-");
    return (
      <th className={className} aria-sort={ativo ? (desc ? "descending" : "ascending") : "none"}>
        <button type="button" className={`th-ordenar ${ativo ? "ativo" : ""}`} onClick={() => ordenarPor(campo)}>
          {children} <span aria-hidden="true">{ativo ? (desc ? "↓" : "↑") : "↕"}</span>
        </button>
      </th>
    );
  };
  const opcoesOrdem = ORDENS.some((o) => o.valor === ordenar) ? ORDENS
    : [...ORDENS, { valor: ordenar, texto: `Coluna ${COLUNA_TEXTO[ordemAtual] ?? ordemAtual} (${ordenar.startsWith("-") ? "decrescente" : "crescente"})` }];
  const r = resumo.dados;
  const filtrando = !!(busca || assunto || responsavel || origem);

  return (
    <div className="pagina contatos">
      <Cabecalho titulo="Contatos">
        <button type="button" className="botao-principal" onClick={() => setNovo(true)}><Icone nome="mais" /> Novo contato</button>
      </Cabecalho>
      <p className="discreto contatos-intro">Pedidos de contato do cliente e do nosso time. A conversa segue em trâmites, como uma troca de e-mail. Quando resolvido, o contato vira estatística para o cliente e para o atendente.</p>

      <div className="grade-kpis">
        <button type="button" className={`kpi kpi-clicavel ${situacao === "abertos" && !responsavel ? "kpi-ativo" : ""}`} onClick={() => { setSituacao("abertos"); setResponsavel(""); }}>
          <span className="kpi-rotulo">Em aberto</span><strong className="kpi-valor">{r?.em_aberto ?? "—"}</strong><span className="kpi-delta neutro">agora</span>
        </button>
        <div className="kpi"><span className="kpi-rotulo">Aguardando nós</span><strong className="kpi-valor">{r?.aguardando_time ?? "—"}</strong><span className="kpi-delta neutro">novos ou com resposta do cliente</span></div>
        <button type="button" className={`kpi kpi-clicavel ${situacao === "resolvidos" ? "kpi-ativo" : ""}`} onClick={() => setSituacao("resolvidos")}>
          <span className="kpi-rotulo">Resolvidos (30 dias)</span><strong className="kpi-valor">{r?.resolvidos_30d ?? "—"}</strong><span className="kpi-delta neutro">viram estatística</span>
        </button>
        <div className="kpi"><span className="kpi-rotulo">Tempo médio até resolver</span><strong className="kpi-valor">{r?.tempo_medio_resolucao_h == null ? "—" : `${r.tempo_medio_resolucao_h} h`}</strong><span className="kpi-delta neutro">últimos 30 dias</span></div>
      </div>

      <div className="abas" role="tablist" aria-label="Situação">
        {([["abertos", "Em aberto"], ["resolvidos", "Resolvidos"], ["todos", "Todos"]] as const).map(([v, t]) => (
          <button key={v} type="button" role="tab" aria-selected={situacao === v} onClick={() => setSituacao(v)}>{t}</button>
        ))}
        <button type="button" role="tab" aria-selected={situacao === "abertos" && responsavel === me.usuario?.id} onClick={() => { setSituacao("abertos"); setResponsavel(me.usuario?.id ?? ""); }}>Meus contatos</button>
      </div>

      <div className="filtros-barra">
        <input type="search" className="busca-contatos" placeholder="Buscar por nome, empresa, assunto ou #número" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar contatos" />
        <select aria-label="Assunto" value={assunto} onChange={(e) => setAssunto(e.target.value)}>
          <option value="">Todos os assuntos</option>
          {assuntos.dados?.dados.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </select>
        <select aria-label="Responsável" value={responsavel} onChange={(e) => setResponsavel(e.target.value)}>
          <option value="">Todos os responsáveis</option>
          <option value="sem">Sem responsável</option>
          {equipe.dados?.dados.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
        <select aria-label="Quem pediu" value={origem} onChange={(e) => setOrigem(e.target.value)}>
          <option value="">Pedidos pelo cliente e pelo time</option>
          <option value="cliente">Pedidos pelo cliente</option>
          <option value="time">Pedidos pelo time</option>
        </select>
        <label className="campo-linha ordenar">
          <span>Ordenar</span>
          <select value={ordenar} onChange={(e) => setOrdenar(e.target.value)}>
            {opcoesOrdem.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
          </select>
        </label>
        {filtrando && <button type="button" className="botao-link" onClick={() => { setBusca(""); setAssunto(""); setResponsavel(""); setOrigem(""); }}>Limpar filtros</button>}
      </div>

      <MensagemErro erro={lista.erro} aoTentar={lista.recarregar} />
      {lista.carregando && !lista.dados && <Carregando />}
      <div className="tabela-rolagem cartao tabela-contatos">
        <table className="tabela">
          <thead>
            <tr>
              <th className="col-numero">#</th>
              <Th campo="nome">Nome</Th>
              <Th campo="assunto">Assunto</Th>
              <Th campo="valor" className="num">Valor</Th>
              <Th campo="criado_em">Data do contato</Th>
              <Th campo="ultimo_tramite_em">Último trâmite</Th>
              <Th campo="responsavel">Responsável</Th>
              <th>Situação</th>
            </tr>
          </thead>
          <tbody>
            {lista.dados?.dados.map((c) => (
              <tr key={c.id} className={`linha-clicavel ${c.status === "novo" || c.status === "aguardando_time" ? "linha-pendente" : ""}`} tabIndex={0}
                onClick={() => setAberto(c.id)} onKeyDown={(e) => { if (e.key === "Enter") setAberto(c.id); }}>
                <td className="numero">#{c.numero}</td>
                <td>
                  <strong>{c.cliente.nome}</strong>
                  <br /><small className="discreto">{c.cliente.empresa ?? c.cliente.email}</small>
                </td>
                <td>
                  <span className="assunto-celula">{c.assunto.nome}</span>
                  <span className="assunto-meta"><EtiquetaPrioridade p={c.assunto.prioridade} /> <span className="selo-origem">{c.origem === "cliente" ? "Pedido pelo cliente" : "Pedido pelo time"}</span></span>
                </td>
                <td className="num">{reais(c.valor)}</td>
                <td title={dataHora(c.criado_em, me.conta.fuso_padrao)}>{dataHora(c.criado_em, me.conta.fuso_padrao)}</td>
                <td title={dataHora(c.ultimo_tramite_em, me.conta.fuso_padrao)}>{relativo(c.ultimo_tramite_em)}<br /><small className="discreto">{c.tramites_qtd} {c.tramites_qtd === 1 ? "trâmite" : "trâmites"}</small></td>
                <td>{c.responsavel?.nome ?? <span className="discreto">Sem responsável</span>}</td>
                <td><EtiquetaStatusContato s={c.status} /></td>
              </tr>
            ))}
            {lista.dados?.dados.length === 0 && (
              <tr><td colSpan={8} className="discreto vazio-tabela">{filtrando ? "Nenhum contato com esses filtros." : situacao === "resolvidos" ? "Nenhum contato resolvido ainda." : "Nenhum contato em aberto. 🎉"}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {lista.dados && <p className="discreto">{lista.dados.total} {lista.dados.total === 1 ? "contato" : "contatos"}</p>}

      {novo && (
        <NovoContato assuntos={assuntos.dados?.dados ?? []} equipe={equipe.dados?.dados ?? []}
          aoFechar={() => setNovo(false)} aoCriar={(c) => { setNovo(false); recarregar(); setAberto(c.id); }} />
      )}
      {aberto && <DetalheContato id={aberto} equipe={equipe.dados?.dados ?? []} aoFechar={() => setAberto(null)} aoMudar={recarregar} />}
    </div>
  );
}

/** Gaveta lateral com fundo escuro; fecha no Esc ou no clique fora. */
function Gaveta({ titulo, aoFechar, children }: { titulo: React.ReactNode; aoFechar: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") aoFechar(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [aoFechar]);
  return (
    <div className="gaveta-fundo" onClick={aoFechar}>
      <aside className="gaveta" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header className="gaveta-topo">
          <h2>{titulo}</h2>
          <button type="button" className="botao-icone" aria-label="Fechar" onClick={aoFechar}><Icone nome="fechar" /></button>
        </header>
        <div className="gaveta-corpo">{children}</div>
      </aside>
    </div>
  );
}

function NovoContato({ assuntos, equipe, aoFechar, aoCriar }: { assuntos: AssuntoContato[]; equipe: Pessoa[]; aoFechar: () => void; aoCriar: (c: Contato) => void }) {
  const { api, me } = useSuporte();
  const clientes = useCarregar(() => api.get<{ dados: ClienteOpcao[] }>("/contatos/clientes"), []);
  const [buscaCliente, setBuscaCliente] = useState("");
  const [f, setF] = useState({ cliente_id: "", assunto_id: "", valor: "", responsavel_id: me.usuario?.id ?? "", mensagem: "", avisar_email: true });
  const [erro, setErro] = useState<Error | null>(null);
  const [enviando, setEnviando] = useState(false);
  const assunto = assuntos.find((a) => a.id === f.assunto_id);
  const cliente = clientes.dados?.dados.find((c) => c.id === f.cliente_id);
  const filtrados = useMemo(() => {
    const t = buscaCliente.trim().toLowerCase();
    return (clientes.dados?.dados ?? []).filter((c) => !t || `${c.nome} ${c.email} ${c.empresa ?? ""}`.toLowerCase().includes(t)).slice(0, 8);
  }, [buscaCliente, clientes.dados]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null); setEnviando(true);
    try {
      const valor = f.valor.trim() ? Number(f.valor.replace(/\./g, "").replace(",", ".")) : null;
      aoCriar(await api.post<Contato>("/contatos", { ...f, valor }));
    } catch (x) { setErro(x as Error); } finally { setEnviando(false); }
  }

  return (
    <Gaveta titulo="Novo contato" aoFechar={aoFechar}>
      <form className="form-contato" onSubmit={enviar}>
        <fieldset>
          <legend>Com quem</legend>
          {cliente ? (
            <div className="cliente-escolhido">
              <span className="avatar" aria-hidden="true">{cliente.nome.split(" ").map((p) => p[0]).slice(0, 2).join("")}</span>
              <span><strong>{cliente.nome}</strong><br /><small className="discreto">{cliente.empresa ?? "Sem empresa"} · {cliente.email}</small></span>
              <button type="button" className="botao-link" onClick={() => setF({ ...f, cliente_id: "" })}>Trocar</button>
            </div>
          ) : (
            <label className="campo"><span>Cliente <span aria-hidden="true">*</span></span>
              <input type="search" value={buscaCliente} onChange={(e) => setBuscaCliente(e.target.value)} placeholder="Buscar por nome, e-mail ou empresa" autoFocus />
              <ul className="lista-escolha" role="listbox" aria-label="Clientes">
                {clientes.carregando && <li className="discreto">Carregando…</li>}
                {filtrados.map((c) => (
                  <li key={c.id}><button type="button" onClick={() => setF({ ...f, cliente_id: c.id })}><strong>{c.nome}</strong> <small className="discreto">{c.empresa ?? c.email}</small></button></li>
                ))}
                {!clientes.carregando && filtrados.length === 0 && <li className="discreto">Nenhum cliente encontrado.</li>}
              </ul>
            </label>
          )}
        </fieldset>

        <fieldset>
          <legend>Sobre o quê</legend>
          <label className="campo"><span>Assunto <span aria-hidden="true">*</span></span>
            <select required value={f.assunto_id} onChange={(e) => setF({ ...f, assunto_id: e.target.value })}>
              <option value="">Escolha o assunto</option>
              {assuntos.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
            </select>
          </label>
          <p className="dica">{assunto ? <>Prioridade definida pelo assunto: <EtiquetaPrioridade p={assunto.prioridade} /></> : "O assunto define a prioridade do contato."}</p>
          <div className="linha-campos">
            <label className="campo"><span>Valor (opcional)</span>
              <span className="campo-moeda"><span aria-hidden="true">R$</span><input inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value.replace(/[^\d.,]/g, "") })} placeholder="0,00" /></span>
            </label>
            <label className="campo"><span>Responsável</span>
              <select value={f.responsavel_id} onChange={(e) => setF({ ...f, responsavel_id: e.target.value })}>
                {equipe.map((p) => <option key={p.id} value={p.id}>{p.id === me.usuario?.id ? `${p.nome} (eu)` : p.nome}</option>)}
              </select>
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend>Primeiro trâmite</legend>
          <label className="campo"><span>Mensagem para o cliente <span aria-hidden="true">*</span></span>
            <textarea required minLength={10} rows={6} value={f.mensagem} onChange={(e) => setF({ ...f, mensagem: e.target.value })}
              placeholder="Escreva como num e-mail: o motivo do contato e o que você precisa do cliente." />
          </label>
          <p className="dica">{f.mensagem.trim().length < 10 ? `Mínimo de 10 caracteres (${f.mensagem.trim().length}/10).` : "Não envie senhas ou chaves por aqui."}</p>
          <label className="campo-check"><input type="checkbox" checked={f.avisar_email} onChange={(e) => setF({ ...f, avisar_email: e.target.checked })} />
            Avisar o cliente por e-mail: <em>"Você tem uma nova solicitação de contato"</em></label>
        </fieldset>

        <MensagemErro erro={erro} />
        <div className="acoes gaveta-rodape">
          <button type="button" className="botao-secundario" onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="botao-principal" disabled={enviando || !f.cliente_id || !f.assunto_id || f.mensagem.trim().length < 10}>
            <Icone nome="enviar" /> {enviando ? "Enviando…" : "Criar contato"}
          </button>
        </div>
      </form>
    </Gaveta>
  );
}

function DetalheContato({ id, equipe, aoFechar, aoMudar }: { id: string; equipe: Pessoa[]; aoFechar: () => void; aoMudar: () => void }) {
  const { api, me } = useSuporte();
  const d = useCarregar(() => api.get<{ contato: Contato; tramites: TramiteContato[] }>(`/contatos/${id}`), [id]);
  const [resposta, setResposta] = useState("");
  const [erro, setErro] = useState<Error | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const c = d.dados?.contato;
  const fuso = me.conta.fuso_padrao;

  async function agir(fn: () => Promise<unknown>) {
    setErro(null); setOcupado(true);
    try { await fn(); d.recarregar(); aoMudar(); } catch (x) { setErro(x as Error); } finally { setOcupado(false); }
  }
  const responder = (resolver: boolean) => agir(async () => { await api.post(`/contatos/${id}/tramites`, { corpo: resposta, resolver }); setResposta(""); });

  return (
    <Gaveta titulo={c ? <>Contato <span className="numero">#{c.numero}</span></> : "Contato"} aoFechar={aoFechar}>
      {d.carregando && !c && <Carregando />}
      <MensagemErro erro={d.erro} />
      {c && (
        <>
          <section className="contato-cabecalho">
            <div className="contato-titulo">
              <strong>{c.assunto.nome}</strong>
              <span><EtiquetaPrioridade p={c.assunto.prioridade} /> <EtiquetaStatusContato s={c.status} /></span>
            </div>
            <dl className="contato-fatos">
              <div><dt>Cliente</dt><dd>{c.cliente.nome}<br /><small className="discreto">{c.cliente.empresa ?? "—"} · {c.cliente.email}</small></dd></div>
              <div><dt>Valor</dt><dd>{reais(c.valor)}</dd></div>
              <div><dt>Data do contato</dt><dd>{dataHora(c.criado_em, fuso)}<br /><small className="discreto">{c.origem === "cliente" ? "Pedido pelo cliente" : "Pedido pelo time"}</small></dd></div>
              <div><dt>Responsável</dt><dd>
                <select aria-label="Responsável" value={c.responsavel?.id ?? ""} disabled={ocupado}
                  onChange={(e) => agir(() => api.patch(`/contatos/${id}`, { responsavel_id: e.target.value || null }))}>
                  <option value="">Sem responsável</option>
                  {equipe.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
              </dd></div>
            </dl>
          </section>

          <h3 className="tramites-titulo">Trâmites <span className="discreto">({d.dados!.tramites.length})</span></h3>
          <ol className="tramites-contato">
            {d.dados!.tramites.map((t) => (
              <li key={t.id} className={`tramite lado-${t.lado}`}>
                <header>
                  <span className="avatar" aria-hidden="true">{t.autor_nome.split(" ").map((p) => p[0]).slice(0, 2).join("")}</span>
                  <span className="tramite-de"><strong>{t.autor_nome}</strong> <small className="discreto">{t.lado === "cliente" ? "Cliente" : "Nosso time"}</small></span>
                  <time className="discreto" dateTime={t.criado_em}>{dataHora(t.criado_em, fuso)}</time>
                </header>
                <p>{t.corpo}</p>
                {t.lado === "time" && t.email_enviado && <small className="discreto tramite-email">✉ Cliente avisado por e-mail</small>}
              </li>
            ))}
          </ol>

          <MensagemErro erro={erro} />
          {c.status === "resolvido" ? (
            <div className="contato-resolvido">
              <p>✓ Resolvido em {dataHora(c.resolvido_em, fuso)}. Já conta nas estatísticas do cliente e de {c.responsavel?.nome ?? "quem atendeu"}.</p>
              <button type="button" className="botao-secundario" disabled={ocupado} onClick={() => agir(() => api.post(`/contatos/${id}/reabrir`, {}))}>Reabrir contato</button>
            </div>
          ) : (
            <form className="caixa-tramite" onSubmit={(e) => { e.preventDefault(); responder(false); }}>
              <label className="campo"><span>Responder ao cliente</span>
                <textarea rows={4} value={resposta} onChange={(e) => setResposta(e.target.value)} placeholder="Escreva o próximo trâmite. O cliente recebe por e-mail e vê na plataforma." />
              </label>
              <div className="acoes">
                <button type="button" className="botao-link" disabled={ocupado} onClick={() => agir(() => api.post(`/contatos/${id}/resolver`, {}))}>Marcar como resolvido</button>
                <span className="espaco" />
                <button type="button" className="botao-secundario" disabled={ocupado || resposta.trim().length < 2} onClick={() => responder(true)}>Enviar e resolver</button>
                <button type="submit" className="botao-principal" disabled={ocupado || resposta.trim().length < 2}><Icone nome="enviar" /> Enviar trâmite</button>
              </div>
            </form>
          )}
        </>
      )}
    </Gaveta>
  );
}
