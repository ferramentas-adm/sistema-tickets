// Componente raiz, para embutir na plataforma de origem (Silva Connect):
//
//   <SuporteTickets apiUrl="https://<seu-servidor>/api/v1"
//                   obterTokenSso={() => tokenSsoAssinadoPeloSilvaConnect} />
//
// A plataforma de origem gera o JWT SSO no servidor dela (nunca no navegador) e o entrega aqui.
//
// Login autônomo (telas em src/publico): em vez do SSO, recebe a sessão já emitida pela API:
//
//   <SuporteTickets apiUrl="…/api/v1" sessao={{ token_sessao, expira_em }}
//                   aoSessaoNova={guardar} aoSair={sair} aoTrocarSessao={trocar} />
// O componente decide as telas pelo perfil do usuário: cliente ou time (atendente/gestor).
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiTickets } from "./api/cliente";
import { NomeEmpresa } from "./componentes/cnpj";
import { Carregando, MensagemErro } from "./componentes/comuns";
import { Logo } from "./componentes/marca";
import { Sino } from "./componentes/notificacoes";
import { BotaoSair, TrocaEmpresa } from "./componentes/trocaEmpresa";
import { ProvedorSuporte, useSuporte } from "./contexto";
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
import { FichaEmpresaCliente } from "./sistema/FichaEmpresa";
import { Inicio } from "./sistema/Painel";
import { Relatorios } from "./sistema/Relatorios";
import { Artigos } from "./sistema/Satisfacao";
import { Shell } from "./sistema/Shell";
import "./estilos.css";
import "./sistema/sistema.css";
import "./clivdesk.css";

export function SuporteTickets({ apiUrl, obterTokenSso, api: apiPronta, chamadoInicial, aoMudarTela, sessao, aoSessaoNova, aoSair, aoTrocarSessao }) {
    // A função pode mudar a cada render da plataforma; guardamos a última sem recriar a API.
    const obter = useRef(obterTokenSso);
    obter.current = obterTokenSso;
    const cb = useRef({});
    cb.current = { aoSessaoNova, aoSair, aoTrocarSessao };
    // A sessão inicial é lida uma vez: renovar não recria a API (quem troca de empresa remonta o componente).
    const api = useMemo(() => apiPronta ?? (sessao
        ? new ApiTickets(apiUrl ?? "", null, { sessao, aoSessaoNova: (s) => cb.current.aoSessaoNova?.(s), aoExpirar: () => cb.current.aoSair?.("expirou") })
        : new ApiTickets(apiUrl ?? "", () => (obter.current ? obter.current() : ""))), [apiUrl, apiPronta]); // eslint-disable-line react-hooks/exhaustive-deps
    const acoesSessao = useMemo(() => (sessao && !apiPronta ? {
        sair: () => cb.current.aoSair?.("sair"),
        trocar: (s) => cb.current.aoTrocarSessao?.(s),
    } : undefined), [apiPronta]); // eslint-disable-line react-hooks/exhaustive-deps
    const [me, setMe] = useState(null);
    const [erro, setErro] = useState(null);

    useEffect(() => {
        api.get("/me").then(setMe).catch(setErro);
    }, [api]);

    if (erro)
        return <div className="suporte"><MensagemErro erro={erro} aoTentar={() => location.reload()}/></div>;
    if (!me)
        return <div className="suporte"><Carregando texto="Abrindo o suporte…"/></div>;

    const cliente = me.perfil === "cliente";
    // Visual do ClivDesk em todas as telas (decisão 0016). A cor da marca da conta (marca_cor) vale só
    // no <MenuSuporte> e no widget de chat, que ficam dentro do site da própria empresa.
    return (<div className="suporte">

      <ProvedorSuporte api={api} me={me} aoMudarTela={aoMudarTela} acoesSessao={acoesSessao} inicial={[
            cliente ? { nome: "central" } : me.demonstracao || me.modulos?.includes("inicio") ? { nome: "inicio" } : { nome: "fila" },
            ...(chamadoInicial ? [{ nome: "detalhe", id: chamadoInicial }] : []),
        ]}>
        {cliente ? (<>
            <BarraTopo />
            <main><TelasCliente /></main>
            {(me.demonstracao || me.modulos?.includes("chat")) && <WidgetChat />}
          </>) : (<Shell><TelasTime /></Shell>)}
      </ProvedorSuporte>
    </div>);
}

