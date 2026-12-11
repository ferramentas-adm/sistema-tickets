// Página de desenvolvimento local. Em produção quem renderiza <SuporteTickets> é a plataforma
// de origem, passando o JWT SSO gerado no servidor dela.
//
// Uso local: rode `npm run web:sso -- cliente` (ou atendente/gestor) na raiz do projeto e abra o
// link impresso. O token fica só nesta aba (sessionStorage).
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { SuporteTickets } from "./SuporteTickets";

const API = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:44321/functions/v1/api/v1";
const CHAVE = "suporte-dev-sso";
// Link direto para um chamado: http://localhost:5173/?chamado=<id>
const CHAMADO = new URLSearchParams(location.search).get("chamado");

function lerToken(): string | null {
  const daUrl = new URLSearchParams(location.search).get("sso");
  if (daUrl) {
    try { sessionStorage.setItem(CHAVE, daUrl); } catch { /* sem storage: segue só com a URL */ }
    history.replaceState(null, "", location.pathname); // tira o token da barra de endereço
    return daUrl;
  }
  try { return sessionStorage.getItem(CHAVE); } catch { return null; }
}

function Dev() {
  const [token, setToken] = useState(lerToken);
  const [colado, setColado] = useState("");
  if (!token) {
    return (
      <div className="suporte">
        <main className="tela">
          <h1>Suporte · ambiente local</h1>
          <p>Entre pelo simulador do Silva Connect (<code>npm run local:connect</code>, depois abra <a href="http://localhost:5180">localhost:5180</a>): lá você cria empresas e pessoas e clica em Entrar. Também dá para gerar um link com <code>npm run web:sso -- cliente</code> (ou <code>atendente</code>, <code>gestor</code>) ou colar um JWT SSO:</p>
          <form onSubmit={(e) => { e.preventDefault(); try { sessionStorage.setItem(CHAVE, colado); } catch { /* ignora */ } setToken(colado); }}>
            <label className="campo"><span>JWT SSO</span><textarea rows={4} value={colado} onChange={(e) => setColado(e.target.value)} /></label>
            <button type="submit" className="botao-principal" disabled={!colado.trim()}>Entrar</button>
          </form>
        </main>
      </div>
    );
  }
  return (
    <>
      <SuporteTickets apiUrl={API} obterTokenSso={() => token} chamadoInicial={CHAMADO ?? undefined} />
      <p className="rodape-dev">
        Ambiente local · <button type="button" className="botao-link" onClick={() => { try { sessionStorage.removeItem(CHAVE); } catch { /* ignora */ } location.reload(); }}>trocar usuário</button>
      </p>
    </>
  );
}

createRoot(document.getElementById("raiz")!).render(<StrictMode><Dev /></StrictMode>);
