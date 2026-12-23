// Estrutura do sistema para o time: menu lateral, barra superior, busca global, status e alertas.
import { useEffect, useMemo, useState } from "react";
import { rotuloPapel } from "../../../compartilhado/acesso.js";
import { PERMS_ADMINISTRACAO } from "../../../compartilhado/permissoes.js";
import { NomeEmpresa } from "../componentes/cnpj";
import { Logo } from "../componentes/marca";
import { Sino } from "../componentes/notificacoes";
import { BotaoSair, TrocaEmpresa } from "../componentes/trocaEmpresa";
import { useSuporte } from "../contexto";
import { Icone } from "./icones";
import { ChatsFlutuantes } from "./ChatsFlutuantes";

// Menu enxuto: Chamados é uma tela só (abas Sem responsável e Com responsável), com filtros e
// visualização (Lista ou Quadro) dentro dela. Indicadores, relatórios, avaliações e exportação ficam juntos em Relatórios.
// Chatbots e Equipe e pausas ficam em Configurações (não são para o operador).
// Configurações (engrenagem no topo) aparece para quem tem ao menos uma das permissões de gestão.
// `termos`: outras palavras que a busca do topo encontra.
export const MENU = [
    { id: "inicio", rotulo: "Início", icone: "inicio", tela: { nome: "inicio" }, modulo: "inicio" },
    { id: "chamados", rotulo: "Chamados", icone: "chamados", tela: { nome: "chamados" } },
    // Todo o time vê; respondem a PM do cliente, o Operador e quem recebeu o atendimento.
    { id: "contatos", rotulo: "Contatos", icone: "contatos", tela: { nome: "contatos" }, modulo: "contatos" },
    { id: "chat", rotulo: "Chat ao vivo", icone: "chat", modulo: "chat", perm: "chat.atender", secoes: [{ itens: [
                    { rotulo: "Atendimento", tela: { nome: "chat" }, contador: "chats" },
                    { rotulo: "Histórico", tela: { nome: "chat-historico" } },
                ] }] },
    { id: "clientes", rotulo: "Clientes", icone: "clientes", tela: { nome: "clientes" }, modulo: "clientes", perm: "clientes.ver" },
    // Quem entra no sistema: equipe, acessos de clientes e papéis (Acessos.jsx). Só o Operador.
    { id: "acessos", rotulo: "Acessos", icone: "acessos", tela: { nome: "acessos" }, modulo: "equipe", perm: "admin.equipe",
        termos: "equipe usuários colaboradores encarregados convites cargos papéis permissões" },
    { id: "relatorios", rotulo: "Relatórios", icone: "relatorios", tela: { nome: "relatorios" }, modulo: "relatorios", perm: "relatorios.ver" },
    { id: "artigos", rotulo: "FAQ", icone: "artigos", tela: { nome: "artigos" }, modulo: "artigos", termos: "base de conhecimento artigos perguntas ajuda" },
    // Configurações é um item só, na barra do topo: as seções ficam no menu interno da própria tela.
    { id: "admin", rotulo: "Configurações", icone: "admin", tela: { nome: "admin" }, termos: "administração",
        algumaPerm: PERMS_ADMINISTRACAO },
];

// Distribuição do menu (mesmo desenho do menu do cliente): Início sozinho, o dia a dia do suporte, a gestão e,
// no pé, só o FAQ. "Novo chamado" não fica aqui: é só do cliente, na tela Meus chamados.
const GRUPOS_MENU = [
    { id: "inicio", itens: ["inicio"] },
    { id: "suporte", rotulo: "Suporte", itens: ["clientes", "acessos", "contatos", "chamados", "chat"] },
    { id: "gestao", rotulo: "Gestão", itens: ["relatorios"] },
];
const ITENS_PE = ["artigos"];

/** Tela corresponde ao item? (mesmo nome e mesmo preset/seção). */
// As pastas dos clientes abrem por dentro da aba Clientes: o menu continua marcando ela.
const DENTRO_DE = { "pastas-clientes": "clientes" };
const igual = (a, b) => (DENTRO_DE[a.nome] ?? a.nome) === b.nome && (a.preset ?? "") === (b.preset ?? "") && (b.secao === undefined || a.secao === b.secao);

