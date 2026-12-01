// Estrutura do sistema para o time: menu lateral, barra superior, busca global, status e alertas.
import { useEffect, useMemo, useState } from "react";
import type { Pagina, Ticket } from "../api/tipos";
import { Sino } from "../componentes/notificacoes";
import { type Tela, useSuporte } from "../contexto";
import { Icone } from "./icones";

type Item = { rotulo: string; tela: Tela; perm?: string; modulo?: string; contador?: "chats" | "semResp" };
type Grupo = { id: string; rotulo: string; icone: string; tela?: Tela; perm?: string; modulo?: string; secoes?: { titulo?: string; itens: Item[] }[] };

// Atendente (sem chamados.ver_todos) vê um menu enxuto: o que é dele e o que precisa de ação.
// Visões de acompanhamento (resolvidos, fechados, prioridades, kanban) ficam para supervisão.
export const MENU: Grupo[] = [
  { id: "inicio", rotulo: "Início", icone: "inicio", tela: { nome: "inicio" }, modulo: "inicio" },
  { id: "chamados", rotulo: "Chamados", icone: "chamados", secoes: [
    { titulo: "Situação", itens: [
      { rotulo: "Todos os abertos", tela: { nome: "chamados", preset: "abertos" } },
      { rotulo: "Aguardando atendente", tela: { nome: "chamados", preset: "sem-responsavel" }, contador: "semResp" },
      { rotulo: "Em atendimento", tela: { nome: "chamados", preset: "em_atendimento" } },
      { rotulo: "Aguardando cliente", tela: { nome: "chamados", preset: "aguardando_cliente" } },
      { rotulo: "Resolvidos", tela: { nome: "chamados", preset: "resolvido" }, perm: "chamados.ver_todos" },
      { rotulo: "Fechados", tela: { nome: "chamados", preset: "fechado" }, perm: "chamados.ver_todos" },
    ] },
    { titulo: "Prazos", itens: [
      { rotulo: "Prazo vencido", tela: { nome: "chamados", preset: "vencido" } },
      { rotulo: "Perto de vencer", tela: { nome: "chamados", preset: "alerta" }, perm: "chamados.ver_todos" },
    ] },
    { titulo: "Prioridade", itens: [
      { rotulo: "Urgente", tela: { nome: "chamados", preset: "urgente" }, perm: "chamados.ver_todos" },
      { rotulo: "Alta", tela: { nome: "chamados", preset: "alta" }, perm: "chamados.ver_todos" },
    ] },
    { titulo: "Visões", itens: [
      { rotulo: "Filas de atendimento", tela: { nome: "fila" } },
      { rotulo: "Quadro (kanban)", tela: { nome: "kanban" }, perm: "chamados.ver_todos" },
    ] },
  ] },
  { id: "meus", rotulo: "Meus chamados", icone: "meus", secoes: [{ itens: [
    { rotulo: "Em aberto", tela: { nome: "chamados", preset: "meus" } },
    { rotulo: "Aguardando cliente", tela: { nome: "chamados", preset: "meus-aguardando" } },
    { rotulo: "Resolvidos", tela: { nome: "chamados", preset: "meus-resolvidos" } },
  ] }] },
  { id: "chat", rotulo: "Chat ao vivo", icone: "chat", modulo: "chat", perm: "chat.atender", secoes: [{ itens: [
    { rotulo: "Atendimento", tela: { nome: "chat" }, contador: "chats" },
    { rotulo: "Histórico", tela: { nome: "chat-historico" } },
    { rotulo: "Equipe e pausas", tela: { nome: "chat-equipe" }, perm: "chat.supervisionar" },
  ] }] },
  { id: "clientes", rotulo: "Clientes", icone: "clientes", modulo: "clientes", perm: "clientes.ver", secoes: [{ itens: [
    { rotulo: "Clientes", tela: { nome: "clientes" } },
    { rotulo: "Empresas", tela: { nome: "empresas" } },
    { rotulo: "Importar clientes", tela: { nome: "importar" }, perm: "clientes.editar" },
  ] }] },
  { id: "satisfacao", rotulo: "Satisfação", icone: "satisfacao", secoes: [{ itens: [
    { rotulo: "Avaliações", tela: { nome: "avaliacoes" }, perm: "satisfacao.ver", modulo: "avaliacoes" },
    { rotulo: "Chatbots", tela: { nome: "chatbots" }, perm: "chatbot.editar", modulo: "chatbots" },
  ] }] },
  { id: "relatorios", rotulo: "Relatórios", icone: "relatorios", modulo: "relatorios", perm: "relatorios.ver", secoes: [{ itens: [
    { rotulo: "Indicadores (KPIs)", tela: { nome: "indicadores" } },
    { rotulo: "Relatórios", tela: { nome: "relatorios" } },
    { rotulo: "Relatórios personalizados", tela: { nome: "personalizados" } },
    { rotulo: "Exportar dados", tela: { nome: "exportar" }, perm: "relatorios.exportar" },
  ] }] },
  { id: "artigos", rotulo: "Base de conhecimento", icone: "artigos", tela: { nome: "artigos" }, modulo: "artigos" },
  { id: "admin", rotulo: "Administração", icone: "admin", secoes: [
    { titulo: "Equipe", itens: [
      { rotulo: "Usuários e acessos", tela: { nome: "admin", secao: "equipe" }, perm: "admin.equipe", modulo: "equipe" },
      { rotulo: "Papéis e permissões", tela: { nome: "admin", secao: "papeis" }, perm: "admin.equipe", modulo: "papeis" },
    ] },
    { titulo: "Estrutura", itens: [
      { rotulo: "Filas", tela: { nome: "admin", secao: "filas" }, perm: "admin.estrutura" },
      { rotulo: "Categorias", tela: { nome: "admin", secao: "categorias" }, perm: "admin.estrutura" },
      { rotulo: "Prazos (SLA)", tela: { nome: "admin", secao: "sla" }, perm: "admin.estrutura" },
      { rotulo: "Horários e feriados", tela: { nome: "admin", secao: "calendarios" }, perm: "admin.estrutura" },
      { rotulo: "Respostas padrão", tela: { nome: "admin", secao: "respostas" }, perm: "admin.estrutura" },
    ] },
    { titulo: "Conta e sistema", itens: [
      { rotulo: "Configurações da conta", tela: { nome: "admin", secao: "dados" }, perm: "admin.conta", modulo: "conta" },
      { rotulo: "Configurações gerais", tela: { nome: "admin", secao: "geral" }, perm: "admin.estrutura" },
    ] },
  ] },
];

