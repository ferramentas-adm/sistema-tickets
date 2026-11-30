// Componente raiz, para embutir na plataforma de origem (Silva Connect):
//
//   <SuporteTickets apiUrl="https://<projeto>.supabase.co/functions/v1/api/v1"
//                   obterTokenSso={() => tokenSsoAssinadoPeloSilvaConnect} />
//
// A plataforma de origem gera o JWT SSO no servidor dela (nunca no navegador) e o entrega aqui.
// O componente decide as telas pelo perfil do usuário: cliente ou time (atendente/gestor).
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiTickets, type ClienteApi } from "./api/cliente";
import type { Me } from "./api/tipos";
import { Carregando, MensagemErro } from "./componentes/comuns";
import { Sino } from "./componentes/notificacoes";
import { ProvedorSuporte, type Tela, useSuporte } from "./contexto";
import { AbrirChamado } from "./telas/cliente/AbrirChamado";
import { CentralAjuda } from "./telas/cliente/CentralAjuda";
import { DetalheCliente } from "./telas/cliente/DetalheCliente";
import { MeusChamados } from "./telas/cliente/MeusChamados";
import { Configuracoes } from "./telas/gestor/Configuracoes";
import { DetalheTime } from "./telas/time/DetalheTime";
import { Fila } from "./telas/time/Fila";
import "./estilos.css";

export type PropsSuporte = {
  /** Base da API, terminando em /api/v1. */
  apiUrl?: string;
  /** Devolve o JWT SSO atual (pode buscar um novo no servidor da plataforma). */
  obterTokenSso?: () => string | Promise<string>;
  /** Alternativa a apiUrl/obterTokenSso: um cliente pronto (usado pela demonstração em memória). */
  api?: ClienteApi;
  /** Abre direto num chamado (ex.: link do e-mail: /suporte/chamados/{id}). */
  chamadoInicial?: string;
  /** Chamado a cada troca de tela, para a plataforma sincronizar a URL dela, se quiser. */
  aoMudarTela?: (tela: Tela) => void;
};

export function SuporteTickets({ apiUrl, obterTokenSso, api: apiPronta, chamadoInicial, aoMudarTela }: PropsSuporte) {
  // A função pode mudar a cada render da plataforma; guardamos a última sem recriar a API.
  const obter = useRef(obterTokenSso);
  obter.current = obterTokenSso;
  const api = useMemo<ClienteApi>(
    () => apiPronta ?? new ApiTickets(apiUrl ?? "", () => (obter.current ? obter.current() : "")),
    [apiUrl, apiPronta],
  );
  const [me, setMe] = useState<Me | null>(null);
  const [erro, setErro] = useState<Error | null>(null);

  useEffect(() => {
    api.get<Me>("/me").then(setMe).catch(setErro);
  }, [api]);

  if (erro) return <div className="suporte"><MensagemErro erro={erro} aoTentar={() => location.reload()} /></div>;
  if (!me) return <div className="suporte"><Carregando texto="Abrindo o suporte…" /></div>;

  const cliente = me.perfil === "cliente";
  const cor = me.conta.marca_cor ?? undefined;
  return (
    <div className="suporte" style={cor ? ({ "--cor-marca": cor } as React.CSSProperties) : undefined}>
      <ProvedorSuporte
        api={api}
        me={me}
        aoMudarTela={aoMudarTela}
        inicial={[
          cliente ? { nome: "central" } : { nome: "fila" },
          ...(chamadoInicial ? [{ nome: "detalhe" as const, id: chamadoInicial }] : []),
        ]}
      >
        <BarraTopo />
        <main>{cliente ? <TelasCliente /> : <TelasTime />}</main>
      </ProvedorSuporte>
    </div>
  );
}

function BarraTopo() {
  const { me, ir } = useSuporte();
  const cliente = me.perfil === "cliente";
  return (
    <nav className="barra-topo" aria-label="Suporte">
      <strong className="marca">
        {me.conta.marca_logo_url ? <img src={me.conta.marca_logo_url} alt="" height={24} /> : null} Suporte
      </strong>
      {cliente ? (
        <>
          <button type="button" className="botao-link" onClick={() => ir({ nome: "central" })}>Central de ajuda</button>
          <button type="button" className="botao-link" onClick={() => ir({ nome: "meus" })}>Meus chamados</button>
        </>
      ) : (
        <>
          <button type="button" className="botao-link" onClick={() => ir({ nome: "fila" })}>Fila</button>
          {me.perfil === "gestor" && <button type="button" className="botao-link" onClick={() => ir({ nome: "configuracoes" })}>Configurações</button>}
        </>
      )}
      <span className="espaco" />
      <span className="discreto">{me.usuario?.nome}</span>
      <Sino />
    </nav>
  );
}

function TelasCliente() {
  const { tela } = useSuporte();
  switch (tela.nome) {
    case "abrir": return <AbrirChamado key={tela.categoriaId ?? "nova"} categoriaInicial={tela.categoriaId} />;
    case "meus": return <MeusChamados />;
    case "detalhe": return <DetalheCliente key={tela.id} id={tela.id} />;
    default: return <CentralAjuda />;
  }
}

function TelasTime() {
  const { tela, me } = useSuporte();
  switch (tela.nome) {
    case "detalhe": return <DetalheTime key={tela.id} id={tela.id} />;
    case "configuracoes": return me.perfil === "gestor" ? <Configuracoes /> : <Fila />;
    default: return <Fila />;
  }
}
