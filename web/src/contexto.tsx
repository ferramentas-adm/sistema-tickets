// Contexto compartilhado pelas telas: API, usuário logado e navegação interna.
// A navegação é por estado (sem rotas de URL) para o componente poder ser embutido
// em outra plataforma sem brigar com o roteador dela.
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ClienteApi } from "./api/cliente";
import type { Me } from "./api/tipos";

export type NomeTela =
  // cliente
  | "central" | "abrir" | "meus" | "detalhe"
  // time
  | "inicio" | "fila" | "chamados" | "kanban" | "configuracoes"
  | "chat" | "chat-historico" | "chat-equipe"
  | "clientes" | "empresas" | "importar" | "contatos"
  | "avaliacoes" | "chatbots" | "artigos"
  | "indicadores" | "relatorios" | "relatorio" | "personalizados" | "exportar"
  | "admin" | "atendente";

/** Tela atual. `id`: chamado/relatório; `preset`: atalho de lista; `secao`: seção da administração. */
export type Tela = { nome: NomeTela; id?: string; categoriaId?: string; preset?: string; secao?: string };

type Contexto = {
  api: ClienteApi;
  me: Me;
  fuso: string;
  tela: Tela;
  ir: (t: Tela) => void;
  /** Navega pelo menu: começa uma nova pilha (o Voltar não volta para o menu anterior). */
  navegar: (t: Tela) => void;
  voltar: () => void;
  /** Usuário tem a permissão do módulo? (sem papel definido, cai no perfil). */
  pode: (perm: string) => boolean;
  /** O back-end já oferece este módulo? (na demonstração, todos). */
  temModulo: (m?: string) => boolean;
};

const Ctx = createContext<Contexto | null>(null);

type PropsProvedor = {
  api: ClienteApi;
  me: Me;
  inicial: Tela[];
  /** Avisa a plataforma a cada troca de tela (ex.: para atualizar a URL dela). */
  aoMudarTela?: (t: Tela) => void;
  children: React.ReactNode;
};

export function ProvedorSuporte({ api, me, inicial, aoMudarTela, children }: PropsProvedor) {
  const [pilha, setPilha] = useState<Tela[]>(inicial);
  const ir = useCallback((t: Tela) => setPilha((p) => [...p, t]), []);
  const voltar = useCallback(() => setPilha((p) => (p.length > 1 ? p.slice(0, -1) : p)), []);
  const navegar = useCallback((t: Tela) => setPilha([t]), []);
  const tela = pilha[pilha.length - 1];
  const pode = useCallback((perm: string) => {
    if (me.permissoes_sistema) return me.permissoes_sistema.includes(perm);
    // Sem o módulo de papéis (API real de hoje): gestor tem tudo; atendente, o básico.
    if (me.perfil === "gestor" || me.perfil === "sistema") return true;
    return me.perfil === "atendente" && ["chamados.atender", "chat.atender", "clientes.ver"].includes(perm);
  }, [me]);
  useEffect(() => {
    aoMudarTela?.(tela);
    window.scrollTo?.({ top: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tela]);
  return (
    <Ctx.Provider value={{ api, me, fuso: me.conta.fuso_padrao, tela, ir, navegar, voltar, pode,
      temModulo: (m?: string) => !m || !!me.demonstracao || !!me.modulos?.includes(m) }}>
      {children}
    </Ctx.Provider>
  );
}

export function useSuporte(): Contexto {
  const c = useContext(Ctx);
  if (!c) throw new Error("useSuporte fora do ProvedorSuporte");
  return c;
}

/** Carrega dados da API e expõe estado de carregamento, erro e recarga. */
export function useCarregar<T>(carregar: () => Promise<T>, deps: unknown[]) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState<Error | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    carregar()
      .then((d) => ativo && (setDados(d), setErro(null)))
      .catch((e) => ativo && setErro(e))
      .finally(() => ativo && setCarregando(false));
    return () => {
      ativo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, versao]);

  return { dados, erro, carregando, recarregar: () => setVersao((v) => v + 1) };
}
