// Administração: usuários e acessos, papéis e permissões, estrutura dos chamados, atendimento online
// (chat, chatbots, equipe e pausas), canais, integrações e auditoria (submenu).
import { ChevronDown } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { rotuloPapel } from "../../../compartilhado/acesso.js";
import { PERMS_ADMINISTRACAO } from "../../../compartilhado/permissoes.js";
import { PERMISSOES } from "../api/tiposSistema";
import { Aviso, Cabecalho, Carregando, MensagemErro } from "../componentes/comuns";
import { useCarregar, useSuporte } from "../contexto";
import { Configuracoes } from "../telas/gestor/Configuracoes";
import { dataHora, relativo } from "../util/formato";
import { AssuntosContato } from "./AssuntosContato";
import { EquipeChat } from "./Chat";
import { Distribuicao } from "./Distribuicao";
import { Icone } from "./icones";
import { Chatbots } from "./Satisfacao";
import { AcessosClientes } from "./Clientes";
import { FichaConta } from "./FichaEmpresa";
import { ModeloPastas } from "./ModeloPastas";

const FUSO = "America/Sao_Paulo";

/** Executa uma ação e mostra o resultado. */
function useAcao(depois) {
    const [erro, setErro] = useState(null);
    const [ok, setOk] = useState(null);
    async function rodar(fn, msg = "Alterações salvas.") {
        setErro(null);
        setOk(null);
        try {
            await fn();
            setOk(msg);
            depois?.();
        }
        catch (e) {
            setErro(e);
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

const SITUACAO_CONVITE = { pendente: "Pendente", aceito: "Aceito", revogado: "Revogado", vencido: "Vencido" };

/** Convites de equipe por e-mail (link de 7 dias). Só o Operador da conta (papel Dono) convida, para qualquer papel abaixo dele. */
function Convites({ cargos, aoMudar }) {
    const { api } = useSuporte();
    const lista = useCarregar(() => api.get("/equipe/convites"), []);
    const [novo, setNovo] = useState(null);
    const [criado, setCriado] = useState(null);
    const [copiado, setCopiado] = useState(false);
    const { rodar, feedback } = useAcao(() => { lista.recarregar(); aoMudar?.(); });
    const papeis = lista.dados?.papeis_convidaveis ?? [];
    const pendentes = (lista.dados?.dados ?? []).filter((c) => c.situacao === "pendente");
    async function convidar(e) {
        e.preventDefault();
        setCriado(null);
        setCopiado(false);
        await rodar(async () => {
            const r = await api.post("/equipe/convites", novo);
            setCriado(r);
            setNovo(null);
        }, "Convite criado.");
    }
    if (lista.erro)
        return <MensagemErro erro={lista.erro}/>;
    return (<section className="cartao">
      <header className="cartao-topo">
        <div><h2>Convites</h2><p className="discreto">A pessoa recebe um link por e-mail, válido por 7 dias. Quem já tem login só entra; quem não tem cria a senha.</p></div>
        {papeis.length > 0 && !novo && <button type="button" className="botao-principal" onClick={() => setNovo({ email: "", nome: "", cargo_ids: [], papel_id: papeis.find((p) => p.nome === "Atendente")?.id ?? papeis[0].id })}><Icone nome="mais"/> Convidar por e-mail</button>}
      </header>
      {feedback}
      {criado && (<div className="aviso aviso-info" role="status">
          <span>{criado.email_enviado ? `Enviamos o convite para ${criado.email}.` : `O e-mail não foi enviado (envio desligado). Mande o link para ${criado.email}:`}</span>
          <input readOnly value={criado.link} aria-label="Link do convite" onFocus={(e) => e.target.select()} style={{ flex: 1 }}/>
          <button type="button" className="botao-secundario pequeno" onClick={() => navigator.clipboard?.writeText(criado.link).then(() => setCopiado(true))}>{copiado ? "Copiado" : "Copiar link"}</button>
        </div>)}
      {novo && (<form onSubmit={convidar}>
          <div className="linha-campos">
          <label className="campo"><span>E-mail</span><input type="email" required value={novo.email} onChange={(e) => setNovo({ ...novo, email: e.target.value })}/></label>
          <label className="campo"><span>Nome (opcional)</span><input value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })}/></label>
          <label className="campo"><span>Papel</span><select value={novo.papel_id} onChange={(e) => setNovo({ ...novo, papel_id: e.target.value })}>{papeis.map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}</select></label>
          </div>
          <EscolhaCargos cargos={cargos} valor={novo.cargo_ids} onChange={(cargo_ids) => setNovo({ ...novo, cargo_ids })}/>
          <div className="acoes"><button type="button" className="botao-secundario" onClick={() => setNovo(null)}>Cancelar</button><button type="submit" className="botao-principal" disabled={!novo.cargo_ids.length}>Enviar convite</button></div>
        </form>)}
      {papeis.length === 0 && <p className="discreto">Só o Operador da conta convida pessoas para a equipe.</p>}
      {pendentes.length > 0 && (<div className="tabela-rolagem"><table className="tabela">
          <thead><tr><th>E-mail</th><th>Papel</th><th>Cargos</th><th>Convidado por</th><th>Vence</th><th>Situação</th><th /></tr></thead>
          <tbody>{pendentes.map((c) => (<tr key={c.id}><td>{c.nome ? <><strong>{c.nome}</strong><br /></> : null}<small className="discreto">{c.email}</small></td><td>{c.papel_rotulo}</td><td className="discreto">{c.cargos?.map((g) => g.nome).join(", ") || "—"}</td>
              <td className="discreto">{c.convidado_por ?? "—"}</td><td className="discreto">{dataHora(c.expira_em, FUSO)}</td><td>{SITUACAO_CONVITE[c.situacao]}</td>
              <td><button type="button" className="botao-link" onClick={() => rodar(() => api.apagar(`/equipe/convites/${c.id}`), "Convite revogado.")}>Revogar</button></td></tr>))}</tbody>
        </table></div>)}
    </section>);
}

