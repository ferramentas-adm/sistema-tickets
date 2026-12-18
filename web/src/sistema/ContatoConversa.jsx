// Atendimento de um contato: tela cheia, uma pessoa por vez (docs/designs/contatos-atendimento.md). A conversa em
// balões é o centro (o chamado é documento; o contato é conversa) e a ficha da pessoa fica ao lado (ContatoFicha.jsx).
// Topo e caixa de resposta fixos, mensagens agrupadas por pessoa e por dia, envio otimista e rascunho guardado.
// O time e o cliente usam a mesma tela: `cliente` troca os textos, põe as mensagens dele à direita e mostra a
// espera enquanto ninguém do time respondeu.
import { ArrowDown, ArrowLeft, ArrowRightLeft, Bell, Check, Circle, CircleCheck, Clock3, EllipsisVertical, Info, Lock, Mail, Paperclip, Pause, Reply, RotateCcw, TriangleAlert, UserRound } from "lucide-react";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { EXTENSOES_CONTATO, MAX_ANEXOS_CONTATO, MAX_MB_CONTATO, recusaDoAnexo } from "../../../compartilhado/anexosContato.js";
import { AVISO_SEGREDO, mascararSegredos } from "../../../compartilhado/mascarar.js";
import { MensagemErro } from "../componentes/comuns";
import { MenuPopover } from "../componentes/MenuPopover";
import { useSuporte } from "../contexto";
import { diaCurto, horaCurta, rotuloDia } from "../util/formato";
import { usePolling } from "./Chat";
import { AnexoDaBolha, ArquivoEscolhido } from "./ContatoAnexos";
import { ContatoFicha } from "./ContatoFicha";
import { Icone } from "./icones";

const POLL_MS = 5_000;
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
    resolvido: ["Encerrado", "Encerrado", Check],
};
/** Texto e arquivos ainda não enviados, por pessoa e contato: sair da conversa não perde nada. */
const RASCUNHOS = new Map();
const RASCUNHO_VAZIO = { texto: "", arquivos: [], pendentes: [] };
const ACEITA = EXTENSOES_CONTATO.map((x) => `.${x}`).join(",");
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

/** Painel lateral do novo contato. Fecha no Esc, no X e no clique no fundo; o foco fica preso dentro e volta para onde estava. */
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
            // Quem abriu o painel pode ter saído da tela: o foco vai para o título.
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

