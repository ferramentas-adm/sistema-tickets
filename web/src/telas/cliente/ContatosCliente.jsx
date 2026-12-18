// Área do cliente final › Contatos: conversas do dia a dia com o time (o chamado é documento; o contato é conversa).
// Novo contato: assunto (lista do Operador), briefing só se o assunto pedir, e o chat abre na espera.
import { useEffect, useRef, useState } from "react";
import { Paperclip } from "lucide-react";
import { EXTENSOES_CONTATO, MAX_ANEXOS_CONTATO, recusaDoAnexo } from "../../../../compartilhado/anexosContato.js";
import { Cabecalho, Carregando, MensagemErro } from "../../componentes/comuns";
import { Paginas } from "../../componentes/Paginas";
import { useCarregar, useSuporte } from "../../contexto";
import { usePolling } from "../../sistema/Chat";
import { ArquivoEscolhido } from "../../sistema/ContatoAnexos";
import { ContatoConversa, EtiquetaSituacao, Gaveta } from "../../sistema/ContatoConversa";
import { Icone } from "../../sistema/icones";
import { dataHora, relativo } from "../../util/formato";

const MINIMO = 10;
const POR_PAGINA = 50;
const ATUALIZAR_MS = 20_000;
const EM_BRANCO = { assunto_id: "", briefing: "", arquivos: [] };

export function ContatosCliente() {
    const { api, me, fuso, tela, ir, voltar } = useSuporte();
    const [novo, setNovo] = useState(false);
    const [rascunho, setRascunho] = useState(EM_BRANCO);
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
    const [pagina, setPagina] = useState(1);
    const lista = useCarregar(() => api.get(`/contatos?situacao=todos&ordenar=-ultimo_tramite_em&pagina=${pagina}&por_pagina=${POR_PAGINA}`), [api, pagina]);
    usePolling(() => { if (!document.hidden && !aberto)
        lista.recarregar(); }, ATUALIZAR_MS, [aberto]);
    const contatos = lista.dados?.dados ?? [];
    const botaoNovo = <button type="button" className="botao-principal" onClick={() => setNovo(true)}><Icone nome="mais"/> Novo contato</button>;

    if (aberto)
        return (<ContatoConversa key={aberto} cliente api={api} id={aberto} eu={me.usuario.id} aoVoltar={voltar} aoMudar={lista.recarregar}
          aoNovo={() => { voltar(); setNovo(true); }}/>);

    return (<div className="tela tela-larga contatos">
      <Cabecalho titulo={<span ref={titulo} tabIndex={-1}>Contatos</span>}>{contatos.length > 0 && botaoNovo}</Cabecalho>
      <p className="discreto contatos-intro">Converse com o nosso time sobre o dia a dia da operação. Para um problema ou pedido com prazo, abra um chamado.</p>
      <MensagemErro erro={lista.erro} aoTentar={lista.recarregar}/>
      {lista.carregando && !lista.dados && <EsqueletoLinhas />}
      {lista.dados && contatos.length === 0 && (<div className="estado-vazio">
          <Icone nome="contatos" tamanho={32}/>
          <p>Você ainda não tem contatos. Escolha um assunto e comece a conversa.</p>
          {botaoNovo}
        </div>)}
      {contatos.length > 0 && (<div className="tabela-rolagem">
          <table className="tabela tabela-lista tabela-contatos tabela-contatos-cliente">
            <thead><tr><th scope="col">Assunto</th><th scope="col">Data do contato</th><th scope="col">Último contato</th><th scope="col">Situação</th></tr></thead>
            <tbody>
              {contatos.map((c) => (<tr key={c.id} tabIndex={0} className={c.status === "aguardando_cliente" ? "linha-pendente" : undefined}
                  onClick={() => abrir(c.id)} onKeyDown={(e) => e.key === "Enter" && abrir(c.id)}>
                  <td className="col-assunto"><span className="celula-titulo">{c.assunto.nome}</span>{c.mensagem && <small className="trecho-linha">{c.mensagem}</small>}</td>
                  <td className="col-data">{dataHora(c.criado_em, fuso)}</td>
                  <td className="col-data col-ultimo" title={dataHora(c.ultimo_tramite_em, fuso)}>{relativo(c.ultimo_tramite_em)}</td>
                  <td className="col-situacao"><EtiquetaSituacao s={c.status} cliente/></td>
                </tr>))}
            </tbody>
          </table>
        </div>)}
      <Paginas pagina={pagina} porPagina={POR_PAGINA} total={lista.dados?.total ?? 0} aoMudar={setPagina}/>

      {novo && (<NovoContatoCliente api={api} f={rascunho} setF={setRascunho} aoFechar={() => setNovo(false)}
          aoCriar={(c) => { setRascunho(EM_BRANCO); setNovo(false); lista.recarregar(); abrir(c.id); }}/>)}
    </div>);
}

