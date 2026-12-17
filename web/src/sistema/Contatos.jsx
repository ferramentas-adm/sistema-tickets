// Aba "Contatos" do time: pedidos de contato do cliente ou do time. A conversa segue em trâmites, como
// uma troca de e-mail, e o contato resolvido vira estatística. Veio do protótipo em TypeScript
// (branch claude/project-thread-ydjqz8), com o visual do ClivDesk.
// Só front por enquanto: os dados são de exemplo e ficam no navegador (contatosExemplo.js).
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Circle, Pause, Reply, TriangleAlert } from "lucide-react";
import { Cabecalho, Carregando, MensagemErro, ThOrdenar } from "../componentes/comuns";
import { useCarregar, useSuporte } from "../contexto";
import { dataHora, relativo } from "../util/formato";
import { apiContatosExemplo } from "./contatosExemplo";
import { Icone } from "./icones";

const PRIORIDADE_TEXTO = { urgente: "Urgente", alta: "Alta", normal: "Normal", baixa: "Baixa" };
const STATUS = {
    novo: { texto: "Novo", Simbolo: Circle },
    aguardando_time: { texto: "Aguardando nós", Simbolo: Reply },
    aguardando_cliente: { texto: "Aguardando cliente", Simbolo: Pause },
    resolvido: { texto: "Resolvido", Simbolo: Check },
};
const ORDENS = [
    ["-criado_em", "Mais novo primeiro"],
    ["criado_em", "Mais antigo primeiro"],
    ["nome", "Nome de A a Z"],
    ["-nome", "Nome de Z a A"],
    ["-ultimo_tramite_em", "Último trâmite mais recente"],
    ["prioridade", "Prioridade (urgente primeiro)"],
];
const COLUNA_TEXTO = {
    numero: "número", nome: "nome", assunto: "assunto", criado_em: "data do contato",
    ultimo_tramite_em: "último trâmite", responsavel: "responsável", prioridade: "prioridade",
};
const ABAS = [["abertos", "Em aberto"], ["resolvidos", "Resolvidos"], ["todos", "Todos"]];
const VAZIO = { abertos: "Nenhum contato em aberto.", resolvidos: "Nenhum contato resolvido ainda.", todos: "Nenhum contato ainda." };

const iniciais = (nome) => nome.split(" ").map((p) => p[0]).slice(0, 2).join("");
const pedidoPor = (origem) => (origem === "cliente" ? "Pedido pelo cliente" : "Pedido pelo time");

function EtiquetaPrioridade({ p }) {
    return (<span className={`etiqueta etiqueta-prio-${p}`}>
      {(p === "urgente" || p === "alta") && <TriangleAlert size={12} strokeWidth={2} aria-hidden="true"/>} {PRIORIDADE_TEXTO[p]}
    </span>);
}

function EtiquetaSituacao({ s }) {
    const { texto, Simbolo } = STATUS[s];
    return <span className={`etiqueta contato-${s}`}><Simbolo size={12} strokeWidth={2} aria-hidden="true"/> {texto}</span>;
}

