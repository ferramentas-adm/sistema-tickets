// Conversa de um contato: gaveta lateral com balões, como um chat (o chamado é documento; o contato é conversa).
// Topo e caixa de resposta fixos, mensagens agrupadas por pessoa e por dia, envio otimista e rascunho guardado.
// O time e o cliente usam a mesma tela: `cliente` troca os textos, põe as mensagens dele à direita e mostra a
// espera enquanto ninguém do time respondeu.
import { ArrowDown, ArrowRightLeft, Bell, Check, Circle, CircleCheck, Clock3, EllipsisVertical, Mail, Paperclip, Pause, Reply, RotateCcw, TriangleAlert, UserRound } from "lucide-react";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AVISO_SEGREDO, mascararSegredos } from "../../../compartilhado/mascarar.js";
import { MensagemErro } from "../componentes/comuns";
import { MenuPopover } from "../componentes/MenuPopover";
import { useSuporte } from "../contexto";
import { diaCurto, horaCurta, rotuloDia } from "../util/formato";
import { usePolling } from "./Chat";
import { Icone } from "./icones";

const POLL_MS = 10_000;
const GRUPO_MS = 5 * 60_000;
const MAX_LINHAS = 6;
const FOCAVEIS = "a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)";
const EVENTO_ICONE = { transferiu: ArrowRightLeft, resolvido: CircleCheck, reaberto: RotateCcw };
const PRIORIDADE_TEXTO = { urgente: "Urgente", alta: "Alta", normal: "Normal", baixa: "Baixa" };
// Situação: o texto para o time e o texto para o cliente.
const SITUACAO = {
    novo: ["Novo", "Aguardando atendente", Circle],
    aguardando_time: ["Aguardando nós", "Aguardando atendente", Reply],
    aguardando_cliente: ["Aguardando cliente", "Aguardando você", Pause],
    resolvido: ["Resolvido", "Resolvido", Check],
};
/** Texto escrito e ainda não enviado, por pessoa e contato: fechar a gaveta não perde nada. */
const RASCUNHOS = new Map();
let seqPendente = 0;

export const iniciais = (nome) => nome.split(" ").map((p) => p[0]).slice(0, 2).join("");

export function EtiquetaPrioridade({ p }) {
    return (<span className={`etiqueta etiqueta-prio-${p}`}>
      {(p === "urgente" || p === "alta") && <TriangleAlert size={12} strokeWidth={2} aria-hidden="true"/>} {PRIORIDADE_TEXTO[p]}
    </span>);
}

/** Situação com ícone e texto. Para o cliente, o que pede ação dele é "Aguardando você". */
export function EtiquetaSituacao({ s, cliente = false }) {
    const [time, doCliente, Simbolo] = SITUACAO[s];
    const cor = !cliente ? s : { novo: "aguardando_cliente", aguardando_time: "aguardando_cliente", aguardando_cliente: "aguardando_time" }[s] ?? s;
    return <span className={`etiqueta contato-${cor}`}><Simbolo size={12} strokeWidth={2} aria-hidden="true"/> {cliente ? doCliente : time}</span>;
}

/** Painel lateral. Fecha no Esc, no X e no clique no fundo; o foco fica preso dentro e volta para onde estava. */
export function Gaveta({ rotulo, idTitulo, className = "", aoFechar, children }) {
    const painel = useRef(null);
    const fechar = useRef(aoFechar);
    fechar.current = aoFechar;
    useEffect(() => {
        const antes = document.activeElement;
        if (!painel.current.contains(antes))
            painel.current.focus();
        const tecla = (e) => {
            // Com um menu aberto, o Esc fecha só o menu.
            if (e.key === "Escape" && !document.querySelector(".menu-popover:popover-open"))
                fechar.current();
            if (e.key !== "Tab")
                return;
            const itens = [...painel.current.querySelectorAll(FOCAVEIS)].filter((x) => x.offsetParent !== null);
            const primeiro = itens[0], ultimo = itens.at(-1), atual = document.activeElement;
            if (!painel.current.contains(atual) || (e.shiftKey ? atual === primeiro || atual === painel.current : atual === ultimo)) {
                e.preventDefault();
                (e.shiftKey ? ultimo : primeiro)?.focus();
            }
        };
        window.addEventListener("keydown", tecla);
        return () => {
            window.removeEventListener("keydown", tecla);
            // A linha pode ter saído da lista (contato resolvido, por exemplo): o foco vai para o título da tela.
            (antes?.isConnected && antes !== document.body ? antes : document.querySelector(".contatos h1 [tabindex]"))?.focus?.();
        };
    }, []);
    return (<>
      <div className="gaveta-sombra" onClick={aoFechar}/>
      <aside ref={painel} tabIndex={-1} className={`gaveta gaveta-contato ${className}`} role="dialog" aria-modal="true" aria-label={rotulo} aria-labelledby={idTitulo}>
        {children}
      </aside>
    </>);
}

