// Sininho de notificações na plataforma (escopo, seção 10).
import { Bell } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSuporte } from "../contexto";
import { relativo } from "../util/formato";

const TEXTO = {
    chamado_aberto: "Chamado aberto",
    mensagem_publica: "Nova resposta do suporte",
    mensagem_cliente: "Nova mensagem do cliente",
    aguardando_cliente: "Aguardando sua resposta",
    lembrete_resposta: "Lembrete: chamado aguardando resposta",
    atribuido: "Chamado atribuído a você",
    escalado: "Chamado escalado para sua fila",
    resolvido: "Chamado resolvido",
    confirmado: "Cliente confirmou a solução",
    encerrado_pelo_cliente: "O cliente encerrou o chamado",
    reaberto: "Chamado reaberto",
    fechado: "Chamado encerrado",
    fechado_automaticamente: "Chamado encerrado automaticamente",
    sla_alerta: "Prazo perto de vencer",
    sla_vencido: "Prazo vencido",
    contato_atribuido: "Atendimento de Contatos com você",
    contato_mensagem_cliente: "Nova mensagem do cliente",
    contato_mensagem_time: "Nova mensagem do nosso time",
    contato_sem_pm: "Contato de cliente sem PM",
    contato_resolvido: "Atendimento encerrado",
    contato_reaberto: "Atendimento reaberto",
    // CNPJ (docs/designs/cadastro-cnpj.md): para o Operador da conta (papel Dono), com o nome da empresa cliente.
    cnpj_informado_cliente: "CNPJ informado pelo cliente, confira",
    cnpj_irregular_cliente: "Cliente com CNPJ irregular na Receita",
    // Aceite do convite de cliente (decisão 0025): o texto já leva o nome da empresa.
    cliente_aceitou_sem_pm: (n) => `${n.empresa_nome} aceitou o convite. Defina a PM responsável.`,
    cliente_aceitou: (n) => `${n.empresa_nome} aceitou o convite.`,
    cliente_cnpj_repetido: (n) => `Alguém tentou entrar com o CNPJ de ${n.empresa_nome}, que já está cadastrada. Se for da empresa, convide por ela.`,
    // PM definida pela primeira vez (decisão 0026): o texto vem pronto da API.
    boas_vindas_pm: (n) => n.texto,
    // Abertura por e-mail e cliente top (decisão 0028).
    email_recusado: "E-mail do cliente recusado",
    email_remetente_ambiguo: (n) => n.texto,
    // A categoria define para qual prioridade o chamado sobe (nem sempre Crítica).
    prioridade_cliente_top: "Cliente top no Helum: a prioridade do chamado subiu",
};

const INTERVALO_MS = 60_000;

export function Sino() {
    const { api, ir, pode } = useSuporte();
    const [itens, setItens] = useState([]);
    const [aberto, setAberto] = useState(false);
    const caixa = useRef(null);

    async function carregar() {
        try {
            const r = await api.get("/notificacoes?lida=false&por_pagina=20");
            setItens(r.dados);
        }
        catch {
            /* falha silenciosa: tenta de novo no próximo intervalo */
        }
    }

    useEffect(() => {
        carregar();
        const t = setInterval(carregar, INTERVALO_MS);
        return () => clearInterval(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const fechar = (e) => caixa.current && !caixa.current.contains(e.target) && setAberto(false);
        document.addEventListener("click", fechar);
        return () => document.removeEventListener("click", fechar);
    }, []);

    async function abrir(n) {
        setAberto(false);
        setItens((xs) => xs.filter((x) => x.id !== n.id));
        api.post(`/notificacoes/${n.id}/lida`).catch(() => undefined);
        if (n.ticket_id)
            ir({ nome: "detalhe", id: n.ticket_id });
        else if (n.contato_id)
            ir({ nome: "contatos", contato: n.contato_id });
        else if (n.tipo === "boas_vindas_pm")
            ir({ nome: "contatos" });
        else if (n.tipo.startsWith("cliente_aceitou") && pode("clientes.ver"))
            ir({ nome: "clientes", cliente: n.empresa_cliente_id });
        // Sem chamado (avisos de CNPJ): abre a ficha da empresa cliente.
        else if (n.empresa_cliente_id && pode("clientes.ver"))
            ir({ nome: "empresa-cliente", id: n.empresa_cliente_id });
    }

    return (<div className="sino" ref={caixa}>
      <button type="button" className="botao-sino" aria-label={`Notificações: ${itens.length} não lidas`} aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
        <Bell size={18} strokeWidth={1.5} aria-hidden="true"/>{itens.length > 0 && <span className="contador">{itens.length}</span>}
      </button>
      {aberto && (<div className="sino-lista" role="menu">
          {itens.length === 0 && <p className="discreto">Nenhuma notificação nova.</p>}
          {itens.map((n) => (<button type="button" role="menuitem" key={n.id} className="sino-item" onClick={() => abrir(n)}>
              <strong>{typeof TEXTO[n.tipo] === "function" ? TEXTO[n.tipo](n) : TEXTO[n.tipo] ?? n.tipo}</strong>
              {n.ticket_numero && <span>#{n.ticket_numero} · {n.ticket_assunto}</span>}
              {n.contato_numero && <span>#{n.contato_numero} · {n.contato_assunto}</span>}
              {!n.ticket_numero && n.empresa_nome && typeof TEXTO[n.tipo] !== "function" && <span>{n.empresa_nome}</span>}
              <span className="discreto">{relativo(n.criado_em)}</span>
            </button>))}
        </div>)}
    </div>);
}

