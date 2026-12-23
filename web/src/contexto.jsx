// Contexto compartilhado pelas telas: API, usuário logado e navegação interna.
// A navegação é por estado (sem rotas de URL) para o componente poder ser embutido
// em outra plataforma sem brigar com o roteador dela.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const Ctx = createContext(null);

// Chat ao vivo e chatbots saíram de todas as telas em 18/12/2026 (pedido do usuário): a conversa com o cliente é
// em Contatos. A API e as tabelas continuam. Este é o único lugar que liga ou desliga.
const MODULOS_FORA_DAS_TELAS = ["chat", "chatbots"];
export const moduloLigado = (me, m) => !m || (!MODULOS_FORA_DAS_TELAS.includes(m) && (!!me.demonstracao || !!me.modulos?.includes(m)));

// acoesSessao (login autônomo): { sair(), trocar(sessao) }; ausente no SSO e na demonstração.
export function ProvedorSuporte({ api, me, inicial, aoMudarTela, acoesSessao, children }) {
    const [pilha, setPilha] = useState(inicial);
    const ir = useCallback((t) => setPilha((p) => [...p, t]), []);
    const voltar = useCallback(() => setPilha((p) => (p.length > 1 ? p.slice(0, -1) : p)), []);
    const navegar = useCallback((t) => setPilha([t]), []);
    const tela = pilha[pilha.length - 1];
    const pode = useCallback((perm) => {
        if (me.permissoes_sistema)
            return me.permissoes_sistema.includes(perm);
        // Sem o módulo de papéis (API real de hoje): o Operador (perfil gestor) tem tudo; o Colaborador, o básico.
        if (me.perfil === "gestor" || me.perfil === "sistema")
            return true;
        return me.perfil === "atendente" && ["chamados.atender", "chat.atender", "clientes.ver"].includes(perm);
    }, [me]);
    useEffect(() => {
        aoMudarTela?.(tela);
        window.scrollTo?.({ top: 0 });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tela]);
    return (<Ctx.Provider value={{ api, me, fuso: me.conta.fuso_padrao, tela, ir, navegar, voltar, pode, acoesSessao,
            temModulo: (m) => moduloLigado(me, m) }}>
      {children}
    </Ctx.Provider>);
}

export function useSuporte() {
    const c = useContext(Ctx);
    if (!c)
        throw new Error("useSuporte fora do ProvedorSuporte");
    return c;
}

/**
 * Carrega dados da API e expõe estado de carregamento, erro e recarga.
 * `atualizar` busca de novo em silêncio: não mostra o carregamento e, se falhar, mantém o que já estava na tela.
 */
export function useCarregar(carregar, deps) {
    const [dados, setDados] = useState(null);
    const [erro, setErro] = useState(null);
    const [carregando, setCarregando] = useState(true);
    const [versao, setVersao] = useState(0);
    // Cada carga tem um número: a resposta de uma carga antiga nunca passa por cima da mais nova.
    const carga = useRef(0);
    const emCurso = useRef(false);

    useEffect(() => {
        const n = ++carga.current;
        const vale = () => n === carga.current;
        emCurso.current = true;
        setCarregando(true);
        carregar()
            .then((d) => vale() && (setDados(d), setErro(null)))
            .catch((e) => vale() && setErro(e))
            .finally(() => { if (vale()) {
                emCurso.current = false;
                setCarregando(false);
            } });
        return () => {
            carga.current++;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [...deps, versao]);

    function atualizar() {
        if (emCurso.current)
            return;
        const n = carga.current;
        const vale = () => n === carga.current;
        emCurso.current = true;
        carregar()
            .then((d) => vale() && (setDados(d), setErro(null)))
            .catch(() => { /* a próxima volta tenta de novo */ })
            .finally(() => { if (vale())
                emCurso.current = false; });
    }

    return { dados, erro, carregando, recarregar: () => setVersao((v) => v + 1), atualizar };
}

const ATUALIZAR_MS = 10_000;

/** Chama `atualizar` a cada 10 segundos com a aba do navegador à vista, e na hora em que a pessoa volta para ela. */
export function useAtualizacaoAutomatica(atualizar) {
    const ultima = useRef(atualizar);
    ultima.current = atualizar;
    useEffect(() => {
        const seVisivel = () => { if (!document.hidden)
            ultima.current(); };
        const t = setInterval(seVisivel, ATUALIZAR_MS);
        document.addEventListener("visibilitychange", seVisivel);
        return () => {
            clearInterval(t);
            document.removeEventListener("visibilitychange", seVisivel);
        };
    }, []);
}

