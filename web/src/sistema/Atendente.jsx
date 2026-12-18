import { Cabecalho, Carregando, EtiquetaSla, EtiquetaStatus, MensagemErro, TempoCorrendo } from "../componentes/comuns";
import { useCarregar, useSuporte } from "../contexto";
import { dataHora, relativo, tempoRestante } from "../util/formato";
import { rotuloPapel } from "../../../compartilhado/acesso.js";
import { Cartao } from "./Painel";

const STATUS_ATENDENTE = { online: "Online", pausa: "Em pausa", offline: "Offline" };
const STATUS_CHAT = { bot: "Com o chatbot", espera: "Na fila", em_atendimento: "Em atendimento", encerrado: "Encerrado", abandonado: "Abandonado" };

export function AtividadeAtendente({ id }) {
    const { api, fuso, ir, voltar, temModulo } = useSuporte();
    const a = useCarregar(() => api.get(`/equipe/${id}/atividade`), [id]);
    if (!a.dados)
        return <div className="pagina">{a.carregando ? <Carregando /> : <><Cabecalho titulo="Atendente" aoVoltar={voltar}/><MensagemErro erro={a.erro} aoTentar={a.recarregar}/></>}</div>;
    const { usuario: u, resumo: r } = a.dados;
    const cards = [
        ["Em aberto", r.abertos],
        ["Aguardando cliente", r.aguardando_cliente],
        ["Prazo vencido", r.vencidos, r.vencidos ? "critico" : ""],
        ["Resolvidos (30 dias)", r.resolvidos_30d],
        ["TMR (30 dias)", r.tmr_horas === null ? "—" : `${r.tmr_horas.toLocaleString("pt-BR")} h`],
        ["Nota média", r.nota_media === null ? "—" : r.nota_media.toLocaleString("pt-BR")],
        ...(temModulo("chat") ? [["Chats ativos", r.chats_ativos]] : []),
    ];
    return (<div className="pagina">
      <Cabecalho titulo={u.nome} aoVoltar={voltar}>
        <span className="discreto"><span className={`ponto-status st-${u.status}`}/> {STATUS_ATENDENTE[u.status]}{u.papel ? ` · ${rotuloPapel(u.papel)}` : ""}</span>
        <button type="button" className="botao-secundario" onClick={a.recarregar}>Atualizar</button>
      </Cabecalho>
      <div className="atalhos">
        {cards.map(([rot, v, cls]) => <div key={rot} className={`atalho estatico ${cls ?? ""}`}><strong>{v}</strong><span>{rot}</span></div>)}
      </div>

      <Cartao titulo="Chamados em aberto" subtitulo="Do mais antigo para o mais novo, com o tempo que cada um está correndo.">
        {a.dados.chamados_abertos.length === 0 ? <p className="discreto">Nenhum chamado em aberto.</p> : (<div className="tabela-rolagem"><table className="tabela">
            <thead><tr><th>Nº</th><th>Solicitação</th><th>Cliente</th><th>Status</th><th>Em aberto há</th><th>Prazo</th><th>Último envio ao cliente</th></tr></thead>
            <tbody>
              {a.dados.chamados_abertos.map((t) => (<tr key={t.id} className="linha-clicavel" onClick={() => ir({ nome: "detalhe", id: t.id })}>
                  <td><button type="button" className="botao-link" onClick={(e) => { e.stopPropagation(); ir({ nome: "detalhe", id: t.id }); }}>#{t.numero}</button></td>
                  <td>{t.assunto}</td>
                  <td>{t.cliente ?? "—"}<br /><small className="discreto">{t.empresa}</small></td>
                  <td><EtiquetaStatus status={t.status}/></td>
                  <td className={`num tempo-aberto ${t.sla.vencido ? "critico" : t.sla.alerta ? "atencao" : ""}`}><TempoCorrendo desde={t.criado_em}/></td>
                  <td><EtiquetaSla ticket={{ ...t, sla: t.sla }} texto={tempoRestante({ ...t })}/></td>
                  <td>{t.ultimo_envio
                    ? <><span className="trecho">{t.ultimo_envio.texto}</span><br /><small className="discreto">{relativo(t.ultimo_envio.em)} · portal e e-mail</small></>
                    : <span className="aviso-texto">Ainda sem resposta</span>}</td>
                </tr>))}
            </tbody>
          </table></div>)}
      </Cartao>

      <div className={temModulo("chat") ? "grade-2" : undefined}>
        <Cartao titulo="Tratativas enviadas aos clientes" subtitulo="Últimas respostas públicas, de todos os chamados.">
          {a.dados.tratativas.length === 0 ? <p className="discreto">Nenhuma resposta enviada ainda.</p> : (<ol className="tratativas">
              {a.dados.tratativas.map((x, i) => (<li key={`${x.ticket_id}-${i}`}>
                  <div className="tratativa-topo">
                    <button type="button" className="botao-link" onClick={() => ir({ nome: "detalhe", id: x.ticket_id })}>#{x.numero} · {x.assunto}</button>
                    <time className="discreto">{dataHora(x.em, fuso)}</time>
                  </div>
                  <p className="tratativa-texto">{x.texto}</p>
                  <small className="discreto">Para {x.cliente ?? "o cliente"} · enviado pelo portal e por e-mail</small>
                </li>))}
            </ol>)}
        </Cartao>
        {temModulo("chat") && <Cartao titulo="Conversas no chat" subtitulo="Últimas 10.">
          {a.dados.chats.length === 0 ? <p className="discreto">Nenhuma conversa no chat.</p> : (<ul className="lista-compacta">
              {a.dados.chats.map((c) => (<li key={c.id}>
                  <strong>#{c.numero}</strong> {c.cliente} · <span className="discreto">{STATUS_CHAT[c.status] ?? c.status}</span>
                  <br /><small className="discreto">
                    {c.atendido_em ? `atendido ${dataHora(c.atendido_em, fuso)}` : ""}
                    {c.atendido_em && c.encerrado_em ? <> · duração <TempoCorrendo desde={c.atendido_em} ate={c.encerrado_em}/></> : null}
                    {c.atendido_em && !c.encerrado_em ? <> · há <TempoCorrendo desde={c.atendido_em}/></> : null}
                  </small>
                </li>))}
            </ul>)}
        </Cartao>}
      </div>
    </div>);
}

