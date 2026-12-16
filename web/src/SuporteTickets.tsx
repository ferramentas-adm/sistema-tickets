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
import { Administracao } from "./sistema/Admin";
import { AtividadeAtendente } from "./sistema/Atendente";
import { ConsoleChat, HistoricoChat, WidgetChat } from "./sistema/Chat";
import { Clientes, Empresas, ImportarClientes } from "./sistema/Clientes";
import { Contatos } from "./sistema/Contatos";
import { Inicio } from "./sistema/Painel";
import { Relatorios } from "./sistema/Relatorios";
import { Artigos } from "./sistema/Satisfacao";
import { Shell } from "./sistema/Shell";
import "./estilos.css";
import "./sistema/sistema.css";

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
          cliente ? { nome: "central" } : me.demonstracao || me.modulos?.includes("inicio") ? { nome: "inicio" } : { nome: "fila" },
          ...(chamadoInicial ? [{ nome: "detalhe" as const, id: chamadoInicial }] : []),
        ]}
      >
        {cliente ? (
          <>
            <BarraTopo />
            <main><TelasCliente /></main>
            {(me.demonstracao || me.modulos?.includes("chat")) && <WidgetChat />}
          </>
        ) : (
          <Shell><TelasTime /></Shell>
        )}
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

export function TelasCliente() {
  const { tela } = useSuporte();
  switch (tela.nome) {
    case "abrir": return <AbrirChamado key={tela.categoriaId ?? "nova"} categoriaInicial={tela.categoriaId} />;
    case "meus": return <MeusChamados />;
    case "detalhe": return <DetalheCliente key={tela.id} id={tela.id!} />;
    default: return <CentralAjuda />;
  }
}

function TelasTime() {
  const { tela, me, pode, temModulo } = useSuporte();
  const MODULO_DA_TELA: Partial<Record<string, string>> = {
    inicio: "inicio", central: "inicio", chat: "chat", "chat-historico": "chat",
    clientes: "clientes", empresas: "clientes", importar: "clientes", artigos: "artigos", avaliacoes: "relatorios",
    indicadores: "relatorios", relatorios: "relatorios", relatorio: "relatorios", personalizados: "relatorios", exportar: "relatorios",
  };
  const bloqueado = <div className="pagina"><p className="aviso aviso-atencao">Seu papel não tem acesso a esta tela.</p></div>;
  const so = (perm: string, el: React.ReactNode) => (pode(perm) ? el : bloqueado);
  switch (tela.nome) {
    case "detalhe": return <div className="pagina"><DetalheTime key={tela.id} id={tela.id!} /></div>;
    case "abrir": return <div className="pagina"><AbrirChamado key={tela.categoriaId ?? "nova-time"} categoriaInicial={tela.categoriaId} /></div>;
    // Chamados: abas Sem responsável e Com responsável (os atalhos "meus…" do Início abrem a segunda).
    case "chamados": return <Fila key={tela.preset ?? "todos"} preset={tela.preset} />;
    case "fila": return <Fila />;
    case "kanban": return <Fila key="quadro" visao="quadro" />;
    case "configuracoes": return me.perfil === "gestor" ? <div className="pagina"><Configuracoes /></div> : <Fila />;
    case "admin": return <Administracao secao={tela.secao ?? ""} />;
    // Telas antigas que viraram seção da Administração.
    case "chatbots": return <Administracao secao="chatbots" />;
    case "chat-equipe": return <Administracao secao="chat-equipe" />;
    // Acompanhamento do atendente: supervisão vê qualquer um; o atendente vê só o próprio.
    case "atendente": return pode("chamados.ver_todos") || pode("chat.supervisionar") || tela.id === me.usuario?.id
      ? <AtividadeAtendente key={tela.id} id={tela.id!} /> : bloqueado;
  }
  if (!temModulo(MODULO_DA_TELA[tela.nome])) return <Fila />;
  switch (tela.nome) {
    case "inicio": case "central": return <Inicio />;
    case "chat": return so("chat.atender", <ConsoleChat />);
    case "chat-historico": return so("chat.atender", <HistoricoChat />);
    case "contatos": return <Contatos />;
    case "clientes": return so("clientes.ver", <Clientes />);
    case "empresas": return so("clientes.ver", <Empresas />);
    case "importar": return so("clientes.editar", <ImportarClientes />);
    case "artigos": return <Artigos />;
    // Indicadores, relatórios, avaliações e exportação: uma tela só (as telas antigas abrem nela).
    case "relatorios": case "indicadores": case "personalizados": case "exportar":
      return so("relatorios.ver", <Relatorios key={tela.nome} />);
    case "relatorio": return so("relatorios.ver", <Relatorios key={tela.id} relatorio={tela.id} />);
    case "avaliacoes": return so("relatorios.ver", <Relatorios key="avaliacoes" aba="satisfacao" />);
    default: return <Fila />;
  }
}
