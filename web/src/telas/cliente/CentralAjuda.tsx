// Central de ajuda (escopo 11.1): busca no FAQ/tutoriais, atalhos por categoria,
// "Meus chamados abertos" (até 3) e botão "Abrir chamado" no fim.
import { useMemo, useState } from "react";
import type { Artigo, Categoria, Pagina, Ticket } from "../../api/tipos";
import { Cabecalho, Carregando, EtiquetaStatus, MensagemErro } from "../../componentes/comuns";
import { useCarregar, useSuporte } from "../../contexto";
import { relativo } from "../../util/formato";

/** Busca simples: todos os termos (sem acento) presentes no título. */
export function buscarArtigos(categorias: Categoria[], termo: string): Artigo[] {
  const normalizar = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const palavras = normalizar(termo).split(/\s+/).filter((p) => p.length >= 3);
  if (palavras.length === 0) return [];
  const vistos = new Set<string>();
  return categorias
    .flatMap((c) => c.artigos_sugeridos)
    .filter((a) => {
      if (vistos.has(a.url)) return false;
      const titulo = normalizar(a.titulo);
      const casa = palavras.some((p) => titulo.includes(p));
      if (casa) vistos.add(a.url);
      return casa;
    })
    .slice(0, 8);
}

export function CentralAjuda() {
  const { api, ir } = useSuporte();
  const [busca, setBusca] = useState("");
  const cats = useCarregar(() => api.get<{ dados: Categoria[] }>("/categorias"), []);
  const abertos = useCarregar(
    () => api.get<Pagina<Ticket>>("/tickets?situacao=abertos&ordenar=-atualizado_em&por_pagina=3"),
    [],
  );
  const resultados = useMemo(() => buscarArtigos(cats.dados?.dados ?? [], busca), [cats.dados, busca]);

  return (
    <div className="tela">
      <Cabecalho titulo="Central de ajuda" />

      <section className="bloco">
        <label className="campo">
          <span>Como podemos ajudar?</span>
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Busque no FAQ e nos tutoriais (ex.: relatório, WhatsApp)"
          />
        </label>
        {busca.trim().length >= 3 && (
          <div className="resultados-busca" aria-live="polite">
            {resultados.length === 0 ? (
              <p className="discreto">Nenhum artigo encontrado. Se não resolver, abra um chamado.</p>
            ) : (
              <ul className="lista-artigos">
                {resultados.map((a) => (
                  <li key={a.url}><a href={a.url} target="_blank" rel="noopener noreferrer">{a.titulo}</a></li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <section className="bloco" aria-labelledby="titulo-categorias">
        <h2 id="titulo-categorias">Assuntos</h2>
        {cats.carregando && <Carregando />}
        <MensagemErro erro={cats.erro} aoTentar={cats.recarregar} />
        <div className="grade-categorias">
          {cats.dados?.dados.map((c) => (
            <button key={c.id} type="button" className="cartao-categoria" onClick={() => ir({ nome: "abrir", categoriaId: c.id })}>
              <strong>{c.nome}</strong>
              {c.descricao && <span className="discreto">{c.descricao}</span>}
            </button>
          ))}
        </div>
      </section>

      <section className="bloco" aria-labelledby="titulo-abertos">
        <div className="titulo-com-acao">
          <h2 id="titulo-abertos">Meus chamados abertos</h2>
          <button type="button" className="botao-link" onClick={() => ir({ nome: "meus" })}>Ver todos</button>
        </div>
        {abertos.carregando && <Carregando />}
        <MensagemErro erro={abertos.erro} aoTentar={abertos.recarregar} />
        {abertos.dados?.dados.length === 0 && <p className="discreto">Você não tem chamados abertos.</p>}
        <ul className="lista-chamados">
          {abertos.dados?.dados.map((t) => (
            <li key={t.id}>
              <button type="button" className="linha-chamado" onClick={() => ir({ nome: "detalhe", id: t.id })}>
                <span className="numero">#{t.numero}</span>
                <span className="assunto">{t.assunto}</span>
                <EtiquetaStatus status={t.status} cliente />
                <span className="discreto">{relativo(t.atualizado_em)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="bloco bloco-chamada">
        <p>Não encontrou o que precisava?</p>
        <button type="button" className="botao-principal" onClick={() => ir({ nome: "abrir" })}>Abrir chamado</button>
      </section>
    </div>
  );
}