/** Linhas cinza enquanto a lista carrega pela primeira vez. */
export function EsqueletoLinhas() {
    return <div className="esqueleto-linhas" role="status" aria-label="Carregando os contatos"><span/><span/><span/><span/></div>;
}

function NovoContatoCliente({ api, f, setF, aoFechar, aoCriar }) {
    const assuntos = useCarregar(() => api.get("/contatos/assuntos"), [api]);
    const [erro, setErro] = useState(null);
    const [enviando, setEnviando] = useState(false);
    const [recusa, setRecusa] = useState(null);
    const entrada = useRef(null);
    /** Guarda os que podem e diz por que os outros ficaram de fora. */
    function escolher(lista) {
        const motivos = lista.map((a) => recusaDoAnexo(a)?.mensagem).filter(Boolean);
        const bons = lista.filter((a) => !recusaDoAnexo(a)), cabem = MAX_ANEXOS_CONTATO - f.arquivos.length;
        if (bons.length > cabem)
            motivos.push(`Cada mensagem leva até ${MAX_ANEXOS_CONTATO} arquivos.`);
        setRecusa(motivos.length ? motivos.join(" ") : null);
        setF({ ...f, arquivos: [...f.arquivos, ...bons.slice(0, cabem)] });
    }
    const assunto = assuntos.dados?.dados.find((a) => a.id === f.assunto_id);
    const letras = f.briefing.trim().length;
    const falta = !assunto || (assunto.pede_briefing && letras < MINIMO);

    async function enviar(e) {
        e.preventDefault();
        setErro(null);
        setEnviando(true);
        const corpo = new FormData();
        corpo.append("assunto_id", f.assunto_id);
        if (assunto.pede_briefing) {
            corpo.append("briefing", f.briefing);
            for (const a of f.arquivos)
                corpo.append("arquivo", a);
        }
        try {
            aoCriar(await api.post("/contatos", corpo));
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
          <MensagemErro erro={assuntos.erro} aoTentar={assuntos.recarregar}/>
          {!assuntos.dados && assuntos.carregando && <Carregando />}
          {assuntos.dados && (<fieldset className="contato-assuntos">
              <legend>Sobre o que você quer falar?</legend>
              {assuntos.dados.dados.map((a) => (<label key={a.id}>
                  <input type="radio" name="assunto" value={a.id} checked={f.assunto_id === a.id} onChange={() => setF({ ...f, assunto_id: a.id })}/> {a.nome}
                </label>))}
            </fieldset>)}
          {assunto?.pede_briefing && (<div className="contato-briefing">
              <label className="campo"><span>Conte o que você precisa</span>
                <textarea required minLength={MINIMO} maxLength={5000} rows={6} value={f.briefing} aria-describedby="briefing-dica" onChange={(e) => setF({ ...f, briefing: e.target.value })}
                  placeholder="O que está acontecendo e o que você espera do nosso time."/>
              </label>
              <p className="dica" id="briefing-dica">{letras < MINIMO ? `Mínimo de ${MINIMO} caracteres (${letras}/${MINIMO}).` : "Não envie senhas ou chaves por aqui."}</p>
              <input ref={entrada} type="file" multiple hidden accept={EXTENSOES_CONTATO.map((x) => `.${x}`).join(",")} onChange={(e) => { escolher([...e.target.files]); e.target.value = ""; }}/>
              {recusa && <p className="contato-recusa" role="alert">{recusa}</p>}
              {f.arquivos.length > 0 && (<div className="contato-arquivos">
                  {f.arquivos.map((a, i) => <ArquivoEscolhido key={`${a.name}-${i}`} arquivo={a} aoTirar={() => setF({ ...f, arquivos: f.arquivos.filter((_, k) => k !== i) })}/>)}
                </div>)}
              {f.arquivos.length < MAX_ANEXOS_CONTATO && <button type="button" className="botao-neutro" onClick={() => entrada.current.click()}><Paperclip size={16} strokeWidth={1.5} aria-hidden="true"/> {f.arquivos.length ? "Anexar mais" : "Anexar arquivos (opcional)"}</button>}
            </div>)}
        </div>
        <footer className="contato-rodape">
          <MensagemErro erro={erro}/>
          <div className="form-contato-acoes">
            <button type="button" className="botao-neutro" onClick={aoFechar}>Cancelar</button>
            <button type="submit" className="botao-principal" disabled={falta || enviando}>{enviando ? "Abrindo…" : "Iniciar chat"}</button>
          </div>
        </footer>
      </form>
    </Gaveta>);
}
