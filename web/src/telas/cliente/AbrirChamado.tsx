// Abrir chamado (escopo 11.1): 1) categoria com artigos sugeridos, 2) assunto (sugestões
// enquanto digita) e descrição, 3) campos extras e anexos. Mensagem de deflexão acima de "Enviar".
// Confirmação com número e previsão em linguagem simples.
import { useMemo, useRef, useState } from "react";
import { ErroApi, type AvisoSegredo } from "../../api/cliente";
import type { Categoria } from "../../api/tipos";
import { Aviso, Cabecalho, Carregando, MensagemErro } from "../../componentes/comuns";
import { useCarregar, useSuporte } from "../../contexto";
import { previsao, tamanho } from "../../util/formato";
import { buscarArtigos as buscarFaq } from "../../../../supabase/functions/_shared/conhecimento.ts";
import { buscarArtigos } from "./CentralAjuda";
import { ListaFaq, useFaq } from "./Faq";

type Criado = { id: string; numero: number; sla_vence_em: string | null } & AvisoSegredo;

/** Mínimo de caracteres da descrição: o time precisa da solicitação detalhada para resolver rápido. */
export const DESCRICAO_MINIMA = 200;
const ehMidia = (f: File) => f.type.startsWith("image/") || f.type.startsWith("video/") || /\.(png|jpe?g|gif|webp|heic|bmp|mp4|mov|webm|avi|mkv)$/i.test(f.name);

