// Parte pública do sistema (login autônomo): landing, entrar como cliente, colaborador ou empresa, escolha de
// empresa, convite e senha. Não há cadastro público nem código de acesso (decisão 0018): a empresa
// é cadastrada no painel da plataforma e cada pessoa entra pelo convite que recebe por e-mail.
// Navegação por estado, como o resto das telas; da URL só são lidos ?convite= e o link de nova
// senha (telaDaUrl), além dos caminhos /entrar, /entrar/colaborador, /entrar/empresa e /termos.
import { useState } from "react";
import { AceitarConvite } from "./AceitarConvite";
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
 * Tela inicial a partir da URL de abertura. Limpa a barra de endereço (o token de recuperação
 * vem no fragmento "#access_token=…&type=recovery" do link do Supabase Auth).
 */
export function telaDaUrl(loc = window.location) {
    const q = new URLSearchParams(loc.search);
    const h = new URLSearchParams(loc.hash.replace(/^#/, ""));
    let tela = null;
    if (q.get("convite"))
        tela = { nome: "convite", token: q.get("convite") };
    else if (h.get("type") === "recovery" || q.get("redefinir"))
        tela = { nome: "redefinir", token: h.get("access_token") };
    // caminhos dos links da landing (o clique troca a tela sem recarregar; o caminho vale para abrir em outra aba)
    else if (/^\/entrar\/?$/.test(loc.pathname))
        tela = { nome: "entrar-cliente" };
    else if (/^\/entrar\/colaborador\/?$/.test(loc.pathname))
        tela = { nome: "entrar-colaborador" };
    else if (/^\/entrar\/empresa\/?$/.test(loc.pathname))
        tela = { nome: "entrar-empresa" };
    else if (/^\/termos\/?$/.test(loc.pathname))
        tela = { nome: "termos" };
    if (tela || loc.hash) {
        const resto = new URLSearchParams(loc.search);
        for (const k of ["convite", "redefinir"])
            resto.delete(k);
        const s = resto.toString();
        history.replaceState(null, "", `/${s ? `?${s}` : ""}`);
    }
    return tela;
}

/**
 * @param apiUrl     URL da API (…/api/v1)
 * @param inicial    tela inicial (telaDaUrl) ou null para a landing
 * @param aoEntrar   recebe a sessão emitida pela API ({ token_sessao, expira_em, usuario, conta } ou,
 *                   para o operador da plataforma, { token_sessao, expira_em, plataforma: true, usuario })
 * @param aoVoltar   volta para o sistema (quando já há sessão)
 * @param rodape     conteúdo extra no rodapé (ex.: atalho do SSO no ambiente local)
 */
export function Publico({ apiUrl, inicial, aoEntrar, aoVoltar, rodape }) {
    const [pilha, setPilha] = useState(() => [inicial ?? { nome: "landing" }]);
    const [aviso, setAviso] = useState(null);
    const tela = pilha[pilha.length - 1];
    const ir = (t) => { setAviso(null); setPilha((p) => [...p, t]); window.scrollTo?.({ top: 0 }); };
    const voltar = () => setPilha((p) => (p.length > 1 ? p.slice(0, -1) : [{ nome: "landing" }]));
    const inicio = () => { setAviso(null); setPilha([{ nome: "landing" }]); window.scrollTo?.({ top: 0 }); };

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
            case "esqueci": conteudo = <EsqueciSenha {...props} email={tela.email}/>; break;
            case "redefinir": conteudo = <RedefinirSenha {...props} token={tela.token}/>; break;
            case "termos": conteudo = <Termos voltar={voltar}/>; break;
            default:
                // A landing tem topo e rodapé próprios (Taste Skill: header.nav fixo e footer.closing), sem o topo das outras telas.
                return <Landing ir={ir} aviso={tela.aviso} aoVoltar={aoVoltar} rodape={rodape}/>;
        }
    }

    return (<div className="suporte publico">
      <header className="publico-topo">
        <button type="button" className="publico-marca" onClick={inicio} aria-label="ClivDesk, página inicial">
          <Logo/>
        </button>
        <span className="espaco"/>
        {aoVoltar && <button type="button" className="botao-terciario" onClick={aoVoltar}>Voltar ao sistema</button>}
        <nav className="publico-topo-acoes" aria-label="Entrar">
          <button type="button" className="botao-secundario" onClick={() => ir({ nome: "entrar-cliente" })}>Entrar como cliente</button>
          <button type="button" className="botao-secundario" onClick={() => ir({ nome: "entrar-colaborador" })}>Entrar como colaborador</button>
          <button type="button" className="botao-principal" onClick={() => ir({ nome: "entrar-empresa" })}>Entrar como empresa</button>
        </nav>
      </header>
      {conteudo}
      <footer className="publico-rodape">
        <span>ClivDesk · um produto <strong>GS</strong> Grupo Silva</span>
        <button type="button" className="botao-terciario" onClick={() => ir({ nome: "termos" })}>Termos de uso e privacidade</button>
        {rodape}
      </footer>
    </div>);
}
