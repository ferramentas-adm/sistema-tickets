// Administração: usuários e acessos, papéis e permissões, estrutura dos chamados, atendimento online
// (chat, chatbots, equipe e pausas), canais, integrações e auditoria (submenu).
import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { rotuloPapel } from "../../../compartilhado/acesso.js";
import { PERMS_ADMINISTRACAO, PERMS_SO_OPERADOR } from "../../../compartilhado/permissoes.js";
import { PERMISSOES } from "../api/tiposSistema";
import { Aviso, Cabecalho, Carregando, MensagemErro } from "../componentes/comuns";
import { MenuPopover } from "../componentes/MenuPopover";
import { useCarregar, useSuporte } from "../contexto";
import { Configuracoes } from "../telas/operador/Configuracoes";
import { dataHora, relativo } from "../util/formato";
import { AssuntosContato } from "./AssuntosContato";
import { EquipeChat } from "./Chat";
import { Distribuicao } from "./Distribuicao";
import { EmailsRecusados } from "./EmailsRecusados";
import { Icone } from "./icones";
import { Chatbots } from "./Satisfacao";
import { AcessosClientes } from "./AcessosClientes";
import { FichaConta } from "./FichaEmpresa";
import { ModeloPastas } from "./ModeloPastas";

const FUSO = "America/Sao_Paulo";

/** Executa uma ação e mostra o resultado. */
/** `rodar` devolve se deu certo: quem limpa ou fecha o formulário espera por isso, para não perder o que foi digitado. */
function useAcao(depois) {
    const [erro, setErro] = useState(null);
    const [ok, setOk] = useState(null);
    async function rodar(fn, msg = "Alterações salvas.") {
        setErro(null);
        setOk(null);
        try {
            const r = await fn();
            setOk(typeof msg === "function" ? msg(r) : msg);
            depois?.();
            return true;
        }
        catch (e) {
            setErro(e);
            return false;
        }
    }
    return { rodar, feedback: <><MensagemErro erro={erro}/><Aviso texto={ok} tipo="sucesso"/></> };
}

function Chave({ rotulo, valor, onChange, ajuda }) {
    return (<label className="chave">
      <input type="checkbox" role="switch" checked={valor} onChange={(e) => onChange(e.target.checked)}/>
      <span className="chave-trilho" aria-hidden="true"/>
      <span>{rotulo}{ajuda && <small className="discreto"> — {ajuda}</small>}</span>
    </label>);
}

// ---------------------------------------------------------------- equipe

// ---------------------------------------------------------------- convites (login autônomo)

/** O que o cargo responde, em palavras (decisão 0021). */
const respondeTexto = (g) => [g.atende_contatos && "contatos", g.atende_chamados && "chamados"].filter(Boolean).join(" e ") || "nada";

/** Caixas de cargos, com o que cada cargo responde. */
function EscolhaCargos({ cargos, valor, onChange }) {
    return (<fieldset><legend>Cargos (o que a pessoa responde)</legend>
      {cargos.map((g) => (<label key={g.id} className="campo-check">
          <input type="checkbox" checked={valor.includes(g.id)} onChange={(e) => onChange(e.target.checked ? [...valor, g.id] : valor.filter((x) => x !== g.id))}/>
          <span>{g.nome} <small className="discreto">responde {respondeTexto(g)}</small></span>
        </label>))}
    </fieldset>);
}

/** Os dois tipos de usuário que o Operador cria. `atende` diz quais cargos entram em cada um. */
const TIPOS_USUARIO = [
    { id: "colaborador", icone: "contatos", atende: "atende_contatos", titulo: "Colaborador", texto: "Responde os contatos dos clientes: Project Manager, Auditoria, TI ou Analista de CRM." },
    { id: "encarregado", icone: "chamados", atende: "atende_chamados", titulo: "Encarregado dos chamados", texto: "Recebe, responde e resolve os chamados dos clientes." },
];

/**
 * Novo usuário, em duas opções: Colaborador ou Encarregado dos chamados. As duas mandam o mesmo convite por e-mail
 * (link de 7 dias, papel de Colaborador); muda só o cargo. Quando a opção tem um cargo só, ele já vai marcado.
 */
function NovoUsuario({ cargos, aoMudar, aoCriarSso }) {
    const { api } = useSuporte();
    const lista = useCarregar(() => api.get("/equipe/convites"), []);
    const [novo, setNovo] = useState(null);
    const [criado, setCriado] = useState(null);
    const [copiado, setCopiado] = useState(false);
    const [enviando, setEnviando] = useState(false);
    const { rodar, feedback } = useAcao(() => { lista.recarregar(); aoMudar?.(); });
    const podeConvidar = !!lista.dados?.papeis_convidaveis.length;
    const pendentes = (lista.dados?.dados ?? []).filter((c) => c.situacao === "pendente");
    const cargosDo = (tipo) => cargos.filter((g) => g[tipo.atende]);
    const tipo = TIPOS_USUARIO.find((t) => t.id === novo?.tipo);
    const opcoes = tipo ? cargosDo(tipo) : [];
    // Trocar de opção no meio não apaga o nome e o e-mail já digitados.
    function escolher(t) {
        const doTipo = cargosDo(t);
        setCriado(null);
        setNovo({ nome: novo?.nome ?? "", email: novo?.email ?? "", tipo: t.id, cargo_ids: doTipo.length === 1 ? [doTipo[0].id] : [] });
    }
    async function convidar(e) {
        e.preventDefault();
        setCopiado(false);
        setEnviando(true);
        await rodar(async () => {
            setCriado(await api.post("/equipe/convites", { nome: novo.nome, email: novo.email, cargo_ids: novo.cargo_ids }));
            setNovo(null);
        }, null);
        setEnviando(false);
    }
    if (lista.erro)
        return <MensagemErro erro={lista.erro}/>;
    return (<>
      <section className="cartao">
        <header className="cartao-topo">
          <div><h2>Novo usuário</h2><p className="discreto">Escolha o que a pessoa vai fazer. Ela recebe um convite por e-mail e cria a própria senha.</p></div>
        </header>
        {feedback}
        {criado && (<div className="aviso aviso-info convite-criado" role="status">
            <span>{criado.email_enviado ? `Convite enviado para ${criado.email}. Se preferir, mande o link:` : `O e-mail não foi enviado (envio desligado). Mande o link para ${criado.email}:`}</span>
            <input readOnly value={criado.link} aria-label="Link do convite" onFocus={(e) => e.target.select()}/>
            <button type="button" className="botao-secundario pequeno" onClick={() => navigator.clipboard?.writeText(criado.link).then(() => setCopiado(true))}>{copiado ? "Copiado" : "Copiar link"}</button>
          </div>)}
        {lista.dados && !podeConvidar && <p className="discreto">Só o Operador da conta convida pessoas para a equipe.</p>}
        {podeConvidar && (<div className="tipos-usuario" role="group" aria-label="Tipo de usuário">
            {TIPOS_USUARIO.map((t) => (<button key={t.id} type="button" className="tipo-usuario" aria-pressed={novo?.tipo === t.id} disabled={!cargosDo(t).length || enviando} onClick={() => escolher(t)}>
                <Icone nome={t.icone} tamanho={24}/>
                <span><strong>{t.titulo}</strong><small>{t.texto}</small></span>
              </button>))}
          </div>)}
        {tipo && (<form className="form-novo-usuario" onSubmit={convidar}>
            <div className="linha-campos">
              <label className="campo"><span>Nome</span><input key={tipo.id} autoFocus required pattern=".*\S.*" title="Informe o nome da pessoa." value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })}/></label>
              <label className="campo"><span>E-mail</span><input type="email" required value={novo.email} onChange={(e) => setNovo({ ...novo, email: e.target.value })}/></label>
            </div>
            {opcoes.length > 1 && (<fieldset><legend>Cargo (marque um ou mais)</legend>
                <div className="linha-campos">{opcoes.map((g) => (<label key={g.id} className="campo-check">
                    <input type="checkbox" checked={novo.cargo_ids.includes(g.id)} onChange={(e) => setNovo({ ...novo, cargo_ids: e.target.checked ? [...novo.cargo_ids, g.id] : novo.cargo_ids.filter((x) => x !== g.id) })}/>
                    <span>{g.nome}</span>
                  </label>))}</div>
              </fieldset>)}
            <p className="discreto">Se a pessoa for responder contatos e chamados, convide por uma das opções e, depois que ela entrar, use Mais, Mudar cargos.</p>
            <div className="acoes"><button type="button" className="botao-neutro" onClick={() => setNovo(null)}>Cancelar</button><button type="submit" className="botao-principal" disabled={enviando || !novo.cargo_ids.length || !novo.nome.trim()}>{enviando ? "Enviando..." : "Enviar convite"}</button></div>
          </form>)}
        {podeConvidar && !tipo && <p className="discreto tipo-usuario-sso">A pessoa entra pelo Silva Connect? <button type="button" className="botao-link" onClick={aoCriarSso}>Criar usuário do Silva Connect (SSO)</button></p>}
      </section>
      {pendentes.length > 0 && (<section className="cartao">
          <header className="cartao-topo"><div><h2>Convites aguardando resposta</h2><p className="discreto">Estas pessoas ainda não aceitaram. O link vale por 7 dias.</p></div></header>
          <div className="tabela-rolagem"><table className="tabela">
            <thead><tr><th>Pessoa</th><th>Cargo</th><th>Convidado por</th><th>Vale até</th><th /></tr></thead>
            <tbody>{pendentes.map((c) => (<tr key={c.id}><td>{c.nome ? <><strong>{c.nome}</strong><br /></> : null}<small className="discreto">{c.email}</small></td><td>{c.cargos?.map((g) => g.nome).join(", ") || rotuloPapel(c.papel)}</td>
                <td className="discreto">{c.convidado_por ?? "—"}</td><td className="discreto">{dataHora(c.expira_em, FUSO)}</td>
                <td><button type="button" className="botao-link perigo" onClick={() => { setCriado(null); rodar(() => api.apagar(`/equipe/convites/${c.id}`), "Convite cancelado. O link deixou de funcionar."); }}>Cancelar convite</button></td></tr>))}</tbody>
          </table></div>
        </section>)}
    </>);
}

