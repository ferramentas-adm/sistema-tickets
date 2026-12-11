// Administração › Distribuição: como os chamados novos ganham responsável sozinhos.
// A regra roda na API (api/distribuicao.ts) ao abrir e ao escalar um chamado; aqui a pessoa escolhe
// o modo, os filtros e vê, por fila, quem pode receber e quem é o próximo. "Distribuir agora" entrega
// os chamados que estão esperando sem responsável.
import { useEffect, useState } from "react";
import type { ConfigDistribuicao, ModoDistribuicao } from "../../../supabase/functions/_shared/distribuicao.ts";
import { Aviso, Carregando, MensagemErro } from "../componentes/comuns";
import { useCarregar, useSuporte } from "../contexto";
import { nomeNivel, relativo } from "../util/formato";

type Membro = { id: string; nome: string; status: "online" | "pausa" | "offline"; abertos: number; ultima_atribuicao: string | null; pode_receber: boolean };
type FilaPainel = { id: string; nome: string; nivel: string; sem_responsavel: number; proximo: { id: string; nome: string } | null; membros: Membro[] };
type Painel = { config: ConfigDistribuicao; filas: FilaPainel[] };

const MODOS: { modo: ModoDistribuicao; titulo: string; texto: string }[] = [
  { modo: "desativada", titulo: "Desligada", texto: "Os chamados ficam em “Sem responsável” até alguém assumir." },
  { modo: "rodizio", titulo: "Rodízio", texto: "Um para cada pessoa da fila, em ordem. Recebe quem pegou chamado há mais tempo." },
  { modo: "menos_ocupado", titulo: "Menos ocupado", texto: "Vai para quem tem menos chamados abertos. Empate segue o rodízio." },
];
const STATUS = { online: "Online", pausa: "Em pausa", offline: "Offline" } as const;

