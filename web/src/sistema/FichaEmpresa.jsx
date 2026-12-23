// CNPJ nas telas internas (docs/designs/cadastro-cnpj.md):
// - Clientes › ficha do cliente › "Ficha completa e documentos": ficha da empresa cliente (dados da Receita, origem do CNPJ, edição e "Atualizar da Receita"),
//   o colaborador responsável e a aba Documentos (docs/designs/meus-documentos.md);
// - Administração › Conta: ficha da conta assinante (nicho, responsável, CNPJ), só do Operador da conta (papel Dono);
// - "Nova empresa cliente": CNPJ primeiro, com a prévia dos dados da Receita antes de salvar, e o nome de usuário.
// "Atualizar da Receita" é só do Operador (papel "Dono" vindo de /me), 5 por hora por conta.
import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { normalizarCnpj } from "../../../compartilhado/cnpj.js";
import { cnpjApi } from "../api/cliente";
import { AvisoIrregular, DadosReceita, formatarCnpj, IdentidadeEmpresa, PreviaReceita, propsInputCnpj, useCampoCnpj } from "../componentes/cnpj";
import { Aviso, Cabecalho, Carregando, MensagemErro } from "../componentes/comuns";
import { documentosApi, NavegadorDocumentos } from "../componentes/documentos";
import { useCarregar, useSuporte } from "../contexto";

const PAPEIS_RECEITA = ["Dono"];

export function CampoFicha({ rotulo, nome, erro, dica, className, ...props }) {
    const id = `ficha-${nome}`;
    return (<label className={`campo ${className ?? ""}`} htmlFor={id}>
      <span>{rotulo}</span>
      <input id={id} name={nome} aria-invalid={erro ? true : undefined} {...props}/>
      {dica && !erro && <small className="discreto">{dica}</small>}
      {erro && <small className="erro-campo" style={{ color: "var(--cd-danger)" }}>{erro}</small>}
    </label>);
}

/**
 * Resultado da consulta do CNPJ nas telas internas (resumo para conferir, Receita fora do ar ou erro).
 * textoIrregular: o que dizer quando a Receita mostra o CNPJ como irregular.
 */
export function ConsultaInterna({ campo, textoFora, textoIrregular = "Se o bloqueio de CNPJ irregular estiver ligado nas configurações, a empresa não será salva." }) {
    if (campo.estado === "consultando")
        return <p className="discreto" role="status">Consultando a Receita…</p>;
    if (campo.estado === "ok" && campo.resumo)
        return <div aria-live="polite"><PreviaReceita resumo={campo.resumo}/><AvisoIrregular resumo={campo.resumo} texto={textoIrregular}/></div>;
    if (campo.estado === "fora")
        return <Aviso tipo="atencao" texto={textoFora}/>;
    if (campo.estado === "erro")
        return (<div className="aviso aviso-erro" role="alert">{campo.erro} <button type="button" className="botao-link" onClick={campo.tentarDeNovo}>Tentar de novo</button></div>);
    return null;
}

export const MSG_NOME_FORA = "A Receita não respondeu: informe o nome de usuário para cadastrar assim mesmo.";

/**
 * "Nome de usuário" nos formulários de cadastro (empresa assinante e empresa cliente): o nome que
 * aparece no sistema. Em branco, a API usa a razão social, que aparece como exemplo depois da consulta.
 * obrigatorio: Receita fora do ar (sem razão social para usar no lugar).
 */
export function CampoNomeUsuario({ obrigatorio, razaoSocial, ...props }) {
    return (<CampoFicha rotulo={obrigatorio ? "Nome de usuário" : "Nome de usuário (opcional)"} autoComplete="off" maxLength={120}
      placeholder={razaoSocial ?? undefined} dica={obrigatorio ? "Nome que aparece no sistema." : "Nome que aparece no sistema. Se ficar em branco, usamos a razão social."}
      required={obrigatorio || undefined} {...props}/>);
}

