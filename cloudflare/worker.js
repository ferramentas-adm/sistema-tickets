// Porta de entrada do ClivDesk no Cloudflare: repassa tudo para o contêiner (servidor/main.js).
import { Container, getContainer } from "@cloudflare/containers";

/** Variáveis do servidor (servidor/.env.example). As que não estão em "vars" do wrangler.jsonc são segredos. */
const VARIAVEIS = [
  "SUPABASE_DB_URL", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY",
  "TICKETS_URL_TELAS", "TICKETS_SESSAO_SEGREDO", "TICKETS_CRON_SEGREDO", "TICKETS_PROXY_CONFIAVEL",
  "EMAIL_PROVEDOR", "EMAIL_REMETENTE", "EMAIL_API_KEY", "EMAIL_ENVIO_NODE_SEGUNDOS",
  "EMAIL_ENTRADA_PROVEDOR", "EMAIL_ENTRADA_DOMINIO", "EMAIL_WEBHOOK_SEGREDO",
  "HELUM_API_URL", "HELUM_API_CHAVE", "HELUM_SINCRONIZAR_NODE_MINUTOS", "CNPJ_REVALIDAR_NODE_HORAS",
];

export class ClivDesk extends Container {
  defaultPort = 3000;
  sleepAfter = "30m"; // o cron de 5 em 5 minutos renova este prazo
  enableInternet = true; // banco, Resend, Helum e Receita
  envVars = Object.fromEntries(VARIAVEIS.filter((v) => this.env[v]).map((v) => [v, String(this.env[v])]));

  constructor(ctx, env) {
    super(ctx, env);
    // O contêiner só lê as variáveis ao iniciar. Mudou alguma no painel: desliga, e o próximo pedido liga com as novas.
    ctx.blockConcurrencyWhile(async () => {
      try {
        const texto = new TextEncoder().encode(JSON.stringify(this.envVars));
        const resumo = new Uint8Array(await crypto.subtle.digest("SHA-256", texto));
        const marca = Array.from(resumo, (b) => b.toString(16).padStart(2, "0")).join("");
        if (await ctx.storage.get("marca_variaveis") === marca) return;
        if (ctx.container?.running) await this.destroy();
        await ctx.storage.put("marca_variaveis", marca);
        console.log("variaveis_recebidas", Object.keys(this.envVars).length, "de", VARIAVEIS.length);
      } catch (e) {
        console.error("erro_marca_variaveis", e instanceof Error ? e.message : String(e));
      }
    });
  }
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    // HTTP vira HTTPS antes de chegar ao servidor (a máquina de desenvolvimento fica de fora).
    if (url.protocol === "http:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
      url.protocol = "https:";
      return Response.redirect(url.href, 308);
    }
    const headers = new Headers(request.headers);
    // Substitui o que o navegador mandar: o servidor confia nestes dois (TICKETS_PROXY_CONFIAVEL=1).
    headers.set("X-Forwarded-For", request.headers.get("CF-Connecting-IP") ?? "");
    headers.set("X-Forwarded-Proto", url.protocol.slice(0, -1));
    return getContainer(env.CLIVDESK).fetch(new Request(request, { headers, redirect: "manual" }));
  },

  /** Mantém o servidor acordado: sem isto ele dorme, e a fila de e-mails para. */
  async scheduled(_evento, env) {
    const resposta = await getContainer(env.CLIVDESK).fetch(new Request("http://clivdesk/favicon.svg"));
    await resposta.body?.cancel();
    if (!resposta.ok) console.error("servidor_sem_resposta", resposta.status);
  },
};