export function AbrirChamado({ categoriaInicial }: { categoriaInicial?: string }) {
  const { api, fuso, ir, voltar, me } = useSuporte();
  const time = me.perfil !== "cliente";
  const cats = useCarregar(() => api.get<{ dados: Categoria[]; mensagem_deflexao: string | null }>("/categorias"), []);
  const empresas = useCarregar(async () => (time ? (await api.get<{ dados: { id: string; nome: string }[] }>("/empresas-clientes")).dados : []), [time]);
  const [empresaId, setEmpresaId] = useState("");
  const [prioridade, setPrioridade] = useState("normal");
  const [passo, setPasso] = useState<1 | 2 | 3>(categoriaInicial ? 2 : 1);
  const [categoriaId, setCategoriaId] = useState(categoriaInicial ?? "");
  const [assunto, setAssunto] = useState("");
  const [descricao, setDescricao] = useState("");
  const [extras, setExtras] = useState<Record<string, string>>({});
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<Error | null>(null);
  const [criado, setCriado] = useState<Criado | null>(null);
  const entradaArquivo = useRef<HTMLInputElement>(null);

  const categorias = cats.dados?.dados ?? [];
  const categoria = categorias.find((c) => c.id === categoriaId);
  const sugestoes = useMemo(() => buscarArtigos(categorias, assunto), [categorias, assunto]);
  // Perguntas frequentes do produto do cliente: ligadas à categoria e parecidas com o assunto.
  const faq = useFaq();
  const faqDaCategoria = useMemo(() => (faq.dados ?? []).filter((a) => a.categoria_id && a.categoria_id === categoriaId).slice(0, 5), [faq.dados, categoriaId]);
  const faqDoAssunto = useMemo(() => buscarFaq(faq.dados ?? [], assunto, 5), [faq.dados, assunto]);

  const assuntoOk = assunto.trim().length >= 5 && assunto.trim().length <= 150;
  const faltam = Math.max(0, DESCRICAO_MINIMA - descricao.trim().length);
  const descricaoOk = faltam === 0;
  // Cliente precisa mandar pelo menos uma foto ou vídeo (print da tela, gravação do erro).
  // Quem abre pelo time (ex.: chamado recebido por telefone) pode anexar depois.
  const temMidia = arquivos.some(ehMidia);
  const anexosOk = time || temMidia;
  const extrasOk = (categoria?.campos_extras_schema ?? []).every((c) => !c.obrigatorio || extras[c.chave]?.trim());

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      const t = await api.post<Criado>("/tickets", {
        categoria_id: categoriaId, assunto, descricao, campos_extras: extras,
        ...(time ? { empresa_cliente_id: empresaId, prioridade } : {}),
      });
      if (arquivos.length) {
        try {
          const form = new FormData();
          arquivos.forEach((a) => form.append("arquivo", a));
          const up = await api.post<{ dados: { id: string }[] }>(`/tickets/${t.id}/anexos`, form);
          await api.post(`/tickets/${t.id}/mensagens`, { corpo: "Anexos enviados na abertura do chamado.", anexo_ids: up.dados.map((a) => a.id) });
        } catch (e) {
          // O chamado já foi aberto; avisa que o anexo falhou.
          setErro(new Error(`Chamado #${t.numero} aberto, mas os anexos não foram enviados: ${(e as Error).message}`));
        }
      }
      setCriado(t);
    } catch (e) {
      setErro(e as Error);
      if (e instanceof ErroApi && e.campo === "assunto") setPasso(2);
    } finally {
      setEnviando(false);
    }
  }

  if (criado) {
    return (
      <div className="tela">
        <Cabecalho titulo="Chamado aberto" />
        <section className="bloco confirmacao" role="status">
          <p className="numero-grande">#{criado.numero}</p>
          <p>Recebemos o seu chamado.</p>
          {criado.sla_vence_em && <p className="destaque">Previsão de retorno até {previsao(criado.sla_vence_em, fuso)}.</p>}
          <p className="discreto">Você recebe as respostas por e-mail e aqui na plataforma.</p>
          <Aviso texto={criado.aviso} tipo="atencao" />
          <MensagemErro erro={erro} />
          <div className="acoes">
            <button type="button" className="botao-principal" onClick={() => ir({ nome: "detalhe", id: criado.id })}>Ver chamado</button>
            <button type="button" className="botao-secundario" onClick={() => ir({ nome: "central" })}>Voltar à central</button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="tela">
      <Cabecalho titulo="Abrir chamado" aoVoltar={voltar} />
      <ol className="passos" aria-label="Etapas">
        {["Assunto", "Descrição", "Detalhes"].map((p, i) => (
          <li key={p} aria-current={passo === i + 1 ? "step" : undefined} className={passo > i ? "feito" : ""}>
            {i + 1}. {p}
          </li>
        ))}
      </ol>
      {cats.carregando && <Carregando />}
      <MensagemErro erro={cats.erro} aoTentar={cats.recarregar} />

      {passo === 1 && (
        <section className="bloco">
          <h2>Sobre o que é o seu chamado?</h2>
          <div className="grade-categorias" role="radiogroup">
            {categorias.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={categoriaId === c.id}
                className={`cartao-categoria ${categoriaId === c.id ? "selecionado" : ""}`}
                onClick={() => setCategoriaId(c.id)}
              >
                <strong>{c.nome}</strong>
                {c.descricao && <span className="discreto">{c.descricao}</span>}
              </button>
            ))}
          </div>
          {categoria && (categoria.artigos_sugeridos.length > 0 || faqDaCategoria.length > 0) && (
            <div className="sugestoes">
              <h3>Talvez isto ajude</h3>
              {faqDaCategoria.length > 0 && <ListaFaq artigos={faqDaCategoria} />}
              <ul className="lista-artigos">
                {categoria.artigos_sugeridos.map((a) => (
                  <li key={a.url}><a href={a.url} target="_blank" rel="noopener noreferrer">{a.titulo}</a></li>
                ))}
              </ul>
            </div>
          )}
          <div className="acoes">
            <button type="button" className="botao-principal" disabled={!categoriaId} onClick={() => setPasso(2)}>Continuar</button>
          </div>
        </section>
      )}

      {passo === 2 && (
        <section className="bloco">
          <p className="discreto">Assunto: <strong>{categoria?.nome}</strong>{" "}
            <button type="button" className="botao-link" onClick={() => setPasso(1)}>trocar</button>
          </p>
          <label className="campo">
            <span>Assunto do chamado</span>
            <input value={assunto} onChange={(e) => setAssunto(e.target.value)} maxLength={150} required
              placeholder="Ex.: WhatsApp comercial desconectou" aria-describedby="ajuda-assunto" />
            <small id="ajuda-assunto" className="dica">Entre 5 e 150 caracteres.</small>
          </label>
          {(sugestoes.length > 0 || faqDoAssunto.length > 0) && (
            <div className="sugestoes" aria-live="polite">
              <h3>Perguntas e artigos relacionados</h3>
              {faqDoAssunto.length > 0 && <ListaFaq artigos={faqDoAssunto} />}
              <ul className="lista-artigos">
                {sugestoes.map((a) => <li key={a.url}><a href={a.url} target="_blank" rel="noopener noreferrer">{a.titulo}</a></li>)}
              </ul>
            </div>
          )}
          <label className="campo">
            <span>Descreva o que está acontecendo</span>
            <textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={8} required minLength={DESCRICAO_MINIMA}
              placeholder="Ex.: Desde ontem às 14h, ao abrir o relatório semanal na tela Relatórios › Vendas, aparece a mensagem “Erro 500”. Esperava ver os números da semana. Já tentei sair e entrar de novo e usar outro navegador…" aria-describedby="ajuda-descricao" />
            <small id="ajuda-descricao" className={`dica ${faltam ? "" : "dica-ok"}`} aria-live="polite">
              {faltam ? `Mínimo de ${DESCRICAO_MINIMA} caracteres: faltam ${faltam}.` : `✓ ${descricao.trim().length} caracteres.`}{" "}
              Conte o que aconteceu, desde quando, em qual tela, o que você esperava e o que já tentou. Não envie senhas ou chaves.
            </small>
          </label>
          <div className="acoes">
            <button type="button" className="botao-secundario" onClick={() => setPasso(1)}>Voltar</button>
            <button type="button" className="botao-principal" disabled={!assuntoOk || !descricaoOk} onClick={() => setPasso(3)}>Continuar</button>
          </div>
        </section>
      )}

      {passo === 3 && (
        <form className="bloco" onSubmit={enviar}>
          {time && (
            <div className="linha-campos">
              <label className="campo"><span>Empresa do cliente *</span>
                <select value={empresaId} required onChange={(e) => setEmpresaId(e.target.value)}>
                  <option value="">Escolha…</option>{empresas.dados?.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                </select></label>
              <label className="campo"><span>Prioridade</span>
                <select value={prioridade} onChange={(e) => setPrioridade(e.target.value)}>
                  <option value="baixa">Baixa</option><option value="normal">Normal</option><option value="alta">Alta</option><option value="urgente">Urgente</option>
                </select></label>
            </div>
          )}
          {(categoria?.campos_extras_schema ?? []).map((c) => (
            <label key={c.chave} className="campo">
              <span>{c.rotulo}{c.obrigatorio ? " *" : ""}</span>
              <input value={extras[c.chave] ?? ""} required={!!c.obrigatorio}
                onChange={(e) => setExtras({ ...extras, [c.chave]: e.target.value })} />
            </label>
          ))}
          <div className="campo">
            <span>Fotos, vídeos e documentos{time ? " (até 10)" : " · obrigatório pelo menos 1 foto ou vídeo"}</span>
            <small className="dica">Mande prints da tela com o erro ou um vídeo mostrando o problema: é a prova que ajuda o time a resolver mais rápido.</small>
            <input ref={entradaArquivo} type="file" multiple hidden accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip"
              onChange={(e) => setArquivos([...arquivos, ...Array.from(e.target.files ?? [])].slice(0, 10))} />
            <div>
              <button type="button" className="botao-secundario" onClick={() => entradaArquivo.current?.click()}>📎 Escolher fotos, vídeos ou arquivos</button>
            </div>
            {!anexosOk && <p className="aviso aviso-atencao">Anexe pelo menos uma foto ou vídeo do problema para enviar.</p>}
            {arquivos.length > 0 && (
              <ul className="lista-anexos">
                {arquivos.map((a, i) => (
                  <li key={`${a.name}-${i}`}>{a.name} <span className="discreto">({tamanho(a.size)})</span>{" "}
                    <button type="button" className="botao-link" onClick={() => setArquivos(arquivos.filter((_, j) => j !== i))}>remover</button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {cats.dados?.mensagem_deflexao && <p className="deflexao">{cats.dados.mensagem_deflexao}</p>}
          <MensagemErro erro={erro} />
          <div className="acoes">
            <button type="button" className="botao-secundario" onClick={() => setPasso(2)}>Voltar</button>
            <button type="submit" className="botao-principal" disabled={enviando || !extrasOk || !anexosOk || !descricaoOk}>
              {enviando ? "Enviando…" : "Enviar chamado"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
