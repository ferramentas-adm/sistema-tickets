// Clientes, empresas e importação por CSV.
import { Check, Copy, Plus, Send } from "lucide-react";
import { useState } from "react";
import { podeGerirClientes } from "../../../compartilhado/acesso.js";
import { classificarSituacao } from "../../../compartilhado/cnpj.js";
import { acessosClientesApi } from "../api/cliente";
import { EtiquetaIrregular, formatarCnpj, NomeEmpresa } from "../componentes/cnpj";
import { Aviso, Cabecalho, Carregando, MensagemErro } from "../componentes/comuns";
import { useCarregar, useSuporte } from "../contexto";
import { dataHora, relativo } from "../util/formato";
import { NovaEmpresaCliente } from "./FichaEmpresa";
import { baixarArquivo } from "./graficos";
import { Icone } from "./icones";

/** CNPJ formatado e a etiqueta "Irregular na Receita" (listas de empresas clientes). */
function CelulaCnpj({ cnpj, situacao }) {
    if (!cnpj)
        return <span className="discreto">Sem CNPJ</span>;
    return <><span className="cnpj-numero">{formatarCnpj(cnpj)}</span>{situacao === "irregular" && <><br /><EtiquetaIrregular situacao={situacao}/></>}</>;
}

export function Clientes() {
    const { api, pode, navegar } = useSuporte();
    const [busca, setBusca] = useState("");
    const [empresa, setEmpresa] = useState("");
    const emps = useCarregar(() => api.get("/empresas"), []);
    const lista = useCarregar(() => api.get(`/clientes?busca=${encodeURIComponent(busca)}&empresa_id=${empresa}`), [busca, empresa]);
    const [novo, setNovo] = useState(null);
    const [erro, setErro] = useState(null);
    async function salvar(e) {
        e.preventDefault();
        try {
            await api.post("/clientes", novo);
            setNovo(null);
            lista.recarregar();
        }
        catch (x) {
            setErro(x);
        }
    }
    return (<div className="pagina">
      <Cabecalho titulo="Clientes">
        {pode("clientes.editar") && <>
          <button type="button" className="botao-secundario" onClick={() => navegar({ nome: "importar" })}>Importar CSV</button>
          <button type="button" className="botao-principal" onClick={() => setNovo({ nome: "", email: "", empresa_id: emps.dados?.dados[0]?.id ?? "" })}><Icone nome="mais"/> Novo cliente</button>
        </>}
      </Cabecalho>
      <MensagemErro erro={erro}/>
      {novo && (<form className="cartao linha-campos" onSubmit={salvar}>
          <label className="campo"><span>Nome</span><input value={novo.nome} required onChange={(e) => setNovo({ ...novo, nome: e.target.value })}/></label>
          <label className="campo"><span>E-mail</span><input type="email" value={novo.email} required onChange={(e) => setNovo({ ...novo, email: e.target.value })}/></label>
          <label className="campo"><span>Empresa</span><select value={novo.empresa_id} onChange={(e) => setNovo({ ...novo, empresa_id: e.target.value })}>{emps.dados?.dados.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>
          <div className="acoes"><button type="button" className="botao-secundario" onClick={() => setNovo(null)}>Cancelar</button><button type="submit" className="botao-principal">Salvar</button></div>
        </form>)}
      <div className="filtros-barra">
        <input type="search" placeholder="Buscar por nome ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)}/>
        <select aria-label="Empresa" value={empresa} onChange={(e) => setEmpresa(e.target.value)}><option value="">Todas as empresas</option>{emps.dados?.dados.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
      </div>
      {lista.carregando && !lista.dados && <Carregando />}
      <div className="tabela-rolagem cartao">
        <table className="tabela">
          <thead><tr><th>Cliente</th><th>Empresa</th><th className="num">Chamados</th><th className="num">Em aberto</th><th>Último chamado</th><th>Situação</th></tr></thead>
          <tbody>
            {lista.dados?.dados.map((c) => (<tr key={c.id}><td><strong>{c.nome}</strong><br /><small className="discreto">{c.email}</small></td><td>{c.empresa}</td>
                <td className="num">{c.chamados}</td><td className="num">{c.abertos}</td>
                <td className="discreto">{c.ultimo ? relativo(c.ultimo) : "—"}</td>
                <td>{pode("clientes.editar") ? <button type="button" className="botao-link" onClick={async () => { await api.patch(`/clientes/${c.id}`, { ativo: !c.ativo }); lista.recarregar(); }}>{c.ativo ? "Ativo · desativar" : "Inativo · ativar"}</button> : c.ativo ? "Ativo" : "Inativo"}</td></tr>))}
            {lista.dados?.dados.length === 0 && <tr><td colSpan={6} className="discreto">Nenhum cliente encontrado.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>);
}

export function Empresas() {
    const { api, pode, ir } = useSuporte();
    const lista = useCarregar(() => api.get("/empresas"), []);
    const prods = useCarregar(() => api.get("/produtos"), []);
    const [nova, setNova] = useState(false);
    const [ok, setOk] = useState(null);
    const [erro, setErro] = useState(null);
    const produtos = prods.dados?.dados ?? [];
    // Os produtos da empresa definem quais perguntas do FAQ os clientes dela veem.
    async function alternar(x, produtoId) {
        const novos = x.produtos.includes(produtoId) ? x.produtos.filter((p) => p !== produtoId) : [...x.produtos, produtoId];
        setErro(null);
        try {
            await api.put(`/empresas-clientes/${x.id}/produtos`, { produtos: novos });
            lista.recarregar();
        }
        catch (e) {
            setErro(e);
        }
    }
    return (<div className="pagina">
      <Cabecalho titulo="Empresas">
        {pode("clientes.editar") && !nova && <button type="button" className="botao-principal" onClick={() => { setOk(null); setNova(true); }}><Icone nome="mais"/> Nova empresa cliente</button>}
      </Cabecalho>
      <p className="discreto">Os produtos contratados definem quais perguntas frequentes os clientes da empresa veem. Normalmente chegam do Silva Connect na sincronização. Clique no nome para ver a ficha com os dados da Receita.</p>
      <MensagemErro erro={erro}/>
      <Aviso tipo="sucesso" texto={ok}/>
      {nova && <NovaEmpresaCliente aoCancelar={() => setNova(false)} aoCriar={(r) => { setNova(false); setOk(`${r.nome} cadastrada.`); lista.recarregar(); }}/>}
      <div className="tabela-rolagem cartao">
        <table className="tabela">
          <thead><tr><th>Empresa</th><th>CNPJ</th><th>Produtos</th><th className="num">Clientes</th><th className="num">Chamados</th><th className="num">Em aberto</th><th>Situação</th></tr></thead>
          <tbody>{lista.dados?.dados.map((x) => (<tr key={x.id}><td><button type="button" className="botao-empresa" onClick={() => ir({ nome: "empresa-cliente", id: x.id })}><NomeEmpresa nome={x.nome} razaoSocial={x.razao_social} tamanho="lista"/></button></td>
              <td><CelulaCnpj cnpj={x.cnpj} situacao={x.situacao ?? classificarSituacao(x.situacao_cadastral)}/></td>
              <td>{produtos.map((p) => pode("clientes.editar")
                ? <label key={p.id} className="campo-check"><input type="checkbox" checked={x.produtos.includes(p.id)} onChange={() => alternar(x, p.id)}/> {p.nome}</label>
                : x.produtos.includes(p.id) && <span key={p.id} className="selo-canal">{p.nome}</span>)}
                {x.produtos.length === 0 && <span className="discreto"> Nenhum produto: os clientes só veem perguntas gerais.</span>}</td>
              <td className="num">{x.clientes}</td><td className="num">{x.chamados}</td><td className="num">{x.abertos}</td><td>{x.ativa ? "Ativa" : "Inativa"}</td></tr>))}</tbody>
        </table>
      </div>
    </div>);
}

export function ImportarClientes() {
    const { api } = useSuporte();
    const [etapa, setEtapa] = useState(1);
    const [linhas, setLinhas] = useState([]);
    const [mapa, setMapa] = useState({ nome: 0, email: 1, empresa: 2 });
    const [resultado, setResultado] = useState(null);
    const [erro, setErro] = useState(null);
    function ler(arquivo) {
        arquivo.text().then((t) => {
            const sep = t.split("\n")[0].includes(";") ? ";" : ",";
            const ls = t.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, "")));
            if (ls.length < 2) {
                setErro("O arquivo precisa de cabeçalho e pelo menos uma linha.");
                return;
            }
            if (ls.length > 5001) {
                setErro("Limite de 5.000 linhas por arquivo.");
                return;
            }
            setLinhas(ls);
            setErro(null);
            const cab = ls[0].map((c) => c.toLowerCase());
            setMapa({ nome: Math.max(0, cab.findIndex((c) => c.includes("nome"))), email: Math.max(0, cab.findIndex((c) => c.includes("mail"))), empresa: Math.max(0, cab.findIndex((c) => c.includes("empresa"))) });
            setEtapa(2);
        });
    }
    async function importar() {
        const corpo = linhas.slice(1).map((l) => ({ nome: l[mapa.nome], email: l[mapa.email], empresa: l[mapa.empresa] }));
        try {
            setResultado(await api.post("/clientes/importar", { linhas: corpo }));
            setEtapa(3);
        }
        catch (e) {
            setErro(e.message);
        }
    }
    return (<div className="pagina">
      <Cabecalho titulo="Importar clientes">
        <button type="button" className="botao-secundario" onClick={() => baixarArquivo("modelo-clientes.csv", "nome;email;empresa\nMaria Souza;maria@empresa.com.br;Empresa Exemplo")}><Icone nome="baixar"/> Baixar modelo</button>
      </Cabecalho>
      <ol className="passos">{["Enviar arquivo", "Conferir colunas", "Resultado"].map((p, i) => <li key={p} aria-current={etapa === i + 1 ? "step" : undefined} className={etapa > i ? "feito" : ""}>{i + 1}. {p}</li>)}</ol>
      {erro && <p className="aviso aviso-erro">{erro}</p>}
      {etapa === 1 && (<label className="soltar-arquivo">
          <input type="file" accept=".csv,text/csv" onChange={(e) => e.target.files?.[0] && ler(e.target.files[0])}/>
          <strong>Clique para escolher o arquivo CSV</strong><span className="discreto">Separado por ; ou , · até 5.000 linhas · e-mail é a chave (cliente existente é atualizado)</span>
        </label>)}
      {etapa === 2 && (<section className="cartao">
          <div className="linha-campos">
            {["nome", "email", "empresa"].map((c) => (<label key={c} className="campo"><span>Coluna de {c}</span>
                <select value={mapa[c]} onChange={(e) => setMapa({ ...mapa, [c]: Number(e.target.value) })}>{linhas[0].map((h, i) => <option key={i} value={i}>{h}</option>)}</select></label>))}
          </div>
          <p className="discreto">Prévia das 5 primeiras linhas de {linhas.length - 1}:</p>
          <table className="tabela"><thead><tr><th>Nome</th><th>E-mail</th><th>Empresa</th></tr></thead>
            <tbody>{linhas.slice(1, 6).map((l, i) => <tr key={i}><td>{l[mapa.nome]}</td><td>{l[mapa.email]}</td><td>{l[mapa.empresa]}</td></tr>)}</tbody></table>
          <div className="acoes"><button type="button" className="botao-secundario" onClick={() => setEtapa(1)}>Voltar</button><button type="button" className="botao-principal" onClick={importar}>Importar {linhas.length - 1} clientes</button></div>
        </section>)}
      {etapa === 3 && resultado && (<section className="cartao">
          <Aviso texto={`${resultado.criados} criados · ${resultado.atualizados} atualizados · ${resultado.erros.length} com erro`} tipo={resultado.erros.length ? "atencao" : "sucesso"}/>
          {resultado.erros.length > 0 && <ul className="lista-compacta">{resultado.erros.map((e) => <li key={e} className="discreto">{e}</li>)}</ul>}
          <button type="button" className="botao-secundario" onClick={() => { setEtapa(1); setLinhas([]); }}>Importar outro arquivo</button>
        </section>)}
    </div>);
}


