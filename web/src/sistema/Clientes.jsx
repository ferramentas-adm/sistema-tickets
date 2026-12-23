// Aba Clientes: a tabela que coordena tudo (decisão 0026). Uma linha por empresa, e os convites que ainda não viraram
// empresa. Clicar na linha abre a ficha (ClienteFicha.jsx). As regras estão em compartilhado/clientes.js; a tela só
// mostra o que GET /empresas-clientes/painel devolve.
import { ChevronDown, Folder, Search, Send, X } from "lucide-react";
import { useEffect, useState } from "react";
import { podeGerirClientes } from "../../../compartilhado/acesso.js";
import { PRODUTOS_CLIENTE } from "../../../compartilhado/clientes.js";
import { nomeCurto } from "../../../compartilhado/contatos.js";
import { ROTULO_SAUDE } from "../../../compartilhado/saudeCliente.js";
import { clientesApi } from "../api/cliente";
import { dataCurta, formatarCnpj } from "../componentes/cnpj";
import { Aviso, Cabecalho, MensagemErro } from "../componentes/comuns";
import { Paginas } from "../componentes/Paginas";
import { useAtualizacaoAutomatica, useCarregar, useSuporte } from "../contexto";
import { relativo } from "../util/formato";
import { ConviteCriado, FormConvite } from "./AcessosClientes";
import { BarraCadastro, ClienteFicha, SelecaoPm, SituacaoCliente } from "./ClienteFicha";

const POR_PAGINA = 50;
const COLUNAS = 10;
// Filtros rápidos, um por vez: [chave, rótulo, cor do número]. Menos "todos" e "carteira", a chave é um indicador da API,
// que vem com a contagem da conta inteira.
const RAPIDOS = [
    ["todos", "Todos"], ["carteira", "Minha carteira"], ["aceitaram", "Novos"], ["sem_pm", "Sem PM", "perigo"],
    ["atencao", "Precisam de atenção", "alerta"], ["convite_pendente", "Convite pendente"], ["ativos", "Com acesso"],
];
const DICA_RAPIDO = { aceitaram: "Aceitaram o convite nos últimos 7 dias", atencao: "Em atenção ou em risco", convite_pendente: "Ainda não entraram", ativos: "Com acesso ao sistema" };
const SITUACOES = { ...ROTULO_SAUDE, inativa: "Inativa" };
const ORDENS = [["aceite", "Aceite mais recente"], ["sem_contato", "Há mais tempo sem contato"], ["nome", "Nome de A a Z"], ["-nome", "Nome de Z a A"]];
const FILTROS = { rapido: "todos", busca: "", pm_id: "", produto: "", situacao: "" };

/** "3 clientes e 1 convite": convite que ainda não virou empresa não conta como cliente. */
function contagem(clientes, convites) {
    const dosClientes = `${clientes} ${clientes === 1 ? "cliente" : "clientes"}`, dosConvites = `${convites} ${convites === 1 ? "convite" : "convites"}`;
    return !convites ? dosClientes : clientes ? `${dosClientes} e ${dosConvites}` : dosConvites;
}

