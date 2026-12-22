// Peças do formulário "Novo contato", iguais para o cliente (telas/cliente/ContatosCliente.jsx) e o time (Contatos.jsx).
import { ArrowRight, Check, ShieldCheck } from "lucide-react";
import { MensagemErro } from "../componentes/comuns";
import { Gaveta } from "./ContatoConversa";
import { Icone } from "./icones";

const MINIMO = 10;

/** O que falta na mensagem, em uma frase; "" quando já dá para enviar. */
export function faltaNaMensagem(texto) {
    const letras = texto.trim().length, resto = MINIMO - letras;
    if (!letras)
        return "Falta escrever a mensagem.";
    return resto > 0 ? `Escreva mais ${resto} ${resto === 1 ? "caractere" : "caracteres"}.` : "";
}

/** Painel com título, campos e rodapé. O rodapé diz o que falta (`falta`) ao lado do botão; "" libera o envio. */
export function PainelNovoContato({ descricao, botao, botaoEnviando, falta, erro, enviando, aoFechar, aoEnviar, children }) {
    return (<Gaveta idTitulo="novo-contato-titulo" className="gaveta-novo-contato" aoFechar={aoFechar}>
      <header className="novo-contato-topo">
        <div>
          <h2 id="novo-contato-titulo">Novo contato</h2>
          <p>{descricao}</p>
        </div>
        <button type="button" className="botao-icone contato-fechar" aria-label="Fechar" onClick={aoFechar}><Icone nome="fechar"/></button>
      </header>
      <form className="form-contato" onSubmit={aoEnviar}>
        <div className="form-contato-campos">{children}</div>
        <footer className="contato-rodape">
          <MensagemErro erro={erro}/>
          <div className="form-contato-acoes">
            <p id="contato-falta" className={falta ? "contato-falta" : "contato-falta contato-pronto"}>{falta || "Tudo pronto."}</p>
            <button type="button" className="contato-cancelar" onClick={aoFechar}>Cancelar</button>
            <button type="submit" className="botao-principal" disabled={!!falta || enviando}>{enviando ? botaoEnviando : <>{botao} <ArrowRight size={18} strokeWidth={1.5} aria-hidden="true"/></>}</button>
          </div>
        </footer>
      </form>
    </Gaveta>);
}

/** Assuntos em botões (rádios por baixo: as setas do teclado trocam a escolha). */
export function EscolhaAssunto({ pergunta, assuntos, valor, aoEscolher, children }) {
    return (<fieldset>
      <legend>{pergunta}</legend>
      <div className="contato-assuntos">
        {assuntos.map((a) => (<label key={a.id}>
            <input type="radio" name="assunto" value={a.id} checked={valor === a.id} onChange={() => aoEscolher(a.id)}/>
            <span>{a.nome}</span>
            <Check size={20} strokeWidth={1.5} aria-hidden="true"/>
          </label>))}
      </div>
      {children}
    </fieldset>);
}

/** Pergunta e caixa de escrever, a mesma da conversa. `children` entra dentro da caixa, embaixo do texto. */
export function EscreverContato({ pergunta, children, ...campo }) {
    return (<div className="contato-mensagem">
      <label className="contato-pergunta" htmlFor="contato-texto">{pergunta}</label>
      <div className="contato-escrever">
        <textarea id="contato-texto" required minLength={MINIMO} aria-describedby="contato-seguro contato-falta" {...campo}/>
        {children}
      </div>
      <p className="contato-seguro" id="contato-seguro"><ShieldCheck size={16} strokeWidth={1.5} aria-hidden="true"/> Não envie senhas ou chaves por aqui.</p>
    </div>);
}
