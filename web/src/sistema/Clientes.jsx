// Aba Clientes: a tabela que coordena tudo (decisão 0026). Uma linha por empresa, e os convites que ainda não viraram
// empresa. Clicar na linha abre a ficha (ClienteFicha.jsx). As regras estão em compartilhado/clientes.js; a tela só
// mostra o que GET /empresas-clientes/painel devolve.
import { Send } from "lucide-react";
import { useEffect, useState } from "react";
import { podeGerirClientes } from "../../../compartilhado/acesso.js";
import { PRODUTOS_CLIENTE } from "../../../compartilhado/clientes.js";
import { nomeCurto } from "../../../compartilhado/contatos.js";
import { ROTULO_SAUDE } from "../../../compartilhado/saudeCliente.js";
import { clientesApi } from "../api/cliente";
import { dataCurta, formatarCnpj } from "../componentes/cnpj";
import { Aviso, Cabecalho, MensagemErro } from "../componentes/comuns";
import { Paginas } from "../componentes/Paginas";
import { useCarregar, useSuporte } from "../contexto";
import { relativo } from "../util/formato";
import { ConviteCriado, FormConvite } from "./AcessosClientes";
import { BarraCadastro, ClienteFicha, SelecaoPm, SituacaoCliente } from "./ClienteFicha";

const POR_PAGINA = 50;
const COLUNAS = 10;
const KPIS = [
    ["aceitaram", "Aceitaram o convite", "nos últimos 7 dias"], ["sem_pm", "Sem PM", "definir a responsável"], ["atencao", "Precisam de atenção", "em atenção ou em risco"],
    ["convite_pendente", "Convite pendente", "ainda não entraram"], ["ativos", "Clientes ativos", "com acesso ao sistema"],
];
const ABAS = [["todos", "Todos"], ["carteira", "Minha carteira"], ["novos", "Novos"], ["sem_pm", "Sem PM"], ["convite_pendente", "Convite pendente"]];
const ORDENS = [["aceite", "Aceite mais recente"], ["sem_contato", "Há mais tempo sem contato"], ["nome", "Nome de A a Z"], ["-nome", "Nome de Z a A"]];
const FILTROS = { indicador: "", busca: "", pm_id: "", produto: "", situacao: "" };

