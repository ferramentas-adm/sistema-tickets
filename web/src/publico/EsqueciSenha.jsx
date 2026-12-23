// "Esqueci a senha" (manda o e-mail) e "Nova senha" (link do e-mail volta com o token de recuperação).
import { useState } from "react";
import { validarSenha } from "../../../compartilhado/acesso.js";
import { chamarApi } from "../api/cliente";
import { Campo, CampoSenha, CartaoEntrada, DICA_SENHA, ErroGeral, EscolhaEntrada, LinkTela, MSG_SENHAS_DIFERENTES, telaDeEntradaLembrada, useEnvio } from "./comum";

export function EsqueciSenha({ apiUrl, ir, email: emailInicial, de }) {
    const [email, setEmail] = useState(emailInicial ?? "");
    const [feito, setFeito] = useState(null);
    const { enviando, erro, erros, enviar } = useEnvio();
    // Volta para o login de onde a pessoa veio.
    const login = de ? { nome: de } : telaDeEntradaLembrada() ?? { nome: "entrar-cliente" };
    async function pedir(e) {
        e.preventDefault();
        const r = await enviar(() => chamarApi(apiUrl, "POST", "/auth/esqueci-senha", { email }));
        if (r)
            setFeito(r.mensagem);
    }
    return (<CartaoEntrada titulo="Esqueci a senha" subtitulo="Mandamos um link para você criar uma senha nova."
      rodape={<p><LinkTela ir={ir} tela={login}>Voltar para o login</LinkTela></p>}>
      {feito ? <div className="aviso aviso-sucesso" role="status">{feito}</div> : (<form onSubmit={pedir} noValidate>
          <ErroGeral erro={erro}/>
          <Campo rotulo="E-mail" nome="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} erro={erros.email}/>
          <button type="submit" className="botao-principal publico-botao-largo" disabled={enviando || !email}>{enviando ? "Enviando…" : "Enviar link"}</button>
        </form>)}
    </CartaoEntrada>);
}

export function RedefinirSenha({ apiUrl, ir, token }) {
    const [senha, setSenha] = useState("");
    const [confirmar, setConfirmar] = useState("");
    const [feito, setFeito] = useState(null);
    const lembrada = telaDeEntradaLembrada();
    const { enviando, erro, erros, setErros, enviar } = useEnvio();
    async function salvar(e) {
        e.preventDefault();
        const s = validarSenha(senha);
        const locais = {};
        if (!s.ok)
            locais.senha = s.motivo;
        // "Confirmar senha" fica só na tela: não vai para a API.
        if (confirmar !== senha)
            locais.confirmar_senha = MSG_SENHAS_DIFERENTES;
        if (Object.keys(locais).length) {
            setErros(locais);
            return;
        }
        const r = await enviar(() => chamarApi(apiUrl, "POST", "/auth/redefinir-senha", { token_recuperacao: token, senha }));
        if (r)
            setFeito(r.mensagem);
    }
    if (!token) {
        return (<CartaoEntrada titulo="Link incompleto">
          <p>Abra de novo o link do e-mail ou peça outro.</p>
          <button type="button" className="botao-secundario" onClick={() => ir({ nome: "esqueci" })}>Pedir outro link</button>
        </CartaoEntrada>);
    }
    return (<CartaoEntrada titulo="Criar uma senha nova">
      {feito ? (<>
          <div className="aviso aviso-sucesso" role="status">{feito}</div>
          {lembrada ? <button type="button" className="botao-principal publico-botao-largo" onClick={() => ir(lembrada)}>Entrar</button> : <EscolhaEntrada ir={ir}/>}
        </>) : (<form onSubmit={salvar} noValidate>
          <ErroGeral erro={erro}/>
          <CampoSenha rotulo="Nova senha" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} erro={erros.senha} dica={DICA_SENHA}/>
          <CampoSenha rotulo="Confirmar senha" nome="confirmar_senha" autoComplete="new-password" value={confirmar} onChange={(e) => setConfirmar(e.target.value)} erro={erros.confirmar_senha}/>
          <button type="submit" className="botao-principal publico-botao-largo" disabled={enviando || !senha}>{enviando ? "Salvando…" : "Salvar senha"}</button>
        </form>)}
    </CartaoEntrada>);
}
