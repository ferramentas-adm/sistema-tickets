// Configurações › Modelo de pastas (só o Operador, papel Dono; docs/designs/meus-documentos.md, fase 1).
// O modelo vale para todas as empresas clientes da conta: pasta nova aparece em todas, renomear ou
// mover muda em todas, e arquivar tira do modelo sem apagar documentos (a pasta vazia vai para a
// lixeira da empresa; a pasta com arquivos continua lá como pasta extra).
import { useState } from "react";
import { Aviso, Carregando, MensagemErro } from "../componentes/comuns";
import { achatarArvore, documentosApi, idsDaPasta, PainelAcao } from "../componentes/documentos";
import { useCarregar, useSuporte } from "../contexto";
import { Icone } from "./icones";

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function alcance(n) {
    if (n === null || n === undefined)
        return "Vale para todas as empresas clientes.";
    if (n === 0)
        return "Ainda não há empresas clientes. Cada empresa cliente nova recebe estas pastas ao ser cadastrada.";
    if (n === 1)
        return "Vale para a única empresa cliente da conta e para as que forem cadastradas depois.";
    return `Vale para todas as ${n} empresas clientes e para as que forem cadastradas depois.`;
}

function NoModelo({ pasta, nivel, abrir, arquivar, ocupado }) {
    const filhas = pasta.subpastas ?? [];
    return (<li>
      <div className="modelo-no" style={{ paddingLeft: 8 + nivel * 20 }}>
        <Icone nome="pasta" tamanho={16}/>
        <span className="modelo-no-nome">{pasta.nome}</span>
        <div className="docs-acoes-linha">
          <button type="button" className="botao-icone" title="Nova subpasta" aria-label={`Nova subpasta em ${pasta.nome}`} disabled={ocupado} onClick={() => abrir({ tipo: "nova", alvo: pasta, valor: "" })}><Icone nome="novaPasta" tamanho={16}/></button>
          <button type="button" className="botao-icone" title="Renomear" aria-label={`Renomear ${pasta.nome}`} disabled={ocupado} onClick={() => abrir({ tipo: "renomear", alvo: pasta, valor: pasta.nome })}><Icone nome="renomear" tamanho={16}/></button>
          <button type="button" className="botao-icone" title="Mover" aria-label={`Mover ${pasta.nome}`} disabled={ocupado} onClick={() => abrir({ tipo: "mover", alvo: pasta, valor: pasta.pai_id ?? "" })}><Icone nome="mover" tamanho={16}/></button>
          <button type="button" className="botao-icone perigo" title="Arquivar" aria-label={`Arquivar ${pasta.nome}`} disabled={ocupado} onClick={() => arquivar(pasta)}><Icone nome="arquivar" tamanho={16}/></button>
        </div>
      </div>
      {filhas.length > 0 && <ul>{filhas.map((f) => <NoModelo key={f.id} pasta={f} nivel={nivel + 1} abrir={abrir} arquivar={arquivar} ocupado={ocupado}/>)}</ul>}
    </li>);
}