function BarraTopo() {
    const { me, ir } = useSuporte();
    const cliente = me.perfil === "cliente";
    // O time usa o <Shell> (perfil da conta no menu lateral); aqui o perfil é o da empresa cliente.
    const perfil = cliente ? me.empresa_cliente ?? null : null;
    return (<nav className="barra-topo" aria-label="Suporte">
      <span className="marca">
        <Logo/>
        <span className="marca-conta">
          {me.conta.marca_logo_url && <img src={me.conta.marca_logo_url} alt="" height={20}/>}
          <span>{me.conta.nome.replace(" (demonstração)", "")}</span>
        </span>
      </span>
      {cliente ? (<>
          <button type="button" className="botao-link" onClick={() => ir({ nome: "central" })}>Central de ajuda</button>
          <button type="button" className="botao-link" onClick={() => ir({ nome: "meus" })}>Meus chamados</button>
        </>) : (<>
          <button type="button" className="botao-link" onClick={() => ir({ nome: "fila" })}>Fila</button>
          {me.perfil === "gestor" && <button type="button" className="botao-link" onClick={() => ir({ nome: "configuracoes" })}>Configurações</button>}
        </>)}
      <span className="espaco"/>
      <TrocaEmpresa />
      {/* Perfil do cliente: nome de usuário da empresa cliente em destaque, a razão social embaixo e o nome da pessoa. */}
      <span className="discreto">{me.usuario?.nome}</span>
      {perfil && <span className="perfil-topo"><NomeEmpresa nome={perfil.nome} razaoSocial={perfil.razao_social}/></span>}
      <Sino />
      <BotaoSair />
    </nav>);
}

export function TelasCliente() {
    const { tela } = useSuporte();
    switch (tela.nome) {
        case "abrir": return <AbrirChamado key={tela.categoriaId ?? "nova"} categoriaInicial={tela.categoriaId}/>;
        case "meus": return <MeusChamados />;
        case "detalhe": return <DetalheCliente key={tela.id} id={tela.id}/>;
        default: return <CentralAjuda />;
    }
}

function TelasTime() {
    const { tela, me, pode, temModulo } = useSuporte();
    const MODULO_DA_TELA = {
        inicio: "inicio", central: "inicio", chat: "chat", "chat-historico": "chat",
        clientes: "clientes", empresas: "clientes", importar: "clientes", artigos: "artigos", avaliacoes: "relatorios",
        indicadores: "relatorios", relatorios: "relatorios", relatorio: "relatorios", personalizados: "relatorios", exportar: "relatorios",
    };
    const bloqueado = <div className="pagina"><p className="aviso aviso-atencao">Seu papel não tem acesso a esta tela.</p></div>;
    const so = (perm, el) => (pode(perm) ? el : bloqueado);
    switch (tela.nome) {
        case "detalhe": return <div className="pagina"><DetalheTime key={tela.id} id={tela.id}/></div>;
        case "abrir": return <div className="pagina"><AbrirChamado key={tela.categoriaId ?? "nova-time"} categoriaInicial={tela.categoriaId}/></div>;
        // Chamados: abas Sem responsável e Com responsável (os atalhos "meus…" do Início abrem a segunda).
        case "chamados": return <Fila key={tela.preset ?? "todos"} preset={tela.preset}/>;
        case "fila": return <Fila />;
        case "kanban": return <Fila key="quadro" visao="quadro"/>;
        case "configuracoes": return me.perfil === "gestor" ? <div className="pagina"><Configuracoes /></div> : <Fila />;
        case "admin": return <Administracao secao={tela.secao ?? ""}/>;
        // Ficha da empresa cliente (Clientes › empresa e Códigos de clientes): dados da Receita e edição.
        case "empresa-cliente": return so("clientes.ver", <FichaEmpresaCliente key={tela.id} id={tela.id}/>);
        // Telas antigas que viraram seção da Administração.
        case "chatbots": return <Administracao secao="chatbots"/>;
        case "chat-equipe": return <Administracao secao="chat-equipe"/>;
        // Acompanhamento do atendente: supervisão vê qualquer um; o atendente vê só o próprio.
        case "atendente": return pode("chamados.ver_todos") || pode("chat.supervisionar") || tela.id === me.usuario?.id
            ? <AtividadeAtendente key={tela.id} id={tela.id}/> : bloqueado;
    }
    if (!temModulo(MODULO_DA_TELA[tela.nome]))
        return <Fila />;
    switch (tela.nome) {
        case "inicio":
        case "central": return <Inicio />;
        case "chat": return so("chat.atender", <ConsoleChat />);
        case "chat-historico": return so("chat.atender", <HistoricoChat />);
        case "clientes": return so("clientes.ver", <Clientes />);
        case "empresas": return so("clientes.ver", <Empresas />);
        case "importar": return so("clientes.editar", <ImportarClientes />);
        case "artigos": return <Artigos />;
        // Indicadores, relatórios, avaliações e exportação: uma tela só (as telas antigas abrem nela).
        case "relatorios":
        case "indicadores":
        case "personalizados":
        case "exportar":
            return so("relatorios.ver", <Relatorios key={tela.nome}/>);
        case "relatorio": return so("relatorios.ver", <Relatorios key={tela.id} relatorio={tela.id}/>);
        case "avaliacoes": return so("relatorios.ver", <Relatorios key="avaliacoes" aba="satisfacao"/>);
        default: return <Fila />;
    }
}

