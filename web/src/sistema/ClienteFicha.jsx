// Ficha do cliente (gaveta da aba Clientes): o que o cliente informou, o que o time preenche, o contato e as pessoas.
// GET /empresas-clientes/:id/ficha traz tudo; salvar informações ou marcar o checklist devolve a ficha de novo.
import { ArrowUpRight, Check, MessageCircle, Plus, Send, Ticket } from "lucide-react";
import { useState } from "react";
import { podeGerirClientes } from "../../../compartilhado/acesso.js";
import { CANAIS_CONTATO, FUNCOES_CONTRATADAS, PRODUTOS_CLIENTE } from "../../../compartilhado/clientes.js";
import { ROTULO_SAUDE } from "../../../compartilhado/saudeCliente.js";
import { clientesApi } from "../api/cliente";
import { DadosReceita, dataCurta, formatarCnpj } from "../componentes/cnpj";
import { Aviso, Carregando, MensagemErro } from "../componentes/comuns";
import { useCarregar, useSuporte } from "../contexto";
import { dataHora, relativo } from "../util/formato";
import { ConviteCriado, EmailVoltou, FormConvite } from "./AcessosClientes";
import { Gaveta } from "./ContatoConversa";
import { CampoFicha } from "./FichaEmpresa";
import { Icone } from "./icones";

const ABAS = [["cadastro", "Cadastro do cliente"], ["time", "Informações do time"], ["suporte", "Contato e suporte"], ["pessoas", "Pessoas"]];
const CLASSE_SITUACAO = { em_dia: "sla-no_prazo", atencao: "sla-alerta", em_risco: "sla-vencido", inativa: "status-fechado", convite: "status-aguardando_cliente" };
const ROTULO_SITUACAO = { ...ROTULO_SAUDE, inativa: "Inativa", convite: "Convite enviado" };


// ---------------------------------------------------------------- peças também da tabela (Clientes.jsx)

export function SituacaoCliente({ linha, todos = false }) {
    return (<>
      {linha.email_devolvido_motivo ? <span className="etiqueta sla-vencido">E-mail voltou</span>
        : <span className={`etiqueta ${CLASSE_SITUACAO[linha.situacao]}`}>{ROTULO_SITUACAO[linha.situacao]}</span>}
      {linha.motivos.length > 0 && <small className="cli-motivo" title={linha.motivos.join(" · ")}>{todos ? linha.motivos.join(" · ") : linha.motivos[0]}{!todos && linha.motivos.length > 1 && ` +${linha.motivos.length - 1}`}</small>}
    </>);
}

export function BarraCadastro({ pct }) {
    return (<span className="cli-cadastro">
      <progress max={100} value={pct} aria-label="Cadastro preenchido"/> <span>{pct}%</span>
    </span>);
}

