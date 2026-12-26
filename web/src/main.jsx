// Página das telas (npm run web:dev, ou web/dist servido pelo servidor Express).
//
// Login autônomo: sem sessão, mostra a parte pública (landing, entrar, convite, senha).
// Com a sessão emitida pela API, mostra <SuporteTickets>; se a sessão é de um operador da
// plataforma (sessao.plataforma, decisão 0018), mostra o painel da plataforma. A sessão fica só
// nesta aba (sessionStorage).
//
// SSO (segundo caminho, ambiente local): `npm run web:sso -- cliente` (ou atendente) imprime
// um link com ?sso=<jwt>; o simulador do Silva Connect (`npm run local:connect`) também abre por aqui.
import { StrictMode, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { API } from "./api/endereco";
import { PainelPlataforma } from "./painel/PainelPlataforma";
import { telaDeEntradaLembrada } from "./publico/comum";
import { Publico, telaDaUrl } from "./publico/Publico";
import { SuporteTickets } from "./SuporteTickets";

const CHAVE_SSO = "suporte-dev-sso";
const CHAVE_SESSAO = "suporte-sessao";
// Ao sair, o tempo máximo com a tela do sistema parada à espera da landing; depois disso entra a espera com o logo.
const ESPERA_LANDING_MS = 700;
// Link direto para um chamado: http://localhost:5173/?chamado=<id>
const CHAMADO = new URLSearchParams(location.search).get("chamado");
// Lida uma vez ao carregar (telaDaUrl tira os tokens da barra de endereço; o StrictMode chama inicializadores duas vezes).
const TELA_DA_URL = telaDaUrl();

function guardar(chave, valor) {
    try {
        if (valor === null)
            sessionStorage.removeItem(chave);
        else
            sessionStorage.setItem(chave, typeof valor === "string" ? valor : JSON.stringify(valor));
    }
    catch { /* sem storage: segue só na memória */ }
}

/** O que fica guardado da sessão: o token, a validade e se é do painel da plataforma. */
function sessaoGuardada(s, plataforma = !!s.plataforma) {
    return { token_sessao: s.token_sessao, expira_em: s.expira_em, ...(plataforma ? { plataforma: true } : {}) };
}

/** Avisa o servidor que a pessoa saiu: o token para de valer. Se o aviso falhar, ele vence sozinho em até 60 minutos. */
function encerrarNoServidor() {
    const s = lerSessao();
    if (s)
        fetch(`${API}${s.plataforma ? "/plataforma" : "/auth"}/sair`, { method: "POST", keepalive: true, headers: { Authorization: `Bearer ${s.token_sessao}` } }).catch(() => { });
}

function lerSso() {
    const daUrl = new URLSearchParams(location.search).get("sso");
    if (daUrl) {
        guardar(CHAVE_SSO, daUrl);
        history.replaceState(null, "", location.pathname); // tira o token da barra de endereço
        return daUrl;
    }
    try {
        return sessionStorage.getItem(CHAVE_SSO);
    }
    catch {
        return null;
    }
}

function lerSessao() {
    try {
        const s = JSON.parse(sessionStorage.getItem(CHAVE_SESSAO) ?? "null");
        return s?.token_sessao && Date.parse(s.expira_em) > Date.now() ? s : null;
    }
    catch {
        return null;
    }
}

/** Só no ambiente local: colar um JWT SSO (o mesmo que o simulador do Silva Connect gera). */
function EntrarSsoLocal({ aoEntrar, aoCancelar }) {
    const [colado, setColado] = useState("");
    return (<div className="suporte">
      <main className="tela">
        <h1>Entrar com JWT SSO (ambiente local)</h1>
        <p>Use o simulador do Silva Connect (<code>npm run local:connect</code>, depois <a href="http://localhost:5180">localhost:5180</a>) ou gere um link com <code>npm run web:sso -- cliente</code> (ou <code>atendente</code>). Também dá para colar o JWT:</p>
        <form onSubmit={(e) => { e.preventDefault(); aoEntrar(colado.trim()); }}>
          <label className="campo"><span>JWT SSO</span><textarea rows={4} value={colado} onChange={(e) => setColado(e.target.value)}/></label>
          <div className="acoes">
            <button type="button" className="botao-secundario" onClick={aoCancelar}>Voltar</button>
            <button type="submit" className="botao-principal" disabled={!colado.trim()}>Entrar</button>
          </div>
        </form>
      </main>
    </div>);
}

function App() {
    const [sso, setSso] = useState(lerSso);
    const [ssoManual, setSsoManual] = useState(false);
    const [sessao, setSessao] = useState(lerSessao);
    // Remonta <SuporteTickets> (ou o painel) ao entrar ou trocar de empresa (renovar a sessão não remonta).
    const [chave, setChave] = useState(0);
    // Tela pública pedida pela URL (?convite=, nova senha, /entrar, /entrar/colaborador, /entrar/empresa, /termos).
    // Sem isso e sem sessão, quem já entrou neste navegador cai na tela de login que usou por último, não na landing.
    const [publico, setPublico] = useState(() => {
        const tela = TELA_DA_URL ?? (sessao ? null : telaDeEntradaLembrada());
        return tela ? { inicial: tela } : null;
    });
    // Já saiu: uma resposta 401 atrasada da tela anterior não troca a landing pelo login.
    const saiu = useRef(false);
    const landingPronta = useRef(null);
    // Dentro do sistema o endereço é "/": o caminho do login não fica na barra, nem ao usar o Voltar do navegador.
    const noSistema = !!sso || (!!sessao && !publico);
    useEffect(() => {
        if (!noSistema)
            return undefined;
        const limpar = () => {
            if (location.pathname !== "/")
                history.replaceState(null, "", `/${location.search}`);
        };
        limpar();
        window.addEventListener("popstate", limpar);
        return () => window.removeEventListener("popstate", limpar);
    }, [noSistema]);

    if (sso) {
        return (<>
          <SuporteTickets apiUrl={API} obterTokenSso={() => sso} chamadoInicial={CHAMADO ?? undefined}/>
          <p className="rodape-dev">
            Ambiente local (SSO) · <button type="button" className="botao-link" onClick={() => { guardar(CHAVE_SSO, null); setSso(null); }}>sair</button>
          </p>
        </>);
    }
    if (ssoManual)
        return <EntrarSsoLocal aoEntrar={(t) => { guardar(CHAVE_SSO, t); setSso(t); setSsoManual(false); }} aoCancelar={() => setSsoManual(false)}/>;

    function entrar(s) {
        const guardada = sessaoGuardada(s);
        guardar(CHAVE_SESSAO, guardada);
        saiu.current = false;
        setSessao(guardada);
        setPublico(null);
        setChave((k) => k + 1);
    }
    function sair(motivo) {
        if (saiu.current)
            return;
        saiu.current = true;
        if (motivo !== "expirou")
            encerrarNoServidor();
        guardar(CHAVE_SESSAO, null);
        if (motivo === "expirou") {
            // volta para o login usado por último (o navegador preenche o que guardou); sem ele, para a landing
            const tela = telaDeEntradaLembrada() ?? { nome: "landing" };
            setSessao(null);
            setPublico({ inicial: { ...tela, aviso: "Sua sessão terminou. Entre de novo.", avisoTipo: "info" } });
            return;
        }
        const abrirLanding = () => {
            flushSync(() => {
                setSessao(null);
                setPublico({ inicial: { nome: "landing" } });
            });
            window.scrollTo(0, 0);
        };
        if (!document.startViewTransition) {
            abrirLanding();
            return;
        }
        // A tela do sistema fica parada até o CSS da landing chegar, e as duas se misturam (tempos em publico.css).
        const transicao = document.startViewTransition(() => {
            const pronta = new Promise((ok) => {
                landingPronta.current = ok;
                setTimeout(ok, ESPERA_LANDING_MS);
            });
            abrirLanding();
            return pronta;
        });
        transicao.ready.catch(() => { /* sem animação (aba escondida, por exemplo): a landing abre do mesmo jeito */ });
    }

    if (!sessao || publico) {
        return (<>
          <Publico key={JSON.stringify(publico?.inicial ?? null)} apiUrl={API} inicial={publico?.inicial ?? null}
            aoEntrar={entrar} aoVoltar={sessao ? () => setPublico(null) : undefined}
            aoLandingPronta={() => landingPronta.current?.()}
            rodape={import.meta.env.DEV ? <button type="button" className="botao-link" onClick={() => setSsoManual(true)}>Ambiente local: entrar com JWT SSO</button> : null}/>
        </>);
    }
    // Operador da plataforma: a sessão dele só abre /plataforma/* e /cnpj/consultar.
    if (sessao.plataforma) {
        return (<PainelPlataforma key={chave} apiUrl={API} sessao={sessao}
          aoSessaoNova={(s) => guardar(CHAVE_SESSAO, sessaoGuardada(s, true))}
          aoSair={sair}/>);
    }
    return (<SuporteTickets key={chave} apiUrl={API} sessao={sessao} chamadoInicial={CHAMADO ?? undefined}
      aoSessaoNova={(s) => guardar(CHAVE_SESSAO, sessaoGuardada(s, false))}
      aoSair={sair}
      aoTrocarSessao={entrar}/>);
}

createRoot(document.getElementById("raiz")).render(<StrictMode><App /></StrictMode>);