export function Equipe() {
    const { api, me, ir } = useSuporte();
    // Login autônomo (convites, desvincular, Operador): só com a API real que oferece o módulo.
    // O papel "Dono" (código e API) aparece nas telas como "Operador" (rotuloPapel).
    const acesso = !me.demonstracao && !!me.modulos?.includes("acesso");
    const souDono = me.papel === "Dono";
    async function desvincular(u) {
        if (!window.confirm(`Desvincular ${u.nome} da empresa? A pessoa perde o acesso e fica livre para entrar na equipe de outra empresa.`))
            return;
        await rodar(() => api.post(`/equipe/${u.id}/desvincular`, {}), "Pessoa desvinculada.");
    }
    async function transferirDono(u) {
        if (!window.confirm(`Transferir o papel de Operador para ${u.nome}? Você passa a ser Gestor.`))
            return;
        await rodar(async () => {
            await api.post("/equipe/transferir-dono", { usuario_id: u.id });
            location.reload(); // o seu papel mudou: recarrega o menu e as permissões
        }, "Papel de Operador transferido.");
    }
    const lista = useCarregar(() => api.get("/admin/equipe"), []);
    const papeis = useCarregar(() => api.get("/admin/papeis"), []);
    const filas = useCarregar(() => api.get("/filas"), []);
    // Cargos: o que cada pessoa responde. Só o Operador muda (decisão 0021).
    const cargos = useCarregar(() => api.get("/cargos").catch(() => ({ dados: [] })), []).dados?.dados ?? [];
    const [editando, setEditando] = useState(null);
    const responde = (u, o_que) => u.ativo && u.cargos?.some((g) => cargos.find((x) => x.id === g.id)?.[o_que]);
    const semQuem = (o_que) => cargos.length > 0 && lista.dados && !lista.dados.dados.some((u) => responde(u, o_que));
    const [menu, setMenu] = useState(null);
    const [novo, setNovo] = useState(null);
    const [log, setLog] = useState(null);
    const logs = useCarregar(async () => (log ? (await api.get("/admin/log-acessos")).dados.filter((l) => l.usuario_nome === log) : []), [log]);
    const { rodar, feedback } = useAcao(lista.recarregar);
    const ST = { online: "Online", pausa: "Em pausa", offline: "Offline" };
    return (<div>
      <div className="secao-topo">
        <div><h2>Usuários e acessos</h2><p className="discreto">{acesso
            ? "Quem atende, com qual papel e em quais filas. Cada pessoa entra com o próprio e-mail e senha; convide pelo e-mail."
            : "Quem atende, com qual papel e em quais filas. O login vem do Silva Connect (SSO); aqui você controla o acesso."}</p></div>
        <button type="button" className={acesso ? "botao-secundario" : "botao-principal"} onClick={() => setNovo({ nome: "", email: "", papel_id: "papel-atendente", filas: [] })}><Icone nome="mais"/> {acesso ? "Novo usuário (SSO)" : "Novo usuário"}</button>
      </div>
      {feedback}
      {semQuem("atende_chamados") && <p className="aviso aviso-atencao" role="status">Ninguém da equipe responde chamados. {souDono ? "Dê o cargo Auditoria ou Responsável a alguém, em Mais, Mudar cargos." : "Peça ao Operador para dar o cargo Auditoria ou Responsável a alguém."}</p>}
      {acesso && souDono && <Convites cargos={cargos} aoMudar={lista.recarregar}/>}
      {editando && (<form className="cartao" onSubmit={(e) => { e.preventDefault(); rodar(async () => { await api.put(`/equipe/${editando.id}/cargos`, { cargo_ids: editando.cargo_ids }); setEditando(null); }, "Cargos atualizados."); }}>
          <h2>Cargos de {editando.nome}</h2>
          <EscolhaCargos cargos={cargos} valor={editando.cargo_ids} onChange={(cargo_ids) => setEditando({ ...editando, cargo_ids })}/>
          <div className="acoes"><button type="button" className="botao-secundario" onClick={() => setEditando(null)}>Cancelar</button><button type="submit" className="botao-principal" disabled={!editando.cargo_ids.length}>Salvar cargos</button></div>
        </form>)}
      {novo && (<form className="cartao" onSubmit={(e) => { e.preventDefault(); rodar(() => api.post("/admin/equipe", novo), "Usuário criado. Ele entra pelo Silva Connect."); setNovo(null); }}>
          <div className="linha-campos">
            <label className="campo"><span>Nome</span><input value={novo.nome} required onChange={(e) => setNovo({ ...novo, nome: e.target.value })}/></label>
            <label className="campo"><span>E-mail</span><input type="email" value={novo.email} required onChange={(e) => setNovo({ ...novo, email: e.target.value })}/></label>
            <label className="campo"><span>Papel</span><select value={novo.papel_id} onChange={(e) => setNovo({ ...novo, papel_id: e.target.value })}>{papeis.dados?.dados.filter((p) => p.nome !== "Dono").map((p) => <option key={p.id} value={p.id}>{rotuloPapel(p.nome)}</option>)}</select></label>
          </div>
          <fieldset><legend>Filas</legend>{filas.dados?.dados.map((f) => (<label key={f.id} className="campo-check"><input type="checkbox" checked={novo.filas.includes(f.id)} onChange={(e) => setNovo({ ...novo, filas: e.target.checked ? [...novo.filas, f.id] : novo.filas.filter((x) => x !== f.id) })}/> {f.nome}</label>))}</fieldset>
          <div className="acoes"><button type="button" className="botao-secundario" onClick={() => setNovo(null)}>Cancelar</button><button type="submit" className="botao-principal">Criar usuário</button></div>
        </form>)}
      {lista.carregando && !lista.dados && <Carregando />}
      <div className="tabela-rolagem cartao">
        <table className="tabela">
          <thead><tr><th>Nome</th><th>Papel</th><th>Cargos</th><th>Filas</th><th>Status</th><th className="num">Chamados</th><th className="num">Chats</th><th>Último acesso</th><th /></tr></thead>
          <tbody>{lista.dados?.dados.map((u) => (<tr key={u.id} className={u.ativo ? "" : "inativo"}>
              <td><strong><button type="button" className="botao-link" title="Ver chamados, tratativas e tempos" onClick={() => ir({ nome: "atendente", id: u.id })}>{u.nome}</button></strong>{!u.ativo && <span className="etiqueta status-fechado">Desativado</span>}<br /><small className="discreto">{u.email}</small></td>
              <td>{u.papel_nome === "Dono" ? <strong>{rotuloPapel("Dono")}</strong> : <select aria-label={`Papel de ${u.nome}`} value={u.papel_id} onChange={(e) => rodar(() => api.patch(`/admin/equipe/${u.id}`, { papel_id: e.target.value }), "Papel alterado.")}>{papeis.dados?.dados.filter((p) => p.nome !== "Dono").map((p) => <option key={p.id} value={p.id}>{rotuloPapel(p.nome)}</option>)}</select>}</td>
              <td className="discreto">{u.cargos?.map((g) => g.nome).join(", ") || "Sem cargo"}</td>
              <td className="discreto">{u.filas.map((id) => filas.dados?.dados.find((f) => f.id === id)?.nome).join(", ") || "—"}</td>
              <td><span className={`ponto-status st-${u.status}`}/> {ST[u.status]}</td>
              <td className="num">{u.chamados_abertos}</td><td className="num">{u.chats_ativos}/{u.limite_chats}</td>
              <td className="discreto">{u.ultimo_acesso_em ? relativo(u.ultimo_acesso_em) : "—"}</td>
              <td className="celula-menu">
                <button type="button" className="botao-secundario pequeno" aria-expanded={menu === u.id} onClick={() => setMenu(menu === u.id ? null : u.id)}>Mais <ChevronDown size={14} strokeWidth={1.5} aria-hidden="true"/></button>
                {menu === u.id && (<div className="menu-flutuante direita" role="menu">
                    <button type="button" role="menuitem" onClick={() => { setMenu(null); setLog(u.nome); }}>Log de acessos</button>
                    {souDono && u.ativo && cargos.length > 0 && <button type="button" role="menuitem" onClick={() => { setMenu(null); setEditando({ id: u.id, nome: u.nome, cargo_ids: (u.cargos ?? []).map((g) => g.id) }); }}>Mudar cargos</button>}
                    {filas.dados?.dados.map((f) => (<button key={f.id} type="button" role="menuitem" onClick={() => { setMenu(null); rodar(() => api.patch(`/admin/equipe/${u.id}`, { filas: u.filas.includes(f.id) ? u.filas.filter((x) => x !== f.id) : [...u.filas, f.id] }), "Filas atualizadas."); }}>
                        {u.filas.includes(f.id) ? "Tirar da fila" : "Colocar na fila"} {f.nome}
                      </button>))}
                    {acesso && souDono && u.ativo && u.papel_nome !== "Dono" && <button type="button" role="menuitem" onClick={() => { setMenu(null); transferirDono(u); }}>Transferir papel de Operador</button>}
                    {acesso && souDono && u.ativo && u.id !== me.usuario?.id && u.papel_nome !== "Dono" && <button type="button" role="menuitem" className="perigo" onClick={() => { setMenu(null); desvincular(u); }}>Desvincular da empresa</button>}
                    {u.id !== me.usuario?.id && u.papel_nome !== "Dono" && !(acesso && u.ativo) && <button type="button" role="menuitem" className="perigo" onClick={() => { setMenu(null); rodar(() => api.patch(`/admin/equipe/${u.id}`, { ativo: !u.ativo }), u.ativo ? "Acesso desativado." : "Acesso reativado."); }}>{u.ativo ? "Desativar acesso" : "Reativar acesso"}</button>}
                  </div>)}
              </td>
            </tr>))}</tbody>
        </table>
      </div>
      {log && (<section className="cartao">
          <header className="cartao-topo"><h2>Acessos de {log}</h2><button type="button" className="botao-link" onClick={() => setLog(null)}>fechar</button></header>
          <TabelaLog dados={logs.dados ?? []}/>
        </section>)}
    </div>);
}

