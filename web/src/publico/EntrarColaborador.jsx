// "Entrar como colaborador": login de quem atende os chamados (Colaborador, Supervisor, Gestor).
// Para a API é o mesmo login da equipe (tipo "empresa"); o papel vem do vínculo da pessoa.
import { CartaoEntrada, FormLogin } from "./comum";

export function EntrarColaborador({ apiUrl, ir, aoResultado, aviso, avisoTipo = "sucesso" }) {
    return (<CartaoEntrada titulo="Entrar como colaborador" subtitulo="Para quem atende os chamados da empresa." rodape={<>
        Ainda não tem acesso? Peça o convite ao Operador da sua empresa.
      </>}>
      {aviso && <div className={`aviso aviso-${avisoTipo}`} role="status">{aviso}</div>}
      <FormLogin apiUrl={apiUrl} tipo="empresa" aoResultado={aoResultado} ir={ir}/>
      <p className="discreto publico-nota">Recebeu um convite? Abra o link do e-mail para criar a sua senha e entrar.</p>
    </CartaoEntrada>);
}
