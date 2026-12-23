// "Entrar como empresa": o Operador da conta (papel Dono) entra aqui; a equipe tem a tela "Entrar como colaborador". O Gestor do
// produto (Grupo Silva) também: o login dele abre o painel da plataforma (sessao.plataforma).
import { CartaoEntrada, FormLogin } from "./comum";

export function EntrarEmpresa({ apiUrl, ir, aoResultado, aviso, avisoTipo = "sucesso" }) {
    return (<CartaoEntrada titulo="Entrar como empresa" subtitulo="Para o Operador, quem administra a conta da empresa." rodape={<>
        Sua empresa ainda não usa o ClivDesk? O acesso é por convite: fale com o Grupo Silva.
      </>}>
      {aviso && <div className={`aviso aviso-${avisoTipo}`} role="status">{aviso}</div>}
      <FormLogin apiUrl={apiUrl} tipo="empresa" tela="entrar-empresa" aoResultado={aoResultado} ir={ir}/>
      <p className="discreto publico-nota">Recebeu um convite? Abra o link do e-mail para criar a sua senha e entrar.</p>
    </CartaoEntrada>);
}