export function Clientes() {
    const { api, me, tela, ir, temModulo } = useSuporte();
    // Convite é assunto só do Operador: o Colaborador não vê o botão nem o filtro "Convite pendente".
    const operador = podeGerirClientes(me.papel);
    const convida = operador && temModulo("acesso");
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
    useEffect(() => setPagina(1), [f, ordenar]);
    // A busca espera a pessoa parar de digitar: a lista inteira não é recalculada a cada tecla.
    const [busca, setBusca] = useState(f.busca);
    useEffect(() => {
        const t = setTimeout(() => setBusca(f.busca.trim()), f.busca ? 300 : 0);
        return () => clearTimeout(t);
    }, [f.busca]);

    const { rapido, ...resto } = f;
    const campos = { ...resto, busca };
    const recorte = rapido === "todos" ? {} : rapido === "carteira" ? { aba: rapido } : { indicador: rapido };
    const qs = new URLSearchParams(Object.entries({ ...campos, ...recorte, ordenar, pagina, por_pagina: POR_PAGINA }).filter(([, v]) => v !== "")).toString();
    const lista = useCarregar(() => clientesApi.painel(api, qs), [api, qs]);
    useAtualizacaoAutomatica(lista.atualizar);
    const d = lista.dados;
    const pms = d?.pms ?? [];
    const muda = (k) => (e) => setF({ ...f, [k]: e.target.value });
    const nomePm = f.pm_id === "sem" ? "Sem PM" : `PM: ${pms.find((p) => p.id === f.pm_id)?.nome ?? ""}`;
    // Filtros ligados, cada um com o X que o desliga.
    const ligados = [
        ["rapido", rapido !== "todos" && RAPIDOS.find(([k]) => k === rapido)[1]], ["busca", f.busca.trim() && `Busca: ${f.busca.trim()}`],
        ["pm_id", f.pm_id && nomePm], ["produto", PRODUTOS_CLIENTE[f.produto]], ["situacao", f.situacao && `Situação: ${SITUACOES[f.situacao]}`],
    ].filter(([, rotulo]) => rotulo);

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
      {convidando && <FormConvite aoCancelar={() => setConvidando(false)} aoCriar={(v) => { setConvidando(false); setConvite(v); lista.recarregar(); }}/>}
      <ConviteCriado convite={convite}/>

      <section className="cli-filtros" aria-label="Filtros">
        <div className="cli-filtros-linha">
          <label className="cli-busca">
            <Search size={20} strokeWidth={1.5} aria-hidden="true"/>
            <input type="search" placeholder="Buscar por empresa, CNPJ, contato ou e-mail" value={f.busca} onChange={muda("busca")} aria-label="Buscar clientes"/>
          </label>
          <Seletor rotulo="PM" todas="Todas" valor={f.pm_id} aoMudar={muda("pm_id")} opcoes={[["sem", "Sem PM"], ...pms.map((p) => [p.id, p.nome])]}/>
          <Seletor rotulo="Produto" todas="Todos" valor={f.produto} aoMudar={muda("produto")} opcoes={Object.entries(PRODUTOS_CLIENTE)}/>
          <Seletor rotulo="Situação" todas="Todas" valor={f.situacao} aoMudar={muda("situacao")} opcoes={Object.entries(SITUACOES)}/>
        </div>
        <div className="cli-chips" role="group" aria-label="Filtros rápidos">
          {RAPIDOS.filter(([k]) => operador || k !== "convite_pendente").map(([k, rotulo, tom]) => {
              const n = d?.indicadores[k];
              return (<button key={k} type="button" className={`cli-chip ${tom ?? ""}`} title={DICA_RAPIDO[k]} aria-pressed={rapido === k} onClick={() => setF({ ...f, rapido: rapido === k ? "todos" : k })}>
                {rotulo}{n !== undefined && <b className={n ? undefined : "zero"}>{n}</b>}
              </button>);
          })}
        </div>
      </section>

      <div className="cli-resultado">
        <p role="status"><strong>{d ? contagem(d.total - d.convites, d.convites) : "Carregando…"}</strong></p>
        {ligados.map(([k, rotulo]) => (<button key={k} type="button" className="cli-ativo" aria-label={`Tirar o filtro ${rotulo}`} onClick={() => setF({ ...f, [k]: FILTROS[k] })}>
            <span>{rotulo}</span><X size={14} strokeWidth={1.5} aria-hidden="true"/>
          </button>))}
        {ligados.length > 1 && <button type="button" className="botao-link" onClick={() => setF(FILTROS)}>Limpar tudo</button>}
        <span className="espaco"/>
        <Seletor className="cli-ordem" rotulo="Ordenar" valor={ordenar} aoMudar={(e) => setOrdenar(e.target.value)} opcoes={ORDENS}/>
      </div>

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
                  <td className="col-cliente"><strong>{l.nome}{l.novo && <span className="cli-novo">Novo</span>}</strong><small>{l.cnpj ? formatarCnpj(l.cnpj) : "Sem CNPJ"}</small>
                    {l.ve_documentos && <button type="button" className="botao-link cli-pastas" aria-label={`Ver pastas de ${l.nome}`} onClick={(e) => { e.stopPropagation(); ir({ nome: "pastas-clientes", id: l.id, empresa: l.nome }); }}><Folder size={16} strokeWidth={1.5} aria-hidden="true"/> Ver pastas</button>}</td>
                  <td className="col-cliente"><span className="cli-linha">{l.contato.nome ?? "—"}</span><small title={l.contato.email}>{l.contato.email}</small></td>
                  <td onClick={d.pode_definir_pm ? (e) => e.stopPropagation() : undefined}>{d.pode_definir_pm
                    ? <SelecaoPm cliente={l} pms={pms} disabled={trocando === l.id} aoMudar={(id) => trocarPm(l, id)}/>
                    : l.pm ? nomeCurto(l.pm.nome) : <span className="etiqueta sla-vencido">Sem PM</span>}</td>
                  <td className="col-larga">{l.encarregados.length ? l.encarregados.map((p) => nomeCurto(p.nome)).join(", ") : <span className="discreto">—</span>}</td>
                  <td className="col-larga">{PRODUTOS_CLIENTE[l.produto] ?? <span className="discreto">—</span>}</td>
                  <td><BarraCadastro pct={l.cadastro_pct}/><small className="cli-linha">{l.convite_aceito_em ? `Aceitou em ${dataCurta(l.convite_aceito_em)}` : !operador ? "Ainda não entrou" : l.convite_pendente ? "Convite pendente" : "Sem convite"}</small></td>
                  <td className="num">{l.chamados_abertos}</td>
                  <td className="num">{l.contatos_abertos}</td>
                  <td className="col-data">{l.ultimo_contato_em ? relativo(l.ultimo_contato_em) : <span className="discreto">Nenhum</span>}</td>
                  <td className="col-situacao"><SituacaoCliente linha={l}/></td>
                </tr>)))}
            {d?.total === 0 && (<tr><td colSpan={COLUNAS} className="discreto vazio-tabela">{ligados.length
                ? <>Nenhum cliente com esses filtros. <button type="button" className="botao-link" onClick={() => setF(FILTROS)}>Ver todos os clientes</button></>
                : convida ? "Nenhum cliente ainda. O cliente entra por convite: use Enviar convite." : "Nenhum cliente ainda."}</td></tr>)}
          </tbody>
        </table>
      </div>
      <Paginas pagina={pagina} porPagina={POR_PAGINA} total={d?.total ?? 0} aoMudar={setPagina}/>
      {aberto && <ClienteFicha key={aberto} id={aberto} aoFechar={() => { setAberto(null); lista.recarregar(); }}/>}
    </div>);
}

