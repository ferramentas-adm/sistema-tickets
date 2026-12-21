// Detalhe do chamado para o time (escopo 11.2). No topo, o resumo grande: o motivo do chamado (o assunto que o
// cliente escreveu, o mesmo da lista de Chamados), a descrição inteira, o que ele preencheu e as provas; ao lado,
// a situação, o prazo, o responsável, quem pediu, o CNPJ e o e-mail de origem, só para ler. Os selos (prioridade,
// cliente top e aberto por e-mail) ficam logo abaixo do número.
// Depois, as ações (assumir, passar para outra pessoa, escalar, resolver, encerrar).
// Embaixo, abas: Trâmites (a troca de e-mails, com "Resposta ao cliente" e "Nota interna"), Cliente (quem é, empresa,
// produtos, números e chamados recentes) e Histórico.
import { Image, Paperclip, Video } from "lucide-react";
import { useState } from "react";
import { Aviso, Cabecalho, Carregando, EtiquetaSla, EtiquetaStatus, MensagemErro, TempoCorrendo } from "../../componentes/comuns";
import { prazoPassou } from "../../../../compartilhado/prazos.js";
import { EscreverTramite, itensDoChamado, Tramites } from "../../componentes/conversa";
import { formatarCnpj } from "../../componentes/cnpj";
import { EtiquetaPrioridade, SeloClienteTop, SeloEmail } from "../../componentes/selos";
import { useCarregar, useSuporte } from "../../contexto";
import { dataHora, estadoSla, NIVEIS, NIVEL_TEXTO, nomeNivel, previsao, PRIORIDADE_TEXTO, relativo, STATUS_TEXTO, tamanho, tempoRestante } from "../../util/formato";

const EVENTO_TEXTO = {
    criado: "Chamado aberto", status: "Status", nivel: "Nível", responsavel: "Responsável", prioridade: "Prioridade",
    sla_recalculado: "Prazo recalculado", sla_alerta: "Alerta de prazo", sla_vencido: "Prazo vencido",
    reaberto: "Reaberto", mensagem: "Mensagem",
};

/** Por onde o cliente pediu, em palavras. */
const ORIGEM_TEXTO = { tela: "Portal de suporte", chat: "Chat ao vivo", email: "E-mail", api: "Integração (API)" };

/**
 * Resumo do chamado: o motivo (assunto escrito pelo cliente), a descrição inteira (com as quebras de linha), as
 * informações que ele preencheu (com o nome de cada campo), as provas e a última resposta enviada. Na lateral, os fatos.
 */
