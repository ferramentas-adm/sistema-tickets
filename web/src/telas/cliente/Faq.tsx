// Perguntas frequentes (base de conhecimento) para o cliente. A API já devolve só as
// publicadas do produto da empresa dele; aqui só mostramos, buscamos e registramos
// visualização e "isso ajudou?".
import { useState } from "react";
import type { Artigo } from "../../api/tiposSistema";
import { useCarregar, useSuporte } from "../../contexto";

/** Carrega o FAQ visível para quem está logado. Se falhar, segue sem FAQ (a tela continua útil). */
export function useFaq() {
  const { api } = useSuporte();
  return useCarregar(async () => {
    try { return (await api.get<{ dados: Artigo[] }>("/artigos")).dados; } catch { return [] as Artigo[]; }
  }, []);
}

/** Agrupa por seção, na ordem em que aparecem (a API ordena pela ordem do FAQ). */
export function porSecao(artigos: Artigo[]): [string, Artigo[]][] {
  const grupos = new Map<string, Artigo[]>();
  for (const a of artigos) {
    const s = a.secao ?? "Outras perguntas";
    grupos.set(s, [...(grupos.get(s) ?? []), a]);
  }
  return [...grupos.entries()];
}

export function PerguntaFaq({ artigo }: { artigo: Artigo }) {
  const { api } = useSuporte();
  const [visto, setVisto] = useState(false);
  const [voto, setVoto] = useState<boolean | null>(null);
  function abrir(e: React.SyntheticEvent<HTMLDetailsElement>) {
    if (!e.currentTarget.open || visto) return;
    setVisto(true);
    api.get(`/artigos/${artigo.id}`).catch(() => undefined); // conta a visualização
  }
  async function votar(util: boolean) {
    setVoto(util);
    try { await api.post(`/artigos/${artigo.id}/util`, { util }); } catch { /* o voto é opcional */ }
  }
  return (
    <details className="pergunta-faq" onToggle={abrir}>
      <summary>{artigo.titulo}</summary>
      <div className="resposta-faq">
        <p>{artigo.resposta}</p>
        {artigo.url && <p><a href={artigo.url} target="_blank" rel="noopener noreferrer">Ver o tutorial completo</a></p>}
        <div className="voto-faq" aria-live="polite">
          {voto === null ? (
            <>
              <span className="discreto">Isso ajudou?</span>
              <button type="button" className="botao-link" onClick={() => votar(true)}>Sim</button>
              <button type="button" className="botao-link" onClick={() => votar(false)}>Não</button>
            </>
          ) : (
            <span className="discreto">{voto ? "Que bom! Obrigado pelo retorno." : "Obrigado. Se precisar, abra um chamado que o time ajuda."}</span>
          )}
        </div>
      </div>
    </details>
  );
}

export function ListaFaq({ artigos }: { artigos: Artigo[] }) {
  return <div className="lista-faq">{artigos.map((a) => <PerguntaFaq key={a.id} artigo={a} />)}</div>;
}