export function Equipe() {
    const { api, me, ir, temModulo } = useSuporte();
    // Login autônomo (convites, desvincular, Operador): só com a API real que oferece o módulo.
    // O papel "Dono" (código e API) aparece nas telas como "Operador" (rotuloPapel).
    const acesso = !me.demonstracao && !!me.modulos?.includes("acesso");
    const souDono = me.papel === "Dono";
    const convida = acesso && souDono;
    const comChat = temModulo("chat");
    async function desvincular(u) {
        if (!window.confirm(`Desvincular ${u.nome} da empresa? A pessoa perde o acesso e fica livre para entrar na equipe de outra empresa.`))
            return;
        await rodar(() => api.post(`/equipe/${u.id}/desvincular`, {}), ({ chamados_devolvidos: n, empresas_sem_pm: semPm }) => [
            "Pessoa desvinculada.", n > 0 && `${n === 1 ? "1 chamado aberto voltou" : `${n} chamados abertos voltaram`} para a distribuição.`,
            semPm.length > 0 && `Sem PM agora: ${semPm.map((e) => e.nome).join(", ")}. Defina a nova PM na aba Clientes.`,
        ].filter(Boolean).join(" "));
    }
    async function transferirDono(u) {
        if (!window.confirm(`Transferir o papel de Operador para ${u.nome}? Você passa a ser Colaborador e deixa de fazer a gestão.`))
            return;
        await rodar(async () => {
            await api.post("/equipe/transferir-dono", { usuario_id: u.id });
            location.reload(); // o seu papel mudou: recarrega o menu e as permissões
        }, "Papel de Operador transferido.");
    }
    const lista = useCarregar(() => api.get("/admin/equipe"), []);
    const filas = useCarregar(() => api.get("/filas"), []);
    // Cargos: o que cada pessoa responde. Só o Operador muda (decisão 0021).
    const cargos = useCarregar(() => api.get("/cargos").catch(() => ({ dados: [] })), []).dados?.dados ?? [];
    const [editando, setEditando] = useState(null);
    const responde = (u, o_que) => u.ativo && u.cargos?.some((g) => cargos.find((x) => x.id === g.id)?.[o_que]);
    const semQuem = (o_que) => cargos.length > 0 && lista.dados && !lista.dados.dados.some((u) => responde(u, o_que));
    const [novo, setNovo] = useState(null);
    const [log, setLog] = useState(null);
    const logs = useCarregar(async () => (log ? (await api.get(`/admin/log-acessos?usuario_id=${log.id}`)).dados : []), [log]);
    const { rodar, feedback } = useAcao(lista.recarregar);
    const abrirSso = () => setNovo({ nome: "", email: "", filas: [] });
    const ST = { online: "Online", pausa: "Em pausa", offline: "Offline" };
    return (<div>
      <div className="secao-topo">
        <div><h2>Usuários e acessos</h2><p className="discreto">{acesso
            ? "Quem trabalha no atendimento. O Operador faz a gestão; cada pessoa entra com o próprio e-mail e responde conforme o cargo."
            : "O Operador faz a gestão; os colaboradores respondem conforme o cargo. O login vem do Silva Connect (SSO); aqui você controla o acesso."}</p></div>
        {!convida && <button type="button" className={acesso ? "botao-secundario" : "botao-principal"} onClick={abrirSso}><Icone nome="mais"/> {acesso ? "Novo usuário (SSO)" : "Novo usuário"}</button>}
      </div>
      {feedback}
      {semQuem("atende_chamados") && <p className="aviso aviso-atencao" role="status">Ninguém da equipe responde chamados. {convida ? "Convide um Encarregado dos chamados aqui embaixo ou dê o cargo a alguém da equipe, em Mais, Mudar cargos." : souDono ? "Dê o cargo Encarregado a alguém, em Mais, Mudar cargos." : "Peça ao Operador para dar o cargo Encarregado a alguém."}</p>}
      {convida && <NovoUsuario cargos={cargos} aoMudar={lista.recarregar} aoCriarSso={abrirSso}/>}
      {editando && (<form className="cartao" onSubmit={(e) => { e.preventDefault(); rodar(async () => { await api.put(`/equipe/${editando.id}/cargos`, { cargo_ids: editando.cargo_ids }); setEditando(null); }, "Cargos atualizados."); }}>
          <h2>Cargos de {editando.nome}</h2>
          <EscolhaCargos cargos={cargos} valor={editando.cargo_ids} onChange={(cargo_ids) => setEditando({ ...editando, cargo_ids })}/>
          <div className="acoes"><button type="button" className="botao-secundario" onClick={() => setEditando(null)}>Cancelar</button><button type="submit" className="botao-principal" disabled={!editando.cargo_ids.length}>Salvar cargos</button></div>
        </form>)}
      {novo && (<form className="cartao" onSubmit={(e) => { e.preventDefault(); rodar(() => api.post("/admin/equipe", novo), "Usuário criado. Ele entra pelo Silva Connect.").then((certo) => certo && setNovo(null)); }}>
          {convida && <h2>Novo usuário do Silva Connect (SSO)</h2>}
          <div className="linha-campos">
            <label className="campo"><span>Nome</span><input value={novo.nome} required onChange={(e) => setNovo({ ...novo, nome: e.target.value })}/></label>
            <label className="campo"><span>E-mail</span><input type="email" value={novo.email} required onChange={(e) => setNovo({ ...novo, email: e.target.value })}/></label>
          </div>
          <fieldset><legend>Filas</legend>{filas.dados?.dados.map((f) => (<label key={f.id} className="campo-check"><input type="checkbox" checked={novo.filas.includes(f.id)} onChange={(e) => setNovo({ ...novo, filas: e.target.checked ? [...novo.filas, f.id] : novo.filas.filter((x) => x !== f.id) })}/> {f.nome}</label>))}</fieldset>
          <div className="acoes"><button type="button" className="botao-secundario" onClick={() => setNovo(null)}>Cancelar</button><button type="submit" className="botao-principal">Criar usuário</button></div>
        </form>)}
      {lista.carregando && !lista.dados && <Carregando />}
      <section className="cartao">
        <header className="cartao-topo"><div><h2>Quem já tem acesso</h2><p className="discreto">Clique no nome para ver os chamados e os tempos da pessoa. Em Mais, mude os cargos ou tire o acesso.</p></div></header>
        <div className="tabela-rolagem"><table className="tabela">
          <thead><tr><th>Nome</th><th>Papel e cargos</th><th>Filas</th><th>Status</th><th className="num">Chamados</th>{comChat && <th className="num">Chats</th>}<th>Último acesso</th><th /></tr></thead>
          <tbody>{lista.dados?.dados.map((u) => (<tr key={u.id} className={u.ativo ? "" : "inativo"}>
              <td><strong><button type="button" className="botao-link" title="Ver chamados, tratativas e tempos" onClick={() => ir({ nome: "atendente", id: u.id })}>{u.nome}</button></strong>{!u.ativo && <span className="etiqueta status-fechado">Desativado</span>}<br /><small className="discreto">{u.email}</small></td>
              <td>{u.papel_nome === "Dono" ? <strong>{rotuloPapel("Dono")}</strong> : rotuloPapel(u.papel_nome)}<br /><small className="discreto">{u.cargos?.map((g) => g.nome).join(", ") || "Sem cargo"}</small></td>
              <td className="discreto">{u.filas.map((id) => filas.dados?.dados.find((f) => f.id === id)?.nome).join(", ") || "—"}</td>
              <td><span className={`ponto-status st-${u.status}`}/> {ST[u.status]}</td>
              <td className="num">{u.chamados_abertos}</td>{comChat && <td className="num">{u.chats_ativos}/{u.limite_chats}</td>}
              <td className="discreto">{u.ultimo_acesso_em ? relativo(u.ultimo_acesso_em) : "—"}</td>
              <td className="celula-menu">
                <MenuPopover rotulo={`Ações de ${u.nome}`} className="botao-secundario pequeno" gatilho={<>Mais <ChevronDown size={14} strokeWidth={1.5} aria-hidden="true"/></>}>{(fechar) => (<>
                    <button type="button" role="menuitem" onClick={() => { fechar(); setLog({ id: u.id, nome: u.nome }); }}>Log de acessos</button>
                    {souDono && u.ativo && cargos.length > 0 && <button type="button" role="menuitem" onClick={() => { fechar(); setEditando({ id: u.id, nome: u.nome, cargo_ids: (u.cargos ?? []).map((g) => g.id) }); }}>Mudar cargos</button>}
                    {filas.dados?.dados.map((f) => (<button key={f.id} type="button" role="menuitem" onClick={() => { fechar(); rodar(() => api.patch(`/admin/equipe/${u.id}`, { filas: u.filas.includes(f.id) ? u.filas.filter((x) => x !== f.id) : [...u.filas, f.id] }), "Filas atualizadas."); }}>
                        {u.filas.includes(f.id) ? "Tirar da fila" : "Colocar na fila"} {f.nome}
                      </button>))}
                    {acesso && souDono && u.ativo && u.papel_nome !== "Dono" && <button type="button" role="menuitem" onClick={() => { fechar(); transferirDono(u); }}>Transferir papel de Operador</button>}
                    {acesso && souDono && u.ativo && u.id !== me.usuario?.id && u.papel_nome !== "Dono" && <button type="button" role="menuitem" className="perigo" onClick={() => { fechar(); desvincular(u); }}>Desvincular da empresa</button>}
                    {u.id !== me.usuario?.id && u.papel_nome !== "Dono" && !(acesso && u.ativo) && <button type="button" role="menuitem" className="perigo" onClick={() => { fechar(); rodar(() => api.patch(`/admin/equipe/${u.id}`, { ativo: !u.ativo }), u.ativo ? "Acesso desativado." : "Acesso reativado."); }}>{u.ativo ? "Desativar acesso" : "Reativar acesso"}</button>}
                  </>)}</MenuPopover>
              </td>
            </tr>))}</tbody>
        </table></div>
      </section>
      {log && (<section className="cartao">
          <header className="cartao-topo"><h2>Acessos de {log.nome}</h2><button type="button" className="botao-link" onClick={() => setLog(null)}>fechar</button></header>
          <TabelaLog dados={logs.dados ?? []}/>
        </section>)}
    </div>);
}