/** Botão "Atualizar da Receita" (só o Operador da conta). */
function BotaoAtualizar({ ficha, aoAtualizar }) {
    const { me } = useSuporte();
    const [ocupado, setOcupado] = useState(false);
    if (!PAPEIS_RECEITA.includes(me.papel))
        return null;
    async function rodar() {
        setOcupado(true);
        try {
            await aoAtualizar();
        }
        finally {
            setOcupado(false);
        }
    }
    return (<button type="button" className="botao-secundario" disabled={!ficha.cnpj || ocupado} onClick={rodar}
      title={ficha.cnpj ? "Consulta de novo a Receita e grava os dados (até 5 vezes por hora)." : "Informe o CNPJ primeiro."}>
      <RefreshCw size={16} strokeWidth={1.5} aria-hidden="true"/> {ocupado ? "Consultando…" : "Atualizar da Receita"}
    </button>);
}

const vazio = (v) => (v === null || v === undefined ? "" : String(v));

/**
 * Edição da ficha: nome, (nicho), CNPJ e contato do responsável. Manda só o que mudou.
 * podeCnpj: false mostra o CNPJ sem edição (conta: só o Operador troca).
 */
function FormFicha({ ficha, comNicho = false, podeCnpj = true, dicaCnpj, rotuloContato = "Contato do responsável", salvar, aoCancelar }) {
    const { api } = useSuporte();
    const [f, setF] = useState({
        nome: vazio(ficha.nome), nicho: vazio(ficha.nicho), responsavel_nome: vazio(ficha.responsavel_nome),
        responsavel_email: vazio(ficha.responsavel_email), responsavel_telefone: vazio(ficha.responsavel_telefone),
    });
    const cnpj = useCampoCnpj((n) => (n === ficha.cnpj ? Promise.resolve(null) : cnpjApi.consultar(api, n)), ficha.cnpj ?? "");
    const [erros, setErros] = useState({});
    const [erro, setErro] = useState(null);
    const [ocupado, setOcupado] = useState(false);
    const muda = (k) => (e) => setF({ ...f, [k]: e.target.value });

    async function enviar(e) {
        e.preventDefault();
        const corpo = {};
        for (const k of ["nome", ...(comNicho ? ["nicho"] : []), "responsavel_nome", "responsavel_email", "responsavel_telefone"]) {
            const novo = f[k].trim();
            if (novo !== vazio(ficha[k]).trim())
                corpo[k] = novo || (k === "nome" ? novo : null);
        }
        if (podeCnpj && cnpj.texto.trim()) {
            const n = normalizarCnpj(cnpj.texto);
            if (!n) {
                setErros({ cnpj: "CNPJ inválido. Confira os números." });
                return;
            }
            if (n !== ficha.cnpj)
                corpo.cnpj = n;
        }
        if (!Object.keys(corpo).length) {
            aoCancelar();
            return;
        }
        setOcupado(true);
        setErro(null);
        setErros({});
        try {
            await salvar(corpo);
        }
        catch (x) {
            if (x?.campo && ["nome", "nicho", "cnpj", "responsavel_nome", "responsavel_email", "responsavel_telefone"].includes(x.campo))
                setErros({ [x.campo]: x.message });
            else
                setErro(x);
        }
        finally {
            setOcupado(false);
        }
    }

    return (<form className="cartao" onSubmit={enviar} noValidate>
      <h2>Editar dados</h2>
      <MensagemErro erro={erro}/>
      <div className="ficha-form">
        <CampoFicha rotulo="Nome de usuário" nome="nome" value={f.nome} onChange={muda("nome")} erro={erros.nome} placeholder={ficha.razao_social ?? undefined}
          dica={comNicho ? "Nome que aparece no sistema." : "Nome que aparece no sistema e nas listas da equipe."}/>
        {comNicho && <CampoFicha rotulo="Nicho" nome="nicho" value={f.nicho} onChange={muda("nicho")} erro={erros.nicho} dica="Ramo de atuação. Se ficar em branco, usamos a atividade da Receita."/>}
        {podeCnpj
            ? <CampoFicha rotulo="CNPJ" nome="cnpj" className="ficha-form-largo" {...propsInputCnpj(cnpj)} erro={erros.cnpj ?? (cnpj.estado === "invalido" ? cnpj.erro : undefined)}
                dica={dicaCnpj ?? "Ao trocar, a Receita é consultada de novo."}/>
            : <CampoFicha rotulo="CNPJ" nome="cnpj" value={ficha.cnpj ? formatarCnpj(ficha.cnpj) : "Sem CNPJ"} readOnly dica={dicaCnpj}/>}
      </div>
      {podeCnpj && normalizarCnpj(cnpj.texto) !== ficha.cnpj && <ConsultaInterna campo={cnpj} textoFora="Não conseguimos consultar a Receita agora. O CNPJ é salvo e os dados vêm depois."/>}
      <p className="ficha-subtitulo">{rotuloContato}</p>
      <div className="ficha-form">
        <CampoFicha rotulo="Nome" nome="responsavel_nome" value={f.responsavel_nome} onChange={muda("responsavel_nome")} erro={erros.responsavel_nome}/>
        <CampoFicha rotulo="E-mail" nome="responsavel_email" type="email" value={f.responsavel_email} onChange={muda("responsavel_email")} erro={erros.responsavel_email}/>
        <CampoFicha rotulo="Telefone" nome="responsavel_telefone" type="tel" placeholder="(11) 90000-0000" value={f.responsavel_telefone} onChange={muda("responsavel_telefone")} erro={erros.responsavel_telefone}/>
      </div>
      <div className="acoes">
        <button type="submit" className="botao-principal" disabled={ocupado || cnpj.estado === "consultando"}>{ocupado ? "Salvando…" : "Salvar"}</button>
        <button type="button" className="botao-secundario" onClick={aoCancelar}>Cancelar</button>
      </div>
    </form>);
}

