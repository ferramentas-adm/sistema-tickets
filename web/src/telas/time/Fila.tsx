// Fila de atendimento (escopo 11.2): abas por fila e "Meus chamados"; colunas número, empresa,
// assunto, categoria, status, prioridade, responsável e tempo restante; vencimento mais próximo
// primeiro; cor do SLA (verde, amarelo, vermelho, cinza) com ícone e texto; filtros.
import { useEffect, useState } from "react";
import { consulta } from "../../api/cliente";
import type { Categoria, Fila as TFila, Pagina, Ref, Ticket, Usuario } from "../../api/tipos";
import { Cabecalho, Carregando, EtiquetaSla, EtiquetaStatus, MensagemErro } from "../../componentes/comuns";
import { useCarregar, useSuporte } from "../../contexto";
import { tempoRestante } from "../../util/formato";

type Aba = { tipo: "fila"; id: string } | { tipo: "meus" } | { tipo: "todos" };
const ATUALIZAR_MS = 60_000;
const PRIORIDADE_TEXTO = { baixa: "Baixa", normal: "Normal", alta: "Alta", urgente: "Urgente" } as const;

const FILTROS_VAZIOS = { status: "", prioridade: "", categoria_id: "", empresa_cliente_id: "", responsavel_id: "", sla: "", busca: "" };

/** Atalhos do menu lateral (Chamados › Situação, Prazos, Prioridade; Meus chamados). */
const PRESETS: Record<string, { titulo: string; aba: Aba; filtros: Partial<typeof FILTROS_VAZIOS> }> = {
  abertos: { titulo: "Chamados abertos", aba: { tipo: "todos" }, filtros: {} },
  "sem-responsavel": { titulo: "Aguardando atendente", aba: { tipo: "todos" }, filtros: { status: "novo" } },
  em_atendimento: { titulo: "Em atendimento", aba: { tipo: "todos" }, filtros: { status: "em_atendimento" } },
  aguardando_cliente: { titulo: "Aguardando cliente", aba: { tipo: "todos" }, filtros: { status: "aguardando_cliente" } },
  resolvido: { titulo: "Resolvidos", aba: { tipo: "todos" }, filtros: { status: "resolvido" } },
  fechado: { titulo: "Fechados", aba: { tipo: "todos" }, filtros: { status: "fechado" } },
  vencido: { titulo: "Prazo vencido", aba: { tipo: "todos" }, filtros: { sla: "vencido" } },
  alerta: { titulo: "Perto de vencer", aba: { tipo: "todos" }, filtros: { sla: "alerta" } },
  urgente: { titulo: "Prioridade urgente", aba: { tipo: "todos" }, filtros: { prioridade: "urgente" } },
  alta: { titulo: "Prioridade alta", aba: { tipo: "todos" }, filtros: { prioridade: "alta" } },
  meus: { titulo: "Meus chamados em aberto", aba: { tipo: "meus" }, filtros: {} },
  "meus-aguardando": { titulo: "Meus chamados aguardando o cliente", aba: { tipo: "meus" }, filtros: { status: "aguardando_cliente" } },
  "meus-resolvidos": { titulo: "Meus chamados resolvidos", aba: { tipo: "meus" }, filtros: { status: "resolvido" } },
};

