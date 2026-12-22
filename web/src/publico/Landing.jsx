// Landing page pública (/) do ClivDesk, produto da linha GS (Grupo Silva).
//
// Feita com a Taste Skill 2.5.1 (pedido do usuário em 13/12/2026). O kit da skill fica copiado, sem
// alteração, em web/public/taste/, e o CSS da página em web/public/landing/landing.css. Os dois só
// entram enquanto a landing está montada (useKitTaste): links, metas e atributos de <html> são
// colocados ao montar e retirados ao desmontar, então as outras telas públicas não mudam.
//
// Deal (plano da página):
//   tipo software (site-kind software); hero collage; nav-centre; close-word; footer-statement;
//   rhythm space; botões solid; logo do cliente no lugar da marca sorteada (stack);
//   chão do UI sage; efeito fluted-glass no quadro do hero; card ground silk-folds;
//   fundos CSS: bg-dusk em #prazos, bg-band em #nota; momento letters-assemble em #nota.
//   Cores e fontes: design system do cliente (start.mjs brand; Manrope e Open Sans).
//
// Texto (22/12/2026): parte do problema que deu origem ao produto, o suporte perdido no grupo de WhatsApp
// (docs/ESCOPO_Sistema_de_Tickets.md, seção 1), e segue um chamado só, o #1042, pela página. Só entra função
// que está nas telas hoje: chat, chatbot e rodízio saíram do texto.
//
// Três entradas: "Entrar como cliente", "Entrar como colaborador" e "Entrar como empresa". Não há cadastro público
// (decisão 0018): o Grupo Silva cadastra a empresa e cada pessoa entra pelo convite do e-mail.
import { memo, useEffect, useState } from "react";
import { CheckCircle2, Clock, FileText, Lock, Mail, MailCheck, MessageCircle, PauseCircle, Star } from "lucide-react";
import { Logo } from "../componentes/marca";

export { Logo };

const BASE = import.meta.env.BASE_URL ?? "/";

/** Folhas do kit (na ordem do starter.html da skill) e, por último, o CSS da página. */
const ESTILOS = [
    "taste/system.css",
    "taste/ui/cards.css",
    "taste/motion/motion.css",
    "taste/backgrounds/backgrounds.css",
    "taste/layout/layout.css",
    "taste/icons/icon.css",
    "taste/ui/base.css",
    "taste/ui/window/fragment.css",
    "taste/ui/chat/fragment.css",
    "taste/ui/notify/fragment.css",
    "taste/ui/stat/fragment.css",
    "taste/ui/files/fragment.css",
    "taste/ui/calendar/fragment.css",
    "taste/diagrams/diagram.css",
    "taste/moments/letters-assemble/moment.css",
    "landing/landing.css",
];
const ATRIBUTOS_HTML = { "data-type": "software", "data-radius": "soft", "data-ground": "sage", "data-buttons": "solid", "data-motion": "" };
const METAS = [["site-kind", "software"], ["page-type", "software"]];
const TITULO = "ClivDesk: sistema de chamados para quem atende empresas";

// Os módulos do kit rodam o init ao serem importados; numa segunda montagem da landing eles já estão
// no cache do navegador, então o init é chamado de novo à mão.
let kitImportado = false;
const importar = (caminho) => import(/* @vite-ignore */ `${BASE}${caminho}`);

function guardarAtributos(el) {
    return [...el.attributes].map((a) => [a.name, a.value]);
}
function restaurarAtributos(el, lista) {
    for (const a of [...el.attributes])
        el.removeAttribute(a.name);
    for (const [k, v] of lista)
        el.setAttribute(k, v);
}

/** Carrega o kit da Taste Skill só enquanto a landing está na tela. Devolve true quando o CSS chegou. */
function useKitTaste() {
    const [pronto, setPronto] = useState(false);
    useEffect(() => {
        let cancelado = false;
        const html = document.documentElement;
        const antesHtml = guardarAtributos(html);
        const antesBody = guardarAtributos(document.body);
        const tituloAntes = document.title;
        const criados = [];
        const timers = [];

        for (const [k, v] of Object.entries(ATRIBUTOS_HTML))
            html.setAttribute(k, v);
        document.title = TITULO;
        for (const [nome, valor] of METAS) {
            const m = document.createElement("meta");
            m.name = nome;
            m.content = valor;
            document.head.append(m);
            criados.push(m);
        }
        const cargas = ESTILOS.map((href) => new Promise((ok) => {
            const l = document.createElement("link");
            l.rel = "stylesheet";
            l.href = `${BASE}${href}`;
            l.onload = l.onerror = () => ok();
            document.head.append(l);
            criados.push(l);
        }));
        // os tokens dos fundos antes da primeira pintura (backgrounds.js, script comum)
        const fundos = document.createElement("script");
        fundos.src = `${BASE}taste/backgrounds/backgrounds.js`;
        document.head.append(fundos);
        criados.push(fundos);
        // os módulos do kit começam a baixar junto com o CSS
        for (const mod of ["taste/system.js", "taste/moments/moments.js"]) {
            const l = document.createElement("link");
            l.rel = "modulepreload";
            l.href = `${BASE}${mod}`;
            document.head.append(l);
            criados.push(l);
        }

        Promise.race([Promise.all(cargas), new Promise((ok) => timers.push(setTimeout(ok, 4000)))]).then(async () => {
            if (cancelado)
                return;
            // a entrada do hero (motion.md) e a guarda dos momentos (moments.md), como no <head> do starter
            html.classList.add("m-enter", "mo-js");
            timers.push(setTimeout(() => html.classList.add("m-enter-done"), 700));
            timers.push(setTimeout(() => html.classList.add("mo-safe"), 2500));
            setPronto(true);
            await new Promise((ok) => requestAnimationFrame(() => ok()));
            if (cancelado)
                return;
            if (!kitImportado) {
                kitImportado = true;
                await Promise.all([
                    importar("taste/system.js"),
                    importar("taste/motion/motion.js"),
                    importar("taste/layout/layout.js"),
                    importar("taste/diagrams/mount.js"),
                ]);
                return;
            }
            const [sistema, movimento, diagramas, momentos] = await Promise.all([
                importar("taste/system.js"),
                importar("taste/motion/motion.js"),
                importar("taste/diagrams/diagram.js"),
                importar("taste/moments/moments.js"),
            ]);
            if (cancelado)
                return;
            sistema.default.init();
            movimento.init();
            diagramas.default.auto(document);
            document.querySelectorAll("[data-moment]").forEach((el) => momentos.mount(el));
            // layout.js não exporta o init: uma cópia nova do módulo roda de novo sobre a página montada
            importar(`taste/layout/layout.js?montagem=${Date.now()}`);
        });

        return () => {
            cancelado = true;
            timers.forEach(clearTimeout);
            if (kitImportado)
                importar("taste/moments/moments.js").then((m) => m.unmountAll?.(document)).catch(() => { });
            for (const n of criados)
                n.remove();
            // folhas que o próprio kit tenha acrescentado (ui.js, moments.js)
            document.querySelectorAll(`link[rel="stylesheet"][href*="/taste/"]`).forEach((l) => l.remove());
            restaurarAtributos(html, antesHtml);
            restaurarAtributos(document.body, antesBody);
            document.title = tituloAntes;
        };
    }, []);
    return pronto;
}

