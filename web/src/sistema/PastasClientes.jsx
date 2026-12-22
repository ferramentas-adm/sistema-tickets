// Clientes › "Ver pastas": a mesma tela que a pessoa do cliente vê em Meus documentos, para o cliente escolhido.
// O seletor do topo troca de cliente sem voltar à tabela. A API só marca ve_documentos para quem pode abrir.
import { useState } from "react";
import { clientesApi } from "../api/cliente";
import { Cabecalho, MensagemErro } from "../componentes/comuns";
import { documentosApi, NavegadorDocumentos } from "../componentes/documentos";
import { useCarregar, useSuporte } from "../contexto";

export function PastasClientes({ inicial }) {
    const { api, voltar } = useSuporte();
    const [cliente, setCliente] = useState(inicial);
    const lista = useCarregar(() => clientesApi.painel(api, "ordenar=nome&por_pagina=100"), [api]);
    const clientes = (lista.dados?.dados ?? []).filter((l) => l.ve_documentos);
    // Acima de 100 clientes, o escolhido na tabela pode não estar na lista.
    const opcoes = clientes.some((l) => l.id === cliente.id) ? clientes : [cliente, ...clientes];

    return (<div className="tela tela-documentos">
      <Cabecalho titulo={`Documentos de ${cliente.nome}`} aoVoltar={voltar}>
        {opcoes.length > 1 && (<select className="docs-trocar-cliente" aria-label="Ver outro cliente" value={cliente.id} onChange={(e) => setCliente(opcoes.find((l) => l.id === e.target.value))}>
            {opcoes.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
          </select>)}
      </Cabecalho>
      <MensagemErro erro={lista.erro} aoTentar={lista.recarregar}/>
      <p className="discreto">Os documentos de {cliente.nome}, organizados em pastas. Todas as pessoas da empresa veem os mesmos arquivos.</p>
      <NavegadorDocumentos key={cliente.id} chave={cliente.id} carregar={() => documentosApi.daEmpresa(api, cliente.id)}/>
    </div>);
}