/** Seletor com o rótulo dentro. Sem `todas`, sempre tem valor (ordem) e não conta como filtro ligado. */
function Seletor({ rotulo, todas, valor, aoMudar, opcoes, className = "" }) {
    return (<label className={`cli-seletor ${className} ${todas && valor ? "ligado" : ""}`}>
      <span className="cli-seletor-rotulo">{rotulo}</span>
      <select value={valor} onChange={aoMudar}>
        {todas && <option value="">{todas}</option>}
        {opcoes.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
      <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true"/>
    </label>);
}

/** Convite só com o e-mail: vira empresa quando a pessoa aceitar e informar o CNPJ. Não abre ficha. */
function LinhaConvite({ l }) {
    return (<tr className="cli-linha-convite">
      <td className="col-cliente"><strong>{l.email_devolvido_motivo ? "Convite voltou" : "Convite enviado"}</strong><small>Informa o CNPJ no aceite</small></td>
      <td className="col-cliente"><span className="cli-linha">{l.contato.nome ?? "—"}</span><small>{l.contato.email}</small></td>
      <td className="discreto">—</td><td className="col-larga discreto">—</td><td className="col-larga discreto">—</td>
      <td><small className="cli-linha">Enviado em {dataCurta(l.convite_enviado_em)}<br/>Vence em {dataCurta(l.convite_expira_em)}</small></td>
      <td className="num discreto">—</td><td className="num discreto">—</td><td className="col-data discreto">—</td>
      <td className="col-situacao"><SituacaoCliente linha={l}/></td>
    </tr>);
}
