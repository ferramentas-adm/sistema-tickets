
export function validarEmail(entrada) {
    if (typeof entrada !== "string" || !entrada.trim())
        return { ok: false, motivo: "Informe o e-mail." };
    const email = entrada.trim().toLowerCase();
    // Uma parte local, um único @ e um domínio com pelo menos um ponto; nada de espaços.
    const partes = email.split("@");
    if (partes.length !== 2 || /\s/.test(email))
        return { ok: false, motivo: "E-mail inválido." };
    const [local, dominio] = partes;
    // Limites do padrão (RFC 5321): parte local até 64, total até 254.
    if (local.length > 64 || email.length > 254)
        return { ok: false, motivo: "E-mail longo demais." };
    // Parte local só com o conjunto usado na prática: letras, números e . _ % + -
    // (sem aspas, vírgula, < > ou controle, que abrem espaço para injetar cabeçalho de e-mail).
    if (!/^[a-z0-9._%+-]+$/.test(local))
        return { ok: false, motivo: "E-mail inválido." };
    if (!local || !dominio.includes("."))
        return { ok: false, motivo: "E-mail inválido." };
    // Parte local: sem ponto no começo, no fim ou repetido.
    if (local.startsWith(".") || local.endsWith(".") || local.includes(".."))
        return { ok: false, motivo: "E-mail inválido." };
    // Domínio: rótulos de letras, números e hífen (sem hífen nas pontas); final com 2+ letras.
    const rotulos = dominio.split(".");
    const rotuloOk = (r) => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(r);
    if (!rotulos.every(rotuloOk) || !/^[a-z]{2,}$/.test(rotulos[rotulos.length - 1]))
        return { ok: false, motivo: "E-mail inválido." };
    return { ok: true, email };
}

// exemplo.com é o domínio dos dados de teste daqui, mas existe e é de outra pessoa; os outros são reservados para exemplos.
const DOMINIOS_DE_TESTE = /(^|\.)(exemplo\.com|exemplo\.com\.br|example\.(com|net|org)|example|test|invalid|localhost)$/i;

/** E-mail inventado (dados de teste): nunca sai pelo provedor real, para não incomodar ninguém nem gerar devolução. */
export function emailDeTeste(email) {
    return DOMINIOS_DE_TESTE.test(String(email ?? "").trim().split("@").pop());
}
