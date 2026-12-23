// Acessos de clientes (aba Acessos) e o convite do cliente, usado também na aba Clientes e na ficha dela.
import { Check, Copy, Send } from "lucide-react";
import { useEffect, useState } from "react";
import { podeGerirClientes } from "../../../compartilhado/acesso.js";
import { classificarSituacao } from "../../../compartilhado/cnpj.js";
import { MOTIVOS_DEVOLUCAO } from "../../../compartilhado/emailDevolvido.js";
import { acessosClientesApi } from "../api/cliente";
import { EtiquetaIrregular, formatarCnpj, NomeEmpresa } from "../componentes/cnpj";
import { Aviso, Carregando, MensagemErro } from "../componentes/comuns";
import { useCarregar, useSuporte } from "../contexto";
import { dataHora, relativo } from "../util/formato";
import { CampoFicha } from "./FichaEmpresa";

/** CNPJ formatado e a etiqueta "Irregular na Receita". */
function CelulaCnpj({ cnpj, situacao }) {
    if (!cnpj)
        return <span className="discreto">Sem CNPJ</span>;
    return <><span className="cnpj-numero">{formatarCnpj(cnpj)}</span>{situacao === "irregular" && <><br /><EtiquetaIrregular situacao={situacao}/></>}</>;
}

/**
 * Convite do cliente. `empresas`: lista para escolher (opcional); `empresaFixa`: { id, nome }, convite para entrar nela.
 * Sem empresa, a pessoa informa o CNPJ no aceite e a empresa é criada ali.
 */
