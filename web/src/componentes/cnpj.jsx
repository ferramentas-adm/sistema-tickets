// CNPJ nas telas (desenho: docs/designs/cadastro-cnpj.md): máscara enquanto digita, consulta da ficha
// da Receita ao completar 14 caracteres (prévia nos formulários "Nova empresa"), etiqueta de situação,
// os dados da Receita nas fichas (empresa cliente, conta e painel da plataforma) e a identidade da
// empresa (nome de usuário em destaque, razão social embaixo). Usado pelas telas públicas e pelas internas.
// As regras (formato, dígitos, situação) vêm de compartilhado/cnpj.js; a consulta passa pela API.
import { Building2, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { classificarSituacao, formatarCnpj, limparCnpj, MSG_CNPJ_INVALIDO, normalizarCnpj } from "../../../compartilhado/cnpj.js";

export { formatarCnpj };

/** Placeholder do campo: o formato numérico (o alfanumérico também é aceito). */
export const CNPJ_EXEMPLO = "00.000.000/0000-00";

/** "BAIXADA" → "Baixada". */
export function textoSituacao(situacao) {
    const s = String(situacao ?? "").trim().toLowerCase();
    return s ? s[0].toUpperCase() + s.slice(1) : "";
}

/** Data "2020-01-15" (ou ISO com hora) → "15/01/2020", sem mudar o dia por causa do fuso. */
export function dataCurta(valor) {
    if (!valor)
        return "";
    const s = String(valor);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s))
        return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

