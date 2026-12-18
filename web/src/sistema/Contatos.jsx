// Aba "Contatos" do time: pedidos de contato do cliente ou do time. Clicar na linha abre a conversa em chat
// em tela cheia (ContatoConversa.jsx); voltar traz a lista com os mesmos filtros. A tela abre em "Meus contatos".
// A lista se atualiza sozinha. Na demonstração as rotas são as de demo/rotasContatos.js; no sistema, as do servidor.
import { TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Cabecalho, MensagemErro, ThOrdenar } from "../componentes/comuns";
import { PERMS_ADMINISTRACAO } from "../../../compartilhado/permissoes.js";
import { Paginas } from "../componentes/Paginas";
import { useCarregar, useSuporte } from "../contexto";
import { dataHora, relativo } from "../util/formato";
import { ContatoConversa, EtiquetaPrioridade, EtiquetaSituacao, Gaveta, iniciais } from "./ContatoConversa";
import { usePolling } from "./Chat";
import { Icone } from "./icones";

const ORDENS = [
    ["-criado_em", "Mais novo primeiro"],
    ["criado_em", "Mais antigo primeiro"],
    ["nome", "Nome de A a Z"],
    ["-nome", "Nome de Z a A"],
    ["-ultimo_tramite_em", "Última mensagem mais recente"],
    ["prioridade", "Prioridade"],
];
const COLUNA_TEXTO = {
    numero: "número", nome: "nome", assunto: "assunto", criado_em: "data do contato",
    ultimo_tramite_em: "última mensagem", responsavel: "responsável", prioridade: "prioridade",
};
const ABAS = [["abertos", "Em aberto"], ["resolvidos", "Encerrados"], ["todos", "Todos"]];
const VAZIO = {
    abertos: "Nenhum contato em aberto. Para falar com um cliente, use Novo contato.", resolvidos: "Nenhum atendimento encerrado ainda.",
    todos: "Nenhum contato ainda. Para falar com um cliente, use Novo contato.",
};
const POR_PAGINA = 50;
const ATUALIZAR_MS = 20_000;
const EM_BRANCO = { cliente_id: "", assunto_id: "", mensagem: "", avisar_email: true };

const pedidoPor = (origem) => (origem === "cliente" ? "Pedido pelo cliente" : "Pedido pelo time");