function SolicitacaoCliente({ c, categoria }) {
    const { api, fuso } = useSuporte();
    const [erro, setErro] = useState(null);
    const encerradoEm = c.status === "fechado" ? c.fechado_em : c.status === "resolvido" ? c.resolvido_em : null;
    // Provas: anexos enviados pelo cliente (na abertura ou nas respostas dele).
    const doCliente = new Set(c.mensagens.filter((m) => m.autor_perfil === "cliente" || (c.aberto_por && m.autor_id === c.aberto_por.id)).map((m) => m.id));
    const provas = c.anexos.filter((a) => !a.mensagem_id || doCliente.has(a.mensagem_id));
    const ultimaAoCliente = [...c.mensagens].reverse().find((m) => m.tipo === "publica" && m.autor_perfil !== "cliente");
    const respostasDoCliente = c.mensagens.filter((m) => m.tipo === "publica" && doCliente.has(m.id)).length;
    // Nome legível de cada campo extra (o rótulo vem da configuração da categoria).
    const rotulo = (chave) => categoria?.campos_extras_schema.find((s) => s.chave === chave)?.rotulo ?? chave.replaceAll("_", " ");
    const extras = Object.entries(c.campos_extras).filter(([, v]) => v !== "" && v !== null && v !== undefined);
    async function abrir(a) {
        try {
            window.open((await api.get(`/anexos/${a.id}`)).url, "_blank", "noopener");
        }
        catch (e) {
            setErro(e);
        }
    }
    const icone = (a) => { const Tipo = a.tipo_mime.startsWith("image/") ? Image : a.tipo_mime.startsWith("video/") ? Video : Paperclip; return <Tipo size={14} strokeWidth={1.5} aria-hidden="true"/>; };
    const aberto = ["novo", "em_atendimento", "aguardando_cliente"].includes(c.status);
    return (<section className="bloco solicitacao" aria-label="Resumo do chamado">
      <div className="solicitacao-principal">
      <span className="rotulo">Motivo do chamado</span>
      <h2>{c.assunto}</h2>

      <div className="solicitacao-descricao">
        <span className="rotulo">Descrição do cliente, nas palavras dele</span>
        <p className="solicitacao-texto">{c.descricao}</p>
      </div>

      {extras.length > 0 && (<div>
          <span className="rotulo">Informações que o cliente preencheu</span>
          <dl className="campos-extras">
            {extras.map(([k, v]) => <div key={k}><dt>{rotulo(k)}</dt><dd>{v}</dd></div>)}
          </dl>
        </div>)}

      <div className="solicitacao-provas">
        <span className="rotulo">Prints e provas ({provas.length})</span>
        {provas.length ? (<ul className="lista-anexos">
            {provas.map((a) => (<li key={a.id}><button type="button" className="botao-link" onClick={() => abrir(a)}>{icone(a)} {a.nome_arquivo} <span className="discreto">({tamanho(a.tamanho_bytes)})</span></button></li>))}
          </ul>) : <p className="discreto">O cliente não anexou prints nem vídeos.</p>}
      </div>
      <p className="discreto solicitacao-ultima">
        {ultimaAoCliente
            ? <>Última resposta ao cliente: <strong>{ultimaAoCliente.autor_nome}</strong>, {relativo(ultimaAoCliente.criado_em)} ({ultimaAoCliente.email_status ? "portal e e-mail" : "portal"})</>
            : <>Ainda sem resposta ao cliente.</>}
        {respostasDoCliente > 0 && <> · o cliente escreveu {respostasDoCliente} vez{respostasDoCliente > 1 ? "es" : ""} depois de abrir</>}
      </p>
      <MensagemErro erro={erro}/>
      </div>

      <div className="solicitacao-lateral">
        <div className={`relogio ${encerradoEm ? "" : c.sla.vencido ? "critico" : c.sla.alerta ? "atencao" : ""}`} title="Tempo desde a abertura do chamado">
          <span className="rotulo">{encerradoEm ? "Tempo total" : "Em aberto há"}</span>
          <strong><TempoCorrendo desde={c.criado_em} ate={encerradoEm}/></strong>
        </div>
        <dl className="solicitacao-fatos">
          <div><dt>Situação</dt><dd><EtiquetaStatus status={c.status}/></dd></div>
          <div>
            <dt>Prazo</dt>
            <dd>{estadoSla(c) === "concluido" ? <span className="discreto">—</span> : <EtiquetaSla ticket={c} texto={tempoRestante(c)}/>}{c.sla.vence_em && aberto && !c.sla.pausado && <span className="discreto"> vence {previsao(c.sla.vence_em, fuso)}</span>}</dd>
          </div>
          <div><dt>Responsável</dt><dd>{c.responsavel?.nome ?? <span className="discreto">Ninguém ainda</span>}</dd></div>
          <div><dt>Quem pediu</dt><dd>{c.aberto_por?.nome ?? "Sistema (API)"}<span className="discreto"> · {c.empresa_cliente.nome}</span></dd></div>
          {c.empresa_cliente.cnpj && <div><dt>CNPJ</dt><dd>{formatarCnpj(c.empresa_cliente.cnpj)}</dd></div>}
          {c.email_origem && <div><dt>E-mail de origem</dt><dd><a href={`mailto:${c.email_origem}`}>{c.email_origem}</a></dd></div>}
          <div><dt>Quando</dt><dd>{dataHora(c.criado_em, fuso)}</dd></div>
          <div><dt>Por onde</dt><dd>{ORIGEM_TEXTO[c.origem] ?? c.origem}</dd></div>
          <div><dt>Nível</dt><dd>{nomeNivel(c.nivel)}{c.fila.nome !== nomeNivel(c.nivel) && <span className="discreto"> · fila {c.fila.nome}</span>}</dd></div>
          {c.categoria && <div><dt>Categoria</dt><dd>{c.categoria.nome}</dd></div>}
        </dl>
      </div>
    </section>);
}
const CHAT_STATUS = { bot: "Com o chatbot", espera: "Na fila", em_atendimento: "Em atendimento", encerrado: "Encerrado", abandonado: "Saiu da fila" };

