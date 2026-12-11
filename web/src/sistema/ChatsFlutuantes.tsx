// Janelas de chat no canto da tela (estilo messenger), para o atendente não perder a conversa ao
// sair do Chat ao vivo. Aparecem as conversas em atendimento com quem está logado: cada uma vira uma
// janelinha com o nome do cliente, que pode ser minimizada (só a barra), aberta ou fechada (volta
// sozinha quando chega mensagem nova). Na tela Chat ao vivo elas somem, porque o console já mostra tudo.
import { useEffect, useRef, useState } from "react";
import type { Chat, MensagemChat } from "../api/tiposSistema";
import { useSuporte } from "../contexto";
import { Bolhas } from "./Chat";
import { Icone } from "./icones";

const POLL_LISTA_MS = 3000;
const POLL_CONVERSA_MS = 2500;
const CHAVE = "suporte-chats-flutuantes";
const MAX_ABERTAS = 3;

type Estado = { abertas: string[]; fechadas: Record<string, number> };
type Lista = { dados: Chat[] };
type Detalhe = { chat: Chat; mensagens: MensagemChat[] };

function lerEstado(): Estado {
  try { const e = JSON.parse(localStorage.getItem(CHAVE) ?? ""); if (Array.isArray(e.abertas)) return { abertas: e.abertas, fechadas: e.fechadas ?? {} }; } catch { /* vazio */ }
  return { abertas: [], fechadas: {} };
}

export function ChatsFlutuantes() {
  const { api, me, tela, pode, temModulo } = useSuporte();
  const ativo = temModulo("chat") && pode("chat.atender") && tela.nome !== "chat";
  const [chats, setChats] = useState<Chat[]>([]);
  const [estado, setEstadoBruto] = useState<Estado>(lerEstado);
  const setEstado = (fn: (e: Estado) => Estado) => setEstadoBruto((e) => { const n = fn(e); try { localStorage.setItem(CHAVE, JSON.stringify(n)); } catch { /* sem storage */ } return n; });

  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    const buscar = () => api.get<Lista>("/chats?situacao=ativos")
      .then((r) => { if (vivo) setChats(r.dados.filter((c) => c.status === "em_atendimento" && c.atendente_id === me.usuario?.id)); })
      .catch(() => { /* tenta de novo no próximo ciclo */ });
    buscar();
    const t = setInterval(buscar, POLL_LISTA_MS);
    return () => { vivo = false; clearInterval(t); };
  }, [ativo]); // eslint-disable-line react-hooks/exhaustive-deps

  // Janela fechada reaparece (minimizada) quando chega mensagem nova do cliente.
  useEffect(() => {
    const reabrir = chats.filter((c) => estado.fechadas[c.id] !== undefined && c.nao_lidas > (estado.fechadas[c.id] ?? 0));
    if (reabrir.length) setEstado((e) => { const f = { ...e.fechadas }; reabrir.forEach((c) => delete f[c.id]); return { ...e, fechadas: f }; });
  }, [chats]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ativo) return null;
  const visiveis = chats.filter((c) => estado.fechadas[c.id] === undefined);
  if (!visiveis.length) return null;

  const alternar = (id: string) => setEstado((e) => ({
    ...e,
    abertas: e.abertas.includes(id) ? e.abertas.filter((x) => x !== id) : [...e.abertas.filter((x) => x !== id), id].slice(-MAX_ABERTAS),
  }));
  const fechar = (c: Chat) => setEstado((e) => ({ abertas: e.abertas.filter((x) => x !== c.id), fechadas: { ...e.fechadas, [c.id]: c.nao_lidas } }));

  return (
    <div className="chats-flutuantes" aria-label="Conversas abertas">
      {visiveis.map((c) => (
        <JanelaChat key={c.id} chat={c} aberta={estado.abertas.includes(c.id)} aoAlternar={() => alternar(c.id)} aoFechar={() => fechar(c)} />
      ))}
    </div>
  );
}

function JanelaChat({ chat, aberta, aoAlternar, aoFechar }: { chat: Chat; aberta: boolean; aoAlternar: () => void; aoFechar: () => void }) {
  const { api, ir } = useSuporte();
  const [mensagens, setMensagens] = useState<MensagemChat[] | null>(null);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);

  const carregar = () => api.get<Detalhe>(`/chats/${chat.id}`).then((d) => { setMensagens(d.mensagens); setErro(null); }).catch((e: Error) => setErro(e.message));
  useEffect(() => {
    if (!aberta) return;
    carregar();
    const t = setInterval(carregar, POLL_CONVERSA_MS);
    entrada.current?.focus();
    return () => clearInterval(t);
  }, [aberta, chat.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const t = texto.trim();
    if (!t || enviando) return;
    setEnviando(true); setTexto("");
    try { await api.post(`/chats/${chat.id}/mensagens`, { texto: t }); await carregar(); }
    catch (er) { setTexto(t); setErro((er as Error).message); }
    finally { setEnviando(false); entrada.current?.focus(); }
  }

  const naoLidas = aberta ? 0 : chat.nao_lidas;
  return (
    <section className={`janela-chat ${aberta ? "aberta" : ""} ${naoLidas ? "com-novas" : ""}`} aria-label={`Chat com ${chat.cliente.nome}`}>
      <header>
        <button type="button" className="janela-chat-titulo" onClick={aoAlternar} aria-expanded={aberta} title={aberta ? "Minimizar" : "Abrir"}>
          <span className="avatar" aria-hidden="true">{chat.cliente.nome.split(" ").map((p) => p[0]).slice(0, 2).join("")}</span>
          <span className="janela-chat-nome"><strong>{chat.cliente.nome}</strong><small>{chat.cliente.empresa ?? "—"} · #{chat.numero}</small></span>
          {naoLidas > 0 && <span className="contador" aria-label={`${naoLidas} novas`}>{naoLidas}</span>}
        </button>
        <button type="button" className="janela-chat-botao" aria-label="Abrir no Chat ao vivo" title="Abrir no Chat ao vivo" onClick={() => ir({ nome: "chat" })}>⤢</button>
        <button type="button" className="janela-chat-botao" aria-label={aberta ? "Minimizar" : "Abrir"} onClick={aoAlternar}>{aberta ? "–" : "▴"}</button>
        <button type="button" className="janela-chat-botao" aria-label="Fechar janela" title="Fechar (volta quando o cliente escrever)" onClick={aoFechar}>×</button>
      </header>
      {aberta && (
        <>
          {mensagens ? <Bolhas mensagens={mensagens} eu="atendente" /> : <p className="discreto janela-chat-carregando">Carregando…</p>}
          {erro && <p className="aviso aviso-erro janela-chat-erro">{erro}</p>}
          <form className="janela-chat-caixa" onSubmit={enviar}>
            <input ref={entrada} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva e tecle Enter…" aria-label={`Mensagem para ${chat.cliente.nome}`} maxLength={4000} />
            <button type="submit" className="botao-principal" aria-label="Enviar" disabled={enviando || !texto.trim()}><Icone nome="enviar" /></button>
          </form>
        </>
      )}
    </section>
  );
}
