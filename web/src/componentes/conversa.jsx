// Trâmites do chamado (estilo troca de e-mails) e a caixa "Escrever trâmite", usados pelo time e pelo cliente.
// A ordem e o filtro vêm de compartilhado/tramites.js; aqui só se desenha. Nota interna nunca aparece na
// visão do cliente. A equipe também vê o que veio por e-mail e a situação do envio de cada resposta (decisão 0028).
// Prévias aprovadas: docs/designs/previas/chamado-tramites.html e chamados-email-helum.html.
import { ArrowDownUp, Check, Clock, History, Lock, Mail, Paperclip, Send, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { anexosDaAbertura, contarTramites, iniciais, linhaDoTempo } from "../../../compartilhado/tramites.js";
import { useSuporte } from "../contexto";
import { dataHora, nomeNivel, PRIORIDADE_TEXTO, STATUS_TEXTO, STATUS_TEXTO_CLIENTE, tamanho } from "../util/formato";
import { Aviso, MensagemErro } from "./comuns";

const MAX_ANEXOS = 10;
const TEXTOS = { nivel: nomeNivel, status: STATUS_TEXTO, prioridade: PRIORIDADE_TEXTO };
const TEXTOS_CLIENTE = { status: STATUS_TEXTO_CLIENTE };

/** "Para" da caixa e dos trâmites da equipe: o cliente e a empresa. */
const paraCliente = (t) => (t.aberto_por ? `${t.aberto_por.nome} (${t.empresa_cliente.nome})` : t.empresa_cliente.nome);

/** Itens e contagem da linha do tempo (a aba mostra o número). */
export function itensDoChamado(ticket, { visaoCliente, nomeDe, rotuloCampo, ordem = "recente" }) {
    const itens = linhaDoTempo(ticket, { visaoCliente, ordem, nomeDe, rotuloCampo, textos: visaoCliente ? TEXTOS_CLIENTE : TEXTOS });
    return { itens, total: contarTramites(itens) };
}

function Quando({ iso }) {
    const { fuso } = useSuporte();
    return <time className="tramite-quando" dateTime={iso}>{dataHora(iso, fuso)}</time>;
}

function Evento({ item }) {
    return (<li className="tramite-evento">
      <History size={14} strokeWidth={1.5} aria-hidden="true"/>
      <span>{item.texto}</span>
      <Quando iso={item.quando}/>
    </li>);
}

/** Situação do e-mail que levou a resposta ao cliente (email_status da API; nulo = não foi por e-mail). */
const ENVIO = {
    pendente: { Icone: Clock, texto: "Enviando por e-mail · pendente" },
    enviado: { Icone: Check, texto: "Enviado por e-mail · entregue" },
    falhou: { Icone: TriangleAlert, texto: "Envio por e-mail · falhou" },
};

function SituacaoEnvio({ status, emails }) {
    const envio = ENVIO[status];
    if (!envio)
        return null;
    return (<>
      <span className={`tramite-envio envio-${status}`}><envio.Icone size={14} strokeWidth={1.5} aria-hidden="true"/>{envio.texto}</span>
      {status === "falhou" && (<p className="tramite-envio-ajuda">O e-mail não chegou{emails?.length ? <> em {emails.join(", ")}</> : " ao cliente"}. A resposta está salva no chamado; confira o endereço com o cliente por outro canal.</p>)}
    </>);
}

const ViaEmail = () => <span className="tramite-via"><Mail size={13} strokeWidth={1.5} aria-hidden="true"/>via e-mail</span>;

export function Tramites({ ticket, visaoCliente, nomeDe, rotuloCampo }) {
    const { api } = useSuporte();
    const [ordem, setOrdem] = useState("recente");
    const [erro, setErro] = useState(null);
    const { itens, total } = itensDoChamado(ticket, { visaoCliente, nomeDe, rotuloCampo, ordem });
    const anexosDa = (id) => ticket.anexos.filter((a) => a.mensagem_id === id);
    // Anexos da abertura: sem mensagem e enviados logo depois de abrir (compartilhado/tramites.js).
    const anexosAbertura = anexosDaAbertura(ticket);

    async function abrirAnexo(a) {
        try {
            const r = await api.get(`/anexos/${a.id}`);
            window.open(r.url, "_blank", "noopener");
        }
        catch (e) {
            setErro(e);
        }
    }
    const anexos = (lista) => lista.length > 0 && (<ul className="tramite-anexos">
        {lista.map((a) => (<li key={a.id}>
            <button type="button" className="anexo-chip" onClick={() => abrirAnexo(a)}>
              <Paperclip size={14} strokeWidth={1.5} aria-hidden="true"/>{a.nome_arquivo}<span className="discreto"> · {tamanho(a.tamanho_bytes)}</span>
            </button>
          </li>))}
      </ul>);

    return (<section className="tramites" aria-label="Trâmites">
      <div className="tramites-cab">
        <h2>Trâmites</h2>
        <span className="discreto">{total} {total === 1 ? "trâmite" : "trâmites"}, {ordem === "recente" ? "do mais recente" : "do mais antigo"}</span>
        <button type="button" className="botao-link tramites-ordem" onClick={() => setOrdem(ordem === "recente" ? "antigo" : "recente")}>
          <ArrowDownUp size={14} strokeWidth={1.5} aria-hidden="true"/>{ordem === "recente" ? "Mais antigo primeiro" : "Mais recente primeiro"}
        </button>
      </div>
      <MensagemErro erro={erro}/>
      <ol className="tramites-lista">
        {itens.map((i) => {
            if (i.tipo === "evento")
                return <Evento key={i.id} item={i}/>;
            const abertura = i.tipo === "abertura";
            // Só a equipe vê por onde veio: o e-mail que abriu o chamado ou a resposta do cliente por e-mail.
            const viaEmail = !visaoCliente && (abertura ? ticket.origem === "email" : i.autor.cliente && i.mensagem.origem === "email");
            return (<li key={i.id}>
              <article className={`tramite ${i.interna ? "tramite-interna" : ""} ${abertura ? "tramite-abertura" : ""}`}>
                <span className={`tramite-avatar ${i.autor.cliente ? "do-cliente" : "da-equipe"}`} aria-hidden="true">{iniciais(i.autor.nome)}</span>
                <div className="tramite-corpo">
                  <div className="tramite-linha1">
                    <strong className="tramite-nome">{i.autor.nome}</strong>
                    {abertura && <span className="discreto">abriu o chamado</span>}
                    {viaEmail && <ViaEmail />}
                    {i.interna && <span className="tramite-selo-nota"><Lock size={13} strokeWidth={1.5} aria-hidden="true"/>Nota interna</span>}
                    <Quando iso={i.quando}/>
                  </div>
                  {!abertura && !i.interna && (<p className="tramite-para">
                      Para: {i.para}
                    </p>)}
                  {abertura && (<dl className="tramite-campos">
                      {i.campos.map((c) => <div key={c.rotulo}><dt>{c.rotulo}</dt><dd>{c.valor}</dd></div>)}
                    </dl>)}
                  <p className="tramite-texto">{i.texto}</p>
                  {i.mascarado && <p className="tramite-dica">Um dado sensível foi ocultado por segurança.</p>}
                  {anexos(abertura ? anexosAbertura : anexosDa(i.id))}
                  {!visaoCliente && !abertura && !i.interna && <SituacaoEnvio status={i.mensagem.email_status} emails={ticket.emails_da_resposta}/>}
                </div>
              </article>
            </li>);
        })}
      </ol>
      {visaoCliente && ticket.mensagens.filter((m) => m.tipo === "publica").length === 0 && (<p className="discreto">Ainda não há respostas. Avisaremos você por e-mail e aqui na plataforma.</p>)}
    </section>);
}

export function EscreverTramite({ ticket, modoTime, aoEnviar }) {
    const { api } = useSuporte();
    // Sem o cargo Encarregado a API recusa a resposta ao cliente: a caixa oferece só a nota interna.
    const soNota = modoTime && ticket.pode_responder === false;
    const tipoInicial = soNota ? "nota_interna" : "publica";
    const [aberta, setAberta] = useState(false);
    const [focarFechada, setFocarFechada] = useState(false);
    const [tipo, setTipo] = useState(tipoInicial);
    const [texto, setTexto] = useState("");
    const [arquivos, setArquivos] = useState([]);
    const [aguardar, setAguardar] = useState(false);
    const [enviando, setEnviando] = useState(false);
    const [descartar, setDescartar] = useState(false);
    const [erro, setErro] = useState(null);
    const [aviso, setAviso] = useState(null);
    const entradaArquivo = useRef(null);
    const areaTexto = useRef(null);
    const botaoFechado = useRef(null);

    const nota = tipo === "nota_interna";
    const podeAguardar = modoTime && tipo === "publica" && ["novo", "em_atendimento"].includes(ticket.status);
    const emails = modoTime ? ticket.emails_da_resposta ?? [] : [];
    const temConteudo = !!texto.trim() || arquivos.length > 0;

    useEffect(() => { if (aberta) areaTexto.current?.focus(); }, [aberta]);
    // Ao fechar, o foco volta para o botão que abriu a caixa (e não para o começo da página).
    useEffect(() => {
        if (!aberta && focarFechada) {
            botaoFechado.current?.focus();
            setFocarFechada(false);
        }
    }, [aberta, focarFechada]);

    function fechar() {
        setAberta(false);
        setFocarFechada(true);
        setDescartar(false);
        setTexto("");
        setArquivos([]);
        setAguardar(false);
        setTipo(tipoInicial);
        setErro(null);
    }
    function cancelar() {
        if (temConteudo)
            setDescartar(true);
        else
            fechar();
    }

    async function enviar(e) {
        e.preventDefault();
        if (!texto.trim())
            return;
        setEnviando(true);
        setErro(null);
        setAviso(null);
        try {
            let anexoIds = [];
            if (arquivos.length) {
                const form = new FormData();
                arquivos.forEach((a) => form.append("arquivo", a));
                const r = await api.post(`/tickets/${ticket.id}/anexos`, form);
                anexoIds = r.dados.map((a) => a.id);
            }
            const r = await api.post(`/tickets/${ticket.id}/mensagens`, {
                corpo: texto, tipo, anexo_ids: anexoIds, ...(podeAguardar && aguardar ? { aguardar_cliente: true } : {}),
            });
            fechar();
            setAviso(r.aviso ?? null);
            aoEnviar();
        }
        catch (e) {
            setErro(e);
        }
        finally {
            setEnviando(false);
        }
    }

    if (!aberta) {
        return (<div className="escrever-tramite-espaco">
          <button ref={botaoFechado} type="button" className="escrever-tramite fechada" onClick={() => setAberta(true)}>
            {soNota ? <Lock size={16} strokeWidth={1.5} aria-hidden="true"/> : <Mail size={16} strokeWidth={1.5} aria-hidden="true"/>}
            {soNota ? "Escrever nota interna" : modoTime ? "Escrever trâmite ao cliente ou nota interna" : "Escrever um trâmite para a equipe"}
          </button>
          <Aviso texto={aviso} tipo="atencao"/>
        </div>);
    }

    return (<form className={`escrever-tramite aberta ${nota ? "modo-nota" : ""}`} onSubmit={enviar} aria-label="Escrever trâmite"
        onKeyDown={(e) => {
            // O Esc não sobe para quem embute a tela (o <MenuSuporte> fecha no Esc): com texto, pede confirmação.
            if (e.key !== "Escape")
                return;
            e.stopPropagation();
            if (temConteudo)
                setDescartar(true);
            else
                fechar();
        }}>
      {modoTime && !soNota && (<div className="escrever-tipos" role="radiogroup" aria-label="Tipo de trâmite">
          <button type="button" role="radio" aria-checked={!nota} className={!nota ? "ativo" : ""} onClick={() => setTipo("publica")}>Resposta ao cliente</button>
          <button type="button" role="radio" aria-checked={nota} className={nota ? "ativo" : ""} onClick={() => setTipo("nota_interna")}>
            <Lock size={13} strokeWidth={1.5} aria-hidden="true"/>Nota interna
          </button>
        </div>)}
      {nota
        ? <p className="escrever-aviso-nota"><Lock size={14} strokeWidth={1.5} aria-hidden="true"/>Visível só para o time. O cliente nunca vê.{soNota && " Só quem tem o cargo Encarregado responde ao cliente."}</p>
        : <p className="tramite-para">Para: {modoTime ? paraCliente(ticket) : "Equipe"}</p>}
      {!nota && emails.length > 0 && (<p className="escrever-aviso-email" role="note"><Mail size={16} strokeWidth={1.5} aria-hidden="true"/>
          <span>Esta resposta será enviada por e-mail para <strong>{emails.join(", ")}</strong></span></p>)}
      <label className="escrever-campo">
        <span className="rotulo-oculto">{nota ? "Nota interna" : "Trâmite"}</span>
        <textarea ref={areaTexto} value={texto} onChange={(e) => setTexto(e.target.value)} rows={5} maxLength={20000}
            placeholder={nota ? "Escreva uma nota para o time" : "Escreva o trâmite. Não envie senhas ou chaves por aqui."}/>
      </label>
      {arquivos.length > 0 && (<ul className="tramite-anexos">
          {arquivos.map((a, i) => (<li key={`${a.name}-${i}`} className="anexo-chip">
              <Paperclip size={14} strokeWidth={1.5} aria-hidden="true"/>{a.name}<span className="discreto"> · {tamanho(a.size)}</span>
              <button type="button" className="botao-link" onClick={() => setArquivos(arquivos.filter((_, j) => j !== i))}>remover</button>
            </li>))}
        </ul>)}

      {descartar ? (<div className="escrever-rodape" role="alertdialog" aria-label="Descartar o texto?">
          <span>Descartar o que você escreveu?</span>
          <div className="escrever-acoes">
            <button type="button" className="botao-secundario" onClick={() => { setDescartar(false); areaTexto.current?.focus(); }}>Continuar escrevendo</button>
            <button type="button" className="botao-perigo" onClick={fechar}>Descartar</button>
          </div>
        </div>) : (<div className="escrever-rodape">
          <input ref={entradaArquivo} type="file" multiple hidden onChange={(e) => setArquivos([...arquivos, ...Array.from(e.target.files ?? [])].slice(0, MAX_ANEXOS))}/>
          <button type="button" className="botao-link" onClick={() => entradaArquivo.current?.click()}>
            <Paperclip size={16} strokeWidth={1.5} aria-hidden="true"/> Anexar
          </button>
          {podeAguardar && (<label className="campo-check">
              <input type="checkbox" checked={aguardar} onChange={(e) => setAguardar(e.target.checked)}/>
              Aguardar resposta do cliente
            </label>)}
          <div className="escrever-acoes">
            <button type="button" className="botao-secundario" onClick={cancelar}>Cancelar</button>
            <button type="submit" className="botao-principal" disabled={enviando || !texto.trim()}>
              <Send size={16} strokeWidth={1.5} aria-hidden="true"/>{enviando ? "Enviando…" : nota ? "Salvar nota" : "Enviar"}
            </button>
          </div>
        </div>)}
      <MensagemErro erro={erro}/>
    </form>);
}