/** Escolha da PM (só o Operador). `aoMudar(id ou null)`. */
export function SelecaoPm({ cliente, pms, aoMudar, rotulo = `PM de ${cliente.nome}`, ...props }) {
    // A PM atual aparece mesmo se saiu da lista (pessoa desativada ou sem o cargo).
    const opcoes = cliente.pm && !pms.some((p) => p.id === cliente.pm.id) ? [cliente.pm, ...pms] : pms;
    return (<select aria-label={rotulo} className={cliente.pm ? undefined : "cli-sem-pm"} value={cliente.pm?.id ?? ""} onChange={(e) => aoMudar(e.target.value || null)} {...props}>
      <option value="">Sem PM</option>
      {opcoes.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
    </select>);
}

function Dados({ linhas }) {
    return (<dl className="cnpj-dados">{linhas.map(([rotulo, valor]) => (<div key={rotulo}><dt>{rotulo}</dt><dd>{valor || <span className="discreto">Não informado</span>}</dd></div>))}</dl>);
}

export function ClienteFicha({ id, aoFechar }) {
    const { api, me, fuso, ir, temModulo } = useSuporte();
    const carga = useCarregar(() => clientesApi.ficha(api, id), [api, id]);
    // Salvar devolve a ficha inteira: vale a mais nova.
    const [salva, setSalva] = useState(null);
    const [aba, setAba] = useState("cadastro");
    const [erro, setErro] = useState(null);
    const [ok, setOk] = useState(null);
    const ficha = salva ?? carga.dados;

    async function definirPm(pmId) {
        setErro(null);
        setOk(null);
        try {
            const linha = await clientesApi.definirPm(api, id, pmId);
            setOk(linha.pm ? `${linha.pm.nome} é a PM deste cliente.` : "Este cliente ficou sem PM.");
            setSalva(await clientesApi.ficha(api, id));
        }
        catch (e) {
            setErro(e);
        }
    }

    return (<Gaveta idTitulo="cliente-titulo" className="gaveta-cliente" aoFechar={aoFechar}>
      <header className="gaveta-topo">
        <div className="cli-topo">
          <h2 id="cliente-titulo">{ficha?.cliente.nome ?? "Cliente"}</h2>
          {ficha && <p className="discreto">{ficha.cliente.cnpj ? formatarCnpj(ficha.cliente.cnpj) : "Sem CNPJ"} · {ficha.cliente.pm ? `PM: ${ficha.cliente.pm.nome}` : "Sem PM"}</p>}
        </div>
        <button type="button" className="botao-icone contato-fechar" aria-label="Fechar" onClick={aoFechar}><Icone nome="fechar"/></button>
      </header>
      <div className="abas cli-abas" role="tablist" aria-label="Ficha do cliente">
        {ABAS.map(([v, t]) => <button key={v} type="button" role="tab" aria-selected={aba === v} onClick={() => { setAba(v); setErro(null); setOk(null); }}>{t}</button>)}
      </div>
      <div className="gaveta-corpo">
        <MensagemErro erro={erro ?? (ficha ? null : carga.erro)} aoTentar={erro ? undefined : carga.recarregar}/>
        <Aviso tipo="sucesso" texto={ok}/>
        {!ficha && !carga.erro && <Carregando/>}
        {ficha && aba === "cadastro" && <AbaCadastro ficha={ficha} ir={ir}/>}
        {ficha && aba === "time" && <AbaTime ficha={ficha} fuso={fuso} aoDefinirPm={definirPm} aoSalvar={(f) => { setSalva(f); setOk("Informações salvas."); }}/>}
        {ficha && aba === "suporte" && <AbaSuporte ficha={ficha} fuso={fuso} ir={ir} comContatos={temModulo("contatos")}
            aoMarcar={(item, feito) => clientesApi.marcarChecklist(api, id, item, feito).then((f) => { setErro(null); setSalva(f); }).catch(setErro)}/>}
        {ficha && aba === "pessoas" && <AbaPessoas ficha={ficha} fuso={fuso} convida={ficha.cliente.ativa && podeGerirClientes(me.papel) && temModulo("acesso")}
            aoConvidar={() => clientesApi.ficha(api, id).then(setSalva).catch(setErro)}/>}
      </div>
    </Gaveta>);
}

// ---------------------------------------------------------------- cadastro

function AbaCadastro({ ficha: { cliente, cadastro, empresa }, ir }) {
    return (<>
      {cliente.novo && <p className="aviso aviso-info"><Check size={16} strokeWidth={1.5} aria-hidden="true"/> Aceitou o convite em {dataCurta(cliente.convite_aceito_em)}. Falta definir a PM.</p>}
      <section className="cartao">
        <div className="cli-secao-topo"><h2>Cadastro</h2><BarraCadastro pct={cadastro.pct}/></div>
        <p className="discreto">{cadastro.faltam.length ? `Falta preencher: ${cadastro.faltam.join(", ")}.` : "Cadastro completo."}</p>
      </section>
      <section className="cartao">
        <h2>Informado pelo cliente</h2>
        <Dados linhas={[
            ["Contato", empresa.responsavel_nome ?? cliente.contato.nome], ["E-mail", empresa.responsavel_email ?? cliente.contato.email],
            ["Telefone", empresa.responsavel_telefone], ["Aceite do convite", cliente.convite_aceito_em && dataCurta(cliente.convite_aceito_em)],
        ]}/>
      </section>
      <DadosReceita ficha={empresa} idTitulo="cliente-receita" acoes={
        <button type="button" className="botao-link" onClick={() => ir({ nome: "empresa-cliente", id: cliente.id })}>Ficha completa e documentos <ArrowUpRight size={14} strokeWidth={1.5} aria-hidden="true"/></button>}/>
    </>);
}

// ---------------------------------------------------------------- informações do time

const CAMPOS_TIME = ["produto", "funcao_contratada", "contrato_inicio_em", "contrato_renovacao_em", "whatsapp_comercial", "link_grupo_projeto",
    "canal_preferido", "horario_preferido", "cadencia_contato_dias", "proxima_reuniao_em", "anotacoes_internas"];

/** Data e hora da API para o campo datetime-local, no horário do computador de quem edita. */
function paraCampo(iso) {
    if (!iso)
        return "";
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
const valoresDe = (info) => Object.fromEntries(CAMPOS_TIME.map((k) => [k, k === "proxima_reuniao_em" ? paraCampo(info[k]) : String(info[k] ?? "")]));

function AbaTime({ ficha, fuso, aoDefinirPm, aoSalvar }) {
    const { cliente, informacoes: info, pode_editar, pode_definir_pm, pms } = ficha;
    return (<>
      <section className="cartao">
        <h2>Responsáveis</h2>
        {pode_definir_pm
            ? <label className="campo"><span>PM do cliente</span><SelecaoPm cliente={cliente} pms={pms} rotulo={undefined} aoMudar={aoDefinirPm}/><small className="discreto">Recebe os contatos deste cliente. Na primeira vez, o cliente é avisado.</small></label>
            : <Dados linhas={[["PM do cliente", cliente.pm?.nome]]}/>}
        {cliente.encarregados.length > 0 && <p className="discreto">Encarregados na carteira: {cliente.encarregados.map((p) => p.nome).join(", ")}.</p>}
      </section>
      {pode_editar ? <FormTime key={JSON.stringify(info)} id={cliente.id} info={info} aoSalvar={aoSalvar}/> : (<section className="cartao">
          <h2>Contrato e contato</h2>
          <Dados linhas={[
            ["Produto", PRODUTOS_CLIENTE[info.produto]], ["Função contratada", FUNCOES_CONTRATADAS[info.funcao_contratada]],
            ["Início do contrato", dataCurta(info.contrato_inicio_em)], ["Renovação do contrato", dataCurta(info.contrato_renovacao_em)],
            ["WhatsApp comercial", info.whatsapp_comercial],
            ["Grupo do projeto", info.link_grupo_projeto && <a href={info.link_grupo_projeto} target="_blank" rel="noopener noreferrer">Abrir o grupo</a>],
            ["Canal preferido", CANAIS_CONTATO[info.canal_preferido]], ["Horário preferido", info.horario_preferido],
            ["Cadência de contato", `A cada ${info.cadencia_contato_dias} ${info.cadencia_contato_dias === 1 ? "dia" : "dias"}`],
            ["Próxima reunião", info.proxima_reuniao_em && dataHora(info.proxima_reuniao_em, fuso)], ["Anotações internas", info.anotacoes_internas],
          ]}/>
          <p className="discreto">Só o Operador e a PM deste cliente mudam estas informações.</p>
        </section>)}
    </>);
}

function FormTime({ id, info, aoSalvar }) {
    const { api } = useSuporte();
    const inicial = valoresDe(info);
    const [f, setF] = useState(inicial);
    const [erros, setErros] = useState({});
    const [erro, setErro] = useState(null);
    const [salvando, setSalvando] = useState(false);
    const mudou = CAMPOS_TIME.filter((k) => f[k] !== inicial[k]);
    const campo = (k) => ({ nome: k, value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }), erro: erros[k] });

    async function enviar(e) {
        e.preventDefault();
        setErro(null);
        setErros({});
        setSalvando(true);
        const valor = (k) => (k === "cadencia_contato_dias" ? Number(f[k]) : !f[k].trim() ? null : k === "proxima_reuniao_em" ? new Date(f[k]).toISOString() : f[k].trim());
        try {
            aoSalvar(await clientesApi.editarInformacoes(api, id, Object.fromEntries(mudou.map((k) => [k, valor(k)]))));
        }
        catch (x) {
            if (CAMPOS_TIME.includes(x?.campo))
                setErros({ [x.campo]: x.message });
            else
                setErro(x);
        }
        finally {
            setSalvando(false);
        }
    }

    const escolha = (k, rotulo, opcoes) => (<label className="campo"><span>{rotulo}</span>
        <select value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}>
          <option value="">Escolha…</option>{Object.entries(opcoes).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select></label>);

    return (<form className="cartao" onSubmit={enviar} noValidate>
      <h2>Contrato e contato</h2>
      <div className="ficha-form">
        {escolha("produto", "Produto", PRODUTOS_CLIENTE)}
        {escolha("funcao_contratada", "Função contratada", FUNCOES_CONTRATADAS)}
        <CampoFicha rotulo="Início do contrato" type="date" {...campo("contrato_inicio_em")}/>
        <CampoFicha rotulo="Renovação do contrato" type="date" {...campo("contrato_renovacao_em")}/>
        <CampoFicha rotulo="WhatsApp comercial" type="tel" placeholder="(11) 99999-0000" {...campo("whatsapp_comercial")}/>
        <CampoFicha rotulo="Link do grupo do projeto" type="url" placeholder="https://" {...campo("link_grupo_projeto")}/>
        {escolha("canal_preferido", "Canal preferido", CANAIS_CONTATO)}
        <CampoFicha rotulo="Horário preferido" placeholder="Ex.: manhã, até 11h" maxLength={120} {...campo("horario_preferido")}/>
        <CampoFicha rotulo="Cadência de contato (dias)" type="number" min={1} max={90} dica="Passou disso sem contato, o cliente entra em Atenção." {...campo("cadencia_contato_dias")}/>
        <CampoFicha rotulo="Próxima reunião" type="datetime-local" {...campo("proxima_reuniao_em")}/>
        <label className="campo ficha-form-largo"><span>Anotações internas</span>
          <textarea rows={4} maxLength={5000} value={f.anotacoes_internas} onChange={(e) => setF({ ...f, anotacoes_internas: e.target.value })}/>
          <small className="discreto">O cliente nunca vê estas anotações.</small></label>
      </div>
      <MensagemErro erro={erro}/>
      <div className="acoes"><button type="submit" className="botao-principal" disabled={salvando || !mudou.length}>{salvando ? "Salvando…" : "Salvar informações"}</button></div>
    </form>);
}

