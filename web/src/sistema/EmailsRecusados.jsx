// Administração › E-mails recusados (decisão 0028): o que chegou por e-mail nos últimos 30 dias e não virou chamado
// nem trâmite, com o motivo em palavras. Só o Operador (GET /emails-recebidos).
// Prévia aprovada: docs/designs/previas/chamados-email-helum.html.
import { ArrowUpRight, MailX } from "lucide-react";
import { useState } from "react";
import { Carregando, MensagemErro } from "../componentes/comuns";
import { Paginas } from "../componentes/Paginas";
import { useCarregar, useSuporte } from "../contexto";
import { dataHora } from "../util/formato";

const POR_PAGINA = 25;
const SITUACAO = { recusado: "Recusado", ignorado: "Ignorado" };

export function EmailsRecusados() {
    const { api, fuso, ir } = useSuporte();
    const [pagina, setPagina] = useState(1);
    const lista = useCarregar(() => api.get(`/emails-recebidos?pagina=${pagina}&por_pagina=${POR_PAGINA}`), [pagina]);
    const dados = lista.dados;
    return (<div>
      <div className="secao-topo"><div>
        <h2>E-mails recusados</h2>
        <p className="discreto emails-recusados-intro">E-mails dos últimos 30 dias que não viraram chamado nem trâmite. Quem escreveu de um endereço não cadastrado recebe um aviso, no máximo um por dia. Robôs e respostas automáticas não recebem nada.</p>
      </div></div>
      {lista.carregando && !dados && <Carregando />}
      <MensagemErro erro={lista.erro} aoTentar={lista.recarregar}/>
      {dados && dados.dados.length === 0 && (<div className="cartao emails-recusados-vazio">
          <MailX size={28} strokeWidth={1.5} aria-hidden="true"/>
          <strong>{pagina > 1 ? "Não há mais e-mails nesta página." : "Nenhum e-mail recusado nos últimos 30 dias."}</strong>
          {pagina > 1
            ? <button type="button" className="botao-link" onClick={() => setPagina(1)}>Voltar para a primeira página</button>
            : <span className="discreto">Tudo o que chegou virou chamado ou trâmite.</span>}
        </div>)}
      {dados && dados.dados.length > 0 && (<>
          <div className="tabela-rolagem">
            <table className="tabela tabela-lista tabela-recusados">
              <thead><tr>
                <th scope="col">Recebido em</th><th scope="col">De</th><th scope="col">Assunto</th>
                <th scope="col">Situação</th><th scope="col">Motivo</th><th scope="col">Chamado</th>
              </tr></thead>
              <tbody>
                {dados.dados.map((e) => (<tr key={e.id}>
                    <td className="col-data">{dataHora(e.recebido_em, fuso)}</td>
                    <td className="col-de">{e.de}</td>
                    <td className="col-assunto-email">{e.assunto || <span className="discreto">(sem assunto)</span>}</td>
                    <td><span className={`etiqueta email-${e.status}`}>{SITUACAO[e.status] ?? e.status}</span></td>
                    <td className="col-motivo">{e.motivo_texto}</td>
                    <td>{e.ticket
                        ? <button type="button" className="botao-link link-chamado" title={e.ticket.assunto} onClick={() => ir({ nome: "detalhe", id: e.ticket.id })}>#{e.ticket.numero}<ArrowUpRight size={14} strokeWidth={1.5} aria-hidden="true"/></button>
                        : <span className="discreto">—</span>}</td>
                  </tr>))}
              </tbody>
            </table>
          </div>
          <p className="discreto total-lista">{dados.total} {dados.total === 1 ? "e-mail" : "e-mails"}</p>
          <Paginas pagina={pagina} porPagina={POR_PAGINA} total={dados.total} aoMudar={setPagina}/>
        </>)}
    </div>);
}