const PERFIL_TEXTO = { gestor: "Operador", atendente: "Colaborador", cliente: "Cliente" };
function TabelaLog({ dados }) {
    return (<div className="tabela-rolagem">
      <table className="tabela">
        <thead><tr><th>Quando</th><th>Usuário</th><th>Ação</th><th>IP</th><th>Dispositivo</th><th>Resultado</th></tr></thead>
        <tbody>{dados.slice(0, 100).map((l) => (<tr key={l.id}><td>{dataHora(l.criado_em, FUSO)}</td><td>{l.usuario_nome} <small className="discreto">({PERFIL_TEXTO[l.perfil] ?? "sem perfil"})</small></td><td>{l.acao}</td><td className="discreto">{l.ip}</td><td className="discreto">{l.dispositivo}</td>
            <td>{l.sucesso ? <span className="etiqueta sla-no_prazo">OK</span> : <span className="etiqueta sla-vencido">Recusado</span>}</td></tr>))}{dados.length === 0 && <tr><td colSpan={6} className="discreto">Nenhum acesso registrado.</td></tr>}</tbody>
      </table>
    </div>);
}

// ---------------------------------------------------------------- papéis

/** Os dois papéis da conta. O do Operador é fixo; do Colaborador, o Operador escolhe o que ele vê e faz, menos a administração. */
export function Papeis() {
    const { api, temModulo } = useSuporte();
    const lista = useCarregar(() => api.get("/admin/papeis"), []);
    const [editando, setEditando] = useState(null);
    const { rodar, feedback } = useAcao(lista.recarregar);
    useEffect(() => { if (!editando && lista.dados)
        setEditando(structuredClone(lista.dados.dados.find((p) => p.nome !== "Dono"))); }, [lista.dados]); // eslint-disable-line react-hooks/exhaustive-deps
    const fixo = editando?.nome === "Dono";
    const permissoes = PERMISSOES.filter((p) => (fixo || !PERMS_SO_OPERADOR.includes(p.chave)) && temModulo(p.modulo));
    const grupos = [...new Set(permissoes.map((p) => p.grupo))];
    return (<div>
      <div className="secao-topo">
        <div><h2>Papéis e permissões</h2><p className="discreto">O Operador faz a gestão da conta. O Colaborador atende: o cargo diz o que ele responde, e aqui você escolhe o que todos os colaboradores veem e podem fazer.</p></div>
      </div>
      {feedback}
      <div className="grade-papeis">
        <ul className="lista-papeis">
          {lista.dados?.dados.map((p) => (<li key={p.id}><button type="button" className={editando?.id === p.id ? "ativo" : ""} onClick={() => setEditando(structuredClone(p))}>
              <strong>{rotuloPapel(p.nome)}</strong><small>{p.usuarios} {p.usuarios === 1 ? "pessoa" : "pessoas"} · {p.permissoes.length} permissões</small>
            </button></li>))}
        </ul>
        {editando && (<section className="cartao">
            <h2>{rotuloPapel(editando.nome)}</h2>
            {fixo
              ? <p className="discreto">O Operador tem todas as permissões, inclusive a administração. Elas não mudam.</p>
              : <p className="discreto">Vale para todos os colaboradores. Responder contatos e chamados depende do cargo, em Usuários e acessos.</p>}
            {grupos.map((g) => (<fieldset key={g} disabled={fixo}><legend>{g}</legend>
                {permissoes.filter((p) => p.grupo === g).map((p) => (<Chave key={p.chave} rotulo={p.rotulo} valor={editando.permissoes.includes(p.chave)} onChange={(v) => setEditando({ ...editando, permissoes: v ? [...editando.permissoes, p.chave] : editando.permissoes.filter((x) => x !== p.chave) })}/>))}
              </fieldset>))}
            {!fixo && <div className="acoes"><button type="button" className="botao-principal" onClick={() => rodar(() => api.put(`/admin/papeis/${editando.id}`, { permissoes: editando.permissoes }), "Permissões salvas. Valem para todos os colaboradores.")}>Salvar permissões</button></div>}
          </section>)}
      </div>
    </div>);
}
const POLITICAS = {
    clientes: { titulo: "Clientes", descricao: "O que o cliente pode ver e fazer no painel.", campos: [
            ["cliente.ver_prazo", "Mostrar a previsão de retorno (prazo) ao cliente"],
            ["cliente.ver_historico_status", "Cliente vê o histórico de status do chamado"],
            ["cliente.pode_encerrar", "Cliente pode encerrar o próprio chamado antes da resolução"],
        ] },
    atendentes: { titulo: "Colaboradores", descricao: "Regras de operação do time.", campos: [
            ["atendente.justificar_prazo_vencido", "Pedir justificativa ao resolver com o prazo vencido (só a equipe vê)"],
            ["atendente.email_ao_ser_atribuido", "Enviar e-mail ao colaborador quando um chamado for atribuído a ele"],
        ] },
    "email-notificacoes": { titulo: "Notificações por e-mail", descricao: "Em quais eventos o cliente recebe e-mail.", campos: [
            ["email.notificar_criacao", "Quando o time abrir um chamado em nome da empresa"],
            ["email.notificar_resposta", "Quando o time responder"],
            ["email.notificar_status", "Quando a situação mudar (aguardando resposta, prazo alterado, encerrado)"],
            ["email.notificar_resolvido", "Quando o chamado for resolvido"],
        ] },
    avaliacao: { titulo: "Avaliação", descricao: "Pesquisa de satisfação ao final do atendimento.", campos: [
            ["avaliacao.chamado_ao_finalizar", "Pedir nota (1 a 5) ao resolver um chamado"],
            ["avaliacao.nps", "Perguntar também o NPS (0 a 10, “recomendaria?”)"],
            ["avaliacao.dias_para_responder", "Dias para o cliente avaliar (0 = sem limite)", "num"],
        ] },
    geral: { titulo: "Geral", descricao: "Demais comportamentos dos chamados.", campos: [
            ["geral.mensagem_finalizacao", "Mensagem que já vem escrita ao resolver", "texto"],
        ] },
};

