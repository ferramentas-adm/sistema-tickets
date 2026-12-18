// Anterior e próxima de uma lista em páginas. Some quando tudo cabe numa página.
import { ChevronLeft, ChevronRight } from "lucide-react";

export function Paginas({ pagina, porPagina, total, aoMudar }) {
    const ultima = Math.max(1, Math.ceil(total / porPagina));
    if (ultima === 1)
        return null;
    return (<nav className="paginas" aria-label="Páginas">
      <button type="button" className="botao-neutro" disabled={pagina <= 1} onClick={() => aoMudar(pagina - 1)}><ChevronLeft size={16} strokeWidth={1.5} aria-hidden="true"/> Anterior</button>
      <span className="discreto">Página {pagina} de {ultima}</span>
      <button type="button" className="botao-neutro" disabled={pagina >= ultima} onClick={() => aoMudar(pagina + 1)}>Próxima <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true"/></button>
    </nav>);
}
