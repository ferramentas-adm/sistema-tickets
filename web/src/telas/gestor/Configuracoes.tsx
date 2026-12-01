// Configurações do gestor (escopo 11.3): gerais, categorias (campos extras e artigos sugeridos),
// filas e membros, políticas de SLA, calendários (turnos e feriados) e respostas padrão.
import { useEffect, useState } from "react";
import type { Artigo, CampoExtra, Categoria, Fila, Nivel, Pagina, RespostaPadrao, Usuario } from "../../api/tipos";
import { Aviso, Cabecalho, Carregando, MensagemErro } from "../../componentes/comuns";
import { useCarregar, useSuporte } from "../../contexto";
import { NIVEIS, NIVEL_TEXTO } from "../../util/formato";

export type Aba = "geral" | "categorias" | "filas" | "sla" | "calendarios" | "respostas";
const ABAS: [Aba, string][] = [
  ["geral", "Geral"], ["categorias", "Categorias"], ["filas", "Filas e membros"],
  ["sla", "Prazos (SLA)"], ["calendarios", "Horário e feriados"], ["respostas", "Respostas padrão"],
];
const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

/** Executa uma ação, mostra erro ou "Salvo." e recarrega. */
function useAcao(recarregar: () => void) {
  const [erro, setErro] = useState<Error | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function rodar(fn: () => Promise<unknown>, msg = "Salvo.") {
    setOcupado(true);
    setErro(null);
    setOk(null);
    try {
      await fn();
      setOk(msg);
      recarregar();
    } catch (e) {
      setErro(e as Error);
    } finally {
      setOcupado(false);
    }
  }
  const feedback = <><MensagemErro erro={erro} /><Aviso texto={ok} tipo="sucesso" /></>;
  return { rodar, ocupado, feedback };
}

export function Configuracoes({ abaInicial = "geral", semAbas = false }: { abaInicial?: Aba; semAbas?: boolean } = {}) {
  const { voltar } = useSuporte();
  const [aba, setAba] = useState<Aba>(abaInicial);
  useEffect(() => setAba(abaInicial), [abaInicial]);
  if (semAbas) {
    const titulo = ABAS.find(([a]) => a === aba)?.[1];
    return (
      <div>
        <div className="secao-topo"><div><h2>{titulo}</h2></div></div>
        {aba === "geral" && <Geral />}
        {aba === "categorias" && <Categorias />}
        {aba === "filas" && <Filas />}
        {aba === "sla" && <Politicas />}
        {aba === "calendarios" && <Calendarios />}
        {aba === "respostas" && <Respostas />}
      </div>
    );
  }
  return (
    <div className="tela tela-larga">
      <Cabecalho titulo="Configurações" aoVoltar={voltar} />
      <div className="abas" role="tablist" aria-label="Seções">
        {ABAS.map(([a, t]) => <button key={a} type="button" role="tab" aria-selected={aba === a} onClick={() => setAba(a)}>{t}</button>)}
      </div>
      {aba === "geral" && <Geral />}
      {aba === "categorias" && <Categorias />}
      {aba === "filas" && <Filas />}
      {aba === "sla" && <Politicas />}
      {aba === "calendarios" && <Calendarios />}
      {aba === "respostas" && <Respostas />}
    </div>
  );
}

// ---------------------------------------------------------------- geral

type Config = { dias_encerramento_auto: number; dias_reabertura: number; tamanho_max_anexo_mb: number; mensagem_deflexao: string; url_chamado_modelo: string | null };