const Seta = () => (<svg className="m-arrow" viewBox="0 0 12 12" aria-hidden="true"><path className="m-arrow__stem" d="M1 6h8"/><path className="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5"/></svg>);

/** Link para uma tela pública: a URL existe (telaDaUrl lê o caminho), mas o clique troca a tela sem recarregar. */
function LinkTela({ ir, tela, href, className, children }) {
    return (<a className={className} href={href} onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1)
                return;
            e.preventDefault();
            ir(tela);
        }}>{children}</a>);
}

const PALETA_SAGE = JSON.stringify({ bg: "#cdd6c6", surface: "#dce3d6", ink: "#262d24", accent: "#6c8e63" });

/** Janela da fila (fragmento window do kit, reescrito com o ClivDesk). */
function JanelaFila({ linhas, comPrazo }) {
    return (<div className="ui ui-panel ui-win" data-ui="window" data-open="Novo" data-work="Em atendimento" data-done="Resolvido">
      <div className="ui-win__bar">
        <span className="ui-dots" aria-hidden="true"><i/><i/><i/></span>
        <span className="ui-win__crumb">ClivDesk <i>/</i> <b>Fila</b></span>
        <span className="ui-spacer"/>
        <span className="ui-win__search" aria-hidden="true"><svg className="ui-icon" viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/></svg><span className="ui-win__ph">Buscar</span><span className="ui-kbd">/</span></span>
      </div>
      <div className="ui-win__body">
        <nav className="ui-win__side" aria-hidden="true">
          <span className="ui-win__nav is-on"><svg className="ui-icon" viewBox="0 0 16 16"><path d="M2.5 9h3l1 1.5h3l1-1.5h3"/><path d="M2.5 9 4 3.5h8L13.5 9v3.5h-11z"/></svg>Fila<em>24</em></span>
          <span className="ui-win__nav"><svg className="ui-icon" viewBox="0 0 16 16"><circle cx="8" cy="6" r="2.5"/><path d="M3.5 13.5c.6-2.3 2.4-3.5 4.5-3.5s3.9 1.2 4.5 3.5"/></svg>Meus<em>6</em></span>
          <span className="ui-win__nav"><svg className="ui-icon" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M8 5v3l2 1.5"/></svg>Aguardando<em>3</em></span>
          <span className="ui-win__nav"><svg className="ui-icon" viewBox="0 0 16 16"><path d="m3.5 8.4 2.8 2.8 6.2-6.4"/></svg>Resolvidos</span>
          <span className="ui-win__label">Filas</span>
          <span className="ui-win__nav"><span className="ui-win__hash">#</span>Financeiro</span>
          <span className="ui-win__nav"><span className="ui-win__hash">#</span>Integrações</span>
        </nav>
        <div className="ui-win__main">
          <div className="ui-win__cols" aria-hidden="true"><span>Cliente</span><span>Assunto</span><span>Status</span><span>{comPrazo ? "Prazo" : ""}</span></div>
          <ul className="ui-win__rows">
            {linhas.map(([iniciais, tom, quem, assunto, status, classe, prazo]) => (<li key={quem + assunto} className="ui-win__row" data-row="">
                <span className="ui-avatar" data-tone={tom}>{iniciais}</span>
                <span className="ui-win__who">{quem}</span>
                <span className="ui-win__sub">{assunto}</span>
                <span className={`ui-win__st${classe ? ` ${classe}` : ""}`} data-st="">{status}</span>
                <span className="ui-win__age">{prazo}</span>
              </li>))}
          </ul>
        </div>
      </div>
    </div>);
}

