// Peças comuns das telas públicas do login autônomo (landing, entrar, convite, senha).
// Não há cadastro público (decisão 0018): a empresa e o cliente entram por convite.
// Estas telas só falam com a nossa API (chamarApi), nunca com o Supabase.
import { useEffect, useRef, useState } from "react";
import { Building2, ChevronRight, Eye, EyeOff, Headphones, UserRound } from "lucide-react";
import { chamarApi } from "../api/cliente";
import { caminhoDaTela } from "./caminhos";
import { PainelMarca } from "./paineis";

/** Link para uma tela pública: tem endereço de verdade (abre em outra aba), mas o clique troca a tela sem recarregar. */
export function LinkTela({ ir, tela, className, children }) {
    return (<a className={className} href={caminhoDaTela(tela.nome)} onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1)
                return;
            e.preventDefault();
            ir(tela);
        }}>{children}</a>);
}

/** Tela de entrada: o painel à esquerda (um por público) e o formulário à direita. No celular, só o formulário. */
export function CartaoEntrada({ titulo, subtitulo, painel = <PainelMarca/>, children, rodape }) {
    return (<main className="publico-centro publico-dividido">
      {painel}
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

/** As três entradas, para quem ainda não disse qual é a sua (convite vencido, senha trocada). */
export function EscolhaEntrada({ ir }) {
    const entradas = [
        ["entrar-cliente", UserRound, "Cliente", "Abre e acompanha chamados"],
        ["entrar-colaborador", Headphones, "Colaborador", "Atende os clientes da empresa"],
        ["entrar-empresa", Building2, "Empresa", "Administra a conta"],
    ];
    return (<nav aria-label="Entrar como"><ul className="publico-lista-empresas">
        {entradas.map(([nome, Icone, rotulo, texto]) => (<li key={nome}>
            <LinkTela ir={ir} tela={{ nome }} className="publico-empresa publico-entrada">
              <Icone size={24} strokeWidth={1.5} aria-hidden="true"/>
              <span><strong>{rotulo}</strong><small className="discreto">{texto}</small></span>
              <ChevronRight size={20} strokeWidth={1.5} aria-hidden="true"/>
            </LinkTela>
          </li>))}
      </ul></nav>);
}

/** Campo de formulário com mensagem de erro ligada ao campo. `dentro`: botão dentro da caixa; `acao`: link na linha do rótulo. */
export function Campo({ rotulo, nome, erro, dica, dentro, acao, ...props }) {
    const id = `campo-${nome}`;
    // O link vem depois da caixa no HTML: Tab vai do e-mail direto para a senha.
    return (<div className="campo publico-campo">
      <label htmlFor={id}>{rotulo}</label>
      <div className="publico-caixa">
        <input id={id} name={nome} aria-invalid={erro ? true : undefined} aria-describedby={erro ? `${id}-erro` : dica ? `${id}-dica` : undefined} {...props}/>
        {dentro}
      </div>
      {dica && !erro && <small id={`${id}-dica`} className="discreto">{dica}</small>}
      {erro && <small id={`${id}-erro`} className="publico-erro-campo">{erro}</small>}
      {acao && <div className="publico-campo-acao">{acao}</div>}
    </div>);
}

/** Dica das telas que criam senha (regra em compartilhado/acesso.js › validarSenha). */
export const DICA_SENHA = "Pelo menos 8 caracteres, com letras, números e um caractere especial (ex.: ! @ # $ %).";
/** "Confirmar senha" é conferido só na tela e nunca vai para a API. */
export const MSG_SENHAS_DIFERENTES = "As senhas não conferem.";

export function CampoSenha({ rotulo = "Senha", nome = "senha", ...props }) {
    const [ver, setVer] = useState(false);
    const [caps, setCaps] = useState(false);
    const conferirCaps = (e) => setCaps(!!e.getModifierState?.("CapsLock"));
    const Icone = ver ? EyeOff : Eye;
    return (<div className="publico-senha">
      <Campo rotulo={rotulo} nome={nome} type={ver ? "text" : "password"} onKeyDown={conferirCaps} onKeyUp={conferirCaps} {...props}
        dentro={<button type="button" className="publico-ver-senha" onClick={() => setVer(!ver)} aria-pressed={ver} aria-label="Mostrar senha" title={ver ? "Ocultar senha" : "Mostrar senha"}>
          <Icone size={20} strokeWidth={1.5} aria-hidden="true"/></button>}/>
      <small className="discreto publico-caps" role="status">{caps ? "Caps Lock está ligado." : ""}</small>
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
    // Só com mouse: no celular, o teclado abriria por cima da tela.
    useEffect(() => {
        if (window.matchMedia?.("(pointer: fine)").matches)
            form.current.elements.email.focus({ preventScroll: true });
    }, []);
    // Deu erro: o foco vai para o campo a corrigir. O e-mail continua preenchido.
    useEffect(() => {
        const campo = erros.email ? "email" : erros.senha || erro ? "senha" : null;
        if (campo)
            form.current.elements[campo].select();
    }, [erro, erros]);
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
      <Campo rotulo="E-mail" nome="email" type="email" inputMode="email" autoCapitalize="none" spellCheck={false} autoComplete="username" required erro={erros.email}/>
      <CampoSenha autoComplete="current-password" required erro={erros.senha}
        acao={<LinkTela ir={(t) => ir({ ...t, email: valor("email"), de: tela })} tela={{ nome: "esqueci" }}>Esqueci a senha</LinkTela>}/>
      <button type="submit" className="botao-principal publico-botao-largo" disabled={enviando}>{enviando ? "Entrando…" : "Entrar"}</button>
    </form>);
}
