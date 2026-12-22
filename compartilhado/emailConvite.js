// E-mails de convite: assunto, texto puro e HTML. Funções puras, sem banco (tests/unit/email-convite.test.js).
// As peças do visual daqui também montam os avisos de chamado e de contato (compartilhado/emailAviso.js).
// Visual: design system do ClivDesk, linha GS do Grupo Silva (docs/designs/clivdesk-design-system.md).
// HTML de e-mail: tabelas, estilo na própria tag e nenhuma imagem, para abrir igual no Gmail, no Outlook e no celular.
// O <style> do topo só melhora (fonte e telas estreitas); sem ele o e-mail continua inteiro.

export const COR = { lime: "#D2D93D", preto: "#0D0D0D", branco: "#FFFFFF", tinta: "#0A1008", suave: "#666960", claro: "#FAFAFA", neutro: "#A1A69F", linha: "#E3E6DF", fundo: "#EEF1EA", verde: "#075101", pontilhado: "#4A4D45" };
export const TITULO = "font-family:Manrope,'Segoe UI',Arial,sans-serif;font-weight:800;";
export const TEXTO = "font-family:'Open Sans','Segoe UI',Arial,sans-serif;";

export const escapar = (t) => String(t).replace(/[&<>"']/g, (x) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[x]);
const umaLinha = (t) => String(t).replace(/\s+/g, " ").trim();
const primeiroNome = (nome) => umaLinha(nome ?? "").split(" ")[0];
const lista = (itens) => itens.length < 2 ? itens.join("") : `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}`;
const diaPorExtenso = (data) => new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", timeZone: "America/Sao_Paulo" }).format(new Date(data));

export const tabela = (conteudo, extra = "") => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"${extra}>${conteudo}</table>`;

/** "Cliv" + "Desk" com marca-texto, como o componente Logo das telas. */
export function logo(corCliv, fundoDesk, corDesk) {
    return `<span style="${TITULO}font-size:24px;line-height:32px;letter-spacing:-0.02em;color:${corCliv};">Cliv<span style="background-color:${fundoDesk};color:${corDesk};border-radius:4px;padding:1px 5px;">Desk</span></span>`;
}

export function botao(rotulo, link, fundo, cor) {
    return `<table role="presentation" class="botao" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="${fundo}" style="border-radius:4px;background-color:${fundo};">`
        + `<a href="${escapar(link)}" style="${TITULO}display:block;padding:16px 32px;font-size:17px;line-height:24px;color:${cor};text-decoration:none;border-radius:4px;">${rotulo}</a></td></tr></table>`;
}

export function linkPorExtenso(link) {
    return `<p style="${TEXTO}margin:0;font-size:13px;line-height:20px;color:${COR.suave};">Se o botão não abrir, copie este endereço no navegador:<br>`
        + `<a href="${escapar(link)}" style="color:${COR.verde};word-break:break-all;">${escapar(link)}</a></p>`;
}

export function documento({ titulo, previa, conteudo, rodape = "Se você não esperava este convite, ignore esta mensagem." }) {
    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapar(titulo)}</title>
<!--[if !mso]><!--><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@800&amp;family=Open+Sans:wght@400;600&amp;display=swap"><!--<![endif]-->
<style>
:root{color-scheme:light}
a:hover{text-decoration:underline!important}
@media (max-width:520px){
.fora{padding:0!important}
.folha{border-radius:0!important}
.lado{padding-left:24px!important;padding-right:24px!important}
.titulo-grande{font-size:40px!important;line-height:42px!important}
.titulo{font-size:27px!important;line-height:36px!important}
.coluna{display:block!important;width:auto!important;padding-right:0!important}
.coluna-2{padding-top:16px!important}
.botao{width:100%!important}
}
</style>
</head>
<body style="margin:0;padding:0;background-color:${COR.fundo};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapar(previa)}</div>
${tabela(`<tr><td class="fora" align="center" style="padding:32px 16px;">
<table role="presentation" class="folha" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:${COR.branco};border-radius:28px;overflow:hidden;">
${conteudo}
<tr><td class="lado" bgcolor="${COR.preto}" style="background-color:${COR.preto};padding:24px 48px;">
<p style="${TEXTO}margin:0;font-size:13px;line-height:20px;color:${COR.claro};">ClivDesk, um produto <strong style="color:${COR.lime};">GS</strong> Grupo Silva</p>
<p style="${TEXTO}margin:4px 0 0;font-size:13px;line-height:20px;color:${COR.neutro};">${rodape}</p>
</td></tr>
</table>
</td></tr>`, ` bgcolor="${COR.fundo}" style="background-color:${COR.fundo};"`)}
</body>
</html>`;
}

const rodapeTexto = "\n\nSe você não esperava este convite, ignore esta mensagem.\n\nClivDesk, um produto GS Grupo Silva";

/** Convite de quem trabalha na empresa: painel preto com a frase do convite em destaque. */
function conviteEquipe({ nome, empresa, funcoes, linhas, link, dias, expiraEm }) {
    // Um marca-texto por cargo, sem quebrar no meio do nome.
    const destaque = (f) => `<span style="background-color:${COR.lime};color:${COR.tinta};border-radius:4px;padding:0 8px;white-space:nowrap;">${escapar(f)}</span>`;
    const ate = diaPorExtenso(expiraEm);
    const ola = nome ? `Olá, ${primeiroNome(nome)}!` : "Olá!";
    const prazo = `O convite vale por ${dias} dias, até ${ate}.`;
    const frase = `Você foi convidado para participar do ClivDesk da empresa ${empresa} como ${lista(funcoes)}.`;
    const conteudo = `<tr><td bgcolor="${COR.preto}" style="background-color:${COR.preto};">
${tabela(`<tr>
<td class="lado" valign="bottom" style="padding:0 0 0 48px;">${logo(COR.claro, COR.lime, COR.tinta)}</td>
<td width="168" height="96" bgcolor="${COR.lime}" style="width:168px;height:96px;background-color:${COR.lime};border-radius:0 0 0 96px;font-size:0;line-height:0;">&nbsp;</td>
</tr>`)}
</td></tr>
<tr><td class="lado" bgcolor="${COR.preto}" style="background-color:${COR.preto};padding:40px 48px 48px;">
<h1 class="titulo" style="${TITULO}margin:0;font-size:34px;line-height:46px;letter-spacing:-0.02em;color:${COR.claro};">Você foi convidado para participar do ClivDesk da empresa <span style="color:${COR.lime};">${escapar(empresa)}</span> como ${lista(funcoes.map(destaque))}.</h1>
</td></tr>
<tr><td class="lado" style="padding:40px 48px 48px;">
<p style="${TEXTO}margin:0 0 8px;font-size:17px;line-height:28px;font-weight:600;color:${COR.tinta};">${escapar(ola)}</p>
<p style="${TEXTO}margin:0 0 32px;font-size:16px;line-height:26px;color:${COR.tinta};">${escapar(linhas)}</p>
${botao("Aceitar o convite", link, COR.preto, COR.lime)}
<p style="${TEXTO}margin:16px 0 32px;font-size:14px;line-height:22px;color:${COR.suave};">${escapar(prazo)}</p>
${linkPorExtenso(link)}
</td></tr>`;
    return {
        assunto: umaLinha(`Convite para o ClivDesk da empresa ${empresa}`),
        corpo: `${ola}\n\n${frase}\n\n${linhas}\n\nPara aceitar, abra o link abaixo. ${prazo}\n${link}${rodapeTexto}`,
        html: documento({ titulo: "Convite para o ClivDesk", previa: frase, conteudo }),
    };
}

export function conviteColaborador({ nome, empresa, cargos, quem, link, dias, expiraEm }) {
    return conviteEquipe({
        nome, empresa, link, dias, expiraEm, funcoes: cargos,
        linhas: `O convite foi enviado por ${quem}. Aceite, crie a sua senha e entre para atender junto com o time.`,
    });
}

/** Operador de uma empresa assinante nova: quem convida é o painel da plataforma. */
export function conviteOperador({ nome, empresa, link, dias, expiraEm }) {
    return conviteEquipe({
        nome, empresa, link, dias, expiraEm, funcoes: ["Operador"],
        linhas: "A conta da sua empresa já está criada. Aceite, crie a sua senha e convide a sua equipe e os seus clientes.",
    });
}

const PARA_O_CLIENTE = [
    ["Abra um chamado", "Escreva o assunto, conte o que aconteceu e anexe os arquivos que ajudarem."],
    ["Acompanhe cada etapa", "O status, a previsão e todas as respostas ficam na mesma página."],
    ["Encontre o que precisa", "A central de ajuda e os documentos da sua empresa ficam sempre à mão."],
];

/** Convite do cliente final: um bilhete destacável sobre o verde-limão da marca. */
export function conviteCliente({ nome, empresa, empresaCliente, quem, link, dias, expiraEm }) {
    const ate = diaPorExtenso(expiraEm);
    const chamada = nome ? `${primeiroNome(nome)}, este convite é seu.` : "Este convite é seu.";
    const abertura = `${quem} convidou você para o suporte da empresa ${empresa}. Peça ajuda, acompanhe cada resposta e resolva tudo em um só lugar.`;
    const prazo = `Vale por ${dias} dias, até ${ate}.`;
    const senha = (empresaCliente ? "" : "Tenha o CNPJ da sua empresa em mãos: ele é pedido ao aceitar. ")
        + "Na primeira vez, você cria a sua senha. Se já usa o ClivDesk, entre com a senha de sempre.";
    const campo = (rotulo, valor) => `<p style="${TEXTO}margin:0;font-size:13px;line-height:20px;color:${COR.neutro};">${rotulo}</p>`
        + `<p style="${TEXTO}margin:0;font-size:16px;line-height:24px;font-weight:600;color:${COR.claro};">${escapar(valor)}</p>`;
    const recorte = (raio) => `<td width="14" height="28" bgcolor="${COR.lime}" style="width:14px;height:28px;background-color:${COR.lime};border-radius:${raio};font-size:0;line-height:0;">&nbsp;</td>`;
    const bilhete = tabela(`<tr><td style="padding:32px 32px 24px;">
<h2 style="${TITULO}margin:0 0 24px;font-size:28px;line-height:36px;letter-spacing:-0.02em;color:${COR.lime};">Suporte ${escapar(empresa)}</h2>
${nome || empresaCliente ? tabela(`<tr>
${nome ? `<td class="coluna" width="50%" valign="top" style="padding-right:16px;">${campo("Convite para", nome)}</td>` : ""}
${empresaCliente ? `<td class="coluna${nome ? " coluna-2" : ""}" valign="top">${campo("Sua empresa", empresaCliente)}</td>` : ""}
</tr>`) : ""}
</td></tr>
<tr><td>${tabela(`<tr>${recorte("0 14px 14px 0")}<td valign="middle" style="padding:0 8px;"><div style="border-top:2px dashed ${COR.pontilhado};font-size:0;line-height:0;height:0;">&nbsp;</div></td>${recorte("14px 0 0 14px")}</tr>`)}</td></tr>
<tr><td style="padding:24px 32px 32px;">
${botao("Aceitar o convite", link, COR.lime, COR.tinta).replace("class=\"botao\"", "class=\"botao\" width=\"100%\"")}
<p style="${TEXTO}margin:16px 0 0;font-size:14px;line-height:22px;color:${COR.claro};text-align:center;">${escapar(prazo)}</p>
</td></tr>`, ` bgcolor="${COR.preto}" style="background-color:${COR.preto};border-radius:16px;"`);
    const conteudo = `<tr><td class="lado" bgcolor="${COR.lime}" style="background-color:${COR.lime};padding:40px 48px 48px;">
${logo(COR.tinta, COR.preto, COR.lime)}
<h1 class="titulo-grande" style="${TITULO}margin:40px 0 16px;font-size:56px;line-height:58px;letter-spacing:-0.03em;color:${COR.tinta};">${escapar(chamada).replace("convite é seu", "convite&nbsp;é&nbsp;seu")}</h1>
<p style="${TEXTO}margin:0 0 32px;font-size:18px;line-height:28px;color:${COR.tinta};">${escapar(abertura)}</p>
${bilhete}
</td></tr>
<tr><td class="lado" style="padding:48px 48px 16px;">
${PARA_O_CLIENTE.map(([t, d]) => `<h2 style="${TITULO}margin:0 0 4px;font-size:22px;line-height:30px;letter-spacing:-0.01em;color:${COR.tinta};">${t}</h2>
<p style="${TEXTO}margin:0 0 28px;font-size:16px;line-height:26px;color:${COR.suave};">${d}</p>`).join("\n")}
</td></tr>
<tr><td class="lado" style="padding:0 48px 48px;">
<p style="${TEXTO}margin:0 0 16px;padding-top:28px;border-top:1px solid ${COR.linha};font-size:14px;line-height:22px;color:${COR.tinta};">${senha}</p>
${linkPorExtenso(link)}
</td></tr>`;
    return {
        assunto: umaLinha(nome ? `${primeiroNome(nome)}, seu convite para o suporte da empresa ${empresa}` : `Seu convite para o suporte da empresa ${empresa}`),
        corpo: [
            chamada, "", abertura, "", ...(empresaCliente ? [`Sua empresa: ${empresaCliente}`, ""] : []), `Para aceitar, abra o link abaixo. ${prazo}`, link, "",
            ...PARA_O_CLIENTE.map(([t, d]) => `- ${t}: ${d}`), "", senha,
        ].join("\n") + rodapeTexto,
        html: documento({ titulo: "Seu convite para o suporte", previa: abertura, conteudo }),
    };
}

/** Boas-vindas ao cliente: quem é a PM dele. `frase` vem pronta de compartilhado/clientes.js › textoBoasVindas. */
export function boasVindasDaPm({ nome, empresa, frase, link }) {
    const ola = nome ? `Olá, ${primeiroNome(nome)}!` : "Olá!";
    const [destaque, ...resto] = frase.split(/(?<=\.) /);
    const apoio = resto.join(" ");
    const conteudo = `<tr><td class="lado" bgcolor="${COR.lime}" style="background-color:${COR.lime};padding:40px 48px 48px;">
${logo(COR.tinta, COR.preto, COR.lime)}
<h1 class="titulo" style="${TITULO}margin:40px 0 0;font-size:34px;line-height:46px;letter-spacing:-0.02em;color:${COR.tinta};">${escapar(destaque)}</h1>
</td></tr>
<tr><td class="lado" style="padding:40px 48px 48px;">
<p style="${TEXTO}margin:0 0 8px;font-size:17px;line-height:28px;font-weight:600;color:${COR.tinta};">${escapar(ola)}</p>
<p style="${TEXTO}margin:0 0 32px;font-size:16px;line-height:26px;color:${COR.tinta};">${escapar(apoio)} Para falar com ela antes, abra Contatos no ClivDesk.</p>
${botao("Abrir o ClivDesk", link, COR.preto, COR.lime)}
</td></tr>`;
    const rodape = `Você recebeu esta mensagem porque é cliente da empresa ${empresa}.`;
    return {
        assunto: umaLinha(`Boas-vindas da empresa ${empresa}: conheça a sua PM`),
        corpo: `${ola}\n\n${frase}\n\nPara falar com ela antes, abra Contatos no ClivDesk:\n${link}\n\n${rodape}\n\nClivDesk, um produto GS Grupo Silva`,
        html: documento({ titulo: "Conheça a sua PM", previa: frase, conteudo, rodape: escapar(rodape) }),
    };
}
