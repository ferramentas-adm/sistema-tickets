// Cabeçalhos de segurança das telas publicadas (servidor/main.js). A API só recebe o nosniff (index.js):
// as respostas dela são JSON, e o download de documento define os próprios cabeçalhos.
const POLITICA = [
    "default-src 'self'",
    "script-src 'self'",
    // o React e o kit da landing usam o atributo style; as fontes vêm do Google Fonts
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    // https: = anexos (link assinado do Storage) e o logo que cada conta informa
    "img-src 'self' data: blob: https:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
].join("; ");

export function cabecalhosDasTelas(req, res, next) {
    res.setHeader("Content-Security-Policy", POLITICA);
    res.setHeader("X-Frame-Options", "DENY");
    // o link do convite e o da nova senha levam token na URL: nenhum outro site recebe o endereço
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    // Só por HTTPS. Atrás de proxy, depende de TICKETS_PROXY_CONFIAVEL.
    if (req.secure)
        res.setHeader("Strict-Transport-Security", "max-age=31536000");
    next();
}
