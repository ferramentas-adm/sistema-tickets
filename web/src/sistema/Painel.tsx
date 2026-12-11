// Início do time e blocos reaproveitados pelas outras telas (cartão e gráfico com tabela).
// Os indicadores completos ficam em Relatórios.
import { useState } from "react";
import type { Pagina, Ticket } from "../api/tipos";
import type { Grafico, Kpi } from "../api/tiposSistema";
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

type PrefInicio = { atalhos: string[]; kpis: string[]; grafico: boolean; meus: boolean };

const ATALHOS: { chave: string; rotulo: string; perm?: string }[] = [
  { chave: "meus_abertos", rotulo: "Meus em aberto" },
  { chave: "meus_aguardando", rotulo: "Aguardando o cliente" },
  { chave: "sem_responsavel", rotulo: "Sem responsável" },
  { chave: "vencidos", rotulo: "Prazo vencido" },
  { chave: "chats_espera", rotulo: "Fila do chat", perm: "chat.atender" },
];

/** Padrão do Início: o atendente vê o essencial (atalhos, TMR, SLA e o gráfico); supervisão vê mais indicadores. */
function prefPadrao(supervisao: boolean, pode: (p: string) => boolean): PrefInicio {
  return {
    atalhos: ATALHOS.filter((a) => !a.perm || pode(a.perm)).map((a) => a.chave),
    kpis: supervisao ? ["criados", "resolvidos", "backlog", "sla", "tmr", "tmpr", "csat", "fcr"] : ["tmr", "sla"],
    grafico: true,
    meus: true,
  };
}

function lerPref(chave: string, padrao: PrefInicio): PrefInicio {
  try {
    const salvo = localStorage.getItem(chave);
    return salvo ? { ...padrao, ...JSON.parse(salvo) } : padrao;
  } catch {
    return padrao;
  }
}

