// "Escolha a empresa": aparece depois do login quando a pessoa tem 2 ou mais vínculos do tipo escolhido.
import { chamarApi } from "../api/cliente";
import { CartaoEntrada, ErroGeral, useEnvio } from "./comum";

export function EscolherEmpresa({ apiUrl, token, vinculos, aoResultado, aviso }) {
    const { enviando, erro, enviar } = useEnvio();
    async function escolher(v) {
        const r = await enviar(() => chamarApi(apiUrl, "POST", "/auth/escolher", { token_identidade: token, usuario_id: v.usuario_id }));
        if (r)
            aoResultado(r);
    }
    return (<CartaoEntrada titulo="Escolha a empresa" subtitulo="Você pode trocar depois, pelo menu.">
      {aviso && <div className="aviso aviso-atencao" role="status">{aviso}</div>}
      <ErroGeral erro={erro}/>
      <ul className="publico-lista-empresas">
        {vinculos.map((v) => (<li key={v.usuario_id}>
            <button type="button" className="publico-empresa" disabled={enviando} onClick={() => escolher(v)}>
              <span className="publico-empresa-simbolo" style={v.marca_cor ? { background: v.marca_cor } : undefined} aria-hidden="true">{v.conta_nome.slice(0, 1).toUpperCase()}</span>
              <span>
                <strong>{v.conta_nome}</strong>
                <small className="discreto">{v.empresa_nome ? `Cliente: ${v.empresa_nome}` : v.papel}</small>
              </span>
            </button>
          </li>))}
      </ul>
    </CartaoEntrada>);
}