/**
 * Bloco só de leitura: nome de usuário em destaque com a razão social embaixo, CNPJ e situação,
 * (nicho) e o contato do responsável. contatoCliente: empresa cliente, onde o contato é a pessoa do
 * lado do cliente (o colaborador responsável da equipe fica num bloco à parte).
 */
function Identificacao({ ficha, comNicho, contatoCliente = false, podeEditar, aoEditar }) {
    const linhas = [
        ...(comNicho ? [["Nicho", ficha.nicho || "—"]] : []),
        [contatoCliente ? "Contato do cliente" : "Responsável", ficha.responsavel_nome || "—"],
        [contatoCliente ? "E-mail do contato" : "E-mail do responsável", ficha.responsavel_email || "—"],
        [contatoCliente ? "Telefone do contato" : "Telefone do responsável", ficha.responsavel_telefone || "—"],
    ];
    return (<section className="cartao" aria-labelledby="ficha-identificacao">
      <div className="cnpj-ficha-topo">
        <IdentidadeEmpresa ficha={ficha} idTitulo="ficha-identificacao">
          {ficha.ativa === false && <span className="etiqueta status-fechado">Inativa</span>}
        </IdentidadeEmpresa>
        {podeEditar && <button type="button" className="botao-secundario" onClick={aoEditar}>Editar</button>}
      </div>
      <dl className="cnpj-dados">
        {linhas.map(([rotulo, valor]) => <div key={rotulo}><dt>{rotulo}</dt><dd>{valor}</dd></div>)}
      </dl>
    </section>);
}

// ---------------------------------------------------------------- empresa cliente

/**
 * Colaborador responsável pela empresa cliente (Meus documentos): alguém da equipe que sobe e organiza
 * os documentos dela. Trocar exige clientes.editar e documentos.gerenciar (ou o Operador, papel Dono).
 */
