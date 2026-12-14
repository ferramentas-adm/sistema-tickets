// Peças da marca ClivDesk usadas nas telas públicas e nas internas (docs/designs/clivdesk-design-system.md).

/** Logo provisório: "Cliv" e "Desk" com marca-texto verde-limão. `escuro`: sobre fundo preto. */
export function Logo({ escuro = false }) {
    return (<span className={`cd-logo${escuro ? " cd-logo-escuro" : ""}`}><span>Cliv</span><span className="cd-logo-desk">Desk</span></span>);
}

/** Etiqueta em pílula: fundo preto, texto verde-limão em caixa alta, seta no fim. */
export function Etiqueta({ children, id }) {
    return <span className="cd-etiqueta" id={id}>{children} <span aria-hidden="true">↗</span></span>;
}
