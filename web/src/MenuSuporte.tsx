// Menu flutuante do suporte para a plataforma de origem colocar em qualquer página.
// O cliente clica no botão do canto e escolhe: Abrir chamado, Meus chamados ou Chat ao vivo.
// Chamado e lista abrem num painel lateral, sem sair da página; o chat abre a janela de sempre.
// Quando um chamado é aberto, aoCriarChamado avisa a plataforma (id e número), para ela guardar
// e achar o chamado depois (GET /tickets?numero=… ou ?cliente_id_externo=…).
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiTickets, type ClienteApi } from "./api/cliente";
import type { Me } from "./api/tipos";
import { ProvedorSuporte, type Tela, useSuporte } from "./contexto";
import { WidgetChat } from "./sistema/Chat";
import { Icone } from "./sistema/icones";
import { TelasCliente } from "./SuporteTickets";

/** O que a plataforma recebe quando o cliente abre um chamado pelo menu. */
export type ChamadoCriado = { id: string; numero: number; assunto: string; status: string };

export type PropsMenuSuporte = {
  /** Base da API, terminando em /api/v1. */
  apiUrl?: string;
  /** Devolve o JWT SSO do cliente logado (pode buscar um novo no servidor da plataforma). */
  obterTokenSso?: () => string | Promise<string>;
  /** Alternativa a apiUrl/obterTokenSso: um cliente pronto (usado pela demonstração). */
  api?: ClienteApi;
  /** Canto da tela. Padrão: direita. */
  posicao?: "direita" | "esquerda";
  /** Avisado logo depois que o cliente abre um chamado pelo menu. */
  aoCriarChamado?: (chamado: ChamadoCriado) => void;
};

type Painel = null | "abrir" | "meus";

export function MenuSuporte({ apiUrl, obterTokenSso, api: apiPronta, posicao = "direita", aoCriarChamado }: PropsMenuSuporte) {
  const obter = useRef(obterTokenSso);
  obter.current = obterTokenSso;
  const aviso = useRef(aoCriarChamado);
  aviso.current = aoCriarChamado;
  const api = useMemo<ClienteApi>(() => {
    const base = apiPronta ?? new ApiTickets(apiUrl ?? "", () => (obter.current ? obter.current() : ""));
    // Mesmo cliente da API, observando a abertura de chamado para avisar a plataforma.
    return {
      get: (c) => base.get(c),
      patch: (c, b) => base.patch(c, b),
      put: (c, b) => base.put(c, b),
      apagar: (c) => base.apagar(c),
      post: async <T,>(c: string, b?: unknown) => {
        const r = await base.post<T>(c, b);
        if (c === "/tickets" && r && aviso.current) {
          const t = r as unknown as ChamadoCriado;
          // A resposta da abertura traz id e número; o assunto vem do que o cliente enviou.
          const enviado = (b ?? {}) as { assunto?: string };
          try { aviso.current({ id: t.id, numero: t.numero, assunto: t.assunto ?? enviado.assunto ?? "", status: t.status ?? "novo" }); } catch { /* erro da plataforma não quebra o suporte */ }
        }
        return r;
      },
    };
  }, [apiUrl, apiPronta]);

  const [me, setMe] = useState<Me | null>(null);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => { api.get<Me>("/me").then(setMe).catch(() => setFalhou(true)); }, [api]);
  // Sem login válido ou para quem não é cliente, o menu não aparece (o time usa <SuporteTickets>).
  if (falhou || (me && me.perfil !== "cliente")) return null;
  if (!me) return null;
  const cor = me.conta.marca_cor ?? undefined;
  return (
    <div className="suporte" style={cor ? ({ "--cor-marca": cor } as React.CSSProperties) : undefined}>
      <ProvedorSuporte api={api} me={me} inicial={[{ nome: "meus" }]}>
        <MenuFlutuante posicao={posicao} />
      </ProvedorSuporte>
    </div>
  );
}