/** Lista da equipe para designar. `aoEscolher` recebe o id, ou null para deixar sem responsável. */
export function Designar({ contato, equipe, eu, className, disabled, aoEscolher }) {
    const atual = contato.responsavel?.id ?? null;
    return (<MenuPopover className={className} disabled={disabled} rotulo={`Designar responsável pelo contato #${contato.numero}`} gatilho="Designar">
      {(fechar) => (<>
          {equipe.map((p) => (<button key={p.id} type="button" role="menuitemradio" aria-checked={p.id === atual} onClick={() => { fechar(); aoEscolher(p.id); }}>
              <span className="avatar mini" aria-hidden="true">{iniciais(p.nome)}</span> {p.id === eu ? `${p.nome} (eu)` : p.nome}
            </button>))}
          {atual && <button type="button" role="menuitem" className="menu-popover-fim" onClick={() => { fechar(); aoEscolher(null); }}>Deixar sem responsável</button>}
        </>)}
    </MenuPopover>);
}

/** Junta dia, autor e intervalo: cada mensagem diz se abre o dia, se começa um grupo e se termina um grupo. */
function agrupar(tramites, fuso) {
    const junta = (a, b) => a && b && a.tipo !== "sistema" && b.tipo !== "sistema" && a.lado === b.lado && a.autor_nome === b.autor_nome
        && Date.parse(b.criado_em) - Date.parse(a.criado_em) < GRUPO_MS && rotuloDia(a.criado_em, fuso) === rotuloDia(b.criado_em, fuso);
    return tramites.map((m, i) => {
        const dia = rotuloDia(m.criado_em, fuso);
        return { ...m, novoDia: i === 0 || dia !== rotuloDia(tramites[i - 1].criado_em, fuso) ? dia : null,
            primeira: !junta(tramites[i - 1], m), ultima: !junta(m, tramites[i + 1]) };
    });
}

function Mensagem({ m, fuso, cliente, aoAbrirAnexo }) {
    if (m.tipo === "sistema") {
        const Simbolo = EVENTO_ICONE[m.evento] ?? UserRound;
        return <p className="bolha-sistema"><Simbolo size={14} strokeWidth={1.5} aria-hidden="true"/> <span>{m.corpo}</span> <time dateTime={m.criado_em}>{horaCurta(m.criado_em, fuso)}</time></p>;
    }
    const minha = (m.lado === "time") !== cliente;
    return (<div className={`fala ${minha ? "fala-minha" : ""} ${m.primeira ? "" : "fala-junta"}`}>
      {!minha && (m.ultima ? <span className="avatar mini" aria-hidden="true">{iniciais(m.autor_nome)}</span> : <span className="avatar-vazio"/>)}
      <div className={`bolha ${minha ? "minha" : "outra"} ${m.ultima ? "bolha-ultima" : ""}`}>
        {m.primeira && <span className="bolha-autor">{m.autor_nome}</span>}
        <p>{m.corpo}</p>
        {m.anexos?.map((a) => (<button key={a.id} type="button" className="botao-link bolha-anexo" onClick={() => aoAbrirAnexo(a)}><Paperclip size={14} strokeWidth={1.5} aria-hidden="true"/> {a.nome_arquivo}</button>))}
        <span className="bolha-pe">
          {!cliente && m.avisado_email && <span title="Avisado por e-mail"><Mail size={12} strokeWidth={1.5} aria-hidden="true"/><span className="rotulo-oculto">Avisado por e-mail</span></span>}
          <time dateTime={m.criado_em}>{horaCurta(m.criado_em, fuso)}</time>
        </span>
      </div>
      {minha && (m.ultima ? <span className="avatar mini" aria-hidden="true">{iniciais(m.autor_nome)}</span> : <span className="avatar-vazio"/>)}
    </div>);
}

