// Meus chamados (escopo 11.1): lista com número, assunto, status e última atualização;
// filtro aberto/fechado.
import { useState } from "react";
import { consulta } from "../../api/cliente";
import type { Pagina, Ticket } from "../../api/tipos";
import { Cabecalho, Carregando, EtiquetaStatus, MensagemErro } from "../../componentes/comuns";
import { useCarregar, useSuporte } from "../../contexto";
import { relativo } from "../../util/formato";

export function MeusChamados() {
  const { api, ir, voltar } = useSuporte();
  const [situacao, setSituacao] = useState<"abertos" | "fechados">("abertos");
  const [pagina, setPagina] = useState(1);
  const lista = useCarregar(
    () => api.get<Pagina<Ticket>>(`/tickets${consulta({ situacao, pagina, por_pagina: 20, ordenar: "-atualizado_em" })}`),
    [situacao, pagina],
  );
  const totalPaginas = lista.dados ? Math.max(1, Math.ceil(lista.dados.total / lista.dados.por_pagina)) : 1;

  return (
    <div className="tela">
      <Cabecalho titulo="Meus chamados" aoVoltar={voltar}>
        <button type="button" className="botao-principal" onClick={() => ir({ nome: "abrir" })}>Abrir chamado</button>
      </Cabecalho>
      <div className="abas" role="tablist" aria-label="Filtro">
        {(["abertos", "fechados"] as const).map((s) => (
          <button key={s} type="button" role="tab" aria-selected={situacao === s} onClick={() => { setSituacao(s); setPagina(1); }}>
            {s === "abertos" ? "Abertos" : "Fechados"}
          </button>
        ))}
      </div>
      {lista.carregando && <Carregando />}
      <MensagemErro erro={lista.erro} aoTentar={lista.recarregar} />
      {lista.dados?.dados.length === 0 && <p className="discreto">Nenhum chamado {situacao === "abertos" ? "aberto" : "fechado"}.</p>}
      <ul className="lista-chamados">
        {lista.dados?.dados.map((t) => (
          <li key={t.id}>
            <button type="button" className="linha-chamado" onClick={() => ir({ nome: "detalhe", id: t.id })}>
              <span className="numero">#{t.numero}</span>
              <span className="assunto">{t.assunto}</span>
              <EtiquetaStatus status={t.status} cliente />
              <span className="discreto">Atualizado {relativo(t.atualizado_em)}</span>
            </button>
          </li>
        ))}
      </ul>
      {totalPaginas > 1 && (
        <nav className="paginacao" aria-label="Páginas">
          <button type="button" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>Anterior</button>
          <span>Página {pagina} de {totalPaginas}</span>
          <button type="button" disabled={pagina >= totalPaginas} onClick={() => setPagina(pagina + 1)}>Próxima</button>
        </nav>
      )}
    </div>
  );
}