const FILA_HERO = [
    ["BC", "1", "Bruna Costa", "Erro ao emitir nota fiscal", "Em atendimento", "is-work", "31 h"],
    ["RN", "3", "Rafael Nunes", "Pedidos não chegam ao ERP", "Novo", "", "47 h"],
    ["CM", "4", "Carla Mendes", "Acesso para um novo usuário", "Aguardando cliente", "is-you", "pausa"],
    ["DA", "2", "Diego Alves", "Relatório mensal em branco", "Novo", "", "22 h"],
    ["LP", "5", "Lúcia Prado", "Dúvida sobre o convite de acesso", "Resolvido", "is-done", ""],
    ["TR", "3", "Tiago Rocha", "Senha expirada", "Resolvido", "is-done", ""],
];
// Na ordem do prazo, como a fila de verdade: o que vence antes vem primeiro; pausado e resolvido, no fim.
const FILA_APP = [
    ["PG", "1", "Paulo Gomes", "3 h · #1038 Usuário bloqueado", "Em atendimento", "cd-st-dia", "3 h"],
    ["MS", "5", "Marta Silveira", "6 h · #1040 Boleto com valor errado", "Em atendimento", "cd-st-dia", "6 h"],
    ["DA", "2", "Diego Alves", "22 h · #1041 Relatório mensal em branco", "Novo", "", "22 h"],
    ["BC", "1", "Bruna Costa", "31 h · #1042 Erro ao emitir nota fiscal", "Em atendimento", "is-work", "31 h"],
    ["RN", "3", "Rafael Nunes", "47 h · #1043 Pedidos não chegam ao ERP", "Novo", "", "47 h"],
    ["CM", "4", "Carla Mendes", "Pausado · #1039 Acesso para um novo usuário", "Aguardando cliente", "is-you", "pausa"],
    ["LP", "5", "Lúcia Prado", "#1036 Dúvida sobre o convite de acesso", "Resolvido", "is-done", ""],
    ["TR", "3", "Tiago Rocha", "#1035 Senha expirada", "Resolvido", "is-done", ""],
    ["EF", "2", "Eduarda Fontes", "#1034 Mudar o e-mail de cobrança", "Resolvido", "is-done", ""],
    ["GV", "4", "Gustavo Viana", "#1033 Exportar chamados do mês", "Resolvido", "is-done", ""],
];

/** O chamado aberto: a conversa com o cliente e a nota interna (fragmento chat do kit, reescrito). */
function ChamadoAberto() {
    return (<div className="ui ui-panel ui-chat" data-ui="chat">
      <div className="ui-head">
        <span className="ui-avatar" data-tone="1" aria-hidden="true">BC</span>
        <div className="ui-title">#1042 · Nota fiscal</div>
        <span className="ui-chat__online">Em atendimento</span>
        <span className="ui-spacer"/>
      </div>
      <div className="ui-chat__body">
        <div className="ui-chat__day">Hoje, 9:12</div>
        <div className="ui-msg ui-msg--me" data-chat-q="">
          <span className="ui-msg__text">Desde ontem a emissão da nota fiscal para na etapa de assinatura.</span>
        </div>
        <div className="ui-msg ui-msg--bot" data-chat-a="">
          <span className="ui-avatar ui-msg__av" data-tone="3" aria-hidden="true">MR</span>
          <span className="ui-msg__col">
            <span className="ui-chat__answer">Achamos a causa: o certificado digital venceu. Depois de renovar, <b>a emissão volta na hora</b>.</span>
            <span className="ui-chat__srcs">
              <span className="ui-chat__src"><Clock size={13} strokeWidth={1.5} aria-hidden="true"/>Intermediário · 31 h restantes</span>
              <span className="ui-chat__src"><FileText size={13} strokeWidth={1.5} aria-hidden="true"/>Certificado digital</span>
            </span>
          </span>
        </div>
        <div className="cd-nota">
          <span className="cd-nota__rotulo"><Lock size={13} strokeWidth={1.5} aria-hidden="true"/>Nota interna · só a equipe vê</span>
          <span>A cliente pediu para falar com o financeiro antes de renovar o certificado.</span>
        </div>
        <div className="ui-msg ui-msg--me">
          <span className="ui-msg__text">Renovamos aqui e a nota saiu. Obrigada.</span>
        </div>
      </div>
      <div className="ui-chat__input">
        <span className="ui-chat__ph">Escreva uma resposta</span>
        <span className="ui-chat__send" aria-hidden="true"><svg viewBox="0 0 16 16" width="14" height="14"><path d="M8 13V3.5M3.8 7.5 8 3.3l4.2 4.2" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
      </div>
    </div>);
}

const CANAIS = JSON.stringify({
    layout: "lanes",
    alt: "O que o cliente escreve segue por dois caminhos: o contato vai para Joana, a PM dele, e o chamado vai para Marcos, o Encarregado.",
    input: { label: "Padaria Sol", icon: "ui:user-round", sub: "Cliente", kindCompact: "pill" },
    core: { label: "ClivDesk", icon: "ui:headset" },
    lanes: [
        { label: "Joana", icon: "ui:user", done: true, sub: "PM · contatos", kindCompact: "pill" },
        { label: "Marcos", icon: "ui:ticket", done: true, sub: "Encarregado", kindCompact: "pill" },
    ],
});

const COMPARACAO = [
    ["Quem resolve", "Quem ler a mensagem primeiro", "Uma pessoa com nome em cada chamado"],
    ["Quando fica pronto", "Quando alguém lembrar", "24, 48 ou 72 horas úteis, conforme o nível"],
    ["O que já foi dito", "Rolando a conversa para cima", "No histórico do chamado, com os anexos"],
    ["O que é só da equipe", "Em outro grupo", "Na nota interna, que o cliente não vê"],
    ["Como termina", "O assunto some", "O cliente confirma a solução e dá uma nota"],
];

