// Chamados do time (escopo 11.2): um bloco só, separado em duas abas — "Sem responsável" (a fila, esperando
// alguém) e "Com responsável". Atendente vê só os dele na aba Com responsável (a API garante); quem tem
// chamados.ver_todos vê todos e filtra pelo responsável. Os filtros ficam dentro da tela (situação, fila,
// nível, prioridade, categoria, empresa, responsável, prazo e período) e a visualização (Lista ou Quadro) também.
// Lista: número, empresa, assunto, categoria, status, prioridade, responsável e tempo restante;
// vencimento mais próximo primeiro; cor do SLA (verde, amarelo, vermelho, cinza) com ícone e texto.
import { useEffect, useState } from "react";
import { consulta } from "../../api/cliente";
import type { Categoria, Fila as TFila, Pagina, Ref, Ticket, Usuario } from "../../api/tipos";
import { Cabecalho, Carregando, EtiquetaSla, EtiquetaStatus, MensagemErro } from "../../componentes/comuns";
import { useCarregar, useSuporte } from "../../contexto";
import { Kanban } from "../../sistema/Kanban";
import { nomeNivel, tempoRestante } from "../../util/formato";

const ATUALIZAR_MS = 60_000;
const PRIORIDADE_TEXTO = { baixa: "Baixa", normal: "Normal", alta: "Alta", urgente: "Urgente" } as const;

/** situacao: "abertos" (padrão), "todos", "fechados" ou um status específico. */
export const FILTROS_VAZIOS = {
  busca: "", situacao: "abertos", fila_id: "", nivel: "", prioridade: "", categoria_id: "",
  empresa_cliente_id: "", responsavel_id: "", sla: "", criado_de: "", criado_ate: "",
};
type Filtros = typeof FILTROS_VAZIOS;
type Visao = "lista" | "quadro";
type Aba = "sem" | "com";

/** Atalhos que chegam de outras telas (ex.: cartões do Início) e já abrem com filtros. */
const ABA_DO_PRESET: Record<string, Aba> = { "sem-responsavel": "sem", meus: "com", "meus-aguardando": "com", "meus-resolvidos": "com" };
const PRESETS: Record<string, Partial<Filtros>> = {
  abertos: {},
  "sem-responsavel": {},
  em_atendimento: { situacao: "em_atendimento" },
  aguardando_cliente: { situacao: "aguardando_cliente" },
  resolvido: { situacao: "resolvido" },
  fechado: { situacao: "fechado" },
  vencido: { sla: "vencido" },
  alerta: { sla: "alerta" },
  urgente: { prioridade: "urgente" },
  alta: { prioridade: "alta" },
  meus: {},
  "meus-aguardando": { situacao: "aguardando_cliente" },
  "meus-resolvidos": { situacao: "resolvido" },
};

const STATUS_DA_SITUACAO = ["novo", "em_atendimento", "aguardando_cliente", "resolvido", "fechado"];

/** Converte os filtros da tela nos parâmetros de GET /tickets. */
function parametros(f: Filtros, aba: Aba) {
  const { situacao, criado_de, criado_ate, responsavel_id, ...resto } = f;
  return {
    ...resto,
    atribuicao: aba === "sem" ? "sem_responsavel" : "com_responsavel",
    responsavel_id: aba === "com" ? responsavel_id : undefined,
    status: STATUS_DA_SITUACAO.includes(situacao) ? situacao : undefined,
    situacao: situacao === "abertos" || situacao === "fechados" ? situacao : undefined,
    // Datas do filtro são dias inteiros no fuso do navegador.
    criado_de: criado_de ? new Date(`${criado_de}T00:00:00`).toISOString() : undefined,
    criado_ate: criado_ate ? new Date(`${criado_ate}T23:59:59.999`).toISOString() : undefined,
  };
}

const CHAVE_VISAO = "suporte-chamados-visao";
const CHAVE_ABA = "suporte-chamados-aba";