export function Shell({ children }) {
    const { me, api, tela, navegar, ir, pode, temModulo } = useSuporte();
    const demo = !!me.demonstracao;
    const [aberto, setAberto] = useState({}); // só o que a pessoa abriu ou fechou; sem escolha, abre o grupo da tela atual
    const [menuMovel, setMenuMovel] = useState(false);
    const [busca, setBusca] = useState("");
    const [contadores, setContadores] = useState({ chats_espera: 0, sem_responsavel: 0 });
    const [status, setStatus] = useState(me.status ?? "online");
    const [motivo, setMotivo] = useState(null);
    const [menuStatus, setMenuStatus] = useState(false);

    useEffect(() => {
        if (!temModulo("inicio"))
            return;
        const carregar = () => api.get("/inicio/contadores").then((r) => setContadores(r.contadores)).catch(() => undefined);
        carregar();
        const t = setInterval(carregar, 10_000);
        return () => clearInterval(t);
    }, [api, me]); // eslint-disable-line react-hooks/exhaustive-deps

    const visivel = (perm, modulo) => temModulo(modulo) && (!perm || pode(perm));
    const menu = useMemo(() => MENU.filter((g) => visivel(g.perm, g.modulo) && (!g.algumaPerm || g.algumaPerm.some((p) => pode(p)))).map((g) => ({
        ...g, secoes: g.secoes?.map((s) => ({ ...s, itens: s.itens.filter((i) => visivel(i.perm, i.modulo)) })).filter((s) => s.itens.length),
    })).filter((g) => g.tela || g.secoes?.length), [demo, me]); // eslint-disable-line react-hooks/exhaustive-deps

    const resultados = useMemo(() => {
        const t = busca.trim().toLowerCase();
        if (t.length < 2)
            return [];
        return menu.flatMap((g) => (g.tela ? [{ rotulo: g.rotulo, tela: g.tela, grupo: "", termos: g.termos }] : g.secoes.flatMap((s) => s.itens.map((i) => ({ rotulo: i.rotulo, tela: i.tela, grupo: g.rotulo })))))
            .filter((x) => `${x.grupo} ${x.rotulo} ${x.termos ?? ""}`.toLowerCase().includes(t)).slice(0, 8);
    }, [busca, menu]);

    async function buscarChamado(e) {
        e.preventDefault();
        const n = busca.trim().replace(/^#/, "");
        if (/^\d+$/.test(n)) {
            const r = await api.get(`/tickets?busca=${n}&por_pagina=1`).catch(() => null);
            if (r?.dados[0]) {
                setBusca("");
                ir({ nome: "detalhe", id: r.dados[0].id });
                return;
            }
        }
        if (resultados[0]) {
            setBusca("");
            navegar(resultados[0].tela);
        }
    }

    async function mudarStatus(novo, m) {
        setMenuStatus(false);
        try {
            await api.put("/me/status", { status: novo, motivo: m });
            setStatus(novo);
            setMotivo(m ?? null);
        }
        catch { /* API real ainda não tem status */ }
    }

    const contador = (c) => {
        const v = c === "chats" ? contadores.chats_espera : c === "semResp" ? contadores.sem_responsavel : 0;
        return v ? <span className="menu-contador">{v}</span> : null;
    };
    const ativoNoGrupo = (g) => (g.tela ? igual(tela, g.tela) : g.secoes?.some((s) => s.itens.some((i) => igual(tela, i.tela))));
    const estaAberto = (g) => aberto[g.id] ?? !!ativoNoGrupo(g);
    const abrir = (t) => { setMenuMovel(false); navegar(t); };
    const itemMenu = (g) => {
        if (g.tela) {
            const ativo = igual(tela, g.tela);
            return (<li key={g.id} className={ativo ? "grupo-ativo" : ""}>
                <button type="button" className={`menu-grupo ${ativo ? "ativo" : ""}`} aria-current={ativo ? "page" : undefined} onClick={() => abrir(g.tela)}>
                  <Icone nome={g.icone}/> <span>{g.rotulo}</span>
                </button>
              </li>);
        }
        const expandido = estaAberto(g);
        return (<li key={g.id} className={ativoNoGrupo(g) ? "grupo-ativo" : ""}>
            <button type="button" className="menu-grupo" aria-expanded={expandido} onClick={() => setAberto((a) => ({ ...a, [g.id]: !expandido }))}>
              <Icone nome={g.icone}/> <span>{g.rotulo}</span>
              {/* Aberto, o contador já aparece no item de dentro. */}
              {g.id === "chat" && !expandido && contador("chats")}
              <span className={`menu-seta ${expandido ? "girada" : ""}`}><Icone nome="seta" tamanho={16}/></span>
            </button>
            {expandido && g.secoes.map((s, k) => (<div key={k} className="menu-secao">
                {s.titulo && <span className="menu-secao-titulo">{s.titulo}</span>}
                <ul>
                  {s.itens.map((i) => (<li key={i.rotulo}>
                      <button type="button" className={`menu-item ${igual(tela, i.tela) ? "ativo" : ""}`} aria-current={igual(tela, i.tela) ? "page" : undefined} onClick={() => abrir(i.tela)}>
                        {i.rotulo}{contador(i.contador)}
                      </button>
                    </li>))}
                </ul>
              </div>))}
          </li>);
    };
    const itensDe = (ids) => ids.map((id) => menu.find((g) => g.id === id)).filter(Boolean);
    const pe = itensDe(ITENS_PE);
    const [config] = itensDe(["admin"]);
    const STATUS_TEXTO = { online: "Online", pausa: "Em pausa", offline: "Offline" };
    const nomeConta = me.conta.nome.replace(" (demonstração)", "");

    return (<div className={`sistema ${menuMovel ? "menu-aberto" : ""}`}>
      <aside className="lateral-menu" aria-label="Menu principal">
        <div className="marca-sistema">
          <Logo escuro/>
          {/* Perfil da empresa: nome de usuário em destaque e a razão social embaixo. */}
          <span className="marca-conta marca-conta-perfil">
            {me.conta.marca_logo_url && <img src={me.conta.marca_logo_url} alt="" height={20}/>}
            <NomeEmpresa nome={nomeConta} razaoSocial={me.conta.razao_social}/>
          </span>
        </div>
        <nav className="menu-areas" aria-label="Áreas">
          {GRUPOS_MENU.map((grupo) => ({ ...grupo, itens: itensDe(grupo.itens) })).filter((grupo) => grupo.itens.length).map((grupo) => (<div key={grupo.id} className="menu-areas-grupo">
              {grupo.rotulo && <span className="menu-areas-rotulo" id={`menu-${grupo.id}`}>{grupo.rotulo}</span>}
              <ul className="menu-raiz" aria-labelledby={grupo.rotulo ? `menu-${grupo.id}` : undefined}>{grupo.itens.map(itemMenu)}</ul>
            </div>))}
        </nav>
        {pe.length > 0 && (<div className="pe-lateral pe-lateral-linha">
            <ul className="menu-raiz">{pe.map(itemMenu)}</ul>
          </div>)}
      </aside>

      <div className="sistema-corpo">
        <header className="topo">
          <button type="button" className="botao-icone so-movel" aria-label="Abrir menu" onClick={() => setMenuMovel(!menuMovel)}><Icone nome="menu"/></button>
          <form className="busca-global" onSubmit={buscarChamado} role="search">
            <Icone nome="busca"/>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar menus ou #número do chamado…" aria-label="Busca global"/>
            {resultados.length > 0 && (<ul className="busca-resultados">
                {resultados.map((r) => (<li key={r.grupo + r.rotulo}><button type="button" onClick={() => { setBusca(""); navegar(r.tela); }}>
                    {r.grupo && <span className="discreto">{r.grupo} › </span>}{r.rotulo}
                  </button></li>))}
              </ul>)}
          </form>
          <span className="espaco"/>
          <TrocaEmpresa />
          {temModulo("chat") && pode("chat.atender") && (<button type="button" className="botao-icone" aria-label={`Chat ao vivo: ${contadores.chats_espera} na fila`} title="Chat ao vivo" onClick={() => navegar({ nome: "chat" })}>
              <Icone nome="chat"/>{contadores.chats_espera > 0 && <span className="contador">{contadores.chats_espera}</span>}
            </button>)}
          {config && (<button type="button" className="botao-config" aria-label={config.rotulo} title={config.rotulo} aria-current={igual(tela, config.tela) ? "page" : undefined} onClick={() => abrir(config.tela)}>
              <Icone nome={config.icone}/> <span>{config.rotulo}</span>
            </button>)}
          <Sino />
          <div className="status-usuario">
            <button type="button" className="botao-avatar" aria-haspopup="menu" aria-expanded={menuStatus} onClick={() => setMenuStatus(!menuStatus)}>
              <span className="avatar" aria-hidden="true">{me.usuario?.nome.split(" ").map((p) => p[0]).slice(0, 2).join("")}</span>
              <span className={`ponto-status st-${status}`} aria-hidden="true"/>
              <span className="avatar-texto"><strong>{me.usuario?.nome}</strong><small>{me.papel ? rotuloPapel(me.papel) : me.perfil} · {STATUS_TEXTO[status]}{motivo ? ` (${motivo})` : ""}</small></span>
            </button>
            {menuStatus && (<div className="menu-flutuante" role="menu">
                <div className="menu-perfil" role="presentation">
                  <NomeEmpresa nome={nomeConta} razaoSocial={me.conta.razao_social}/>
                  <small className="discreto">{me.usuario?.nome}{me.usuario?.email ? ` · ${me.usuario.email}` : ""}</small>
                </div>
                <button type="button" role="menuitem" onClick={() => mudarStatus("online")}><span className="ponto-status st-online"/> Online</button>
                {["Almoço", "Reunião", "Treinamento", "Pausa rápida"].map((m) => (<button key={m} type="button" role="menuitem" onClick={() => mudarStatus("pausa", m)}><span className="ponto-status st-pausa"/> Pausa: {m}</button>))}
                <button type="button" role="menuitem" onClick={() => mudarStatus("offline")}><span className="ponto-status st-offline"/> Offline</button>
                <BotaoSair className="menu-sair"/>
              </div>)}
          </div>
        </header>
        <main className="sistema-conteudo">{children}</main>
      </div>
      <ChatsFlutuantes />
      {menuMovel && <div className="sombra-menu" onClick={() => setMenuMovel(false)}/>}
    </div>);
}