export function Distribuicao() {
  const { api } = useSuporte();
  const p = useCarregar(() => api.get<Painel>("/admin/distribuicao"), []);
  const [form, setForm] = useState<ConfigDistribuicao | null>(null);
  const [erro, setErro] = useState<Error | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [dados, setDados] = useState<Painel | null>(null);
  useEffect(() => { if (p.dados) setDados(p.dados); }, [p.dados]);
  useEffect(() => {
    const t = setInterval(p.recarregar, 15_000);
    return () => clearInterval(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!dados) return p.carregando ? <Carregando /> : <MensagemErro erro={p.erro} aoTentar={p.recarregar} />;
  const cfg = form ?? dados.config;
  const mudar = (x: Partial<ConfigDistribuicao>) => setForm({ ...cfg, ...x });
  const desligada = dados.config.modo === "desativada";
  const pendentes = dados.filas.reduce((n, f) => n + f.sem_responsavel, 0);

  async function acao(fn: () => Promise<Painel & { distribuidos?: number; sem_responsavel?: number }>, msg: (r: Painel & { distribuidos?: number; sem_responsavel?: number }) => string) {
    setErro(null); setOk(null); setOcupado(true);
    try { const r = await fn(); setDados({ config: r.config, filas: r.filas }); setOk(msg(r)); } catch (e) { setErro(e as Error); } finally { setOcupado(false); }
  }
  const salvar = () => acao(() => api.put("/admin/distribuicao", cfg), () => { setForm(null); return "Distribuição salva. Vale para os próximos chamados."; });
  const distribuir = (filaId?: string) => acao(() => api.post("/admin/distribuicao/executar", filaId ? { fila_id: filaId } : {}),
    (r) => r.distribuidos ? `${r.distribuidos} chamado${r.distribuidos > 1 ? "s distribuídos" : " distribuído"}.${r.sem_responsavel ? ` ${r.sem_responsavel} continua${r.sem_responsavel > 1 ? "m" : ""} sem responsável (ninguém pode receber agora).` : ""}`
      : "Nenhum chamado pôde ser distribuído: ninguém pode receber agora (veja status e limite).");

  return (
    <div>
      <div className="secao-topo">
        <div><h2>Distribuição de chamados</h2><p className="discreto">Entrega os chamados novos para alguém da fila, sem precisar que alguém assuma. Vale para chamados abertos pela tela, pela API e pelo chat.</p></div>
      </div>
      <MensagemErro erro={erro} /><Aviso texto={ok} tipo="sucesso" />

      <section className="cartao">
        <h3>Como distribuir</h3>
        <div className="opcoes-modo" role="radiogroup" aria-label="Modo de distribuição">
          {MODOS.map((m) => (
            <label key={m.modo} className={`opcao-modo ${cfg.modo === m.modo ? "ativa" : ""}`}>
              <input type="radio" name="modo" value={m.modo} checked={cfg.modo === m.modo} onChange={() => mudar({ modo: m.modo })} />
              <strong>{m.titulo}</strong><span className="discreto">{m.texto}</span>
            </label>
          ))}
        </div>
        <fieldset className="filtros-distribuicao" disabled={cfg.modo === "desativada"}>
          <label className="chave">
            <input type="checkbox" role="switch" checked={cfg.somente_online} onChange={(e) => mudar({ somente_online: e.target.checked })} />
            <span className="chave-trilho" aria-hidden="true" />
            <span>Só para quem está online<small className="discreto"> — quem está em pausa ou offline fica de fora</small></span>
          </label>
          <label className="chave">
            <input type="checkbox" role="switch" checked={cfg.ao_escalar} onChange={(e) => mudar({ ao_escalar: e.target.checked })} />
            <span className="chave-trilho" aria-hidden="true" />
            <span>Ao escalar, entregar para alguém da nova fila</span>
          </label>
          <label className="campo-linha"><span>Limite de chamados abertos por pessoa</span>
            <input type="number" min={0} max={500} value={cfg.limite_por_atendente} onChange={(e) => mudar({ limite_por_atendente: Math.max(0, Number(e.target.value) || 0) })} />
            <small className="discreto">0 = sem limite</small>
          </label>
        </fieldset>
        <div className="acoes">
          <button type="button" className="botao-secundario" disabled={!form || ocupado} onClick={() => setForm(null)}>Cancelar</button>
          <button type="button" className="botao-principal" disabled={!form || ocupado} onClick={salvar}>Salvar</button>
        </div>
      </section>

      <section className="cartao">
        <div className="secao-topo">
          <div><h3>Filas agora</h3><p className="discreto">{pendentes} chamado{pendentes === 1 ? "" : "s"} sem responsável. Atualiza a cada 15 segundos.</p></div>
          <button type="button" className="botao-principal" disabled={desligada || !pendentes || ocupado || !!form} title={desligada ? "Ligue a distribuição primeiro" : undefined} onClick={() => distribuir()}>
            Distribuir todos agora
          </button>
        </div>
        {desligada && <p className="aviso aviso-atencao">A distribuição está desligada. Escolha Rodízio ou Menos ocupado e salve.</p>}
        <div className="filas-distribuicao">
          {dados.filas.map((f) => (
            <article key={f.id} className="fila-distribuicao">
              <header>
                <div><strong>{f.nome}</strong> <span className="discreto">· {nomeNivel(f.nivel)}</span></div>
                <span className={`etiqueta ${f.sem_responsavel ? "st-et-pausa" : ""}`}>{f.sem_responsavel} sem responsável</span>
              </header>
              <p className="discreto">{desligada ? "Distribuição desligada." : f.proximo ? <>Próximo a receber: <strong>{f.proximo.nome}</strong></> : "Ninguém pode receber agora."}</p>
              {f.membros.length === 0 ? <p className="discreto">Fila sem membros. Adicione pessoas em Filas e membros.</p> : (
                <table className="tabela">
                  <thead><tr><th>Pessoa</th><th>Status</th><th className="num">Abertos</th><th>Último recebido</th><th>Recebe?</th></tr></thead>
                  <tbody>{f.membros.map((m) => (
                    <tr key={m.id}>
                      <td>{m.nome}{f.proximo?.id === m.id && !desligada && <span className="etiqueta st-et-online"> próximo</span>}</td>
                      <td><span className={`ponto-status st-${m.status}`} /> {STATUS[m.status]}</td>
                      <td className="num">{m.abertos}</td>
                      <td>{m.ultima_atribuicao ? relativo(m.ultima_atribuicao) : <span className="discreto">nunca</span>}</td>
                      <td>{m.pode_receber ? "Sim" : <span className="discreto">{dados.config.somente_online && m.status !== "online" ? "Não (não está online)" : "Não (no limite)"}</span>}</td>
                    </tr>
                  ))}</tbody>
                </table>
              )}
              <div className="acoes">
                <button type="button" className="botao-secundario" disabled={desligada || !f.sem_responsavel || ocupado || !!form} onClick={() => distribuir(f.id)}>Distribuir agora</button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
