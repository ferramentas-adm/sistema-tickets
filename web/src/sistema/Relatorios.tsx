// Relatórios: uma tela só, com indicadores e relatórios juntos.
// Cada aba (Chamados, Satisfação, Chat ao vivo, Canais e acessos) mostra os indicadores daquela área.
// Clicar num indicador abre, ali mesmo, o relatório que o explica (gráfico ⇄ tabela, CSV do que está na tela).
// "Exportar dados" fica dentro de cada aba: a pessoa escolhe a base e as colunas na hora.
import { useMemo, useState } from "react";
import type { Fila, Pagina, Usuario } from "../api/tipos";
import type { ItemCatalogo, Painel, ResultadoRelatorio } from "../api/tiposSistema";
import { Cabecalho, Carregando, MensagemErro } from "../componentes/comuns";
import { useCarregar, useSuporte } from "../contexto";
import { baixarArquivo, formatar, GraficoView, KpiCard, relatorioParaCsv, TabelaRelatorio } from "./graficos";
import { Icone } from "./icones";
import { Cartao } from "./Painel";
import { Avaliacoes } from "./Satisfacao";

type IdAba = "chamados" | "satisfacao" | "chat" | "canais";
type Base = { tipo: string; rotulo: string; perm?: string };

/** Abas da tela: quais indicadores, quais grupos do catálogo e quais bases podem ser exportadas. */
const ABAS: { id: IdAba; rotulo: string; kpis: string[]; grupos: string[]; bases: Base[]; perm?: string; modulo?: string }[] = [
  { id: "chamados", rotulo: "Chamados", kpis: ["criados", "resolvidos", "backlog", "sla", "tmpr", "tmr", "fcr", "reabertura", "escalacao"], grupos: ["Chamados"],
    bases: [{ tipo: "chamados", rotulo: "Chamados" }, { tipo: "clientes", rotulo: "Clientes" }] },
  { id: "satisfacao", rotulo: "Satisfação", kpis: ["csat", "nota", "nps"], grupos: ["Satisfação"], perm: "satisfacao.ver",
    bases: [{ tipo: "avaliacoes", rotulo: "Avaliações" }] },
  { id: "chat", rotulo: "Chat ao vivo", kpis: ["tme", "tma", "abandono"], grupos: ["Chat ao vivo"], modulo: "chat",
    bases: [{ tipo: "chats", rotulo: "Conversas do chat" }] },
  { id: "canais", rotulo: "Canais e acessos", kpis: ["deflexao"], grupos: ["Canais e integrações", "Outros"],
    bases: [{ tipo: "backup", rotulo: "Backup completo (JSON)", perm: "admin.conta" }] },
];

/** Relatório que explica cada indicador (aberto ao clicar no cartão). */
const RELATORIO_DO_KPI: Record<string, string> = {
  criados: "op-criados", resolvidos: "op-atendentes", backlog: "op-situacoes", sla: "sla-atendentes",
  tmpr: "prod-tempos", tmr: "prod-tempos", fcr: "prod-reabertura", reabertura: "prod-reabertura", escalacao: "op-escalacoes",
  csat: "sat-atendentes", nota: "sat-notas", nps: "sat-nps",
  tme: "chat-tempos", tma: "chat-tempos", abandono: "chat-diario", deflexao: "can-deflexao",
};

/** Relatórios do catálogo que não aparecem na tela (decisão de enxugar: criados × resolvidos, SLA por nível e horários de pico). */
const OCULTOS = ["op-diario", "sla-niveis", "chat-pico"];

