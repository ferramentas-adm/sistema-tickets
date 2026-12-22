// Rotas internas chamadas pelo pg_cron: o cabeçalho X-Tickets-Cron precisa ser igual a TICKETS_CRON_SEGREDO.
import { timingSafeEqual } from "node:crypto";

export function segredoDoCronConfere(req) {
    const certo = Buffer.from(process.env.TICKETS_CRON_SEGREDO ?? "");
    const recebido = Buffer.from(req.headers.get("x-tickets-cron") ?? "");
    return certo.length >= 32 && certo.length === recebido.length && timingSafeEqual(certo, recebido);
}
