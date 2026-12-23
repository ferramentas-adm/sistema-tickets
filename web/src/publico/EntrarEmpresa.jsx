// "Entrar como empresa": o Operador da conta (papel Dono) entra aqui; a equipe tem a tela "Entrar como colaborador". O Gestor do
// produto (Grupo Silva) também: o login dele abre o painel da plataforma (sessao.plataforma).
import { CartaoEntrada, FormLogin, LinkTela } from "./comum";
import { PainelEmpresa } from "./paineis";

export function EntrarEmpresa({ apiUrl, ir, aoResultado, aviso, avisoTipo = "sucesso" }) {
    return (<CartaoEntrada titulo="Entrar como empresa" subtitulo="Para o Operador, que administra a conta da empresa." painel={<PainelEmpresa/>} rodape={<>
        <p>Sua empresa ainda não usa o ClivDesk? O acesso é por convite: fale com o Grupo Silva.</p>
        <p>Atende os chamados? <LinkTela ir={ir} tela={{ nome: "entrar-colaborador" }}>Entrar como colaborador</LinkTela></p>
        <p>É cliente? <LinkTela ir={ir} tela={{ nome: "entrar-cliente" }}>Entrar como cliente</LinkTela></p>
      </>}>
      {aviso && <div className={`aviso aviso-${avisoTipo}`} role="status">{aviso}</div>}
      <FormLogin apiUrl={apiUrl} tipo="empresa" tela="entrar-empresa" aoResultado={aoResultado} ir={ir}/>
    </CartaoEntrada>);
}