export function Clientes() {
    const { api, me, tela, temModulo } = useSuporte();
    const convida = podeGerirClientes(me.papel) && temModulo("acesso");
    const [aba, setAba] = useState("todos");
    const [f, setF] = useState(FILTROS);
    const [ordenar, setOrdenar] = useState("aceite");
    const [pagina, setPagina] = useState(1);
    const [aberto, setAberto] = useState(tela.cliente ?? null);
    const [convidando, setConvidando] = useState(false);
    const [convite, setConvite] = useState(null);
    const [ok, setOk] = useState(null);
    const [erro, setErro] = useState(null);
    const [trocando, setTrocando] = useState(null);
    // Aviso do sino clicado com a aba já aberta: abre a ficha do cliente dele.
    useEffect(() => { if (tela.cliente)
        setAberto(tela.cliente); }, [tela]);
    useEffect(() => setPagina(1), [aba, f, ordenar]);

    const qs = new URLSearchParams(Object.entries({ ...f, aba, ordenar, pagina, por_pagina: POR_PAGINA }).filter(([, v]) => v !== "")).toString();
    const lista = useCarregar(() => clientesApi.painel(api, qs), [api, qs]);
    const d = lista.dados;
    const pms = d?.pms ?? [];
    const filtrando = Object.values(f).some(Boolean);
    const muda = (k) => (e) => setF({ ...f, [k]: e.target.value });
    // O indicador conta a conta inteira: clicar nele mostra exatamente aquelas linhas.
    const abrirIndicador = (k) => { setAba("todos"); setF({ ...FILTROS, indicador: f.indicador === k ? "" : k }); };

    async function trocarPm(linha, pmId) {
        setErro(null);
        setOk(null);
        setTrocando(linha.id);
        try {
            const nova = await clientesApi.definirPm(api, linha.id, pmId);
            setOk(nova.pm ? `${nova.pm.nome} é a PM de ${nova.nome}.` : `${nova.nome} ficou sem PM.`);
            lista.recarregar();
        }
        catch (e) {
            setErro(e);
        }
        finally {
            setTrocando(null);
        }
    }

    return (<div className="pagina clientes">
      <Cabecalho titulo="Clientes">
        {convida && !convidando && <button type="button" className="botao-principal" onClick={() => { setConvite(null); setConvidando(true); }}><Send size={16} strokeWidth={1.5} aria-hidden="true"/> Enviar convite</button>}
      </Cabecalho>
      <p className="discreto contatos-intro">Todos os clientes, com a PM, o cadastro e a situação de cada um. Clique em um cliente para abrir a ficha.</p>
      {convidando && <FormConvite aoCancelar={() => setConvidando(false)} aoCriar={(v) => { setConvidando(false); setConvite(v); lista.recarregar(); }}/>}
      <ConviteCriado convite={convite}/>

      <div className="grade-kpis resumo-lista resumo-clientes" role="group" aria-label="Resumo dos clientes">
        {KPIS.map(([k, rotulo, dica]) => (<button key={k} type="button" aria-pressed={f.indicador === k} className={`kpi kpi-clicavel ${f.indicador === k ? "kpi-ativo" : ""}`} onClick={() => abrirIndicador(k)}>
            <span className="kpi-rotulo">{rotulo}</span>
            <strong className="kpi-valor">{d?.indicadores[k] ?? "—"}</strong>
            <span className="kpi-delta neutro">{dica}</span>
          </button>))}
      </div>

      <div className="abas" role="tablist" aria-label="Clientes">
        {ABAS.map(([v, t]) => <button key={v} type="button" role="tab" aria-selected={aba === v} onClick={() => { setAba(v); setF({ ...f, indicador: "" }); }}>{t}</button>)}
      </div>

      <form className="filtros" onSubmit={(e) => e.preventDefault()} aria-label="Filtros">
        <input type="search" placeholder="Buscar por empresa, CNPJ, contato ou e-mail" value={f.busca} onChange={muda("busca")} aria-label="Buscar clientes"/>
        <select aria-label="PM" value={f.pm_id} onChange={muda("pm_id")}>
          <option value="">Todas as PMs</option>
          <option value="sem">Sem PM</option>
          {pms.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
        <select aria-label="Produto" value={f.produto} onChange={muda("produto")}>
          <option value="">Todos os produtos</option>
          {Object.entries(PRODUTOS_CLIENTE).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
        <select aria-label="Situação" value={f.situacao} onChange={muda("situacao")}>
          <option value="">Todas as situações</option>
          {Object.entries({ ...ROTULO_SAUDE, inativa: "Inativa" }).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
        <label className="campo-linha"><span>Ordenar</span>
          <select value={ordenar} onChange={(e) => setOrdenar(e.target.value)}>{ORDENS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
        </label>
        {filtrando && <button type="button" className="botao-link" onClick={() => setF(FILTROS)}>Limpar filtros</button>}
      </form>

      <MensagemErro erro={erro ?? lista.erro} aoTentar={erro ? undefined : lista.recarregar}/>
      <Aviso tipo="sucesso" texto={ok}/>
      <div className="tabela-rolagem">
        <table className="tabela tabela-lista tabela-clientes">
          <thead>
            <tr>
              <th scope="col">Cliente</th><th scope="col">Contato</th><th scope="col">PM</th><th scope="col" className="col-larga">Encarregado</th><th scope="col" className="col-larga">Produto</th>
              <th scope="col">Cadastro</th><th scope="col" className="num">Chamados</th><th scope="col" className="num">Contatos</th><th scope="col" className="col-data">Último contato</th><th scope="col">Situação</th>
            </tr>
          </thead>
          <tbody>
            {lista.carregando && !d && [1, 2, 3, 4].map((n) => <tr key={n} className="linha-esqueleto" aria-hidden="true"><td colSpan={COLUNAS}><span/></td></tr>)}
            {d?.dados.map((l) => (l.tipo === "convite" ? <LinhaConvite key={l.id} l={l}/>
                : (<tr key={l.id} tabIndex={0} onClick={() => setAberto(l.id)} onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && setAberto(l.id)}>
                  <td className="col-cliente"><strong>{l.nome}{l.novo && <span className="cli-novo">Novo</span>}</strong><small>{l.cnpj ? formatarCnpj(l.cnpj) : "Sem CNPJ"}</small></td>
                  <td className="col-cliente"><span className="cli-linha">{l.contato.nome ?? "—"}</span><small title={l.contato.email}>{l.contato.email}</small></td>
                  <td onClick={d.pode_definir_pm ? (e) => e.stopPropagation() : undefined}>{d.pode_definir_pm
                    ? <SelecaoPm cliente={l} pms={pms} disabled={trocando === l.id} aoMudar={(id) => trocarPm(l, id)}/>
                    : l.pm ? nomeCurto(l.pm.nome) : <span className="etiqueta sla-vencido">Sem PM</span>}</td>
                  <td className="col-larga">{l.encarregados.length ? l.encarregados.map((p) => nomeCurto(p.nome)).join(", ") : <span className="discreto">—</span>}</td>
                  <td className="col-larga">{PRODUTOS_CLIENTE[l.produto] ?? <span className="discreto">—</span>}</td>
                  <td><BarraCadastro pct={l.cadastro_pct}/><small className="cli-linha">{l.convite_aceito_em ? `Aceitou em ${dataCurta(l.convite_aceito_em)}` : l.convite_pendente ? "Convite pendente" : "Sem convite"}</small></td>
                  <td className="num">{l.chamados_abertos}</td>
                  <td className="num">{l.contatos_abertos}</td>
                  <td className="col-data">{l.ultimo_contato_em ? relativo(l.ultimo_contato_em) : <span className="discreto">Nenhum</span>}</td>
                  <td className="col-situacao"><SituacaoCliente linha={l}/></td>
                </tr>)))}
            {d?.total === 0 && (<tr><td colSpan={COLUNAS} className="discreto vazio-tabela">{filtrando || aba !== "todos"
                ? <>Nenhum cliente aqui. <button type="button" className="botao-link" onClick={() => { setAba("todos"); setF(FILTROS); }}>Ver todos os clientes</button></>
                : "Nenhum cliente ainda. O cliente entra por convite: use Enviar convite."}</td></tr>)}
          </tbody>
        </table>
      </div>
      {d?.total > 0 && <p className="discreto total-lista">{d.total} {d.total === 1 ? "cliente" : "clientes"}</p>}
      <Paginas pagina={pagina} porPagina={POR_PAGINA} total={d?.total ?? 0} aoMudar={setPagina}/>
      {aberto && <ClienteFicha key={aberto} id={aberto} aoFechar={() => { setAberto(null); lista.recarregar(); }}/>}
    </div>);
}

/** Convite só com o e-mail: vira empresa quando a pessoa aceitar e informar o CNPJ. Não abre ficha. */
function LinhaConvite({ l }) {
    return (<tr className="cli-linha-convite">
      <td className="col-cliente"><strong>Convite enviado</strong><small>Informa o CNPJ no aceite</small></td>
      <td className="col-cliente"><span className="cli-linha">{l.contato.nome ?? "—"}</span><small>{l.contato.email}</small></td>
      <td className="discreto">—</td><td className="col-larga discreto">—</td><td className="col-larga discreto">—</td>
      <td><small className="cli-linha">Enviado em {dataCurta(l.convite_enviado_em)}<br/>Vence em {dataCurta(l.convite_expira_em)}</small></td>
      <td className="num discreto">—</td><td className="num discreto">—</td><td className="col-data discreto">—</td>
      <td className="col-situacao"><SituacaoCliente linha={l}/></td>
    </tr>);
}