function Geral() {
  const { api } = useSuporte();
  const cfg = useCarregar(() => api.get<Config>("/configuracoes"), []);
  const [form, setForm] = useState<Config | null>(null);
  const { rodar, ocupado, feedback } = useAcao(cfg.recarregar);
  const v = form ?? cfg.dados;
  if (!v) return cfg.carregando ? <Carregando /> : <MensagemErro erro={cfg.erro} aoTentar={cfg.recarregar} />;
  const set = (campo: keyof Config, valor: string | number | null) => setForm({ ...v, [campo]: valor });

  return (
    <form className="bloco" onSubmit={(e) => { e.preventDefault(); rodar(() => api.put("/configuracoes", { ...v, url_chamado_modelo: v.url_chamado_modelo || null })); }}>
      <label className="campo-linha"><span>Encerrar "Aguardando cliente" após (dias úteis)</span>
        <input type="number" min={1} value={v.dias_encerramento_auto} onChange={(e) => set("dias_encerramento_auto", Number(e.target.value))} /></label>
      <label className="campo-linha"><span>Prazo para o cliente reabrir (dias corridos)</span>
        <input type="number" min={1} value={v.dias_reabertura} onChange={(e) => set("dias_reabertura", Number(e.target.value))} /></label>
      <label className="campo-linha"><span>Tamanho máximo de anexo (MB)</span>
        <input type="number" min={1} max={50} value={v.tamanho_max_anexo_mb} onChange={(e) => set("tamanho_max_anexo_mb", Number(e.target.value))} /></label>
      <label className="campo"><span>Mensagem de deflexão (acima do botão Enviar)</span>
        <textarea rows={3} value={v.mensagem_deflexao} onChange={(e) => set("mensagem_deflexao", e.target.value)} /></label>
      <label className="campo"><span>Link do chamado nos e-mails (use {"{id}"} no lugar do id)</span>
        <input placeholder="https://app.exemplo.com/suporte/chamados/{id}" value={v.url_chamado_modelo ?? ""} onChange={(e) => set("url_chamado_modelo", e.target.value)} /></label>
      {feedback}
      <div className="acoes"><button type="submit" className="botao-principal" disabled={ocupado}>Salvar</button></div>
    </form>
  );
}

// ---------------------------------------------------------------- categorias

const CATEGORIA_VAZIA = { nome: "", descricao: "", nivel_padrao: "N1" as Nivel, fila_padrao_id: "", ordem: 0, ativa: true, campos_extras_schema: [] as CampoExtra[], artigos_sugeridos: [] as Artigo[] };