const CHECK = (<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 8.2 2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>);
const ANEXOS = [
    ["image", "tela-do-erro.png", "Imagem"],
    ["video", "gravacao-da-tela.mp4", "Vídeo"],
    ["pdf", "nota-fiscal-1042.pdf", "PDF"],
    ["xlsx", "pedidos-novembro.xlsx", "Planilha"],
    ["txt", "log-integracao.txt", "Texto"],
    ["image", "tela-assinatura.png", "Imagem"],
    ["video", "passo-a-passo.mp4", "Vídeo"],
    ["pdf", "certificado.pdf", "PDF"],
];

/** Um chamado encerrado, como o cliente o vê: não há "Reabrir", só "Abrir novo contato" (ao lado dos limites). */
function ChamadoFechado() {
    return (<div className="ui ui-panel cd-resumo cd-resumo--solto" role="img" aria-label="Chamado 1036 fechado: confirmado pela cliente, nota 5 de 5, com a opção de abrir um novo contato">
      <div className="cd-resumo__topo"><b>Chamado #1036</b><span className="ui-win__st is-done">Fechado</span></div>
      <p className="cd-resumo__linha"><CheckCircle2 size={14} strokeWidth={1.5} aria-hidden="true"/><span>Solução confirmada por <b>Lúcia Prado</b></span></p>
      <p className="cd-resumo__linha"><Star size={14} strokeWidth={1.5} aria-hidden="true"/><span>Nota <b>5 de 5</b></span></p>
      <p className="cd-resumo__linha"><MessageCircle size={14} strokeWidth={1.5} aria-hidden="true"/><span>O problema voltou?</span><span className="ui-btn ui-btn--sm">Abrir novo contato</span></p>
    </div>);
}

/** O convite de um cliente, como o Operador da conta o vê (a primeira pergunta do FAQ). Usa as classes cd-codigo do landing.css. */
function ConviteCliente() {
    return (<div className="ui ui-panel cd-codigo" role="img" aria-label="Convite por e-mail para um cliente da empresa Padaria Sol abrir chamados">
      <div className="cd-codigo__topo"><MailCheck size={16} strokeWidth={1.5} aria-hidden="true"/><b>Convite de cliente</b><span className="ui-win__st cd-st-dia">Enviado</span></div>
      <p className="cd-codigo__valor">Padaria Sol</p>
      <p className="cd-codigo__link"><Mail size={14} strokeWidth={1.5} aria-hidden="true"/>maria@padariasol.com.br</p>
      <p className="cd-codigo__nota">O Operador da conta convida cada cliente por e-mail. O link vale 7 dias.</p>
    </div>);
}

/** Calendário de novembro de 2026 (segunda a domingo): o prazo de um chamado Intermediário pula o feriado e o fim de semana. */
function CalendarioPrazo() {
    const dias = [];
    for (const d of [26, 27, 28, 29, 30, 31])
        dias.push(<span key={`o${d}`} className="ui-cal__d is-out"><b>{d}</b></span>);
    for (let d = 1; d <= 30; d++) {
        const classe = d === 19 ? " is-start" : d === 27 ? " is-end" : d > 19 && d < 27 ? " is-in" : "";
        dias.push(<span key={d} className={`ui-cal__d${classe}${d === 20 ? " is-mark" : ""}${d === 23 ? " is-today" : ""}`} data-d={d}><b>{d}</b></span>);
    }
    for (const d of [1, 2, 3, 4, 5, 6])
        dias.push(<span key={`p${d}`} className="ui-cal__d is-out"><b>{d}</b></span>);
    return (<div className="ui ui-panel ui-calendar" data-ui="calendar" data-start="19" data-end="27" data-month="nov">
      <div className="ui-cal__head">
        <div className="ui-cal__month">Novembro <span>2026</span></div>
        <span className="ui-spacer"/>
        <span className="ui-chip ui-chip--plain ui-chip--ink" data-cal-range="">19 – 27 nov</span>
        <span className="ui-cal__nav" aria-hidden="true"><svg className="ui-icon" viewBox="0 0 16 16"><path d="M10 4 6 8l4 4"/></svg></span>
        <span className="ui-cal__nav" aria-hidden="true"><svg className="ui-icon" viewBox="0 0 16 16"><path d="m6 4 4 4-4 4"/></svg></span>
      </div>
      <div className="ui-cal__dow" aria-hidden="true"><span>Seg</span><span>Ter</span><span>Qua</span><span>Qui</span><span>Sex</span><span>Sáb</span><span>Dom</span></div>
      <div className="ui-cal__days">{dias}</div>
      <div className="ui-cal__events">
        <div className="ui-cal__ev" data-ev="19">
          <span className="ui-cal__date"><b>19</b><i>nov</i></span>
          <span className="ui-cal__evtext"><span className="ui-cal__evtitle">Chamado #1042 aberto</span><span className="ui-cal__evsub">Intermediário: 48 horas úteis</span></span>
        </div>
        <div className="ui-cal__ev" data-ev="20">
          <span className="ui-cal__date"><b>20</b><i>nov</i></span>
          <span className="ui-cal__evtext"><span className="ui-cal__evtitle">Feriado</span><span className="ui-cal__evsub">Não conta no prazo</span></span>
        </div>
      </div>
    </div>);
}

