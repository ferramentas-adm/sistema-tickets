// "Entrar como cliente": login de quem abre chamados. O acesso vem por convite da empresa que
// atende a pessoa (decisão 0018); não há cadastro público nem código de acesso.
import { CartaoEntrada, FormLogin } from "./comum";

export function EntrarCliente({ apiUrl, ir, aoResultado, aviso, avisoTipo = "sucesso" }) {
    return (<CartaoEntrada titulo="Entrar como cliente" subtitulo="Para abrir e acompanhar os seus chamados." rodape={<>
        Primeira vez aqui? O acesso é por convite: abra o link que a empresa que atende você mandou por e-mail.
      </>}>
      {aviso && <div className={`aviso aviso-${avisoTipo}`} role="status">{aviso}</div>}
      <FormLogin apiUrl={apiUrl} tipo="cliente" tela="entrar-cliente" aoResultado={aoResultado} ir={ir}/>
    </CartaoEntrada>);
}
