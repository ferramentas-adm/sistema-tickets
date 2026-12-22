// Peças comuns das telas públicas do login autônomo (landing, entrar, convite, senha).
// Não há cadastro público (decisão 0018): a empresa e o cliente entram por convite.
// Estas telas só falam com a nossa API (chamarApi), nunca com o Supabase.
import { useRef, useState } from "react";
import { chamarApi } from "../api/cliente";

/**
 * Painel preto da marca ao lado do formulário (telas de entrada, 13/12/2026): a frase do produto
 * e os três prazos, com o mesmo bloco de números do card-chave do ClivDesk.
 */
export function PainelMarca() {
    return (<aside className="publico-painel" aria-label="Sobre o ClivDesk">
      <p className="publico-painel-frase">Cada chamado com dono, <mark className="cd-marca-texto">prazo</mark> e histórico.</p>
      <div className="cd-card-chave publico-painel-prazos">
        <ul>
          <li><span className="cd-card-chave-numero">24h</span><span><b>Básico</b>Dúvida de uso</span></li>
          <li><span className="cd-card-chave-numero">48h</span><span><b>Intermediário</b>Integração e automação</span></li>
          <li><span className="cd-card-chave-numero">72h</span><span><b>Avançado</b>Erro de sistema</span></li>
        </ul>
        <p>Horas úteis: o prazo pausa em Aguardando cliente e pula os feriados.</p>
      </div>
    </aside>);
}

/** Tela de entrada: o painel da marca à esquerda e o formulário à direita (empilha no celular). */
export function CartaoEntrada({ titulo, subtitulo, children, rodape }) {
    return (<main className="publico-centro publico-dividido">
      <PainelMarca/>
      <div className="publico-coluna-form">
        <section className="publico-cartao" aria-labelledby="publico-titulo">
          <h1 id="publico-titulo">{titulo}</h1>
          {subtitulo && <p className="discreto publico-subtitulo">{subtitulo}</p>}
          {children}
        </section>
        {rodape && <div className="publico-rodape-cartao">{rodape}</div>}
      </div>
    </main>);
}

/** Campo de formulário com mensagem de erro ligada ao campo. */
export function Campo({ rotulo, nome, erro, dica, ...props }) {
    const id = `campo-${nome}`;
    return (<label className="campo" htmlFor={id}>
      <span>{rotulo}</span>
      <input id={id} name={nome} aria-invalid={erro ? true : undefined} aria-describedby={erro ? `${id}-erro` : dica ? `${id}-dica` : undefined} {...props}/>
      {dica && !erro && <small id={`${id}-dica`} className="discreto">{dica}</small>}
      {erro && <small id={`${id}-erro`} className="publico-erro-campo">{erro}</small>}
    </label>);
}

/** Dica das telas que criam senha (regra em compartilhado/acesso.js › validarSenha). */
export const DICA_SENHA = "Pelo menos 8 caracteres, com letras, números e um caractere especial (ex.: ! @ # $ %).";
/** "Confirmar senha" é conferido só na tela e nunca vai para a API. */
export const MSG_SENHAS_DIFERENTES = "As senhas não conferem.";

export function CampoSenha({ rotulo = "Senha", nome = "senha", ...props }) {
    const [ver, setVer] = useState(false);
    return (<div className="publico-senha">
      <Campo rotulo={rotulo} nome={nome} type={ver ? "text" : "password"} {...props}/>
      <button type="button" className="botao-link publico-ver-senha" onClick={() => setVer(!ver)} aria-pressed={ver}>{ver ? "Ocultar" : "Mostrar"}</button>
    </div>);
}

export function AceiteTermos({ valor, onChange, erro, ir }) {
    return (<div className="publico-aceite">
      <label className="campo-check">
        <input type="checkbox" checked={valor} onChange={(e) => onChange(e.target.checked)} aria-invalid={erro ? true : undefined}/>
        <span>Li e aceito os <button type="button" className="botao-link" onClick={() => ir({ nome: "termos" })}>termos de uso e a política de privacidade</button> (LGPD).</span>
      </label>
      {erro && <small className="publico-erro-campo">{erro}</small>}
    </div>);
}