/** Abre a tela direto num relatório (id do catálogo) ou numa aba. */
export function Relatorios({ relatorio, aba: abaPedida }: { relatorio?: string; aba?: string }) {
  const { api, pode, temModulo, ir } = useSuporte();
  const abas = ABAS.filter((a) => (!a.perm || pode(a.perm)) && temModulo(a.modulo));
  const [dias, setDias] = useState(30);
  const [fila, setFila] = useState("");
  const [atendente, setAtendente] = useState("");
  const cat = useCarregar(() => api.get<{ dados: ItemCatalogo[] }>("/relatorios/catalogo"), []);
  const abaDoRelatorio = relatorio ? abas.find((a) => cat.dados?.dados.some((i) => i.id === relatorio && a.grupos.includes(i.grupo)))?.id : undefined;
  const [abaEscolhida, setAba] = useState<IdAba | undefined>(abaPedida as IdAba | undefined);
  const aba = abas.find((a) => a.id === (abaEscolhida ?? abaDoRelatorio)) ?? abas[0];
  const [aberto, setAberto] = useState<string | null>(relatorio ?? null);
  const [exportando, setExportando] = useState(false);

  const apoio = useCarregar(async () => ({
    filas: (await api.get<{ dados: Fila[] }>("/filas")).dados,
    time: (await api.get<Pagina<Usuario>>("/usuarios?por_pagina=100")).dados.filter((u) => u.perfil !== "cliente"),
  }), []);
  const filtros = `dias=${dias}&fila_id=${fila}&atendente_id=${atendente}`;
  const p = useCarregar(() => api.get<Painel>(`/painel?${filtros}`), [filtros]);
  const relatoriosDaAba = useMemo(() => (cat.dados?.dados ?? []).filter((i) => aba && aba.grupos.includes(i.grupo) && !OCULTOS.includes(i.id)
    && (!i.id.startsWith("ace-") || pode("admin.logs"))), [cat.dados, aba?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const bases = aba?.bases.filter((b) => !b.perm || pode(b.perm)) ?? [];

  if (!aba) return <div className="pagina"><p className="aviso aviso-atencao">Seu papel não tem acesso aos relatórios.</p></div>;
  const trocarAba = (id: IdAba) => { setAba(id); setAberto(null); setExportando(false); };
  const abrir = (id: string) => setAberto(aberto === id ? null : id);
  const kpis = p.dados?.kpis.filter((k) => aba.kpis.includes(k.chave)) ?? [];

  return (
    <div className="pagina">
      <Cabecalho titulo="Relatórios">
        {pode("relatorios.exportar") && bases.length > 0 && (
          <button type="button" className="botao-secundario" aria-expanded={exportando} onClick={() => setExportando(!exportando)}>
            <Icone nome="baixar" /> Exportar dados
          </button>
        )}
      </Cabecalho>

      <div className="abas" role="tablist" aria-label="Áreas">
        {abas.map((a) => <button key={a.id} type="button" role="tab" aria-selected={a.id === aba.id} onClick={() => trocarAba(a.id)}>{a.rotulo}</button>)}
      </div>

      <div className="filtros-barra" role="group" aria-label="Filtros">
        <select aria-label="Período" value={dias} onChange={(e) => setDias(Number(e.target.value))}>
          {[7, 15, 30, 60, 90].map((d) => <option key={d} value={d}>Últimos {d} dias</option>)}
        </select>
        <select aria-label="Fila" value={fila} onChange={(e) => setFila(e.target.value)}>
          <option value="">Todas as filas</option>{apoio.dados?.filas.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
        </select>
        <select aria-label="Atendente" value={atendente} onChange={(e) => setAtendente(e.target.value)}>
          <option value="">Toda a equipe</option>{apoio.dados?.time.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
        </select>
        <span className="discreto">Clique num indicador para abrir o relatório dele.</span>
      </div>

      {exportando && <ExportarDados key={aba.id} bases={bases} aoFechar={() => setExportando(false)} />}

      {p.carregando && !p.dados && <Carregando />}
      <MensagemErro erro={p.erro ?? cat.erro} aoTentar={p.recarregar} />
      {kpis.length > 0 && (
        <div className="grade-kpis">
          {kpis.map((k) => <KpiCard key={k.chave} k={k} ativo={aberto === RELATORIO_DO_KPI[k.chave]} onClick={() => abrir(RELATORIO_DO_KPI[k.chave])} />)}
        </div>
      )}

      {aberto && relatoriosDaAba.some((i) => i.id === aberto) && <RelatorioAberto key={aberto} id={aberto} filtros={filtros} dias={dias} aoFechar={() => setAberto(null)} />}

      <section className="outros-relatorios" aria-label="Relatórios desta área">
        <h2 className="titulo-secao">Todos os relatórios de {aba.rotulo.toLowerCase()}</h2>
        <div className="chips-relatorios">
          {relatoriosDaAba.map((i) => (
            <button key={i.id} type="button" className={`chip-relatorio ${aberto === i.id ? "ativo" : ""}`} aria-pressed={aberto === i.id} title={i.descricao} onClick={() => abrir(i.id)}>
              {i.titulo}
            </button>
          ))}
        </div>
      </section>

      {aba.id === "chamados" && p.dados && (
        <Cartao titulo="Produtividade da equipe" subtitulo={`Últimos ${dias} dias`}>
          <div className="tabela-rolagem">
            <table className="tabela tabela-relatorio">
              <thead><tr><th>Atendente</th><th>Status</th><th className="num">Em aberto</th><th className="num">Resolvidos</th><th className="num">TMR</th><th className="num">Nota média</th><th className="num">Chats agora</th></tr></thead>
              <tbody>{p.dados.equipe.map((u) => (
                <tr key={u.id}><td><button type="button" className="botao-link" title="Ver chamados, tratativas e tempos" onClick={() => ir({ nome: "atendente", id: u.id })}>{u.nome}</button></td>
                  <td><span className={`ponto-status st-${u.status}`} /> {{ online: "Online", pausa: "Em pausa", offline: "Offline" }[u.status]}</td><td className="num">{u.abertos}</td>
                  <td className="num">{u.resolvidos}</td><td className="num">{formatar(u.tmr_horas, "horas")}</td><td className="num">{formatar(u.nota, "nota")}</td><td className="num">{u.chats_ativos}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </Cartao>
      )}

      {aba.id === "satisfacao" && <Avaliacoes embutido dias={dias} atendente={atendente} />}
    </div>
  );
}

function RelatorioAberto({ id, filtros, dias, aoFechar }: { id: string; filtros: string; dias: number; aoFechar: () => void }) {
  const { api } = useSuporte();
  const [modo, setModo] = useState<"tabela" | "grafico">("grafico");
  const r = useCarregar(() => api.get<ResultadoRelatorio>(`/relatorios/${id}?${filtros}`), [id, filtros]);
  const temGrafico = !!r.dados?.grafico;
  return (
    <section className="cartao relatorio-aberto" aria-label={r.dados?.titulo ?? "Relatório"}>
      <header className="cartao-topo">
        <div><h2>{r.dados?.titulo ?? "Relatório"}</h2>{r.dados && <p className="discreto">{r.dados.descricao}</p>}</div>
        <div className="acoes-inline">
          {temGrafico && (
            <div className="alternador" role="group" aria-label="Visualização">
              <button type="button" aria-pressed={modo === "grafico"} onClick={() => setModo("grafico")}>Gráfico</button>
              <button type="button" aria-pressed={modo === "tabela"} onClick={() => setModo("tabela")}>Tabela</button>
            </div>
          )}
          {r.dados && <button type="button" className="botao-secundario" onClick={() => baixarArquivo(`${id}-${dias}dias.csv`, relatorioParaCsv(r.dados!))}><Icone nome="baixar" /> CSV</button>}
          <button type="button" className="botao-link" onClick={aoFechar}>Fechar</button>
        </div>
      </header>
      {r.carregando && !r.dados && <Carregando texto="Gerando relatório…" />}
      <MensagemErro erro={r.erro} aoTentar={r.recarregar} />
      {r.dados && (temGrafico && modo === "grafico" ? <GraficoView grafico={r.dados.grafico!} titulo={r.dados.titulo} altura={260} /> : <TabelaRelatorio r={r.dados} />)}
    </section>
  );
}

// ---------------------------------------------------------------- exportar dados

/** Nomes amigáveis das colunas exportadas pela API (GET /exportar/{tipo}). */
const ROTULO_COLUNA: Record<string, string> = {
  numero: "Número", assunto: "Assunto", empresa: "Empresa", categoria: "Categoria", fila: "Fila", nivel: "Nível", status: "Status",
  prioridade: "Prioridade", origem: "Origem", responsavel: "Responsável", criado_em: "Criado em", primeira_resposta_em: "1ª resposta em",
  resolvido_em: "Resolvido em", fechado_em: "Fechado em", sla_vencido: "Prazo vencido", reaberto_qtd: "Reaberturas",
  nome: "Nome", email: "E-mail", ativo: "Ativo", chamados: "Chamados", chats: "Chats",
  cliente: "Cliente", atendente: "Atendente", entrou_fila_em: "Entrou na fila em", atendido_em: "Atendido em", encerrado_em: "Encerrado em",
  nota: "Nota", resolvido_pelo_bot: "Resolvido pelo chatbot", nps: "NPS", comentario: "Comentário",
};

/** Lê CSV com ";" (o formato da API), respeitando aspas, ";" e quebras de linha dentro dos campos. */
export function lerCsv(texto: string): string[][] {
  const linhas: string[][] = [];
  let linha: string[] = [], campo = "", aspas = false;
  const t = texto.replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (aspas) {
      if (ch === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') aspas = false;
      else campo += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === ";") { linha.push(campo); campo = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      linha.push(campo); linhas.push(linha); linha = []; campo = "";
    } else campo += ch;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

/** Monta o CSV só com as colunas escolhidas (a proteção contra fórmulas da API é mantida). */
export function csvComColunas(linhas: string[][], escolhidas: number[]): string {
  const esc = (s: string) => (/[";\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);
  return linhas.map((l) => escolhidas.map((i) => esc(l[i] ?? "")).join(";")).join("\n");
}

type Arquivo = { nome_arquivo: string; tipo: string; conteudo: string };

function ExportarDados({ bases, aoFechar }: { bases: Base[]; aoFechar: () => void }) {
  const { api } = useSuporte();
  const [base, setBase] = useState(bases[0].tipo);
  const [escolhidas, setEscolhidas] = useState<Set<number> | null>(null);
  const arq = useCarregar(() => api.get<Arquivo>(`/exportar/${base}`), [base]);
  const json = base === "backup";
  const linhas = useMemo(() => (arq.dados && !json ? lerCsv(arq.dados.conteudo) : []), [arq.dados, json]);
  const cabecalho = linhas[0] ?? [];
  const marcadas = escolhidas ?? new Set(cabecalho.map((_, i) => i));
  const alternar = (i: number) => { const s = new Set(marcadas); if (s.has(i)) s.delete(i); else s.add(i); setEscolhidas(s); };

  function baixar() {
    if (!arq.dados) return;
    if (json) { baixarArquivo(arq.dados.nome_arquivo, arq.dados.conteudo, arq.dados.tipo); return; }
    const ordem = cabecalho.map((_, i) => i).filter((i) => marcadas.has(i));
    const comRotulos = [cabecalho.map((c) => ROTULO_COLUNA[c] ?? c), ...linhas.slice(1)];
    baixarArquivo(arq.dados.nome_arquivo, csvComColunas(comRotulos, ordem));
  }

  return (
    <section className="cartao exportar-dados" aria-label="Exportar dados">
      <header className="cartao-topo">
        <div><h2>Exportar dados</h2><p className="discreto">Escolha o que extrair. O arquivo abre no Excel.</p></div>
        <button type="button" className="botao-link" onClick={aoFechar}>Fechar</button>
      </header>
      {bases.length > 1 && (
        <div className="alternador" role="group" aria-label="Base">
          {bases.map((b) => <button key={b.tipo} type="button" aria-pressed={base === b.tipo} onClick={() => { setBase(b.tipo); setEscolhidas(null); }}>{b.rotulo}</button>)}
        </div>
      )}
      {arq.carregando && <Carregando texto="Preparando os dados…" />}
      <MensagemErro erro={arq.erro} aoTentar={arq.recarregar} />
      {arq.dados && !arq.carregando && (json ? (
        <p className="discreto">Todos os dados da conta (chamados, mensagens, clientes, empresas, chats e avaliações), para guardar ou migrar. Sem senhas nem tokens.</p>
      ) : (
        <>
          <p className="discreto">{cabecalho.length ? `${linhas.length - 1} linha${linhas.length === 2 ? "" : "s"}. Marque as colunas que quer no arquivo:` : "Ainda não há dados para exportar."}</p>
          <div className="colunas-exportar">
            {cabecalho.map((c, i) => (
              <label key={c} className="check"><input type="checkbox" checked={marcadas.has(i)} onChange={() => alternar(i)} /> {ROTULO_COLUNA[c] ?? c}</label>
            ))}
          </div>
          <div className="acoes-inline">
            <button type="button" className="botao-link" onClick={() => setEscolhidas(new Set(cabecalho.map((_, i) => i)))}>Marcar todas</button>
            <button type="button" className="botao-link" onClick={() => setEscolhidas(new Set())}>Desmarcar todas</button>
          </div>
        </>
      ))}
      <div className="acoes">
        <button type="button" className="botao-principal" disabled={!arq.dados || arq.carregando || (!json && marcadas.size === 0)} onClick={baixar}>
          <Icone nome="baixar" /> Baixar {json ? "backup (JSON)" : "planilha (CSV)"}
        </button>
      </div>
    </section>
  );
}
