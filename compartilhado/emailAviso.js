// Avisos de chamado e de contato no visual do ClivDesk, o mesmo dos convites (compartilhado/emailConvite.js): verde-limão
// para o cliente, preto para a equipe. Funções puras, sem banco (tests/unit/email-aviso.test.js).
// O texto do aviso de chamado nasce no banco (tickets.montar_email); aqui ele só ganha o visual, na hora do envio.
import { botao, COR, documento, escapar, linkPorExtenso, logo, tabela, TEXTO, TITULO } from "./emailConvite.js";

/** Endereço dentro do texto vira link; a pontuação do fim da frase fica de fora. */
const comLinks = (t) => escapar(t).replace(/https?:\/\/[^\s<]*[^\s<.,;:!?)]/g, (u) => `<a href="${u}" style="color:${COR.verde};word-break:break-all;">${u}</a>`);

/** Linha em branco separa parágrafos; quebra simples continua no mesmo. */
const paragrafos = (texto, estilo) => texto.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
    .map((p) => `<p style="${TEXTO}margin:0 0 16px;${estilo}">${comLinks(p).replace(/\n/g, "<br>")}</p>`).join("\n");

/** Topo do e-mail com o título; o número do chamado ganha o marca-texto do logotipo. */
function topo(titulo, paraCliente) {
    const [fundo, cor, marca, corMarca] = paraCliente ? [COR.lime, COR.tinta, COR.preto, COR.lime] : [COR.preto, COR.claro, COR.lime, COR.tinta];
    const h1 = escapar(titulo).replace(/#\d+/, (n) => `<span style="background-color:${marca};color:${corMarca};border-radius:4px;padding:0 8px;white-space:nowrap;">${n}</span>`);
    return `<tr><td class="lado" bgcolor="${fundo}" style="background-color:${fundo};padding:40px 48px 48px;">
${paraCliente ? logo(COR.tinta, COR.preto, COR.lime) : logo(COR.claro, COR.lime, COR.tinta)}
<h1 class="titulo" style="${TITULO}margin:40px 0 0;font-size:34px;line-height:46px;letter-spacing:-0.02em;color:${cor};">${h1}</h1>
</td></tr>`;
}

const campo = (rotulo, valor) => tabela(`<tr><td style="padding:16px 24px;">
<p style="${TEXTO}margin:0;font-size:13px;line-height:20px;color:${COR.suave};">${rotulo}</p>
<p style="${TEXTO}margin:0;font-size:16px;line-height:24px;font-weight:600;color:${COR.tinta};">${escapar(valor)}</p>
</td></tr>`, ` bgcolor="${COR.claro}" style="background-color:${COR.claro};border:1px solid ${COR.linha};border-radius:16px;"`);

function aviso({ titulo, saudacao, texto, citacao, assunto, acao, podeResponder, paraCliente, rodape }) {
    const corpo = `font-size:16px;line-height:26px;color:${COR.tinta};`;
    const partes = [
        saudacao && `<p style="${TEXTO}margin:0 0 8px;font-size:17px;line-height:28px;font-weight:600;color:${COR.tinta};">${escapar(saudacao)}</p>`,
        paragrafos(texto, corpo),
        citacao && `<div style="margin:0 0 16px;padding:4px 0 4px 20px;border-left:4px solid ${COR.lime};">${paragrafos(citacao, corpo).replace(/margin:0 0 16px;(?![\s\S]*margin:0 0 16px;)/, "margin:0;")}</div>`,
        assunto && `<div style="margin:8px 0 0;">${campo("Assunto", assunto)}</div>`,
        acao && `<div style="margin:32px 0 0;">${botao(acao.rotulo, acao.link, COR.preto, COR.lime)}</div>`,
        podeResponder && `<p style="${TEXTO}margin:24px 0 0;${corpo}font-weight:600;">Para responder, basta responder a este e-mail.</p>`,
        acao && `<div style="margin:24px 0 0;">${linkPorExtenso(acao.link)}</div>`,
    ].filter(Boolean).join("\n");
    return documento({
        titulo, previa: (citacao || texto).replace(/\s+/g, " ").trim().slice(0, 140), rodape: escapar(rodape),
        conteudo: `${topo(titulo, paraCliente)}\n<tr><td class="lado" style="padding:40px 48px 48px;">\n${partes}\n</td></tr>`,
    });
}

/**
 * HTML de um e-mail da fila, a partir do texto pronto: "título, texto, Assunto e Acesse, assinatura da conta". Sem
 * título na primeira linha, vale o assunto do e-mail.
 */
export function avisoDaFila({ corpo, assunto, remetente_nome: conta, para_cliente: paraCliente, aviso: semCadastro, podeResponder }) {
    let texto = corpo.replace(/\r\n?/g, "\n").trim().replace(/\n+[^\n]* · Suporte$/, "");
    const fim = /\n\nAssunto: ([^\n]*)(?:\nAcesse: (\S+))?$/.exec(texto);
    if (fim)
        texto = texto.slice(0, fim.index);
    const [primeira, ...resto] = texto.split("\n\n");
    const temTitulo = resto.length > 0 && !primeira.includes("\n") && !/[.!?:]$/.test(primeira);
    return aviso({
        titulo: temTitulo ? primeira : assunto, texto: temTitulo ? resto.join("\n\n") : texto, assunto: fim?.[1],
        // Só endereço da web vira botão: o modelo do link é da conta.
        acao: /^https?:\/\//i.test(fim?.[2] ?? "") ? { rotulo: "Abrir o chamado", link: fim[2] } : null,
        podeResponder, paraCliente: !!(paraCliente || semCadastro),
        rodape: semCadastro ? `Você recebeu esta mensagem porque escreveu para a empresa ${conta}.`
            : paraCliente ? `Você recebeu esta mensagem porque é cliente da empresa ${conta}.`
            : `Você recebeu esta mensagem porque faz parte da equipe da empresa ${conta}.`,
    });
}

/** Aviso ao cliente de mensagem nova em um contato. */
export function avisoDeContato({ nome, conta, quem, assunto, numero, mensagem, link }) {
    return aviso({
        titulo: "Você recebeu uma mensagem", saudacao: `Olá, ${nome}!`, texto: `${quem} escreveu para você:`, citacao: mensagem || "(mensagem com arquivo)",
        assunto: `${assunto} · contato #${numero}`, acao: { rotulo: "Responder no ClivDesk", link }, paraCliente: true,
        rodape: `Você recebeu esta mensagem porque é cliente da empresa ${conta}. Para responder, entre no ClivDesk e abra Contatos.`,
    });
}