export function ErroGeral({ erro }) {
    if (!erro)
        return null;
    return <div className="aviso aviso-erro" role="alert">{erro.message ?? String(erro)}</div>;
}

/** Envia um formulário: guarda "enviando", o erro geral e os erros por campo (campo vindo da API). */
export function useEnvio() {
    const [enviando, setEnviando] = useState(false);
    const [erro, setErro] = useState(null);
    const [erros, setErros] = useState({});
    async function enviar(fn) {
        setEnviando(true);
        setErro(null);
        setErros({});
        try {
            return await fn();
        }
        catch (e) {
            if (e?.campo)
                setErros({ [e.campo]: e.message });
            else
                setErro(e);
            return undefined;
        }
        finally {
            setEnviando(false);
        }
    }
    return { enviando, erro, erros, setErros, setErro, enviar };
}

const CHAVE_TELA = "clivdesk-tela-entrada";
const TELAS_ENTRADA = ["entrar-cliente", "entrar-colaborador", "entrar-empresa"];

/**
 * A tela de entrada usada por último neste navegador, para quem volta cair direto no login. Só o nome da tela fica
 * guardado: e-mail e senha nunca. Quem os guarda (se a pessoa aceitar) e preenche é o próprio navegador.
 */
export function telaDeEntradaLembrada() {
    try {
        const nome = localStorage.getItem(CHAVE_TELA);
        return TELAS_ENTRADA.includes(nome) ? { nome } : null;
    }
    catch {
        return null;
    }
}

/** Login deu certo: lembra a tela e pede ao navegador para guardar o acesso (é ele quem pergunta à pessoa). */
function lembrarEntrada(tela, email, senha) {
    try {
        localStorage.setItem(CHAVE_TELA, tela);
    }
    catch { /* sem storage: volta pela landing */ }
    // Chrome e Edge. Os outros navegadores perguntam sozinhos ao enviar o formulário.
    if (window.PasswordCredential)
        navigator.credentials.store(new window.PasswordCredential({ id: email, password: senha })).catch(() => { });
}

/** Formulário de login com e-mail e senha ("empresa" ou "cliente"). `tela` é a tela de entrada em que ele está. */
export function FormLogin({ apiUrl, tipo, tela, aoResultado, ir }) {
    const form = useRef(null);
    const { enviando, erro, erros, setErros, enviar } = useEnvio();
    // Campos sem estado do React: o que o navegador preenche sozinho nem sempre avisa a tela, e seria apagado ou ignorado.
    const valor = (nome) => form.current.elements[nome].value;
    async function entrar(e) {
        e.preventDefault();
        const email = valor("email").trim(), senha = valor("senha");
        if (!email || !senha) {
            setErros({ ...(!email && { email: "Informe o e-mail." }), ...(!senha && { senha: "Informe a senha." }) });
            return;
        }
        const r = await enviar(() => chamarApi(apiUrl, "POST", "/auth/login", { tipo, email, senha }));
        if (!r)
            return;
        lembrarEntrada(tela, email, senha);
        aoResultado(r);
    }
    return (<form ref={form} onSubmit={entrar} noValidate>
      {/* 403 sem_vinculo: a senha confere, mas o e-mail ainda não tem acesso. A mensagem da API diz a quem pedir o convite. */}
      {erro?.codigo === "sem_vinculo"
          ? <div className="aviso aviso-atencao" role="alert">{erro.message}</div>
          : <ErroGeral erro={erro}/>}
      <Campo rotulo="E-mail" nome="email" type="email" autoComplete="username" required erro={erros.email}/>
      <CampoSenha autoComplete="current-password" required erro={erros.senha}/>
      <div className="publico-linha-acoes">
        <button type="button" className="botao-link" onClick={() => ir({ nome: "esqueci", email: valor("email") })}>Esqueci a senha</button>
        <button type="submit" className="botao-principal" disabled={enviando}>{enviando ? "Entrando…" : "Entrar"}</button>
      </div>
    </form>);
}
