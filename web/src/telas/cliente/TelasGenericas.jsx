// Solicitar serviço: por enquanto é o catálogo das categorias da conta. Escolher um serviço
// abre o chamado já com a categoria. A tela própria de serviços ainda vai ser desenhada.
import { useMemo, useState } from "react";
import { Cabecalho, Carregando, MensagemErro } from "../../componentes/comuns";
import { useCarregar, useSuporte } from "../../contexto";
import { Icone } from "../../sistema/icones";

const normalizar = (s) => (s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function SolicitarServico() {
    const { api, ir } = useSuporte();
    const [busca, setBusca] = useState("");
    const cats = useCarregar(() => api.get("/categorias"), []);
    const lista = useMemo(() => {
        const t = normalizar(busca.trim());
        return (cats.dados?.dados ?? []).filter((c) => !t || normalizar(`${c.nome} ${c.descricao ?? ""}`).includes(t));
    }, [cats.dados, busca]);

    return (<div className="tela tela-larga">
      <Cabecalho titulo="Solicitar serviço" destaque="serviço"/>
      <p className="discreto">Escolha o serviço. No próximo passo você descreve o que precisa.</p>
      <label className="campo servicos-busca">
        <span>Buscar serviço</span>
        <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Ex.: folha de pagamento, nota fiscal, acesso"/>
      </label>
      {cats.carregando && <Carregando />}
      <MensagemErro erro={cats.erro} aoTentar={cats.recarregar}/>
      {!cats.carregando && !cats.erro && lista.length === 0 && (<div className="estado-vazio">
          <Icone nome="servico" tamanho={32}/>
          <p>{busca.trim() ? "Nenhum serviço encontrado com essa busca." : "Ainda não há serviços cadastrados. Abra um chamado e descreva o que precisa."}</p>
          <button type="button" className="botao-principal" onClick={() => ir({ nome: "abrir" })}>Abrir chamado</button>
        </div>)}
      <div className="grade-servicos">
        {lista.map((c) => (<button key={c.id} type="button" className="cartao-servico" onClick={() => ir({ nome: "abrir", categoriaId: c.id })}>
            <Icone nome="servico" tamanho={22}/>
            <strong>{c.nome}</strong>
            {c.descricao && <span className="discreto">{c.descricao}</span>}
            <span className="cartao-servico-acao">Solicitar <Icone nome="direita" tamanho={16}/></span>
          </button>))}
      </div>
    </div>);
}
