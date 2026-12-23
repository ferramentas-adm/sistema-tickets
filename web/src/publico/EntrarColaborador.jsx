// "Entrar como colaborador": login de quem atende (Colaborador).
// Para a API é o mesmo login da equipe (tipo "empresa"); o papel vem do vínculo da pessoa.
import { CartaoEntrada, FormLogin, LinkTela } from "./comum";

export function EntrarColaborador({ apiUrl, ir, aoResultado, aviso, avisoTipo = "sucesso" }) {
    return (<CartaoEntrada titulo="Entrar como colaborador" subtitulo="Para quem atende os clientes da empresa." rodape={<>
        <p>Ainda não tem acesso? Peça o convite ao Operador da sua empresa.</p>
        <p>Administra a conta? <LinkTela ir={ir} tela={{ nome: "entrar-empresa" }}>Entrar como empresa</LinkTela></p>
        <p>É cliente? <LinkTela ir={ir} tela={{ nome: "entrar-cliente" }}>Entrar como cliente</LinkTela></p>
      </>}>
      {aviso && <div className={`aviso aviso-${avisoTipo}`} role="status">{aviso}</div>}
      <FormLogin apiUrl={apiUrl} tipo="empresa" tela="entrar-colaborador" aoResultado={aoResultado} ir={ir}/>
    </CartaoEntrada>);
}