/** Aba Cliente: quem é, a empresa e os produtos contratados, números e o que pediu antes. */
function ClienteDoChamado({ id }) {
    const { api, fuso, ir, temModulo } = useSuporte();
    const comChat = temModulo("chat");
    const r = useCarregar(() => api.get(`/tickets/${id}/cliente`), [id]);
    if (!r.dados)
        return r.carregando ? <Carregando /> : <MensagemErro erro={r.erro} aoTentar={r.recarregar}/>;
    const { cliente, empresa, resumo, chamados, chats } = r.dados;
    return (<div className="info-cliente">
      <div className="info-cliente-topo">
        <section className="bloco">
          <span className="rotulo">{cliente ? "Cliente" : "Aberto pelo time ou pela API"}</span>
          {cliente ? (<>
              <h3>{cliente.nome} {!cliente.ativo && <span className="etiqueta">inativo</span>}</h3>
              <p><a href={`mailto:${cliente.email}`}>{cliente.email}</a></p>
              <p className="discreto">Cliente desde {dataHora(cliente.criado_em, fuso)}{cliente.ultimo_acesso_em ? ` · último acesso ${relativo(cliente.ultimo_acesso_em)}` : ""}</p>
            </>) : <p className="discreto">Este chamado não tem uma pessoa cliente como autora.</p>}
        </section>
        <section className="bloco">
          <span className="rotulo">Empresa</span>
          <h3>{empresa.nome} {!empresa.ativa && <span className="etiqueta">inativa</span>}</h3>
          <span className="rotulo">Produtos contratados</span>
          {empresa.produtos.length
            ? <ul className="chips-produtos">{empresa.produtos.map((p) => <li key={p.id}>{p.nome}</li>)}</ul>
            : <p className="discreto">Nenhum produto informado pela plataforma de origem.</p>}
        </section>
      </div>
      <div className="atalhos">
        <div className="atalho"><strong>{resumo.chamados}</strong><span>Chamados no total</span></div>
        <div className={`atalho ${resumo.abertos > 1 ? "atencao" : ""}`}><strong>{resumo.abertos}</strong><span>Em aberto</span></div>
        <div className="atalho"><strong>{resumo.resolvidos}</strong><span>Resolvidos</span></div>
        {comChat && <div className="atalho"><strong>{resumo.chats}</strong><span>Chats</span></div>}
        <div className="atalho"><strong>{resumo.nota_media ?? "—"}</strong><span>Nota média{resumo.avaliacoes ? ` (${resumo.avaliacoes})` : ""}</span></div>
      </div>
      <div className={comChat ? "grade-2" : undefined}>
        <section className="bloco">
          <h3>Outros chamados {cliente ? "desta pessoa" : "da empresa"}</h3>
          <ul className="lista-compacta">
            {chamados.map((o) => (<li key={o.id}>
                <button type="button" className="botao-link" onClick={() => ir({ nome: "detalhe", id: o.id })}>#{o.numero} {o.assunto}</button>
                <span className="discreto"> · {o.categoria} · {STATUS_TEXTO[o.status]} · {relativo(o.criado_em)}</span>
              </li>))}
            {chamados.length === 0 && <li className="discreto">Nenhum outro chamado que você possa ver.</li>}
          </ul>
        </section>
        {comChat && <section className="bloco">
          <h3>Chats recentes</h3>
          <ul className="lista-compacta">
            {chats.map((x) => (<li key={x.id}>Chat #{x.numero} <span className="discreto">· {CHAT_STATUS[x.status] ?? x.status}{x.atendente ? ` · ${x.atendente}` : ""}{x.nota ? ` · nota ${x.nota}` : ""} · {relativo(x.criado_em)}</span></li>))}
            {chats.length === 0 && <li className="discreto">Nenhum chat.</li>}
          </ul>
        </section>}
      </div>
    </div>);
}

/** Valores do histórico em português (nível e status). */
function fmtValor(tipo, v) {
    if (!v)
        return "—";
    if (tipo === "nivel")
        return nomeNivel(v);
    if (tipo === "prioridade")
        return PRIORIDADE_TEXTO[v] ?? v;
    if ((tipo === "status" || tipo === "criado" || tipo === "reaberto") && v in STATUS_TEXTO) {
        return STATUS_TEXTO[v];
    }
    return v;
}

export function DetalheTime({ id }) {
    const { api, me, fuso, voltar, pode } = useSuporte();
    // A API exige a permissão chamados.encerrar (não o perfil gestor).
    const podeEncerrar = pode("chamados.encerrar");
    const t = useCarregar(() => api.get(`/tickets/${id}`), [id]);
    const apoio = useCarregar(async () => {
        const [usuarios, categorias] = await Promise.all([
            api.get("/usuarios?por_pagina=100"),
            api.get("/categorias?incluir_inativas=true").catch(() => ({ dados: [] })),
        ]);
        return { time: usuarios.dados.filter((u) => u.perfil !== "cliente" && u.ativo), categorias: categorias.dados };
    }, []);

    const [aba, setAba] = useState("conversa");
    const [painel, setPainel] = useState(null);
    const [texto, setTexto] = useState("");
    /** Abre ou fecha um painel. A caixa de solução já vem com a mensagem padrão, que não vaza para os outros motivos. */
    const alternar = (p) => {
        const padrao = me.mensagem_ao_resolver ?? "";
        setPainel(painel === p ? null : p);
        setTexto((v) => (p === "resolver" ? v || padrao : v === padrao ? "" : v));
    };
    const [justificativa, setJustificativa] = useState("");
    const [nivel, setNivel] = useState("N2");
    const [novoResponsavel, setNovoResponsavel] = useState("");
    const [erro, setErro] = useState(null);
    const [aviso, setAviso] = useState(null);
    const [ocupado, setOcupado] = useState(false);

    async function acao(fn) {
        setOcupado(true);
        setErro(null);
        setAviso(null);
        try {
            const r = (await fn());
            setAviso(r?.aviso ?? null);
            setPainel(null);
            setTexto("");
            t.recarregar();
        }
        catch (e) {
            setErro(e);
        }
        finally {
            setOcupado(false);
        }
    }

    if (t.carregando && !t.dados)
        return <div className="tela"><Carregando /></div>;
    if (!t.dados)
        return <div className="tela"><Cabecalho titulo="Chamado" aoVoltar={voltar}/><MensagemErro erro={t.erro} aoTentar={t.recarregar}/></div>;
    const c = t.dados;
    const aberto = ["novo", "em_atendimento", "aguardando_cliente"].includes(c.status);
    // Quem pode receber o chamado (a API já devolve só quem tem o cargo de chamados).
    const outros = (c.designaveis ?? []).filter((u) => u.id !== c.responsavel?.id);
    const pedeJustificativa = me.justificar_prazo_vencido && prazoPassou(c.sla.vence_em);
    const souResponsavel = c.responsavel?.id === me.usuario?.id;
    const categoria = apoio.dados?.categorias.find((x) => x.id === c.categoria?.id);
    const nomeDe = (uid) => (uid ? apoio.dados?.time.find((u) => u.id === uid)?.nome ?? (uid === c.responsavel?.id ? c.responsavel.nome : "outra pessoa") : "ninguém");
    const eventos = (c.eventos ?? []).filter((e) => e.tipo !== "mensagem");
    const nomeEquipe = (uid) => apoio.dados?.time.find((u) => u.id === uid)?.nome ?? (uid === c.responsavel?.id ? c.responsavel.nome : null);
    const rotuloCampo = (chave) => categoria?.campos_extras_schema.find((s) => s.chave === chave)?.rotulo ?? chave.replaceAll("_", " ");
    const totalTramites = itensDoChamado(c, { visaoCliente: false, nomeDe: nomeEquipe, rotuloCampo }).total;

    return (<div className="tela tela-larga">
      <Cabecalho titulo={`Chamado #${c.numero}`} aoVoltar={voltar}/>
      <div className="selos-chamado">
        <EtiquetaPrioridade prioridade={c.prioridade}/>
        {c.cliente_top && <SeloClienteTop />}
        {c.origem === "email" && <SeloEmail texto="Aberto por e-mail"/>}
        <EtiquetaStatus status={c.status}/>
      </div>
      <SolicitacaoCliente c={c} categoria={categoria}/>

      <div className="acoes barra-acoes">
        {aberto && !souResponsavel && c.pode_responder && (<button type="button" className="botao-principal" disabled={ocupado} onClick={() => acao(() => api.post(`/tickets/${id}/assumir`))}>Assumir</button>)}
        {c.pode_designar && (outros.length > 0 || c.responsavel) && (<button type="button" className="botao-secundario" aria-expanded={painel === "passar"} onClick={() => {
                setNovoResponsavel("");
                setPainel(painel === "passar" ? null : "passar");
            }}>{c.responsavel ? "Passar para outra pessoa" : "Escolher responsável"}</button>)}
        {(c.status === "novo" || c.status === "em_atendimento") && c.pode_designar && (<button type="button" className="botao-secundario" onClick={() => {
                setNivel(NIVEIS.find((n) => n !== c.nivel) ?? "N2");
                alternar("escalar");
            }}>Escalar</button>)}
        {c.status === "em_atendimento" && c.pode_responder && (<button type="button" className="botao-secundario" onClick={() => alternar("resolver")}>Resolver</button>)}
        {podeEncerrar && c.status !== "fechado" && (<button type="button" className="botao-perigo" onClick={() => alternar("encerrar")}>Encerrar</button>)}
      </div>

      {painel === "passar" && (<form className="bloco painel-acao" onSubmit={(e) => { e.preventDefault(); acao(() => api.patch(`/tickets/${id}`, { responsavel_id: novoResponsavel === "fila" ? null : novoResponsavel })); }}>
          <label className="campo-linha"><span>Novo responsável</span>
            <select value={novoResponsavel} onChange={(e) => setNovoResponsavel(e.target.value)} required>
              <option value="">Escolha</option>
              {outros.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
              {c.responsavel && <option value="fila">Ninguém (volta para a fila)</option>}
            </select>
          </label>
          <div className="acoes"><button type="submit" className="botao-principal" disabled={ocupado || !novoResponsavel}>{c.responsavel ? "Passar chamado" : "Definir responsável"}</button></div>
        </form>)}
      {painel === "escalar" && (<form className="bloco painel-acao" onSubmit={(e) => { e.preventDefault(); acao(() => api.post(`/tickets/${id}/escalar`, { nivel, motivo: texto })); }}>
          <label className="campo-linha"><span>Novo nível</span>
            <select value={nivel} onChange={(e) => setNivel(e.target.value)}>
              {NIVEIS.filter((n) => n !== c.nivel).map((n) => <option key={n} value={n}>{NIVEL_TEXTO[n]}</option>)}
            </select>
          </label>
          <label className="campo"><span>Motivo (vira nota interna)</span><textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} required/></label>
          <p className="dica">O chamado vai para a fila do novo nível e o prazo recomeça. Se a distribuição automática estiver ligada, já cai para alguém dessa fila.</p>
          <div className="acoes"><button type="submit" className="botao-principal" disabled={ocupado || !texto.trim() || nivel === c.nivel}>Escalar</button></div>
        </form>)}
      {painel === "resolver" && (<form className="bloco painel-acao" onSubmit={(e) => { e.preventDefault(); acao(() => api.post(`/tickets/${id}/resolver`, { mensagem: texto, ...(pedeJustificativa ? { justificativa } : {}) })); }}>
          <label className="campo"><span>Mensagem de solução para o cliente</span><textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={4} required/></label>
          {pedeJustificativa && <label className="campo"><span>Por que passou do prazo? (só a equipe vê)</span><textarea value={justificativa} onChange={(e) => setJustificativa(e.target.value)} rows={2} maxLength={1000} required/></label>}
          <div className="acoes"><button type="submit" className="botao-principal" disabled={ocupado || !texto.trim() || (pedeJustificativa && !justificativa.trim())}>Marcar como resolvido</button></div>
        </form>)}
      {painel === "encerrar" && (<form className="bloco painel-acao" onSubmit={(e) => { e.preventDefault(); acao(() => api.patch(`/tickets/${id}`, { status: "fechado", motivo: texto })); }}>
          <label className="campo"><span>Motivo do encerramento (ex.: duplicado, indevido)</span><input value={texto} onChange={(e) => setTexto(e.target.value)} required/></label>
          <div className="acoes"><button type="submit" className="botao-perigo" disabled={ocupado || !texto.trim()}>Encerrar chamado</button></div>
        </form>)}
      <MensagemErro erro={erro}/>
      <Aviso texto={aviso} tipo="atencao"/>

      <div className="abas" role="tablist" aria-label="Seções do chamado">
        <button type="button" role="tab" aria-selected={aba === "conversa"} onClick={() => setAba("conversa")}>Trâmites <span className="aba-contador">{totalTramites}</span></button>
        <button type="button" role="tab" aria-selected={aba === "cliente"} onClick={() => setAba("cliente")}>Cliente</button>
        <button type="button" role="tab" aria-selected={aba === "historico"} onClick={() => setAba("historico")}>Histórico <span className="aba-contador">{eventos.length}</span></button>
      </div>

      {aba === "conversa" && (<div role="tabpanel" aria-label="Trâmites">
          {c.status !== "fechado" && <EscreverTramite ticket={c} modoTime aoEnviar={t.recarregar}/>}
          <Tramites ticket={c} visaoCliente={false} nomeDe={nomeEquipe} rotuloCampo={rotuloCampo}/>
        </div>)}
      {aba === "cliente" && <div role="tabpanel" aria-label="Cliente"><ClienteDoChamado id={c.id}/></div>}
      {aba === "historico" && (<section className="bloco" role="tabpanel" aria-label="Histórico">
          <ol className="historico">
            {eventos.map((e) => (<li key={e.id}>
                <span>{EVENTO_TEXTO[e.tipo] ?? e.tipo}</span>
                {e.tipo === "responsavel" && <span className="discreto"> {nomeDe(e.de)} → {nomeDe(e.para)}</span>}
                {(e.de || e.para) && e.tipo !== "sla_recalculado" && e.tipo !== "responsavel" && (<span className="discreto"> {fmtValor(e.tipo, e.de)} → {fmtValor(e.tipo, e.para)}</span>)}
                {e.tipo === "sla_recalculado" && e.para && <span className="discreto"> novo prazo {dataHora(e.para, fuso)}</span>}
                {typeof e.dados.motivo === "string" && <span className="discreto"> · {e.dados.motivo}</span>}
                <br /><time className="discreto">{dataHora(e.criado_em, fuso)}{e.autor_nome ? ` · ${e.autor_nome}` : " · sistema"}</time>
              </li>))}
          </ol>
        </section>)}
    </div>);
}

