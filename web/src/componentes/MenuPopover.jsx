// Menu suspenso na camada do topo do navegador (atributo popover): não é cortado por tabela com rolagem nem
// por gaveta. Fecha com Esc, com clique fora e ao escolher um item.
import { useId, useRef } from "react";

/** `children` recebe `fechar`. O clique dentro do menu não chega ao que está em volta (ex.: a linha da tabela). */
export function MenuPopover({ gatilho, rotulo, className, disabled, children }) {
    const id = useId();
    const botao = useRef(null);
    const menu = useRef(null);
    function posicionar(e) {
        if (e.newState !== "open")
            return;
        const b = botao.current.getBoundingClientRect(), m = menu.current;
        const cabeEmbaixo = b.bottom + 4 + m.offsetHeight <= window.innerHeight - 8;
        m.style.top = `${Math.max(8, cabeEmbaixo ? b.bottom + 4 : b.top - 4 - m.offsetHeight)}px`;
        m.style.left = `${Math.max(8, Math.min(b.right - m.offsetWidth, window.innerWidth - m.offsetWidth - 8))}px`;
        (m.querySelector("[aria-checked=true]") ?? m.querySelector("button"))?.focus();
    }
    function setas(e) {
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp")
            return;
        e.preventDefault();
        const itens = [...menu.current.querySelectorAll("button")];
        itens[(itens.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : -1) + itens.length) % itens.length]?.focus();
    }
    return (<span className="menu-popover-ancora" onClick={(e) => e.stopPropagation()}>
      <button ref={botao} type="button" className={className} aria-label={rotulo} title={rotulo} aria-haspopup="menu" popoverTarget={id} disabled={disabled}>{gatilho}</button>
      <div ref={menu} id={id} popover="auto" role="menu" aria-label={rotulo} className="menu-popover" onToggle={posicionar} onKeyDown={setas}>
        {children(() => menu.current.hidePopover())}
      </div>
    </span>);
}
