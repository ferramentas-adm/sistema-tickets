// Clientes, empresas e importação por CSV.
import { useState } from "react";
import { Aviso, Cabecalho, Carregando, MensagemErro } from "../componentes/comuns";
import { useCarregar, useSuporte } from "../contexto";
import { relativo } from "../util/formato";
import { baixarArquivo } from "./graficos";
import { Icone } from "./icones";
import type { Produto } from "../api/tiposSistema";

type Cliente = { id: string; nome: string; email: string; ativo: boolean; empresa_id: string; empresa: string; chamados: number; abertos: number; chats: number; ultimo: string | null };
type Empresa = { id: string; id_externo: string; nome: string; ativa: boolean; clientes: number; chamados: number; abertos: number; produtos: string[] };

export function Clientes() {
  const { api, pode, navegar } = useSuporte();
  const [busca, setBusca] = useState("");
  const [empresa, setEmpresa] = useState("");
  const emps = useCarregar(() => api.get<{ dados: Empresa[] }>("/empresas"), []);
  const lista = useCarregar(() => api.get<{ dados: Cliente[] }>(`/clientes?busca=${encodeURIComponent(busca)}&empresa_id=${empresa}`), [busca, empresa]);
  const [novo, setNovo] = useState<{ nome: string; email: string; empresa_id: string } | null>(null);
  const [erro, setErro] = useState<Error | null>(null);
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    try { await api.post("/clientes", novo); setNovo(null); lista.recarregar(); } catch (x) { setErro(x as Error); }
  }
  return (
    <div className="pagina">
      <Cabecalho titulo="Clientes">
        {pode("clientes.editar") && <>
          <button type="button" className="botao-secundario" onClick={() => navegar({ nome: "importar" })}>Importar CSV</button>
          <button type="button" className="botao-principal" onClick={() => setNovo({ nome: "", email: "", empresa_id: emps.dados?.dados[0]?.id ?? "" })}><Icone nome="mais" /> Novo cliente</button>
        </>}
      </Cabecalho>
      <MensagemErro erro={erro} />
      {novo && (
        <form className="cartao linha-campos" onSubmit={salvar}>
          <label className="campo"><span>Nome</span><input value={novo.nome} required onChange={(e) => setNovo({ ...novo, nome: e.target.value })} /></label>
          <label className="campo"><span>E-mail</span><input type="email" value={novo.email} required onChange={(e) => setNovo({ ...novo, email: e.target.value })} /></label>
          <label className="campo"><span>Empresa</span><select value={novo.empresa_id} onChange={(e) => setNovo({ ...novo, empresa_id: e.target.value })}>{emps.dados?.dados.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>
          <div className="acoes"><button type="button" className="botao-secundario" onClick={() => setNovo(null)}>Cancelar</button><button type="submit" className="botao-principal">Salvar</button></div>
        </form>
      )}
      <div className="filtros-barra">
        <input type="search" placeholder="Buscar por nome ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select aria-label="Empresa" value={empresa} onChange={(e) => setEmpresa(e.target.value)}><option value="">Todas as empresas</option>{emps.dados?.dados.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
      </div>
      {lista.carregando && !lista.dados && <Carregando />}
      <div className="tabela-rolagem cartao">
        <table className="tabela">
          <thead><tr><th>Cliente</th><th>Empresa</th><th className="num">Chamados</th><th className="num">Em aberto</th><th className="num">Chats</th><th>Último chamado</th><th>Situação</th></tr></thead>
          <tbody>
            {lista.dados?.dados.map((c) => (
              <tr key={c.id}><td><strong>{c.nome}</strong><br /><small className="discreto">{c.email}</small></td><td>{c.empresa}</td>
                <td className="num">{c.chamados}</td><td className="num">{c.abertos}</td><td className="num">{c.chats}</td>
                <td className="discreto">{c.ultimo ? relativo(c.ultimo) : "—"}</td>
                <td>{pode("clientes.editar") ? <button type="button" className="botao-link" onClick={async () => { await api.patch(`/clientes/${c.id}`, { ativo: !c.ativo }); lista.recarregar(); }}>{c.ativo ? "Ativo · desativar" : "Inativo · ativar"}</button> : c.ativo ? "Ativo" : "Inativo"}</td></tr>
            ))}
            {lista.dados?.dados.length === 0 && <tr><td colSpan={7} className="discreto">Nenhum cliente encontrado.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function Empresas() {
  const { api, pode } = useSuporte();
  const lista = useCarregar(() => api.get<{ dados: Empresa[] }>("/empresas"), []);
  const prods = useCarregar(() => api.get<{ dados: Produto[] }>("/produtos"), []);
  const [nome, setNome] = useState("");
  const [erro, setErro] = useState<Error | null>(null);
  const produtos = prods.dados?.dados ?? [];
  // Os produtos da empresa definem quais perguntas do FAQ os clientes dela veem.
  async function alternar(x: Empresa, produtoId: string) {
    const novos = x.produtos.includes(produtoId) ? x.produtos.filter((p) => p !== produtoId) : [...x.produtos, produtoId];
    setErro(null);
    try { await api.put(`/empresas-clientes/${x.id}/produtos`, { produtos: novos }); lista.recarregar(); } catch (e) { setErro(e as Error); }
  }
  return (
    <div className="pagina">
      <Cabecalho titulo="Empresas" />
      <p className="discreto">Os produtos contratados definem quais perguntas frequentes os clientes da empresa veem. Normalmente chegam do Silva Connect na sincronização.</p>
      <MensagemErro erro={erro} />
      {pode("clientes.editar") && (
        <form className="filtros-barra" onSubmit={async (e) => { e.preventDefault(); await api.post("/empresas", { nome }); setNome(""); lista.recarregar(); }}>
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nova empresa" required /><button type="submit" className="botao-secundario">Adicionar empresa</button>
        </form>
      )}
      <div className="tabela-rolagem cartao">
        <table className="tabela">
          <thead><tr><th>Empresa</th><th>ID externo</th><th>Produtos</th><th className="num">Clientes</th><th className="num">Chamados</th><th className="num">Em aberto</th><th>Situação</th></tr></thead>
          <tbody>{lista.dados?.dados.map((x) => (
            <tr key={x.id}><td><strong>{x.nome}</strong></td><td className="discreto">{x.id_externo}</td>
              <td>{produtos.map((p) => pode("clientes.editar")
                ? <label key={p.id} className="campo-check"><input type="checkbox" checked={x.produtos.includes(p.id)} onChange={() => alternar(x, p.id)} /> {p.nome}</label>
                : x.produtos.includes(p.id) && <span key={p.id} className="selo-canal">{p.nome}</span>)}
                {x.produtos.length === 0 && <span className="discreto"> Nenhum produto: os clientes só veem perguntas gerais.</span>}</td>
              <td className="num">{x.clientes}</td><td className="num">{x.chamados}</td><td className="num">{x.abertos}</td><td>{x.ativa ? "Ativa" : "Inativa"}</td></tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}

export function ImportarClientes() {
  const { api } = useSuporte();
  const [etapa, setEtapa] = useState<1 | 2 | 3>(1);
  const [linhas, setLinhas] = useState<string[][]>([]);
  const [mapa, setMapa] = useState({ nome: 0, email: 1, empresa: 2 });
  const [resultado, setResultado] = useState<{ criados: number; atualizados: number; erros: string[] } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  function ler(arquivo: File) {
    arquivo.text().then((t) => {
      const sep = t.split("\n")[0].includes(";") ? ";" : ",";
      const ls = t.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, "")));
      if (ls.length < 2) { setErro("O arquivo precisa de cabeçalho e pelo menos uma linha."); return; }
      if (ls.length > 5001) { setErro("Limite de 5.000 linhas por arquivo."); return; }
      setLinhas(ls); setErro(null);
      const cab = ls[0].map((c) => c.toLowerCase());
      setMapa({ nome: Math.max(0, cab.findIndex((c) => c.includes("nome"))), email: Math.max(0, cab.findIndex((c) => c.includes("mail"))), empresa: Math.max(0, cab.findIndex((c) => c.includes("empresa"))) });
      setEtapa(2);
    });
  }
  async function importar() {
    const corpo = linhas.slice(1).map((l) => ({ nome: l[mapa.nome], email: l[mapa.email], empresa: l[mapa.empresa] }));
    try { setResultado(await api.post("/clientes/importar", { linhas: corpo })); setEtapa(3); } catch (e) { setErro((e as Error).message); }
  }
  return (
    <div className="pagina">
      <Cabecalho titulo="Importar clientes">
        <button type="button" className="botao-secundario" onClick={() => baixarArquivo("modelo-clientes.csv", "nome;email;empresa\nMaria Souza;maria@empresa.com.br;Empresa Exemplo")}><Icone nome="baixar" /> Baixar modelo</button>
      </Cabecalho>
      <ol className="passos">{["Enviar arquivo", "Conferir colunas", "Resultado"].map((p, i) => <li key={p} aria-current={etapa === i + 1 ? "step" : undefined} className={etapa > i ? "feito" : ""}>{i + 1}. {p}</li>)}</ol>
      {erro && <p className="aviso aviso-erro">{erro}</p>}
      {etapa === 1 && (
        <label className="soltar-arquivo">
          <input type="file" accept=".csv,text/csv" onChange={(e) => e.target.files?.[0] && ler(e.target.files[0])} />
          <strong>Clique para escolher o arquivo CSV</strong><span className="discreto">Separado por ; ou , · até 5.000 linhas · e-mail é a chave (cliente existente é atualizado)</span>
        </label>
      )}
      {etapa === 2 && (
        <section className="cartao">
          <div className="linha-campos">
            {(["nome", "email", "empresa"] as const).map((c) => (
              <label key={c} className="campo"><span>Coluna de {c}</span>
                <select value={mapa[c]} onChange={(e) => setMapa({ ...mapa, [c]: Number(e.target.value) })}>{linhas[0].map((h, i) => <option key={i} value={i}>{h}</option>)}</select></label>
            ))}
          </div>
          <p className="discreto">Prévia das 5 primeiras linhas de {linhas.length - 1}:</p>
          <table className="tabela"><thead><tr><th>Nome</th><th>E-mail</th><th>Empresa</th></tr></thead>
            <tbody>{linhas.slice(1, 6).map((l, i) => <tr key={i}><td>{l[mapa.nome]}</td><td>{l[mapa.email]}</td><td>{l[mapa.empresa]}</td></tr>)}</tbody></table>
          <div className="acoes"><button type="button" className="botao-secundario" onClick={() => setEtapa(1)}>Voltar</button><button type="button" className="botao-principal" onClick={importar}>Importar {linhas.length - 1} clientes</button></div>
        </section>
      )}
      {etapa === 3 && resultado && (
        <section className="cartao">
          <Aviso texto={`${resultado.criados} criados · ${resultado.atualizados} atualizados · ${resultado.erros.length} com erro`} tipo={resultado.erros.length ? "atencao" : "sucesso"} />
          {resultado.erros.length > 0 && <ul className="lista-compacta">{resultado.erros.map((e) => <li key={e} className="discreto">{e}</li>)}</ul>}
          <button type="button" className="botao-secundario" onClick={() => { setEtapa(1); setLinhas([]); }}>Importar outro arquivo</button>
        </section>
      )}
    </div>
  );
}