// ---------------------------------------------------------------- contato e suporte

function AbaSuporte({ ficha: { cliente, checklist, linha_do_tempo, pessoas, pode_editar }, fuso, ir, comContatos, aoMarcar }) {
    const pessoa = pessoas.find((p) => p.ativo);
    const destino = (ev) => (ev.chamado_id ? { nome: "detalhe", id: ev.chamado_id } : ev.contato_id ? { nome: "contatos", contato: ev.contato_id } : null);
    return (<>
      <section className="cartao">
        <div className="cli-secao-topo"><h2>Situação</h2>
          <span className="acoes">
            {comContatos && pode_editar && pessoa && <button type="button" className="botao-neutro" onClick={() => ir({ nome: "contatos", novo: { cliente_id: pessoa.id } })}><MessageCircle size={16} strokeWidth={1.5} aria-hidden="true"/> Novo contato</button>}
            {cliente.ativa && <button type="button" className="botao-neutro" onClick={() => ir({ nome: "abrir", empresaId: cliente.id })}><Ticket size={16} strokeWidth={1.5} aria-hidden="true"/> Abrir chamado</button>}
          </span>
        </div>
        <p className="cli-saude"><SituacaoCliente linha={cliente} todos/></p>
        <dl className="ficha-numeros">
          <div><dt>Chamados abertos</dt><dd>{cliente.chamados_abertos}</dd></div>
          <div><dt>Contatos abertos</dt><dd>{cliente.contatos_abertos}</dd></div>
          <div><dt>Último contato</dt><dd className="cli-numero-texto">{cliente.ultimo_contato_em ? relativo(cliente.ultimo_contato_em) : "Nenhum"}</dd></div>
        </dl>
      </section>
      <section className="cartao">
        <h2>Entrada do cliente</h2>
        <ul className="cli-checklist">
          {checklist.map((i) => (<li key={i.item}>
              <label className="campo-check"><input type="checkbox" checked={i.feito} disabled={i.automatico || !pode_editar} onChange={(e) => aoMarcar(i.item, e.target.checked)}/> {i.rotulo}</label>
              <small className="discreto">{i.automatico ? "Automático" : i.feito_em ? `${i.feito_por ?? "Time"}, ${dataCurta(i.feito_em)}` : "Marcado pelo time"}</small>
            </li>))}
        </ul>
      </section>
      <section className="cartao">
        <h2>Linha do tempo</h2>
        {linha_do_tempo.length === 0 && <p className="discreto">Nada aconteceu ainda.</p>}
        <ol className="cli-tempo">
          {linha_do_tempo.map((ev, k) => {
            const t = destino(ev);
            return (<li key={k}>
              <time dateTime={ev.em} className="discreto">{dataHora(ev.em, fuso)}</time>
              {t ? <button type="button" className="botao-link" onClick={() => ir(t)}>{ev.texto}</button> : <span>{ev.texto}</span>}
            </li>);
          })}
        </ol>
      </section>
    </>);
}

