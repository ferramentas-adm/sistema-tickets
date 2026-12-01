// Início do time e painel de indicadores (KPIs).
import { useState } from "react";
import type { Fila, Pagina, Ticket, Usuario } from "../api/tipos";
import type { Grafico, Kpi, Painel as TPainel } from "../api/tiposSistema";
import { Cabecalho, Carregando, EtiquetaSla, EtiquetaStatus, MensagemErro } from "../componentes/comuns";
import { useCarregar, useSuporte } from "../contexto";
import { tempoRestante } from "../util/formato";
import { formatar, GraficoView, KpiCard } from "./graficos";

export function Cartao({ titulo, subtitulo, children, acao }: { titulo: string; subtitulo?: string; children: React.ReactNode; acao?: React.ReactNode }) {
  return (
    <section className="cartao">
      <header className="cartao-topo">
        <div><h2>{titulo}</h2>{subtitulo && <p className="discreto">{subtitulo}</p>}</div>
        {acao}
      </header>
      {children}
    </section>
  );
}

/** Gráfico com alternância Gráfico ⇄ Tabela. */
export function GraficoComTabela({ g, titulo }: { g: Grafico; titulo: string }) {
  const [tabela, setTabela] = useState(false);
  const alternar = (
    <div className="alternador" role="group" aria-label="Visualização">
      <button type="button" aria-pressed={!tabela} onClick={() => setTabela(false)}>Gráfico</button>
      <button type="button" aria-pressed={tabela} onClick={() => setTabela(true)}>Tabela</button>
    </div>
  );
  return (
    <div className="grafico-bloco">
      <div className="grafico-bloco-topo">{alternar}</div>
      {!tabela ? <GraficoView grafico={g} titulo={titulo} /> : <TabelaDoGrafico g={g} />}
    </div>
  );
}