/** Tela corresponde ao item? (mesmo nome e mesmo preset/seção). */
const igual = (a: Tela, b: Tela) => a.nome === b.nome && (a.preset ?? "") === (b.preset ?? "") && (b.secao === undefined || a.secao === b.secao);

export function Shell({ children }: { children: React.ReactNode }) {
  const { me, api, tela, navegar, ir, pode, temModulo } = useSuporte();
  const demo = !!me.demonstracao;
  const [aberto, setAberto] = useState<Record<string, boolean>>({ chamados: true });
  const [menuMovel, setMenuMovel] = useState(false);
  const [busca, setBusca] = useState("");
  const [contadores, setContadores] = useState<{ chats_espera: number; sem_responsavel: number }>({ chats_espera: 0, sem_responsavel: 0 });
  const [status, setStatus] = useState(me.status ?? "online");
  const [motivo, setMotivo] = useState<string | null>(null);
  const [menuStatus, setMenuStatus] = useState(false);

  useEffect(() => {
    if (!temModulo("inicio")) return;
    const carregar = () => api.get<{ contadores: { chats_espera: number; sem_responsavel: number } }>("/inicio/contadores").then((r) => setContadores(r.contadores)).catch(() => undefined);
    carregar();
    const t = setInterval(carregar, 10_000);
    return () => clearInterval(t);
  }, [api, me]); // eslint-disable-line react-hooks/exhaustive-deps

  const visivel = (perm?: string, modulo?: string) => temModulo(modulo) && (!perm || pode(perm));
  const menu = useMemo(() => MENU.filter((g) => visivel(g.perm, g.modulo)).map((g) => ({
    ...g, secoes: g.secoes?.map((s) => ({ ...s, itens: s.itens.filter((i) => visivel(i.perm, i.modulo)) })).filter((s) => s.itens.length),
  })).filter((g) => g.tela || g.secoes?.length), [demo, me]); // eslint-disable-line react-hooks/exhaustive-deps

  const resultados = useMemo(() => {
    const t = busca.trim().toLowerCase();
    if (t.length < 2) return [];
    return menu.flatMap((g) => (g.tela ? [{ rotulo: g.rotulo, tela: g.tela, grupo: "" }] : g.secoes!.flatMap((s) => s.itens.map((i) => ({ rotulo: i.rotulo, tela: i.tela, grupo: g.rotulo })))))
      .filter((x) => `${x.grupo} ${x.rotulo}`.toLowerCase().includes(t)).slice(0, 8);
  }, [busca, menu]);

  async function buscarChamado(e: React.FormEvent) {
    e.preventDefault();
    const n = busca.trim().replace(/^#/, "");
    if (/^\d+$/.test(n)) {
      const r = await api.get<Pagina<Ticket>>(`/tickets?busca=${n}&por_pagina=1`).catch(() => null);
      if (r?.dados[0]) { setBusca(""); ir({ nome: "detalhe", id: r.dados[0].id }); return; }
    }
    if (resultados[0]) { setBusca(""); navegar(resultados[0].tela); }
  }

  async function mudarStatus(novo: "online" | "pausa" | "offline", m?: string) {
    setMenuStatus(false);
    try {
      await api.put("/me/status", { status: novo, motivo: m });
      setStatus(novo); setMotivo(m ?? null);
    } catch { /* API real ainda não tem status */ }
  }

  const contador = (c?: "chats" | "semResp") => {
    const v = c === "chats" ? contadores.chats_espera : c === "semResp" ? contadores.sem_responsavel : 0;
    return v ? <span className="menu-contador">{v}</span> : null;
  };
  const ativoNoGrupo = (g: Grupo) => (g.tela ? igual(tela, g.tela) : g.secoes?.some((s) => s.itens.some((i) => igual(tela, i.tela))));
  const STATUS_TEXTO = { online: "Online", pausa: "Em pausa", offline: "Offline" };

  return (
    <div className={`sistema ${menuMovel ? "menu-aberto" : ""}`}>
      <aside className="lateral-menu" aria-label="Menu principal">
        <div className="marca-sistema">
          {me.conta.marca_logo_url ? <img src={me.conta.marca_logo_url} alt="" height={26} /> : <span className="marca-simbolo" aria-hidden="true">GS</span>}
          <span><strong>{me.conta.nome.replace(" (demonstração)", "")}</strong><small>Central de suporte</small></span>
        </div>
        <button type="button" className="botao-novo" onClick={() => { setMenuMovel(false); navegar({ nome: "abrir" }); }}>
          <Icone nome="mais" /> Novo chamado
        </button>
        <nav>
          <ul className="menu-raiz">
            {menu.map((g) => (
              <li key={g.id} className={ativoNoGrupo(g) ? "grupo-ativo" : ""}>
                {g.tela ? (
                  <button type="button" className={`menu-grupo ${igual(tela, g.tela) ? "ativo" : ""}`} aria-current={igual(tela, g.tela) ? "page" : undefined}
                    onClick={() => { setMenuMovel(false); navegar(g.tela!); }}>
                    <Icone nome={g.icone} /> <span>{g.rotulo}</span>
                  </button>
                ) : (
                  <>
                    <button type="button" className="menu-grupo" aria-expanded={!!aberto[g.id]} onClick={() => setAberto((a) => ({ ...a, [g.id]: !a[g.id] }))}>
                      <Icone nome={g.icone} /> <span>{g.rotulo}</span>
                      {g.id === "chat" && contador("chats")}
                      <span className={`menu-seta ${aberto[g.id] ? "girada" : ""}`}><Icone nome="seta" tamanho={14} /></span>
                    </button>
                    {aberto[g.id] && g.secoes!.map((s, k) => (
                      <div key={k} className="menu-secao">
                        {s.titulo && <span className="menu-secao-titulo">{s.titulo}</span>}
                        <ul>
                          {s.itens.map((i) => (
                            <li key={i.rotulo}>
                              <button type="button" className={`menu-item ${igual(tela, i.tela) ? "ativo" : ""}`} aria-current={igual(tela, i.tela) ? "page" : undefined}
                                onClick={() => { setMenuMovel(false); navegar(i.tela); }}>
                                {i.rotulo}{contador(i.contador)}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </>
                )}
              </li>
            ))}
          </ul>
        </nav>
      </aside>

      <div className="sistema-corpo">
        <header className="topo">
          <button type="button" className="botao-icone so-movel" aria-label="Abrir menu" onClick={() => setMenuMovel(!menuMovel)}><Icone nome="menu" /></button>
          <form className="busca-global" onSubmit={buscarChamado} role="search">
            <Icone nome="busca" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar menus ou #número do chamado…" aria-label="Busca global" />
            {resultados.length > 0 && (
              <ul className="busca-resultados">
                {resultados.map((r) => (
                  <li key={r.grupo + r.rotulo}><button type="button" onClick={() => { setBusca(""); navegar(r.tela); }}>
                    {r.grupo && <span className="discreto">{r.grupo} › </span>}{r.rotulo}
                  </button></li>
                ))}
              </ul>
            )}
          </form>
          <span className="espaco" />
          {temModulo("chat") && pode("chat.atender") && (
            <button type="button" className="botao-icone" aria-label={`Chat ao vivo: ${contadores.chats_espera} na fila`} title="Chat ao vivo" onClick={() => navegar({ nome: "chat" })}>
              <Icone nome="chat" />{contadores.chats_espera > 0 && <span className="contador">{contadores.chats_espera}</span>}
            </button>
          )}
          <Sino />
          <div className="status-usuario">
            <button type="button" className="botao-avatar" aria-haspopup="menu" aria-expanded={menuStatus} onClick={() => setMenuStatus(!menuStatus)}>
              <span className="avatar" aria-hidden="true">{me.usuario?.nome.split(" ").map((p) => p[0]).slice(0, 2).join("")}</span>
              <span className={`ponto-status st-${status}`} aria-hidden="true" />
              <span className="avatar-texto"><strong>{me.usuario?.nome}</strong><small>{me.papel ?? me.perfil} · {STATUS_TEXTO[status]}{motivo ? ` (${motivo})` : ""}</small></span>
            </button>
            {menuStatus && (
              <div className="menu-flutuante" role="menu">
                <button type="button" role="menuitem" onClick={() => mudarStatus("online")}><span className="ponto-status st-online" /> Online</button>
                {["Almoço", "Reunião", "Treinamento", "Pausa rápida"].map((m) => (
                  <button key={m} type="button" role="menuitem" onClick={() => mudarStatus("pausa", m)}><span className="ponto-status st-pausa" /> Pausa: {m}</button>
                ))}
                <button type="button" role="menuitem" onClick={() => mudarStatus("offline")}><span className="ponto-status st-offline" /> Offline</button>
              </div>
            )}
          </div>
        </header>
        <main className="sistema-conteudo">{children}</main>
      </div>
      {menuMovel && <div className="sombra-menu" onClick={() => setMenuMovel(false)} />}
    </div>
  );
}
