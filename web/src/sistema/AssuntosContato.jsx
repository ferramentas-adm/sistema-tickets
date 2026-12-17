// Administração › Assuntos de contato: a lista que o cliente vê ao abrir um contato.
// A ordem é a prioridade (o 1º vem antes na ordenação "Prioridade" da tela Contatos) e "Pede briefing" obriga
// o cliente a explicar o que precisa antes do chat. O assunto não muda quem atende.
// Reordenar: arrastar pela alça (mouse ou toque; Esc cancela) ou usar os botões Subir e Descer (teclado).
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Aviso, Carregando, MensagemErro } from "../componentes/comuns";
import { PainelAcao } from "../componentes/documentos";
import { useCarregar } from "../contexto";
import { EtiquetaPrioridade } from "./ContatoConversa";
import { AVISO_EXEMPLO, useApiContatos } from "./contatosExemplo";
import { Icone } from "./icones";

const PRIORIDADES = [["urgente", "Urgente"], ["alta", "Alta"], ["normal", "Normal"], ["baixa", "Baixa"]];
const NOVO = { nome: "", prioridade: "normal", pede_briefing: false };

function Chave({ ligada, mudar, disabled, rotulo }) {
    return (<label className="chave">
      <input type="checkbox" role="switch" checked={ligada} disabled={disabled} aria-label={rotulo} onChange={(e) => mudar(e.target.checked)}/>
      <span className="chave-trilho" aria-hidden="true"/> <span>Pede briefing</span>
    </label>);
}

