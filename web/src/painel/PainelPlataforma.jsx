// Painel da plataforma (decisão 0018, cadastro interno): o Gestor do produto, do Grupo Silva,
// cadastra as empresas assinantes e convida o Operador de cada uma (papel "Dono" no código e na API).
// Não há cadastro público. A sessão do painel (sessao.plataforma) só abre /plataforma/* e
// /cnpj/consultar; ela se renova por POST /plataforma/renovar, como a sessão normal por /auth/renovar.
// "Nova empresa": CNPJ primeiro, com os dados da Receita preenchidos sozinhos, e o nome de usuário.
// Clicar na empresa (ou em "Ver dados") abre a ficha (GET /plataforma/contas/:id) num painel lateral.
// Visual: design system do ClivDesk (clivdesk.css), com as classes das telas internas.
import { Building2, Check, Copy, LogOut, Plus, RefreshCw, Send, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiTickets, cnpjApi, plataformaApi } from "../api/cliente";
import { DadosReceita, EtiquetaSituacao, formatarCnpj, IdentidadeEmpresa, NomeEmpresa, propsInputCnpj, useCampoCnpj } from "../componentes/cnpj";
import { Aviso, Carregando, MensagemErro } from "../componentes/comuns";
import { Logo } from "../componentes/marca";
import { CampoFicha, CampoNomeUsuario, ConsultaInterna, MSG_NOME_FORA } from "../sistema/FichaEmpresa";
import { dataHora } from "../util/formato";
import "../estilos.css";
import "../sistema/sistema.css";
import "../clivdesk.css";

const FUSO = "America/Sao_Paulo";