/** Mensagem que ainda não chegou: "enviando…" ou a falha com "Tentar de novo". */
function Pendente({ p, aoTentar }) {
    return (<div className="fala fala-minha fala-pendente">
      <div className="bolha minha bolha-ultima">
        <p>{p.corpo}</p>
        <span className="bolha-pe" role={p.falhou ? "alert" : undefined}>
          {p.falhou ? <><TriangleAlert size={12} strokeWidth={1.5} aria-hidden="true"/> Não enviado{p.motivo ? `: ${p.motivo}` : "."} <button type="button" className="botao-link" onClick={aoTentar}>Tentar de novo</button></> : "enviando…"}
        </span>
      </div>
      <span className="avatar-vazio"/>
    </div>);
}

/** O cliente abriu o contato e ninguém do time respondeu ainda. */
function Espera() {
    return (<div className="contato-espera" role="status">
      <Bell size={20} strokeWidth={1.5} aria-hidden="true"/>
      <p>O atendente já foi notificado sobre esse contato. Aguarde, a conversa começa aqui. Você também recebe um aviso por e-mail quando ele responder.</p>
    </div>);
}

function Caixa({ texto, setTexto, prazo, cliente, aoEnviar }) {
    const campo = useRef(null);
    // Cresce com o texto até 6 linhas; depois rola por dentro.
    useLayoutEffect(() => {
        const el = campo.current, css = getComputedStyle(el);
        el.style.height = "auto";
        const borda = el.offsetHeight - el.clientHeight;
        const maximo = parseFloat(css.lineHeight) * MAX_LINHAS + parseFloat(css.paddingTop) + parseFloat(css.paddingBottom);
        el.style.height = `${Math.min(el.scrollHeight, maximo) + borda}px`;
    }, [texto]);
    useEffect(() => { campo.current.focus(); }, []);
    const vazio = !texto.trim();
    const enviar = (resolver) => { if (!vazio) {
        aoEnviar(resolver);
        campo.current.focus();
    } };
    return (<form className="contato-caixa" onSubmit={(e) => { e.preventDefault(); enviar(false); }}>
      {prazo && <p className="contato-prazo"><Clock3 size={14} strokeWidth={1.5} aria-hidden="true"/> {prazo}</p>}
      <div className="contato-escrever">
        <textarea ref={campo} rows={1} maxLength={5000} value={texto} placeholder="Escreva uma mensagem" aria-label={cliente ? "Mensagem para o atendente" : "Mensagem para o cliente"} aria-describedby="contato-tecla"
          onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                enviar(false);
            }
        }}/>
        {!cliente && <MenuPopover className="botao-icone contato-mais" rotulo="Mais opções de envio" gatilho={<EllipsisVertical size={18} strokeWidth={1.5} aria-hidden="true"/>}>
          {(fechar) => <button type="button" role="menuitem" disabled={vazio} onClick={() => { fechar(); enviar(true); }}><CircleCheck size={16} strokeWidth={1.5} aria-hidden="true"/> Enviar e resolver</button>}
        </MenuPopover>}
        <button type="submit" className="botao-principal contato-enviar" aria-label="Enviar" title="Enviar" disabled={vazio}><Icone nome="enviar"/></button>
      </div>
      {mascararSegredos(texto).mascarado
            ? <p className="contato-segredo" role="status"><TriangleAlert size={14} strokeWidth={1.5} aria-hidden="true"/> {AVISO_SEGREDO} O trecho será ocultado.</p>
            : <p className="dica" id="contato-tecla">Enter envia. Shift + Enter quebra a linha.</p>}
    </form>);
}