export function AssuntosContato() {
    const { api, exemplo } = useApiContatos();
    const carga = useCarregar(() => api.get("/contatos/assuntos?incluir_inativos=true"), [api]);
    const [ordemLocal, setOrdemLocal] = useState(null); // ids durante o arrasto e até a lista nova chegar
    const [arrastado, setArrastado] = useState(null);
    const [form, setForm] = useState(null);
    const [erro, setErro] = useState(null);
    const [erroForm, setErroForm] = useState(null);
    const [ocupado, setOcupado] = useState(false);
    const [ok, setOk] = useState(null);
    const [falado, setFalado] = useState("");
    const lista = useRef(null);
    const focar = useRef(null);
    // Mover a linha tira o foco do botão: devolve para o mesmo botão (ou para o outro, se chegou à ponta).
    useLayoutEffect(() => {
        if (!focar.current)
            return;
        const { id, sentido } = focar.current;
        focar.current = null;
        const linha = [...lista.current.children].find((x) => x.dataset.id === id);
        (linha?.querySelector(`[data-sentido="${sentido}"]:not(:disabled)`) ?? linha?.querySelector("[data-sentido]:not(:disabled)"))?.focus();
    });

    useEffect(() => setOrdemLocal(null), [carga.dados]);

    const todos = carga.dados?.dados ?? [];
    const porId = new Map(todos.map((a) => [a.id, a]));
    const ativos = ordemLocal ? ordemLocal.map((id) => porId.get(id)) : todos.filter((a) => a.ativo);
    const inativos = todos.filter((a) => !a.ativo);

    async function rodar(fn, mensagem, aoFalhar = setErro) {
        setOcupado(true);
        setErro(null);
        setErroForm(null);
        setOk(null);
        try {
            await fn();
            setOk(mensagem);
            carga.recarregar();
            return true;
        }
        catch (e) {
            aoFalhar(e);
            return false;
        }
        finally {
            setOcupado(false);
        }
    }

    async function salvarOrdem(ids, movido) {
        if (ids.every((id, i) => todos.filter((a) => a.ativo)[i]?.id === id)) {
            setOrdemLocal(null);
            return;
        }
        setOrdemLocal(ids);
        setFalado(`${porId.get(movido).nome}: posição ${ids.indexOf(movido) + 1} de ${ids.length}.`);
        setErro(null);
        setOk(null);
        try {
            await api.put("/contatos/assuntos/ordem", { ids });
            carga.recarregar();
        }
        catch (e) {
            setErro(e);
            setOrdemLocal(null);
        }
    }
    function mover(i, sentido) {
        const ids = ativos.map((a) => a.id), [id] = ids.splice(i, 1);
        ids.splice(i + sentido, 0, id);
        focar.current = { id, sentido };
        salvarOrdem(ids, id);
    }
    // Arrasto: os ouvintes ficam na janela porque a linha troca de lugar debaixo do ponteiro.
    useEffect(() => {
        if (!arrastado)
            return undefined;
        const ids = ativos.map((a) => a.id);
        const passar = (e) => {
            const para = [...lista.current.children].findIndex((li) => { const r = li.getBoundingClientRect(); return e.clientY >= r.top && e.clientY < r.bottom; });
            if (para >= 0 && ids[para] !== arrastado)
                setOrdemLocal(ids.filter((id) => id !== arrastado).toSpliced(para, 0, arrastado));
        };
        const soltar = () => { setArrastado(null); salvarOrdem(ids, arrastado); };
        const desistir = (e) => { if (e.type === "pointercancel" || e.key === "Escape") { setArrastado(null); setOrdemLocal(null); } };
        const ouvintes = { pointermove: passar, pointerup: soltar, pointercancel: desistir, keydown: desistir };
        Object.entries(ouvintes).forEach(([t, f]) => window.addEventListener(t, f));
        return () => Object.entries(ouvintes).forEach(([t, f]) => window.removeEventListener(t, f));
    });

    const abrirForm = (f) => { setErroForm(null); setOk(null); setForm(f); };
    async function salvar() {
        const { id, ...corpo } = form;
        if (await rodar(() => (id ? api.patch(`/contatos/assuntos/${id}`, corpo) : api.post("/contatos/assuntos", corpo)),
            id ? `Assunto "${corpo.nome.trim()}" salvo.` : `Assunto "${corpo.nome.trim()}" criado no fim da lista.`, setErroForm))
            setForm(null);
    }
    const alterar = (a, corpo, mensagem) => rodar(() => api.patch(`/contatos/assuntos/${a.id}`, corpo), mensagem);
    const editar = (a) => abrirForm({ id: a.id, nome: a.nome, prioridade: a.prioridade, pede_briefing: a.pede_briefing });
    const painel = form && (<PainelAcao titulo={form.id ? `Editar "${porId.get(form.id)?.nome}"` : "Novo assunto"} rotuloSalvar={form.id ? "Salvar" : "Criar assunto"}
        erro={erroForm} ocupado={ocupado} aoSalvar={salvar} aoCancelar={() => setForm(null)}>
        <label className="campo docs-acao-campo"><span>Nome</span>
          <input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} minLength={3} maxLength={60} required autoFocus/>
        </label>
        <label className="campo"><span>Etiqueta de prioridade</span>
          <select value={form.prioridade} onChange={(e) => setForm({ ...form, prioridade: e.target.value })}>
            {PRIORIDADES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </label>
        <Chave ligada={form.pede_briefing} mudar={(v) => setForm({ ...form, pede_briefing: v })}/>
      </PainelAcao>);

    return (<div className="assuntos-contato">
      <div className="secao-topo"><div>
          <h2>Assuntos de contato</h2>
          <p className="discreto">O cliente escolhe um destes assuntos ao abrir um contato. A ordem é a prioridade: o primeiro aparece antes na lista da equipe. Com "Pede briefing", o cliente explica o que precisa antes do chat.</p>
        </div>
        <button type="button" className="botao-principal" onClick={() => abrirForm(NOVO)}><Icone nome="mais"/> Novo assunto</button>
      </div>
      {exemplo && <p className="contatos-exemplo">{AVISO_EXEMPLO}</p>}
      <MensagemErro erro={erro ?? carga.erro} aoTentar={carga.erro ? carga.recarregar : undefined}/>
      <Aviso tipo="sucesso" texto={ok}/>
      {!carga.dados && carga.carregando && <Carregando />}
      {form && !form.id && painel}
      {carga.dados && (<ol ref={lista} className="lista-assuntos" aria-label="Assuntos ativos, do mais ao menos prioritário">
          {ativos.map((a, i) => (<li key={a.id} data-id={a.id} className={a.id === arrastado ? "arrastando" : undefined}>
              {form?.id === a.id ? painel : (<>
                  <span className="assunto-alca" title="Arraste para mudar a ordem" aria-hidden="true" onPointerDown={(e) => { if (!ocupado && e.button === 0) { e.preventDefault(); setArrastado(a.id); } }}><GripVertical size={18} strokeWidth={1.5}/></span>
                  <span className="assunto-posicao" aria-hidden="true">{i + 1}</span>
                  <span className="assunto-nome">{a.nome}</span>
                  <EtiquetaPrioridade p={a.prioridade}/>
                  <Chave ligada={a.pede_briefing} disabled={ocupado} rotulo={`Pede briefing em ${a.nome}`}
                    mudar={(v) => alterar(a, { pede_briefing: v }, v ? `"${a.nome}" agora pede briefing.` : `"${a.nome}" não pede mais briefing.`)}/>
                  <span className="assunto-acoes">
                    <button type="button" className="botao-icone" data-sentido={-1} disabled={i === 0 || ocupado} aria-label={`Subir ${a.nome}`} title="Subir" onClick={() => mover(i, -1)}><ArrowUp size={16} strokeWidth={1.5} aria-hidden="true"/></button>
                    <button type="button" className="botao-icone" data-sentido={1} disabled={i === ativos.length - 1 || ocupado} aria-label={`Descer ${a.nome}`} title="Descer" onClick={() => mover(i, 1)}><ArrowDown size={16} strokeWidth={1.5} aria-hidden="true"/></button>
                    <button type="button" className="botao-icone" disabled={ocupado} aria-label={`Editar ${a.nome}`} title="Editar" onClick={() => editar(a)}><Icone nome="renomear" tamanho={16}/></button>
                    <button type="button" className="botao-icone" disabled={ocupado} aria-label={`Desativar ${a.nome}`} title="Desativar" onClick={() => alterar(a, { ativo: false }, `"${a.nome}" foi desativado. Os contatos que já usam este assunto continuam iguais.`)}><Icone nome="arquivar" tamanho={16}/></button>
                  </span>
                </>)}
            </li>))}
        </ol>)}
      <p className="rotulo-oculto" aria-live="polite">{falado}</p>
      {inativos.length > 0 && (<section className="assuntos-inativos" aria-labelledby="assuntos-inativos-titulo">
          <h3 id="assuntos-inativos-titulo">Desativados</h3>
          <p className="discreto">Não aparecem para contatos novos.</p>
          <ul className="lista-assuntos">
            {inativos.map((a) => (<li key={a.id}>
                <span className="assunto-nome">{a.nome}</span>
                <button type="button" className="botao-link" disabled={ocupado} onClick={() => alterar(a, { ativo: true }, `"${a.nome}" voltou para o fim da lista.`)}>Reativar</button>
              </li>))}
          </ul>
        </section>)}
    </div>);
}