function PoliticasTela() {
    const { api } = useSuporte();
    const dados = useCarregar(() => api.get("/admin/politicas"), []);
    const [aba, setAba] = useState("clientes");
    const [form, setForm] = useState(null);
    const [filtro, setFiltro] = useState("");
    const { rodar, feedback } = useAcao(dados.recarregar);
    if (!dados.dados)
        return <Carregando />;
    // Só o que mudou vai para a API: uma aba antiga não desfaz o que foi salvo em outra tela.
    const v = { ...dados.dados, ...form };
    const mudar = (chave, x) => setForm({ ...form, [chave]: x });
    const p = POLITICAS[aba];
    return (<div>
      <div className="secao-topo"><div><h2>Políticas de chamados</h2><p className="discreto">Regras de acesso, operação, e-mail e avaliação.</p></div></div>
      <div className="abas" role="tablist">{Object.entries(POLITICAS).map(([k, x]) => <button key={k} type="button" role="tab" aria-selected={aba === k} onClick={() => setAba(k)}>{x.titulo}</button>)}</div>
      <section className="cartao">
        <div className="secao-topo"><p>{p.descricao}</p><input type="search" placeholder="Filtrar opções…" value={filtro} onChange={(e) => setFiltro(e.target.value)}/></div>
        <div className="lista-chaves">
          {p.campos.filter(([, r]) => !filtro || r.toLowerCase().includes(filtro.toLowerCase())).map(([chave, rotulo, tipo]) => {
            const val = v[chave];
            if (!tipo || tipo === "bool")
                return <Chave key={chave} rotulo={rotulo} valor={!!val} onChange={(x) => mudar(chave, x)}/>;
            if (tipo === "num")
                return <label key={chave} className="campo-linha"><span>{rotulo}</span><input type="number" min={0} value={Number(val)} onChange={(e) => mudar(chave, Number(e.target.value))}/></label>;
            if (tipo === "texto")
                return <label key={chave} className="campo"><span>{rotulo}</span><textarea rows={3} value={String(val ?? "")} onChange={(e) => mudar(chave, e.target.value)}/></label>;
            return <label key={chave} className="campo-linha"><span>{rotulo}</span><select value={String(val)} onChange={(e) => mudar(chave, e.target.value)}>{tipo.opcoes.map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select></label>;
        })}
        </div>
        {feedback}
        <div className="acoes"><button type="button" className="botao-principal" disabled={!form} onClick={() => rodar(() => api.put("/admin/politicas", form)).then((certo) => certo && setForm(null))}>Salvar modificações</button>
          <button type="button" className="botao-secundario" disabled={!form} onClick={() => setForm(null)}>Cancelar</button></div>
      </section>
    </div>);
}

// ---------------------------------------------------------------- formulários simples

function FormObjeto({ titulo, descricao, rota, campos }) {
    const { api } = useSuporte();
    const dados = useCarregar(() => api.get(rota), [rota]);
    const [form, setForm] = useState(null);
    const { rodar, feedback } = useAcao(dados.recarregar);
    const v = form ?? dados.dados;
    if (!v)
        return <Carregando />;
    return (<div>
      <div className="secao-topo"><div><h2>{titulo}</h2><p className="discreto">{descricao}</p></div></div>
      <form className="cartao form-config" onSubmit={(e) => { e.preventDefault(); rodar(() => api.put(rota, form)).then((certo) => certo && setForm(null)); }}>
        {campos.map(([k, r, tipo]) => {
            const val = v[k];
            if (tipo === "bool")
                return <Chave key={k} rotulo={r} valor={!!val} onChange={(x) => setForm({ ...v, [k]: x })}/>;
            if (tipo && typeof tipo === "object")
                return <label key={k} className="campo-linha"><span>{r}</span><select value={String(val ?? "")} onChange={(e) => setForm({ ...v, [k]: e.target.value })}>{tipo.opcoes.map(([o, t]) => <option key={o} value={o}>{t}</option>)}</select></label>;
            return (<label key={k} className="campo-linha"><span>{r}</span>
              <input type={tipo === "num" ? "number" : tipo === "cor" ? "color" : tipo === "hora" ? "time" : "text"} value={String(val ?? "")} onChange={(e) => setForm({ ...v, [k]: tipo === "num" ? Number(e.target.value) : e.target.value })}/></label>);
        })}
        {feedback}
        <div className="acoes"><button type="submit" className="botao-principal" disabled={!form}>Salvar modificações</button><button type="button" className="botao-secundario" disabled={!form} onClick={() => setForm(null)}>Cancelar</button></div>
      </form>
    </div>);
}

function ConfigChatTela() {
    const { api } = useSuporte();
    const bots = useCarregar(() => api.get("/chatbots").catch(() => ({ dados: [] })), []);
    return (<>
      <FormObjeto titulo="Personalizar chat" descricao="Botão flutuante do chat no painel do cliente." rota="/admin/chat-config" campos={[
            ["ativo", "Chat ativo no painel do cliente", "bool"], ["titulo", "Título da janela"], ["saudacao", "Saudação"], ["cor", "Cor do botão", "cor"],
            ["posicao", "Posição do botão", { opcoes: [["direita", "Canto inferior direito"], ["esquerda", "Canto inferior esquerdo"]] }],
            ["chatbot_id", "Chatbot de triagem", { opcoes: [["", "Sem chatbot (direto para a fila)"], ...(bots.dados?.dados.map((b) => [b.id, b.nome]) ?? [])] }],
            ["horario_inicio", "Início do atendimento", "hora"], ["horario_fim", "Fim do atendimento", "hora"],
            ["mensagem_offline", "Mensagem fora do horário"], ["limite_chats_por_atendente", "Conversas simultâneas por atendente", "num"], ["avaliacao_ao_final", "Pedir avaliação ao encerrar", "bool"],
        ]}/>
    </>);
}

// ---------------------------------------------------------------- e-mail

function EmailTela() {
    const { api } = useSuporte();
    const [aba, setAba] = useState("config");
    const modelos = useCarregar(() => api.get("/admin/email/modelos"), []);
    const recebidos = useCarregar(() => api.get("/admin/email/recebidos"), [aba]);
    const enviados = useCarregar(() => api.get("/admin/email/enviados"), [aba]);
    const [sim, setSim] = useState({ de: "cliente.novo@exemplo.com", assunto: "Não consigo acessar o painel", corpo: "Desde ontem aparece erro ao entrar." });
    const [editando, setEditando] = useState(null);
    const [resultadoSim, setResultadoSim] = useState(null);
    const { rodar, feedback } = useAcao(() => { recebidos.recarregar(); enviados.recarregar(); modelos.recarregar(); });
    const RES = { chamado_criado: "Chamado criado", resposta_adicionada: "Resposta adicionada", recusado: "Recusado" };
    return (<div>
      <div className="secao-topo"><div><h2>E-mail</h2><p className="discreto">Abrir e responder chamados por e-mail, modelos das notificações e o registro de tudo que entrou e saiu.</p></div></div>
      <div className="abas" role="tablist">
        {[["config", "Caixa de entrada"], ["modelos", "Modelos de e-mail"], ["recebidos", "Log de recebidos"], ["enviados", "Log de enviados"]].map(([k, r]) => <button key={k} type="button" role="tab" aria-selected={aba === k} onClick={() => setAba(k)}>{r}</button>)}
      </div>
      {feedback}
      {aba === "config" && (<>
          <FormObjeto titulo="Endereços" descricao="Na versão real, o e-mail que chega ao endereço de entrada abre ou atualiza chamados (via provedor com webhook de entrada)." rota="/admin/email" campos={[
                ["endereco_entrada", "Endereço de entrada (clientes escrevem para)"], ["remetente_nome", "Nome do remetente"], ["remetente_endereco", "Endereço do remetente"], ["assinatura", "Assinatura"],
            ]}/>
          <section className="cartao">
            <h2>Testar recebimento</h2>
            <p className="discreto">Simula um e-mail chegando. Com “[#número]” no assunto, vira resposta do chamado; sem isso, abre um chamado novo (seguindo as políticas de e-mail).</p>
            <div className="linha-campos">
              <label className="campo"><span>De</span><input value={sim.de} onChange={(e) => setSim({ ...sim, de: e.target.value })}/></label>
              <label className="campo"><span>Assunto</span><input value={sim.assunto} onChange={(e) => setSim({ ...sim, assunto: e.target.value })}/></label>
            </div>
            <label className="campo"><span>Mensagem</span><textarea rows={3} value={sim.corpo} onChange={(e) => setSim({ ...sim, corpo: e.target.value })}/></label>
            <button type="button" className="botao-principal" onClick={async () => {
                const r = await api.post("/admin/email/simular-recebimento", sim);
                setResultadoSim(`${RES[r.resultado]}${r.ticket_numero ? ` · chamado #${r.ticket_numero}` : ""} — ${r.detalhe}`);
                recebidos.recarregar();
                enviados.recarregar();
            }}>Simular e-mail recebido</button>
            <Aviso texto={resultadoSim} tipo="sucesso"/>
          </section>
        </>)}
      {aba === "modelos" && (<section className="cartao">
          <p className="discreto">Variáveis: {"{{cliente_nome}} {{numero}} {{assunto}} {{previsao}} {{mensagem}} {{link}} {{link_avaliacao}}"}</p>
          <ul className="lista-modelos">
            {modelos.dados?.dados.map((m) => (<li key={m.evento}>
                <div className="linha-acoes"><strong>{m.rotulo}</strong><span className="discreto">{m.assunto}</span><span className="espaco"/>
                  <Chave rotulo="Ativo" valor={m.ativo} onChange={(x) => rodar(() => api.put("/admin/email/modelos", { ...m, ativo: x }))}/>
                  <button type="button" className="botao-link" onClick={() => setEditando(editando === m.evento ? null : m.evento)}>{editando === m.evento ? "fechar" : "editar"}</button></div>
                {editando === m.evento && (<form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); rodar(() => api.put("/admin/email/modelos", { ...m, assunto: f.get("assunto"), corpo: f.get("corpo") }), "Modelo salvo."); }}>
                    <label className="campo"><span>Assunto</span><input name="assunto" defaultValue={m.assunto}/></label>
                    <label className="campo"><span>Texto</span><textarea name="corpo" rows={5} defaultValue={m.corpo}/></label>
                    <button type="submit" className="botao-principal">Salvar modelo</button>
                  </form>)}
              </li>))}
          </ul>
        </section>)}
      {aba === "recebidos" && (<div className="tabela-rolagem cartao"><table className="tabela">
          <thead><tr><th>Quando</th><th>De</th><th>Assunto</th><th>Resultado</th><th>Chamado</th></tr></thead>
          <tbody>{recebidos.dados?.dados.map((r) => <tr key={r.id}><td>{dataHora(r.recebido_em, FUSO)}</td><td>{r.de}</td><td>{r.assunto}</td>
            <td><span className={`etiqueta ${r.resultado === "recusado" ? "sla-vencido" : "sla-no_prazo"}`}>{RES[r.resultado]}</span><br /><small className="discreto">{r.detalhe}</small></td><td>{r.ticket_numero ? `#${r.ticket_numero}` : "—"}</td></tr>)}</tbody>
        </table></div>)}
      {aba === "enviados" && (<div className="tabela-rolagem cartao"><table className="tabela">
          <thead><tr><th>Quando</th><th>Para</th><th>Assunto</th><th>Evento</th><th>Situação</th></tr></thead>
          <tbody>{enviados.dados?.dados.map((r) => <tr key={r.id}><td>{dataHora(r.enviado_em, FUSO)}</td><td>{r.para}</td><td>{r.assunto}</td><td className="discreto">{r.evento}</td>
            <td><span className={`etiqueta ${r.status === "falhou" ? "sla-vencido" : r.status === "na_fila" ? "sla-alerta" : "sla-no_prazo"}`}>{r.status === "enviado" ? "Enviado" : r.status === "falhou" ? "Falhou" : "Na fila"}</span></td></tr>)}</tbody>
        </table></div>)}
    </div>);
}

