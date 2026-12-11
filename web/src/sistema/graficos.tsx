// Visualizações: linha, barras, barras horizontais, mapa de calor, cartões de KPI e tabela.
// Paleta categórica validada (skill dataviz): ordem fixa, nunca reciclada; texto em tinta neutra;
// tooltip ao passar o mouse; toda visualização tem a opção de tabela.
import { useState } from "react";
import type { Grafico, Kpi, ResultadoRelatorio } from "../api/tiposSistema";

export const CORES = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6", "#e34948"];
const SEQ = ["#cde2fb", "#b7d3f6", "#9ec5f4", "#86b6ef", "#6da7ec", "#5598e7", "#3987e5", "#2a78d6", "#256abf", "#1c5cab", "#184f95"];

export function formatar(v: number | string | null | undefined, formato?: string): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "string") {
    if (formato === "data") return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(v));
    return v;
  }
  const n = (x: number, d = 1) => x.toLocaleString("pt-BR", { maximumFractionDigits: d });
  switch (formato) {
    case "percentual": return `${n(v)}%`;
    case "minutos": return v >= 60 ? `${n(v / 60)} h` : `${n(v, 0)} min`;
    case "horas": return v >= 48 ? `${n(v / 24)} d` : `${n(v)} h`;
    case "nota": return n(v, 2);
    default: return n(v, 1);
  }
}

type Dica = { x: number; y: number; texto: string[] } | null;

function Tooltip({ dica }: { dica: Dica }) {
  if (!dica) return null;
  return (
    <div className="viz-dica" style={{ left: `${dica.x}%`, top: dica.y }} role="status">
      {dica.texto.map((t, i) => <div key={i} className={i === 0 ? "viz-dica-titulo" : ""}>{t}</div>)}
    </div>
  );
}

function Legenda({ series }: { series: { nome: string }[] }) {
  if (series.length < 2) return null;
  return (
    <div className="viz-legenda" aria-hidden="true">
      {series.map((s, i) => <span key={s.nome}><i style={{ background: CORES[i % CORES.length] }} />{s.nome}</span>)}
    </div>
  );
}

const escala = (max: number) => {
  if (max <= 0) return { max: 1, passos: [0, 1] };
  const bruto = max / 4, mag = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= bruto)!;
  const topo = Math.ceil(max / passo) * passo;
  return { max: topo, passos: Array.from({ length: Math.round(topo / passo) + 1 }, (_, i) => i * passo) };
};

