// Painel preto ao lado do formulário nas telas de entrada: um para cada público.
import { BarChart3, Building2, Check, UsersRound } from "lucide-react";

/** Frase do produto e os três prazos. Vale para o colaborador, o convite e as telas de senha. */
export function PainelMarca() {
    return (<aside className="publico-painel" aria-label="Sobre o ClivDesk">
      <p className="publico-painel-frase">Cada chamado com dono, <mark className="cd-marca-texto">prazo</mark> e histórico.</p>
      <div className="cd-card-chave publico-painel-prazos">
        <ul>
          <li><span className="cd-card-chave-numero">24h</span><span><b>Básico</b>Dúvida de uso</span></li>
          <li><span className="cd-card-chave-numero">48h</span><span><b>Intermediário</b>Integração e automação</span></li>
          <li><span className="cd-card-chave-numero">72h</span><span><b>Avançado</b>Erro de sistema</span></li>
        </ul>
        <p>Horas úteis: o prazo pausa em Aguardando cliente e pula os feriados.</p>
      </div>
    </aside>);
}

/** Cliente: um chamado de exemplo, com as etapas que ele acompanha. */
export function PainelCliente() {
    return (<aside className="publico-painel" aria-label="Como você acompanha um chamado">
      <p className="publico-painel-frase">Seu chamado, do início ao <mark className="cd-marca-texto">fim</mark>.</p>
      <div className="publico-exemplo">
        <p className="publico-exemplo-topo"><span>Exemplo de chamado</span><strong>O relatório não abre</strong></p>
        <ol>
          <li className="feito"><span className="publico-exemplo-marca"><Check size={14} strokeWidth={2.5} aria-hidden="true"/></span><span><b>Novo</b>A equipe recebeu o seu pedido.</span></li>
          <li className="agora"><span className="publico-exemplo-marca" aria-hidden="true"/><span><b>Em atendimento</b>Alguém já cuida dele e responde aqui.</span></li>
          <li><span className="publico-exemplo-marca" aria-hidden="true"/><span><b>Resolvido</b>Você vê a solução e avalia.</span></li>
        </ol>
      </div>
    </aside>);
}

/** Empresa: o que o Operador administra. */
export function PainelEmpresa() {
    return (<aside className="publico-painel" aria-label="O que o Operador administra">
      <p className="publico-painel-frase">A operação inteira à <mark className="cd-marca-texto">vista</mark>.</p>
      <ul className="publico-painel-itens">
        <li><UsersRound size={24} strokeWidth={1.5} aria-hidden="true"/><span><b>Equipe e cargos</b>Quem atende contatos e quem cuida dos chamados.</span></li>
        <li><Building2 size={24} strokeWidth={1.5} aria-hidden="true"/><span><b>Carteira de clientes</b>A PM e o Encarregado de cada empresa.</span></li>
        <li><BarChart3 size={24} strokeWidth={1.5} aria-hidden="true"/><span><b>Prazos e relatórios</b>O que está no prazo e o que pede atenção.</span></li>
      </ul>
    </aside>);
}