// ---------------------------------------------------------------- pessoas

function AbaPessoas({ ficha: { cliente, pessoas, convites }, fuso, convida, aoConvidar }) {
    const [convidando, setConvidando] = useState(false);
    const [criado, setCriado] = useState(null);
    return (<>
      <ConviteCriado convite={criado}/>
      {convidando && <FormConvite titulo="Convidar outra pessoa" empresaFixa={cliente} aoCancelar={() => setConvidando(false)}
          aoCriar={(v) => { setConvidando(false); setCriado(v); aoConvidar(); }}/>}
      <section className="cartao">
        <div className="cli-secao-topo"><h2>Quem tem acesso</h2>
          {convida && !convidando && <button type="button" className="botao-neutro" onClick={() => { setCriado(null); setConvidando(true); }}><Plus size={16} strokeWidth={1.5} aria-hidden="true"/> Convidar outra pessoa</button>}
        </div>
        {pessoas.length === 0 && <p className="discreto">Ninguém desta empresa entrou ainda.</p>}
        <ul className="cli-pessoas">
          {pessoas.map((p) => (<li key={p.id}>
              <span><strong>{p.nome}</strong>{p.cargo_na_empresa && <span className="discreto"> · {p.cargo_na_empresa}</span>}<small>{[p.email, p.telefone].filter(Boolean).join(" · ")}</small></span>
              <span className="cli-pessoa-acesso">{p.ativo ? <small>{p.ultimo_acesso_em ? `Último acesso ${relativo(p.ultimo_acesso_em)}` : "Ainda não acessou"}</small> : <span className="etiqueta status-fechado">Inativa</span>}</span>
            </li>))}
        </ul>
      </section>
      {convites.length > 0 && (<section className="cartao">
          <h2>Convites pendentes</h2>
          <ul className="cli-pessoas">
            {convites.map((v) => (<li key={v.id}>
                <span><strong>{v.nome ?? v.email}</strong><small>{v.email}</small><EmailVoltou motivo={v.email_devolvido_motivo}/></span>
                <small className="cli-pessoa-acesso"><Send size={12} strokeWidth={1.5} aria-hidden="true"/> Vence em {dataHora(v.expira_em, fuso)}</small>
              </li>))}
          </ul>
        </section>)}
    </>);
}