// ---------------------------------------------------------------- API e webhooks

const ESCOPOS = ["chamados:ler", "chamados:escrever", "clientes:escrever", "relatorios:ler", "chat:ler"];
const EVENTOS = ["ticket.criado", "ticket.status_alterado", "ticket.mensagem_publica", "ticket.escalado", "ticket.resolvido", "ticket.fechado", "ticket.sla_alerta", "ticket.sla_vencido", "chat.encerrado", "avaliacao.recebida"];

function ApiTela() {
    const { api } = useSuporte();
    const tokens = useCarregar(() => api.get("/admin/api/tokens"), []);
    const [novo, setNovo] = useState(null);
    const [segredo, setSegredo] = useState(null);
    const { rodar, feedback } = useAcao(tokens.recarregar);
    const base = "https://<seu-servidor>/api/v1";
    return (<div>
      <div className="secao-topo"><div><h2>API</h2><p className="discreto">Integre outras plataformas (Silva Connect, BI, automações). Toda tela do sistema usa esta mesma API.</p></div>
        <button type="button" className="botao-principal" onClick={() => setNovo({ nome: "", escopos: ["chamados:ler"] })}><Icone nome="mais"/> Novo token</button></div>
      {feedback}
      {segredo && <div className="aviso aviso-atencao"><div><strong>Copie o token agora</strong> — ele não aparece de novo (guardamos só o hash):<br /><code className="codigo">{segredo}</code></div><button type="button" className="botao-link" onClick={() => { navigator.clipboard?.writeText(segredo); }}>copiar</button></div>}
      {novo && (<form className="cartao" onSubmit={(e) => { e.preventDefault(); rodar(async () => { const r = await api.post("/admin/api/tokens", novo); setSegredo(r.token); setNovo(null); }, "Token criado."); }}>
          <label className="campo"><span>Nome (para saber quem usa)</span><input value={novo.nome} required onChange={(e) => setNovo({ ...novo, nome: e.target.value })} placeholder="Ex.: Silva Connect produção"/></label>
          <fieldset><legend>Escopos</legend>{ESCOPOS.map((s) => <label key={s} className="campo-check"><input type="checkbox" checked={novo.escopos.includes(s)} onChange={(e) => setNovo({ ...novo, escopos: e.target.checked ? [...novo.escopos, s] : novo.escopos.filter((x) => x !== s) })}/> <code>{s}</code></label>)}</fieldset>
          <div className="acoes"><button type="button" className="botao-secundario" onClick={() => setNovo(null)}>Cancelar</button><button type="submit" className="botao-principal">Gerar token</button></div>
        </form>)}
      <div className="tabela-rolagem cartao"><table className="tabela">
        <thead><tr><th>Nome</th><th>Token</th><th>Escopos</th><th>Último uso</th><th>Situação</th><th /></tr></thead>
        <tbody>{tokens.dados?.dados.map((t) => (<tr key={t.id} className={t.ativo ? "" : "inativo"}><td>{t.nome}</td><td><code>{t.prefixo}…</code></td><td>{t.escopos.map((s) => <code key={s} className="selo-codigo">{s}</code>)}</td>
            <td className="discreto">{t.ultimo_uso_em ? relativo(t.ultimo_uso_em) : "nunca"}</td><td>{t.ativo ? "Ativo" : "Revogado"}</td>
            <td>{t.ativo && <button type="button" className="botao-link perigo" onClick={() => rodar(() => api.apagar(`/admin/api/tokens/${t.id}`), "Token revogado.")}>revogar</button>}</td></tr>))}</tbody>
      </table></div>
      <section className="cartao">
        <h2>Como usar</h2>
        <p>Envie o token no cabeçalho <code>Authorization: Bearer &lt;token&gt;</code>. Base: <code>{base}</code></p>
        <pre className="codigo-bloco">{`curl -X POST ${base}/tickets \\
  -H "Authorization: Bearer tk_live_..." \\
  -H "Content-Type: application/json" \\
  -d '{"categoria_id":"…","empresa_cliente_id":"…","assunto":"WhatsApp desconectou","descricao":"Desde hoje cedo…"}'`}</pre>
        <table className="tabela">
          <thead><tr><th>Método</th><th>Rota</th><th>O que faz</th></tr></thead>
          <tbody>{[
            ["POST", "/tickets", "Abre chamado"], ["GET", "/tickets", "Lista com filtros e paginação"], ["GET", "/tickets/{id}", "Detalhe com mensagens"], ["POST", "/tickets/{id}/mensagens", "Responde ou nota interna"],
            ["POST", "/empresas-clientes", "Sincroniza empresas"], ["POST", "/usuarios", "Sincroniza usuários"], ["GET", "/painel", "Indicadores (KPIs)"], ["GET", "/relatorios/{id}", "Relatório em JSON"],
            ["POST", "/auth/sso", "Troca o JWT do SSO por sessão"], ["GET", "/saude", "Monitoramento"],
        ].map(([m, r, d]) => <tr key={m + r}><td><code>{m}</code></td><td><code>{r}</code></td><td>{d}</td></tr>)}</tbody>
        </table>
        <p className="discreto">Documentação completa: docs/api.md no repositório. Limite: 600 requisições por minuto por conta (configurável).</p>
      </section>
    </div>);
}

