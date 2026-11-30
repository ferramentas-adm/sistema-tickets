// Página da DEMONSTRAÇÃO: as telas reais do suporte com a API de demonstração (em memória).
// Gera um único HTML que abre direto no navegador, sem servidor e sem internet.
import { StrictMode, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { SuporteTickets } from "../SuporteTickets";
import { apiDemo, recomecarDemonstracao, usuariosDemo } from "./apiDemo";
import { U } from "./dados";
import "./demo.css";

const PERFIL = { cliente: "Cliente", atendente: "Atendente", gestor: "Gestora" } as const;
const DICA: Record<string, string> = {
  [U.carla]: "Cliente da Empresa Demonstração: abre chamados, responde, confirma ou reabre.",
  [U.bruno]: "Cliente de outra empresa: não vê os chamados da Carla.",
  [U.andre]: "Atende as filas Básico e Intermediário. Não vê a fila Avançado.",
  [U.gabriela]: "Gestora: vê todas as filas e mexe nas configurações.",
};

function Demo() {
  const [usuario, setUsuario] = useState<string>(() => {
    try { return sessionStorage.getItem("demo-usuario") ?? U.carla; } catch { return U.carla; }
  });
  const [versao, setVersao] = useState(0);
  const [ajuda, setAjuda] = useState(false);
  const api = useMemo(() => apiDemo(usuario), [usuario, versao]);

  function trocar(uid: string) {
    try { sessionStorage.setItem("demo-usuario", uid); } catch { /* ignora */ }
    setUsuario(uid);
  }

  return (
    <>
      <div className="demo-barra" role="region" aria-label="Demonstração">
        <span className="demo-selo">Demonstração</span>
        <span className="demo-texto">Entrar como:</span>
        <div className="demo-usuarios" role="radiogroup" aria-label="Usuário">
          {usuariosDemo().map((u) => (
            <button key={u.id} type="button" role="radio" aria-checked={usuario === u.id}
              className={usuario === u.id ? "ativo" : ""} title={DICA[u.id]} onClick={() => trocar(u.id)}>
              {u.nome.split(" ")[0]} <small>({PERFIL[u.perfil]})</small>
            </button>
          ))}
        </div>
        <span className="demo-espaco" />
        <button type="button" className="demo-link" onClick={() => setAjuda(!ajuda)} aria-expanded={ajuda}>Como testar</button>
        <button type="button" className="demo-link" onClick={() => {
          if (confirm("Apagar tudo o que você fez na demonstração e voltar aos dados iniciais?")) { recomecarDemonstracao(); setVersao((v) => v + 1); }
        }}>Recomeçar</button>
      </div>
      {ajuda && (
        <div className="demo-ajuda">
          <p><strong>Dados fictícios.</strong> Nada é enviado para lugar nenhum; o que você fizer fica salvo só neste navegador.</p>
          <ol>
            <li>Como <strong>Carla</strong>, abra um chamado (escreva uma "senha: 123" na descrição para ver o mascaramento).</li>
            <li>Troque para <strong>André</strong>: veja o chamado na fila, assuma, grave uma nota interna e responda marcando "Aguardar resposta do cliente".</li>
            <li>Volte para <strong>Carla</strong>: a nota interna não aparece; responda e veja o prazo voltar a correr.</li>
            <li>Como <strong>André</strong>, escale para o nível Avançado: ele deixa de ver o chamado.</li>
            <li>Como <strong>Gabriela</strong>, assuma, resolva e veja as Configurações (prazos, filas, categorias, feriados).</li>
            <li>Como <strong>Carla</strong>, confirme a solução ou reabra. Use o sininho 🔔 para ver as notificações.</li>
          </ol>
          <p className="discreto">{DICA[usuario]}</p>
        </div>
      )}
      <SuporteTickets key={`${usuario}-${versao}`} api={api} />
    </>
  );
}

createRoot(document.getElementById("raiz")!).render(<StrictMode><Demo /></StrictMode>);
