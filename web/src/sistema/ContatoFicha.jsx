// Ficha ao lado da conversa de Contatos: só os dados da pessoa que está sendo atendida.
// Em tela estreita ela fica escondida e abre por cima da conversa, pelo botão "Detalhes".
import { X } from "lucide-react";
import { dataHora } from "../util/formato";
import { ArquivoEnviado } from "./ContatoAnexos";
import { EtiquetaPrioridade } from "./ContatoConversa";

function Linha({ rotulo, children }) {
    return <div><dt>{rotulo}</dt><dd>{children}</dd></div>;
}

export function ContatoFicha({ c, arquivos, cliente, fuso, aoAbrirAnexo, aoFechar }) {
    return (<aside className="atendimento-ficha" id="atendimento-ficha" aria-label="Detalhes do atendimento">
      <button type="button" className="botao-icone ficha-fechar" aria-label="Fechar os detalhes" onClick={aoFechar}><X size={18} strokeWidth={1.5} aria-hidden="true"/></button>
      {!cliente && (<section>
          <h2>Cliente</h2>
          <dl>
            <Linha rotulo="Nome">{c.cliente.nome}</Linha>
            {c.cliente.empresa && <Linha rotulo="Empresa">{c.cliente.empresa}</Linha>}
            {c.cliente.email && <Linha rotulo="E-mail">{c.cliente.email}</Linha>}
          </dl>
        </section>)}
      <section>
        <h2>{cliente ? "Quem atende você" : "Quem cuida"}</h2>
        <dl>
          {!cliente && (<Linha rotulo={c.pms?.length > 1 ? "PMs do cliente" : "PM do cliente"}>
              {c.pms?.length ? c.pms.map((p) => p.nome).join(", ") : <span className="sem-responsavel">Cliente sem PM</span>}
            </Linha>)}
          <Linha rotulo={cliente ? "Atendente" : "Responsável agora"}>
            {c.responsavel?.nome ?? (cliente ? "Aguardando atendente" : <span className="sem-responsavel">Sem responsável</span>)}
          </Linha>
        </dl>
      </section>
      <section>
        <h2>Atendimento</h2>
        <dl>
          <Linha rotulo="Assunto">{c.assunto.nome}</Linha>
          {!cliente && <Linha rotulo="Prioridade"><EtiquetaPrioridade p={c.assunto.prioridade}/></Linha>}
          <Linha rotulo="Número">#{c.numero}</Linha>
          <Linha rotulo="Aberto em">{dataHora(c.criado_em, fuso)}</Linha>
          {!cliente && <Linha rotulo="Pedido por">{c.origem === "cliente" ? "Cliente" : "Nosso time"}</Linha>}
        </dl>
      </section>
      <section>
        <h2>Arquivos{arquivos.length > 0 && ` (${arquivos.length})`}</h2>
        {arquivos.length === 0 ? <p className="discreto">Nenhum arquivo nesta conversa.</p>
            : <ul className="ficha-arquivos">{arquivos.map((a) => <li key={a.id}><ArquivoEnviado a={a} aoAbrir={aoAbrirAnexo}/></li>)}</ul>}
      </section>
    </aside>);
}