/** Lista da equipe, com o cargo de cada um, para a PM do cliente ou o Operador transferir. Quem recebe já pode responder. */
function Transferir({ contato, equipe, eu, disabled, aoEscolher }) {
    const atual = contato.responsavel?.id ?? null;
    return (<MenuPopover className="botao-neutro" disabled={disabled} rotulo={`Transferir o atendimento #${contato.numero}`}
        gatilho={<><ArrowRightLeft size={16} strokeWidth={1.5} aria-hidden="true"/> Transferir</>}>
      {(fechar) => (<>
          <p className="transferir-dica">Quem receber já pode responder ao cliente.</p>
          {equipe.map((p) => (<button key={p.id} type="button" role="menuitemradio" aria-checked={p.id === atual} onClick={() => { fechar(); aoEscolher(p.id); }}>
              <span className="avatar mini" aria-hidden="true">{iniciais(p.nome)}</span>
              <span className="transferir-pessoa">{p.id === eu ? `${p.nome} (eu)` : p.nome}{p.cargos?.length > 0 && <small>{p.cargos.join(", ")}</small>}</span>
              {p.id === atual && <Check size={16} strokeWidth={2} aria-hidden="true"/>}
            </button>))}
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

function Mensagem({ m, fuso, cliente, api, contatoId, aoAbrirAnexo }) {
    if (m.tipo === "sistema") {
        const Simbolo = EVENTO_ICONE[m.evento] ?? UserRound;
        return <p className="bolha-sistema"><Simbolo size={14} strokeWidth={1.5} aria-hidden="true"/> <span>{m.corpo}</span> <time dateTime={m.criado_em}>{horaCurta(m.criado_em, fuso)}</time></p>;
    }
    const minha = (m.lado === "time") !== cliente;
    return (<div className={`fala ${minha ? "fala-minha" : ""} ${m.primeira ? "" : "fala-junta"}`}>
      {!minha && (m.ultima ? <span className="avatar mini" aria-hidden="true">{iniciais(m.autor_nome)}</span> : <span className="avatar-vazio"/>)}
      <div className={`bolha ${minha ? "minha" : "outra"} ${m.ultima ? "bolha-ultima" : ""}`}>
        {m.primeira && <span className="bolha-autor">{m.autor_nome}</span>}
        {m.corpo && <p>{m.corpo}</p>}
        {m.anexos?.length > 0 && <span className="bolha-anexos">{m.anexos.map((a) => <AnexoDaBolha key={a.id} api={api} contatoId={contatoId} a={a} aoAbrir={aoAbrirAnexo}/>)}</span>}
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
      <div className={`bolha minha bolha-ultima ${p.falhou ? "bolha-falhou" : ""}`}>
        {p.corpo && <p>{p.corpo}</p>}
        {p.arquivos.length > 0 && <span className="bolha-anexos">{p.arquivos.map((a, i) => <ArquivoEscolhido key={i} arquivo={a}/>)}</span>}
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

function Caixa({ texto, setTexto, arquivos, aoAnexar, aoTirar, recusa, prazo, cliente, aoEnviar }) {
    const campo = useRef(null);
    const entrada = useRef(null);
    // Cresce com o texto até 6 linhas; depois rola por dentro.
    useLayoutEffect(() => {
        const el = campo.current, css = getComputedStyle(el);
        el.style.height = "auto";
        const maximo = parseFloat(css.lineHeight) * MAX_LINHAS + parseFloat(css.paddingTop) + parseFloat(css.paddingBottom);
        el.style.height = `${Math.min(el.scrollHeight, maximo)}px`;
    }, [texto]);
    // No celular o foco abriria o teclado por cima da conversa.
    useEffect(() => {
        if (!matchMedia("(pointer: coarse)").matches)
            campo.current.focus();
    }, []);
    const vazio = !texto.trim() && !arquivos.length;
    const cheio = arquivos.length >= MAX_ANEXOS_CONTATO;
    const enviar = (encerrar) => { if (!vazio) {
        aoEnviar(encerrar);
        campo.current.focus();
    } };
    return (<form className="contato-caixa" onSubmit={(e) => { e.preventDefault(); enviar(false); }}>
      {recusa && <p className="contato-recusa" role="alert"><TriangleAlert size={14} strokeWidth={1.5} aria-hidden="true"/> {recusa}</p>}
      <div className="contato-escrever">
        {arquivos.length > 0 && (<ul className="contato-escolhidos" aria-label="Arquivos para enviar">
            {arquivos.map((a, i) => <li key={`${a.name}-${a.lastModified}-${i}`}><ArquivoEscolhido arquivo={a} aoTirar={() => aoTirar(i)}/></li>)}
          </ul>)}
        <textarea ref={campo} rows={1} maxLength={5000} value={texto} placeholder="Escreva uma mensagem" aria-label={cliente ? "Mensagem para o atendente" : "Mensagem para o cliente"} aria-describedby="contato-tecla"
          onChange={(e) => setTexto(e.target.value)} onPaste={(e) => {
            if (e.clipboardData.files.length) {
                e.preventDefault();
                aoAnexar(e.clipboardData.files);
            }
        }} onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                enviar(false);
            }
        }}/>
        <div className="contato-ferramentas">
          <input ref={entrada} type="file" multiple hidden accept={ACEITA} onChange={(e) => { aoAnexar([...e.target.files]); e.target.value = ""; campo.current.focus(); }}/>
          <button type="button" className="botao-icone contato-clipe" aria-label="Anexar arquivos" disabled={cheio} onClick={() => entrada.current.click()}
            title={cheio ? `Até ${MAX_ANEXOS_CONTATO} arquivos por mensagem` : `Anexar imagem, PDF, Word, Excel, CSV ou texto, até ${MAX_MB_CONTATO} MB`}><Paperclip size={18} strokeWidth={1.5} aria-hidden="true"/></button>
          {prazo && <span className="contato-prazo"><Clock3 size={14} strokeWidth={1.5} aria-hidden="true"/> {prazo}</span>}
          <span className="contato-tecla" id="contato-tecla">Enter envia. Shift + Enter quebra a linha.</span>
          {!cliente && <MenuPopover className="botao-icone contato-mais" rotulo="Mais opções de envio" gatilho={<EllipsisVertical size={18} strokeWidth={1.5} aria-hidden="true"/>}>
            {(fechar) => <button type="button" role="menuitem" disabled={vazio} onClick={() => { fechar(); enviar(true); }}><CircleCheck size={16} strokeWidth={1.5} aria-hidden="true"/> Enviar e encerrar</button>}
          </MenuPopover>}
          <button type="submit" className="botao-principal contato-enviar" aria-label="Enviar" title="Enviar" disabled={vazio}><Icone nome="enviar"/></button>
        </div>
      </div>
      {mascararSegredos(texto).mascarado && <p className="contato-segredo" role="status"><TriangleAlert size={14} strokeWidth={1.5} aria-hidden="true"/> {AVISO_SEGREDO} O trecho será ocultado.</p>}
    </form>);
}

/** Quem não pode escrever lê por quê, e o que falta para poder. */
function RespostaBloqueada({ c, me }) {
    const pms = c.pms?.map((p) => p.nome).join(" ou ");
    return (<p className="contato-so-leitura"><Lock size={16} strokeWidth={1.5} aria-hidden="true"/> <span>{!me.responde?.contatos
        ? "Seu cargo não responde contatos. O Operador define os cargos em Administração, Usuários e acessos."
        : c.sem_pm ? "Este cliente ainda não tem PM. O Operador responde ou põe uma na carteira dele."
            : <><strong>Resposta bloqueada.</strong> {pms ? `${pms} (PM) ou o Operador` : "O Operador"} libera ao transferir este atendimento para você.</>}</span></p>);
}

/** `equipe` é só do time (Transferir); `aoNovo`, só do cliente (abrir outro contato depois de encerrado). */
export function ContatoConversa({ api, id, equipe, eu, cliente = false, aoVoltar, aoMudar, aoNovo }) {
    const { me, fuso } = useSuporte();
    const [d, setD] = useState(null);
    const [erro, setErro] = useState(null);
    const [erroAcao, setErroAcao] = useState(null);
    const [recusa, setRecusa] = useState(null);
    const [ocupado, setOcupado] = useState(false);
    const [ficha, setFicha] = useState(false);
    const [soltando, setSoltando] = useState(false);
    const guardado = `${eu}:${id}`;
    const [rascunho, setRascunho] = useState(() => RASCUNHOS.get(guardado) ?? RASCUNHO_VAZIO);
    const [novas, setNovas] = useState(false);
    const titulo = useRef(null);
    const corpo = useRef(null);
    const coluna = useRef(null);
    const noFim = useRef(true);
    const topoAntes = useRef(0);
    const totalAntes = useRef(0);
    const pedido = useRef(0);
    const vivo = useRef(true);
    useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

    const mudarRascunho = (fn) => {
        RASCUNHOS.set(guardado, fn(RASCUNHOS.get(guardado) ?? RASCUNHO_VAZIO));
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
    const resolvido = c?.status === "resolvido";
    const podeEscrever = !!c?.pode_responder && !resolvido;
    const arquivosDaConversa = (d?.tramites ?? []).flatMap((t) => t.anexos ?? []).reverse();

    // Sem caixa de texto, o foco começa no nome da pessoa.
    const carregou = !!c;
    useEffect(() => {
        if (carregou && !podeEscrever)
            titulo.current?.focus();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [carregou]);

    const total = (d?.tramites.length ?? 0) + rascunho.pendentes.length;
    useLayoutEffect(() => {
        const el = corpo.current;
        if (el && noFim.current)
            el.scrollTop = el.scrollHeight;
        else if (total > totalAntes.current)
            setNovas(true);
        totalAntes.current = total;
    }, [total]);
    // A imagem chega depois do texto e a caixa cresce ao escrever: quem estava no fim continua no fim.
    useEffect(() => {
        const olho = new ResizeObserver(() => { if (noFim.current && corpo.current)
            corpo.current.scrollTop = corpo.current.scrollHeight; });
        olho.observe(coluna.current);
        olho.observe(corpo.current);
        return () => olho.disconnect();
    }, []);
    const aoRolar = (e) => {
        const { scrollTop, scrollHeight, clientHeight } = e.target;
        // Só sai do fim quem rola para cima: a imagem que acabou de abrir também afasta o fim, sem a pessoa mexer.
        if (scrollHeight - scrollTop - clientHeight < 80) {
            noFim.current = true;
            setNovas(false);
        }
        else if (scrollTop < topoAntes.current)
            noFim.current = false;
        topoAntes.current = scrollTop;
    };
    function irParaOFim() {
        const calmo = matchMedia("(prefers-reduced-motion: reduce)").matches;
        corpo.current.scrollTo({ top: corpo.current.scrollHeight, behavior: calmo ? "auto" : "smooth" });
        setNovas(false);
    }

    /** Guarda os que podem e diz por que os outros ficaram de fora. O texto escrito nunca se perde. */
    function anexar(lista) {
        const bons = [], motivos = [];
        for (const a of lista) {
            const r = recusaDoAnexo(a);
            if (r)
                motivos.push(r.mensagem);
            else
                bons.push(a);
        }
        const cabem = Math.max(0, MAX_ANEXOS_CONTATO - rascunho.arquivos.length);
        if (bons.length > cabem)
            motivos.push(`Cada mensagem leva até ${MAX_ANEXOS_CONTATO} arquivos.`);
        mudarRascunho((r) => ({ ...r, arquivos: [...r.arquivos, ...bons.slice(0, cabem)] }));
        setRecusa(motivos.length ? motivos.join(" ") : null);
    }
    function tirarArquivo(i) {
        setRecusa(null);
        mudarRascunho((r) => ({ ...r, arquivos: r.arquivos.filter((_, k) => k !== i) }));
    }
    // Soltar um arquivo fora da hora (resposta bloqueada ou encerrado) não pode trocar a página pelo arquivo.
    const soltar = {
        onDragOver: (e) => {
            if (!e.dataTransfer.types.includes("Files"))
                return;
            e.preventDefault();
            setSoltando(podeEscrever);
        },
        onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget))
            setSoltando(false); },
        onDrop: (e) => {
            if (!e.dataTransfer.types.includes("Files"))
                return;
            e.preventDefault();
            setSoltando(false);
            if (podeEscrever)
                anexar([...e.dataTransfer.files]);
        },
    };

    async function entregar(p) {
        mudarPendente(p.chave, { falhou: false, motivo: null });
        let envio = { corpo: p.corpo, resolver: p.encerrar };
        if (p.arquivos.length) {
            envio = new FormData();
            envio.append("corpo", p.corpo);
            envio.append("resolver", String(p.encerrar));
            for (const a of p.arquivos)
                envio.append("arquivo", a);
        }
        try {
            await api.post(`/contatos/${id}/tramites`, envio);
            if (vivo.current)
                await carregar();
            mudarPendente(p.chave, null);
            aoMudar();
        }
        catch (e) {
            mudarPendente(p.chave, { falhou: true, motivo: e.status ? e.message : null });
        }
    }
    function enviar(encerrar) {
        const p = { chave: ++seqPendente, corpo: rascunho.texto.trim(), arquivos: rascunho.arquivos, encerrar };
        noFim.current = true;
        setRecusa(null);
        mudarRascunho((r) => ({ texto: "", arquivos: [], pendentes: [...r.pendentes, p] }));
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

    return (<section className={`atendimento ${ficha ? "ficha-aberta" : ""}`} aria-labelledby="contato-titulo">
      <div className="atendimento-conversa" {...soltar}>
        <header className="contato-topo">
          <button type="button" className="botao-voltar" aria-label="Voltar para Contatos" onClick={aoVoltar}><ArrowLeft size={18} strokeWidth={1.5} aria-hidden="true"/> <span>Contatos</span></button>
          {c && !cliente && <span className="avatar" aria-hidden="true">{iniciais(c.cliente.nome)}</span>}
          <div className="contato-topo-texto">
            <div className="contato-topo-nome">
              <h1 id="contato-titulo" ref={titulo} tabIndex={-1}>{c ? (cliente ? c.assunto.nome : c.cliente.nome) : "Atendimento"}</h1>
              {c && <EtiquetaSituacao s={c.status} cliente={cliente}/>}
            </div>
            {c && <p>{cliente ? (c.responsavel ? `Com ${c.responsavel.nome}` : "Aguardando atendente") : [c.cliente.empresa, c.assunto.nome].filter(Boolean).join(" · ")}</p>}
          </div>
          <div className="contato-topo-acoes">
            <button type="button" className="botao-neutro atendimento-detalhes" aria-label="Detalhes do atendimento" aria-expanded={ficha} aria-controls="atendimento-ficha" onClick={() => setFicha(!ficha)}><Info size={16} strokeWidth={1.5} aria-hidden="true"/> <span>Detalhes</span></button>
            {!cliente && c?.pode_designar && !resolvido && <Transferir contato={c} equipe={equipe} eu={eu} disabled={ocupado} aoEscolher={(uid) => agir(() => api.patch(`/contatos/${id}`, { responsavel_id: uid }))}/>}
            {!cliente && podeEscrever && <button type="button" className="botao-principal" disabled={ocupado} onClick={() => agir(() => api.post(`/contatos/${id}/resolver`))}>Encerrar atendimento</button>}
          </div>
        </header>

        <div className="contato-meio">
          <div ref={corpo} className="bolhas" onScroll={aoRolar} aria-live="polite" aria-relevant="additions" tabIndex={0} role="log" aria-label="Mensagens">
            <div ref={coluna} className="bolhas-coluna">
              {!c && !erro && (<div className="contato-esqueleto" role="status" aria-label="Carregando a conversa"><span/><span/><span/></div>)}
              <MensagemErro erro={erro} aoTentar={carregar}/>
              {d && agrupar(d.tramites, fuso).map((m) => (<Fragment key={m.id}>
                  {m.novoDia && <p className="contato-dia"><span>{m.novoDia}</span></p>}
                  <Mensagem m={m} fuso={fuso} cliente={cliente} api={api} contatoId={id} aoAbrirAnexo={abrirAnexo}/>
                </Fragment>))}
              {c && !cliente && !c.mensagem && !resolvido && <p className="contato-vazio">O cliente escolheu o assunto e ainda não escreveu.{podeEscrever && " Comece a conversa."}</p>}
              {rascunho.pendentes.map((p) => <Pendente key={p.chave} p={p} aoTentar={() => entregar(p)}/>)}
              {c && cliente && !c.respondido && !resolvido && <Espera />}
            </div>
          </div>
          {novas && <button type="button" className="contato-novas" onClick={irParaOFim}>Novas mensagens <ArrowDown size={14} strokeWidth={2} aria-hidden="true"/></button>}
        </div>

        {c && (<footer className="contato-rodape">
            <MensagemErro erro={erroAcao}/>
            {resolvido ? (<div className="contato-resolvido-em">
                <p><CircleCheck size={16} strokeWidth={1.5} aria-hidden="true"/> Atendimento encerrado em {diaCurto(c.resolvido_em, fuso)}, {horaCurta(c.resolvido_em, fuso)}.</p>
                {cliente && <button type="button" className="botao-neutro" onClick={aoNovo}>Abrir novo contato</button>}
                {!cliente && c.pode_responder && <button type="button" className="botao-neutro" disabled={ocupado} onClick={reabrir}><RotateCcw size={16} strokeWidth={1.5} aria-hidden="true"/> Reabrir atendimento</button>}
              </div>) : c.pode_responder ? (<Caixa texto={rascunho.texto} setTexto={(texto) => mudarRascunho((r) => ({ ...r, texto }))} arquivos={rascunho.arquivos} aoAnexar={anexar} aoTirar={tirarArquivo} recusa={recusa}
                  cliente={cliente} prazo={cliente ? null : c.status === "aguardando_cliente" ? "Esperando a resposta do cliente" : "Responda em até 1 dia útil"} aoEnviar={enviar}/>)
                : <RespostaBloqueada c={c} me={me}/>}
          </footer>)}
        {soltando && <div className="contato-soltar" aria-hidden="true"><Paperclip size={24} strokeWidth={1.5}/> Solte para anexar</div>}
      </div>
      {c && <ContatoFicha c={c} arquivos={arquivosDaConversa} cliente={cliente} fuso={fuso} aoAbrirAnexo={abrirAnexo} aoFechar={() => setFicha(false)}/>}
    </section>);
}