export function FormConvite({ empresas = [], empresaInicial = "", empresaFixa, titulo = "Convidar cliente", aoCriar, aoCancelar }) {
    const { api } = useSuporte();
    const [f, setF] = useState({ empresa_cliente_id: empresaFixa?.id ?? empresaInicial ?? "", email: "", nome: "" });
    const [erros, setErros] = useState({});
    const [erro, setErro] = useState(null);
    const [enviando, setEnviando] = useState(false);
    const muda = (k) => (e) => setF({ ...f, [k]: e.target.value });

    async function enviar(e) {
        e.preventDefault();
        setErro(null);
        setErros({});
        setEnviando(true);
        try {
            aoCriar(await acessosClientesApi.convidar(api, {
                email: f.email.trim(), nome: f.nome.trim(), ...(f.empresa_cliente_id ? { empresa_cliente_id: f.empresa_cliente_id } : {}),
            }));
        }
        catch (x) {
            if (["empresa_cliente_id", "email", "nome"].includes(x?.campo))
                setErros({ [x.campo]: x.message });
            else
                setErro(x);
            setEnviando(false);
        }
    }

    return (<form className="cartao form-convite" onSubmit={enviar} noValidate aria-labelledby="convidar-cliente-titulo">
      <h2 id="convidar-cliente-titulo">{titulo}</h2>
      <MensagemErro erro={erro}/>
      <div className="ficha-form">
        <CampoFicha rotulo="Nome" nome="convite-nome" value={f.nome} onChange={muda("nome")} erro={erros.nome} required autoComplete="off"/>
        <CampoFicha rotulo="E-mail" nome="convite-email" type="email" value={f.email} onChange={muda("email")} erro={erros.email} required autoComplete="off"/>
        {empresas.length > 0 && (<label className="campo"><span>Empresa cliente</span>
            <select value={f.empresa_cliente_id} onChange={muda("empresa_cliente_id")} aria-invalid={erros.empresa_cliente_id ? true : undefined}>
              <option value="">Empresa nova: o cliente informa o CNPJ</option>
              {empresas.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
            </select>
            {erros.empresa_cliente_id && <small className="erro-campo" style={{ color: "var(--cd-danger)" }}>{erros.empresa_cliente_id}</small>}
          </label>)}
      </div>
      <p className="dica">{empresaFixa ? `A pessoa entra por ${empresaFixa.nome} e vê os próprios chamados.`
        : "O link vale por 7 dias. Sem empresa escolhida, a pessoa informa o CNPJ ao aceitar e a empresa é criada com os dados da Receita."}</p>
      <div className="acoes">
        <button type="submit" className="botao-principal" disabled={enviando || !f.email.trim() || !f.nome.trim()}><Send size={16} strokeWidth={1.5} aria-hidden="true"/> {enviando ? "Enviando…" : "Enviar convite"}</button>
        <button type="button" className="botao-neutro" onClick={aoCancelar}>Cancelar</button>
      </div>
    </form>);
}

/** "E-mail voltou", com o motivo, no convite que o provedor não conseguiu entregar. */
export function EmailVoltou({ motivo }) {
    if (!motivo)
        return null;
    return <span className="email-voltou"><span className="etiqueta sla-vencido">E-mail voltou</span><small>{MOTIVOS_DEVOLUCAO[motivo]}</small></span>;
}

/** O aviso de que o e-mail voltou chega segundos depois do envio: recarrega a lista uma vez para ele aparecer. */
export function useConferirEnvio(convite, recarregar) {
    useEffect(() => {
        if (!convite?.email_enviado)
            return;
        const t = setTimeout(recarregar, 20_000);
        return () => clearTimeout(t);
    }, [convite]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Depois do convite: diz se o e-mail saiu e deixa copiar o link. */
export function ConviteCriado({ convite }) {
    const [copiado, setCopiado] = useState(null);
    if (!convite)
        return null;
    return (<div className="aviso aviso-info" role="status">
      <span>{convite.email_enviado ? `Enviamos o convite para ${convite.email}.` : `O e-mail não foi enviado (envio desligado). Mande o link para ${convite.email}:`}</span>
      <input readOnly value={convite.link} aria-label="Link do convite" onFocus={(e) => e.target.select()} style={{ flex: 1 }}/>
      <button type="button" className="botao-secundario pequeno" onClick={() => navigator.clipboard?.writeText(convite.link).then(() => setCopiado(convite.link))}>
        {copiado === convite.link ? <><Check size={14} strokeWidth={1.5} aria-hidden="true"/> Copiado</> : <><Copy size={14} strokeWidth={1.5} aria-hidden="true"/> Copiar link</>}
      </button>
    </div>);
}

// ---------------------------------------------------------------- acessos de clientes (decisão 0018)

const SITUACAO_CONVITE = { pendente: "Pendente", aceito: "Aceito", revogado: "Revogado", vencido: "Vencido" };
const CLASSE_CONVITE = { pendente: "status-aguardando_cliente", aceito: "sla-no_prazo", revogado: "status-fechado", vencido: "sla-vencido" };

/**
 * Acessos de clientes: o cliente final entra por convite (e-mail com link de 7 dias) e vê só os próprios
 * chamados. Sem empresa no convite, a pessoa informa o CNPJ no aceite (decisão 0025). Só o Operador da conta (papel Dono) convida, revoga e
 * cadastra empresas clientes (podeGerirClientes, pelo nome do papel).
 */
export function AcessosClientes() {
    const { api, me, pode, ir } = useSuporte();
    // A demonstração também tem os convites (API em memória, web/src/demo/apiDemo.js).
    const real = (!!me.demonstracao || !!me.modulos?.includes("acesso")) && podeGerirClientes(me.papel);
    const lista = useCarregar(() => (real ? acessosClientesApi.listar(api) : Promise.resolve({ empresas: [], convites: [] })), [real]);
    const [novo, setNovo] = useState(null);
    const [criado, setCriado] = useState(null);
    const [ok, setOk] = useState(null);
    const [erro, setErro] = useState(null);
    useConferirEnvio(criado, lista.recarregar);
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
        setNovo({ empresaId });
    }

    if (!real) {
        return (<div><div className="secao-topo"><div><h2>Acessos de clientes</h2></div></div>
          <p className="aviso aviso-info">{!me.demonstracao && !me.modulos?.includes("acesso")
            ? "O convite de clientes funciona com o login próprio, que esta API ainda não oferece."
            : "Só o Operador da conta convida clientes."}</p></div>);
    }
    return (<div className="acessos-clientes">
      <div className="secao-topo">
        <div><h2>Acessos de clientes</h2><p className="discreto">O cliente entra por convite: ele recebe um link por e-mail, válido por 7 dias, cria a senha e entra vendo só os chamados dele.</p></div>
        {!novo && <button type="button" className="botao-principal" onClick={() => abrirConvite()}><Send size={16} strokeWidth={1.5} aria-hidden="true"/> Convidar cliente</button>}
      </div>
      <MensagemErro erro={erro ?? lista.erro}/>
      <Aviso tipo="sucesso" texto={ok}/>
      <ConviteCriado convite={criado}/>
      {novo && <FormConvite key={novo.empresaId ?? "novo"} empresas={ativas} empresaInicial={novo.empresaId} aoCancelar={() => setNovo(null)}
          aoCriar={(v) => { setNovo(null); setCriado(v); lista.recarregar(); }}/>}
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
              {empresas.length === 0 && <tr><td colSpan={5} className="discreto">Nenhuma empresa cliente ainda. Use "Convidar cliente": a empresa é criada quando a pessoa aceita o convite e informa o CNPJ.</td></tr>}
            </tbody>
          </table>
        </div>
        <h3>Convites</h3>
        <div className="tabela-rolagem cartao">
          <table className="tabela">
            <thead><tr><th>E-mail</th><th>Empresa cliente</th><th>Convidado por</th><th>Enviado</th><th>Vence</th><th>Situação</th><th /></tr></thead>
            <tbody>
              {convites.map((c) => (<tr key={c.id}>
                  <td>{c.nome ? <><strong>{c.nome}</strong><br /></> : null}<small className="discreto">{c.email}</small>{c.situacao === "pendente" && <EmailVoltou motivo={c.email_devolvido_motivo}/>}</td>
                  <td>{c.empresa ?? <span className="discreto">Informa o CNPJ no aceite</span>}</td>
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