function MenuFlutuante({ posicao }: { posicao: "direita" | "esquerda" }) {
  const { api, me } = useSuporte();
  const [menu, setMenu] = useState(false);
  const [painel, setPainel] = useState<Painel>(null);
  const [versao, setVersao] = useState(0);
  const [chat, setChat] = useState(false);
  const [chatAtivo, setChatAtivo] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!(me.demonstracao || me.modulos?.includes("chat"))) return;
    api.get<{ ativo: boolean }>("/chat/config").then((c) => setChatAtivo(!!c?.ativo)).catch(() => undefined);
  }, [api, me]);
  // Esc fecha o que estiver aberto; clique fora fecha o menu.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") { setMenu(false); setPainel(null); } };
    const clique = (e: MouseEvent) => { if (menu && raiz.current && !raiz.current.contains(e.target as Node)) setMenu(false); };
    document.addEventListener("keydown", tecla);
    document.addEventListener("mousedown", clique);
    return () => { document.removeEventListener("keydown", tecla); document.removeEventListener("mousedown", clique); };
  }, [menu]);

  const abrirPainel = (p: Exclude<Painel, null>) => { setPainel(p); setVersao((v) => v + 1); setMenu(false); setChat(false); };
  const algoAberto = menu || chat || painel !== null;

  return (
    <>
      {painel && <PainelCliente key={versao} inicial={painel} aoFechar={() => setPainel(null)} posicao={posicao} />}
      {chatAtivo && <WidgetChat controle={{ aberto: chat, definir: setChat, posicao }} />}
      <div ref={raiz} className={`menu-suporte pos-${posicao}`}>
        {menu && (
          <div className="menu-suporte-opcoes" role="menu" aria-label="Suporte">
            <button type="button" role="menuitem" onClick={() => abrirPainel("abrir")}>
              <Icone nome="mais" /><span><strong>Abrir chamado</strong><small>Conte o que aconteceu e acompanhe por aqui</small></span>
            </button>
            <button type="button" role="menuitem" onClick={() => abrirPainel("meus")}>
              <Icone nome="meus" /><span><strong>Meus chamados</strong><small>Veja o andamento e responda</small></span>
            </button>
            {chatAtivo && (
              <button type="button" role="menuitem" onClick={() => { setChat(true); setMenu(false); setPainel(null); }}>
                <Icone nome="chat" /><span><strong>Chat ao vivo</strong><small>Fale agora com o suporte</small></span>
              </button>
            )}
          </div>
        )}
        <button type="button" className="widget-botao menu-suporte-botao" aria-haspopup="menu" aria-expanded={algoAberto}
          aria-label={algoAberto ? "Fechar suporte" : "Abrir menu de suporte"}
          onClick={() => { if (algoAberto) { setMenu(false); setChat(false); setPainel(null); } else setMenu(true); }}>
          <Icone nome={algoAberto ? "fechar" : "ajuda"} tamanho={26} />
        </button>
      </div>
    </>
  );
}

/** Painel lateral com as telas do cliente (abrir chamado, lista e detalhe), com navegação própria. */
function PainelCliente({ inicial, aoFechar, posicao }: { inicial: "abrir" | "meus"; aoFechar: () => void; posicao: "direita" | "esquerda" }) {
  const { api, me } = useSuporte();
  return (
    <ProvedorSuporte api={api} me={me} inicial={[{ nome: inicial } as Tela]}>
      <ConteudoPainel aoFechar={aoFechar} posicao={posicao} />
    </ProvedorSuporte>
  );
}


function ConteudoPainel({ aoFechar, posicao }: { aoFechar: () => void; posicao: string }) {
  const { tela, navegar } = useSuporte();
  const corpo = useRef<HTMLDivElement>(null);
  useEffect(() => { corpo.current?.scrollTo?.({ top: 0 }); }, [tela]);
  return (
    <>
      <div className="menu-suporte-sombra" onClick={aoFechar} />
      <aside className={`menu-suporte-painel pos-${posicao}`} role="dialog" aria-modal="true" aria-label="Suporte">
        <header className="menu-suporte-topo">
          <strong>Suporte</strong>
          <span className="espaco" />
          {tela.nome !== "meus" && <button type="button" className="botao-link" onClick={() => navegar({ nome: "meus" })}>Meus chamados</button>}
          {tela.nome !== "abrir" && <button type="button" className="botao-link" onClick={() => navegar({ nome: "abrir" })}>Novo chamado</button>}
          <button type="button" className="botao-icone" aria-label="Fechar" onClick={aoFechar}><Icone nome="fechar" /></button>
        </header>
        <div className="menu-suporte-corpo" ref={corpo}>
          <TelasCliente />
        </div>
      </aside>
    </>
  );
}
