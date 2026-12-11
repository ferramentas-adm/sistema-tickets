// SÓ AMBIENTE LOCAL. Página de exemplo de uma plataforma (o Silva Connect) com o botão flutuante
// do suporte, do jeito que a plataforma vai embutir: <MenuSuporte apiUrl obterTokenSso aoCriarChamado />.
// Abra pelo simulador (npm run local:connect → botão "Plataforma" de um cliente).
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { type ChamadoCriado, MenuSuporte } from "./MenuSuporte";

const API = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:44321/functions/v1/api/v1";
const CHAVE = "suporte-plataforma-sso";

function lerToken(): string | null {
  const daUrl = new URLSearchParams(location.search).get("sso");
  if (daUrl) {
    try { sessionStorage.setItem(CHAVE, daUrl); } catch { /* segue só com a URL */ }
    history.replaceState(null, "", location.pathname);
    return daUrl;
  }
  try { return sessionStorage.getItem(CHAVE); } catch { return null; }
}

function Plataforma() {
  const [token] = useState(lerToken);
  // O que a plataforma guardaria no banco dela ao receber aoCriarChamado.
  const [registrados, setRegistrados] = useState<(ChamadoCriado & { quando: string })[]>([]);
  return (
    <div className="exemplo-plataforma">
      <header className="exemplo-topo"><strong>Silva Connect</strong><nav>Painel · Leads · Relatórios · Configurações</nav></header>
      <main className="exemplo-conteudo">
        <h1>Painel</h1>
        <p>Esta é uma página de exemplo da plataforma. O suporte aparece só como o botão redondo no canto inferior direito.</p>
        <div className="exemplo-cartoes">
          <div><span>Leads hoje</span><strong>128</strong></div>
          <div><span>Reuniões marcadas</span><strong>14</strong></div>
          <div><span>Conversão</span><strong>11%</strong></div>
        </div>
        <section className="exemplo-registro">
          <h2>Chamados registrados pela plataforma</h2>
          <p>Quando o cliente abre um chamado pelo menu, o aviso <code>aoCriarChamado</code> chega aqui com o id e o número. A plataforma guarda e depois acha o chamado na API (<code>GET /tickets?numero=…</code>).</p>
          {registrados.length === 0 ? <p className="exemplo-vazio">Nenhum ainda. Clique no botão do canto e abra um chamado.</p> : (
            <ul>{registrados.map((c) => <li key={c.id}><strong>#{c.numero}</strong> {c.assunto} <small>· id {c.id} · {c.quando}</small></li>)}</ul>
          )}
        </section>
        {!token && <p className="exemplo-vazio">Sem login. Abra esta página pelo simulador (botão “Plataforma” de um cliente).</p>}
      </main>
      {token && (
        <MenuSuporte apiUrl={API} obterTokenSso={() => token}
          aoCriarChamado={(c) => setRegistrados((r) => [{ ...c, quando: new Date().toLocaleTimeString("pt-BR") }, ...r])} />
      )}
    </div>
  );
}

const css = document.createElement("style");
css.textContent = `
  body { margin: 0; font-family: system-ui, sans-serif; background: #f4f6fa; color: #1d2433; }
  .exemplo-topo { background: #12305f; color: #fff; padding: 14px 24px; display: flex; gap: 24px; align-items: center; }
  .exemplo-topo nav { opacity: .8; font-size: 14px; }
  .exemplo-conteudo { max-width: 960px; margin: 24px auto; padding: 0 16px; }
  .exemplo-cartoes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 16px 0; }
  .exemplo-cartoes div, .exemplo-registro { background: #fff; border: 1px solid #dde3ec; border-radius: 10px; padding: 16px; }
  .exemplo-cartoes span { display: block; font-size: 13px; color: #5b6475; } .exemplo-cartoes strong { font-size: 26px; }
  .exemplo-registro h2 { font-size: 16px; margin: 0 0 8px; } .exemplo-vazio { color: #5b6475; }
`;
document.head.append(css);
createRoot(document.getElementById("raiz")!).render(<StrictMode><Plataforma /></StrictMode>);