function TabelaLog({ dados }) {
    return (<div className="tabela-rolagem">
      <table className="tabela">
        <thead><tr><th>Quando</th><th>Usuário</th><th>Ação</th><th>IP</th><th>Dispositivo</th><th>Resultado</th></tr></thead>
        <tbody>{dados.slice(0, 100).map((l) => (<tr key={l.id}><td>{dataHora(l.criado_em, FUSO)}</td><td>{l.usuario_nome} <small className="discreto">({l.perfil})</small></td><td>{l.acao}</td><td className="discreto">{l.ip}</td><td className="discreto">{l.dispositivo}</td>
            <td>{l.sucesso ? <span className="etiqueta sla-no_prazo">OK</span> : <span className="etiqueta sla-vencido">Recusado</span>}</td></tr>))}{dados.length === 0 && <tr><td colSpan={6} className="discreto">Nenhum acesso registrado.</td></tr>}</tbody>
      </table>
    </div>);
}

// ---------------------------------------------------------------- papéis

export function Papeis() {
    const { api } = useSuporte();
    const lista = useCarregar(() => api.get("/admin/papeis"), []);
    const [editando, setEditando] = useState(null);
    const { rodar, feedback } = useAcao(lista.recarregar);
    const grupos = useMemo(() => [...new Set(PERMISSOES.map((p) => p.grupo))], []);
    useEffect(() => { if (!editando && lista.dados)
        setEditando(structuredClone(lista.dados.dados[0])); }, [lista.dados]); // eslint-disable-line react-hooks/exhaustive-deps
    return (<div>
      <div className="secao-topo">
        <div><h2>Papéis e permissões</h2><p className="discreto">Cada usuário tem um papel. O papel define o que ele vê no menu e o que pode fazer.</p></div>
        <button type="button" className="botao-secundario" onClick={() => rodar(async () => { const p = await api.post("/admin/papeis", { nome: "Novo papel", permissoes: ["chamados.atender"] }); setEditando(p); }, "Papel criado.")}><Icone nome="mais"/> Novo papel</button>
      </div>
      {feedback}
      <div className="grade-papeis">
        <ul className="lista-papeis">
          {lista.dados?.dados.map((p) => (<li key={p.id}><button type="button" className={editando?.id === p.id ? "ativo" : ""} onClick={() => setEditando(structuredClone(p))}>
              <strong>{rotuloPapel(p.nome)}</strong><small>{p.usuarios} usuário(s) · {p.permissoes.length} permissões</small>
            </button></li>))}
        </ul>
        {editando && (<section className="cartao">
            <div className="linha-campos">
              <label className="campo"><span>Nome</span><input value={editando.sistema ? rotuloPapel(editando.nome) : editando.nome} disabled={editando.sistema} onChange={(e) => setEditando({ ...editando, nome: e.target.value })}/></label>
              <label className="campo"><span>Descrição</span><input value={editando.descricao} onChange={(e) => setEditando({ ...editando, descricao: e.target.value })}/></label>
            </div>
            {grupos.map((g) => (<fieldset key={g}><legend>{g}</legend>
                {PERMISSOES.filter((p) => p.grupo === g).map((p) => (<Chave key={p.chave} rotulo={p.rotulo} valor={editando.permissoes.includes(p.chave)} onChange={(v) => setEditando({ ...editando, permissoes: v ? [...editando.permissoes, p.chave] : editando.permissoes.filter((x) => x !== p.chave) })}/>))}
              </fieldset>))}
            <div className="acoes">
              {!editando.sistema && <button type="button" className="botao-perigo" onClick={() => rodar(() => api.apagar(`/admin/papeis/${editando.id}`), "Papel apagado.").then(() => setEditando(null))}>Apagar papel</button>}
              <span className="espaco"/>
              <button type="button" className="botao-principal" onClick={() => rodar(() => api.put(`/admin/papeis/${editando.id}`, editando), "Permissões salvas. Valem no próximo acesso do usuário.")}>Salvar permissões</button>
            </div>
          </section>)}
      </div>
    </div>);
}
const POLITICAS = {
    clientes: { titulo: "Clientes", descricao: "O que o cliente pode ver e fazer no painel.", campos: [
            ["cliente.exigir_categoria", "Exigir categoria ao abrir chamado"],
            ["cliente.ver_prazo", "Mostrar a previsão de retorno (prazo) ao cliente"],
            ["cliente.ver_historico_status", "Cliente vê o histórico de status do chamado"],
            ["cliente.membros_veem_chamados_da_empresa", "Clientes da mesma empresa veem os chamados uns dos outros"],
            ["cliente.pode_definir_prioridade", "Cliente pode escolher a prioridade ao abrir"],
            ["cliente.pode_encerrar", "Cliente pode encerrar o chamado sem a resolução do time"],
        ] },
    atendentes: { titulo: "Atendentes e gestores", descricao: "Regras de operação do time.", campos: [
            ["atendente.ve_todas_filas", "Atendentes veem chamados de todas as filas (não só das suas)"],
            ["atendente.pode_transferir_chat", "Atendentes podem transferir conversas do chat"],
            ["atendente.pode_encerrar_chamado", "Atendentes podem encerrar chamados (hoje só gestor)"],
            ["atendente.aprovacao_gestor_para_encerrar", "Encerramento manual precisa da aprovação de um gestor"],
            ["atendente.justificar_prazo_vencido", "Exigir justificativa ao resolver com o prazo vencido"],
            ["atendente.email_ao_ser_atribuido", "Enviar e-mail ao atendente quando um chamado for atribuído a ele"],
            ["atendente.cronometro", "Usar cronômetro para registrar o tempo de trabalho"],
        ] },
    "email-chamados": { titulo: "Chamados por e-mail", descricao: "Como e-mails recebidos viram chamados.", campos: [
            ["email.criar_chamado_de_novos_remetentes", "Criar chamado quando chegar e-mail de um remetente novo"],
            ["email.apenas_clientes_cadastrados", "Aceitar e-mails só de clientes cadastrados"],
            ["email.confirmacao_ao_criar", "Enviar e-mail de confirmação para chamados criados por e-mail"],
            ["email.reabrir_fechado_com_resposta", "Resposta por e-mail num chamado fechado reabre o chamado (senão, cria um novo)"],
        ] },
    "email-respostas": { titulo: "Respostas por e-mail", descricao: "Como as respostas por e-mail são reconhecidas.", campos: [
            ["email.usar_copias", "Incluir os endereços em cópia (CC) nas notificações do chamado"],
            ["email.ocultar_copias", "Enviar as cópias como cópia oculta (CCO)"],
        ] },
    "email-notificacoes": { titulo: "Notificações por e-mail", descricao: "Em quais eventos o cliente recebe e-mail.", campos: [
            ["email.notificar_criacao", "Quando o atendente abrir um chamado em nome do cliente"],
            ["email.notificar_resposta", "Quando o atendente responder"],
            ["email.notificar_status", "Quando o status mudar (ex.: aguardando o cliente)"],
            ["email.notificar_resolvido", "Quando o chamado for resolvido"],
            ["email.notificar_reaberto", "Quando o chamado for reaberto"],
        ] },
    avaliacao: { titulo: "Avaliação", descricao: "Pesquisa de satisfação ao final do atendimento.", campos: [
            ["avaliacao.chamado_ao_finalizar", "Pedir nota (1 a 5) ao resolver um chamado"],
            ["avaliacao.chat_ao_finalizar", "Pedir nota ao encerrar um chat"],
            ["avaliacao.nps", "Perguntar também o NPS (0 a 10, “recomendaria?”)"],
            ["avaliacao.dias_para_responder", "Dias para o cliente avaliar", "num"],
        ] },
    reabertura: { titulo: "Reabertura pelo cliente", descricao: "Se e por quanto tempo o cliente pode reabrir.", campos: [
            ["reabertura.permitida", "Cliente pode reabrir chamados resolvidos"],
            ["reabertura.dias", "Prazo para reabrir (dias corridos)", "num"],
        ] },
    geral: { titulo: "Geral", descricao: "Demais comportamentos dos chamados.", campos: [
            ["geral.mascarar_senhas", "Mascarar senhas e chaves digitadas em mensagens"],
            ["geral.remover_avaliacao_ao_reabrir", "Remover a avaliação do cliente ao reabrir"],
            ["geral.anexo_max_mb", "Tamanho máximo de anexo (MB)", "num"],
            ["geral.mensagem_finalizacao", "Mensagem padrão ao resolver", "texto"],
        ] },
};

