// Estrutura da área do cliente final: menu lateral (Início, Solicitar serviço, Solicitar chamado, Contatos,
// Meus documentos e FAQ, com a pessoa logada no pé) e barra superior com a troca de empresa e o sino.
// Usa as mesmas classes do <Shell> do time (sistema.css e clivdesk.css).
import { useState } from "react";
import { NomeEmpresa } from "../../componentes/cnpj";
import { Logo } from "../../componentes/marca";
import { Sino } from "../../componentes/notificacoes";
import { BotaoSair, TrocaEmpresa } from "../../componentes/trocaEmpresa";
import { useSuporte } from "../../contexto";
import { Icone } from "../../sistema/icones";

// `telas`: nomes de tela que deixam o item ativo (ex.: abrir e detalhe ficam em Solicitar chamado).
export const MENU_CLIENTE = [
    { id: "inicio", rotulo: "Início", icone: "inicio", tela: { nome: "inicio" }, telas: ["inicio"] },
    { id: "servico", rotulo: "Solicitar serviço", icone: "servico", tela: { nome: "servico" }, telas: ["servico"] },
    { id: "chamado", rotulo: "Solicitar chamado", icone: "chamados", tela: { nome: "meus" }, telas: ["meus", "abrir", "detalhe"] },
    // Só na demonstração até existir o back-end (ContatosCliente.jsx).
    { id: "contatos", rotulo: "Contatos", icone: "contatos", tela: { nome: "contatos" }, telas: ["contatos"], soDemo: true },
    { id: "documentos", rotulo: "Meus documentos", icone: "documentos", tela: { nome: "documentos" }, telas: ["documentos"] },
    { id: "faq", rotulo: "FAQ", icone: "ajuda", tela: { nome: "central" }, telas: ["central"] },
];

const ITEM = Object.fromEntries(MENU_CLIENTE.map((m) => [m.id, m]));
// Distribuição do menu: Início sozinho, os pedidos juntos, os arquivos à parte; o FAQ fica no pé, junto da pessoa.
const GRUPOS_MENU = [
    { id: "inicio", itens: ["inicio"] },
    { id: "pedidos", rotulo: "Pedidos", itens: ["servico", "chamado", "contatos"] },
    { id: "arquivos", rotulo: "Arquivos", itens: ["documentos"] },
];

function ItemMenu({ item, tela, abrir }) {
    const ativo = item.telas.includes(tela.nome);
    return (<li className={ativo ? "grupo-ativo" : ""}>
      <button type="button" className={`menu-grupo ${ativo ? "ativo" : ""}`} aria-current={ativo ? "page" : undefined} onClick={() => abrir(item.tela)}>
        <Icone nome={item.icone}/> <span>{item.rotulo}</span>
      </button>
    </li>);
}

/** Até duas iniciais do nome (ex.: "Carla Cliente" vira "CC"). */
function iniciais(nome) {
    return (nome ?? "").trim().split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase() || "?";
}

export function ShellCliente({ children }) {
    const { me, tela, navegar } = useSuporte();
    const [menuMovel, setMenuMovel] = useState(false);
    const empresa = me.empresa_cliente ?? null;
    const nomeConta = me.conta.nome.replace(" (demonstração)", "");
    const abrir = (t) => { setMenuMovel(false); navegar(t); };

    return (<div className={`sistema sistema-cliente ${menuMovel ? "menu-aberto" : ""}`}>
      <aside className="lateral-menu" aria-label="Menu principal">
        <div className="marca-sistema">
          <Logo escuro/>
          {/* Empresa que presta o suporte (o assinante). */}
          <span className="marca-conta">
            {me.conta.marca_logo_url && <img src={me.conta.marca_logo_url} alt="" height={20}/>}
            <span>{nomeConta}</span>
          </span>
        </div>
        <nav className="menu-areas" aria-label="Áreas">
          {GRUPOS_MENU.map((grupo) => (<div key={grupo.id} className="menu-areas-grupo">
              {grupo.rotulo && <span className="menu-areas-rotulo" id={`menu-${grupo.id}`}>{grupo.rotulo}</span>}
              <ul className="menu-raiz" aria-labelledby={grupo.rotulo ? `menu-${grupo.id}` : undefined}>
                {grupo.itens.filter((id) => !ITEM[id].soDemo || me.demonstracao).map((id) => <ItemMenu key={id} item={ITEM[id]} tela={tela} abrir={abrir}/>)}
              </ul>
            </div>))}
        </nav>

        {/* Pé do menu: ajuda e a pessoa logada (iniciais, nome, empresa cliente e Sair). */}
        <div className="pe-lateral">
          <ul className="menu-raiz">
            <ItemMenu item={ITEM.faq} tela={tela} abrir={abrir}/>
          </ul>
          <div className="perfil-lateral" title={[me.usuario?.nome, empresa?.nome ?? empresa?.razao_social, me.usuario?.email].filter(Boolean).join("\n")}>
            <span className="perfil-lateral-avatar" aria-hidden="true">{iniciais(me.usuario?.nome)}</span>
            <div className="perfil-lateral-texto">
              <strong>{me.usuario?.nome}</strong>
              {empresa && <NomeEmpresa nome={empresa.nome} razaoSocial={empresa.razao_social}/>}
            </div>
            <BotaoSair className="perfil-lateral-sair" aria-label="Sair" title="Sair"><Icone nome="sair"/></BotaoSair>
          </div>
        </div>
      </aside>

      <div className="sistema-corpo">
        <header className="topo">
          <button type="button" className="botao-icone so-movel" aria-label="Abrir menu" onClick={() => setMenuMovel(!menuMovel)}><Icone nome="menu"/></button>
          <span className="espaco"/>
          <TrocaEmpresa />
          <Sino />
        </header>
        <main className="sistema-conteudo">{children}</main>
      </div>
      {menuMovel && <div className="sombra-menu" onClick={() => setMenuMovel(false)}/>}
    </div>);
}