/** Carrega um recurso da API do painel (sem o ProvedorSuporte, que exige uma conta). */
function useDados(carregar, deps) {
    const [estado, setEstado] = useState({ dados: null, erro: null, carregando: true });
    const [versao, setVersao] = useState(0);
    useEffect(() => {
        let ativo = true;
        setEstado((e) => ({ ...e, carregando: true }));
        carregar().then((dados) => ativo && setEstado({ dados, erro: null, carregando: false }), (erro) => ativo && setEstado((e) => ({ ...e, erro, carregando: false })));
        return () => { ativo = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [...deps, versao]);
    return { ...estado, recarregar: () => setVersao((v) => v + 1) };
}

/**
 * @param apiUrl       URL da API (…/api/v1)
 * @param sessao       { token_sessao, expira_em, plataforma: true }
 * @param aoSessaoNova recebe a sessão renovada (para a página guardar)
 * @param aoSair       sai do painel ("sair" ou "expirou")
 */
export function PainelPlataforma({ apiUrl, sessao, aoSessaoNova, aoSair }) {
    const cb = useRef({});
    cb.current = { aoSessaoNova, aoSair };
    // A sessão inicial é lida uma vez: renovar não recria a API.
    const api = useMemo(() => new ApiTickets(apiUrl ?? "", null, {
        sessao, caminhoRenovar: "/plataforma/renovar",
        aoSessaoNova: (s) => cb.current.aoSessaoNova?.(s), aoExpirar: () => cb.current.aoSair?.("expirou"),
    }), [apiUrl]); // eslint-disable-line react-hooks/exhaustive-deps
    const quem = useDados(() => plataformaApi.sessao(api), [api]);
    const contas = useDados(() => plataformaApi.contas(api), [api]);
    const [nova, setNova] = useState(false);
    const [resultado, setResultado] = useState(null);
    const [aberta, setAberta] = useState(null);
    // Resposta "gestor" (atual) ou "operador" (formato anterior da mesma rota).
    const gestor = quem.dados?.gestor ?? quem.dados?.operador ?? null;

    return (<div className="suporte painel-plataforma">
      <nav className="barra-topo" aria-label="Painel da plataforma">
        <span className="marca"><Logo/><span className="marca-conta"><span>Painel da plataforma</span></span></span>
        <span className="espaco"/>
        {gestor && <span className="painel-plataforma-quem"><strong>{gestor.nome}</strong><small className="discreto">Gestor do produto · {gestor.email}</small></span>}
        <button type="button" className="botao-secundario" onClick={() => aoSair("sair")}><LogOut size={16} strokeWidth={1.5} aria-hidden="true"/> Sair</button>
      </nav>
      <main className="pagina">
        <div className="secao-topo">
          <div>
            <h1>Empresas assinantes</h1>
            <p className="discreto">Cadastre a empresa pelo CNPJ e convide o Operador, o responsável pela conta. Ele recebe o link por e-mail, cria a senha e convida a equipe e os clientes. Clique numa empresa para ver os dados dela.</p>
          </div>
          {!nova && <button type="button" className="botao-principal" onClick={() => { setResultado(null); setNova(true); }}><Plus size={16} strokeWidth={1.5} aria-hidden="true"/> Nova empresa</button>}
        </div>
        <MensagemErro erro={quem.erro}/>
        {resultado && <ResultadoConvite resultado={resultado} aoFechar={() => setResultado(null)}/>}
        {nova && <NovaEmpresa api={api} aoCancelar={() => setNova(false)} aoCriar={(r) => {
                setNova(false);
                setResultado({ titulo: `${r.conta.nome} cadastrada.`, email: r.convite?.email, link: r.link, email_enviado: r.email_enviado, aviso: r.aviso });
                contas.recarregar();
            }}/>}
        <ListaContas api={api} contas={contas} aoAbrir={setAberta} aoReenviar={(conta, r) => {
                setResultado({ titulo: `Convite novo para o Operador de ${conta.nome}.`, email: r.convite?.email, link: r.link, email_enviado: r.email_enviado });
                contas.recarregar();
            }}/>
      </main>
      {aberta && <FichaAssinante api={api} id={aberta} aoFechar={() => setAberta(null)} aoMudar={contas.recarregar}/>}
    </div>);
}

/** Link do convite com "Copiar link" e se o e-mail saiu (o link vale 7 dias). */
function ResultadoConvite({ resultado, aoFechar }) {
    const [copiado, setCopiado] = useState(false);
    return (<section className="cartao painel-plataforma-resultado" aria-live="polite">
      <header className="cartao-topo">
        <div>
          <h2>{resultado.titulo}</h2>
          <p className="discreto">{resultado.email_enviado
            ? `Enviamos o convite para ${resultado.email}. O link vale 7 dias.`
            : `O e-mail não foi enviado (envio desligado). Mande o link para ${resultado.email ?? "o Operador"}; ele vale 7 dias.`}</p>
        </div>
        {aoFechar && <button type="button" className="botao-link" onClick={aoFechar}>Fechar</button>}
      </header>
      {resultado.aviso && <Aviso tipo="atencao" texto={resultado.aviso}/>}
      {resultado.link && (<div className="linha-campos">
          <input readOnly value={resultado.link} aria-label="Link do convite" onFocus={(e) => e.target.select()} style={{ flex: 1 }}/>
          <button type="button" className="botao-secundario" onClick={() => navigator.clipboard?.writeText(resultado.link).then(() => setCopiado(true))}>
            {copiado ? <><Check size={16} strokeWidth={1.5} aria-hidden="true"/> Copiado</> : <><Copy size={16} strokeWidth={1.5} aria-hidden="true"/> Copiar link</>}
          </button>
        </div>)}
    </section>);
}

/** Etiqueta do convite do Operador: pendente ou vencido. */
function EtiquetaConvite({ vencido }) {
    return <span className={`etiqueta ${vencido ? "sla-vencido" : "status-aguardando_cliente"}`}>{vencido ? "Convite vencido" : "Convite pendente"}</span>;
}

/** Coluna "Operador": quem aceitou o convite, ou o convite pendente (ou vencido). */
function CelulaOperador({ conta }) {
    if (conta.dono_nome || conta.dono_email)
        return <>{conta.dono_nome && <strong>{conta.dono_nome}</strong>}{conta.dono_email && <><br /><small className="discreto">{conta.dono_email}</small></>}</>;
    if (conta.convite_email)
        return <><EtiquetaConvite vencido={conta.convite_vencido}/><br /><small className="discreto">{conta.convite_email}</small></>;
    return <span className="discreto">Sem Operador</span>;
}

function ListaContas({ api, contas, aoAbrir, aoReenviar }) {
    const [enviando, setEnviando] = useState(null);
    const [erro, setErro] = useState(null);
    async function reenviar(conta) {
        setErro(null);
        setEnviando(conta.id);
        try {
            aoReenviar(conta, await plataformaApi.reenviarConviteDono(api, conta.id));
        }
        catch (e) {
            setErro(e);
        }
        finally {
            setEnviando(null);
        }
    }
    const lista = contas.dados?.dados ?? [];
    return (<section aria-label="Lista de empresas assinantes">
      <MensagemErro erro={erro ?? contas.erro} aoTentar={contas.erro ? contas.recarregar : undefined}/>
      {contas.carregando && !contas.dados && <Carregando texto="Carregando as empresas…"/>}
      {contas.dados && (<div className="tabela-rolagem cartao">
          <table className="tabela">
            <thead><tr><th>Empresa</th><th>CNPJ</th><th>Situação</th><th>Operador</th><th className="num">Equipe</th><th className="num">Clientes</th><th>Criada em</th><th><span className="rotulo-oculto">Ações</span></th></tr></thead>
            <tbody>
              {lista.map((c) => (<tr key={c.id} className={c.ativa === false ? "inativo" : ""}>
                  <td>
                    <button type="button" className="botao-empresa" onClick={() => aoAbrir(c.id)} title="Ver os dados da empresa">
                      <NomeEmpresa nome={c.nome} razaoSocial={c.razao_social} tamanho="lista"/>
                    </button>
                    {c.nicho && <><br /><small className="discreto">{c.nicho}</small></>}
                  </td>
                  <td>{c.cnpj ? <span className="cnpj-numero">{formatarCnpj(c.cnpj)}</span> : <span className="discreto">Sem CNPJ</span>}</td>
                  <td>{c.cnpj ? <EtiquetaSituacao situacaoCadastral={c.situacao_cadastral} situacao={c.situacao}/> : <span className="discreto">—</span>}</td>
                  <td><CelulaOperador conta={c}/></td>
                  <td className="num">{c.equipe ?? 0}</td>
                  <td className="num">{c.clientes ?? 0}</td>
                  <td className="discreto">{c.criado_em ? dataHora(c.criado_em, FUSO) : "—"}</td>
                  <td className="painel-plataforma-acoes">
                    <button type="button" className="botao-link" onClick={() => aoAbrir(c.id)} aria-label={`Ver dados de ${c.nome}`}>
                      <Building2 size={14} strokeWidth={1.5} aria-hidden="true"/> Ver dados
                    </button>
                    {!c.dono_email && !c.dono_nome && (<button type="button" className="botao-link" disabled={enviando === c.id} onClick={() => reenviar(c)}>
                      <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true"/> {enviando === c.id ? "Enviando…" : "Reenviar convite"}
                    </button>)}
                  </td>
                </tr>))}
              {lista.length === 0 && <tr><td colSpan={8} className="discreto">Nenhuma empresa assinante ainda. Cadastre a primeira em "Nova empresa".</td></tr>}
            </tbody>
          </table>
        </div>)}
    </section>);
}

const FOCAVEIS = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

/**
 * Ficha da empresa assinante (GET /plataforma/contas/:id) num painel lateral, só leitura:
 * nome de usuário e razão social, CNPJ e situação, contadores, Operador (ou convite, com
 * "Reenviar convite"), dados da conta, contato do responsável e os dados da Receita.
 * Esc, o botão Fechar ou o clique fora fecham; o foco fica preso no painel e volta para onde estava.
 */
function FichaAssinante({ api, id, aoFechar, aoMudar }) {
    const ficha = useDados(() => plataformaApi.conta(api, id), [api, id]);
    const [resultado, setResultado] = useState(null);
    const [enviando, setEnviando] = useState(false);
    const [erro, setErro] = useState(null);
    const painel = useRef(null);
    const fechar = useRef(null);
    const fecharAgora = useRef(aoFechar);
    fecharAgora.current = aoFechar;

    useEffect(() => {
        const antes = document.activeElement;
        fechar.current?.focus();
        const tecla = (e) => {
            if (e.key === "Escape") {
                e.preventDefault();
                fecharAgora.current();
                return;
            }
            if (e.key !== "Tab" || !painel.current)
                return;
            const itens = [...painel.current.querySelectorAll(FOCAVEIS)];
            if (!itens.length)
                return;
            const primeiro = itens[0], ultimo = itens[itens.length - 1];
            if (e.shiftKey && document.activeElement === primeiro) {
                e.preventDefault();
                ultimo.focus();
            }
            else if (!e.shiftKey && document.activeElement === ultimo) {
                e.preventDefault();
                primeiro.focus();
            }
        };
        document.addEventListener("keydown", tecla);
        return () => {
            document.removeEventListener("keydown", tecla);
            antes?.focus?.();
        };
    }, []);

    async function reenviar() {
        setErro(null);
        setEnviando(true);
        try {
            const r = await plataformaApi.reenviarConviteDono(api, id);
            setResultado({ titulo: "Convite novo enviado.", email: r.convite?.email, link: r.link, email_enviado: r.email_enviado });
            ficha.recarregar();
            aoMudar?.();
        }
        catch (e) {
            setErro(e);
        }
        finally {
            setEnviando(false);
        }
    }

    const f = ficha.dados;
    const contato = f ? [
        ["Nicho", f.nicho || "—"],
        ["Criada em", f.criado_em ? dataHora(f.criado_em, FUSO) : "—"],
        ["Responsável", f.responsavel_nome || "—"],
        ["E-mail do responsável", f.responsavel_email || "—"],
        ["Telefone do responsável", f.responsavel_telefone || "—"],
    ] : [];
    return (<>
      <div className="gaveta-sombra" onClick={aoFechar}/>
      <aside ref={painel} className="gaveta" role="dialog" aria-modal="true" aria-label={f ? `Ficha de ${f.nome}` : "Ficha da empresa"}>
        <header className="gaveta-topo">
          <span className="ficha-subtitulo">Empresa assinante</span>
          <button ref={fechar} type="button" className="botao-icone" aria-label="Fechar a ficha" onClick={aoFechar}><X size={18} strokeWidth={1.5} aria-hidden="true"/></button>
        </header>
        <div className="gaveta-corpo">
          {!f && (ficha.carregando ? <Carregando texto="Carregando a ficha…"/> : <MensagemErro erro={ficha.erro} aoTentar={ficha.recarregar}/>)}
          {f && (<>
            <IdentidadeEmpresa ficha={f} idTitulo="ficha-assinante-titulo">
              {f.ativa === false && <span className="etiqueta status-fechado">Inativa</span>}
            </IdentidadeEmpresa>
            <dl className="ficha-numeros">
              <div><dt>Equipe</dt><dd>{f.equipe ?? 0}</dd></div>
              <div><dt>Clientes</dt><dd>{f.clientes ?? 0}</dd></div>
              <div><dt>Empresas clientes</dt><dd>{f.empresas_clientes ?? 0}</dd></div>
            </dl>
            <MensagemErro erro={erro}/>
            {resultado && <ResultadoConvite resultado={resultado}/>}
            <section className="cartao" aria-labelledby="ficha-assinante-operador">
              <h2 id="ficha-assinante-operador">Operador</h2>
              {f.operador
                ? <p className="ficha-operador"><strong>{f.operador.nome}</strong><small className="discreto">{f.operador.email}</small></p>
                : f.convite
                    ? (<div className="ficha-operador-convite">
                        <p className="ficha-operador">
                          <span><EtiquetaConvite vencido={f.convite.vencido}/></span>
                          <small className="discreto">{f.convite.email}{f.convite.expira_em && ` · ${f.convite.vencido ? "venceu" : "vence"} em ${dataHora(f.convite.expira_em, FUSO)}`}</small>
                        </p>
                        <button type="button" className="botao-secundario" disabled={enviando} onClick={reenviar}>
                          <RefreshCw size={16} strokeWidth={1.5} aria-hidden="true"/> {enviando ? "Enviando…" : "Reenviar convite"}
                        </button>
                      </div>)
                    : (<div className="ficha-operador-convite">
                        <p className="discreto">Sem Operador e sem convite.</p>
                        <button type="button" className="botao-secundario" disabled={enviando} onClick={reenviar}>
                          <Send size={16} strokeWidth={1.5} aria-hidden="true"/> {enviando ? "Enviando…" : "Reenviar convite"}
                        </button>
                      </div>)}
            </section>
            <section className="cartao" aria-labelledby="ficha-assinante-conta">
              <h2 id="ficha-assinante-conta">Dados da conta</h2>
              <dl className="cnpj-dados">
                {contato.map(([rotulo, valor]) => <div key={rotulo}><dt>{rotulo}</dt><dd>{valor}</dd></div>)}
              </dl>
            </section>
            <DadosReceita ficha={f} idTitulo="ficha-assinante-receita"/>
          </>)}
        </div>
      </aside>
    </>);
}

const CAMPOS_FORM = ["cnpj", "nome", "dono_nome", "dono_email", "nicho", "responsavel_nome", "responsavel_email", "responsavel_telefone"];

/**
 * "Nova empresa": CNPJ com os dados da Receita (preenchidos sozinhos, só leitura), o nome de usuário,
 * o Operador (nome e e-mail) e os dados opcionais.
 */
function NovaEmpresa({ api, aoCriar, aoCancelar }) {
    const cnpj = useCampoCnpj((n) => cnpjApi.consultar(api, n));
    const [f, setF] = useState({ nome: "", dono_nome: "", dono_email: "", nicho: "", responsavel_nome: "", responsavel_email: "", responsavel_telefone: "" });
    const [precisaNome, setPrecisaNome] = useState(false);
    const [erros, setErros] = useState({});
    const [erro, setErro] = useState(null);
    const [ocupado, setOcupado] = useState(false);
    // Receita fora do ar (na prévia ou no envio): o nome passa a ser obrigatório.
    const fora = precisaNome || cnpj.estado === "fora";
    const muda = (k) => (e) => setF({ ...f, [k]: e.target.value });

    async function salvar(e) {
        e.preventDefault();
        const locais = {};
        if (!cnpj.normalizado)
            locais.cnpj = cnpj.texto ? "CNPJ inválido. Confira os números." : "Informe o CNPJ da empresa.";
        if (fora && f.nome.trim().length < 2)
            locais.nome = MSG_NOME_FORA;
        if (f.dono_nome.trim().length < 2)
            locais.dono_nome = "Informe o nome do operador.";
        if (!f.dono_email.trim())
            locais.dono_email = "Informe o e-mail do operador.";
        if (Object.keys(locais).length) {
            setErros(locais);
            return;
        }
        setOcupado(true);
        setErro(null);
        setErros({});
        try {
            const corpo = { cnpj: cnpj.normalizado };
            for (const [k, v] of Object.entries(f))
                if (v.trim())
                    corpo[k] = v.trim();
            aoCriar(await plataformaApi.criarConta(api, corpo));
        }
        catch (x) {
            if (x?.codigo === "servico_cnpj")
                setPrecisaNome(true);
            if (x?.campo && CAMPOS_FORM.includes(x.campo))
                setErros({ [x.campo]: x.message });
            else if (x?.codigo === "servico_cnpj")
                setErros({ nome: x.message });
            else
                setErro(x);
        }
        finally {
            setOcupado(false);
        }
    }

    return (<form className="cartao nova-empresa-cliente" onSubmit={salvar} noValidate aria-labelledby="nova-assinante-titulo">
      <h2 id="nova-assinante-titulo">Nova empresa</h2>
      <p className="discreto">Comece pelo CNPJ: os dados vêm da Receita. CNPJ irregular só gera aviso.</p>
      <MensagemErro erro={erro}/>
      <CampoFicha rotulo="CNPJ" nome="assinante-cnpj" {...propsInputCnpj({ ...cnpj, mudar: (v) => { setErros({}); cnpj.mudar(v); } })} autoFocus
        erro={erros.cnpj ?? (cnpj.estado === "invalido" ? cnpj.erro : undefined)}/>
      <ConsultaInterna campo={cnpj} textoIrregular="Você pode cadastrar assim mesmo; confira se o número está certo."
        textoFora="Não conseguimos consultar a Receita agora. Informe o nome de usuário para cadastrar assim mesmo: os dados vêm depois."/>
      <CampoNomeUsuario nome="assinante-nome" value={f.nome} onChange={muda("nome")} erro={erros.nome} obrigatorio={fora} razaoSocial={cnpj.resumo?.razao_social}/>
      <p className="ficha-subtitulo">Operador da conta</p>
      <div className="ficha-form">
        <CampoFicha rotulo="Nome do operador" nome="assinante-dono-nome" autoComplete="off" value={f.dono_nome} onChange={muda("dono_nome")} erro={erros.dono_nome}/>
        <CampoFicha rotulo="E-mail do operador" nome="assinante-dono-email" type="email" autoComplete="off" value={f.dono_email} onChange={muda("dono_email")} erro={erros.dono_email}
          dica="Recebe o convite por e-mail para criar a senha."/>
      </div>
      <p className="ficha-subtitulo">Dados opcionais</p>
      <div className="ficha-form">
        <CampoFicha rotulo="Nicho" nome="assinante-nicho" value={f.nicho} onChange={muda("nicho")} erro={erros.nicho}
          placeholder={cnpj.resumo?.cnae_principal?.descricao ?? undefined} dica="Se ficar em branco, usamos a atividade da Receita."/>
        <CampoFicha rotulo="Contato: nome" nome="assinante-resp-nome" value={f.responsavel_nome} onChange={muda("responsavel_nome")} erro={erros.responsavel_nome}/>
        <CampoFicha rotulo="Contato: e-mail" nome="assinante-resp-email" type="email" value={f.responsavel_email} onChange={muda("responsavel_email")} erro={erros.responsavel_email}/>
        <CampoFicha rotulo="Contato: telefone" nome="assinante-resp-tel" type="tel" placeholder="(11) 90000-0000" value={f.responsavel_telefone} onChange={muda("responsavel_telefone")} erro={erros.responsavel_telefone}/>
      </div>
      <div className="acoes">
        <button type="submit" className="botao-principal" disabled={ocupado || !cnpj.normalizado || cnpj.estado === "consultando"}>
          <Send size={16} strokeWidth={1.5} aria-hidden="true"/> {ocupado ? "Cadastrando…" : "Cadastrar e convidar o operador"}
        </button>
        <button type="button" className="botao-secundario" onClick={aoCancelar}>Cancelar</button>
      </div>
    </form>);
}
