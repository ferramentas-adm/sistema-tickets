// Conversa do chamado e caixa de resposta (usadas pelo cliente e pelo time).
import { useRef, useState } from "react";
import type { AvisoSegredo } from "../api/cliente";
import type { Anexo, Mensagem, RespostaPadrao, Status, TicketDetalhe } from "../api/tipos";
import { useSuporte } from "../contexto";
import { aplicarVariaveis, dataHora, tamanho } from "../util/formato";
import { Aviso, MensagemErro } from "./comuns";

const MAX_ANEXOS = 10;

export function Conversa({ ticket, visaoCliente }: { ticket: TicketDetalhe; visaoCliente: boolean }) {
  const { api, fuso } = useSuporte();
  const [erro, setErro] = useState<Error | null>(null);

  async function abrirAnexo(a: Anexo) {
    try {
      const r = await api.get<{ url: string }>(`/anexos/${a.id}`);
      window.open(r.url, "_blank", "noopener");
    } catch (e) {
      setErro(e as Error);
    }
  }

  const anexosDa = (m: Mensagem) => ticket.anexos.filter((a) => a.mensagem_id === m.id);

  return (
    <section aria-label="Conversa" className="conversa">
      <MensagemErro erro={erro} />
      <article className="mensagem mensagem-abertura">
        <div className="mensagem-topo">
          <strong>{ticket.aberto_por?.nome ?? "Sistema"}</strong>
          <time>{dataHora(ticket.criado_em, fuso)}</time>
        </div>
        <p className="mensagem-corpo">{ticket.descricao}</p>
        {Object.keys(ticket.campos_extras).length > 0 && (
          <dl className="campos-extras">
            {Object.entries(ticket.campos_extras).map(([k, v]) => (
              <div key={k}><dt>{k.replaceAll("_", " ")}</dt><dd>{v}</dd></div>
            ))}
          </dl>
        )}
      </article>

      {ticket.mensagens.map((m) => (
        <article key={m.id} className={`mensagem mensagem-${m.tipo} ${m.autor_perfil === "cliente" ? "do-cliente" : "do-time"}`}>
          <div className="mensagem-topo">
            <strong>{m.tipo === "sistema" ? "Aviso do sistema" : m.autor_nome ?? "Sistema"}</strong>
            {m.tipo === "nota_interna" && <span className="selo-nota">Nota interna · visível só para o time</span>}
            {!visaoCliente && m.tipo === "publica" && m.autor_perfil !== "cliente" && <span className="selo-canal">Enviado ao cliente · portal e e-mail</span>}
            {!visaoCliente && m.tipo === "publica" && m.autor_perfil === "cliente" && <span className="selo-canal">Recebido do cliente</span>}
            <time>{dataHora(m.criado_em, fuso)}</time>
          </div>
          <p className="mensagem-corpo">{m.corpo}</p>
          {m.corpo_mascarado && <p className="mensagem-dica">Um dado sensível foi ocultado por segurança.</p>}
          {anexosDa(m).length > 0 && (
            <ul className="lista-anexos">
              {anexosDa(m).map((a) => (
                <li key={a.id}>
                  <button type="button" className="botao-link" onClick={() => abrirAnexo(a)}>
                    📎 {a.nome_arquivo} <span className="discreto">({tamanho(a.tamanho_bytes)})</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </article>
      ))}
      {visaoCliente && ticket.mensagens.length === 0 && (
        <p className="discreto">Ainda não há respostas. Avisaremos você por e-mail e aqui na plataforma.</p>
      )}
    </section>
  );
}

type PropsCaixa = {
  ticket: TicketDetalhe;
  modoTime: boolean;
  respostasPadrao?: RespostaPadrao[];
  aoEnviar: () => void;
};

export function CaixaResposta({ ticket, modoTime, respostasPadrao = [], aoEnviar }: PropsCaixa) {
  const { api } = useSuporte();
  const [tipo, setTipo] = useState<"publica" | "nota_interna">("publica");
  const [texto, setTexto] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [aguardar, setAguardar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<Error | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const entradaArquivo = useRef<HTMLInputElement>(null);

  const podeAguardar = modoTime && tipo === "publica" && (["novo", "em_atendimento"] as Status[]).includes(ticket.status);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!texto.trim()) return;
    setEnviando(true);
    setErro(null);
    setAviso(null);
    try {
      let anexoIds: string[] = [];
      if (arquivos.length) {
        const form = new FormData();
        arquivos.forEach((a) => form.append("arquivo", a));
        const r = await api.post<{ dados: { id: string }[] }>(`/tickets/${ticket.id}/anexos`, form);
        anexoIds = r.dados.map((a) => a.id);
      }
      const r = await api.post<AvisoSegredo>(`/tickets/${ticket.id}/mensagens`, {
        corpo: texto, tipo, anexo_ids: anexoIds, ...(podeAguardar && aguardar ? { aguardar_cliente: true } : {}),
      });
      setAviso(r.aviso ?? null);
      setTexto("");
      setArquivos([]);
      setAguardar(false);
      aoEnviar();
    } catch (e) {
      setErro(e as Error);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className={`caixa-resposta ${tipo === "nota_interna" ? "modo-nota" : ""}`} onSubmit={enviar}>
      {modoTime && (
        <div className="abas" role="tablist" aria-label="Tipo de mensagem">
          <button type="button" role="tab" aria-selected={tipo === "publica"} onClick={() => setTipo("publica")}>
            Resposta ao cliente
          </button>
          <button type="button" role="tab" aria-selected={tipo === "nota_interna"} onClick={() => setTipo("nota_interna")}>
            Nota interna
          </button>
        </div>
      )}
      {tipo === "nota_interna" && <p className="aviso aviso-atencao">Visível só para o time. O cliente não vê esta nota.</p>}

      {modoTime && respostasPadrao.length > 0 && (
        <label className="campo-linha">
          <span>Resposta padrão</span>
          <select
            value=""
            onChange={(e) => {
              const r = respostasPadrao.find((x) => x.id === e.target.value);
              if (r) setTexto((t) => (t ? `${t}\n\n` : "") + aplicarVariaveis(r.corpo, ticket));
            }}
          >
            <option value="">Inserir…</option>
            {respostasPadrao.map((r) => <option key={r.id} value={r.id}>{r.titulo}</option>)}
          </select>
        </label>
      )}

      <label className="campo">
        <span className="rotulo-oculto">{tipo === "nota_interna" ? "Nota interna" : "Mensagem"}</span>
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          rows={4}
          maxLength={20000}
          placeholder={tipo === "nota_interna" ? "Escreva uma nota para o time…" : "Escreva sua mensagem…"}
          required
        />
      </label>
      <p className="dica">Não envie senhas ou chaves por aqui.</p>

      <div className="caixa-rodape">
        <input
          ref={entradaArquivo}
          type="file"
          multiple
          hidden
          onChange={(e) => setArquivos([...arquivos, ...Array.from(e.target.files ?? [])].slice(0, MAX_ANEXOS))}
        />
        <button type="button" className="botao-secundario" onClick={() => entradaArquivo.current?.click()}>
          📎 Anexar
        </button>
        {podeAguardar && (
          <label className="campo-check">
            <input type="checkbox" checked={aguardar} onChange={(e) => setAguardar(e.target.checked)} />
            Aguardar resposta do cliente
          </label>
        )}
        <button type="submit" className="botao-principal" disabled={enviando || !texto.trim()}>
          {enviando ? "Enviando…" : tipo === "nota_interna" ? "Salvar nota" : "Enviar"}
        </button>
      </div>
      {arquivos.length > 0 && (
        <ul className="lista-anexos">
          {arquivos.map((a, i) => (
            <li key={`${a.name}-${i}`}>
              {a.name} <span className="discreto">({tamanho(a.size)})</span>{" "}
              <button type="button" className="botao-link" onClick={() => setArquivos(arquivos.filter((_, j) => j !== i))}>
                remover
              </button>
            </li>
          ))}
        </ul>
      )}
      <MensagemErro erro={erro} />
      <Aviso texto={aviso} tipo="atencao" />
    </form>
  );
}