export function GraficoView({ grafico, altura = 220, titulo }: { grafico: Grafico; altura?: number; titulo?: string }) {
  const [dica, setDica] = useState<Dica>(null);
  if (grafico.tipo === "mapa_calor") return <MapaCalor g={grafico} />;
  if (grafico.tipo === "barra_horizontal") return <BarrasH g={grafico} />;
  const W = 640, H = altura, ml = 40, mr = 12, mt = 12, mb = 28;
  const iw = W - ml - mr, ih = H - mt - mb;
  const valores = grafico.series.flatMap((s) => s.valores.filter((v): v is number => v !== null));
  const { max, passos } = escala(Math.max(0, ...valores));
  const y = (v: number) => mt + ih - (v / max) * ih;
  const n = grafico.categorias.length;
  const passoX = iw / Math.max(1, n);
  const cx = (i: number) => ml + passoX * i + passoX / 2;
  const mostrarRotulo = (i: number) => n <= 12 || i % Math.ceil(n / 10) === 0 || i === n - 1;
  const textoDica = (i: number) => [grafico.categorias[i], ...grafico.series.map((s) => `${s.nome}: ${formatar(s.valores[i])}${grafico.unidade ?? ""}`)];

  return (
    <figure className="viz" aria-label={titulo}>
      <Legenda series={grafico.series} />
      <div className="viz-area" onMouseLeave={() => setDica(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={titulo ?? "Gráfico"} preserveAspectRatio="none">
          {passos.map((p) => (
            <g key={p}>
              <line x1={ml} x2={W - mr} y1={y(p)} y2={y(p)} className={p === 0 ? "viz-base" : "viz-grade"} />
              <text x={ml - 6} y={y(p) + 4} className="viz-eixo" textAnchor="end">{formatar(p)}{grafico.unidade === "%" ? "%" : ""}</text>
            </g>
          ))}
          {grafico.categorias.map((c, i) => mostrarRotulo(i) && <text key={c + i} x={cx(i)} y={H - 8} className="viz-eixo" textAnchor="middle">{c}</text>)}
          {grafico.tipo === "barra" && grafico.series.map((s, k) => {
            const larg = Math.min(36, (passoX * 0.7) / grafico.series.length);
            return s.valores.map((v, i) => v === null ? null : (
              <rect key={`${k}-${i}`} x={cx(i) - (larg * grafico.series.length) / 2 + k * larg + 1} y={y(v)} width={Math.max(2, larg - 2)}
                height={Math.max(0, mt + ih - y(v))} rx={3} fill={CORES[k % CORES.length]} />
            ));
          })}
          {grafico.tipo === "linha" && grafico.series.map((s, k) => {
            const pts = s.valores.map((v, i) => (v === null ? null : `${cx(i)},${y(v)}`)).filter(Boolean).join(" ");
            return <polyline key={k} points={pts} fill="none" stroke={CORES[k % CORES.length]} strokeWidth={2} strokeLinejoin="round" />;
          })}
          {dica && grafico.tipo === "linha" && (
            <line x1={dica.x} x2={dica.x} y1={mt} y2={mt + ih} className="viz-mira" />
          )}
          {grafico.categorias.map((_, i) => (
            <rect key={`h-${i}`} x={ml + passoX * i} y={mt} width={passoX} height={ih} fill="transparent"
              onMouseMove={() => setDica({ x: cx(i), y: mt, texto: textoDica(i) })} />
          ))}
        </svg>
        {dica && <Tooltip dica={{ ...dica, x: (dica.x / W) * 100, y: dica.y }} />}
      </div>
    </figure>
  );
}

function BarrasH({ g }: { g: Extract<Grafico, { tipo: "barra_horizontal" }> }) {
  const max = Math.max(1, ...g.series.flatMap((s) => s.valores.filter((v): v is number => v !== null)));
  return (
    <figure className="viz">
      <Legenda series={g.series} />
      <div className="viz-barrash">
        {g.categorias.map((c, i) => (
          <div key={c + i} className="viz-barrah-linha">
            <span className="viz-barrah-rotulo" title={c}>{c}</span>
            <div className="viz-barrah-trilhos">
              {g.series.map((s, k) => {
                const v = s.valores[i];
                return (
                  <div key={k} className="viz-barrah-trilho" title={`${c} · ${s.nome}: ${formatar(v)}${g.unidade ?? ""}`}>
                    <div className="viz-barrah-barra" style={{ width: `${v === null ? 0 : Math.max(1.5, (v / max) * 100)}%`, background: CORES[k % CORES.length] }} />
                    <span className="viz-barrah-valor">{formatar(v)}{g.unidade === "%" ? "%" : ""}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        {g.categorias.length === 0 && <p className="discreto">Sem dados no período.</p>}
      </div>
    </figure>
  );
}

function MapaCalor({ g }: { g: Extract<Grafico, { tipo: "mapa_calor" }> }) {
  const max = Math.max(1, ...g.valores.flat());
  return (
    <figure className="viz">
      <table className="viz-calor">
        <thead><tr><th />{g.colunas.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>
          {g.linhas.map((l, i) => (
            <tr key={l}>
              <th scope="row">{l}</th>
              {g.valores[i].map((v, k) => {
                const idx = Math.round((v / max) * (SEQ.length - 1));
                return <td key={k} title={`${l} ${g.colunas[k]}: ${v}`} style={{ background: v ? SEQ[idx] : "#f2f2ef", color: idx > 6 ? "#fff" : "#0b0b0b" }}>{v || ""}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="viz-escala"><span>Menos</span>{SEQ.filter((_, i) => i % 2 === 0).map((c) => <i key={c} style={{ background: c }} />)}<span>Mais</span></div>
    </figure>
  );
}

export function KpiCard({ k, onClick, ativo }: { k: Kpi; onClick?: () => void; ativo?: boolean }) {
  const delta = k.valor !== null && k.anterior !== null && k.anterior !== 0 ? ((k.valor - k.anterior) / Math.abs(k.anterior)) * 100 : null;
  const bom = delta === null ? null : (delta >= 0) === k.maior_melhor;
  return (
    <div className={`kpi ${onClick ? "kpi-clicavel" : ""} ${ativo ? "kpi-ativo" : ""}`} onClick={onClick} title={k.definicao}
      {...(onClick ? { role: "button", tabIndex: 0, "aria-pressed": !!ativo, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } } } : {})}>
      <span className="kpi-rotulo">{k.rotulo} <span className="kpi-info" aria-label={k.definicao}>ⓘ</span></span>
      <strong className="kpi-valor">{formatar(k.valor, k.formato)}</strong>
      {delta !== null && Math.abs(delta) >= 0.5 ? (
        <span className={`kpi-delta ${bom ? "bom" : "ruim"}`}>
          <span aria-hidden="true">{delta > 0 ? "▲" : "▼"}</span> {Math.abs(delta).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}% vs. período anterior
        </span>
      ) : <span className="kpi-delta neutro">{k.chave === "backlog" ? "agora" : k.anterior === null || k.anterior === 0 ? "sem dados do período anterior" : "estável vs. período anterior"}</span>}
    </div>
  );
}

export function baixarArquivo(nome: string, conteudo: string, tipo = "text/csv") {
  const blob = new Blob([tipo === "text/csv" ? "﻿" + conteudo : conteudo], { type: `${tipo};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function relatorioParaCsv(r: ResultadoRelatorio): string {
  const esc = (v: unknown) => { const s = v === null || v === undefined ? "" : String(v); return /[";\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
  return [r.colunas.map((c) => esc(c.rotulo)).join(";"), ...r.linhas.map((l) => r.colunas.map((c) => esc(l[c.chave])).join(";"))].join("\n");
}

export function TabelaRelatorio({ r }: { r: ResultadoRelatorio }) {
  const [ordem, setOrdem] = useState<{ chave: string; desc: boolean } | null>(null);
  const linhas = ordem ? [...r.linhas].sort((a, b) => {
    const va = a[ordem.chave], vb = b[ordem.chave];
    const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va ?? "").localeCompare(String(vb ?? ""));
    return ordem.desc ? -cmp : cmp;
  }) : r.linhas;
  return (
    <div className="tabela-rolagem">
      <table className="tabela tabela-relatorio">
        <thead>
          <tr>{r.colunas.map((c) => (
            <th key={c.chave} scope="col" aria-sort={ordem?.chave === c.chave ? (ordem.desc ? "descending" : "ascending") : "none"}>
              <button type="button" className="botao-th" onClick={() => setOrdem({ chave: c.chave, desc: ordem?.chave === c.chave ? !ordem.desc : true })}>
                {c.rotulo} {ordem?.chave === c.chave ? (ordem.desc ? "↓" : "↑") : ""}
              </button>
            </th>
          ))}</tr>
        </thead>
        <tbody>
          {linhas.map((l, i) => <tr key={i}>{r.colunas.map((c) => <td key={c.chave} className={c.formato && c.formato !== "texto" && c.formato !== "data" ? "num" : ""}>{formatar(l[c.chave], c.formato)}</td>)}</tr>)}
          {linhas.length === 0 && <tr><td colSpan={r.colunas.length} className="discreto">Sem dados para os filtros escolhidos.</td></tr>}
        </tbody>
        {r.totais && <tfoot><tr>{r.colunas.map((c) => <td key={c.chave}><strong>{formatar(r.totais![c.chave], c.formato)}</strong></td>)}</tr></tfoot>}
      </table>
    </div>
  );
}