export function Contatos() {
    const { api, me, tela, ir, voltar, pode } = useSuporte();
    const administra = PERMS_ADMINISTRACAO.some(pode);
    const eu = me.usuario?.id ?? "eu";
    const [situacao, setSituacao] = useState("abertos");
    const [busca, setBusca] = useState("");
    const [assunto, setAssunto] = useState("");
    const [responsavel, setResponsavel] = useState(eu);
    const [origem, setOrigem] = useState("");
    const [ordenar, setOrdenar] = useState("-criado_em");
    // "Novo contato" na ficha do cliente já abre o formulário com a pessoa escolhida.
    const [novo, setNovo] = useState(!!tela.novo);
    const [rascunho, setRascunho] = useState({ ...EM_BRANCO, ...tela.novo });
    // O atendimento aberto fica na navegação: "Contatos", no menu, também volta para a lista.
    const aberto = tela.contato ?? null;
    const abrir = (id) => ir({ nome: "contatos", contato: id });
    const titulo = useRef(null);
    const antes = useRef(aberto);
    useEffect(() => {
        if (antes.current && !aberto)
            titulo.current?.focus();
        antes.current = aberto;
    }, [aberto]);
    const [versao, setVersao] = useState(0);
    const recarregar = () => setVersao((v) => v + 1);
    const [pagina, setPagina] = useState(1);
    useEffect(() => setPagina(1), [situacao, busca, assunto, responsavel, origem, ordenar]);
    usePolling(() => { if (!document.hidden && !aberto)
        recarregar(); }, ATUALIZAR_MS, [aberto]);

    const apoio = useCarregar(async () => {
        const [assuntos, equipe] = await Promise.all([api.get("/contatos/assuntos"), api.get("/contatos/responsaveis")]);
        return { assuntos: assuntos.dados, equipe: equipe.dados };
    }, [api]);
    const resumo = useCarregar(() => api.get("/contatos/resumo"), [api, versao]);
    const qs = new URLSearchParams({ situacao, busca, assunto_id: assunto, responsavel_id: responsavel, origem, ordenar, pagina, por_pagina: POR_PAGINA }).toString();
    const lista = useCarregar(() => api.get(`/contatos?${qs}`), [api, qs, versao]);

    const r = resumo.dados;
    const assuntos = apoio.dados?.assuntos ?? [];
    const equipe = apoio.dados?.equipe ?? [];
    const meus = situacao === "abertos" && responsavel === eu;
    // Abrem contato o Operador e a PM (a API confere se o cliente é da carteira dela).
    const podeAbrir = administra || (me.cargos ?? []).includes("Project Manager");
    // "Meus contatos" é um atalho de filtro: limpar continua nela, e sair dela tira o responsável.
    const filtrando = !!(busca || assunto || origem || (responsavel && !meus));
    const limpar = () => { setBusca(""); setAssunto(""); setOrigem(""); setResponsavel(meus ? eu : ""); };
    const abrirAba = (v) => { setSituacao(v); if (meus) setResponsavel(""); };
    const cartao = (v) => ({
        type: "button", "aria-pressed": situacao === v && !filtrando && !meus,
        className: `kpi kpi-clicavel ${situacao === v && !filtrando && !meus ? "kpi-ativo" : ""}`,
        onClick: () => { setSituacao(v); limpar(); setResponsavel(""); },
    });
    const opcoesOrdem = ORDENS.some(([v]) => v === ordenar) ? ORDENS
        : [...ORDENS, [ordenar, `Coluna ${COLUNA_TEXTO[ordenar.replace(/^-/, "")]} (${ordenar.startsWith("-") ? "decrescente" : "crescente"})`]];
    const th = { ordenar, aoOrdenar: setOrdenar };

    if (aberto)
        return <ContatoConversa key={aberto} api={api} id={aberto} equipe={equipe} eu={eu} aoVoltar={voltar} aoMudar={recarregar}/>;

    return (<div className="pagina contatos">
      <Cabecalho titulo={<span ref={titulo} tabIndex={-1}>Contatos</span>}>
        {podeAbrir && <button type="button" className="botao-principal" onClick={() => setNovo(true)}><Icone nome="mais"/> Novo contato</button>}
      </Cabecalho>
      <p className="discreto contatos-intro">Pedidos de contato do cliente e do nosso time. Clique em um contato para abrir o atendimento.</p>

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
          <span className="kpi-rotulo">Encerrados (30 dias)</span>
          <strong className="kpi-valor">{r?.resolvidos_30d ?? "—"}</strong>
          <span className="kpi-delta neutro">viram estatística</span>
        </button>
        <div className="kpi">
          <span className="kpi-rotulo">Tempo médio até encerrar</span>
          <strong className="kpi-valor">{r?.tempo_medio_resolucao_h == null ? "—" : `${r.tempo_medio_resolucao_h} h`}</strong>
          <span className="kpi-delta neutro">últimos 30 dias</span>
        </div>
      </div>

      <div className="abas" role="tablist" aria-label="Situação">
        <button type="button" role="tab" aria-selected={meus} onClick={() => { setSituacao("abertos"); setResponsavel(eu); }}>Meus contatos</button>
        {ABAS.map(([v, t]) => (<button key={v} type="button" role="tab" aria-selected={situacao === v && !meus} onClick={() => abrirAba(v)}>{t}</button>))}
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
          {!equipe.some((p) => p.id === eu) && <option value={eu}>{me.usuario?.nome ?? "Eu"}</option>}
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

      <MensagemErro erro={lista.erro ?? apoio.erro} aoTentar={() => { lista.recarregar(); apoio.recarregar(); }}/>
      <div className="tabela-rolagem">
        <table className="tabela tabela-lista tabela-contatos">
          <thead>
            <tr>
              <ThOrdenar campo="numero" primeiroDesc {...th}>Nº</ThOrdenar>
              <ThOrdenar campo="nome" {...th}>Nome</ThOrdenar>
              <ThOrdenar campo="assunto" {...th}>Assunto</ThOrdenar>
              <th scope="col" className="col-mensagem">Mensagem</th>
              <ThOrdenar campo="criado_em" primeiroDesc {...th}>Data do contato</ThOrdenar>
              <ThOrdenar campo="ultimo_tramite_em" primeiroDesc {...th}>Última mensagem</ThOrdenar>
              <ThOrdenar campo="responsavel" {...th}>Responsável</ThOrdenar>
              <th scope="col">Situação</th>
            </tr>
          </thead>
          <tbody>
            {lista.carregando && !lista.dados && [1, 2, 3, 4].map((n) => <tr key={n} className="linha-esqueleto" aria-hidden="true"><td colSpan={8}><span/></td></tr>)}
            {lista.dados?.dados.map((c) => (<tr key={c.id} tabIndex={0} className={c.status === "novo" || c.status === "aguardando_time" ? "linha-pendente" : undefined}
                onClick={() => abrir(c.id)} onKeyDown={(e) => e.key === "Enter" && abrir(c.id)}>
                <td className="numero">#{c.numero}</td>
                <td className="col-cliente"><strong>{c.cliente.nome}</strong><small>{c.cliente.empresa}</small></td>
                <td className="col-assunto">
                  <span className="celula-titulo">{c.assunto.nome}</span>
                  <span className="celula-meta"><EtiquetaPrioridade p={c.assunto.prioridade}/> <small>{pedidoPor(c.origem)}</small></span>
                </td>
                <td className="col-mensagem"><span className="trecho-mensagem" title={c.mensagem ?? undefined}>{c.mensagem ?? <span className="discreto">Sem mensagem ainda</span>}</span></td>
                <td className="col-data">{dataHora(c.criado_em, me.conta.fuso_padrao)}</td>
                <td className="col-data" title={dataHora(c.ultimo_tramite_em, me.conta.fuso_padrao)}>
                  {relativo(c.ultimo_tramite_em)}<br/><small>{c.tramites_qtd} {c.tramites_qtd === 1 ? "mensagem" : "mensagens"}</small>
                </td>
                <td>{c.responsavel?.nome ?? (c.sem_pm
                    ? <span className="etiqueta etiqueta-sem-pm" title="O Operador põe uma PM na carteira deste cliente."><TriangleAlert size={12} strokeWidth={2} aria-hidden="true"/> Cliente sem PM</span>
                    : <span className="discreto">Sem responsável</span>)}</td>
                <td><EtiquetaSituacao s={c.status}/></td>
              </tr>))}
            {lista.dados?.total === 0 && (<tr><td colSpan={8} className="discreto vazio-tabela">
              {filtrando ? <>Nenhum contato com estes filtros. <button type="button" className="botao-link" onClick={limpar}>Limpar filtros</button></>
                : meus ? <>Nenhum contato em aberto com você. <button type="button" className="botao-link" onClick={() => abrirAba("todos")}>Ver todos os contatos</button></> : VAZIO[situacao]}</td></tr>)}
          </tbody>
        </table>
      </div>
      {lista.dados?.total > 0 && <p className="discreto total-lista">{lista.dados.total} {lista.dados.total === 1 ? "contato" : "contatos"}</p>}
      <Paginas pagina={pagina} porPagina={POR_PAGINA} total={lista.dados?.total ?? 0} aoMudar={setPagina}/>

      {novo && (<NovoContato api={api} assuntos={assuntos} equipe={equipe} eu={eu} meuNome={me.usuario?.nome ?? "Eu"} f={rascunho} setF={setRascunho} aoFechar={() => setNovo(false)}
          aoCriar={(c) => { setRascunho(EM_BRANCO); setNovo(false); recarregar(); abrir(c.id); }}/>)}
    </div>);
}