function WebhooksTela() {
    const { api } = useSuporte();
    const lista = useCarregar(() => api.get("/admin/webhooks"), []);
    const entregas = useCarregar(() => api.get("/admin/webhooks/entregas"), []);
    const [novo, setNovo] = useState(null);
    const [segredo, setSegredo] = useState(null);
    const { rodar, feedback } = useAcao(() => { lista.recarregar(); entregas.recarregar(); });
    return (<div>
      <div className="secao-topo"><div><h2>Webhooks</h2><p className="discreto">Avise outras plataformas quando algo acontece. Cada envio é assinado (cabeçalho X-Assinatura, HMAC-SHA256) e reenviado em caso de falha.</p></div>
        <button type="button" className="botao-principal" onClick={() => setNovo({ url: "https://", eventos: ["ticket.criado"] })}><Icone nome="mais"/> Novo webhook</button></div>
      {feedback}
      {segredo && <div className="aviso aviso-atencao"><div><strong>Segredo de assinatura</strong> (copie agora): <code className="codigo">{segredo}</code></div></div>}
      {novo && (<form className="cartao" onSubmit={(e) => { e.preventDefault(); rodar(async () => { const r = await api.post("/admin/webhooks", novo); setSegredo(r.segredo); setNovo(null); }, "Webhook criado."); }}>
          <label className="campo"><span>URL (https)</span><input value={novo.url} required onChange={(e) => setNovo({ ...novo, url: e.target.value })}/></label>
          <fieldset><legend>Eventos</legend>{EVENTOS.map((ev) => <label key={ev} className="campo-check"><input type="checkbox" checked={novo.eventos.includes(ev)} onChange={(e) => setNovo({ ...novo, eventos: e.target.checked ? [...novo.eventos, ev] : novo.eventos.filter((x) => x !== ev) })}/> <code>{ev}</code></label>)}</fieldset>
          <div className="acoes"><button type="button" className="botao-secundario" onClick={() => setNovo(null)}>Cancelar</button><button type="submit" className="botao-principal">Criar</button></div>
        </form>)}
      <div className="tabela-rolagem cartao"><table className="tabela">
        <thead><tr><th>URL</th><th>Eventos</th><th>Último envio</th><th /></tr></thead>
        <tbody>{lista.dados?.dados.map((w) => (<tr key={w.id}><td><code>{w.url}</code></td><td>{w.eventos.map((e) => <code key={e} className="selo-codigo">{e}</code>)}</td>
            <td>{w.ultimo_status ? <span className={`etiqueta ${w.ultimo_status < 300 ? "sla-no_prazo" : "sla-vencido"}`}>HTTP {w.ultimo_status}</span> : "—"}</td>
            <td><button type="button" className="botao-link" onClick={() => rodar(async () => { const r = await api.post(`/admin/webhooks/${w.id}/testar`); if (r.status >= 300)
            throw new Error(`O destino respondeu HTTP ${r.status}. Vamos tentar de novo em 1 min, 5 min, 30 min…`); }, "Teste entregue (HTTP 200).")}>testar</button>{" "}
              <button type="button" className="botao-link perigo" onClick={() => rodar(() => api.apagar(`/admin/webhooks/${w.id}`), "Webhook removido.")}>remover</button></td></tr>))}</tbody>
      </table></div>
      <section className="cartao"><h2>Entregas recentes</h2>
        <table className="tabela"><thead><tr><th>Quando</th><th>Evento</th><th>Resposta</th><th className="num">Tentativas</th></tr></thead>
          <tbody>{entregas.dados?.dados.slice(0, 25).map((x) => <tr key={x.id}><td>{dataHora(x.em, FUSO)}</td><td><code>{x.evento}</code></td><td><span className={`etiqueta ${x.status < 300 ? "sla-no_prazo" : "sla-vencido"}`}>HTTP {x.status}</span></td><td className="num">{x.tentativas}</td></tr>)}</tbody></table>
      </section>
    </div>);
}

