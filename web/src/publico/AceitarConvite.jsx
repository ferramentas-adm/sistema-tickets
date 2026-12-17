// Aceite de convite (link do e-mail: /?convite=<token>). Vale para os dois tipos (decisão 0018):
// - "equipe": Operador da conta (papel Dono, convite do painel da plataforma) ou equipe da empresa
//   (Colaborador, Gestor, Supervisor ou papel da conta), convidada pelo Operador;
// - "cliente": cliente final de uma empresa cliente, convidado pelo Operador.
// O papel vem da API já com o nome de tela (rotuloPapel: "Dono" aparece como "Operador").
// tem_login (POST /auth/convite/consultar): quem já tem senha só a informa; quem não tem cria
// a senha aqui (nome, senha, confirmar senha e aceite dos termos).
import { useEffect, useState } from "react";
import { validarSenha } from "../../../compartilhado/acesso.js";
import { chamarApi } from "../api/cliente";
import { AceiteTermos, Campo, CampoSenha, CartaoEntrada, DICA_SENHA, ErroGeral, MSG_SENHAS_DIFERENTES, useEnvio } from "./comum";

/** Título e subtítulo do cartão conforme o tipo do convite. */
function textos(convite) {
    if (convite.tipo === "cliente") {
        return {
            titulo: `Convite de ${convite.conta}`,
            subtitulo: `${convite.conta} convidou você para abrir chamados pela empresa ${convite.empresa ?? "cliente"}. O convite é para ${convite.email}.`,
        };
    }
    return {
        titulo: `Equipe de ${convite.conta}`,
        subtitulo: `Você foi convidado como ${convite.papel ?? "membro da equipe"}. O convite é para ${convite.email}.`,
    };
}

export function AceitarConvite({ apiUrl, ir, token, aoResultado }) {
    const [convite, setConvite] = useState(null);
    const [erroConvite, setErroConvite] = useState(null);
    // "criar": não tem login ainda; "entrar": já tem senha (vem de tem_login).
    const [modo, setModo] = useState("criar");
    const [f, setF] = useState({ nome: "", senha: "", aceite_termos: false });
    const [confirmar, setConfirmar] = useState("");
    const { enviando, erro, erros, setErros, enviar } = useEnvio();

    useEffect(() => {
        let ativo = true;
        chamarApi(apiUrl, "POST", "/auth/convite/consultar", { token })
            .then((c) => {
                if (!ativo)
                    return;
                setConvite(c);
                setModo(c.tem_login ? "entrar" : "criar");
                setF((x) => ({ ...x, nome: c.nome ?? "" }));
            })
            .catch((e) => ativo && setErroConvite(e));
        return () => { ativo = false; };
    }, [apiUrl, token]);

    async function aceitar(e) {
        e.preventDefault();
        if (modo === "criar") {
            const s = validarSenha(f.senha);
            const locais = {};
            if (!s.ok)
                locais.senha = s.motivo;
            // "Confirmar senha" fica só na tela: não vai para a API.
            if (confirmar !== f.senha)
                locais.confirmar_senha = MSG_SENHAS_DIFERENTES;
            if (f.nome.trim().length < 2)
                locais.nome = "Informe o seu nome.";
            if (!f.aceite_termos)
                locais.aceite_termos = "Para continuar, aceite os termos de uso e a política de privacidade.";
            if (Object.keys(locais).length) {
                setErros(locais);
                return;
            }
        }
        const corpo = modo === "criar" ? { token, criar_conta: true, nome: f.nome.trim(), senha: f.senha, aceite_termos: f.aceite_termos } : { token, senha: f.senha };
        const r = await enviar(() => chamarApi(apiUrl, "POST", "/auth/convite/aceitar", corpo).catch((x) => {
            // O e-mail ganhou login depois da consulta: passa a pedir só a senha.
            if (x.codigo === "identidade_existente")
                setModo("entrar");
            throw x;
        }));
        if (r)
            aoResultado(r);
    }

    if (erroConvite) {
        return (<CartaoEntrada titulo="Convite indisponível">
          <div className="aviso aviso-erro" role="alert">{erroConvite.message}</div>
          <div className="publico-linha-acoes">
            <button type="button" className="botao-secundario" onClick={() => ir({ nome: "entrar-cliente" })}>Entrar como cliente</button>
            <button type="button" className="botao-secundario" onClick={() => ir({ nome: "entrar-colaborador" })}>Entrar como colaborador</button>
            <button type="button" className="botao-secundario" onClick={() => ir({ nome: "entrar-empresa" })}>Entrar como empresa</button>
          </div>
        </CartaoEntrada>);
    }
    if (!convite)
        return <CartaoEntrada titulo="Convite"><p className="carregando" role="status">Abrindo o convite…</p></CartaoEntrada>;

    const { titulo, subtitulo } = textos(convite);
    const criar = modo === "criar";
    return (<CartaoEntrada titulo={titulo} subtitulo={subtitulo}>
      {!criar && <p className="discreto">Este e-mail já tem login no ClivDesk. Informe a sua senha para aceitar.</p>}
      <form onSubmit={aceitar} noValidate>
        <ErroGeral erro={erro}/>
        <Campo rotulo="E-mail" nome="email" type="email" value={convite.email} readOnly/>
        {criar && <Campo rotulo="Seu nome" nome="nome" autoComplete="name" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} erro={erros.nome}/>}
        <CampoSenha rotulo={criar ? "Crie uma senha" : "Senha"} autoComplete={criar ? "new-password" : "current-password"} value={f.senha}
          onChange={(e) => setF({ ...f, senha: e.target.value })} erro={erros.senha} dica={criar ? DICA_SENHA : undefined}/>
        {criar && <CampoSenha rotulo="Confirmar senha" nome="confirmar_senha" autoComplete="new-password" value={confirmar}
            onChange={(e) => setConfirmar(e.target.value)} erro={erros.confirmar_senha}/>}
        {criar && <AceiteTermos valor={f.aceite_termos} onChange={(v) => setF({ ...f, aceite_termos: v })} erro={erros.aceite_termos} ir={ir}/>}
        <button type="submit" className="botao-principal publico-botao-largo" disabled={enviando || !f.senha}>{enviando ? "Entrando…" : "Aceitar e entrar"}</button>
      </form>
      {!criar && <button type="button" className="botao-link" onClick={() => ir({ nome: "esqueci", email: convite.email })}>Esqueci a senha</button>}
    </CartaoEntrada>);
}