// ---------------------------------------------------------------- acessos de clientes (decisão 0018)

const SITUACAO_CONVITE = { pendente: "Pendente", aceito: "Aceito", revogado: "Revogado", vencido: "Vencido" };
const CLASSE_CONVITE = { pendente: "status-aguardando_cliente", aceito: "sla-no_prazo", revogado: "status-fechado", vencido: "sla-vencido" };

/**
 * Acessos de clientes: o cliente final entra por convite (e-mail com link de 7 dias), sempre por uma
 * empresa cliente, e vê só os chamados dela. Só o Operador da conta (papel Dono) convida, revoga e
 * cadastra empresas clientes (podeGerirClientes, pelo nome do papel).
 */
export function AcessosClientes() {
    const { api, me, pode, ir } = useSuporte();
    // A demonstração também tem os convites (API em memória, web/src/demo/apiDemo.js).
    const real = (!!me.demonstracao || !!me.modulos?.includes("acesso")) && podeGerirClientes(me.papel);
    const lista = useCarregar(() => (real ? acessosClientesApi.listar(api) : Promise.resolve({ empresas: [], convites: [] })), [real]);
    const [nova, setNova] = useState(false);
    const [novo, setNovo] = useState(null);
    const [criado, setCriado] = useState(null);
    const [copiado, setCopiado] = useState(false);
    const [ok, setOk] = useState(null);
    const [erro, setErro] = useState(null);
    const [erros, setErros] = useState({});
    const [enviando, setEnviando] = useState(false);
    const empresas = lista.dados?.empresas ?? [];
    const ativas = empresas.filter((x) => x.ativa);
    const convites = lista.dados?.convites ?? [];

    async function acao(fn) {
        setErro(null);
        setOk(null);
        try {
            await fn();
            lista.recarregar();
        }
        catch (e) {
            setErro(e);
        }
    }
    function abrirConvite(empresaId) {
        setOk(null);
        setCriado(null);
        setErros({});
        setNova(false);
        setNovo({ empresa_cliente_id: empresaId ?? ativas[0]?.id ?? "", email: "", nome: "" });
    }
    async function convidar(e) {
        e.preventDefault();
        setErro(null);
        setErros({});
        setCopiado(false);
        setEnviando(true);
        try {
            const corpo = { empresa_cliente_id: novo.empresa_cliente_id, email: novo.email.trim() };
            if (novo.nome.trim())
                corpo.nome = novo.nome.trim();
            setCriado(await acessosClientesApi.convidar(api, corpo));
            setNovo(null);
            lista.recarregar();
        }
        catch (x) {
            if (x?.campo && ["empresa_cliente_id", "email", "nome"].includes(x.campo))
                setErros({ [x.campo]: x.message });
            else
                setErro(x);
        }
        finally {
            setEnviando(false);
        }
    }

    if (!real) {
        return (<div><div className="secao-topo"><div><h2>Acessos de clientes</h2></div></div>
          <p className="aviso aviso-info">{!me.demonstracao && !me.modulos?.includes("acesso")
            ? "O convite de clientes funciona com o login próprio, que esta API ainda não oferece."
            : "Só o Operador da conta convida clientes e cadastra empresas clientes."}</p></div>);
    }
    return (<div className="acessos-clientes">
      <div className="secao-topo">
        <div><h2>Acessos de clientes</h2><p className="discreto">O cliente entra por convite: ele recebe um link por e-mail, válido por 7 dias, cria a senha e já entra pela empresa dele, vendo só os chamados dela.</p></div>
        {!novo && !nova && <span className="acoes" style={{ marginTop: 0 }}>
          {pode("clientes.editar") && <button type="button" className="botao-secundario" onClick={() => { setOk(null); setNovo(null); setNova(true); }}><Plus size={16} strokeWidth={1.5} aria-hidden="true"/> Nova empresa cliente</button>}
          <button type="button" className="botao-principal" disabled={ativas.length === 0} onClick={() => abrirConvite()}><Send size={16} strokeWidth={1.5} aria-hidden="true"/> Convidar cliente</button>
        </span>}
      </div>
      <MensagemErro erro={erro ?? lista.erro}/>
      <Aviso tipo="sucesso" texto={ok}/>
      {criado && (<div className="aviso aviso-info" role="status">
          <span>{criado.email_enviado ? `Enviamos o convite para ${criado.email}.` : `O e-mail não foi enviado (envio desligado). Mande o link para ${criado.email}:`}</span>
          <input readOnly value={criado.link} aria-label="Link do convite" onFocus={(e) => e.target.select()} style={{ flex: 1 }}/>
          <button type="button" className="botao-secundario pequeno" onClick={() => navigator.clipboard?.writeText(criado.link).then(() => setCopiado(true))}>
            {copiado ? <><Check size={14} strokeWidth={1.5} aria-hidden="true"/> Copiado</> : <><Copy size={14} strokeWidth={1.5} aria-hidden="true"/> Copiar link</>}
          </button>
        </div>)}
      {nova && <NovaEmpresaCliente aoCancelar={() => setNova(false)} aoCriar={(r) => { setNova(false); setOk(`${r.nome} cadastrada. Agora convide os clientes dela.`); lista.recarregar(); }}/>}
      {novo && (<form className="cartao" onSubmit={convidar} noValidate aria-labelledby="convidar-cliente-titulo">
          <h2 id="convidar-cliente-titulo">Convidar cliente</h2>
          <div className="linha-campos">
            <label className="campo"><span>Empresa cliente</span>
              <select value={novo.empresa_cliente_id} required onChange={(e) => setNovo({ ...novo, empresa_cliente_id: e.target.value })} aria-invalid={erros.empresa_cliente_id ? true : undefined}>
                {ativas.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
              </select>
              {erros.empresa_cliente_id && <small className="erro-campo" style={{ color: "var(--cd-danger)" }}>{erros.empresa_cliente_id}</small>}
            </label>
            <label className="campo"><span>E-mail</span>
              <input type="email" required value={novo.email} onChange={(e) => setNovo({ ...novo, email: e.target.value })} aria-invalid={erros.email ? true : undefined}/>
              {erros.email && <small className="erro-campo" style={{ color: "var(--cd-danger)" }}>{erros.email}</small>}
            </label>
            <label className="campo"><span>Nome</span>
              <input required pattern=".*\S.*" title="Informe o nome da pessoa." value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })}/>
              {erros.nome && <small className="erro-campo" style={{ color: "var(--cd-danger)" }}>{erros.nome}</small>}
            </label>
          </div>
          <div className="acoes">
            <button type="submit" className="botao-principal" disabled={enviando || !novo.empresa_cliente_id || !novo.email.trim() || !novo.nome.trim()}>{enviando ? "Enviando…" : "Enviar convite"}</button>
            <button type="button" className="botao-secundario" onClick={() => setNovo(null)}>Cancelar</button>
          </div>
        </form>)}
      {lista.carregando && !lista.dados && <Carregando />}
      {lista.dados && (<>
        <div className="tabela-rolagem cartao">
          <table className="tabela">
            <thead><tr><th>Empresa cliente</th><th>CNPJ</th><th className="num">Clientes com acesso</th><th>Convites pendentes</th><th /></tr></thead>
            <tbody>
              {empresas.map((x) => {
                const pendentes = convites.filter((c) => c.empresa_cliente_id === x.id && c.situacao === "pendente").length;
                return (<tr key={x.id} className={x.ativa ? "" : "inativo"}>
                  <td>{pode("clientes.ver")
                      ? <button type="button" className="botao-empresa" onClick={() => ir({ nome: "empresa-cliente", id: x.id })} title="Abrir a ficha da empresa"><NomeEmpresa nome={x.nome} razaoSocial={x.razao_social} tamanho="lista"/></button>
                      : <NomeEmpresa nome={x.nome} razaoSocial={x.razao_social} tamanho="lista"/>}{!x.ativa && <span className="etiqueta status-fechado">Inativa</span>}</td>
                  <td><CelulaCnpj cnpj={x.cnpj} situacao={x.situacao ?? classificarSituacao(x.situacao_cadastral)}/></td>
                  <td className="num">{x.clientes ?? 0}</td>
                  <td className="discreto">{pendentes || "—"}</td>
                  <td>{x.ativa && <button type="button" className="botao-link" onClick={() => abrirConvite(x.id)}>Convidar cliente</button>}</td>
                </tr>);
            })}
              {empresas.length === 0 && <tr><td colSpan={5} className="discreto">Nenhuma empresa cliente. Cadastre a primeira em "Nova empresa cliente".</td></tr>}
            </tbody>
          </table>
        </div>
        <h3>Convites</h3>
        <div className="tabela-rolagem cartao">
          <table className="tabela">
            <thead><tr><th>E-mail</th><th>Empresa cliente</th><th>Convidado por</th><th>Enviado</th><th>Vence</th><th>Situação</th><th /></tr></thead>
            <tbody>
              {convites.map((c) => (<tr key={c.id}>
                  <td>{c.nome ? <><strong>{c.nome}</strong><br /></> : null}<small className="discreto">{c.email}</small></td>
                  <td>{c.empresa}</td>
                  <td className="discreto">{c.convidado_por ?? "—"}</td>
                  <td className="discreto">{c.criado_em ? relativo(c.criado_em) : "—"}</td>
                  <td className="discreto">{c.situacao === "pendente" || c.situacao === "vencido" ? dataHora(c.expira_em, "America/Sao_Paulo") : "—"}</td>
                  <td><span className={`etiqueta ${CLASSE_CONVITE[c.situacao] ?? ""}`}>{SITUACAO_CONVITE[c.situacao] ?? c.situacao}</span></td>
                  <td>{c.situacao === "pendente" && <button type="button" className="botao-link" onClick={() => window.confirm(`Revogar o convite de ${c.email}? O link deixa de valer.`) && acao(async () => { await acessosClientesApi.revogar(api, c.id); setOk("Convite revogado."); })}>Revogar</button>}</td>
                </tr>))}
              {convites.length === 0 && <tr><td colSpan={7} className="discreto">Nenhum convite ainda.</td></tr>}
            </tbody>
          </table>
        </div>
      </>)}
    </div>);
}
