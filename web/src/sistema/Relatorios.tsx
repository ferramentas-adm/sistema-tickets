// Relatórios: catálogo, visualização Tabela ⇄ Gráfico, personalizados e exportação.
import { useMemo, useState } from "react";
import type { Fila, Pagina, Usuario } from "../api/tipos";
import type { ItemCatalogo, RelatorioPersonalizado, ResultadoRelatorio } from "../api/tiposSistema";
import { Aviso, Cabecalho, Carregando, MensagemErro } from "../componentes/comuns";
import { useCarregar, useSuporte } from "../contexto";
import { baixarArquivo, GraficoView, relatorioParaCsv, TabelaRelatorio } from "./graficos";
import { Icone } from "./icones";
import { Cartao } from "./Painel";

export function CatalogoRelatorios() {
  const { api, ir } = useSuporte();
  const cat = useCarregar(() => api.get<{ dados: ItemCatalogo[] }>("/relatorios/catalogo"), []);
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  const grupos = useMemo(() => {
    const itens = (cat.dados?.dados ?? []).filter((i) => !busca || `${i.titulo} ${i.descricao}`.toLowerCase().includes(busca.toLowerCase()));
    const m = new Map<string, Map<string, ItemCatalogo[]>>();
    itens.forEach((i) => { if (!m.has(i.grupo)) m.set(i.grupo, new Map()); const g = m.get(i.grupo)!; g.set(i.subgrupo, [...(g.get(i.subgrupo) ?? []), i]); });
    return m;
  }, [cat.dados, busca]);

  return (
    <div className="pagina">
      <Cabecalho titulo="Relatórios">
        <input type="search" className="busca-pagina" placeholder="Buscar relatório…" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar relatório" />
      </Cabecalho>
      <p className="discreto">Cada relatório abre com filtros, alterna entre tabela e gráfico e pode ser exportado para Excel (CSV).</p>
      {cat.carregando && <Carregando />}
      <MensagemErro erro={cat.erro} aoTentar={cat.recarregar} />
      {[...grupos.entries()].map(([grupo, subs]) => (
        <section key={grupo} className="grupo-relatorios">
          <h2 className="titulo-secao">{grupo}</h2>
          <div className="subgrupos">
            {[...subs.entries()].map(([sub, itens]) => {
              const chave = `${grupo}/${sub}`;
              const expandido = aberto === chave || !!busca;
              return (
                <div key={sub} className={`subgrupo ${expandido ? "aberto" : ""}`}>
                  <button type="button" className="subgrupo-botao" aria-expanded={expandido} onClick={() => setAberto(expandido && !busca ? null : chave)}>
                    <span><strong>{sub}</strong><small>{itens.length} relatório{itens.length > 1 ? "s" : ""}</small></span>
                    <Icone nome="seta" />
                  </button>
                  {expandido && (
                    <div className="grade-relatorios">
                      {itens.map((i) => (
                        <article key={i.id} className="cartao-relatorio">
                          <h3>{i.titulo}</h3><p className="discreto">{i.descricao}</p>
                          <button type="button" className="botao-secundario" onClick={() => ir({ nome: "relatorio", id: i.id })}>Gerar relatório</button>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

export function VerRelatorio({ id }: { id: string }) {
  const { api, voltar } = useSuporte();
  const [dias, setDias] = useState(30);
  const [fila, setFila] = useState("");
  const [atendente, setAtendente] = useState("");
  const [modo, setModo] = useState<"tabela" | "grafico">("grafico");
  const apoio = useCarregar(async () => ({
    filas: (await api.get<{ dados: Fila[] }>("/filas")).dados,
    time: (await api.get<Pagina<Usuario>>("/usuarios?por_pagina=100")).dados.filter((u) => u.perfil !== "cliente"),
  }), []);
  const r = useCarregar(() => api.get<ResultadoRelatorio>(`/relatorios/${id}?dias=${dias}&fila_id=${fila}&atendente_id=${atendente}`), [id, dias, fila, atendente]);
  const temGrafico = !!r.dados?.grafico;

  return (
    <div className="pagina">
      <Cabecalho titulo={r.dados?.titulo ?? "Relatório"} aoVoltar={voltar}>
        {r.dados && <button type="button" className="botao-secundario" onClick={() => baixarArquivo(`${id}-${dias}dias.csv`, relatorioParaCsv(r.dados!))}><Icone nome="baixar" /> Exportar Excel (CSV)</button>}
      </Cabecalho>
      {r.dados && <p className="discreto">{r.dados.descricao}</p>}
      <div className="filtros-barra">
        <label className="campo-linha"><span>Período</span>
          <select value={dias} onChange={(e) => setDias(Number(e.target.value))}>
            {[7, 15, 30, 60, 90].map((d) => <option key={d} value={d}>Últimos {d} dias</option>)}
          </select></label>
        <select aria-label="Fila" value={fila} onChange={(e) => setFila(e.target.value)}>
          <option value="">Todas as filas</option>{apoio.dados?.filas.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
        </select>
        <select aria-label="Atendente" value={atendente} onChange={(e) => setAtendente(e.target.value)}>
          <option value="">Toda a equipe</option>{apoio.dados?.time.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
        </select>
        <span className="espaco" />
        {temGrafico && (
          <div className="alternador" role="group" aria-label="Visualização">
            <button type="button" aria-pressed={modo === "grafico"} onClick={() => setModo("grafico")}>Gráfico</button>
            <button type="button" aria-pressed={modo === "tabela"} onClick={() => setModo("tabela")}>Tabela</button>
          </div>
        )}
      </div>
      {r.carregando && !r.dados && <Carregando texto="Gerando relatório…" />}
      <MensagemErro erro={r.erro} aoTentar={r.recarregar} />
      {r.dados && (
        <section className="cartao">
          {temGrafico && modo === "grafico" ? <GraficoView grafico={r.dados.grafico!} titulo={r.dados.titulo} altura={260} /> : <TabelaRelatorio r={r.dados} />}
          {temGrafico && modo === "grafico" && <p className="discreto rodape-cartao">{r.dados.linhas.length} linhas · alterne para Tabela para ver todos os números.</p>}
        </section>
      )}
    </div>
  );
}

const FONTES = { chamados: "Chamados", chats: "Chats", avaliacoes: "Avaliações" } as const;
const AGRUPAR: Record<string, [string, string][]> = {
  chamados: [["empresa", "Empresa"], ["categoria", "Categoria"], ["atendente", "Atendente"], ["fila", "Fila"], ["nivel", "Nível"], ["prioridade", "Prioridade"], ["status", "Status"], ["dia", "Dia"]],
  chats: [["atendente", "Atendente"], ["fila", "Fila"], ["dia", "Dia"]],
  avaliacoes: [["atendente", "Atendente"], ["empresa", "Empresa"], ["fila", "Fila"], ["dia", "Dia"]],
};
const METRICAS: Record<string, [string, string][]> = {
  chamados: [["quantidade", "Quantidade"], ["tmr_horas", "TMR (horas)"], ["tmpr_min", "TMPR (min)"], ["sla_pct", "SLA cumprido (%)"]],
  chats: [["quantidade", "Quantidade"], ["tme_min", "TME (min)"], ["tma_min", "TMA (min)"]],
  avaliacoes: [["quantidade", "Quantidade"], ["nota_media", "Nota média"], ["csat_pct", "CSAT (%)"]],
};

export function RelatoriosPersonalizados() {
  const { api } = useSuporte();
  const lista = useCarregar(() => api.get<{ dados: RelatorioPersonalizado[] }>("/relatorios-personalizados"), []);
  const [cfg, setCfg] = useState({ nome: "", fonte: "chamados", agrupar_por: "empresa", metrica: "quantidade", periodo_dias: 30 });
  const [previa, setPrevia] = useState<ResultadoRelatorio | null>(null);
  const [aberto, setAberto] = useState<ResultadoRelatorio | null>(null);
  const [modo, setModo] = useState<"grafico" | "tabela">("grafico");
  const [erro, setErro] = useState<Error | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);

  async function gerarPrevia(c = cfg) {
    try { setPrevia(await api.post<ResultadoRelatorio>("/relatorios-personalizados/previa", { ...c, nome: c.nome || "Prévia" })); setErro(null); } catch (e) { setErro(e as Error); }
  }
  async function salvar() {
    try { await api.post("/relatorios-personalizados", { ...cfg, visualizacao: modo }); setOk("Relatório salvo."); setCriando(false); setPrevia(null); lista.recarregar(); } catch (e) { setErro(e as Error); }
  }
  const mudar = (campo: string, v: string | number) => {
    const c = { ...cfg, [campo]: v };
    if (campo === "fonte") { c.agrupar_por = AGRUPAR[String(v)][0][0]; c.metrica = "quantidade"; }
    setCfg(c); gerarPrevia(c);
  };
  const r = aberto ?? previa;

  return (
    <div className="pagina">
      <Cabecalho titulo="Relatórios personalizados">
        {!criando && <button type="button" className="botao-principal" onClick={() => { setCriando(true); setAberto(null); gerarPrevia(); }}><Icone nome="mais" /> Criar relatório</button>}
      </Cabecalho>
      <MensagemErro erro={erro} /><Aviso texto={ok} tipo="sucesso" />
      {criando && (
        <Cartao titulo="Novo relatório" subtitulo="Escolha a fonte, como agrupar e o que medir. A prévia atualiza na hora.">
          <div className="linha-campos">
            <label className="campo"><span>Nome</span><input value={cfg.nome} placeholder="Ex.: Chamados por empresa" onChange={(e) => setCfg({ ...cfg, nome: e.target.value })} /></label>
            <label className="campo"><span>Fonte</span><select value={cfg.fonte} onChange={(e) => mudar("fonte", e.target.value)}>{Object.entries(FONTES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="campo"><span>Agrupar por</span><select value={cfg.agrupar_por} onChange={(e) => mudar("agrupar_por", e.target.value)}>{AGRUPAR[cfg.fonte].map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="campo"><span>Medir</span><select value={cfg.metrica} onChange={(e) => mudar("metrica", e.target.value)}>{METRICAS[cfg.fonte].map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="campo"><span>Período</span><select value={cfg.periodo_dias} onChange={(e) => mudar("periodo_dias", Number(e.target.value))}>{[7, 30, 90].map((d) => <option key={d} value={d}>{d} dias</option>)}</select></label>
          </div>
          <div className="acoes">
            <button type="button" className="botao-secundario" onClick={() => { setCriando(false); setPrevia(null); }}>Cancelar</button>
            <button type="button" className="botao-principal" disabled={!cfg.nome.trim()} onClick={salvar}>Salvar relatório</button>
          </div>
        </Cartao>
      )}
      {!criando && (
        <Cartao titulo="Relatórios salvos">
          <ul className="lista-compacta">
            {lista.dados?.dados.map((x) => (
              <li key={x.id} className="linha-acoes">
                <button type="button" className="botao-link" onClick={async () => { setAberto(await api.get<ResultadoRelatorio>(`/relatorios-personalizados/${x.id}/resultado`)); setModo(x.visualizacao); }}>{x.nome}</button>
                <span className="discreto">{FONTES[x.fonte]} · {x.periodo_dias} dias</span>
                <button type="button" className="botao-link perigo" onClick={async () => { await api.apagar(`/relatorios-personalizados/${x.id}`); setAberto(null); lista.recarregar(); }}>apagar</button>
              </li>
            ))}
            {lista.dados?.dados.length === 0 && <li className="discreto">Nenhum relatório personalizado. Crie o primeiro.</li>}
          </ul>
        </Cartao>
      )}
      {r && (
        <section className="cartao">
          <header className="cartao-topo">
            <div><h2>{r.titulo}</h2><p className="discreto">{r.descricao}</p></div>
            <div className="acoes-inline">
              <div className="alternador" role="group" aria-label="Visualização">
                <button type="button" aria-pressed={modo === "grafico"} onClick={() => setModo("grafico")}>Gráfico</button>
                <button type="button" aria-pressed={modo === "tabela"} onClick={() => setModo("tabela")}>Tabela</button>
              </div>
              <button type="button" className="botao-secundario" onClick={() => baixarArquivo(`${r.titulo}.csv`, relatorioParaCsv(r))}><Icone nome="baixar" /> CSV</button>
            </div>
          </header>
          {modo === "grafico" && r.grafico ? <GraficoView grafico={r.grafico} titulo={r.titulo} /> : <TabelaRelatorio r={r} />}
        </section>
      )}
    </div>
  );
}

export function Exportar() {
  const { api } = useSuporte();
  const [gerando, setGerando] = useState<string | null>(null);
  const [erro, setErro] = useState<Error | null>(null);
  async function exportar(tipo: string) {
    setGerando(tipo); setErro(null);
    try {
      const r = await api.get<{ nome_arquivo: string; tipo: string; conteudo: string }>(`/exportar/${tipo}`);
      baixarArquivo(r.nome_arquivo, r.conteudo, r.tipo);
    } catch (e) { setErro(e as Error); } finally { setGerando(null); }
  }
  const cards: [string, string, string, string[]][] = [
    ["clientes", "Clientes", "Todos os clientes cadastrados, com empresa e total de chamados.", ["Formato CSV (abre no Excel)", "Inclui empresa e situação"]],
    ["chamados", "Chamados", "Todos os chamados com status, nível, prazos e datas.", ["Formato CSV", "Inclui SLA cumprido ou vencido"]],
    ["chats", "Chat ao vivo", "Conversas do chat com tempos de espera, atendimento e nota.", ["Formato CSV", "Inclui abandonos"]],
    ["avaliacoes", "Avaliações", "Notas, NPS e comentários de chamados e chats.", ["Formato CSV"]],
    ["backup", "Backup completo", "Todos os dados da conta: chamados, mensagens, clientes, empresas, chats e avaliações.", ["Formato JSON", "Para guardar ou migrar"]],
  ];
  return (
    <div className="pagina">
      <Cabecalho titulo="Exportar dados" />
      <p className="discreto">Na versão real, arquivos grandes são gerados em segundo plano e enviados por e-mail ao administrador.</p>
      <MensagemErro erro={erro} />
      <div className="grade-cartoes">
        {cards.map(([tipo, titulo, desc, itens]) => (
          <article key={tipo} className="cartao cartao-exportar">
            <h2>{titulo}</h2><p className="discreto">{desc}</p>
            <ul className="lista-check">{itens.map((i) => <li key={i}>{i}</li>)}</ul>
            <button type="button" className={tipo === "backup" ? "botao-secundario" : "botao-principal"} disabled={gerando === tipo} onClick={() => exportar(tipo)}>
              <Icone nome="baixar" /> {gerando === tipo ? "Gerando…" : `Exportar ${titulo.toLowerCase()}`}
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}