export function reais(valor) {
    if (valor === null || valor === undefined || valor === "")
        return "";
    return Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function cep(valor) {
    const d = String(valor ?? "").replace(/\D/g, "");
    return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : String(valor ?? "");
}

function telefone(valor) {
    const d = String(valor ?? "").replace(/\D/g, "");
    if (d.length === 10)
        return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    if (d.length === 11)
        return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    return String(valor ?? "");
}

/** Endereço da Receita numa linha só (rua, número, complemento, bairro, município/UF e CEP). */
export function textoEndereco(e) {
    if (!e)
        return null;
    const rua = [e.logradouro, e.numero].filter(Boolean).join(", ");
    const cidade = [e.municipio, e.uf].filter(Boolean).join("/");
    return [rua, e.complemento, e.bairro, cidade, e.cep ? `CEP ${cep(e.cep)}` : null].filter(Boolean).join(" · ") || null;
}

/** "Nome de usuário" e razão social são o mesmo nome? (a razão social some quando repete o nome). */
function mesmoNome(a, b) {
    const n = (v) => String(v ?? "").trim().toLowerCase();
    return n(a) === n(b);
}

/**
 * Identidade da empresa: o nome de usuário (o nome que aparece no sistema) em destaque e a razão
 * social embaixo, menor e discreta. A razão social some quando é nula ou igual ao nome.
 * tamanho: "grande" (cabeçalhos e fichas), "medio" (perfil e menus) ou "lista" (linhas de tabela).
 */
export function NomeEmpresa({ nome, razaoSocial, tamanho = "medio", titulo: Titulo = "strong", idTitulo, children }) {
    const razao = razaoSocial && !mesmoNome(nome, razaoSocial) ? razaoSocial : null;
    // Com título (h1/h2) a raiz é bloco; no texto corrido (topo, listas) fica <span>.
    const Raiz = /^h\d$/.test(Titulo) ? "div" : "span";
    return (<Raiz className={`nome-empresa nome-empresa-${tamanho}`}>
      <Titulo className="nome-empresa-nome" id={idTitulo}>{nome}</Titulo>
      {razao && <small className="nome-empresa-razao">{razao}</small>}
      {children}
    </Raiz>);
}

/** Situação na Receita: chip verde-sálvia (regular), amarelo (irregular) ou neutro (desconhecida). */
export function EtiquetaSituacao({ situacaoCadastral, situacao }) {
    const tipo = situacao ?? classificarSituacao(situacaoCadastral);
    const texto = textoSituacao(situacaoCadastral) || (tipo === "irregular" ? "Irregular" : "Sem informação");
    return <span className={`etiqueta cnpj-situacao cnpj-${tipo ?? "desconhecida"}`}>{texto}</span>;
}

/** Etiqueta das listas: aparece só quando a Receita mostra o CNPJ como irregular. */
export function EtiquetaIrregular({ situacao }) {
    if (situacao !== "irregular")
        return null;
    return <span className="etiqueta cnpj-irregular"><TriangleAlert size={14} strokeWidth={1.5} aria-hidden="true" className="icone-etiqueta"/> Irregular na Receita</span>;
}

/**
 * Estado do campo CNPJ: guarda o texto com máscara e, ao completar 14 caracteres válidos,
 * chama `consultar(cnpjNormalizado)` (POST /cnpj/consultar) para mostrar o resumo.
 * estado: "digitando" | "invalido" | "consultando" | "ok" | "fora" (Receita fora do ar) | "erro".
 */
export function useCampoCnpj(consultar, inicial = "") {
    const [texto, setTexto] = useState(() => formatarCnpj(inicial));
    const [r, setR] = useState({ estado: "digitando", resumo: null, erro: null });
    const [tentativa, setTentativa] = useState(0);
    const limpo = limparCnpj(texto);
    const normalizado = normalizarCnpj(limpo);

    useEffect(() => {
        if (limpo.length < 14) {
            setR({ estado: "digitando", resumo: null, erro: null });
            return;
        }
        if (!normalizado) {
            setR({ estado: "invalido", resumo: null, erro: MSG_CNPJ_INVALIDO });
            return;
        }
        if (!consultar) {
            setR({ estado: "ok", resumo: null, erro: null });
            return;
        }
        let ativo = true;
        setR({ estado: "consultando", resumo: null, erro: null });
        consultar(normalizado).then((resumo) => ativo && setR({ estado: "ok", resumo, erro: null }), (e) => {
            if (!ativo)
                return;
            if (e?.codigo === "cnpj_invalido" || (e?.status === 400 && e?.campo === "cnpj"))
                setR({ estado: "invalido", resumo: null, erro: e.message });
            else if (e?.codigo === "servico_cnpj" || e?.status === 502 || e?.status === 503 || e?.status === 504)
                setR({ estado: "fora", resumo: null, erro: e.message });
            else
                setR({ estado: "erro", resumo: null, erro: e?.message ?? "Não foi possível consultar o CNPJ." });
        });
        return () => { ativo = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [normalizado, limpo.length, tentativa]);

    return {
        texto, normalizado, ...r,
        mudar: (valor) => setTexto(formatarCnpj(valor)),
        definir: (valor) => setTexto(formatarCnpj(valor ?? "")),
        tentarDeNovo: () => setTentativa((t) => t + 1),
    };
}

/** Propriedades do <input> do CNPJ (máscara; aceita letras, IN RFB 2.229/2024). */
export function propsInputCnpj(campo) {
    return {
        value: campo.texto, onChange: (e) => campo.mudar(e.target.value), inputMode: "text", autoCapitalize: "characters",
        autoComplete: "off", spellCheck: false, maxLength: 18, placeholder: CNPJ_EXEMPLO,
    };
}

/**
 * Topo das fichas (empresa assinante, conta e empresa cliente): nome de usuário grande, razão social
 * embaixo e uma linha com o CNPJ e a situação na Receita. `children` entra no fim da linha (etiquetas).
 */
export function IdentidadeEmpresa({ ficha, idTitulo, children }) {
    return (<div className="identidade-empresa">
      <NomeEmpresa nome={ficha.nome} razaoSocial={ficha.razao_social} tamanho="grande" titulo="h2" idTitulo={idTitulo}/>
      <p className="identidade-empresa-linha">
        {ficha.cnpj ? <span className="cnpj-numero">CNPJ {formatarCnpj(ficha.cnpj)}</span> : <span className="discreto">Sem CNPJ</span>}
        {ficha.cnpj && ficha.situacao_cadastral && <EtiquetaSituacao situacaoCadastral={ficha.situacao_cadastral} situacao={ficha.situacao}/>}
        {children}
      </p>
    </div>);
}

/** "6201-5/01 – Desenvolvimento de programas…" (código no formato da Receita quando tem 7 dígitos). */
export function textoCnae(cnae) {
    if (!cnae)
        return null;
    const d = String(cnae.codigo ?? "").replace(/\D/g, "");
    const codigo = d.length === 7 ? `${d.slice(0, 4)}-${d.slice(4, 5)}/${d.slice(5)}` : (cnae.codigo ?? "");
    return [codigo, cnae.descricao].filter(Boolean).join(" – ") || null;
}

/**
 * Campos da Receita, só leitura, numa grade de rótulo e valor. Campo vazio não aparece
 * (MEI e empresário individual chegam sem telefone, e-mail e endereço completo).
 * `ficha`: resposta de POST /cnpj/consultar, GET /plataforma/contas/:id, GET /empresas-clientes/:id ou GET /conta.
 * comCnpj: mostra também a linha do CNPJ (as fichas mostram; a prévia do formulário já tem o campo).
 */
export function CamposReceita({ ficha, comCnpj = false }) {
    const linhas = [
        comCnpj && ["CNPJ", ficha.cnpj ? <span className="cnpj-numero">{formatarCnpj(ficha.cnpj)}</span> : <span className="discreto">Sem CNPJ</span>],
        ["Razão social", ficha.razao_social],
        ["Nome fantasia", ficha.nome_fantasia],
        ["Situação cadastral", ficha.situacao_cadastral
            ? <><EtiquetaSituacao situacaoCadastral={ficha.situacao_cadastral} situacao={ficha.situacao}/>{ficha.situacao_em && <span className="discreto"> desde {dataCurta(ficha.situacao_em)}</span>}</>
            : null],
        ["Atividade principal (CNAE)", textoCnae(ficha.cnae_principal)],
        ["Porte", ficha.porte],
        ["Natureza jurídica", ficha.natureza_juridica],
        ["Capital social", reais(ficha.capital_social)],
        ["Endereço", textoEndereco(ficha.endereco)],
        ["Telefone na Receita", ficha.telefone_receita ? telefone(ficha.telefone_receita) : null],
        ["E-mail na Receita", ficha.email_receita],
    ].filter(Boolean);
    return (<dl className="cnpj-dados">
      {linhas.filter(([, v]) => v !== null && v !== undefined && v !== "").map(([rotulo, valor]) => (<div key={rotulo}><dt>{rotulo}</dt><dd>{valor}</dd></div>))}
    </dl>);
}

/**
 * Prévia nos formulários "Nova empresa" e "Nova empresa cliente": os dados que a Receita devolveu
 * para o CNPJ digitado (POST /cnpj/consultar), preenchidos sozinhos e só de leitura.
 */
export function PreviaReceita({ resumo }) {
    if (!resumo)
        return null;
    return (<section className="cnpj-resumo cnpj-previa" aria-label="Dados da Receita">
      <p className="cnpj-resumo-topo"><Building2 size={18} strokeWidth={1.5} aria-hidden="true"/> <span>Dados da Receita · CNPJ {formatarCnpj(resumo.cnpj)}</span></p>
      <CamposReceita ficha={resumo}/>
    </section>);
}

/** Aviso amarelo de CNPJ irregular (não bloqueia). */
export function AvisoIrregular({ resumo, texto }) {
    if (!resumo || (resumo.situacao ?? classificarSituacao(resumo.situacao_cadastral)) !== "irregular")
        return null;
    const como = textoSituacao(resumo.situacao_cadastral).toLowerCase() || "irregular";
    return (<div className="aviso aviso-atencao cnpj-aviso" role="status">
      <TriangleAlert size={18} strokeWidth={1.5} aria-hidden="true"/>
      <span>A Receita mostra este CNPJ como <strong>{como}</strong>. {texto ?? "Você pode continuar, mas confira se o número está certo."}</span>
    </div>);
}

// cnpj_origem "administrador" (valor gravado no banco): informado pela equipe da empresa.
const ORIGEM = { administrador: "equipe da empresa", integracao: "integração", cliente: "cliente" };

/**
 * Dados completos da Receita (só depois do login): ficha da empresa cliente e da conta.
 * `ficha` = resposta de GET /empresas-clientes/:id ou GET /conta.
 */
export function DadosReceita({ ficha, acoes, idTitulo = "cnpj-ficha-titulo" }) {
    return (<section className="cartao cnpj-ficha" aria-labelledby={idTitulo}>
      <div className="cnpj-ficha-topo">
        <div>
          <h2 id={idTitulo}>Dados da Receita</h2>
          <p className="discreto">
            {ficha.dados_receita_em ? `Dados da Receita de ${dataCurta(ficha.dados_receita_em)}` : "Ainda sem dados da Receita"}
            {ficha.cnpj_origem && <> · Informado por: {ORIGEM[ficha.cnpj_origem] ?? ficha.cnpj_origem}</>}
          </p>
        </div>
        {acoes}
      </div>
      {!ficha.cnpj && <p className="discreto">Informe o CNPJ para preencher os dados da Receita.</p>}
      {ficha.cnpj && !ficha.dados_receita_em && <p className="discreto">A consulta à Receita fica pendente e é completada automaticamente. Se tiver pressa, use "Atualizar da Receita".</p>}
      {ficha.situacao === "irregular" && <AvisoIrregular resumo={ficha} texto="Confira com a empresa se o CNPJ mudou."/>}
      <CamposReceita ficha={ficha} comCnpj/>
    </section>);
}
