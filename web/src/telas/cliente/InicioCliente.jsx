// Início da área do cliente final: boas-vindas com o nome de usuário da empresa cliente
// (definido pelo Operador; sem ele, a razão social), resumo do que pede atenção,
// chamados recentes e documentos enviados por último.
import { useMemo } from "react";
import { Cabecalho, Carregando, EtiquetaStatus, MensagemErro } from "../../componentes/comuns";
import { achatarArvore, documentosApi } from "../../componentes/documentos";
import { useCarregar, useSuporte } from "../../contexto";
import { Icone } from "../../sistema/icones";
import { relativo } from "../../util/formato";

export function InicioCliente() {
    const { api, me, ir, navegar } = useSuporte();
    const empresa = me.empresa_cliente ?? null;
    const nome = empresa?.nome || empresa?.razao_social || me.usuario?.nome || "";
    const chamados = useCarregar(() => api.get("/tickets?situacao=abertos&ordenar=-atualizado_em&por_pagina=50"), []);
    const docs = useCarregar(() => documentosApi.meus(api), []);

    const abertos = chamados.dados?.dados ?? [];
    const aguardando = abertos.filter((t) => t.status === "aguardando_cliente");
    const recentes = useMemo(() => achatarArvore(docs.dados?.pastas)
        .flatMap(({ pasta, caminho }) => (pasta.documentos ?? []).map((d) => ({ ...d, caminho: caminho.join(" › ") })))
        .sort((a, b) => (a.criado_em < b.criado_em ? 1 : -1)), [docs.dados]);

    return (<div className="tela tela-larga inicio-cliente">
      <Cabecalho titulo={`Bem-vindo, ${nome}`} destaque={nome}/>
      {empresa?.razao_social && empresa.razao_social !== nome && <p className="discreto inicio-razao">{empresa.razao_social}</p>}

      <div className="inicio-resumo">
        <button type="button" className="cartao-resumo" onClick={() => navegar({ nome: "meus" })}>
          <span className="cartao-resumo-rotulo"><Icone nome="chamados"/> Chamados abertos</span>
          <strong>{chamados.carregando ? "…" : (chamados.dados?.total ?? abertos.length)}</strong>
        </button>
        <button type="button" className={`cartao-resumo ${aguardando.length ? "pede-atencao" : ""}`} onClick={() => (aguardando[0] ? ir({ nome: "detalhe", id: aguardando[0].id }) : navegar({ nome: "meus" }))}>
          <span className="cartao-resumo-rotulo"><Icone nome="enviar"/> Aguardando sua resposta</span>
          <strong>{chamados.carregando ? "…" : aguardando.length}</strong>
        </button>
        <button type="button" className="cartao-resumo" onClick={() => navegar({ nome: "documentos" })}>
          <span className="cartao-resumo-rotulo"><Icone nome="documentos"/> Documentos enviados</span>
          <strong>{docs.carregando ? "…" : recentes.length}</strong>
          {recentes[0] && <small className="discreto">Último {relativo(recentes[0].criado_em)}</small>}
        </button>
      </div>

      <div className="inicio-colunas">
        <section className="bloco" aria-labelledby="titulo-inicio-chamados">
          <div className="titulo-com-acao">
            <h2 id="titulo-inicio-chamados">Seus chamados</h2>
            <button type="button" className="botao-link" onClick={() => navegar({ nome: "meus" })}>Ver todos</button>
          </div>
          {chamados.carregando && <Carregando />}
          <MensagemErro erro={chamados.erro} aoTentar={chamados.recarregar}/>
          {!chamados.carregando && abertos.length === 0 && <p className="discreto">Você não tem chamados abertos.</p>}
          <ul className="lista-chamados">
            {abertos.slice(0, 4).map((t) => (<li key={t.id}>
                <button type="button" className="linha-chamado" onClick={() => ir({ nome: "detalhe", id: t.id })}>
                  <span className="numero">#{t.numero}</span>
                  <span className="assunto">{t.assunto}</span>
                  <EtiquetaStatus status={t.status} cliente/>
                  <span className="discreto">{relativo(t.atualizado_em)}</span>
                </button>
              </li>))}
          </ul>
          <button type="button" className="botao-principal" onClick={() => ir({ nome: "abrir" })}><Icone nome="mais"/> Abrir chamado</button>
        </section>

        <section className="bloco" aria-labelledby="titulo-inicio-docs">
          <div className="titulo-com-acao">
            <h2 id="titulo-inicio-docs">Documentos recentes</h2>
            <button type="button" className="botao-link" onClick={() => navegar({ nome: "documentos" })}>Ver todos</button>
          </div>
          {docs.carregando && <Carregando />}
          <MensagemErro erro={docs.erro} aoTentar={docs.recarregar}/>
          {!docs.carregando && !docs.erro && recentes.length === 0 && <p className="discreto">Nenhum documento enviado ainda.</p>}
          <ul className="inicio-docs">
            {recentes.slice(0, 5).map((d) => (<li key={d.id}>
                <Icone nome="arquivo"/>
                <span className="inicio-doc-nome">
                  <strong>{d.nome}</strong>
                  <small className="discreto">{d.caminho}</small>
                </span>
                <small className="discreto">{relativo(d.criado_em)}</small>
              </li>))}
          </ul>
          <button type="button" className="botao-secundario" onClick={() => navegar({ nome: "documentos" })}><Icone nome="subir"/> Enviar documentos</button>
        </section>
      </div>

      <section className="bloco bloco-chamada">
        <p>Tem uma dúvida rápida? Veja as perguntas frequentes antes de abrir um chamado.</p>
        <button type="button" className="botao-secundario" onClick={() => navegar({ nome: "central" })}><Icone nome="ajuda"/> Abrir o FAQ</button>
      </section>
    </div>);
}
