// Parte pública do sistema (login autônomo): landing, entrar como cliente, colaborador ou empresa, escolha de
// empresa, convite e senha. Não há cadastro público nem código de acesso (decisão 0018): a empresa
// é cadastrada no painel da plataforma e cada pessoa entra pelo convite que recebe por e-mail.
// Cada tela tem o próprio endereço (caminhos.js) e entra no histórico: os botões Voltar e Avançar do navegador
// funcionam. O conteúdo da tela (token do convite, e-mail digitado) fica só na memória, nunca no endereço.
import { useEffect, useRef, useState } from "react";
import { AceitarConvite } from "./AceitarConvite";
import { caminhoDaTela, telaDoCaminho, tituloDaTela } from "./caminhos";
import { LinkTela } from "./comum";
import { EntrarCliente } from "./EntrarCliente";
import { EntrarColaborador } from "./EntrarColaborador";
import { EntrarEmpresa } from "./EntrarEmpresa";
import { EscolherEmpresa } from "./EscolherEmpresa";
import { EsqueciSenha, RedefinirSenha } from "./EsqueciSenha";
import { Landing, Logo, Termos } from "./Landing";
import "../estilos.css";
import "../clivdesk.css";
import "./publico.css";

/**
 * Tela inicial a partir da URL de abertura. Tira os tokens da barra de endereço (o de recuperação
 * vem no fragmento "#access_token=…&type=recovery" do link do Supabase Auth). O caminho fica.
 */
