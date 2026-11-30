// Contexto compartilhado pelas telas: API, usuário logado e navegação interna.
// A navegação é por estado (sem rotas de URL) para o componente poder ser embutido
// em outra plataforma sem brigar com o roteador dela.
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ApiTickets } from "./api/cliente";
import type { Me } from "./api/tipos";

export type Tela =
  | { nome: "central" }
  | { nome: "abrir"; categoriaId?: string }
  | { nome: "meus" }
  | { nome: "detalhe"; id: string }
  | { nome: "fila" }
  | { nome: "configuracoes" };

type Contexto = {
  api: ApiTickets;
  me: Me;
  fuso: string;
  tela: Tela;
  ir: (t: Tela) => void;
  voltar: () => void;
};

const Ctx = createContext<Contexto | null>(null);

type PropsProvedor = {
  api: ApiTickets;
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
  const tela = pilha[pilha.length - 1];
  useEffect(() => {
    aoMudarTela?.(tela);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tela]);
  return (
    <Ctx.Provider value={{ api, me, fuso: me.conta.fuso_padrao, tela, ir, voltar }}>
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