function NovoContato({ api, assuntos, equipe, eu, meuNome, f, setF, aoFechar, aoCriar }) {
    const clientes = useCarregar(() => api.get("/contatos/clientes"), [api]);
    const [busca, setBusca] = useState("");
    const [erro, setErro] = useState(null);
    const [enviando, setEnviando] = useState(false);
    // O Operador pode ficar com o contato mesmo sem cargo, então ele entra na lista.
    const pessoas = equipe.some((p) => p.id === eu) ? equipe : [{ id: eu, nome: meuNome }, ...equipe];
    const responsavel = f.responsavel_id ?? eu;
    const assunto = assuntos.find((a) => a.id === f.assunto_id);
    const todos = clientes.dados?.dados ?? [];
    const cliente = todos.find((c) => c.id === f.cliente_id);
    const termo = busca.trim().toLowerCase();
    const filtrados = todos.filter((c) => `${c.nome} ${c.email} ${c.empresa}`.toLowerCase().includes(termo)).slice(0, 8);
    const letras = f.mensagem.trim().length;

    async function enviar(e) {
        e.preventDefault();
        setErro(null);
        setEnviando(true);
        try {
            aoCriar(await api.post("/contatos", { ...f, responsavel_id: responsavel }));
        }
        catch (x) {
            setErro(x);
            setEnviando(false);
        }
    }

    return (<Gaveta idTitulo="novo-contato-titulo" aoFechar={aoFechar}>
      <header className="gaveta-topo">
        <h2 id="novo-contato-titulo">Novo contato</h2>
        <button type="button" className="botao-icone contato-fechar" aria-label="Fechar" onClick={aoFechar}><Icone nome="fechar"/></button>
      </header>
      <form className="form-contato" onSubmit={enviar}>
        <div className="form-contato-campos">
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
                {clientes.dados && filtrados.length === 0 && <li className="discreto">{todos.length ? "Nenhum cliente encontrado." : "Nenhum cliente na sua carteira. O Operador define a carteira."}</li>}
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
            <select value={responsavel} onChange={(e) => setF({ ...f, responsavel_id: e.target.value })}>
              {pessoas.map((p) => <option key={p.id} value={p.id}>{p.id === eu ? `${p.nome} (eu)` : p.nome}{p.cargos?.length ? ` · ${p.cargos.join(", ")}` : ""}</option>)}
            </select>
          </label>
          <p className="dica">Quem você escolher já pode responder ao cliente.</p>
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
        </div>
        <footer className="contato-rodape">
          <MensagemErro erro={erro}/>
          <div className="form-contato-acoes">
            <button type="button" className="botao-neutro" onClick={aoFechar}>Cancelar</button>
            <button type="submit" className="botao-principal" disabled={enviando || !f.cliente_id || !f.assunto_id || letras < 10}>{enviando ? "Criando…" : "Criar contato"}</button>
          </div>
        </footer>
      </form>
    </Gaveta>);
}