function ColaboradorResponsavel({ ficha, aoSalvar }) {
    const { api, me, pode } = useSuporte();
    const podeTrocar = pode("clientes.editar") && (me.papel === "Dono" || pode("documentos.gerenciar"));
    const equipe = useCarregar(async () => (podeTrocar
        ? (await api.get("/usuarios?por_pagina=100")).dados.filter((u) => u.perfil !== "cliente" && u.ativo)
        : []), [podeTrocar]);
    const atual = ficha.colaborador_responsavel_id ?? "";
    const [escolha, setEscolha] = useState(atual);
    const [erro, setErro] = useState(null);
    const [ocupado, setOcupado] = useState(false);
    const lista = equipe.dados ?? [];
    // O responsável atual pode ter saído da lista (ex.: mais de 100 pessoas); continua como opção.
    const opcoes = atual && !lista.some((u) => u.id === atual)
        ? [{ id: atual, nome: ficha.colaborador_responsavel_nome ?? "Responsável atual" }, ...lista]
        : lista;

    async function salvar(e) {
        e.preventDefault();
        setOcupado(true);
        setErro(null);
        try {
            await aoSalvar({ colaborador_responsavel_id: escolha || null });
        }
        catch (x) {
            setErro(x);
        }
        finally {
            setOcupado(false);
        }
    }

    return (<section className="cartao" aria-labelledby="ficha-colaborador">
      <h2 id="ficha-colaborador">Colaborador responsável</h2>
      <p className="discreto">Pessoa da equipe que cuida desta empresa: envia e organiza os documentos dela, mesmo sem a permissão de gerenciar documentos.</p>
      <MensagemErro erro={erro}/>
      {podeTrocar ? (<form className="docs-acao-linha" onSubmit={salvar}>
          <label className="campo docs-acao-campo" htmlFor="ficha-colaborador-select">
            <span className="rotulo-oculto">Colaborador responsável</span>
            <select id="ficha-colaborador-select" value={escolha} onChange={(e) => setEscolha(e.target.value)} disabled={equipe.carregando}>
              <option value="">Sem colaborador responsável</option>
              {opcoes.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
            </select>
          </label>
          <button type="submit" className="botao-principal" disabled={ocupado || escolha === atual}>{ocupado ? "Salvando…" : "Salvar"}</button>
        </form>) : (<p className="ficha-colaborador-atual"><strong>{ficha.colaborador_responsavel_nome ?? "Sem colaborador responsável"}</strong></p>)}
      <MensagemErro erro={equipe.erro} aoTentar={equipe.recarregar}/>
    </section>);
}

/** Clientes › ficha completa: ficha da empresa cliente (GET /empresas-clientes/:id), com a aba Documentos. */
export function FichaEmpresaCliente({ id }) {
    const { api, me, pode, voltar } = useSuporte();
    const carga = useCarregar(() => cnpjApi.fichaEmpresa(api, id), [id]);
    const [ficha, setFicha] = useState(null);
    const [editando, setEditando] = useState(false);
    const [erro, setErro] = useState(null);
    const [ok, setOk] = useState(null);
    const [aba, setAba] = useState("dados");
    const f = ficha ?? carga.dados;
    if (!f)
        return <div className="pagina">{carga.carregando ? <Carregando /> : <MensagemErro erro={carga.erro} aoTentar={carga.recarregar}/>}</div>;
    // Documentos: documentos.ver, documentos.gerenciar, o Operador ou o colaborador responsável desta empresa.
    const veDocumentos = me.papel === "Dono" || pode("documentos.ver") || pode("documentos.gerenciar")
        || (!!f.colaborador_responsavel_id && f.colaborador_responsavel_id === me.usuario?.id);

    async function atualizar() {
        setErro(null);
        setOk(null);
        try {
            setFicha(await cnpjApi.atualizarEmpresa(api, id));
            setOk("Dados da Receita atualizados.");
        }
        catch (e) {
            setErro(e);
        }
    }

    return (<div className="pagina">
      <Cabecalho titulo="Empresa cliente" aoVoltar={voltar}/>
      {veDocumentos && (<div className="abas" role="tablist" aria-label="Ficha da empresa cliente">
          <button type="button" role="tab" aria-selected={aba === "dados"} onClick={() => setAba("dados")}>Dados da empresa</button>
          <button type="button" role="tab" aria-selected={aba === "documentos"} onClick={() => setAba("documentos")}>Documentos</button>
        </div>)}
      {veDocumentos && aba === "documentos" ? (<div className="ficha-documentos">
          <p className="discreto">Os documentos de {f.nome}, nas pastas do modelo e nas pastas extras desta empresa. A pessoa da empresa cliente vê os mesmos arquivos em Meus documentos.</p>
          <NavegadorDocumentos chave={id} carregar={() => documentosApi.daEmpresa(api, id)}/>
        </div>) : (<div className="ficha-empresa">
          {f.cnpj_origem === "cliente" && <Aviso tipo="atencao" texto="Este CNPJ foi informado por um cliente. Confira se está certo."/>}
          <MensagemErro erro={erro}/>
          <Aviso tipo="sucesso" texto={ok}/>
          {editando
            ? <FormFicha ficha={f} rotuloContato="Contato do cliente" aoCancelar={() => setEditando(false)} salvar={async (corpo) => {
                    setFicha(await cnpjApi.editarEmpresa(api, id, corpo));
                    setEditando(false);
                    setOk("Alterações salvas.");
                }}/>
            : <Identificacao ficha={f} contatoCliente podeEditar={pode("clientes.editar")} aoEditar={() => { setOk(null); setEditando(true); }}/>}
          <ColaboradorResponsavel key={f.colaborador_responsavel_id ?? "nenhum"} ficha={f} aoSalvar={async (corpo) => {
                setOk(null);
                setFicha(await cnpjApi.editarEmpresa(api, id, corpo));
                setOk("Colaborador responsável salvo.");
            }}/>
          <DadosReceita ficha={f} acoes={<BotaoAtualizar ficha={f} aoAtualizar={atualizar}/>}/>
        </div>)}
    </div>);
}

/**
 * "Nova empresa cliente": CNPJ obrigatório e primeiro; o e-mail do contato também é obrigatório. Ao completar, mostra os dados da Receita
 * (preenchidos sozinhos, só leitura). O nome de usuário é opcional: em branco, a API usa a razão
 * social (que aparece como exemplo no campo). Receita fora do ar: o nome passa a ser obrigatório.
 */
export function NovaEmpresaCliente({ aoCriar, aoCancelar }) {
    const { api } = useSuporte();
    const cnpj = useCampoCnpj((n) => cnpjApi.consultar(api, n));
    const [nome, setNome] = useState("");
    const [resp, setResp] = useState({ responsavel_nome: "", responsavel_email: "", responsavel_telefone: "" });
    const [precisaNome, setPrecisaNome] = useState(false);
    const [erros, setErros] = useState({});
    const [erro, setErro] = useState(null);
    const [ocupado, setOcupado] = useState(false);
    const fora = precisaNome || cnpj.estado === "fora";

    async function salvar(e) {
        e.preventDefault();
        if (!cnpj.normalizado) {
            setErros({ cnpj: cnpj.texto ? "CNPJ inválido. Confira os números." : "Informe o CNPJ da empresa cliente." });
            return;
        }
        const locais = {};
        if (fora && nome.trim().length < 2)
            locais.nome = MSG_NOME_FORA;
        if (!resp.responsavel_email.trim())
            locais.responsavel_email = "Informe o e-mail do contato do cliente.";
        if (Object.keys(locais).length) {
            setErros(locais);
            return;
        }
        setOcupado(true);
        setErro(null);
        setErros({});
        try {
            const corpo = { cnpj: cnpj.normalizado, nome: nome.trim() || undefined };
            for (const [k, v] of Object.entries(resp))
                if (v.trim())
                    corpo[k] = v.trim();
            aoCriar(await cnpjApi.criarEmpresaCliente(api, corpo));
        }
        catch (x) {
            if (x?.codigo === "servico_cnpj") {
                setPrecisaNome(true);
                setErros({ nome: x.message });
            }
            else if (x?.campo && ["cnpj", "nome", "responsavel_nome", "responsavel_email", "responsavel_telefone"].includes(x.campo))
                setErros({ [x.campo]: x.message });
            else
                setErro(x);
        }
        finally {
            setOcupado(false);
        }
    }

    const mudaResp = (k) => (e) => setResp({ ...resp, [k]: e.target.value });
    return (<form className="cartao nova-empresa-cliente" onSubmit={salvar} noValidate aria-labelledby="nova-empresa-titulo">
      <h2 id="nova-empresa-titulo">Nova empresa cliente</h2>
      <p className="discreto">Comece pelo CNPJ: os dados vêm da Receita.</p>
      <MensagemErro erro={erro}/>
      <CampoFicha rotulo="CNPJ" nome="nova-cnpj" {...propsInputCnpj({ ...cnpj, mudar: (v) => { setErros({}); cnpj.mudar(v); } })} autoFocus
        erro={erros.cnpj ?? (cnpj.estado === "invalido" ? cnpj.erro : undefined)}/>
      <ConsultaInterna campo={cnpj} textoFora="Não conseguimos consultar a Receita agora. Informe o nome de usuário para cadastrar assim mesmo: os dados vêm depois."/>
      <CampoNomeUsuario nome="nova-nome" value={nome} onChange={(e) => setNome(e.target.value)} erro={erros.nome} obrigatorio={fora} razaoSocial={cnpj.resumo?.razao_social}/>
      <p className="ficha-subtitulo">Contato do cliente</p>
      <div className="ficha-form">
        <CampoFicha rotulo="Nome (opcional)" nome="nova-resp-nome" value={resp.responsavel_nome} onChange={mudaResp("responsavel_nome")} erro={erros.responsavel_nome}/>
        <CampoFicha rotulo="E-mail (obrigatório)" nome="nova-resp-email" type="email" required value={resp.responsavel_email} onChange={mudaResp("responsavel_email")} erro={erros.responsavel_email}/>
        <CampoFicha rotulo="Telefone (opcional)" nome="nova-resp-tel" type="tel" placeholder="(11) 90000-0000" value={resp.responsavel_telefone} onChange={mudaResp("responsavel_telefone")} erro={erros.responsavel_telefone}/>
      </div>
      <div className="acoes">
        <button type="submit" className="botao-principal" disabled={ocupado || !cnpj.normalizado || cnpj.estado === "consultando"}>{ocupado ? "Salvando…" : "Salvar empresa cliente"}</button>
        <button type="button" className="botao-secundario" onClick={aoCancelar}>Cancelar</button>
      </div>
    </form>);
}

// ---------------------------------------------------------------- conta assinante

/** Administração › Conta: ficha da conta assinante (GET /conta). Só o Operador (papel Dono) vê e troca o CNPJ. */
export function FichaConta() {
    const { api, me } = useSuporte();
    const permitido = PAPEIS_RECEITA.includes(me.papel);
    const carga = useCarregar(() => (permitido ? cnpjApi.fichaConta(api) : Promise.resolve(null)), [permitido]);
    const [ficha, setFicha] = useState(null);
    const [editando, setEditando] = useState(false);
    const [erro, setErro] = useState(null);
    const [ok, setOk] = useState(null);
    const dono = me.papel === "Dono";
    const topo = (<div className="secao-topo"><div><h2>Conta</h2><p className="discreto">Os dados da sua empresa, com o CNPJ e a consulta à Receita.</p></div></div>);
    if (!permitido)
        return <div>{topo}<Aviso tipo="info" texto="Só o Operador da conta vê os dados da conta."/></div>;
    const f = ficha ?? carga.dados;
    if (!f)
        return <div>{topo}{carga.carregando ? <Carregando /> : <MensagemErro erro={carga.erro} aoTentar={carga.recarregar}/>}</div>;

    async function atualizar() {
        setErro(null);
        setOk(null);
        try {
            setFicha(await cnpjApi.atualizarConta(api));
            setOk("Dados da Receita atualizados.");
        }
        catch (e) {
            setErro(e);
        }
    }

    return (<div>
      {topo}
      <div className="ficha-empresa">
        <MensagemErro erro={erro}/>
        <Aviso tipo="sucesso" texto={ok}/>
        {!f.cnpj && <Aviso tipo="atencao" texto={dono ? "A conta ainda não tem CNPJ. Clique em Editar e informe o CNPJ da empresa." : "A conta ainda não tem CNPJ. Peça ao Operador da conta para informar."}/>}
        {editando
            ? <FormFicha ficha={f} comNicho podeCnpj={dono} dicaCnpj={dono ? "Ao trocar, a Receita é consultada de novo." : "Só o Operador informa ou troca o CNPJ."}
                aoCancelar={() => setEditando(false)} salvar={async (corpo) => {
                    setFicha(await cnpjApi.editarConta(api, corpo));
                    setEditando(false);
                    setOk("Alterações salvas.");
                }}/>
            : <Identificacao ficha={f} comNicho podeEditar aoEditar={() => { setOk(null); setEditando(true); }}/>}
        <DadosReceita ficha={f} acoes={<BotaoAtualizar ficha={f} aoAtualizar={atualizar}/>}/>
      </div>
    </div>);
}