export function telaDaUrl(loc = window.location) {
    const q = new URLSearchParams(loc.search);
    const h = new URLSearchParams(loc.hash.replace(/^#/, ""));
    let tela = null;
    if (q.get("convite"))
        tela = { nome: "convite", token: q.get("convite") };
    else if (h.get("type") === "recovery" || q.get("redefinir"))
        tela = { nome: "redefinir", token: h.get("access_token") };
    else
        tela = telaDoCaminho(loc.pathname);
    if (q.get("convite") || q.get("redefinir") || loc.hash) {
        const resto = new URLSearchParams(loc.search);
        for (const k of ["convite", "redefinir"])
            resto.delete(k);
        const s = resto.toString();
        history.replaceState(null, "", `${tela ? caminhoDaTela(tela.nome) : "/"}${s ? `?${s}` : ""}`);
    }
    return tela;
}

const novaChave = () => Math.random().toString(36).slice(2);

/**
 * @param apiUrl     URL da API (…/api/v1)
 * @param inicial    tela inicial (telaDaUrl) ou null para a landing
 * @param aoEntrar   recebe a sessão emitida pela API ({ token_sessao, expira_em, usuario, conta } ou,
 *                   para o operador da plataforma, { token_sessao, expira_em, plataforma: true, usuario })
 * @param aoVoltar   volta para o sistema (quando já há sessão)
 * @param aoLandingPronta  chamado quando a landing já pode aparecer (CSS carregado)
 * @param rodape     conteúdo extra no rodapé (ex.: atalho do SSO no ambiente local)
 */
export function Publico({ apiUrl, inicial, aoEntrar, aoVoltar, aoLandingPronta, rodape }) {
    const [tela, setTela] = useState(() => inicial ?? { nome: "landing" });
    const [aviso, setAviso] = useState(null);
    // As telas visitadas, pela chave guardada em history.state.
    const telas = useRef(new Map());

    function registrar(t, metodo, anterior) {
        const chave = novaChave();
        telas.current.set(chave, t);
        history[metodo]({ publico: chave, anterior }, "", `${caminhoDaTela(t.nome)}${location.search}`);
    }
    function ir(t) {
        setAviso(null);
        registrar(t, "pushState", true);
        setTela(t);
        window.scrollTo?.({ top: 0 });
    }
    const voltar = () => (history.state?.anterior ? history.back() : ir({ nome: "landing" }));

    useEffect(() => {
        registrar(tela, "replaceState", !!history.state?.anterior);
        function aoNavegar(e) {
            const guardada = telas.current.get(e.state?.publico);
            const nova = guardada ?? telaDoCaminho(location.pathname) ?? { nome: "landing" };
            setAviso(null);
            // As âncoras da landing (#prazos) também passam por aqui: a tela continua a mesma.
            setTela((atual) => (!guardada && atual.nome === nova.nome ? atual : nova));
        }
        window.addEventListener("popstate", aoNavegar);
        return () => {
            window.removeEventListener("popstate", aoNavegar);
            document.title = tituloDaTela(null);
        };
    }, []);
    // A landing cuida do próprio título.
    useEffect(() => {
        if (tela.nome !== "landing")
            document.title = tituloDaTela(tela.nome);
    }, [tela.nome]);

    /** Resultado do login, da escolha da empresa ou do convite. */
    function aoResultado(r) {
        if (r.resultado === "sessao") {
            if (r.aviso) {
                setAviso({ texto: r.aviso, continuar: () => aoEntrar(r.sessao) });
                return;
            }
            aoEntrar(r.sessao);
        }
        else if (r.resultado === "escolher")
            ir({ nome: "escolher", token: r.token_identidade, vinculos: r.vinculos, aviso: r.aviso });
    }

    const props = { apiUrl, ir, aoResultado };
    let conteudo;
    if (aviso) {
        conteudo = (<main className="publico-centro"><section className="publico-cartao">
          <h1>Atenção</h1>
          <div className="aviso aviso-atencao" role="status">{aviso.texto}</div>
          <button type="button" className="botao-principal" onClick={aviso.continuar}>Continuar</button>
        </section></main>);
    }
    else {
        switch (tela.nome) {
            case "entrar-empresa": conteudo = <EntrarEmpresa {...props} aviso={tela.aviso} avisoTipo={tela.avisoTipo}/>; break;
            case "entrar-colaborador": conteudo = <EntrarColaborador {...props} aviso={tela.aviso} avisoTipo={tela.avisoTipo}/>; break;
            case "entrar-cliente": conteudo = <EntrarCliente {...props} aviso={tela.aviso} avisoTipo={tela.avisoTipo}/>; break;
            case "escolher": conteudo = <EscolherEmpresa {...props} token={tela.token} vinculos={tela.vinculos} aviso={tela.aviso}/>; break;
            case "convite": conteudo = <AceitarConvite {...props} token={tela.token}/>; break;
            case "esqueci": conteudo = <EsqueciSenha {...props} email={tela.email} de={tela.de}/>; break;
            case "redefinir": conteudo = <RedefinirSenha {...props} token={tela.token}/>; break;
            case "termos": conteudo = <Termos voltar={voltar}/>; break;
            default:
                // A landing tem topo e rodapé próprios (Taste Skill: header.nav fixo e footer.closing), sem o topo das outras telas.
                return <Landing ir={ir} aviso={tela.aviso} aoVoltar={aoVoltar} aoPronta={aoLandingPronta} rodape={rodape}/>;
        }
    }

    return (<div className="suporte publico">
      <header className="publico-topo">
        <LinkTela ir={ir} tela={{ nome: "landing" }} className="publico-marca"><Logo/><span className="rotulo-oculto">, página inicial</span></LinkTela>
        <span className="espaco"/>
        {aoVoltar
            ? <button type="button" className="botao-terciario publico-topo-link" onClick={aoVoltar}>Voltar ao sistema</button>
            : <LinkTela ir={ir} tela={{ nome: "landing" }} className="publico-topo-link">Voltar ao site</LinkTela>}
      </header>
      {conteudo}
      <footer className="publico-rodape">
        <span>ClivDesk · um produto <strong>GS</strong> Grupo Silva</span>
        <LinkTela ir={ir} tela={{ nome: "termos" }}>Termos de uso e privacidade</LinkTela>
        {rodape}
      </footer>
    </div>);
}