/** `equipe` é só do time (Designar); `aoNovo`, só do cliente (abrir outro contato depois de resolvido). */
export function ContatoConversa({ api, id, equipe, eu, cliente = false, aoFechar, aoMudar, aoNovo }) {
    const { me, fuso } = useSuporte();
    const [d, setD] = useState(null);
    const [erro, setErro] = useState(null);
    const [erroAcao, setErroAcao] = useState(null);
    const [ocupado, setOcupado] = useState(false);
    const guardado = `${eu}:${id}`;
    const [rascunho, setRascunho] = useState(() => RASCUNHOS.get(guardado) ?? { texto: "", pendentes: [] });
    const [novas, setNovas] = useState(false);
    const corpo = useRef(null);
    const noFim = useRef(true);
    const totalAntes = useRef(0);
    const pedido = useRef(0);
    const vivo = useRef(true);
    useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

    const mudarRascunho = (fn) => {
        RASCUNHOS.set(guardado, fn(RASCUNHOS.get(guardado) ?? { texto: "", pendentes: [] }));
        if (vivo.current)
            setRascunho(RASCUNHOS.get(guardado));
    };
    const mudarPendente = (chave, novo) => mudarRascunho((r) => ({ ...r, pendentes: r.pendentes.flatMap((p) => (p.chave !== chave ? [p] : novo ? [{ ...p, ...novo }] : [])) }));

    async function carregar() {
        const n = ++pedido.current;
        try {
            const r = await api.get(`/contatos/${id}`);
            if (!vivo.current || n !== pedido.current)
                return; // resposta atrasada: já há uma consulta mais nova
            setD(r);
            setErro(null);
        }
        catch (e) {
            if (vivo.current && n === pedido.current)
                setErro(e);
        }
    }
    usePolling(() => { if (!document.hidden)
        carregar(); }, POLL_MS, [api, id]);

    const c = d?.contato;
    const total = (d?.tramites.length ?? 0) + rascunho.pendentes.length;
    useLayoutEffect(() => {
        const el = corpo.current;
        if (el && noFim.current)
            el.scrollTop = el.scrollHeight;
        else if (total > totalAntes.current)
            setNovas(true);
        totalAntes.current = total;
    }, [total]);
    const aoRolar = (e) => {
        noFim.current = e.target.scrollHeight - e.target.scrollTop - e.target.clientHeight < 80;
        if (noFim.current)
            setNovas(false);
    };
    function irParaOFim() {
        const calmo = matchMedia("(prefers-reduced-motion: reduce)").matches;
        corpo.current.scrollTo({ top: corpo.current.scrollHeight, behavior: calmo ? "auto" : "smooth" });
        setNovas(false);
    }

    async function entregar(p) {
        mudarPendente(p.chave, { falhou: false, motivo: null });
        try {
            await api.post(`/contatos/${id}/tramites`, { corpo: p.corpo, resolver: p.resolver });
            if (vivo.current)
                await carregar();
            mudarPendente(p.chave, null);
            aoMudar();
        }
        catch (e) {
            mudarPendente(p.chave, { falhou: true, motivo: e.status ? e.message : null });
        }
    }
    function enviar(resolver) {
        const p = { chave: ++seqPendente, corpo: rascunho.texto.trim(), resolver };
        noFim.current = true;
        mudarRascunho((r) => ({ texto: "", pendentes: [...r.pendentes, p] }));
        entregar(p);
    }
    async function agir(fn) {
        setErroAcao(null);
        setOcupado(true);
        try {
            await fn();
            noFim.current = true;
            await carregar();
            aoMudar();
        }
        catch (e) {
            setErroAcao(e);
        }
        finally {
            if (vivo.current)
                setOcupado(false);
        }
    }
    async function abrirAnexo(a) {
        setErroAcao(null);
        try {
            window.open((await api.get(`/contatos/${id}/anexos/${a.id}`)).url, "_blank", "noopener");
        }
        catch (e) {
            setErroAcao(e);
        }
    }
    const reabrir = () => agir(() => api.post(`/contatos/${id}/reabrir`));
    const resolvido = c?.status === "resolvido";

    return (<Gaveta idTitulo="contato-titulo" className="gaveta-conversa" aoFechar={aoFechar}>
      <header className="contato-topo">
        {c && !cliente && <span className="avatar" aria-hidden="true">{iniciais(c.cliente.nome)}</span>}
        <div className="contato-topo-texto">
          <h2 id="contato-titulo" title={c?.assunto.nome}>{c?.assunto.nome ?? "Contato"}</h2>
          {c && (cliente
            ? <p>#{c.numero} · {c.responsavel ? `Atendente: ${c.responsavel.nome}` : "Aguardando atendente"} · Aberto em {diaCurto(c.criado_em, fuso)}</p>
            : <p>#{c.numero} · {c.cliente.nome}{c.cliente.empresa ? ` · ${c.cliente.empresa}` : ""} · {c.responsavel ? `Responsável: ${c.responsavel.nome}` : <span className="sem-responsavel">Sem responsável</span>} · Aberto em {diaCurto(c.criado_em, fuso)}</p>)}
        </div>
        {!cliente && <div className="contato-topo-acoes">
          {c?.pode_designar && !resolvido && <Designar contato={c} equipe={equipe} eu={eu} className="botao-neutro" disabled={ocupado} aoEscolher={(uid) => agir(() => api.patch(`/contatos/${id}`, { responsavel_id: uid }))}/>}
          {c?.pode_responder && !resolvido && <button type="button" className="botao-principal" disabled={ocupado} onClick={() => agir(() => api.post(`/contatos/${id}/resolver`))}>Resolver</button>}
          {c?.pode_responder && resolvido && <button type="button" className="botao-neutro" disabled={ocupado} onClick={reabrir}><RotateCcw size={16} strokeWidth={1.5} aria-hidden="true"/> Reabrir</button>}
        </div>}
        <button type="button" className="botao-icone contato-fechar" aria-label="Fechar" onClick={aoFechar}><Icone nome="fechar"/></button>
      </header>

      <div className="contato-meio">
        <div ref={corpo} className="bolhas" onScroll={aoRolar} aria-live="polite" aria-relevant="additions" tabIndex={0} role="log" aria-label="Mensagens">
          {!c && !erro && (<div className="contato-esqueleto" role="status" aria-label="Carregando a conversa"><span/><span/><span/></div>)}
          <MensagemErro erro={erro} aoTentar={carregar}/>
          {d && agrupar(d.tramites, fuso).map((m) => (<Fragment key={m.id}>
              {m.novoDia && <p className="contato-dia"><span>{m.novoDia}</span></p>}
              <Mensagem m={m} fuso={fuso} cliente={cliente} aoAbrirAnexo={abrirAnexo}/>
            </Fragment>))}
          {c && !cliente && !c.mensagem && !resolvido && <p className="contato-vazio">O cliente escolheu o assunto e ainda não escreveu. Comece a conversa.</p>}
          {rascunho.pendentes.map((p) => <Pendente key={p.chave} p={p} aoTentar={() => entregar(p)}/>)}
          {c && cliente && !c.respondido && !resolvido && <Espera />}
        </div>
        {novas && <button type="button" className="contato-novas" onClick={irParaOFim}>Novas mensagens <ArrowDown size={14} strokeWidth={2} aria-hidden="true"/></button>}
      </div>

      {c && (<footer className="contato-rodape">
          <MensagemErro erro={erroAcao}/>
          {resolvido ? (<div className="contato-resolvido-em">
              <p><CircleCheck size={16} strokeWidth={1.5} aria-hidden="true"/> Resolvido em {diaCurto(c.resolvido_em, fuso)}, {horaCurta(c.resolvido_em, fuso)}.</p>
              {cliente && <button type="button" className="botao-link" onClick={aoNovo}>Abrir novo contato</button>}
              {!cliente && c.pode_responder && <button type="button" className="botao-link" disabled={ocupado} onClick={reabrir}>Reabrir</button>}
            </div>) : c.pode_responder ? (<Caixa texto={rascunho.texto} setTexto={(texto) => mudarRascunho((r) => ({ ...r, texto }))} cliente={cliente}
                prazo={cliente ? null : c.status === "aguardando_cliente" ? "Esperando a resposta do cliente" : "Responda em até 1 dia útil"} aoEnviar={enviar}/>)
                : <p className="contato-so-leitura">{me.responde?.contatos ? `${c.responsavel?.nome ?? "Outra pessoa"} responde este contato.` : "Seu cargo não responde contatos. O Operador define os cargos em Administração, Usuários e acessos."}</p>}
        </footer>)}
    </Gaveta>);
}
