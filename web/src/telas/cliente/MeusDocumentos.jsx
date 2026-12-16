// Área do cliente final › Meus documentos (docs/designs/meus-documentos.md, fase 1).
// As pastas da empresa cliente (montadas pelo Operador no modelo de pastas) e os arquivos de cada uma.
// O cliente vê, baixa, envia, renomeia, move e manda documentos para a lixeira; não cria pastas.
import { Cabecalho } from "../../componentes/comuns";
import { documentosApi, NavegadorDocumentos } from "../../componentes/documentos";
import { useSuporte } from "../../contexto";

export function MeusDocumentos() {
    const { api, me } = useSuporte();
    const empresa = me.empresa_cliente ?? null;
    return (<div className="tela tela-documentos">
      <Cabecalho titulo="Meus documentos" destaque="documentos"/>
      <p className="discreto">Os documentos de {empresa?.nome || "sua empresa"}, organizados em pastas. Todas as pessoas da empresa veem os mesmos arquivos.</p>
      <NavegadorDocumentos cliente chave={empresa?.id ?? "minha"} carregar={() => documentosApi.meus(api)}/>
    </div>);
}