function Categorias() {
  const { api } = useSuporte();
  const dados = useCarregar(async () => {
    const [cats, filas] = await Promise.all([
      api.get<{ dados: Categoria[] }>("/categorias?incluir_inativas=true"),
      api.get<{ dados: Fila[] }>("/filas"),
    ]);
    return { categorias: cats.dados, filas: filas.dados };
  }, []);
  const [editando, setEditando] = useState<(typeof CATEGORIA_VAZIA & { id?: string }) | null>(null);
  const { rodar, ocupado, feedback } = useAcao(() => { dados.recarregar(); setEditando(null); });

  if (!dados.dados) return dados.carregando ? <Carregando /> : <MensagemErro erro={dados.erro} aoTentar={dados.recarregar} />;
  const filas = dados.dados.filas;

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!editando) return;
    const { id, ...corpo } = editando;
    const limpo = {
      ...corpo,
      descricao: corpo.descricao || null,
      campos_extras_schema: corpo.campos_extras_schema.filter((c) => c.chave && c.rotulo).map((c) => ({ ...c, tipo: "texto" })),
      artigos_sugeridos: corpo.artigos_sugeridos.filter((a) => a.titulo && a.url),
    };
    rodar(() => (id ? api.patch(`/categorias/${id}`, limpo) : api.post("/categorias", limpo)));
  }

  return (
    <section className="bloco">
      {feedback}
      {!editando && (
        <>
          <div className="acoes"><button type="button" className="botao-principal"
            onClick={() => setEditando({ ...CATEGORIA_VAZIA, fila_padrao_id: filas.find((f) => f.nivel === "N1")?.id ?? "" })}>Nova categoria</button></div>
          <table className="tabela">
            <thead><tr><th>Ordem</th><th>Nome</th><th>Nível</th><th>Fila</th><th>Campos extras</th><th>Artigos</th><th>Ativa</th><th /></tr></thead>
            <tbody>
              {dados.dados.categorias.map((c) => (
                <tr key={c.id}>
                  <td>{c.ordem}</td><td>{c.nome}</td><td>{NIVEL_TEXTO[c.nivel_padrao]}</td>
                  <td>{filas.find((f) => f.id === c.fila_padrao_id)?.nome}</td>
                  <td>{c.campos_extras_schema.length}</td><td>{c.artigos_sugeridos.length}</td><td>{c.ativa ? "Sim" : "Não"}</td>
                  <td><button type="button" className="botao-link" onClick={() => setEditando({ ...c, descricao: c.descricao ?? "" })}>Editar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {editando && (
        <form onSubmit={salvar}>
          <label className="campo"><span>Nome</span><input value={editando.nome} required onChange={(e) => setEditando({ ...editando, nome: e.target.value })} /></label>
          <label className="campo"><span>Descrição</span><input value={editando.descricao} onChange={(e) => setEditando({ ...editando, descricao: e.target.value })} /></label>
          <div className="linha-campos">
            <label className="campo"><span>Nível padrão</span>
              <select value={editando.nivel_padrao} onChange={(e) => setEditando({ ...editando, nivel_padrao: e.target.value as Nivel })}>
                {NIVEIS.map((n) => <option key={n} value={n}>{NIVEL_TEXTO[n]}</option>)}</select></label>
            <label className="campo"><span>Fila padrão</span>
              <select value={editando.fila_padrao_id} required onChange={(e) => setEditando({ ...editando, fila_padrao_id: e.target.value })}>
                <option value="">Escolha…</option>
                {filas.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select></label>
            <label className="campo"><span>Ordem</span><input type="number" value={editando.ordem} onChange={(e) => setEditando({ ...editando, ordem: Number(e.target.value) })} /></label>
            <label className="campo-check"><input type="checkbox" checked={editando.ativa} onChange={(e) => setEditando({ ...editando, ativa: e.target.checked })} /> Ativa</label>
          </div>

          <fieldset><legend>Campos extras</legend>
            {editando.campos_extras_schema.map((c, i) => (
              <div className="linha-campos" key={i}>
                <input aria-label="Chave" placeholder="chave (ex.: email_usado)" value={c.chave}
                  onChange={(e) => { const l = [...editando.campos_extras_schema]; l[i] = { ...c, chave: e.target.value.replace(/[^a-z0-9_]/gi, "_").toLowerCase() }; setEditando({ ...editando, campos_extras_schema: l }); }} />
                <input aria-label="Rótulo" placeholder="Rótulo (ex.: E-mail usado)" value={c.rotulo}
                  onChange={(e) => { const l = [...editando.campos_extras_schema]; l[i] = { ...c, rotulo: e.target.value }; setEditando({ ...editando, campos_extras_schema: l }); }} />
                <label className="campo-check"><input type="checkbox" checked={!!c.obrigatorio}
                  onChange={(e) => { const l = [...editando.campos_extras_schema]; l[i] = { ...c, obrigatorio: e.target.checked }; setEditando({ ...editando, campos_extras_schema: l }); }} /> Obrigatório</label>
                <button type="button" className="botao-link" onClick={() => setEditando({ ...editando, campos_extras_schema: editando.campos_extras_schema.filter((_, j) => j !== i) })}>remover</button>
              </div>
            ))}
            <button type="button" className="botao-secundario" onClick={() => setEditando({ ...editando, campos_extras_schema: [...editando.campos_extras_schema, { chave: "", rotulo: "", tipo: "texto", obrigatorio: false }] })}>+ Campo</button>
          </fieldset>

          <fieldset><legend>Artigos sugeridos (FAQ e tutoriais)</legend>
            {editando.artigos_sugeridos.map((a, i) => (
              <div className="linha-campos" key={i}>
                <input aria-label="Título" placeholder="Título" value={a.titulo}
                  onChange={(e) => { const l = [...editando.artigos_sugeridos]; l[i] = { ...a, titulo: e.target.value }; setEditando({ ...editando, artigos_sugeridos: l }); }} />
                <input aria-label="Link" placeholder="https://…" type="url" value={a.url}
                  onChange={(e) => { const l = [...editando.artigos_sugeridos]; l[i] = { ...a, url: e.target.value }; setEditando({ ...editando, artigos_sugeridos: l }); }} />
                <button type="button" className="botao-link" onClick={() => setEditando({ ...editando, artigos_sugeridos: editando.artigos_sugeridos.filter((_, j) => j !== i) })}>remover</button>
              </div>
            ))}
            <button type="button" className="botao-secundario" onClick={() => setEditando({ ...editando, artigos_sugeridos: [...editando.artigos_sugeridos, { titulo: "", url: "" }] })}>+ Artigo</button>
          </fieldset>

          <div className="acoes">
            <button type="button" className="botao-secundario" onClick={() => setEditando(null)}>Cancelar</button>
            <button type="submit" className="botao-principal" disabled={ocupado}>Salvar categoria</button>
          </div>
        </form>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- filas e membros

function Filas() {
  const { api } = useSuporte();
  const filas = useCarregar(() => api.get<{ dados: Fila[] }>("/filas"), []);
  const time = useCarregar(async () => (await api.get<Pagina<Usuario>>("/usuarios?por_pagina=100")).dados.filter((u) => u.perfil !== "cliente" && u.ativo), []);
  const [selecionada, setSelecionada] = useState<string | null>(null);
  const membros = useCarregar(async () => (selecionada ? (await api.get<{ dados: (Usuario & { ativo: boolean })[] }>(`/filas/${selecionada}/membros`)).dados : []), [selecionada]);
  const [nova, setNova] = useState({ nome: "", nivel: "N1" as Nivel });
  const [novoMembro, setNovoMembro] = useState("");
  const { rodar, ocupado, feedback } = useAcao(() => { filas.recarregar(); membros.recarregar(); });

  if (!filas.dados) return filas.carregando ? <Carregando /> : <MensagemErro erro={filas.erro} aoTentar={filas.recarregar} />;
  return (
    <section className="bloco">
      {feedback}
      <table className="tabela">
        <thead><tr><th>Fila</th><th>Nível</th><th>Ativa</th><th /></tr></thead>
        <tbody>
          {filas.dados.dados.map((f) => (
            <tr key={f.id} className={selecionada === f.id ? "selecionada" : ""}>
              <td>{f.nome}</td><td>{NIVEL_TEXTO[f.nivel]}</td>
              <td><label className="campo-check"><input type="checkbox" checked={f.ativa} disabled={ocupado}
                onChange={(e) => rodar(() => api.patch(`/filas/${f.id}`, { ativa: e.target.checked }))} /> {f.ativa ? "Sim" : "Não"}</label></td>
              <td><button type="button" className="botao-link" onClick={() => setSelecionada(f.id)}>Membros</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <form className="linha-campos" onSubmit={(e) => { e.preventDefault(); rodar(() => api.post("/filas", nova), "Fila criada."); setNova({ nome: "", nivel: "N1" }); }}>
        <input aria-label="Nome da fila" placeholder="Nova fila" value={nova.nome} required onChange={(e) => setNova({ ...nova, nome: e.target.value })} />
        <select aria-label="Nível" value={nova.nivel} onChange={(e) => setNova({ ...nova, nivel: e.target.value as Nivel })}>{NIVEIS.map((n) => <option key={n} value={n}>{NIVEL_TEXTO[n]}</option>)}</select>
        <button type="submit" className="botao-secundario" disabled={ocupado}>Criar fila</button>
      </form>

      {selecionada && (
        <div className="bloco">
          <h2>Membros de {filas.dados.dados.find((f) => f.id === selecionada)?.nome}</h2>
          <ul className="lista-compacta">
            {membros.dados?.map((m) => (
              <li key={m.id}>{m.nome} <span className="discreto">({m.perfil})</span>{" "}
                <button type="button" className="botao-link" onClick={() => rodar(() => api.apagar(`/filas/${selecionada}/membros/${m.id}`), "Membro removido.")}>remover</button></li>
            ))}
            {membros.dados?.length === 0 && <li className="discreto">Nenhum membro.</li>}
          </ul>
          <form className="linha-campos" onSubmit={(e) => { e.preventDefault(); rodar(() => api.post(`/filas/${selecionada}/membros`, { usuario_id: novoMembro }), "Membro adicionado."); setNovoMembro(""); }}>
            <select aria-label="Atendente" value={novoMembro} required onChange={(e) => setNovoMembro(e.target.value)}>
              <option value="">Adicionar atendente…</option>
              {time.dados?.filter((u) => !membros.dados?.some((m) => m.id === u.id)).map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
            </select>
            <button type="submit" className="botao-secundario" disabled={ocupado || !novoMembro}>Adicionar</button>
          </form>
          <p className="dica">Atendentes aparecem aqui depois do primeiro acesso ou da sincronização com a plataforma.</p>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- políticas de SLA

type Politica = { id: string; nivel: Nivel; prioridade: string | null; prazo_resolucao_min: number; alerta_percentual: number; calendario_id: string; ativa: boolean };

function Politicas() {
  const { api } = useSuporte();
  const pol = useCarregar(() => api.get<{ dados: Politica[] }>("/politicas-sla"), []);
  const [horas, setHoras] = useState<Record<string, number>>({});
  const [alerta, setAlerta] = useState<Record<string, number>>({});
  const { rodar, ocupado, feedback } = useAcao(pol.recarregar);
  if (!pol.dados) return pol.carregando ? <Carregando /> : <MensagemErro erro={pol.erro} aoTentar={pol.recarregar} />;
  return (
    <section className="bloco">
      <p className="dica">Prazo de resolução em horas úteis (só conta o horário comercial, sem feriados). Mudanças valem para chamados novos e recalculados.</p>
      {feedback}
      <table className="tabela">
        <thead><tr><th>Nível</th><th>Prioridade</th><th>Prazo (horas úteis)</th><th>Alerta (%)</th><th>Ativa</th><th /></tr></thead>
        <tbody>
          {pol.dados.dados.map((p) => (
            <tr key={p.id}>
              <td>{NIVEL_TEXTO[p.nivel]}</td><td>{p.prioridade ?? "Todas"}</td>
              <td><input type="number" min={1} aria-label={`Prazo ${NIVEL_TEXTO[p.nivel]}`} value={horas[p.id] ?? p.prazo_resolucao_min / 60}
                onChange={(e) => setHoras({ ...horas, [p.id]: Number(e.target.value) })} /></td>
              <td><input type="number" min={1} max={100} aria-label={`Alerta ${NIVEL_TEXTO[p.nivel]}`} value={alerta[p.id] ?? p.alerta_percentual}
                onChange={(e) => setAlerta({ ...alerta, [p.id]: Number(e.target.value) })} /></td>
              <td>{p.ativa ? "Sim" : "Não"}</td>
              <td><button type="button" className="botao-link" disabled={ocupado}
                onClick={() => rodar(() => api.patch(`/politicas-sla/${p.id}`, {
                  prazo_resolucao_min: Math.round((horas[p.id] ?? p.prazo_resolucao_min / 60) * 60),
                  alerta_percentual: alerta[p.id] ?? p.alerta_percentual,
                }))}>Salvar</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

// ---------------------------------------------------------------- calendários

type Calendario = { id: string; nome: string; fuso: string; padrao: boolean };
type Turno = { id: string; dia_semana: number; inicio: string; fim: string };
type Feriado = { id: string; data: string; descricao: string; recorrente_anual: boolean };

function Calendarios() {
  const { api } = useSuporte();
  const cals = useCarregar(() => api.get<{ dados: Calendario[] }>("/calendarios"), []);
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const cal = selecionado ?? cals.dados?.dados.find((c) => c.padrao)?.id ?? cals.dados?.dados[0]?.id ?? null;
  const turnos = useCarregar(async () => (cal ? (await api.get<{ dados: Turno[] }>(`/calendarios/${cal}/turnos`)).dados : []), [cal]);
  const feriados = useCarregar(async () => (cal ? (await api.get<{ dados: Feriado[] }>(`/feriados?calendario_id=${cal}`)).dados : []), [cal]);
  const [turno, setTurno] = useState({ dia_semana: 1, inicio: "09:00", fim: "18:00" });
  const [feriado, setFeriado] = useState({ data: "", descricao: "", recorrente_anual: false });
  const { rodar, ocupado, feedback } = useAcao(() => { turnos.recarregar(); feriados.recarregar(); });

  if (!cals.dados) return cals.carregando ? <Carregando /> : <MensagemErro erro={cals.erro} aoTentar={cals.recarregar} />;
  return (
    <section className="bloco">
      <label className="campo-linha"><span>Calendário</span>
        <select value={cal ?? ""} onChange={(e) => setSelecionado(e.target.value)}>
          {cals.dados.dados.map((c) => <option key={c.id} value={c.id}>{c.nome}{c.padrao ? " (padrão)" : ""} · {c.fuso}</option>)}
        </select></label>
      {feedback}
      <div className="duas-colunas">
        <div>
          <h2>Turnos</h2>
          <ul className="lista-compacta">
            {turnos.dados?.map((t) => (
              <li key={t.id}>{DIAS[t.dia_semana]}: {t.inicio}–{t.fim}{" "}
                <button type="button" className="botao-link" onClick={() => rodar(() => api.apagar(`/calendarios/${cal}/turnos/${t.id}`), "Turno removido.")}>remover</button></li>
            ))}
          </ul>
          <form className="linha-campos" onSubmit={(e) => { e.preventDefault(); rodar(() => api.post(`/calendarios/${cal}/turnos`, turno), "Turno adicionado."); }}>
            <select aria-label="Dia" value={turno.dia_semana} onChange={(e) => setTurno({ ...turno, dia_semana: Number(e.target.value) })}>
              {DIAS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>
            <input aria-label="Início" type="time" value={turno.inicio} onChange={(e) => setTurno({ ...turno, inicio: e.target.value })} />
            <input aria-label="Fim" type="time" value={turno.fim} onChange={(e) => setTurno({ ...turno, fim: e.target.value })} />
            <button type="submit" className="botao-secundario" disabled={ocupado}>Adicionar turno</button>
          </form>
          <p className="dica">Para pausa de almoço, cadastre dois turnos no mesmo dia (ex.: 9h–12h e 13h–18h).</p>
        </div>
        <div>
          <h2>Feriados</h2>
          <ul className="lista-compacta">
            {feriados.dados?.map((f) => (
              <li key={f.id}>{f.data.slice(8, 10)}/{f.data.slice(5, 7)}{f.recorrente_anual ? " (todo ano)" : `/${f.data.slice(0, 4)}`} — {f.descricao}{" "}
                <button type="button" className="botao-link" onClick={() => rodar(() => api.apagar(`/feriados/${f.id}`), "Feriado removido.")}>remover</button></li>
            ))}
          </ul>
          <form className="linha-campos" onSubmit={(e) => { e.preventDefault(); rodar(() => api.post("/feriados", { ...feriado, calendario_id: cal }), "Feriado adicionado."); }}>
            <input aria-label="Data" type="date" value={feriado.data} required onChange={(e) => setFeriado({ ...feriado, data: e.target.value })} />
            <input aria-label="Descrição" placeholder="Descrição" value={feriado.descricao} required onChange={(e) => setFeriado({ ...feriado, descricao: e.target.value })} />
            <label className="campo-check"><input type="checkbox" checked={feriado.recorrente_anual} onChange={(e) => setFeriado({ ...feriado, recorrente_anual: e.target.checked })} /> Todo ano</label>
            <button type="submit" className="botao-secundario" disabled={ocupado}>Adicionar</button>
          </form>
        </div>
      </div>
      <p className="dica">Mudanças no calendário não recalculam chamados já abertos.</p>
    </section>
  );
}

// ---------------------------------------------------------------- respostas padrão

function Respostas() {
  const { api } = useSuporte();
  const lista = useCarregar(() => api.get<{ dados: RespostaPadrao[] }>("/respostas-padrao"), []);
  const [editando, setEditando] = useState<{ id?: string; titulo: string; corpo: string; ativa: boolean } | null>(null);
  const { rodar, ocupado, feedback } = useAcao(() => { lista.recarregar(); setEditando(null); });
  if (!lista.dados) return lista.carregando ? <Carregando /> : <MensagemErro erro={lista.erro} aoTentar={lista.recarregar} />;
  return (
    <section className="bloco">
      <p className="dica">Variáveis disponíveis: {"{{cliente_nome}}"} e {"{{numero}}"}.</p>
      {feedback}
      {!editando && (
        <>
          <div className="acoes"><button type="button" className="botao-principal" onClick={() => setEditando({ titulo: "", corpo: "", ativa: true })}>Nova resposta</button></div>
          <ul className="lista-compacta">
            {lista.dados.dados.map((r) => (
              <li key={r.id}><strong>{r.titulo}</strong>{!r.ativa && <span className="discreto"> (inativa)</span>}{" "}
                <button type="button" className="botao-link" onClick={() => setEditando(r)}>editar</button>{" "}
                <button type="button" className="botao-link" onClick={() => rodar(() => api.apagar(`/respostas-padrao/${r.id}`), "Removida.")}>apagar</button></li>
            ))}
            {lista.dados.dados.length === 0 && <li className="discreto">Nenhuma resposta padrão.</li>}
          </ul>
        </>
      )}
      {editando && (
        <form onSubmit={(e) => { e.preventDefault(); const { id, ...c } = editando; rodar(() => (id ? api.patch(`/respostas-padrao/${id}`, c) : api.post("/respostas-padrao", c))); }}>
          <label className="campo"><span>Título</span><input value={editando.titulo} required onChange={(e) => setEditando({ ...editando, titulo: e.target.value })} /></label>
          <label className="campo"><span>Texto</span><textarea rows={5} value={editando.corpo} required onChange={(e) => setEditando({ ...editando, corpo: e.target.value })} /></label>
          <label className="campo-check"><input type="checkbox" checked={editando.ativa} onChange={(e) => setEditando({ ...editando, ativa: e.target.checked })} /> Ativa</label>
          <div className="acoes">
            <button type="button" className="botao-secundario" onClick={() => setEditando(null)}>Cancelar</button>
            <button type="submit" className="botao-principal" disabled={ocupado}>Salvar</button>
          </div>
        </form>
      )}
    </section>
  );
}
