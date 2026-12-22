// Troca de empresa e saída (login autônomo). Só aparece quando a sessão veio do login próprio
// (acoesSessao no contexto); no SSO e na demonstração não aparece.
import { useEffect, useState } from "react";
import { useSuporte } from "../contexto";

export function TrocaEmpresa() {
    const { api, me, acoesSessao } = useSuporte();
    const [vinculos, setVinculos] = useState(null);
    const [erro, setErro] = useState(null);
    const ativo = !!acoesSessao?.trocar && !me.demonstracao;

    useEffect(() => {
        if (!ativo)
            return;
        api.get("/auth/vinculos").then((r) => setVinculos(r)).catch(() => setVinculos(null));
    }, [api, ativo]);

    if (!ativo || !vinculos)
        return null;
    // Sem outra empresa para trocar: não mostra. Empresa nova só chega por convite (decisão 0018).
    if (vinculos.dados.length < 2)
        return null;

    async function mudar(valor) {
        setErro(null);
        try {
            const r = await api.post("/auth/trocar-empresa", { usuario_id: valor });
            acoesSessao.trocar(r.sessao);
        }
        catch (e) {
            setErro(e);
        }
    }

    return (<label className="troca-empresa" title={erro?.message}>
      <span className="rotulo-oculto">Empresa</span>
      <select value={vinculos.atual ?? ""} onChange={(e) => mudar(e.target.value)} aria-label="Trocar de empresa">
        {vinculos.dados.map((v) => (<option key={v.usuario_id} value={v.usuario_id}>
            {v.conta_nome}{v.empresa_nome ? ` · ${v.empresa_nome}` : ""}{v.papel ? ` (${v.papel})` : ""}
          </option>))}
      </select>
    </label>);
}

/** Botão Sair. Com `children` (ex.: só um ícone), passe também `aria-label` e `title`. */
export function BotaoSair({ className = "botao-link", children = "Sair", ...resto }) {
    const { acoesSessao, me } = useSuporte();
    if (!acoesSessao?.sair || me.demonstracao)
        return null;
    return <button type="button" className={className} onClick={() => acoesSessao.sair()} {...resto}>{children}</button>;
}
