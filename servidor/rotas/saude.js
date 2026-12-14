// GET /saude — pública, para monitoramento externo (escopo 12: "alerta se o job de SLA parar").
// Responde 503 quando o banco não responde ou o job de SLA não roda há mais de 3 minutos (ou falhou),
// para um monitor (ex.: UptimeRobot) avisar o time. Só estados e números agregados.
import { semConta } from "../db.js";

const LIMITE_SLA_MS = 3 * 60_000;

export async function saude() {
    try {
        const { jobs, emails } = await semConta(async (tx) => ({
            jobs: await tx `select job, ultima_execucao, ultimo_status from tickets.saude_jobs()`,
            emails: (await tx `select atrasados, falhas_24h from tickets.saude_emails()`)[0],
        }));
        const sla = jobs.find((j) => j.job === "tickets-processar-sla");
        const slaOk = !!sla?.ultima_execucao && sla.ultimo_status === "succeeded" &&
            Date.now() - new Date(sla.ultima_execucao).getTime() < LIMITE_SLA_MS;
        const corpo = {
            status: slaOk ? "ok" : "degradado",
            versao: "v1",
            banco: true,
            job_sla: { ok: slaOk, ultima_execucao: sla?.ultima_execucao ?? null },
            emails: {
                // Atrasos acontecem também quando o provedor de e-mail está desligado.
                atrasados: emails.atrasados,
                falhas_24h: emails.falhas_24h,
            },
        };
        return { status: slaOk ? 200 : 503, corpo };
    }
    catch {
        return { status: 503, corpo: { status: "degradado", versao: "v1", banco: false } };
    }
}

