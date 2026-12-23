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
// O componente decide as telas pelo perfil do usuário: cliente ou equipe (Colaborador ou Operador).
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiTickets } from "./api/cliente";
import { Carregando, MensagemErro } from "./componentes/comuns";
import { moduloLigado, ProvedorSuporte, useSuporte } from "./contexto";
import { AbrirChamado } from "./telas/cliente/AbrirChamado";
import { CentralAjuda } from "./telas/cliente/CentralAjuda";
import { DetalheCliente } from "./telas/cliente/DetalheCliente";
import { InicioCliente } from "./telas/cliente/InicioCliente";
import { MeusChamados } from "./telas/cliente/MeusChamados";
import { ShellCliente } from "./telas/cliente/ShellCliente";
import { ContatosCliente } from "./telas/cliente/ContatosCliente";
import { MeusDocumentos } from "./telas/cliente/MeusDocumentos";
import { SolicitarServico } from "./telas/cliente/TelasGenericas";
import { Configuracoes } from "./telas/operador/Configuracoes";
import { DetalheTime } from "./telas/time/DetalheTime";
import { Fila } from "./telas/time/Fila";
import { Acessos } from "./sistema/Acessos";
import { Administracao } from "./sistema/Admin";
import { AtividadeAtendente } from "./sistema/Atendente";
import { ConsoleChat, HistoricoChat, WidgetChat } from "./sistema/Chat";
import { Clientes } from "./sistema/Clientes";
import { Contatos } from "./sistema/Contatos";
import { FichaEmpresaCliente } from "./sistema/FichaEmpresa";
import { PastasClientes } from "./sistema/PastasClientes";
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
            cliente ? { nome: "inicio" } : me.demonstracao || me.modulos?.includes("inicio") ? { nome: "inicio" } : { nome: "fila" },
            ...(chamadoInicial ? [{ nome: "detalhe", id: chamadoInicial }] : []),
        ]}>
        {cliente ? (<>
            <ShellCliente><TelasCliente /></ShellCliente>
            {moduloLigado(me, "chat") && <WidgetChat />}
          </>) : (<Shell><TelasTime /></Shell>)}
      </ProvedorSuporte>
    </div>);
}

export function TelasCliente() {
    const { tela, me } = useSuporte();
    switch (tela.nome) {
        case "abrir": return <AbrirChamado key={tela.categoriaId ?? "nova"} categoriaInicial={tela.categoriaId}/>;
        case "meus": return <MeusChamados />;
        case "detalhe": return <DetalheCliente key={tela.id} id={tela.id}/>;
        case "inicio": return <InicioCliente />;
        case "servico": return <SolicitarServico />;
        case "documentos": return <MeusDocumentos />;
        case "contatos": return moduloLigado(me, "contatos") ? <ContatosCliente /> : <CentralAjuda />;
        default: return <CentralAjuda />;
    }
}

function TelasTime() {
    const { tela, me, pode, temModulo } = useSuporte();
    const MODULO_DA_TELA = {
        inicio: "inicio", central: "inicio", chat: "chat", "chat-historico": "chat",
        clientes: "clientes", artigos: "artigos", avaliacoes: "relatorios",
        indicadores: "relatorios", relatorios: "relatorios", relatorio: "relatorios", personalizados: "relatorios", exportar: "relatorios",
    };
    const bloqueado = <div className="pagina"><p className="aviso aviso-atencao">Seu papel não tem acesso a esta tela.</p></div>;
    const so = (perm, el) => (pode(perm) ? el : bloqueado);
    switch (tela.nome) {
        case "detalhe": return <div className="pagina"><DetalheTime key={tela.id} id={tela.id}/></div>;
        case "abrir": return <div className="pagina"><AbrirChamado key={tela.categoriaId ?? "nova-time"} categoriaInicial={tela.categoriaId} empresaInicial={tela.empresaId}/></div>;
        // Chamados: abas Sem responsável e Com responsável (os atalhos "meus…" do Início abrem a segunda).
        case "chamados": return <Fila key={tela.preset ?? "todos"} preset={tela.preset}/>;
        case "fila": return <Fila />;
        case "contatos": return <Contatos />;
        case "kanban": return <Fila key="quadro" visao="quadro"/>;
        case "configuracoes": return me.perfil === "gestor" ? <div className="pagina"><Configuracoes /></div> : <Fila />;
        case "acessos": return so("admin.equipe", <Acessos aba={tela.aba}/>);
        case "admin": return <Administracao secao={tela.secao ?? ""}/>;
        // Ficha da empresa cliente (Clientes › ficha completa e Acessos › Acessos de clientes): dados da Receita e edição.
        case "empresa-cliente": return so("clientes.ver", <FichaEmpresaCliente key={tela.id} id={tela.id}/>);
        case "pastas-clientes": return so("clientes.ver", <PastasClientes key={tela.id} inicial={{ id: tela.id, nome: tela.empresa }}/>);
        // Telas antigas que viraram seção de Configurações.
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

