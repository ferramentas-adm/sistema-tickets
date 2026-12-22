// Chamados do time (escopo 11.2): um bloco só, com abas. O Encarregado vê todos e começa por "Meus chamados"; quem tem
// chamados.ver_todos tem "Sem responsável" e "Com responsável"; sem o cargo, cada um vê os dele (a API garante). Os filtros ficam dentro da tela (situação, fila,
// prioridade, origem, nível, categoria, empresa, responsável, prazo e período) e a visualização (Lista ou Quadro) também.
// Lista: cartões de resumo que filtram, e tabela com colunas que ordenam (número, prioridade, cliente e empresa, motivo (o assunto do cliente) com
// categoria, trecho da mensagem, datas, responsável, prazo e situação). Padrão: vencimento mais
// próximo primeiro. Cor do SLA (verde, amarelo, vermelho, cinza) sempre com ícone e texto.
import { useEffect, useState } from "react";
import { consulta } from "../../api/cliente";
import { Cabecalho, Carregando, EtiquetaSla, EtiquetaStatus, MensagemErro, ThOrdenar } from "../../componentes/comuns";
import { EtiquetaPrioridade, SeloClienteTop, SeloEmail } from "../../componentes/selos";
import { useCarregar, useSuporte } from "../../contexto";
import { Kanban } from "../../sistema/Kanban";
import { dataHora, estadoSla, nomeNivel, PRIORIDADE_TEXTO, relativo, tempoRestante } from "../../util/formato";

const ATUALIZAR_MS = 60_000;

const ORDEM_PADRAO = "sla_vence_em";
const ORDENS = [
    ["sla_vence_em", "Prazo mais próximo"],
    ["-prioridade", "Prioridade mais alta"],
    ["-criado_em", "Mais novo primeiro"],
    ["criado_em", "Mais antigo primeiro"],
    ["-atualizado_em", "Atualizado há pouco"],
    ["cliente", "Cliente de A a Z"],
    ["-cliente", "Cliente de Z a A"],
];
/** Nome da coluna, para quando a ordem veio do cabeçalho e não está em ORDENS. */
const COLUNA_TEXTO = {
    numero: "número", prioridade: "prioridade", cliente: "cliente", assunto: "motivo", criado_em: "abertura", atualizado_em: "última atualização",
    responsavel: "responsável", sla_vence_em: "prazo",
};

/** Da mais alta para a mais baixa. */
const PRIORIDADES = ["critica", "urgente", "alta", "normal", "baixa"];
const ORIGENS = [["email", "E-mail"], ["tela", "Tela"], ["api", "API"], ["chat", "Chat"]];

/** Cartões do resumo: cada um mostra um total da API e, ao clicar, abre a lista com o mesmo recorte. */
const CARTOES = [
    { id: "abertos", rotulo: "Em aberto", nota: "todos os não fechados", aba: "todos", filtros: {} },
    { id: "sem", rotulo: "Sem responsável", nota: "esperando alguém assumir", aba: "sem", filtros: {} },
    { id: "aguardando", rotulo: "Aguardando cliente", nota: "com o prazo pausado", aba: "todos", filtros: { situacao: "aguardando_cliente" } },
    { id: "vencido", rotulo: "Prazo vencido", nota: "entre os não fechados", aba: "todos", filtros: { sla: "vencido" } },
];

/** situacao: "abertos" (padrão), "todos", "fechados" ou um status específico. */
export const FILTROS_VAZIOS = {
    busca: "", situacao: "abertos", prioridade: "", origem: "", fila_id: "", nivel: "", categoria_id: "",
    empresa_cliente_id: "", responsavel_id: "", sla: "", criado_de: "", criado_ate: "",
};

/** Atalhos que chegam de outras telas (ex.: cartões do Início) e já abrem com filtros. */
const ABA_DO_PRESET = { "sem-responsavel": "sem", meus: "com", "meus-aguardando": "com", "meus-resolvidos": "com" };
const PRESETS = {
    abertos: {},
    "sem-responsavel": {},
    em_atendimento: { situacao: "em_atendimento" },
    aguardando_cliente: { situacao: "aguardando_cliente" },
    resolvido: { situacao: "resolvido" },
    fechado: { situacao: "fechado" },
    vencido: { sla: "vencido" },
    alerta: { sla: "alerta" },
    meus: {},
    "meus-aguardando": { situacao: "aguardando_cliente" },
    "meus-resolvidos": { situacao: "resolvido" },
};