/** Corpo fixo da página (sem estado): memorizado, para o React não mexer no que o kit anima. */
const Corpo = memo(function Corpo() {
    return (<>
      <section className="section" id="grupo" aria-labelledby="grupo-h">
        <div className="wrap">
          <div className="grid">
            <h2 id="grupo-h" className="span-5">Suporte no grupo e suporte no ClivDesk</h2>
            <div className="span-6 start-7 stack-4">
              <p>O ClivDesk nasceu de um problema do próprio Grupo Silva: cada cliente tinha um grupo de WhatsApp, e o pedido de suporte ficava no meio da conversa.</p>
              <a className="link" href="#fila">Ver um chamado aberto</a>
            </div>
          </div>
          <div className="cd-tabela" role="table" aria-label="Comparação entre o suporte em um grupo de WhatsApp e no ClivDesk">
            <div className="cd-tabela__linha cd-tabela__topo" role="row">
              <span role="columnheader"><span className="sr-only">Pergunta</span></span>
              <span role="columnheader">No grupo de WhatsApp</span>
              <span role="columnheader">No ClivDesk</span>
            </div>
            {COMPARACAO.map(([pergunta, grupo, clivdesk]) => (<div key={pergunta} className="cd-tabela__linha" role="row">
                <span role="rowheader">{pergunta}</span>
                <span role="cell" data-coluna="No grupo">{grupo}</span>
                <span role="cell" data-coluna="No ClivDesk">{clivdesk}</span>
              </div>))}
          </div>
        </div>
      </section>

      <section className="section" id="fila" aria-labelledby="fila-h">
        <div className="wrap">
          <div className="grid">
            <h2 id="fila-h" className="span-5">A fila mostra o chamado que vence primeiro</h2>
            <div className="span-6 start-7 stack-4">
              <p>O #1042 é da Bruna: a nota fiscal parou na assinatura. A equipe lê o caso, combina na nota interna e responde ali mesmo.</p>
              <a className="link" href="#prazos">Ver como o prazo conta</a>
            </div>
          </div>
          <div className="ui app fill" role="img" aria-label="Fila do ClivDesk com dez chamados ao lado do chamado 1042 aberto: a conversa com a cliente, o prazo restante e uma nota interna" data-ui-pause-host="">
            <div className="app__pane app__pane--list"><JanelaFila linhas={FILA_APP} comPrazo/></div>
            <div className="app__pane app__pane--open" data-ui-loop=""><ChamadoAberto/></div>
          </div>
        </div>
      </section>

      <section className="section bg-dusk" id="prazos" aria-labelledby="prazos-h">
        <div className="wrap">
          <div className="grid">
            <div className="span-5">
              <h2 id="prazos-h">Prazo em horas úteis, sem contar feriado</h2>
              <p className="t-lead">Bruna abriu o #1042 na quinta, dia 19, no nível Intermediário: 48 horas úteis. Sexta foi feriado, depois veio o fim de semana. O prazo caiu no dia 27.</p>
              <ul className="cd-fatos">
                <li>Básico tem 24 horas úteis, e Avançado tem 72.</li>
                <li>Enquanto a equipe espera o cliente, o relógio para.</li>
                <li>Cada empresa define o horário e os feriados.</li>
              </ul>
              <a className="link" href="#perguntas">Ler as perguntas frequentes</a>
            </div>
            <div className="frame frame--split frame--lit span-6 start-7" role="img" aria-label="Calendário de novembro: o chamado 1042, aberto no dia 19, tem prazo no dia 27, sem contar o feriado do dia 20 e o fim de semana">
              <div className="stage stage--fade-b">
                <div className="at-rise fit" style={{ "--fit-max": "440px", "--ax": "max(24px, 50% - 220px)", "--ay": "48px", "--ay-sm": "16px" }}><CalendarioPrazo/></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="section g2" id="recursos" aria-labelledby="recursos-h">
        <div className="wrap">
          <div className="group">
            <div className="section-head">
              <h2 id="recursos-h">Recursos para a equipe que atende. <span className="muted">Responsáveis, avisos, notas e anexos.</span></h2>
            </div>
            <div className="grid">
              <article className="card card--row card--open m-nolift span-6">
                <h3>Separa a dúvida do problema</h3>
                <p>A dúvida vai para a Project Manager do cliente. O problema vira chamado, com o Encarregado.</p>
                <div className="panel" data-fx="silk-folds" data-fx-seed="11" data-fx-params='{"speed":0,"drift":0}' data-fx-palette={PALETA_SAGE}>
                  <div className="dg" data-diagram={CANAIS}/>
                </div>
              </article>
              <article className="card card--row card--open m-nolift span-6">
                <h3>Avisa antes de o prazo vencer</h3>
                <p>O responsável recebe o aviso no sistema e por e-mail quando o prazo aperta, e outro se ele vencer.</p>
                <div className="panel" data-fx="silk-folds" data-fx-seed="23" data-fx-params='{"speed":0,"drift":0}' data-fx-palette={PALETA_SAGE}>
                  <div className="stage stage--fade-b">
                    <div className="at-rise fit" style={{ "--fit-max": "380px", "--ax": "max(24px, 50% - 190px)", "--ay": "calc(100% - 180px)", "--ay-sm": "calc(100% - 180px)" }}>
                      <div className="ui ui-notify" data-ui="notify">
                        <ul className="ui-notify__list" data-notify-list="">
                          <li className="ui-note"><span className="ui-note__ico"><Clock size={16} strokeWidth={1.5} aria-hidden="true"/></span><span className="ui-note__text"><span className="ui-note__title">#1040 vence em 6 horas<time>agora</time></span><span className="ui-note__body">Boleto com valor errado</span></span><span className="ui-btn ui-btn--sm ui-note__btn">Abrir</span></li>
                          <li className="ui-note"><span className="ui-avatar ui-note__av" data-tone="1">BC</span><span className="ui-note__text"><span className="ui-note__title">Bruna respondeu o #1042<time>4 min</time></span><span className="ui-note__body">A resposta veio por e-mail</span></span></li>
                          <li className="ui-note"><span className="ui-note__ico"><svg className="ui-icon" viewBox="0 0 16 16"><path d="m3.5 8.4 2.8 2.8 6.2-6.4"/></svg></span><span className="ui-note__text"><span className="ui-note__title">Lúcia confirmou o #1036<time>12 min</time></span><span className="ui-note__body">Dúvida sobre o convite</span></span></li>
                        </ul>
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </div>
          <div className="grid">
            <article className="card card--row card--open m-nolift span-6">
              <h3>Pede a nota quando o chamado termina</h3>
              <p>O cliente avalia o atendimento e responde ao NPS. O resultado sai nos relatórios, por atendente.</p>
              <div className="panel" data-fx="silk-folds" data-fx-seed="37" data-fx-params='{"speed":0,"drift":0}' data-fx-palette={PALETA_SAGE}>
                <div className="stage stage--fade-b">
                  <div className="at-corner" style={{ "--ax": "32px", "--ay": "40px" }}>
                    <div className="ui ui-panel ui-stat" data-ui="stat" data-from="59" data-to="64" data-suffix="">
                      <div className="ui-stat__head">
                        <div className="ui-stat__top">
                          <span className="ui-stat__label">NPS dos chamados resolvidos</span>
                          <span className="ui-stat__range">30 dias<svg className="ui-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 6.5 3.5 3.5 3.5-3.5"/></svg></span>
                        </div>
                        <div className="ui-stat__line">
                          <span className="ui-stat__num" data-stat-num="">64</span>
                          <span className="ui-chip ui-chip--plain ui-stat__delta"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 9.5v-7M3 5.5l3-3 3 3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>5 pts</span>
                          <span className="ui-stat__sub">contra os 30 dias anteriores</span>
                        </div>
                      </div>
                      <div className="ui-stat__chart">
                        <svg className="ui-stat__svg" viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden="true">
                          <path className="ui-stat__grid" d="M0 30.5H400M0 60.5H400M0 90.5H400"/>
                          <path className="ui-stat__cover" fillRule="evenodd" d=""/>
                          <g className="ui-stat__bars"><rect rx="3" x="0.00" y="49.04" width="21.14" height="70.96"/><rect rx="3" x="29.14" y="40.86" width="21.14" height="79.14"/><rect rx="3" x="58.29" y="44.95" width="21.14" height="75.05"/><rect rx="3" x="87.43" y="36.76" width="21.14" height="83.24"/><rect rx="3" x="116.57" y="42.22" width="21.14" height="77.78"/><rect rx="3" x="145.71" y="34.04" width="21.14" height="85.96"/><rect rx="3" x="174.86" y="38.13" width="21.14" height="81.87"/><rect rx="3" x="204.00" y="29.94" width="21.14" height="90.06"/><rect rx="3" x="233.14" y="35.40" width="21.14" height="84.60"/><rect rx="3" x="262.29" y="25.85" width="21.14" height="94.15"/><rect rx="3" x="291.43" y="31.31" width="21.14" height="88.69"/><rect rx="3" x="320.57" y="23.12" width="21.14" height="96.88"/><rect rx="3" x="349.71" y="27.21" width="21.14" height="92.79"/><rect rx="3" x="378.86" y="16.30" width="21.14" height="103.70"/></g>
                        </svg>
                        <div className="ui-stat__axis" aria-hidden="true"><span>13 nov</span><span>28 nov</span><span>Hoje</span></div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </article>
            <article className="card card--row card--open m-nolift span-6">
              <h3>Junta o print e o vídeo ao chamado</h3>
              <p>O cliente manda a tela do erro junto com o pedido. O link para baixar cada arquivo vale 5 minutos.</p>
              <div className="panel" data-fx="silk-folds" data-fx-seed="41" data-fx-params='{"speed":0,"drift":0}' data-fx-palette={PALETA_SAGE}>
                <div className="stage stage--fade-br">
                  <div className="at-corner wide" style={{ "--w": "680px", "--ax": "32px", "--ay": "40px" }}>
                    <div className="ui ui-files" data-ui="files" data-reading="Enviando {n} de {total}">
                      <ul className="ui-files__grid">
                        {ANEXOS.map(([icone, nome, tipo]) => (<li key={nome} className="ui-file is-done">
                            <span className="ui-file__icon"><img loading="lazy" decoding="async" width="24" height="24" alt="" data-icon={icone} src={`${BASE}taste/icons/${icone}.svg`}/></span>
                            <span className="ui-file__name">{nome}</span>
                            <span className="ui-file__kind">{tipo}</span>
                            <span className="ui-file__bar"><i/></span>
                            <span className="ui-file__check">{CHECK}</span>
                          </li>))}
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section className="section bg-band" id="nota" data-moment="letters-assemble" aria-labelledby="nota-h">
        <div className="wrap">
          <h2 className="mo-la__type" id="nota-h">Nota interna fica na equipe</h2>
          <p className="mo-la__sub">O cliente acompanha a conversa e o status. O que a equipe combina na nota interna não chega até ele, nem pela API.</p>
        </div>
      </section>

      <section className="section" id="limites" aria-labelledby="limites-h">
        <div className="wrap">
          <div className="grid grid--top">
            <div className="span-5 stack-4">
              <h2 id="limites-h">O que o ClivDesk não faz</h2>
              <p>Quatro limites para conferir antes de começar.</p>
              <ChamadoFechado/>
            </div>
            <div className="faq span-6 start-7">
              <div className="faq__item"><h3>Ler o seu WhatsApp</h3><p>O cliente abre o chamado pela tela. Os avisos chegam por e-mail, e a resposta que ele manda por lá entra no chamado.</p></div>
              <div className="faq__item"><h3>Reabrir chamado</h3><p>Se o problema voltar, o cliente abre um novo contato. O chamado antigo continua no histórico.</p></div>
              <div className="faq__item"><h3>Deixar o cliente marcar “urgente”</h3><p>A prioridade vem da categoria do chamado, e quem define a categoria é a sua empresa.</p></div>
              <div className="faq__item"><h3>Aceitar cadastro aberto</h3><p>Cada pessoa entra por um convite de e-mail, que vale 7 dias.</p></div>
            </div>
          </div>
        </div>
      </section>

      <section className="section section--faq" id="perguntas" aria-labelledby="perguntas-h">
        <div className="wrap">
          <div className="grid grid--top">
            <div className="span-5 stack-4">
              <h2 id="perguntas-h">Perguntas frequentes</h2>
              <p>Acesso, privacidade, equipe e preço.</p>
              <ConviteCliente/>
            </div>
            <div className="faq span-6 start-7">
              <div className="faq__item"><h3>Como o meu cliente entra?</h3><p>Pelo convite que você manda por e-mail. No link, ele cria a senha, e na primeira vez informa o CNPJ da empresa.</p></div>
              <div className="faq__item"><h3>Um cliente vê o chamado do colega?</h3><p>Não. Cada pessoa vê os chamados que abriu. Os que a sua equipe abre em nome da empresa aparecem para todos os clientes dela.</p></div>
              <div className="faq__item"><h3>E quando alguém sai da minha equipe?</h3><p>Os chamados abertos dessa pessoa são distribuídos de novo, e os contatos voltam para a Project Manager de cada cliente.</p></div>
              <div className="faq__item"><h3>Posso mudar os prazos?</h3><p>Sim. Prazos, horário de atendimento, feriados, categorias e filas são de cada empresa.</p></div>
              <div className="faq__item"><h3>Dá para ligar a outro sistema?</h3><p>Sim, por uma API. O envio automático de avisos para outros sistemas ainda não existe.</p></div>
              <div className="faq__item"><h3>Quanto custa?</h3><p>Preço sob consulta. O Grupo Silva é a primeira empresa a usar o ClivDesk.</p></div>
            </div>
          </div>
        </div>
      </section>
    </>);
});