function TabelaDoGrafico({ g }: { g: Grafico }) {
  if (g.tipo === "mapa_calor") {
    return (
      <div className="tabela-rolagem"><table className="tabela tabela-relatorio">
        <thead><tr><th>Dia</th>{g.colunas.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>{g.linhas.map((l, i) => <tr key={l}><th>{l}</th>{g.valores[i].map((v, k) => <td key={k} className="num">{v}</td>)}</tr>)}</tbody>
      </table></div>
    );
  }
  return (
    <div className="tabela-rolagem"><table className="tabela tabela-relatorio">
      <thead><tr><th />{g.series.map((s) => <th key={s.nome} className="num">{s.nome}</th>)}</tr></thead>
      <tbody>{g.categorias.map((c, i) => <tr key={c + i}><th>{c}</th>{g.series.map((s) => <td key={s.nome} className="num">{formatar(s.valores[i])}{g.unidade === "%" ? "%" : ""}</td>)}</tr>)}</tbody>
    </table></div>
  );
}

export function Inicio() {
  const { api, me, navegar, ir } = useSuporte();
  const dados = useCarregar(() => api.get<{ kpis: Kpi[]; grafico: Grafico; contadores: Record<string, number> }>("/inicio"), []);
  const meus = useCarregar(() => api.get<Pagina<Ticket>>(`/tickets?responsavel_id=${me.usuario?.id}&situacao=abertos&por_pagina=6`), []);
  if (!dados.dados) return <div className="pagina">{dados.carregando ? <Carregando /> : <MensagemErro erro={dados.erro} aoTentar={dados.recarregar} />}</div>;
  const c = dados.dados.contadores;
  const atalhos: [string, number, () => void, string][] = [
    ["Meus em aberto", c.meus_abertos, () => navegar({ nome: "chamados", preset: "meus" }), ""],
    ["Aguardando o cliente", c.meus_aguardando, () => navegar({ nome: "chamados", preset: "meus-aguardando" }), ""],
    ["Sem responsável", c.sem_responsavel, () => navegar({ nome: "chamados", preset: "sem-responsavel" }), c.sem_responsavel ? "atencao" : ""],
    ["Prazo vencido", c.vencidos, () => navegar({ nome: "chamados", preset: "vencido" }), c.vencidos ? "critico" : ""],
    ["Fila do chat", c.chats_espera, () => navegar({ nome: "chat" }), c.chats_espera ? "atencao" : ""],
  ];
  return (
    <div className="pagina">
      <Cabecalho titulo={`Olá, ${me.usuario?.nome.split(" ")[0]}!`}>
        <span className="discreto">Resumo dos últimos 7 dias</span>
      </Cabecalho>
      <div className="atalhos">
        {atalhos.map(([r, v, fn, cls]) => (
          <button key={r} type="button" className={`atalho ${cls}`} onClick={fn}><strong>{v}</strong><span>{r}</span></button>
        ))}
      </div>
      <div className="grade-kpis">{dados.dados.kpis.map((k) => <KpiCard key={k.chave} k={k} />)}</div>
      <div className="grade-2">
        <Cartao titulo="Chamados criados × resolvidos" subtitulo="Últimos 14 dias">
          <GraficoComTabela g={dados.dados.grafico} titulo="Criados e resolvidos por dia" />
        </Cartao>
        <Cartao titulo="Meus chamados em aberto" acao={<button type="button" className="botao-link" onClick={() => navegar({ nome: "chamados", preset: "meus" })}>Ver todos</button>}>
          {meus.carregando && <Carregando />}
          <ul className="lista-compacta lista-chamados-mini">
            {meus.dados?.dados.map((t) => (
              <li key={t.id}>
                <button type="button" className="linha-mini" onClick={() => ir({ nome: "detalhe", id: t.id })}>
                  <span className="numero">#{t.numero}</span><span className="assunto">{t.assunto}</span>
                  <EtiquetaStatus status={t.status} /><EtiquetaSla ticket={t} texto={tempoRestante(t)} />
                </button>
              </li>
            ))}
            {meus.dados?.dados.length === 0 && <li className="discreto">Nenhum chamado em aberto com você. 🎉</li>}
          </ul>
        </Cartao>
      </div>
    </div>
  );
}

export function Indicadores() {
  const { api } = useSuporte();
  const [dias, setDias] = useState(30);
  const [fila, setFila] = useState("");
  const [atendente, setAtendente] = useState("");
  const apoio = useCarregar(async () => ({
    filas: (await api.get<{ dados: Fila[] }>("/filas")).dados,
    time: (await api.get<Pagina<Usuario>>("/usuarios?por_pagina=100")).dados.filter((u) => u.perfil !== "cliente"),
  }), []);
  const p = useCarregar(() => api.get<TPainel>(`/painel?dias=${dias}&fila_id=${fila}&atendente_id=${atendente}`), [dias, fila, atendente]);
  const STATUS = { online: "Online", pausa: "Em pausa", offline: "Offline" };

  return (
    <div className="pagina">
      <Cabecalho titulo="Indicadores">
        <span className="discreto">Passe o mouse em cada indicador para ver como é calculado.</span>
      </Cabecalho>
      <div className="filtros-barra" role="group" aria-label="Filtros">
        <div className="alternador" role="group" aria-label="Período">
          {[7, 30, 90].map((d) => <button key={d} type="button" aria-pressed={dias === d} onClick={() => setDias(d)}>{d} dias</button>)}
        </div>
        <select aria-label="Fila" value={fila} onChange={(e) => setFila(e.target.value)}>
          <option value="">Todas as filas</option>{apoio.dados?.filas.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
        </select>
        <select aria-label="Atendente" value={atendente} onChange={(e) => setAtendente(e.target.value)}>
          <option value="">Toda a equipe</option>{apoio.dados?.time.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
        </select>
      </div>
      {p.carregando && !p.dados && <Carregando />}
      <MensagemErro erro={p.erro} aoTentar={p.recarregar} />
      {p.dados && (
        <>
          <h2 className="titulo-secao">Chamados</h2>
          <div className="grade-kpis">{p.dados.kpis.filter((k) => ["criados", "resolvidos", "backlog", "sla", "tmpr", "tmr", "fcr", "reabertura", "escalacao"].includes(k.chave)).map((k) => <KpiCard key={k.chave} k={k} />)}</div>
          <h2 className="titulo-secao">Satisfação, chat e autoatendimento</h2>
          <div className="grade-kpis">{p.dados.kpis.filter((k) => ["csat", "nota", "nps", "tme", "tma", "abandono", "deflexao"].includes(k.chave)).map((k) => <KpiCard key={k.chave} k={k} />)}</div>
          <div className="grade-2">
            <Cartao titulo="Criados × resolvidos" subtitulo="Se a linha de criados fica acima por muitos dias, a fila está crescendo."><GraficoComTabela g={p.dados.criados_resolvidos} titulo="Criados e resolvidos" /></Cartao>
            <Cartao titulo="SLA cumprido por nível" subtitulo="% resolvidos dentro do prazo"><GraficoComTabela g={p.dados.sla_por_nivel} titulo="SLA por nível" /></Cartao>
            <Cartao titulo="Idade do backlog" subtitulo="Há quanto tempo os chamados abertos esperam"><GraficoComTabela g={p.dados.backlog_idade} titulo="Idade do backlog" /></Cartao>
            <Cartao titulo="Notas dos clientes" subtitulo="Avaliações de 1 a 5 (chamados e chats)"><GraficoComTabela g={p.dados.satisfacao} titulo="Distribuição das notas" /></Cartao>
            <Cartao titulo="Horários de pico" subtitulo="Chamados e chats por dia da semana e hora"><GraficoComTabela g={p.dados.horario_pico} titulo="Horários de pico" /></Cartao>
            <Cartao titulo="Assuntos que mais geram chamados"><GraficoComTabela g={p.dados.categorias} titulo="Categorias" /></Cartao>
          </div>
          <Cartao titulo="Produtividade da equipe" subtitulo={`Últimos ${dias} dias`}>
            <div className="tabela-rolagem">
              <table className="tabela tabela-relatorio">
                <thead><tr><th>Atendente</th><th>Status</th><th className="num">Em aberto</th><th className="num">Resolvidos</th><th className="num">TMR</th><th className="num">Nota média</th><th className="num">Chats agora</th></tr></thead>
                <tbody>{p.dados.equipe.map((u) => (
                  <tr key={u.id}><td>{u.nome}</td><td><span className={`ponto-status st-${u.status}`} /> {STATUS[u.status]}</td><td className="num">{u.abertos}</td>
                    <td className="num">{u.resolvidos}</td><td className="num">{formatar(u.tmr_horas, "horas")}</td><td className="num">{formatar(u.nota, "nota")}</td><td className="num">{u.chats_ativos}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </Cartao>
        </>
      )}
    </div>
  );
}
