// Página da DEMONSTRAÇÃO: as telas reais do suporte com a API de demonstração (em memória).
// Gera um único HTML que abre direto no navegador, sem servidor e sem internet.
import { StrictMode, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { SuporteTickets } from "../SuporteTickets";
import { apiDemo, recomecarDemonstracao, usuariosDemo } from "./apiDemo";
import { U } from "./dados";
import "./demo.css";

const NA_BARRA = [
    [U.carla, "Cliente"], [U.bruno, "Cliente"], [U.andre, "Encarregado"], ["u-patricia", "Auditoria"], [U.gabriela, "Operadora"],
];
const DICA = {
    [U.carla]: "Cliente da Empresa Demonstração: abre chamados, usa o chat (botão no canto inferior direito), avalia, confirma ou reabre.",
    [U.bruno]: "Cliente de outra empresa: não vê os chamados da Carla.",
    [U.andre]: "Colaborador, com os cargos Analista de CRM e Encarregado, nas filas Básico e Intermediário: chamados, quadro, chat ao vivo e clientes. Sem relatórios nem administração.",
    "u-patricia": "Colaboradora com o cargo Auditoria: responde contatos e acompanha chamados, sem responder ao cliente neles.",
    [U.gabriela]: "Operadora: a conta principal da empresa. Tudo, inclusive convidar a equipe e os clientes, a ficha da conta, permissões, e-mail, API e webhooks.",
};

function Demo() {
    const [usuario, setUsuario] = useState(() => {
        // Abre como Operadora: o sistema da equipe aparece de cara (a Carla mostra o lado do cliente).
        try {
            return sessionStorage.getItem("demo-usuario") ?? U.gabriela;
        }
        catch {
            return U.gabriela;
        }
    });
    const [versao, setVersao] = useState(0);
    const [ajuda, setAjuda] = useState(false);
    const api = useMemo(() => apiDemo(usuario), [usuario, versao]);
    // A barra da demonstração fica grudada no alto: o menu lateral começa logo abaixo dela (demo.css).
    const barra = useRef(null);
    useEffect(() => {
        const el = barra.current;
        if (!el || typeof ResizeObserver === "undefined")
            return;
        const medir = () => document.documentElement.style.setProperty("--demo-barra-altura", `${el.offsetHeight}px`);
        const obs = new ResizeObserver(medir);
        obs.observe(el);
        medir();
        return () => obs.disconnect();
    }, []);

    function trocar(uid) {
        try {
            sessionStorage.setItem("demo-usuario", uid);
        }
        catch { /* ignora */ }
        setUsuario(uid);
    }

    return (<>
      <div ref={barra} className="demo-barra" role="region" aria-label="Demonstração">
        <span className="demo-selo" title="Data e hora em que este arquivo foi gerado">Versão de teste · {__VERSAO_DEMO__}</span>
        <span className="demo-texto">Entrar como:</span>
        <div className="demo-usuarios" role="radiogroup" aria-label="Usuário">
          {NA_BARRA.map(([id, papel]) => {
            const u = usuariosDemo().find((x) => x.id === id);
            if (!u)
                return null;
            return (<button key={id} type="button" role="radio" aria-checked={usuario === id} className={usuario === id ? "ativo" : ""} title={DICA[id]} onClick={() => trocar(id)}>
                {u.nome.split(" ")[0]} <small>({papel})</small>
              </button>);
        })}
        </div>
        <span className="demo-espaco"/>
        <button type="button" className="demo-link" onClick={() => setAjuda(!ajuda)} aria-expanded={ajuda}>Como testar</button>
        <button type="button" className="demo-link" onClick={() => {
            if (confirm("Apagar tudo o que você fez na demonstração e voltar aos dados iniciais?")) {
                recomecarDemonstracao();
                setVersao((v) => v + 1);
            }
        }}>Recomeçar</button>
      </div>
      {ajuda && (<div className="demo-ajuda">
          <p><strong>Dados fictícios.</strong> Nada é enviado para lugar nenhum; o que você fizer fica salvo só neste navegador.</p>
          <ol>
            <li><strong>Chat:</strong> como <strong>Carla</strong>, clique no botão redondo no canto inferior direito, passe pelo chatbot e escolha "Falar com um consultor". Troque para <strong>André</strong> › Chat ao vivo, aceite a conversa e responda. Volte para a Carla, encerre e dê a nota.</li>
            <li><strong>Chamados:</strong> como Carla, abra um chamado (escreva "senha: 123" para ver o mascaramento). Como André, assuma, grave nota interna e responda pedindo retorno.</li>
            <li><strong>Contatos:</strong> como Carla, Contatos › Novo contato: escolha um assunto (alguns pedem briefing) e veja a espera. Como André, abra o contato em Todos e responda. Como Gabriela, use Designar para ver o aviso de transferência e, em Administração › Assuntos de contato, mude a ordem e o "Pede briefing".</li>
            <li><strong>Quadro:</strong> em Chamados, troque a visualização para Quadro (no alto da tela) e arraste cartões entre as colunas. Os filtros ficam na própria tela.</li>
            <li><strong>Indicadores e relatórios:</strong> como <strong>Gabriela</strong>, abra Relatórios, clique num indicador para abrir o relatório dele, alterne Gráfico ⇄ Tabela e use Exportar dados para escolher as colunas.</li>
            <li><strong>Satisfação:</strong> Relatórios › Satisfação (indicadores e avaliações). Chatbots ficam em Administração › Atendimento online (edite o fluxo e teste no simulador).</li>
            <li><strong>Administração:</strong> como Gabriela, Administração › Configurações da conta: políticas, e-mail (simule um e-mail chegando), API e tokens, webhooks, papéis e permissões.</li>
            <li><strong>CNPJ:</strong> como Gabriela, Clientes › Empresas (ou Administração › Acessos de clientes) › "Nova empresa cliente": digite um CNPJ válido para ver os dados da Receita. CNPJ começando com 99 aparece como baixado; com 97, a Receita fica "fora do ar". Clique no nome da empresa para ver a ficha e "Atualizar da Receita". A ficha da sua empresa fica em Administração › Conta, e o bloqueio de CNPJ irregular em Configurações gerais.</li>
          </ol>
          <p className="discreto">{DICA[usuario]}</p>
        </div>)}
      <SuporteTickets key={`${usuario}-${versao}`} api={api}/>
    </>);
}

createRoot(document.getElementById("raiz")).render(<StrictMode><Demo /></StrictMode>);

