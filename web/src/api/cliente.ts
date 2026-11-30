// Cliente HTTP da API de tickets. As telas nunca acessam o banco: tudo passa por aqui.
// Sessão: troca o JWT SSO da plataforma de origem por um token de sessão (POST /auth/sso)
// e renova sozinha quando a sessão expira, enquanto o JWT SSO for válido.

export class ErroApi extends Error {
  constructor(public status: number, public codigo: string, mensagem: string, public campo?: string) {
    super(mensagem);
  }
}

export type AvisoSegredo = { aviso?: string };

/** O que as telas usam da API. A ApiTickets fala com o servidor; a demonstração usa uma versão em memória. */
export interface ClienteApi {
  get<T>(caminho: string): Promise<T>;
  post<T>(caminho: string, corpo?: unknown): Promise<T>;
  patch<T>(caminho: string, corpo: unknown): Promise<T>;
  put<T>(caminho: string, corpo: unknown): Promise<T>;
  apagar<T>(caminho: string): Promise<T>;
}

export class ApiTickets implements ClienteApi {
  private sessao: string | null = null;
  private renovando: Promise<void> | null = null;

  constructor(private base: string, private obterTokenSso: () => string | Promise<string>) {}

  private async entrar(): Promise<void> {
    const token = await this.obterTokenSso();
    const r = await fetch(`${this.base}/auth/sso`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    const corpo = await r.json().catch(() => null);
    if (!r.ok) throw this.erro(r.status, corpo);
    this.sessao = corpo.token_sessao;
  }

  private erro(status: number, corpo: unknown): ErroApi {
    const e = (corpo as { erro?: { codigo: string; mensagem: string; campo?: string } })?.erro;
    return new ErroApi(status, e?.codigo ?? "erro", e?.mensagem ?? "Não foi possível falar com o suporte. Tente novamente.", e?.campo);
  }

  private async garantirSessao() {
    if (this.sessao) return;
    this.renovando ??= this.entrar().finally(() => (this.renovando = null));
    await this.renovando;
  }

  async pedir<T>(metodo: string, caminho: string, corpo?: unknown, tentativa = 0): Promise<T> {
    await this.garantirSessao();
    const headers: Record<string, string> = { Authorization: `Bearer ${this.sessao}` };
    let body: BodyInit | undefined;
    if (corpo instanceof FormData) body = corpo;
    else if (corpo !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(corpo);
    }
    let r: Response;
    try {
      r = await fetch(`${this.base}${caminho}`, { method: metodo, headers, body });
    } catch {
      throw new ErroApi(0, "sem_conexao", "Sem conexão com o suporte. Verifique a internet e tente de novo.");
    }
    if (r.status === 401 && tentativa === 0) {
      this.sessao = null; // sessão expirada: entra de novo com o SSO
      return this.pedir<T>(metodo, caminho, corpo, 1);
    }
    if (r.status === 204) return null as T;
    const dados = await r.json().catch(() => null);
    if (!r.ok) throw this.erro(r.status, dados);
    return dados as T;
  }

  get = <T>(caminho: string) => this.pedir<T>("GET", caminho);
  post = <T>(caminho: string, corpo?: unknown) => this.pedir<T>("POST", caminho, corpo ?? {});
  patch = <T>(caminho: string, corpo: unknown) => this.pedir<T>("PATCH", caminho, corpo);
  put = <T>(caminho: string, corpo: unknown) => this.pedir<T>("PUT", caminho, corpo);
  apagar = <T>(caminho: string) => this.pedir<T>("DELETE", caminho);
}

export function consulta(params: Record<string, string | number | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
}
