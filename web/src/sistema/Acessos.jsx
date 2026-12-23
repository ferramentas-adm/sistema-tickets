// Aba Acessos do menu do time: quem entra no sistema e o que cada um faz. Junta a equipe (colaboradores e
// encarregados), os acessos de clientes e os papéis, que ficavam na Administração.
// Prévia: docs/designs/previas/menu-acessos.html.
import { Cabecalho } from "../componentes/comuns";
import { useSuporte } from "../contexto";
import { AcessosClientes } from "./AcessosClientes";
import { Equipe, Papeis } from "./Admin";

const ABAS = [
    { id: "equipe", rotulo: "Equipe", modulo: "equipe", perm: "admin.equipe", Tela: Equipe },
    { id: "clientes", rotulo: "Acessos de clientes", modulo: "acesso", perm: "clientes.editar", Tela: AcessosClientes },
    { id: "papeis", rotulo: "Papéis e permissões", modulo: "papeis", perm: "admin.equipe", Tela: Papeis },
];

export function Acessos({ aba }) {
    const { navegar, pode, temModulo } = useSuporte();
    const abas = ABAS.filter((a) => temModulo(a.modulo) && pode(a.perm));
    const atual = abas.find((a) => a.id === aba) ?? abas[0];
    return (<div className="pagina">
      <Cabecalho titulo="Acessos"/>
      {abas.length > 1 && (<div className="abas" role="tablist" aria-label="Acessos">
          {abas.map((a) => <button key={a.id} type="button" role="tab" aria-selected={a === atual} onClick={() => navegar({ nome: "acessos", aba: a.id })}>{a.rotulo}</button>)}
        </div>)}
      {atual && <atual.Tela />}
    </div>);
}