const STATUS_DA_SITUACAO = ["novo", "em_atendimento", "aguardando_cliente", "resolvido", "fechado"];

/** Converte os filtros da tela nos parâmetros de GET /tickets. `soDe`: de quem é a aba "Meus chamados" do Encarregado. */
function parametros(f, aba, soDe) {
    const { situacao, criado_de, criado_ate, responsavel_id, ...resto } = f;
    return {
        ...resto,
        atribuicao: aba === "sem" ? "sem_responsavel" : aba === "com" ? "com_responsavel" : undefined,
        responsavel_id: aba === "sem" ? undefined : (aba === "com" && soDe) || responsavel_id,
        status: STATUS_DA_SITUACAO.includes(situacao) ? situacao : undefined,
        situacao: situacao === "abertos" || situacao === "fechados" ? situacao : undefined,
        // Datas do filtro são dias inteiros no fuso do navegador.
        criado_de: criado_de ? new Date(`${criado_de}T00:00:00`).toISOString() : undefined,
        criado_ate: criado_ate ? new Date(`${criado_ate}T23:59:59.999`).toISOString() : undefined,
    };
}

const CHAVE_VISAO = "suporte-chamados-visao";
const CHAVE_ABA = "suporte-chamados-aba";

export function Fila({ preset, visao: visaoInicial } = {}) {
    const { api, me, ir, pode } = useSuporte();
    const verTodos = pode("chamados.ver_todos");
    // O Encarregado vê todos os chamados (decisão 0021), mas começa pelos dele.
    const encarregado = !verTodos && !!me.responde?.chamados;
    const soDe = encarregado ? me.usuario?.id : undefined;
    const filtrosDoPreset = (p) => ({
        ...FILTROS_VAZIOS, ...(p ? PRESETS[p] : {}),
        // "Meus" (atalho do Início) para quem vê todos: fixa o responsável em quem está logado.
        ...(p?.startsWith("meus") && verTodos && me.usuario ? { responsavel_id: me.usuario.id } : {}),
    });
    const ABAS = encarregado ? ["com", "sem", "todos"] : ["sem", "com", "todos"];
    const ROTULO_ABA = { sem: "Sem responsável", com: verTodos ? "Com responsável" : encarregado ? "Meus chamados" : "Comigo", todos: "Todos" };
    const [filtros, setFiltros] = useState(() => filtrosDoPreset(preset));
    const [aba, setAbaEstado] = useState(() => (preset ? ABA_DO_PRESET[preset] : undefined) ?? (localStorage.getItem(CHAVE_ABA) ?? (encarregado ? "com" : "sem")));
    const [pagina, setPagina] = useState(1);
    const [ordenar, setOrdenarEstado] = useState(ORDEM_PADRAO);
    const setOrdenar = (o) => { setOrdenarEstado(o); setPagina(1); };
    const [visao, setVisao] = useState(() => visaoInicial ?? (localStorage.getItem(CHAVE_VISAO) ?? "lista"));
    const [maisFiltros, setMaisFiltros] = useState(false);
    useEffect(() => {
        setFiltros(filtrosDoPreset(preset));
        setPagina(1);
        if (preset && ABA_DO_PRESET[preset])
            setAbaEstado(ABA_DO_PRESET[preset]);
    }, [preset]); // eslint-disable-line react-hooks/exhaustive-deps
    const setAba = (a) => { setAbaEstado(a); setPagina(1); try {
        localStorage.setItem(CHAVE_ABA, a);
    }
    catch { /* sem storage */ } };

    const apoio = useCarregar(async () => {
        const [filas, cats, emps, usu] = await Promise.all([
            api.get("/filas"),
            api.get("/categorias"),
            api.get("/empresas-clientes"),
            api.get("/usuarios?por_pagina=100"),
        ]);
        return { filas: filas.dados.filter((f) => f.ativa), categorias: cats.dados, empresas: emps.dados, time: usu.dados.filter((u) => u.perfil !== "cliente" && u.ativo) };
    }, []);

    const lista = useCarregar(() => {
        if (visao === "quadro")
            return Promise.resolve(null);
        return api.get(`/tickets${consulta({ ...parametros(filtros, aba, soDe), pagina, por_pagina: 50, ordenar })}`);
    }, [JSON.stringify(filtros), pagina, visao, aba, ordenar]);
    // Quantos há em cada aba com os filtros atuais (o número aparece na aba).
    const totais = useCarregar(async () => {
        const f = visao === "quadro" ? { ...filtros, situacao: "abertos" } : filtros;
        // Cartões e abas repetem consultas quando não há filtro: cada uma vai à API uma vez só.
        const pedidos = new Map();
        const contar = (filtro, a) => {
            const url = `/tickets${consulta({ ...parametros(filtro, a, soDe), por_pagina: 1 })}`;
            if (!pedidos.has(url))
                pedidos.set(url, api.get(url).then((r) => r.total));
            return pedidos.get(url);
        };
        const [abas, cartoes] = await Promise.all([
            Promise.all(["sem", "com", "todos"].map((a) => contar(f, a))),
            visao === "quadro" ? [] : Promise.all(CARTOES.map((c) => contar({ ...FILTROS_VAZIOS, ...c.filtros }, c.aba))),
        ]);
        return { sem: abas[0], com: abas[1], todos: abas[2], cartoes: Object.fromEntries(cartoes.map((n, i) => [CARTOES[i].id, n])) };
    }, [JSON.stringify(filtros), visao]);

    useEffect(() => {
        const t = setInterval(() => { lista.recarregar(); totais.recarregar(); }, ATUALIZAR_MS);
        return () => clearInterval(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const mudar = (campo, valor) => { setFiltros((f) => ({ ...f, [campo]: valor })); setPagina(1); };
    const filtro = (campo) => ({
        value: filtros[campo],
        onChange: (e) => mudar(campo, e.target.value),
    });
    const trocarVisao = (v) => { setVisao(v); try {
        localStorage.setItem(CHAVE_VISAO, v);
    }
    catch { /* sem storage */ } };
    const ativos = Object.keys(FILTROS_VAZIOS).filter((k) => filtros[k] !== FILTROS_VAZIOS[k]).length;
    const extrasAtivos = ["categoria_id", "empresa_cliente_id", "nivel", "criado_de", "criado_ate"].some((k) => filtros[k]);
    const dados = lista.dados;
    const totalPaginas = dados ? Math.max(1, Math.ceil(dados.total / dados.por_pagina)) : 1;

    const cartaoAtivo = (c) => aba === c.aba && Object.keys(FILTROS_VAZIOS).every((k) => filtros[k] === (c.filtros[k] ?? FILTROS_VAZIOS[k]));
    const abrirCartao = (c) => { setFiltros({ ...FILTROS_VAZIOS, ...c.filtros }); setAba(c.aba); };
    const opcoesOrdem = ORDENS.some(([v]) => v === ordenar) ? ORDENS
        : [...ORDENS, [ordenar, `Coluna ${COLUNA_TEXTO[ordenar.replace(/^-/, "")]} (${ordenar.startsWith("-") ? "decrescente" : "crescente"})`]];
    const th = { ordenar, aoOrdenar: setOrdenar };
    const abrir = (t) => ir({ nome: "detalhe", id: t.id });

    return (<div className={`pagina ${visao === "quadro" ? "pagina-kanban" : ""}`}>
      <Cabecalho titulo="Chamados">
        <div className="alternador" role="group" aria-label="Visualização">
          <button type="button" aria-pressed={visao === "lista"} onClick={() => trocarVisao("lista")}>Lista</button>
          <button type="button" aria-pressed={visao === "quadro"} onClick={() => trocarVisao("quadro")}>Quadro</button>
        </div>
      </Cabecalho>

      {visao === "lista" && (<div className="grade-kpis resumo-lista" role="group" aria-label="Resumo dos chamados">
          {CARTOES.map((c) => (<button key={c.id} type="button" className={`kpi kpi-clicavel ${cartaoAtivo(c) ? "kpi-ativo" : ""}`} aria-pressed={cartaoAtivo(c)} onClick={() => abrirCartao(c)}>
              <span className="kpi-rotulo">{c.rotulo}</span>
              <strong className="kpi-valor">{totais.dados?.cartoes[c.id] ?? "—"}</strong>
              <span className="kpi-delta neutro">{c.nota}</span>
            </button>))}
        </div>)}

      <div className="abas" role="tablist" aria-label="Responsável">
        {ABAS.map((a) => (<button key={a} type="button" role="tab" aria-selected={aba === a} onClick={() => setAba(a)}>
            {ROTULO_ABA[a]}{totais.dados && <span className="aba-contador">{totais.dados[a]}</span>}
          </button>))}
      </div>
      <p className="discreto dica-aba">{aba === "sem"
            ? encarregado ? "Chamados esperando alguém assumir. Qualquer Encarregado pode pegar." : "Chamados esperando alguém assumir, nas filas que você atende."
            : aba === "todos" ? encarregado ? "Todos os chamados, inclusive os de outros Encarregados: você pode assumir, responder e resolver." : "Com e sem responsável, na mesma lista."
            : verTodos ? "Chamados que já têm responsável. Filtre pelo responsável para ver os de uma pessoa." : "Chamados que estão com você."}</p>

      <form className="filtros" onSubmit={(e) => e.preventDefault()} aria-label="Filtros">
        <input type="search" placeholder="Buscar motivo ou #número" {...filtro("busca")}/>
        {visao === "lista" && (<select aria-label="Situação" {...filtro("situacao")}>
            <option value="abertos">Em aberto</option>
            <option value="todos">Todos</option>
            <option value="novo">Novo (sem atendente)</option>
            <option value="em_atendimento">Em atendimento</option>
            <option value="aguardando_cliente">Aguardando cliente</option>
            <option value="resolvido">Resolvido</option>
            <option value="fechado">Fechado</option>
          </select>)}
        <select aria-label="Prioridade" {...filtro("prioridade")}>
          <option value="">Prioridade</option>
          {PRIORIDADES.map((p) => <option key={p} value={p}>{PRIORIDADE_TEXTO[p]}</option>)}
        </select>
        <select aria-label="Origem" {...filtro("origem")}>
          <option value="">Origem</option>
          {ORIGENS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
        <select aria-label="Fila" {...filtro("fila_id")}>
          <option value="">Todas as filas</option>
          {apoio.dados?.filas.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
        </select>
        <select aria-label="Prazo" {...filtro("sla")}>
          <option value="">Prazo</option>
          <option value="no_prazo">No prazo</option>
          <option value="alerta">Perto de vencer</option>
          <option value="vencido">Vencido</option>
        </select>
        {aba !== "sem" && (verTodos || (encarregado && aba === "todos")) && (<select aria-label="Responsável" {...filtro("responsavel_id")}>
            <option value="">Responsável</option>
            {me.usuario && <option value={me.usuario.id}>Eu</option>}
            {apoio.dados?.time.filter((u) => u.id !== me.usuario?.id).map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
          </select>)}
        {visao === "lista" && (<label className="campo-linha ordenar-lista"><span>Ordenar</span>
            <select value={ordenar} onChange={(e) => setOrdenar(e.target.value)}>
              {opcoesOrdem.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </label>)}
        <button type="button" className="botao-link" aria-expanded={maisFiltros || extrasAtivos} onClick={() => setMaisFiltros(!maisFiltros)}>
          {maisFiltros || extrasAtivos ? "Menos filtros" : "Mais filtros"}
        </button>
        {ativos > 0 && <button type="button" className="botao-link" onClick={() => { setFiltros(FILTROS_VAZIOS); setPagina(1); }}>Limpar filtros ({ativos})</button>}
        {(maisFiltros || extrasAtivos) && (<div className="filtros-extras">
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
            <label className="campo-linha"><span>Criado de</span><input type="date" {...filtro("criado_de")}/></label>
            <label className="campo-linha"><span>até</span><input type="date" {...filtro("criado_ate")}/></label>
          </div>)}
      </form>

      {visao === "quadro" ? (<Kanban parametros={parametros({ ...filtros, situacao: "todos" }, aba, soDe)}/>) : (<>
          {lista.carregando && !dados && <Carregando />}
          <MensagemErro erro={lista.erro ?? apoio.erro} aoTentar={lista.recarregar}/>
          <div className="tabela-rolagem">
            <table className="tabela tabela-lista">
              <thead>
                <tr>
                  <ThOrdenar campo="numero" primeiroDesc {...th}>Nº</ThOrdenar>
                  <ThOrdenar campo="prioridade" primeiroDesc {...th}>Prioridade</ThOrdenar>
                  <ThOrdenar campo="cliente" {...th}>Cliente</ThOrdenar>
                  <ThOrdenar campo="assunto" {...th}>Motivo do chamado</ThOrdenar>
                  <th scope="col" className="col-mensagem">Mensagem</th>
                  <ThOrdenar campo="criado_em" primeiroDesc {...th}>Aberto em</ThOrdenar>
                  <ThOrdenar campo="atualizado_em" primeiroDesc className="col-atualizado" {...th}>Atualizado</ThOrdenar>
                  <ThOrdenar campo="responsavel" {...th}>Responsável</ThOrdenar>
                  <ThOrdenar campo="sla_vence_em" {...th}>Prazo</ThOrdenar>
                  <th scope="col">Situação</th>
                </tr>
              </thead>
              <tbody>
                {dados?.dados.map((t) => (<tr key={t.id} tabIndex={0} className={t.status === "novo" || estadoSla(t) === "vencido" ? "linha-pendente" : undefined}
                    onClick={() => abrir(t)} onKeyDown={(e) => e.key === "Enter" && abrir(t)}>
                    <td className="numero">#{t.numero}</td>
                    <td><EtiquetaPrioridade prioridade={t.prioridade}/></td>
                    <td className="col-cliente">
                      <strong>{t.aberto_por?.nome ?? t.empresa_cliente.nome}</strong>
                      {t.aberto_por && <small>{t.empresa_cliente.nome}</small>}
                      {t.cliente_top && <SeloClienteTop />}
                    </td>
                    <td className="col-assunto">
                      <span className="celula-titulo">{t.assunto}</span>
                      <span className="celula-meta">
                        {t.categoria && <small>{t.categoria.nome}</small>}
                        {t.origem === "email" && <SeloEmail />}
                      </span>
                    </td>
                    <td className="col-mensagem"><span className="trecho-mensagem">{t.descricao}</span></td>
                    <td className="col-data">{dataHora(t.criado_em, me.conta.fuso_padrao)}</td>
                    <td className="col-data col-atualizado" title={dataHora(t.atualizado_em, me.conta.fuso_padrao)}>{relativo(t.atualizado_em)}</td>
                    <td className="col-responsavel">{t.responsavel?.nome ?? <span className="discreto">Ninguém ainda</span>}</td>
                    <td>{estadoSla(t) === "concluido" ? <span className="discreto">—</span> : <EtiquetaSla ticket={t} texto={tempoRestante(t)}/>}</td>
                    <td><EtiquetaStatus status={t.status}/></td>
                  </tr>))}
                {dados?.dados.length === 0 && (<tr><td colSpan={10} className="discreto vazio-tabela">Nenhum chamado com estes filtros.</td></tr>)}
              </tbody>
            </table>
          </div>
          {dados && totalPaginas === 1 && dados.total > 0 && <p className="discreto total-lista">{dados.total} {dados.total === 1 ? "chamado" : "chamados"}</p>}
          {totalPaginas > 1 && (<nav className="paginacao" aria-label="Páginas">
              <button type="button" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>Anterior</button>
              <span>Página {pagina} de {totalPaginas} · {dados?.total} chamados</span>
              <button type="button" disabled={pagina >= totalPaginas} onClick={() => setPagina(pagina + 1)}>Próxima</button>
            </nav>)}
        </>)}
    </div>);
}