export function Fila({ preset, visao: visaoInicial }: { preset?: string; visao?: Visao } = {}) {
  const { api, me, ir, pode } = useSuporte();
  const verTodos = pode("chamados.ver_todos");
  const filtrosDoPreset = (p?: string): Filtros => ({
    ...FILTROS_VAZIOS, ...(p ? PRESETS[p] : {}),
    // "Meus" (atalho do Início) para quem vê todos: fixa o responsável em quem está logado.
    ...(p?.startsWith("meus") && verTodos && me.usuario ? { responsavel_id: me.usuario.id } : {}),
  });
  const [filtros, setFiltros] = useState<Filtros>(() => filtrosDoPreset(preset));
  const [aba, setAbaEstado] = useState<Aba>(() => (preset ? ABA_DO_PRESET[preset] : undefined) ?? ((localStorage.getItem(CHAVE_ABA) as Aba | null) ?? "sem"));
  const [pagina, setPagina] = useState(1);
  const [visao, setVisao] = useState<Visao>(() => visaoInicial ?? ((localStorage.getItem(CHAVE_VISAO) as Visao | null) ?? "lista"));
  const [maisFiltros, setMaisFiltros] = useState(false);
  useEffect(() => {
    setFiltros(filtrosDoPreset(preset)); setPagina(1);
    if (preset && ABA_DO_PRESET[preset]) setAbaEstado(ABA_DO_PRESET[preset]);
  }, [preset]); // eslint-disable-line react-hooks/exhaustive-deps
  const setAba = (a: Aba) => { setAbaEstado(a); setPagina(1); try { localStorage.setItem(CHAVE_ABA, a); } catch { /* sem storage */ } };

  const apoio = useCarregar(async () => {
    const [filas, cats, emps, usu] = await Promise.all([
      api.get<{ dados: TFila[] }>("/filas"),
      api.get<{ dados: Categoria[] }>("/categorias"),
      api.get<{ dados: Ref[] }>("/empresas-clientes"),
      api.get<Pagina<Usuario>>("/usuarios?por_pagina=100"),
    ]);
    return { filas: filas.dados.filter((f) => f.ativa), categorias: cats.dados, empresas: emps.dados, time: usu.dados.filter((u) => u.perfil !== "cliente" && u.ativo) };
  }, []);

  const lista = useCarregar(() => {
    if (visao === "quadro") return Promise.resolve(null);
    return api.get<Pagina<Ticket>>(`/tickets${consulta({ ...parametros(filtros, aba), pagina, por_pagina: 50, ordenar: "sla_vence_em" })}`);
  }, [JSON.stringify(filtros), pagina, visao, aba]);
  // Quantos há em cada aba com os filtros atuais (o número aparece na aba).
  const totais = useCarregar(async () => {
    const f = visao === "quadro" ? { ...filtros, situacao: "abertos" } : filtros;
    const [sem, com] = await Promise.all((["sem", "com"] as Aba[]).map((a) => api.get<Pagina<Ticket>>(`/tickets${consulta({ ...parametros(f, a), por_pagina: 1 })}`)));
    return { sem: sem.total, com: com.total };
  }, [JSON.stringify(filtros), visao]);

  useEffect(() => {
    const t = setInterval(() => { lista.recarregar(); totais.recarregar(); }, ATUALIZAR_MS);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mudar = (campo: keyof Filtros, valor: string) => { setFiltros((f) => ({ ...f, [campo]: valor })); setPagina(1); };
  const filtro = (campo: keyof Filtros) => ({
    value: filtros[campo],
    onChange: (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => mudar(campo, e.target.value),
  });
  const trocarVisao = (v: Visao) => { setVisao(v); try { localStorage.setItem(CHAVE_VISAO, v); } catch { /* sem storage */ } };
  const ativos = (Object.keys(FILTROS_VAZIOS) as (keyof Filtros)[]).filter((k) => filtros[k] !== FILTROS_VAZIOS[k]).length;
  const extrasAtivos = (["categoria_id", "empresa_cliente_id", "nivel", "criado_de", "criado_ate"] as const).some((k) => filtros[k]);
  const dados = lista.dados;
  const totalPaginas = dados ? Math.max(1, Math.ceil(dados.total / dados.por_pagina)) : 1;

  return (
    <div className={`pagina ${visao === "quadro" ? "pagina-kanban" : ""}`}>
      <Cabecalho titulo="Chamados">
        {visao === "lista" && dados && <span className="discreto">{dados.total} chamado{dados.total === 1 ? "" : "s"}</span>}
        <div className="alternador" role="group" aria-label="Visualização">
          <button type="button" aria-pressed={visao === "lista"} onClick={() => trocarVisao("lista")}>Lista</button>
          <button type="button" aria-pressed={visao === "quadro"} onClick={() => trocarVisao("quadro")}>Quadro</button>
        </div>
      </Cabecalho>

      <div className="abas" role="tablist" aria-label="Responsável">
        <button type="button" role="tab" aria-selected={aba === "sem"} onClick={() => setAba("sem")}>
          Sem responsável{totais.dados && <span className="aba-contador">{totais.dados.sem}</span>}
        </button>
        <button type="button" role="tab" aria-selected={aba === "com"} onClick={() => setAba("com")}>
          {verTodos ? "Com responsável" : "Comigo"}{totais.dados && <span className="aba-contador">{totais.dados.com}</span>}
        </button>
      </div>
      <p className="discreto dica-aba">{aba === "sem"
        ? "Chamados esperando alguém assumir, nas filas que você atende."
        : verTodos ? "Chamados que já têm responsável. Filtre pelo responsável para ver os de uma pessoa." : "Chamados que estão com você."}</p>

      <form className="filtros" onSubmit={(e) => e.preventDefault()} aria-label="Filtros">
        <input type="search" placeholder="Buscar assunto ou #número" {...filtro("busca")} />
        {visao === "lista" && (
          <select aria-label="Situação" {...filtro("situacao")}>
            <option value="abertos">Em aberto</option>
            <option value="todos">Todos</option>
            <option value="novo">Novo (sem atendente)</option>
            <option value="em_atendimento">Em atendimento</option>
            <option value="aguardando_cliente">Aguardando cliente</option>
            <option value="resolvido">Resolvido</option>
            <option value="fechado">Fechado</option>
          </select>
        )}
        <select aria-label="Fila" {...filtro("fila_id")}>
          <option value="">Todas as filas</option>
          {apoio.dados?.filas.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
        </select>
        <select aria-label="Prioridade" {...filtro("prioridade")}>
          <option value="">Prioridade</option>
          {Object.entries(PRIORIDADE_TEXTO).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
        <select aria-label="Prazo" {...filtro("sla")}>
          <option value="">Prazo</option>
          <option value="no_prazo">No prazo</option>
          <option value="alerta">Perto de vencer</option>
          <option value="vencido">Vencido</option>
        </select>
        {aba === "com" && verTodos && (
          <select aria-label="Responsável" {...filtro("responsavel_id")}>
            <option value="">Responsável</option>
            {me.usuario && <option value={me.usuario.id}>Eu</option>}
            {apoio.dados?.time.filter((u) => u.id !== me.usuario?.id).map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
          </select>
        )}
        <button type="button" className="botao-link" aria-expanded={maisFiltros || extrasAtivos} onClick={() => setMaisFiltros(!maisFiltros)}>
          {maisFiltros || extrasAtivos ? "Menos filtros" : "Mais filtros"}
        </button>
        {ativos > 0 && <button type="button" className="botao-link" onClick={() => { setFiltros(FILTROS_VAZIOS); setPagina(1); }}>Limpar filtros ({ativos})</button>}
        {(maisFiltros || extrasAtivos) && (
          <div className="filtros-extras">
            <select aria-label="Nível" {...filtro("nivel")}>
              <option value="">Nível</option>
              {["N1", "N2", "N3"].map((n) => <option key={n} value={n}>{nomeNivel(n)}</option>)}
            </select>
            <select aria-label="Categoria" {...filtro("categoria_id")}>
              <option value="">Categoria</option>
              {apoio.dados?.categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
            <select aria-label="Empresa" {...filtro("empresa_cliente_id")}>
              <option value="">Empresa</option>
              {apoio.dados?.empresas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
            <label className="campo-linha"><span>Criado de</span><input type="date" {...filtro("criado_de")} /></label>
            <label className="campo-linha"><span>até</span><input type="date" {...filtro("criado_ate")} /></label>
          </div>
        )}
      </form>

      {visao === "quadro" ? (
        <Kanban parametros={parametros({ ...filtros, situacao: "todos" }, aba)} />
      ) : (
        <>
          {lista.carregando && !dados && <Carregando />}
          <MensagemErro erro={lista.erro ?? apoio.erro} aoTentar={lista.recarregar} />
          <div className="tabela-rolagem">
            <table className="tabela">
              <thead>
                <tr>
                  <th scope="col">Nº</th><th scope="col">Empresa</th><th scope="col">Assunto</th><th scope="col">Categoria</th>
                  <th scope="col">Status</th><th scope="col">Prioridade</th><th scope="col">Responsável</th><th scope="col">SLA</th>
                </tr>
              </thead>
              <tbody>
                {dados?.dados.map((t) => (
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
                {dados?.dados.length === 0 && (
                  <tr><td colSpan={8} className="discreto">Nenhum chamado com estes filtros.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {totalPaginas > 1 && (
            <nav className="paginacao" aria-label="Páginas">
              <button type="button" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>Anterior</button>
              <span>Página {pagina} de {totalPaginas} · {dados?.total} chamados</span>
              <button type="button" disabled={pagina >= totalPaginas} onClick={() => setPagina(pagina + 1)}>Próxima</button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