/**
 * @param ir                navega para outra tela pública ({ nome: ... })
 * @param aviso             aviso para mostrar no topo do hero (ex.: sessão encerrada)
 * @param aoVoltar          volta ao sistema (quando já há sessão)
 * @param rodape            conteúdo extra no rodapé (atalho do SSO no ambiente local)
 */
export function Landing({ ir, aviso, aoVoltar, rodape }) {
    const pronto = useKitTaste();

    return (<div className="cd-landing" style={pronto ? undefined : { visibility: "hidden" }}>
      <header className="nav nav--centre">
        <div className="wrap nav__bar">
          <a className="skip-link" href="#top">Pular para o conteúdo</a>
          <a className="nav__logo" href="#top" aria-label="ClivDesk, início"><Logo/></a>
          <nav className="nav__links" aria-label="Principal">
            {aoVoltar && <div className="nav__item"><button type="button" className="nav__link" onClick={aoVoltar}>Voltar ao sistema</button></div>}
            <div className="nav__item">
              <a className="nav__link" href="#grupo">Recursos <svg className="chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg></a>
              <div className="nav__menu">
                <div className="wrap grid">
                  <div className="menu-col span-3">
                    <p className="t-label">Atendimento</p>
                    <a href="#fila">Fila de chamados<span>O que vence primeiro</span></a>
                    <a href="#prazos">Prazos<span>Em horas úteis</span></a>
                    <a href="#nota">Nota interna<span>Fica só com a equipe</span></a>
                  </div>
                  <div className="menu-col span-3">
                    <p className="t-label">Equipe</p>
                    <a href="#recursos">Contatos e chamados<span>Quem responde cada um</span></a>
                    <a href="#recursos">Avisos de prazo<span>No sistema e por e-mail</span></a>
                    <a href="#recursos">Satisfação<span>Nota e NPS por chamado</span></a>
                  </div>
                  <div className="menu-col span-3">
                    <p className="t-label">Dúvidas</p>
                    <a href="#perguntas">Perguntas frequentes<span>Acesso, equipe e preço</span></a>
                    <a href="#limites">Limites<span>O que o ClivDesk não faz</span></a>
                  </div>
                </div>
              </div>
            </div>
            {/* As três entradas ficam à vista no meio da barra (pedido do usuário); no celular, na folha do menu. */}
            <div className="nav__item"><LinkTela ir={ir} tela={{ nome: "entrar-cliente" }} href="/entrar" className="nav__link">Entrar como cliente</LinkTela></div>
            <div className="nav__item"><LinkTela ir={ir} tela={{ nome: "entrar-colaborador" }} href="/entrar/colaborador" className="nav__link">Entrar como colaborador</LinkTela></div>
            <div className="nav__item"><LinkTela ir={ir} tela={{ nome: "entrar-empresa" }} href="/entrar/empresa" className="nav__link">Entrar como empresa</LinkTela></div>
          </nav>
          {/* Sem cadastro público (decisão 0018): a área de ações fica vazia; as entradas estão no meio da barra. */}
          <div className="nav__actions"/>
          <button className="nav__toggle" type="button" aria-expanded="false" aria-label="Menu">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 5h14M2 13h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>
          </button>
        </div>
      </header>

      <main id="top">
        <section className="hero hero--collage" data-enter="" aria-labelledby="hero-h">
          <div className="wrap">
            <div className="hero-text grid hero__grid">
              <div className="hero__text span-5">
                {aviso && <p className="hero-notice" role="status">{aviso}</p>}
                <h1 id="hero-h">Sistema de <mark className="cd-marca-texto">chamados</mark> para quem atende empresas</h1>
                <p className="hero__lead">O pedido que hoje se perde no grupo de WhatsApp ganha número, responsável e um prazo de 24, 48 ou 72 horas úteis. O cliente acompanha até o fim.</p>
                <div className="btn-row">
                  <LinkTela ir={ir} tela={{ nome: "entrar-empresa" }} href="/entrar/empresa" className="btn btn--primary">Entrar como empresa<Seta/></LinkTela>
                  <LinkTela ir={ir} tela={{ nome: "entrar-colaborador" }} href="/entrar/colaborador" className="btn btn--secondary">Entrar como colaborador</LinkTela>
                  <LinkTela ir={ir} tela={{ nome: "entrar-cliente" }} href="/entrar" className="btn btn--secondary">Entrar como cliente</LinkTela>
                </div>
                <p className="hero__proof">Acesso só por convite de e-mail.</p>
              </div>
              <div className="hero__art span-6 start-7" role="img" aria-label="Fila do ClivDesk com seis chamados e o resumo do chamado 1042, resolvido dentro do prazo" data-fx="fluted-glass" data-fx-seed="31" data-fx-params='{"speed":0.03,"calm":0.5}' data-fx-palette={PALETA_SAGE}>
                <div className="ly-piece ly-piece--main" aria-hidden="true"><JanelaFila linhas={FILA_HERO}/></div>
                <div className="ly-piece ly-piece--note" aria-hidden="true" data-ly-steps="700">
                  <div className="ui ui-panel cd-resumo">
                    <div className="cd-resumo__topo"><b>Chamado #1042</b><span className="ui-win__st cd-st-dia" data-step="" data-step-at="4">Resolvido</span></div>
                    <p className="cd-resumo__linha" data-step=""><Clock size={14} strokeWidth={1.5}/><span>Intermediário: <b>48 horas úteis</b></span></p>
                    <p className="cd-resumo__linha" data-step=""><PauseCircle size={14} strokeWidth={1.5}/><span>Pausado 3 h em Aguardando cliente</span></p>
                    <p className="cd-resumo__linha" data-step=""><CheckCircle2 size={14} strokeWidth={1.5}/><span>Resolvido com <b>9 h de folga</b></span></p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
        <Corpo/>
      </main>

      <footer className="footer closing footer--statement" id="contact" aria-labelledby="close-h">
        <div className="wrap">
          <div className="closing__cta close--word">
            <div className="section-head--split">
              <div><h2 id="close-h">Tire o suporte do grupo de WhatsApp</h2><p className="t-lead">O Grupo Silva cadastra a sua empresa pelo CNPJ e manda o convite ao responsável. Ele convida a equipe e os clientes.</p></div>
              <LinkTela ir={ir} tela={{ nome: "entrar-empresa" }} href="/entrar/empresa" className="btn btn--primary">Entrar como empresa<Seta/></LinkTela>
            </div>
            <p className="close__word" aria-hidden="true">ClivDesk</p>
          </div>
          <div className="closing__links">
            <div className="grid">
              <div className="span-4 stack-4">
                <a className="nav__logo" href="#top" aria-label="ClivDesk, início"><Logo/></a>
                <p className="footer__lede">Um produto GS, do Grupo Silva.</p>
              </div>
              <div className="span-2 start-9 footer__col"><h3>Produto</h3><ul>
                <li><a href="#fila">Fila</a></li>
                <li><a href="#prazos">Prazos</a></li>
                <li><a href="#recursos">Recursos</a></li>
                <li><a href="#perguntas">Perguntas</a></li>
              </ul></div>
              <div className="span-2 start-11 footer__col"><h3>Acesso</h3><ul>
                <li><LinkTela ir={ir} tela={{ nome: "entrar-cliente" }} href="/entrar">Entrar como cliente</LinkTela></li>
                <li><LinkTela ir={ir} tela={{ nome: "entrar-colaborador" }} href="/entrar/colaborador">Entrar como colaborador</LinkTela></li>
                <li><LinkTela ir={ir} tela={{ nome: "entrar-empresa" }} href="/entrar/empresa">Entrar como empresa</LinkTela></li>
              </ul></div>
            </div>
            <div className="footer__legal">
              <span>© 2026 Grupo Silva &nbsp; <LinkTela ir={ir} tela={{ nome: "termos" }} href="/termos">Termos de uso e privacidade</LinkTela></span>
              {rodape}
            </div>
          </div>
        </div>
      </footer>
    </div>);
}

/** Termos de uso e política de privacidade: texto ainda em aprovação (pergunta em aberto 6 do memo). */
export function Termos({ voltar }) {
    return (<main className="publico-centro">
      <section className="publico-cartao">
        <h1>Termos de uso e política de privacidade</h1>
        <p>O texto dos termos de uso e da política de privacidade está em aprovação e será publicado aqui.</p>
        <p className="discreto">Seus dados de acesso (nome, e-mail e o registro de cada entrada) são usados só para o atendimento. A senha fica no serviço de login e nunca é guardada pelo sistema.</p>
        <button type="button" className="botao-secundario" onClick={voltar}>Voltar</button>
      </section>
    </main>);
}