export function ModeloPastas() {
    const { api, me } = useSuporte();
    const dono = me.papel === "Dono";
    const carga = useCarregar(() => (dono ? documentosApi.modelo(api) : Promise.resolve(null)), [dono]);
    const [acao, setAcao] = useState(null);
    const [erro, setErro] = useState(null);
    const [erroAcao, setErroAcao] = useState(null);
    const [ok, setOk] = useState(null);
    const [ocupado, setOcupado] = useState(false);

    const topo = (<div className="secao-topo"><div>
        <h2>Modelo de pastas</h2>
        <p className="discreto">As pastas que toda empresa cliente tem em Meus documentos. A equipe pode criar pastas extras numa empresa, mas não muda as pastas do modelo por lá.</p>
      </div></div>);
    if (!dono)
        return <div>{topo}<Aviso tipo="info" texto="Só o Operador da conta cuida do modelo de pastas."/></div>;
    const dados = carga.dados;
    if (!dados)
        return <div>{topo}{carga.carregando ? <Carregando /> : <MensagemErro erro={carga.erro} aoTentar={carga.recarregar}/>}</div>;

    const lista = achatarArvore(dados.pastas);

    function abrir(a) {
        setErro(null);
        setErroAcao(null);
        setOk(null);
        setAcao(a);
    }

    async function rodar(fn, mensagem) {
        setOcupado(true);
        setErro(null);
        setErroAcao(null);
        setOk(null);
        try {
            const r = await fn();
            setOk(typeof mensagem === "function" ? mensagem(r) : mensagem);
            setAcao(null);
            carga.recarregar();
        }
        catch (e) {
            (acao ? setErroAcao : setErro)(e);
        }
        finally {
            setOcupado(false);
        }
    }

    function salvar() {
        const valor = (acao.valor ?? "").trim();
        if (acao.tipo === "nova")
            return rodar(() => documentosApi.criarPastaModelo(api, { nome: valor, ...(acao.alvo ? { pai_id: acao.alvo.id } : {}) }),
                (r) => `Pasta "${valor}" criada${r?.pastas_criadas ? ` em ${plural(r.pastas_criadas, "empresa cliente", "empresas clientes")}` : ""}.`);
        if (acao.tipo === "renomear")
            return rodar(() => documentosApi.alterarPastaModelo(api, acao.alvo.id, { nome: valor }), "Pasta renomeada em todas as empresas clientes.");
        if (acao.tipo === "mover")
            return rodar(() => documentosApi.alterarPastaModelo(api, acao.alvo.id, { pai_id: acao.valor || null }), "Pasta movida em todas as empresas clientes.");
        return undefined;
    }

    function arquivar(p) {
        const sub = (p.subpastas ?? []).length ? " As subpastas dela saem do modelo junto." : "";
        if (!window.confirm(`Arquivar "${p.nome}" do modelo?${sub} Em cada empresa cliente, a pasta vazia vai para a lixeira e a pasta com arquivos continua lá como pasta extra. Nenhum documento é apagado.`))
            return;
        setAcao(null);
        rodar(() => documentosApi.arquivarPastaModelo(api, p.id),
            (r) => `"${p.nome}" saiu do modelo. Nas empresas: ${plural(r?.para_lixeira ?? 0, "pasta foi", "pastas foram")} para a lixeira e ${plural(r?.viraram_extras ?? 0, "virou pasta extra", "viraram pastas extras")}.`);
    }

    const mudaValor = (e) => setAcao({ ...acao, valor: e.target.value });
    let painel = null;
    if (acao) {
        const comum = { erro: erroAcao, ocupado, aoSalvar: salvar, aoCancelar: () => { setAcao(null); setErroAcao(null); } };
        if (acao.tipo === "mover") {
            const proibidas = idsDaPasta(acao.alvo);
            painel = (<PainelAcao titulo={`Mover "${acao.alvo.nome}"`} rotuloSalvar="Mover" {...comum}>
                <label className="campo docs-acao-campo">
                  <span className="rotulo-oculto">Pasta de destino</span>
                  <select value={acao.valor ?? ""} onChange={mudaValor}>
                    <option value="">Na raiz (fora de outras pastas)</option>
                    {lista.filter((x) => !proibidas.has(x.pasta.id)).map((x) => <option key={x.pasta.id} value={x.pasta.id}>{x.caminho.join(" › ")}</option>)}
                  </select>
                </label>
              </PainelAcao>);
        }
        else {
            const titulo = acao.tipo === "nova" ? (acao.alvo ? `Nova subpasta em ${acao.alvo.nome}` : "Nova pasta") : `Renomear "${acao.alvo.nome}"`;
            painel = (<PainelAcao titulo={titulo} rotuloSalvar={acao.tipo === "nova" ? "Criar pasta" : "Salvar"} {...comum}>
                <label className="campo docs-acao-campo">
                  <span className="rotulo-oculto">Nome da pasta</span>
                  <input value={acao.valor ?? ""} onChange={mudaValor} maxLength={120} required autoFocus placeholder="Nome da pasta"/>
                </label>
              </PainelAcao>);
        }
    }

    return (<div className="modelo-pastas">
      {topo}
      <Aviso tipo="atencao" texto={alcance(dados.empresas_clientes)}/>
      <MensagemErro erro={erro}/>
      <Aviso tipo="sucesso" texto={ok}/>
      <div className="linha-acoes">
        <button type="button" className="botao-principal" disabled={ocupado} onClick={() => abrir({ tipo: "nova", alvo: null, valor: "" })}>
          <Icone nome="novaPasta" tamanho={16}/> Nova pasta
        </button>
      </div>
      {painel}
      {lista.length === 0
            ? (<div className="estado-vazio">
                <Icone nome="documentos" tamanho={32}/>
                <p>O modelo ainda não tem pastas. Crie a primeira, por exemplo "Contratos" ou "Fiscal".</p>
              </div>)
            : (<div className="cartao modelo-arvore">
                <ul>{dados.pastas.map((p) => <NoModelo key={p.id} pasta={p} nivel={0} abrir={abrir} arquivar={arquivar} ocupado={ocupado}/>)}</ul>
              </div>)}
    </div>);
}