export function Fila({ preset }: { preset?: string } = {}) {
  const { api, me, ir } = useSuporte();
  const gestor = me.perfil === "gestor";
  const p = preset ? PRESETS[preset] : undefined;
  const [aba, setAba] = useState<Aba>(p?.aba ?? { tipo: "meus" });
  const [filtros, setFiltros] = useState({ ...FILTROS_VAZIOS, ...p?.filtros });
  const [pagina, setPagina] = useState(1);
  useEffect(() => {
    setAba(p?.aba ?? { tipo: "meus" }); setFiltros({ ...FILTROS_VAZIOS, ...p?.filtros }); setPagina(1);
  }, [preset]); // eslint-disable-line react-hooks/exhaustive-deps

  const filas = useCarregar(() => api.get<{ dados: TFila[] }>("/filas"), []);
  const apoio = useCarregar(async () => {
    const [cats, emps, usu] = await Promise.all([
      api.get<{ dados: Categoria[] }>("/categorias"),
      api.get<{ dados: Ref[] }>("/empresas-clientes"),
      api.get<Pagina<Usuario>>("/usuarios?por_pagina=100"),
    ]);
    return { categorias: cats.dados, empresas: emps.dados, time: usu.dados.filter((u) => u.perfil !== "cliente" && u.ativo) };
  }, []);

  const lista = useCarregar(() => {
    const extra = aba.tipo === "fila" ? { fila_id: aba.id } : aba.tipo === "meus" ? { responsavel_id: me.usuario!.id } : {};
    return api.get<Pagina<Ticket>>(`/tickets${consulta({
      ...filtros, ...extra, situacao: filtros.status ? undefined : "abertos", pagina, por_pagina: 50, ordenar: "sla_vence_em",
    })}`);
  }, [JSON.stringify(aba), JSON.stringify(filtros), pagina]);

  useEffect(() => {
    const t = setInterval(lista.recarregar, ATUALIZAR_MS);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtro = (campo: keyof typeof filtros) => ({
    value: filtros[campo],
    onChange: (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => { setFiltros({ ...filtros, [campo]: e.target.value }); setPagina(1); },
  });
  const ativa = (a: Aba) => JSON.stringify(a) === JSON.stringify(aba);
  const totalPaginas = lista.dados ? Math.max(1, Math.ceil(lista.dados.total / lista.dados.por_pagina)) : 1;

  return (
    <div className="pagina">
      <Cabecalho titulo={p?.titulo ?? "Filas de atendimento"}>
        {lista.dados && <span className="discreto">{lista.dados.total} chamado{lista.dados.total === 1 ? "" : "s"}</span>}
        {gestor && !me.demonstracao && <button type="button" className="botao-secundario" onClick={() => ir({ nome: "configuracoes" })}>Configurações</button>}
      </Cabecalho>

      {!p && <div className="abas" role="tablist" aria-label="Filas">
        <button type="button" role="tab" aria-selected={ativa({ tipo: "meus" })} onClick={() => { setAba({ tipo: "meus" }); setPagina(1); }}>Meus chamados</button>
        {filas.dados?.dados.filter((f) => f.ativa).map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={ativa({ tipo: "fila", id: f.id })}
            onClick={() => { setAba({ tipo: "fila", id: f.id }); setPagina(1); }}>{f.nome}</button>
        ))}
        {gestor && <button type="button" role="tab" aria-selected={ativa({ tipo: "todos" })} onClick={() => { setAba({ tipo: "todos" }); setPagina(1); }}>Todos</button>}
      </div>}

      <form className="filtros" onSubmit={(e) => e.preventDefault()} aria-label="Filtros">
        <input type="search" placeholder="Buscar assunto ou #número" {...filtro("busca")} />
        <select aria-label="Status" {...filtro("status")}>
          <option value="">Abertos</option>
          <option value="novo">Novo</option>
          <option value="em_atendimento">Em atendimento</option>
          <option value="aguardando_cliente">Aguardando cliente</option>
          <option value="resolvido">Resolvido</option>
          <option value="fechado">Fechado</option>
        </select>
        <select aria-label="Prioridade" {...filtro("prioridade")}>
          <option value="">Prioridade</option>
          {Object.entries(PRIORIDADE_TEXTO).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
        <select aria-label="Categoria" {...filtro("categoria_id")}>
          <option value="">Categoria</option>
          {apoio.dados?.categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <select aria-label="Empresa" {...filtro("empresa_cliente_id")}>
          <option value="">Empresa</option>
          {apoio.dados?.empresas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        {aba.tipo !== "meus" && (
          <select aria-label="Responsável" {...filtro("responsavel_id")}>
            <option value="">Responsável</option>
            {apoio.dados?.time.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
          </select>
        )}
        <select aria-label="SLA" {...filtro("sla")}>
          <option value="">SLA</option>
          <option value="no_prazo">No prazo</option>
          <option value="alerta">Perto de vencer</option>
          <option value="vencido">Vencido</option>
        </select>
      </form>

      {lista.carregando && !lista.dados && <Carregando />}
      <MensagemErro erro={lista.erro ?? filas.erro} aoTentar={lista.recarregar} />

      <div className="tabela-rolagem">
        <table className="tabela">
          <thead>
            <tr>
              <th scope="col">Nº</th><th scope="col">Empresa</th><th scope="col">Assunto</th><th scope="col">Categoria</th>
              <th scope="col">Status</th><th scope="col">Prioridade</th><th scope="col">Responsável</th><th scope="col">SLA</th>
            </tr>
          </thead>
          <tbody>
            {lista.dados?.dados.map((t) => (
              <tr key={t.id} tabIndex={0} onClick={() => ir({ nome: "detalhe", id: t.id })}
                onKeyDown={(e) => e.key === "Enter" && ir({ nome: "detalhe", id: t.id })}>
                <td className="numero">#{t.numero}</td>
                <td>{t.empresa_cliente.nome}</td>
                <td className="assunto">{t.assunto}</td>
                <td>{t.categoria.nome}</td>
                <td><EtiquetaStatus status={t.status} /></td>
                <td className={`prioridade-${t.prioridade}`}>{PRIORIDADE_TEXTO[t.prioridade]}</td>
                <td>{t.responsavel?.nome ?? <span className="discreto">—</span>}</td>
                <td><EtiquetaSla ticket={t} texto={tempoRestante(t)} /></td>
              </tr>
            ))}
            {lista.dados?.dados.length === 0 && (
              <tr><td colSpan={8} className="discreto">Nenhum chamado com estes filtros.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {totalPaginas > 1 && (
        <nav className="paginacao" aria-label="Páginas">
          <button type="button" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>Anterior</button>
          <span>Página {pagina} de {totalPaginas} · {lista.dados?.total} chamados</span>
          <button type="button" disabled={pagina >= totalPaginas} onClick={() => setPagina(pagina + 1)}>Próxima</button>
        </nav>
      )}
    </div>
  );
}