// ---------------------------------------------------------------- segurança e logs

function ListaSimples({ titulo, descricao, rota, campo, placeholder }) {
    const { api } = useSuporte();
    const lista = useCarregar(() => api.get(rota), [rota]);
    const [valor, setValor] = useState("");
    const [motivo, setMotivo] = useState("");
    const { rodar, feedback } = useAcao(lista.recarregar);
    return (<div>
      <div className="secao-topo"><div><h2>{titulo}</h2><p className="discreto">{descricao}</p></div></div>
      {feedback}
      <form className="filtros-barra" onSubmit={(e) => { e.preventDefault(); rodar(() => api.post(rota, campo === "valor" ? { valor, motivo } : { faixa: valor, descricao: motivo }), "Adicionado.").then((certo) => { if (certo) { setValor(""); setMotivo(""); } }); }}>
        <input value={valor} onChange={(e) => setValor(e.target.value)} placeholder={placeholder} required/>
        <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={campo === "valor" ? "Motivo" : "Descrição"}/>
        <button type="submit" className="botao-secundario">Adicionar</button>
      </form>
      <div className="cartao"><ul className="lista-compacta">
        {lista.dados?.dados.map((x) => <li key={x.id} className="linha-acoes"><code>{x[campo]}</code><span className="discreto">{x.motivo ?? x.descricao}</span><span className="espaco"/><button type="button" className="botao-link perigo" onClick={() => rodar(() => api.apagar(`${rota}/${x.id}`), "Removido.")}>remover</button></li>)}
        {lista.dados?.dados.length === 0 && <li className="discreto">{campo === "faixa" ? "Nenhuma restrição: acesso de qualquer IP." : "Lista vazia."}</li>}
      </ul></div>
    </div>);
}

function Auditoria() {
    const { api } = useSuporte();
    const [aba, setAba] = useState("auditoria");
    const aud = useCarregar(() => api.get("/admin/auditoria"), []);
    const acessos = useCarregar(() => api.get("/admin/log-acessos"), []);
    return (<div>
      <div className="secao-topo"><div><h2>Auditoria e logs</h2><p className="discreto">Tudo que foi alterado nos chamados (imutável) e quem acessou o sistema.</p></div></div>
      <div className="abas" role="tablist"><button type="button" role="tab" aria-selected={aba === "auditoria"} onClick={() => setAba("auditoria")}>Alterações</button><button type="button" role="tab" aria-selected={aba === "acessos"} onClick={() => setAba("acessos")}>Log de acessos</button></div>
      {aba === "auditoria" ? (<div className="tabela-rolagem cartao"><table className="tabela">
          <thead><tr><th>Quando</th><th>Quem</th><th>Chamado</th><th>Ação</th><th>De → Para</th></tr></thead>
          <tbody>{aud.dados?.dados.slice(0, 150).map((x) => <tr key={x.id}><td>{dataHora(x.quando, FUSO)}</td><td>{x.quem}</td><td>{x.chamado ? `#${x.chamado}` : "—"}</td><td>{x.acao}</td><td className="discreto">{x.de || x.para ? `${x.de ?? "—"} → ${x.para ?? "—"}` : ""}</td></tr>)}</tbody>
        </table></div>) : <div className="cartao"><TabelaLog dados={acessos.dados?.dados ?? []}/></div>}
    </div>);
}