function PoliticasTela() {
    const { api } = useSuporte();
    const dados = useCarregar(() => api.get("/admin/politicas"), []);
    const [aba, setAba] = useState("clientes");
    const [form, setForm] = useState(null);
    const [filtro, setFiltro] = useState("");
    const { rodar, feedback } = useAcao(dados.recarregar);
    const v = form ?? dados.dados;
    if (!v)
        return <Carregando />;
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
                return <Chave key={chave} rotulo={rotulo} valor={!!val} onChange={(x) => setForm({ ...v, [chave]: x })}/>;
            if (tipo === "num")
                return <label key={chave} className="campo-linha"><span>{rotulo}</span><input type="number" min={0} value={Number(val)} onChange={(e) => setForm({ ...v, [chave]: Number(e.target.value) })}/></label>;
            if (tipo === "texto")
                return <label key={chave} className="campo"><span>{rotulo}</span><textarea rows={3} value={String(val ?? "")} onChange={(e) => setForm({ ...v, [chave]: e.target.value })}/></label>;
            return <label key={chave} className="campo-linha"><span>{rotulo}</span><select value={String(val)} onChange={(e) => setForm({ ...v, [chave]: e.target.value })}>{tipo.opcoes.map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select></label>;
        })}
        </div>
        {feedback}
        <div className="acoes"><button type="button" className="botao-principal" disabled={!form} onClick={() => rodar(() => api.put("/admin/politicas", form)).then(() => setForm(null))}>Salvar modificações</button>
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
      <form className="cartao form-config" onSubmit={(e) => { e.preventDefault(); rodar(() => api.put(rota, form)).then(() => setForm(null)); }}>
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
const EVENTOS = ["ticket.criado", "ticket.status_alterado", "ticket.mensagem_publica", "ticket.escalado", "ticket.resolvido", "ticket.fechado", "ticket.reaberto", "ticket.sla_alerta", "ticket.sla_vencido", "chat.encerrado", "avaliacao.recebida"];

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
      <form className="filtros-barra" onSubmit={(e) => { e.preventDefault(); rodar(() => api.post(rota, campo === "valor" ? { valor, motivo } : { faixa: valor, descricao: motivo }), "Adicionado."); setValor(""); setMotivo(""); }}>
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
        chat: "chat", "chat-equipe": "chat", chatbots: "chatbots", email: "email", api: "api", webhooks: "webhooks",
        blacklist: "seguranca_avancada", ips: "seguranca_avancada", equipe: "equipe", papeis: "papeis", auditoria: "auditoria", "acessos-clientes": "acesso",
    };
    const [busca, setBusca] = useState("");
    const grupos = [
        // Ficha da conta assinante com o CNPJ e os dados da Receita (GET /conta: só o Operador, papel Dono).
        { titulo: "Sua empresa", secoes: [{ id: "conta", rotulo: "Conta", perm: "admin.conta", render: () => <FichaConta /> }] },
        { titulo: "Chamados", secoes: [
                { id: "politicas", rotulo: "Políticas de chamados", perm: "admin.conta", render: () => <PoliticasTela /> },
                { id: "distribuicao", rotulo: "Distribuição", perm: "admin.estrutura", render: () => <Distribuicao /> },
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
                { id: "chat-equipe", rotulo: "Equipe e pausas", perm: "chat.supervisionar", render: () => <EquipeChat /> },
            ] },
        // Sem permissão própria: vale para quem já acessa a Administração.
        { titulo: "Contatos", secoes: [{ id: "assuntos-contato", rotulo: "Assuntos de contato", render: () => <AssuntosContato /> }] },
        { titulo: "Canais de comunicação", secoes: [{ id: "email", rotulo: "E-mail", perm: "admin.conta", render: () => <EmailTela /> }] },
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

