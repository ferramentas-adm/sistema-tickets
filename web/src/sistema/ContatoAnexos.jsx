// Arquivos da conversa de Contatos: na bolha, na ficha ao lado e na caixa de escrever, antes do envio.
// O que entra e o tamanho ficam em compartilhado/anexosContato.js.
import { File, FileSpreadsheet, FileText, Image, X } from "lucide-react";
import { useEffect, useState } from "react";
import { ehImagem, extensaoDe } from "../../../compartilhado/anexosContato.js";
import { tamanho } from "../util/formato";

const PLANILHA = ["xls", "xlsx", "csv"];
const TEXTO = ["pdf", "doc", "docx", "txt"];

function SimboloArquivo({ nome }) {
    const ext = extensaoDe(nome);
    const Simbolo = ehImagem(nome) ? Image : PLANILHA.includes(ext) ? FileSpreadsheet : TEXTO.includes(ext) ? FileText : File;
    return <span className="arquivo-simbolo" aria-hidden="true"><Simbolo size={18} strokeWidth={1.5}/></span>;
}

function Dados({ nome, bytes }) {
    return (<span className="arquivo-dados"><span className="arquivo-nome">{nome}</span><small>{extensaoDe(nome).toUpperCase()} · {tamanho(bytes)}</small></span>);
}

/** Arquivo já enviado: abre em outra aba. */
export function ArquivoEnviado({ a, aoAbrir }) {
    return (<button type="button" className="arquivo" aria-label={`Abrir ${a.nome_arquivo}, ${tamanho(a.tamanho_bytes)}`} onClick={() => aoAbrir(a)}>
      <SimboloArquivo nome={a.nome_arquivo}/><Dados nome={a.nome_arquivo} bytes={a.tamanho_bytes}/>
    </button>);
}

/** Na bolha, a imagem aparece aberta. Se o endereço dela não vier, cai no arquivo comum. */
export function AnexoDaBolha({ api, contatoId, a, aoAbrir }) {
    const imagem = ehImagem(a.nome_arquivo);
    const [url, setUrl] = useState(null);
    useEffect(() => {
        let vivo = true;
        if (imagem)
            api.get(`/contatos/${contatoId}/anexos/${a.id}`).then((r) => vivo && setUrl(r.url)).catch(() => undefined);
        return () => { vivo = false; };
    }, [api, contatoId, a.id, imagem]);
    if (!url)
        return <ArquivoEnviado a={a} aoAbrir={aoAbrir}/>;
    return (<button type="button" className="arquivo-imagem" title={a.nome_arquivo} onClick={() => aoAbrir(a)}>
      <img src={url} alt={a.nome_arquivo} onError={() => setUrl(null)}/>
    </button>);
}

/** Arquivo escolhido e ainda não enviado: miniatura (se for imagem) e o X para tirar. Sem `aoTirar`, está a caminho. */
export function ArquivoEscolhido({ arquivo, aoTirar }) {
    const [url, setUrl] = useState(null);
    useEffect(() => {
        if (!ehImagem(arquivo.name))
            return undefined;
        const nova = URL.createObjectURL(arquivo);
        setUrl(nova);
        return () => URL.revokeObjectURL(nova);
    }, [arquivo]);
    return (<span className="arquivo arquivo-escolhido">
      {url ? <img className="arquivo-simbolo" src={url} alt=""/> : <SimboloArquivo nome={arquivo.name}/>}
      <Dados nome={arquivo.name} bytes={arquivo.size}/>
      {aoTirar && <button type="button" className="arquivo-tirar" aria-label={`Tirar ${arquivo.name}`} title="Tirar" onClick={aoTirar}><X size={16} strokeWidth={1.5} aria-hidden="true"/></button>}
    </span>);
}