export function Administracao({ secao }) {
    const { pode: podePerm, navegar, temModulo, me } = useSuporte();
    // Seção só aparece se o papel tiver a permissão e o back-end já oferecer o módulo.
    const MODULO_DA_SECAO = {
        conta: "conta", inativos: "conta", politicas: "politicas", distribuicao: "distribuicao",
        chat: "chat", chatbots: "chatbots", email: "email", api: "api", webhooks: "webhooks",
        blacklist: "seguranca_avancada", ips: "seguranca_avancada", equipe: "equipe", papeis: "papeis", auditoria: "auditoria", "acessos-clientes": "acesso",
    };
    const [busca, setBusca] = useState("");
    const grupos = [
        // Ficha da conta assinante com o CNPJ e os dados da Receita (GET /conta: só o Operador, papel Dono).
        { titulo: "Sua empresa", secoes: [{ id: "conta", rotulo: "Conta", perm: "admin.conta", render: () => <FichaConta /> }] },
        { titulo: "Chamados", secoes: [
                { id: "politicas", rotulo: "Políticas de chamados", perm: "admin.conta", render: () => <PoliticasTela /> },
                { id: "distribuicao", rotulo: "Distribuição", perm: "admin.estrutura", render: () => <Distribuicao /> },
                { id: "chat-equipe", rotulo: "Equipe e pausas", perm: "chat.supervisionar", render: () => <EquipeChat /> },
                { id: "inativos", rotulo: "Chamados inativos", perm: "admin.estrutura", render: () => <FormObjeto titulo="Chamados inativos" descricao="Encerramento automático de chamados parados." rota="/admin/inativos" campos={[["ativo", "Encerrar chamados parados automaticamente", "bool"], ["aguardando_cliente_dias", "“Aguardando cliente” sem resposta por (dias úteis)", "num"], ["resolvido_dias", "“Resolvido” sem confirmação por (dias corridos)", "num"]]}/> },
                { id: "filas", rotulo: "Filas e membros", perm: "admin.estrutura", render: () => <Configuracoes abaInicial="filas" semAbas/> },
                { id: "categorias", rotulo: "Categorias", perm: "admin.estrutura", render: () => <Configuracoes abaInicial="categorias" semAbas/> },
                { id: "geral", rotulo: "Configurações gerais", perm: "admin.estrutura", render: () => <Configuracoes abaInicial="geral" semAbas/> },
            ] },
        { titulo: "Horários e SLA", secoes: [
                { id: "sla", rotulo: "Prazos (SLA)", perm: "admin.estrutura", render: () => <Configuracoes abaInicial="sla" semAbas/> },
                { id: "calendarios", rotulo: "Turnos e feriados", perm: "admin.estrutura", render: () => <Configuracoes abaInicial="calendarios" semAbas/> },
            ] },
        { titulo: "Atendimento online", secoes: [
                { id: "chat", rotulo: "Personalizar chat", perm: "admin.estrutura", render: () => <ConfigChatTela /> },
                { id: "chatbots", rotulo: "Chatbots", perm: "chatbot.editar", render: () => <Chatbots /> },
            ] },
        // Sem permissão própria: vale para quem já acessa a Administração.
        { titulo: "Contatos", secoes: [{ id: "assuntos-contato", rotulo: "Assuntos de contato", render: () => <AssuntosContato /> }] },
        { titulo: "Canais de comunicação", secoes: [
                { id: "email", rotulo: "E-mail", perm: "admin.conta", render: () => <EmailTela /> },
                { id: "emails-recusados", rotulo: "E-mails recusados", perm: "admin.conta", soDono: true, render: () => <EmailsRecusados /> },
            ] },
        { titulo: "Integrações", secoes: [
                { id: "api", rotulo: "API e tokens", perm: "admin.conta", render: () => <ApiTela /> },
                { id: "webhooks", rotulo: "Webhooks", perm: "admin.conta", render: () => <WebhooksTela /> },
            ] },
        { titulo: "Segurança e acessos", secoes: [
                { id: "equipe", rotulo: "Usuários e acessos", perm: "admin.equipe", render: () => <Equipe /> },
                { id: "papeis", rotulo: "Papéis e permissões", perm: "admin.equipe", render: () => <Papeis /> },
                { id: "acessos-clientes", rotulo: "Acessos de clientes", perm: "clientes.editar", render: () => <AcessosClientes /> },
                { id: "blacklist", rotulo: "Lista de bloqueio", perm: "admin.conta", render: () => <ListaSimples titulo="Lista de bloqueio" descricao="E-mails e domínios que não podem abrir chamados por e-mail." rota="/admin/blacklist" campo="valor" placeholder="email@dominio.com ou dominio.com"/> },
                { id: "ips", rotulo: "IPs de acesso", perm: "admin.conta", render: () => <ListaSimples titulo="IPs de acesso do time" descricao="Se a lista tiver itens, o time só acessa a partir dessas faixas." rota="/admin/ips" campo="faixa" placeholder="177.10.0.0/16"/> },
            ] },
        // Meus documentos: modelo de pastas de todas as empresas clientes (só o Operador, papel Dono).
        { titulo: "Documentos", secoes: [{ id: "modelo-pastas", rotulo: "Modelo de pastas", perm: "admin.conta", soDono: true, render: () => <ModeloPastas /> }] },
        { titulo: "Auditoria e logs", secoes: [{ id: "auditoria", rotulo: "Auditoria e acessos", perm: "admin.logs", render: () => <Auditoria /> }] },
    ];
    const soDono = new Set(grupos.flatMap((g) => g.secoes).filter((s) => s.soDono).map((s) => s.id));
    const pode = (perm, id) => (perm ? podePerm(perm) : PERMS_ADMINISTRACAO.some(podePerm)) && temModulo(id ? MODULO_DA_SECAO[id] : undefined) && (!soDono.has(id) || me.papel === "Dono");
    const visiveis = grupos.map((g) => ({ ...g, secoes: g.secoes.filter((s) => pode(s.perm, s.id) && (!busca || `${g.titulo} ${s.rotulo}`.toLowerCase().includes(busca.toLowerCase()))) })).filter((g) => g.secoes.length);
    const atual = grupos.flatMap((g) => g.secoes).find((s) => s.id === secao && pode(s.perm, s.id)) ?? visiveis[0]?.secoes[0];
    return (<div className="pagina">
      <Cabecalho titulo="Configurações"/>
      <div className="admin-layout">
        <nav className="admin-nav" aria-label="Seções de configuração">
          <input type="search" placeholder="Buscar configuração…" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar configuração"/>
          {visiveis.map((g) => (<div key={g.titulo} className="admin-nav-grupo">
              <span className="menu-secao-titulo">{g.titulo}</span>
              {g.secoes.map((s) => <button key={s.id} type="button" className={`menu-item ${atual?.id === s.id ? "ativo" : ""}`} aria-current={atual?.id === s.id ? "page" : undefined} onClick={() => navegar({ nome: "admin", secao: s.id })}>{s.rotulo}</button>)}
            </div>))}
        </nav>
        <div className="admin-conteudo">{atual ? atual.render() : <p className="discreto">Seu papel não tem acesso às configurações.</p>}</div>
      </div>
    </div>);
}

