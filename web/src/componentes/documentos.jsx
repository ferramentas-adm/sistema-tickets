// Navegador de documentos de uma empresa cliente (Meus documentos, fase 1; docs/designs/meus-documentos.md).
// Usado pelo cliente final (GET /meus-documentos) e pela equipe na ficha da empresa cliente
// (GET /empresas-clientes/:id/documentos). Explorador em tabela: pastas e arquivos da pasta aberta juntos.
// As ações aparecem conforme as `permissoes` que a própria API devolve com a árvore:
// - enviar: subir arquivos (botão ou arrastar e soltar; multipart, campo "arquivo", até 10 por envio);
// - organizar: renomear, mover e mandar documentos para a lixeira;
// - criar_pasta: criar pasta extra e renomear, mover ou mandar para a lixeira as pastas extras
//   (a pasta do modelo não tem essas ações: a API responde 409 pasta_do_modelo);
// - ver_lixeira, restaurar, apagar_de_vez: aba Lixeira (apagar de vez é só do Operador).
import { useRef, useState } from "react";
import { useCarregar, useSuporte } from "../contexto";
import { Icone } from "../sistema/icones";
import { tamanho } from "../util/formato";
import { Aviso, Carregando, MensagemErro } from "./comuns";

const MAX_POR_ENVIO = 10;

export const documentosApi = {
    /** Árvore da empresa cliente da sessão (só o cliente final). */
    meus: (api) => api.get("/meus-documentos"),
    /** Árvore de uma empresa cliente (equipe: documentos.ver, documentos.gerenciar ou colaborador responsável). */
    daEmpresa: (api, empresaId) => api.get(`/empresas-clientes/${empresaId}/documentos`),
    lixeira: (api, empresaId) => api.get(`/empresas-clientes/${empresaId}/documentos/lixeira`),
    criarPasta: (api, empresaId, corpo) => api.post(`/empresas-clientes/${empresaId}/pastas`, corpo),
    alterarPasta: (api, id, corpo) => api.patch(`/pastas-documentos/${id}`, corpo),
    pastaParaLixeira: (api, id) => api.post(`/pastas-documentos/${id}/lixeira`),
    restaurarPasta: (api, id) => api.post(`/pastas-documentos/${id}/restaurar`),
    apagarPasta: (api, id) => api.apagar(`/pastas-documentos/${id}`),
    enviar: (api, pastaId, form) => api.post(`/pastas-documentos/${pastaId}/arquivos`, form),
    link: (api, id) => api.get(`/documentos/${id}/link`),
    alterarDocumento: (api, id, corpo) => api.patch(`/documentos/${id}`, corpo),
    documentoParaLixeira: (api, id) => api.post(`/documentos/${id}/lixeira`),
    restaurarDocumento: (api, id) => api.post(`/documentos/${id}/restaurar`),
    apagarDocumento: (api, id) => api.apagar(`/documentos/${id}`),
    // Modelo de pastas (só o Operador, papel Dono)
    modelo: (api) => api.get("/documentos/modelo"),
    criarPastaModelo: (api, corpo) => api.post("/documentos/modelo/pastas", corpo),
    alterarPastaModelo: (api, id, corpo) => api.patch(`/documentos/modelo/pastas/${id}`, corpo),
    arquivarPastaModelo: (api, id) => api.post(`/documentos/modelo/pastas/${id}/arquivar`),
};

