// Área do cliente final › Contatos: conversas do dia a dia com o time (o chamado é documento; o contato é conversa).
// Novo contato: assunto (lista do Operador), briefing só se o assunto pedir, e o chat abre na espera.
// Só na demonstração por enquanto: sem back-end, um cliente de verdade acharia que falou com alguém.
import { useRef, useState } from "react";
import { Paperclip, X } from "lucide-react";
import { Cabecalho, Carregando, MensagemErro } from "../../componentes/comuns";
import { useCarregar, useSuporte } from "../../contexto";
import { ContatoConversa, EtiquetaSituacao, Gaveta } from "../../sistema/ContatoConversa";
import { Icone } from "../../sistema/icones";
import { dataHora, relativo } from "../../util/formato";

const MINIMO = 10;
const EM_BRANCO = { assunto_id: "", briefing: "", arquivo: null };

export function ContatosCliente() {
    const { api, me, fuso } = useSuporte();
    const [novo, setNovo] = useState(false);
    const [rascunho, setRascunho] = useState(EM_BRANCO);
    const [aberto, setAberto] = useState(null);
    const lista = useCarregar(() => api.get("/contatos?situacao=todos&ordenar=-ultimo_tramite_em"), [api]);
    const contatos = lista.dados?.dados ?? [];
    const botaoNovo = <button type="button" className="botao-principal" onClick={() => setNovo(true)}><Icone nome="mais"/> Novo contato</button>;

    return (<div className="tela tela-larga contatos">
      <Cabecalho titulo={<span tabIndex={-1}>Contatos</span>}>{contatos.length > 0 && botaoNovo}</Cabecalho>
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
                  onClick={() => setAberto(c.id)} onKeyDown={(e) => e.key === "Enter" && setAberto(c.id)}>
                  <td className="col-assunto"><span className="celula-titulo">{c.assunto.nome}</span>{c.mensagem && <small className="trecho-linha">{c.mensagem}</small>}</td>
                  <td className="col-data">{dataHora(c.criado_em, fuso)}</td>
                  <td className="col-data col-ultimo" title={dataHora(c.ultimo_tramite_em, fuso)}>{relativo(c.ultimo_tramite_em)}</td>
                  <td className="col-situacao"><EtiquetaSituacao s={c.status} cliente/></td>
                </tr>))}
            </tbody>
          </table>
        </div>)}

      {novo && (<NovoContatoCliente api={api} f={rascunho} setF={setRascunho} aoFechar={() => setNovo(false)}
          aoCriar={(c) => { setRascunho(EM_BRANCO); setNovo(false); lista.recarregar(); setAberto(c.id); }}/>)}
      {aberto && (<ContatoConversa key={aberto} cliente api={api} id={aberto} eu={me.usuario.id} aoFechar={() => setAberto(null)} aoMudar={lista.recarregar}
          aoNovo={() => { setAberto(null); setNovo(true); }}/>)}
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
    const entrada = useRef(null);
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
            if (f.arquivo)
                corpo.append("arquivo", f.arquivo);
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
              <input ref={entrada} type="file" hidden onChange={(e) => { setF({ ...f, arquivo: e.target.files?.[0] ?? null }); e.target.value = ""; }}/>
              {f.arquivo
                ? (<p className="contato-arquivo"><Paperclip size={16} strokeWidth={1.5} aria-hidden="true"/> <span>{f.arquivo.name}</span>
                    <button type="button" className="botao-icone" aria-label={`Tirar ${f.arquivo.name}`} onClick={() => setF({ ...f, arquivo: null })}><X size={16} strokeWidth={1.5} aria-hidden="true"/></button></p>)
                : <button type="button" className="botao-neutro" onClick={() => entrada.current.click()}><Paperclip size={16} strokeWidth={1.5} aria-hidden="true"/> Anexar arquivo (opcional)</button>}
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