export function Contatos() {
    const { me } = useSuporte();
    const api = useMemo(() => apiContatosExemplo(me), [me]);
    const eu = me.usuario?.id ?? "eu";
    const [situacao, setSituacao] = useState("abertos");
    const [busca, setBusca] = useState("");
    const [assunto, setAssunto] = useState("");
    const [responsavel, setResponsavel] = useState("");
    const [origem, setOrigem] = useState("");
    const [ordenar, setOrdenar] = useState("-criado_em");
    const [novo, setNovo] = useState(false);
    const [aberto, setAberto] = useState(null);
    const [versao, setVersao] = useState(0);
    const recarregar = () => setVersao((v) => v + 1);

    const apoio = useCarregar(async () => {
        const [assuntos, equipe] = await Promise.all([api.get("/contatos/assuntos"), api.get("/contatos/responsaveis")]);
        return { assuntos: assuntos.dados, equipe: equipe.dados };
    }, [api]);
    const resumo = useCarregar(() => api.get("/contatos/resumo"), [api, versao]);
    const qs = new URLSearchParams({ situacao, busca, assunto_id: assunto, responsavel_id: responsavel, origem, ordenar }).toString();
    const lista = useCarregar(() => api.get(`/contatos?${qs}`), [api, qs, versao]);

    const r = resumo.dados;
    const assuntos = apoio.dados?.assuntos ?? [];
    const equipe = apoio.dados?.equipe ?? [];
    const meus = situacao === "abertos" && responsavel === eu;
    const filtrando = !!(busca || assunto || responsavel || origem);
    const limpar = () => { setBusca(""); setAssunto(""); setResponsavel(""); setOrigem(""); };
    // "Meus contatos" é um atalho de filtro: sair dela tira o responsável.
    const abrirAba = (v) => { setSituacao(v); if (meus) setResponsavel(""); };
    const cartao = (v) => ({
        type: "button", "aria-pressed": situacao === v && !filtrando,
        className: `kpi kpi-clicavel ${situacao === v && !filtrando ? "kpi-ativo" : ""}`,
        onClick: () => { setSituacao(v); limpar(); },
    });
    const opcoesOrdem = ORDENS.some(([v]) => v === ordenar) ? ORDENS
        : [...ORDENS, [ordenar, `Coluna ${COLUNA_TEXTO[ordenar.replace(/^-/, "")]} (${ordenar.startsWith("-") ? "decrescente" : "crescente"})`]];
    const th = { ordenar, aoOrdenar: setOrdenar };

    return (<div className="pagina contatos">
      <Cabecalho titulo="Contatos">
        <button type="button" className="botao-principal" onClick={() => setNovo(true)}><Icone nome="mais"/> Novo contato</button>
      </Cabecalho>
      <p className="discreto contatos-intro">Pedidos de contato do cliente e do nosso time. A conversa segue em trâmites, como uma troca de e-mail. Quando resolvido, o contato vira estatística para o cliente e para o atendente.</p>
      <div className="aviso aviso-atencao contatos-exemplo" role="note">Dados de exemplo. O que você fizer aqui não é salvo no sistema nem enviado a ninguém.</div>

      <div className="grade-kpis resumo-lista" role="group" aria-label="Resumo dos contatos">
        <button {...cartao("abertos")}>
          <span className="kpi-rotulo">Em aberto</span>
          <strong className="kpi-valor">{r?.em_aberto ?? "—"}</strong>
          <span className="kpi-delta neutro">agora</span>
        </button>
        <div className="kpi">
          <span className="kpi-rotulo">Aguardando nós</span>
          <strong className="kpi-valor">{r?.aguardando_time ?? "—"}</strong>
          <span className="kpi-delta neutro">novos ou com resposta do cliente</span>
        </div>
        <button {...cartao("resolvidos")}>
          <span className="kpi-rotulo">Resolvidos (30 dias)</span>
          <strong className="kpi-valor">{r?.resolvidos_30d ?? "—"}</strong>
          <span className="kpi-delta neutro">viram estatística</span>
        </button>
        <div className="kpi">
          <span className="kpi-rotulo">Tempo médio até resolver</span>
          <strong className="kpi-valor">{r?.tempo_medio_resolucao_h == null ? "—" : `${r.tempo_medio_resolucao_h} h`}</strong>
          <span className="kpi-delta neutro">últimos 30 dias</span>
        </div>
      </div>

      <div className="abas" role="tablist" aria-label="Situação">
        {ABAS.map(([v, t]) => (<button key={v} type="button" role="tab" aria-selected={situacao === v && !meus} onClick={() => abrirAba(v)}>{t}</button>))}
        <button type="button" role="tab" aria-selected={meus} onClick={() => { setSituacao("abertos"); setResponsavel(eu); }}>Meus contatos</button>
      </div>

      <form className="filtros" onSubmit={(e) => e.preventDefault()} aria-label="Filtros">
        <input type="search" placeholder="Buscar por nome, empresa, assunto ou #número" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar contatos"/>
        <select aria-label="Assunto" value={assunto} onChange={(e) => setAssunto(e.target.value)}>
          <option value="">Todos os assuntos</option>
          {assuntos.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </select>
        <select aria-label="Responsável" value={responsavel} onChange={(e) => setResponsavel(e.target.value)}>
          <option value="">Todos os responsáveis</option>
          <option value="sem">Sem responsável</option>
          {equipe.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
        <select aria-label="Quem pediu" value={origem} onChange={(e) => setOrigem(e.target.value)}>
          <option value="">Pedidos pelo cliente e pelo time</option>
          <option value="cliente">Pedidos pelo cliente</option>
          <option value="time">Pedidos pelo time</option>
        </select>
        <label className="campo-linha"><span>Ordenar</span>
          <select value={ordenar} onChange={(e) => setOrdenar(e.target.value)}>
            {opcoesOrdem.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </label>
        {filtrando && <button type="button" className="botao-link" onClick={limpar}>Limpar filtros</button>}
      </form>

      <MensagemErro erro={lista.erro ?? apoio.erro} aoTentar={lista.recarregar}/>
      {lista.carregando && !lista.dados && <Carregando />}
      <div className="tabela-rolagem">
        <table className="tabela tabela-lista tabela-contatos">
          <thead>
            <tr>
              <ThOrdenar campo="numero" primeiroDesc {...th}>Nº</ThOrdenar>
              <ThOrdenar campo="nome" {...th}>Nome</ThOrdenar>
              <ThOrdenar campo="assunto" {...th}>Assunto</ThOrdenar>
              <th scope="col" className="col-mensagem">Mensagem</th>
              <ThOrdenar campo="criado_em" primeiroDesc {...th}>Data do contato</ThOrdenar>
              <ThOrdenar campo="ultimo_tramite_em" primeiroDesc {...th}>Último trâmite</ThOrdenar>
              <ThOrdenar campo="responsavel" {...th}>Responsável</ThOrdenar>
              <th scope="col">Situação</th>
            </tr>
          </thead>
          <tbody>
            {lista.dados?.dados.map((c) => (<tr key={c.id} tabIndex={0} className={c.status === "novo" || c.status === "aguardando_time" ? "linha-pendente" : undefined}
                onClick={() => setAberto(c.id)} onKeyDown={(e) => e.key === "Enter" && setAberto(c.id)}>
                <td className="numero">#{c.numero}</td>
                <td className="col-cliente"><strong>{c.cliente.nome}</strong><small>{c.cliente.empresa}</small></td>
                <td className="col-assunto">
                  <span className="celula-titulo">{c.assunto.nome}</span>
                  <span className="celula-meta"><EtiquetaPrioridade p={c.assunto.prioridade}/> <small>{pedidoPor(c.origem)}</small></span>
                </td>
                <td className="col-mensagem"><span className="trecho-mensagem" title={c.mensagem}>{c.mensagem}</span></td>
                <td className="col-data">{dataHora(c.criado_em, me.conta.fuso_padrao)}</td>
                <td className="col-data" title={dataHora(c.ultimo_tramite_em, me.conta.fuso_padrao)}>
                  {relativo(c.ultimo_tramite_em)}<br/><small>{c.tramites_qtd} {c.tramites_qtd === 1 ? "trâmite" : "trâmites"}</small>
                </td>
                <td>{c.responsavel?.nome ?? <span className="discreto">Sem responsável</span>}</td>
                <td><EtiquetaSituacao s={c.status}/></td>
              </tr>))}
            {lista.dados?.total === 0 && (<tr><td colSpan={8} className="discreto vazio-tabela">{filtrando ? "Nenhum contato com estes filtros." : VAZIO[situacao]}</td></tr>)}
          </tbody>
        </table>
      </div>
      {lista.dados?.total > 0 && <p className="discreto total-lista">{lista.dados.total} {lista.dados.total === 1 ? "contato" : "contatos"}</p>}

      {novo && (<NovoContato api={api} assuntos={assuntos} equipe={equipe} eu={eu} aoFechar={() => setNovo(false)}
          aoCriar={(c) => { setNovo(false); recarregar(); setAberto(c.id); }}/>)}
      {aberto && <DetalheContato key={aberto} api={api} id={aberto} equipe={equipe} aoFechar={() => setAberto(null)} aoMudar={recarregar}/>}
    </div>);
}

/** Painel lateral (mesmas classes da ficha do painel da plataforma). Fecha no Esc, no X e no clique fora. */
function Gaveta({ titulo, aoFechar, children }) {
    const painel = useRef(null);
    const fechar = useRef(aoFechar);
    fechar.current = aoFechar;
    useEffect(() => {
        const antes = document.activeElement;
        if (!painel.current.contains(antes))
            painel.current.focus();
        const tecla = (e) => e.key === "Escape" && fechar.current();
        window.addEventListener("keydown", tecla);
        return () => { window.removeEventListener("keydown", tecla); antes?.focus?.(); };
    }, []);
    return (<>
      <div className="gaveta-sombra" onClick={aoFechar}/>
      <aside ref={painel} tabIndex={-1} className="gaveta gaveta-contato" role="dialog" aria-modal="true" aria-label={titulo}>
        <header className="gaveta-topo">
          <h2>{titulo}</h2>
          <button type="button" className="botao-icone" aria-label="Fechar" onClick={aoFechar}><Icone nome="fechar"/></button>
        </header>
        <div className="gaveta-corpo">{children}</div>
      </aside>
    </>);
}

function NovoContato({ api, assuntos, equipe, eu, aoFechar, aoCriar }) {
    const clientes = useCarregar(() => api.get("/contatos/clientes"), [api]);
    const [busca, setBusca] = useState("");
    const [f, setF] = useState({ cliente_id: "", assunto_id: "", responsavel_id: eu, mensagem: "", avisar_email: true });
    const [erro, setErro] = useState(null);
    const assunto = assuntos.find((a) => a.id === f.assunto_id);
    const todos = clientes.dados?.dados ?? [];
    const cliente = todos.find((c) => c.id === f.cliente_id);
    const termo = busca.trim().toLowerCase();
    const filtrados = todos.filter((c) => `${c.nome} ${c.email} ${c.empresa}`.toLowerCase().includes(termo)).slice(0, 8);
    const letras = f.mensagem.trim().length;

    async function enviar(e) {
        e.preventDefault();
        setErro(null);
        try {
            aoCriar(await api.post("/contatos", f));
        }
        catch (x) {
            setErro(x);
        }
    }

    return (<Gaveta titulo="Novo contato" aoFechar={aoFechar}>
      <form className="form-contato" onSubmit={enviar}>
        <fieldset>
          <legend>Com quem</legend>
          {cliente ? (<div className="contato-pessoa">
              <span className="avatar" aria-hidden="true">{iniciais(cliente.nome)}</span>
              <span><strong>{cliente.nome}</strong><small className="discreto">{cliente.empresa} · {cliente.email}</small></span>
              <button type="button" className="botao-link" onClick={() => setF({ ...f, cliente_id: "" })}>Trocar</button>
            </div>) : (<>
              <label className="campo"><span>Cliente</span>
                <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, e-mail ou empresa" autoFocus/>
              </label>
              <ul className="contato-escolha" aria-label="Clientes">
                {filtrados.map((c) => (<li key={c.id}>
                    <button type="button" onClick={() => setF({ ...f, cliente_id: c.id })}><strong>{c.nome}</strong> <small className="discreto">{c.empresa}</small></button>
                  </li>))}
                {clientes.dados && filtrados.length === 0 && <li className="discreto">Nenhum cliente encontrado.</li>}
              </ul>
            </>)}
        </fieldset>
        <fieldset>
          <legend>Sobre o quê</legend>
          <label className="campo"><span>Assunto</span>
            <select required value={f.assunto_id} onChange={(e) => setF({ ...f, assunto_id: e.target.value })}>
              <option value="">Escolha o assunto</option>
              {assuntos.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
            </select>
          </label>
          <p className="dica">{assunto ? <>Prioridade definida pelo assunto: <EtiquetaPrioridade p={assunto.prioridade}/></> : "O assunto define a prioridade do contato."}</p>
          <label className="campo"><span>Responsável</span>
            <select value={f.responsavel_id} onChange={(e) => setF({ ...f, responsavel_id: e.target.value })}>
              {equipe.map((p) => <option key={p.id} value={p.id}>{p.id === eu ? `${p.nome} (eu)` : p.nome}</option>)}
            </select>
          </label>
        </fieldset>
        <fieldset>
          <legend>O que será escrito</legend>
          <label className="campo"><span>Mensagem para o cliente</span>
            <textarea required minLength={10} rows={6} value={f.mensagem} onChange={(e) => setF({ ...f, mensagem: e.target.value })}
              placeholder="O motivo do contato e o que você precisa do cliente."/>
          </label>
          <p className="dica">{letras < 10 ? `Mínimo de 10 caracteres (${letras}/10).` : "Não envie senhas ou chaves por aqui."}</p>
          <label className="campo-check"><input type="checkbox" checked={f.avisar_email} onChange={(e) => setF({ ...f, avisar_email: e.target.checked })}/> Avisar o cliente por e-mail</label>
        </fieldset>
        <MensagemErro erro={erro}/>
        <div className="acoes contato-rodape">
          <button type="button" className="botao-secundario" onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="botao-principal" disabled={!f.cliente_id || !f.assunto_id || letras < 10}><Icone nome="enviar"/> Criar contato</button>
        </div>
      </form>
    </Gaveta>);
}

function DetalheContato({ api, id, equipe, aoFechar, aoMudar }) {
    const { me } = useSuporte();
    const d = useCarregar(() => api.get(`/contatos/${id}`), [api, id]);
    const [resposta, setResposta] = useState("");
    const [erro, setErro] = useState(null);
    const [ocupado, setOcupado] = useState(false);
    const c = d.dados?.contato;
    const fuso = me.conta.fuso_padrao;

    async function agir(fn) {
        setErro(null);
        setOcupado(true);
        try {
            await fn();
            d.recarregar();
            aoMudar();
        }
        catch (x) {
            setErro(x);
        }
        finally {
            setOcupado(false);
        }
    }
    const responder = (resolver) => agir(async () => {
        await api.post(`/contatos/${id}/tramites`, { corpo: resposta, resolver });
        setResposta("");
    });
    const semTexto = ocupado || resposta.trim().length < 2;

    return (<Gaveta titulo={c ? `Contato #${c.numero}` : "Contato"} aoFechar={aoFechar}>
      <MensagemErro erro={d.erro}/>
      {!c && !d.erro && <Carregando />}
      {c && (<>
          <section>
            <div className="contato-titulo"><h3>{c.assunto.nome}</h3><EtiquetaPrioridade p={c.assunto.prioridade}/><EtiquetaSituacao s={c.status}/></div>
            <dl className="contato-fatos">
              <div><dt>Cliente</dt><dd>{c.cliente.nome}<small className="discreto">{c.cliente.empresa} · {c.cliente.email}</small></dd></div>
              <div><dt>Data do contato</dt><dd>{dataHora(c.criado_em, fuso)}<small className="discreto">{pedidoPor(c.origem)}</small></dd></div>
              <div><dt>Responsável</dt><dd>
                <select aria-label="Responsável" value={c.responsavel?.id ?? ""} disabled={ocupado}
                  onChange={(e) => agir(() => api.patch(`/contatos/${id}`, { responsavel_id: e.target.value || null }))}>
                  <option value="">Sem responsável</option>
                  {equipe.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select></dd></div>
            </dl>
          </section>
          <section>
            <h3>Trâmites ({d.dados.tramites.length})</h3>
            <ol className="contato-tramites">
              {d.dados.tramites.map((t) => (<li key={t.id} className={`tramite-${t.lado}`}>
                  <header>
                    <span className="avatar" aria-hidden="true">{iniciais(t.autor_nome)}</span>
                    <span><strong>{t.autor_nome}</strong><small className="discreto">{t.lado === "cliente" ? "Cliente" : "Nosso time"}</small></span>
                    <time className="discreto" dateTime={t.criado_em}>{dataHora(t.criado_em, fuso)}</time>
                  </header>
                  <p>{t.corpo}</p>
                </li>))}
            </ol>
          </section>
          <MensagemErro erro={erro}/>
          {c.status === "resolvido" ? (<div className="contato-resolvido-em">
              <p>Resolvido em {dataHora(c.resolvido_em, fuso)}.</p>
              <button type="button" className="botao-secundario" disabled={ocupado} onClick={() => agir(() => api.post(`/contatos/${id}/reabrir`))}>Reabrir contato</button>
            </div>) : (<form onSubmit={(e) => { e.preventDefault(); responder(false); }}>
              <label className="campo"><span>Responder ao cliente</span>
                <textarea rows={4} value={resposta} onChange={(e) => setResposta(e.target.value)} placeholder="Escreva o próximo trâmite."/>
              </label>
              <div className="acoes contato-rodape">
                <button type="button" className="botao-link" disabled={ocupado} onClick={() => agir(() => api.post(`/contatos/${id}/resolver`))}>Marcar como resolvido</button>
                <button type="button" className="botao-secundario" disabled={semTexto} onClick={() => responder(true)}>Enviar e resolver</button>
                <button type="submit" className="botao-principal" disabled={semTexto}><Icone nome="enviar"/> Enviar trâmite</button>
              </div>
            </form>)}
        </>)}
    </Gaveta>);
}