export function Inicio() {
  const { api, me, navegar, ir, pode } = useSuporte();
  const supervisao = pode("chamados.ver_todos");
  const chavePref = `suporte-inicio-${me.conta.id}-${me.usuario?.id ?? "sistema"}`;
  const padrao = prefPadrao(supervisao, pode);
  const [pref, setPref] = useState<PrefInicio>(() => lerPref(chavePref, padrao));
  const [editando, setEditando] = useState(false);
  const dados = useCarregar(() => api.get<{ kpis: Kpi[]; grafico: Grafico; contadores: Record<string, number> }>("/inicio"), []);
  // "abertos" na lista inclui os resolvidos (aguardando confirmação); aqui só o que ainda pede ação.
  const meus = useCarregar(async () => {
    const r = await api.get<Pagina<Ticket>>(`/tickets?responsavel_id=${me.usuario?.id}&situacao=abertos&por_pagina=30`);
    return { ...r, dados: r.dados.filter((t) => ["novo", "em_atendimento", "aguardando_cliente"].includes(t.status)).slice(0, 6) };
  }, []);

  function salvar(p: PrefInicio) {
    setPref(p);
    try { localStorage.setItem(chavePref, JSON.stringify(p)); } catch { /* sem storage: vale só nesta visita */ }
  }
  const alternar = (lista: "atalhos" | "kpis", chave: string) =>
    salvar({ ...pref, [lista]: pref[lista].includes(chave) ? pref[lista].filter((x) => x !== chave) : [...pref[lista], chave] });

  if (!dados.dados) return <div className="pagina">{dados.carregando ? <Carregando /> : <MensagemErro erro={dados.erro} aoTentar={dados.recarregar} />}</div>;
  const c = dados.dados.contadores;
  const acaoAtalho: Record<string, [() => void, string]> = {
    meus_abertos: [() => navegar({ nome: "chamados", preset: "meus" }), ""],
    meus_aguardando: [() => navegar({ nome: "chamados", preset: "meus-aguardando" }), ""],
    sem_responsavel: [() => navegar({ nome: "chamados", preset: "sem-responsavel" }), c.sem_responsavel ? "atencao" : ""],
    vencidos: [() => navegar({ nome: "chamados", preset: "vencido" }), c.vencidos ? "critico" : ""],
    chats_espera: [() => navegar({ nome: "chat" }), c.chats_espera ? "atencao" : ""],
  };
  const atalhosDisponiveis = ATALHOS.filter((a) => !a.perm || pode(a.perm));
  const atalhosVisiveis = atalhosDisponiveis.filter((a) => pref.atalhos.includes(a.chave));
  // Mantém a ordem da lista de indicadores, mostrando só os escolhidos.
  const kpisVisiveis = dados.dados.kpis.filter((k) => pref.kpis.includes(k.chave));

  return (
    <div className="pagina">
      <Cabecalho titulo={`Olá, ${me.usuario?.nome.split(" ")[0]}!`}>
        <span className="discreto">{supervisao ? "Resumo dos últimos 7 dias" : "Seus números dos últimos 7 dias"}</span>
        <button type="button" className="botao-secundario" aria-expanded={editando} onClick={() => setEditando(!editando)}>
          {editando ? "Concluir" : "⚙ Personalizar"}
        </button>
      </Cabecalho>

      {editando && (
        <section className="cartao personalizar" aria-label="Personalizar o Início">
          <p className="discreto">Escolha o que aparece no seu Início. Fica salvo neste navegador.</p>
          <div className="personalizar-grupos">
            <fieldset>
              <legend>Atalhos</legend>
              {atalhosDisponiveis.map((a) => (
                <label key={a.chave} className="check"><input type="checkbox" checked={pref.atalhos.includes(a.chave)} onChange={() => alternar("atalhos", a.chave)} /> {a.rotulo}</label>
              ))}
            </fieldset>
            <fieldset>
              <legend>Indicadores</legend>
              {dados.dados.kpis.map((k) => (
                <label key={k.chave} className="check" title={k.definicao}><input type="checkbox" checked={pref.kpis.includes(k.chave)} onChange={() => alternar("kpis", k.chave)} /> {k.rotulo}</label>
              ))}
            </fieldset>
            <fieldset>
              <legend>Blocos</legend>
              <label className="check"><input type="checkbox" checked={pref.grafico} onChange={() => salvar({ ...pref, grafico: !pref.grafico })} /> Gráfico criados × resolvidos</label>
              <label className="check"><input type="checkbox" checked={pref.meus} onChange={() => salvar({ ...pref, meus: !pref.meus })} /> Meus chamados em aberto</label>
            </fieldset>
          </div>
          <div className="acoes"><button type="button" className="botao-link" onClick={() => salvar(padrao)}>Voltar ao padrão</button></div>
        </section>
      )}

      {atalhosVisiveis.length > 0 && (
        <div className="atalhos">
          {atalhosVisiveis.map((a) => {
            const [fn, cls] = acaoAtalho[a.chave];
            return <button key={a.chave} type="button" className={`atalho ${cls}`} onClick={fn}><strong>{c[a.chave] ?? 0}</strong><span>{a.rotulo}</span></button>;
          })}
        </div>
      )}
      {kpisVisiveis.length > 0 && <div className="grade-kpis">{kpisVisiveis.map((k) => <KpiCard key={k.chave} k={k} />)}</div>}
      {(pref.grafico || pref.meus) && (
        <div className={pref.grafico && pref.meus ? "grade-2" : ""}>
          {pref.grafico && (
            <Cartao titulo={supervisao ? "Chamados criados × resolvidos" : "Seus chamados: criados × resolvidos"} subtitulo="Últimos 14 dias">
              <GraficoComTabela g={dados.dados.grafico} titulo="Criados e resolvidos por dia" />
            </Cartao>
          )}
          {pref.meus && (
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
          )}
        </div>
      )}
    </div>
  );
}