/** Data sem hora (dd/mm/aaaa) no fuso da conta. */
export function dataCurta(iso, fuso) {
    if (!iso)
        return "—";
    return new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** Lista plana da árvore, na ordem da árvore: [{ pasta, nivel, caminho }]. */
export function achatarArvore(pastas, nivel = 0, caminho = [], saida = []) {
    for (const p of pastas ?? []) {
        const c = [...caminho, p.nome];
        saida.push({ pasta: p, nivel, caminho: c });
        achatarArvore(p.subpastas, nivel + 1, c, saida);
    }
    return saida;
}

/** Ids da pasta e de todas as subpastas dela. */
export function idsDaPasta(pasta) {
    const ids = new Set();
    const visitar = (p) => {
        ids.add(p.id);
        (p.subpastas ?? []).forEach(visitar);
    };
    visitar(pasta);
    return ids;
}

/** Baixa pelo link assinado (5 min). O link já vem com download=<nome>, então o navegador baixa em vez de abrir. */
async function baixarDocumento(api, doc) {
    const r = await documentosApi.link(api, doc.id);
    const a = document.createElement("a");
    a.href = r.url;
    a.download = r.nome ?? doc.nome;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
}

/** Formulário curto de uma ação (renomear, mover, nova pasta), aberto acima da lista. */
export function PainelAcao({ titulo, children, erro, ocupado, rotuloSalvar = "Salvar", aoSalvar, aoCancelar }) {
    return (<form className="cartao docs-acao" onSubmit={(e) => { e.preventDefault(); aoSalvar(); }}>
      <p className="ficha-subtitulo">{titulo}</p>
      <MensagemErro erro={erro}/>
      <div className="docs-acao-linha">
        {children}
        <button type="submit" className="botao-principal" disabled={ocupado}>{ocupado ? "Salvando…" : rotuloSalvar}</button>
        <button type="button" className="botao-secundario" onClick={aoCancelar}>Cancelar</button>
      </div>
    </form>);
}

/** Ids do caminho da raiz até a pasta (inclusive), pelo pai_id. */
function caminhoAte(porId, id) {
    const ids = [];
    let p = porId.get(id);
    while (p) {
        ids.unshift(p.id);
        p = p.pai_id ? porId.get(p.pai_id) : null;
    }
    return ids;
}

/**
 * Navegador de documentos, no jeito de um explorador de arquivos: uma tabela só, com as pastas
 * e os arquivos da pasta aberta. Clicar numa pasta abre ela na mesma tabela; o caminho no topo volta.
 * Na raiz só há pastas (todo documento mora numa pasta).
 * @param carregar () => Promise da árvore ({ empresa, pastas, permissoes })
 * @param chave muda quando a empresa muda (recarrega)
 * @param cliente true na área do cliente final (textos e confirmações)
 */
export function NavegadorDocumentos({ carregar, chave, cliente = false }) {
    const { api, fuso } = useSuporte();
    const carga = useCarregar(carregar, [chave]);
    const [aberta, setAberta] = useState(null); // id da pasta aberta; null = raiz
    const [vista, setVista] = useState("pastas");
    const [acao, setAcao] = useState(null); // { tipo, alvo, valor }
    const [erro, setErro] = useState(null);
    const [erroAcao, setErroAcao] = useState(null);
    const [ok, setOk] = useState(null);
    const [ocupado, setOcupado] = useState(false);
    const [enviando, setEnviando] = useState(false);
    const [arrastando, setArrastando] = useState(false);
    const entrada = useRef(null);

    const arvore = carga.dados;
    if (!arvore)
        return carga.carregando ? <Carregando /> : <MensagemErro erro={carga.erro} aoTentar={carga.recarregar}/>;

    const perm = arvore.permissoes ?? {};
    const empresaId = arvore.empresa?.id;
    const lista = achatarArvore(arvore.pastas);
    const porId = new Map(lista.map((x) => [x.pasta.id, x.pasta]));
    // Se a pasta aberta sumiu (lixeira, outra pessoa apagou), volta para a raiz.
    const pasta = (aberta && porId.get(aberta)) || null;
    const trilha = pasta ? caminhoAte(porId, pasta.id).map((id) => porId.get(id)) : [];
    const subpastas = pasta ? (pasta.subpastas ?? []) : (arvore.pastas ?? []);
    const documentos = pasta ? (pasta.documentos ?? []) : [];
    const podeMexer = (p) => perm.criar_pasta && p && !p.do_modelo;

    function limpar() {
        setErro(null);
        setErroAcao(null);
        setOk(null);
    }
    function abrirAcao(a) {
        limpar();
        setAcao(a);
    }
    function abrir(id) {
        setAberta(id);
        setAcao(null);
        setErroAcao(null);
    }

    /** Roda uma ação; erro vai para o painel da ação aberta (ou para o topo). */
    async function rodar(fn, mensagem, { fecharAcao = true } = {}) {
        setOcupado(true);
        setErro(null);
        setErroAcao(null);
        setOk(null);
        try {
            const r = await fn();
            const texto = typeof mensagem === "function" ? mensagem(r) : mensagem;
            setOk(texto);
            if (fecharAcao)
                setAcao(null);
            carga.recarregar();
            return r;
        }
        catch (e) {
            (acao ? setErroAcao : setErro)(e);
            return undefined;
        }
        finally {
            setOcupado(false);
        }
    }

    async function enviar(arquivos) {
        const todos = Array.from(arquivos ?? []);
        if (!todos.length || !pasta)
            return;
        limpar();
        setEnviando(true);
        let enviados = 0;
        try {
            for (let i = 0; i < todos.length; i += MAX_POR_ENVIO) {
                const form = new FormData();
                todos.slice(i, i + MAX_POR_ENVIO).forEach((a) => form.append("arquivo", a));
                const r = await documentosApi.enviar(api, pasta.id, form);
                enviados += r?.dados?.length ?? 0;
            }
            setOk(`${plural(enviados, "arquivo enviado", "arquivos enviados")} para ${pasta.nome}.`);
        }
        catch (e) {
            setErro(e);
            if (enviados)
                setOk(`${plural(enviados, "arquivo enviado", "arquivos enviados")} antes do erro.`);
        }
        finally {
            setEnviando(false);
            if (entrada.current)
                entrada.current.value = "";
            carga.recarregar();
        }
    }

    async function baixar(doc) {
        limpar();
        try {
            await baixarDocumento(api, doc);
        }
        catch (e) {
            setErro(e);
        }
    }

    function documentoParaLixeira(doc) {
        const aviso = cliente
            ? `Mandar "${doc.nome}" para a lixeira? Ele some da pasta e só a equipe consegue restaurar.`
            : `Mandar "${doc.nome}" para a lixeira? Dá para restaurar pela aba Lixeira.`;
        if (!window.confirm(aviso))
            return;
        rodar(() => documentosApi.documentoParaLixeira(api, doc.id), `"${doc.nome}" foi para a lixeira.`);
    }

    function pastaParaLixeira(p) {
        if (!window.confirm(`Mandar a pasta "${p.nome}" para a lixeira? ${plural(p.arquivos, "arquivo", "arquivos")} e as subpastas vão junto. Dá para restaurar pela aba Lixeira.`))
            return;
        rodar(() => documentosApi.pastaParaLixeira(api, p.id), (r) => `Pasta "${p.nome}" foi para a lixeira com ${plural(r?.documentos ?? 0, "arquivo", "arquivos")}.`)
            .then((r) => r && p.id === pasta?.id && setAberta(p.pai_id ?? null));
    }

    function salvarAcao() {
        const a = acao;
        const valor = (a.valor ?? "").trim();
        if (a.tipo === "renomear-doc")
            return rodar(() => documentosApi.alterarDocumento(api, a.alvo.id, { nome: valor }), "Documento renomeado.");
        if (a.tipo === "mover-doc") {
            const destino = lista.find((x) => x.pasta.id === a.valor);
            return rodar(() => documentosApi.alterarDocumento(api, a.alvo.id, { pasta_id: a.valor }), `Documento movido para ${destino?.pasta.nome ?? "a pasta escolhida"}.`);
        }
        if (a.tipo === "renomear-pasta")
            return rodar(() => documentosApi.alterarPasta(api, a.alvo.id, { nome: valor }), "Pasta renomeada.");
        if (a.tipo === "mover-pasta")
            return rodar(() => documentosApi.alterarPasta(api, a.alvo.id, { pai_id: a.valor || null }), "Pasta movida.");
        if (a.tipo === "nova-pasta")
            return rodar(() => documentosApi.criarPasta(api, empresaId, { nome: valor, ...(a.alvo ? { pai_id: a.alvo.id } : {}) }), `Pasta "${valor}" criada.`);
        return undefined;
    }

    const mudaValor = (e) => setAcao({ ...acao, valor: e.target.value });

    function renderAcao() {
        if (!acao)
            return null;
        const comum = { erro: erroAcao, ocupado, aoSalvar: salvarAcao, aoCancelar: () => { setAcao(null); setErroAcao(null); } };
        if (acao.tipo === "renomear-doc" || acao.tipo === "renomear-pasta" || acao.tipo === "nova-pasta") {
            const titulo = acao.tipo === "nova-pasta"
                ? (acao.alvo ? `Nova pasta em ${acao.alvo.nome}` : "Nova pasta")
                : `Renomear ${acao.tipo === "renomear-doc" ? "documento" : "pasta"}`;
            return (<PainelAcao titulo={titulo} rotuloSalvar={acao.tipo === "nova-pasta" ? "Criar pasta" : "Salvar"} {...comum}>
                <label className="campo docs-acao-campo">
                  <span className="rotulo-oculto">Nome</span>
                  <input value={acao.valor ?? ""} onChange={mudaValor} maxLength={acao.tipo === "renomear-doc" ? 255 : 120} required autoFocus placeholder="Nome"/>
                </label>
              </PainelAcao>);
        }
        if (acao.tipo === "mover-doc") {
            const opcoes = lista.filter((x) => x.pasta.id !== acao.alvo.pasta_id);
            return (<PainelAcao titulo={`Mover "${acao.alvo.nome}"`} rotuloSalvar="Mover" {...comum}>
                <label className="campo docs-acao-campo">
                  <span className="rotulo-oculto">Pasta de destino</span>
                  <select value={acao.valor ?? ""} onChange={mudaValor} required>
                    <option value="" disabled>Escolha a pasta de destino</option>
                    {opcoes.map((x) => <option key={x.pasta.id} value={x.pasta.id}>{x.caminho.join(" › ")}</option>)}
                  </select>
                </label>
              </PainelAcao>);
        }
        if (acao.tipo === "mover-pasta") {
            const proibidas = idsDaPasta(acao.alvo);
            const opcoes = lista.filter((x) => !proibidas.has(x.pasta.id));
            return (<PainelAcao titulo={`Mover a pasta "${acao.alvo.nome}"`} rotuloSalvar="Mover" {...comum}>
                <label className="campo docs-acao-campo">
                  <span className="rotulo-oculto">Pasta de destino</span>
                  <select value={acao.valor ?? ""} onChange={mudaValor}>
                    <option value="">Na raiz (fora de outras pastas)</option>
                    {opcoes.map((x) => <option key={x.pasta.id} value={x.pasta.id}>{x.caminho.join(" › ")}</option>)}
                  </select>
                </label>
              </PainelAcao>);
        }
        return null;
    }

    const abas = perm.ver_lixeira && empresaId && (<div className="abas" role="tablist" aria-label="Documentos">
        <button type="button" role="tab" aria-selected={vista === "pastas"} onClick={() => { limpar(); setVista("pastas"); carga.recarregar(); }}>Pastas</button>
        <button type="button" role="tab" aria-selected={vista === "lixeira"} onClick={() => { limpar(); setAcao(null); setVista("lixeira"); }}>
          <Icone nome="lixeira" tamanho={16}/> Lixeira
        </button>
      </div>);

    if (vista === "lixeira")
        return (<div className="docs">{abas}<LixeiraDocumentos empresaId={empresaId} aoMudar={carga.recarregar}/></div>);

    const soltar = perm.enviar && pasta ? {
        onDragOver: (e) => { e.preventDefault(); setArrastando(true); },
        onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setArrastando(false); },
        onDrop: (e) => { e.preventDefault(); setArrastando(false); enviar(e.dataTransfer?.files); },
    } : {};

    /** Botões de uma pasta (renomear, mover, lixeira); só pasta extra. */
    const acoesPasta = (p) => podeMexer(p) && (<>
        <button type="button" className="docs-icone" title="Renomear pasta" aria-label={`Renomear a pasta ${p.nome}`} onClick={(e) => { e.stopPropagation(); abrirAcao({ tipo: "renomear-pasta", alvo: p, valor: p.nome }); }}><Icone nome="renomear" tamanho={16}/></button>
        <button type="button" className="docs-icone" title="Mover pasta" aria-label={`Mover a pasta ${p.nome}`} onClick={(e) => { e.stopPropagation(); abrirAcao({ tipo: "mover-pasta", alvo: p, valor: p.pai_id ?? "" }); }}><Icone nome="mover" tamanho={16}/></button>
        <button type="button" className="docs-icone perigo" title="Mandar pasta para a lixeira" aria-label={`Mandar a pasta ${p.nome} para a lixeira`} onClick={(e) => { e.stopPropagation(); pastaParaLixeira(p); }}><Icone nome="lixeira" tamanho={16}/></button>
      </>);

    const vazia = subpastas.length === 0 && documentos.length === 0;
    const pai = trilha.length > 1 ? trilha[trilha.length - 2] : null;
    const resumo = [
        subpastas.length ? plural(subpastas.length, "pasta", "pastas") : null,
        pasta ? plural(documentos.length, "arquivo", "arquivos") : null,
        pasta?.ultimo_envio_em ? `último envio em ${dataCurta(pasta.ultimo_envio_em, fuso)}` : null,
        pasta && !cliente ? (pasta.do_modelo ? "pasta do modelo" : "pasta extra") : null,
    ].filter(Boolean).join(" · ");

    return (<div className="docs">
      {abas}
      <MensagemErro erro={erro}/>
      <Aviso tipo="sucesso" texto={ok}/>

      <section className={`docs-explorador ${arrastando ? "arrastando" : ""}`} aria-label={pasta ? `Conteúdo de ${pasta.nome}` : "Pastas"} {...soltar}>
        <div className="docs-barra">
          <div className="docs-barra-caminho">
            {pasta && (<button type="button" className="docs-icone" title={`Voltar para ${pai?.nome ?? "Documentos"}`} aria-label={`Voltar para ${pai?.nome ?? "Documentos"}`} onClick={() => abrir(pasta.pai_id ?? null)}>
                <Icone nome="voltar" tamanho={18}/>
              </button>)}
            <nav className="docs-trilha" aria-label="Caminho">
              <ol>
                <li>
                  {pasta
                      ? <button type="button" className="docs-trilha-link" onClick={() => abrir(null)}>Documentos</button>
                      : <span aria-current="page">Documentos</span>}
                </li>
                {trilha.map((p, i) => (<li key={p.id}>
                    <Icone nome="direita" tamanho={14}/>
                    {i < trilha.length - 1
                        ? <button type="button" className="docs-trilha-link" onClick={() => abrir(p.id)}>{p.nome}</button>
                        : <span aria-current="page">{p.nome}</span>}
                  </li>))}
              </ol>
            </nav>
          </div>
          <div className="docs-barra-acoes">
            {pasta && acoesPasta(pasta)}
            {perm.criar_pasta && <button type="button" className="docs-botao" onClick={() => abrirAcao({ tipo: "nova-pasta", alvo: pasta, valor: "" })}><Icone nome="novaPasta" tamanho={16}/> Nova pasta</button>}
            {perm.enviar && pasta && (<>
                <input ref={entrada} type="file" multiple hidden onChange={(e) => enviar(e.target.files)}/>
                <button type="button" className="botao-principal" disabled={enviando} onClick={() => entrada.current?.click()}>
                  <Icone nome="subir" tamanho={16}/> {enviando ? "Enviando…" : "Enviar arquivos"}
                </button>
              </>)}
          </div>
        </div>

        {acao && <div className="docs-barra-acao">{renderAcao()}</div>}

        {vazia ? (<div className="docs-vazio">
            <Icone nome={pasta ? "pastaAberta" : "documentos"} tamanho={28}/>
            <p>{pasta
                ? (perm.enviar ? "Esta pasta está vazia. Arraste arquivos para cá ou use Enviar arquivos." : "Esta pasta está vazia.")
                : (cliente ? "Ainda não há pastas para a sua empresa." : "Esta empresa ainda não tem pastas. O Operador monta o modelo de pastas em Administração › Documentos › Modelo de pastas.")}</p>
          </div>) : (<div className="docs-tabela-rolagem">
            <table className="tabela docs-tabela">
              <thead><tr>
                <th>Nome</th>
                <th className="docs-col-data">Modificado em</th>
                <th className="docs-col-larga docs-col-autor">Enviado por</th>
                <th className="docs-col-larga docs-col-tamanho">Tamanho</th>
                <th className="docs-col-acoes"><span className="rotulo-oculto">Ações</span></th>
              </tr></thead>
              <tbody>
                {subpastas.map((p) => (<tr key={p.id} className="docs-linha-pasta" onClick={() => abrir(p.id)}>
                    <td>
                      <button type="button" className="docs-item" onClick={(e) => { e.stopPropagation(); abrir(p.id); }} title="Abrir pasta">
                        <Icone nome="pasta" tamanho={20}/> <span>{p.nome}</span>
                      </button>
                      <small className="docs-meta-movel">{plural(p.arquivos, "arquivo", "arquivos")}{p.ultimo_envio_em ? ` · ${dataCurta(p.ultimo_envio_em, fuso)}` : ""}</small>
                    </td>
                    <td className="docs-col-data">{p.ultimo_envio_em ? dataCurta(p.ultimo_envio_em, fuso) : "—"}</td>
                    <td className="docs-col-larga docs-col-autor">—</td>
                    <td className="docs-col-larga docs-col-tamanho">{plural(p.arquivos, "arquivo", "arquivos")}</td>
                    <td className="docs-col-acoes"><div className="docs-acoes-linha">{acoesPasta(p)}</div></td>
                  </tr>))}
                {documentos.map((d) => (<tr key={d.id} className="docs-linha-arquivo">
                    <td>
                      <button type="button" className="docs-item" onClick={() => baixar(d)} title="Baixar">
                        <Icone nome="arquivo" tamanho={20}/> <span>{d.nome}</span>
                      </button>
                      <small className="docs-meta-movel">{dataCurta(d.criado_em, fuso)} · {tamanho(d.tamanho_bytes)}</small>
                    </td>
                    <td className="docs-col-data">{dataCurta(d.criado_em, fuso)}</td>
                    <td className="docs-col-larga docs-col-autor" title={d.enviado_por?.nome ?? undefined}>{d.enviado_por?.nome ?? "—"}</td>
                    <td className="docs-col-larga docs-col-tamanho">{tamanho(d.tamanho_bytes)}</td>
                    <td className="docs-col-acoes">
                      <div className="docs-acoes-linha">
                        <button type="button" className="docs-icone" title="Baixar" aria-label={`Baixar ${d.nome}`} onClick={() => baixar(d)}><Icone nome="baixar" tamanho={16}/></button>
                        {perm.organizar && (<>
                            <button type="button" className="docs-icone" title="Renomear" aria-label={`Renomear ${d.nome}`} onClick={() => abrirAcao({ tipo: "renomear-doc", alvo: d, valor: d.nome })}><Icone nome="renomear" tamanho={16}/></button>
                            {lista.length > 1 && <button type="button" className="docs-icone" title="Mover" aria-label={`Mover ${d.nome}`} onClick={() => abrirAcao({ tipo: "mover-doc", alvo: d, valor: "" })}><Icone nome="mover" tamanho={16}/></button>}
                            <button type="button" className="docs-icone perigo" title="Mandar para a lixeira" aria-label={`Mandar ${d.nome} para a lixeira`} onClick={() => documentoParaLixeira(d)}><Icone nome="lixeira" tamanho={16}/></button>
                          </>)}
                      </div>
                    </td>
                  </tr>))}
              </tbody>
            </table>
          </div>)}

        {resumo && <p className="docs-rodape">{resumo}</p>}

        {perm.enviar && pasta && arrastando && (<div className="docs-soltar" aria-hidden="true">
            <Icone nome="subir" tamanho={22}/>
            <span>Solte para enviar para {pasta.nome}</span>
          </div>)}
      </section>
    </div>);
}

/** Aba Lixeira (equipe): pastas e documentos na lixeira, restaurar e apagar de vez (só o Operador). */
function LixeiraDocumentos({ empresaId, aoMudar }) {
    const { api, fuso } = useSuporte();
    const carga = useCarregar(() => documentosApi.lixeira(api, empresaId), [empresaId]);
    const [erro, setErro] = useState(null);
    const [ok, setOk] = useState(null);
    const [ocupado, setOcupado] = useState(null);

    async function rodar(id, fn, mensagem) {
        setOcupado(id);
        setErro(null);
        setOk(null);
        try {
            const r = await fn();
            setOk(typeof mensagem === "function" ? mensagem(r) : mensagem);
            carga.recarregar();
            aoMudar?.();
        }
        catch (e) {
            setErro(e);
        }
        finally {
            setOcupado(null);
        }
    }
    async function baixar(d) {
        setErro(null);
        try {
            await baixarDocumento(api, d);
        }
        catch (e) {
            setErro(e);
        }
    }

    const dados = carga.dados;
    if (!dados)
        return carga.carregando ? <Carregando /> : <MensagemErro erro={carga.erro} aoTentar={carga.recarregar}/>;
    const perm = dados.permissoes ?? {};
    // Pastas que entraram sozinhas na lixeira; as de dentro voltam junto com elas.
    const pastas = dados.pastas.filter((p) => !p.pai_na_lixeira);
    const documentos = dados.documentos;
    const vazia = !dados.pastas.length && !documentos.length;

    return (<div className="docs-lixeira">
      <p className="discreto">O que vai para a lixeira pode ser restaurado. {perm.apagar_de_vez ? "Apagar de vez tira o arquivo do sistema e não dá para desfazer." : "Só o Operador apaga de vez."}</p>
      <MensagemErro erro={erro}/>
      <Aviso tipo="sucesso" texto={ok}/>
      {vazia && (<div className="estado-vazio">
          <Icone nome="lixeira" tamanho={28}/>
          <p>A lixeira está vazia.</p>
        </div>)}

      {pastas.length > 0 && (<section className="cartao">
          <h3>Pastas</h3>
          <ul className="docs-lixeira-lista">
            {pastas.map((p) => (<li key={p.id}>
                <Icone nome="pasta" tamanho={16}/>
                <div className="docs-lixeira-texto">
                  <strong>{p.nome}</strong>
                  <small className="discreto">{plural(p.arquivos, "arquivo", "arquivos")} · na lixeira desde {dataCurta(p.lixeira_em, fuso)}</small>
                </div>
                <div className="docs-acoes-linha">
                  {perm.restaurar && <button type="button" className="botao-secundario" disabled={ocupado === p.id} onClick={() => rodar(p.id, () => documentosApi.restaurarPasta(api, p.id), (r) => `Pasta "${p.nome}" restaurada com ${plural(r?.documentos ?? 0, "arquivo", "arquivos")}.`)}>
                      <Icone nome="restaurar" tamanho={16}/> Restaurar
                    </button>}
                  {perm.apagar_de_vez && <button type="button" className="botao-link perigo" disabled={ocupado === p.id} onClick={() => window.confirm(`Apagar de vez a pasta "${p.nome}", as subpastas e ${plural(p.arquivos, "arquivo", "arquivos")}? Não dá para desfazer.`) && rodar(p.id, () => documentosApi.apagarPasta(api, p.id), `Pasta "${p.nome}" apagada de vez.`)}>
                      Apagar de vez
                    </button>}
                </div>
              </li>))}
          </ul>
        </section>)}

      {documentos.length > 0 && (<section className="cartao">
          <h3>Documentos</h3>
          <ul className="docs-lixeira-lista">
            {documentos.map((d) => (<li key={d.id}>
                <Icone nome="arquivo" tamanho={16}/>
                <div className="docs-lixeira-texto">
                  <button type="button" className="docs-arquivo" onClick={() => baixar(d)} title="Baixar"><span>{d.nome}</span></button>
                  <small className="discreto">
                    {d.pasta_nome}{d.pasta_na_lixeira ? " (pasta também na lixeira; volta junto ao restaurar)" : ""} · {tamanho(d.tamanho_bytes)}
                    {" · "}{d.lixeira_por?.nome ? `${d.lixeira_por.nome} mandou em ` : "na lixeira desde "}{dataCurta(d.lixeira_em, fuso)}
                  </small>
                </div>
                <div className="docs-acoes-linha">
                  {perm.restaurar && <button type="button" className="botao-secundario" disabled={ocupado === d.id} onClick={() => rodar(d.id, () => documentosApi.restaurarDocumento(api, d.id), `"${d.nome}" restaurado.`)}>
                      <Icone nome="restaurar" tamanho={16}/> Restaurar
                    </button>}
                  {perm.apagar_de_vez && <button type="button" className="botao-link perigo" disabled={ocupado === d.id} onClick={() => window.confirm(`Apagar "${d.nome}" de vez? O arquivo sai do sistema e não dá para desfazer.`) && rodar(d.id, () => documentosApi.apagarDocumento(api, d.id), `"${d.nome}" apagado de vez.`)}>
                      Apagar de vez
                    </button>}
                </div>
              </li>))}
          </ul>
        </section>)}
    </div>);
}
