// Entrar, sair, convites, senha e saída da equipe: do clique ao e-mail que chega.
import { digitosCnpj } from "../compartilhado/cnpj.js";
import { api, emailsDe, entrarNaTela, expect, ok, pessoa, soEstaEquipe, sql, test, TOKEN_CONTA } from "./apoio.mjs";

const SENHA = "Senha-teste-123!", NOVA = "Outra-senha-456!";
const cnpj = (base) => base + digitosCnpj(base);
const g = {};
let n = 0;
const email = (nome) => `ac-${nome.toLowerCase().replaceAll(" ", "-")}-${++n}@exemplo.com`;

test.beforeAll(async () => {
  await ok(api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: [{ id_externo: "ac-emp", nome: "Empresa do Convite" }] }));
  g.op = await pessoa("ac-operador", "operador");
  await soEstaEquipe("ac-");
});
// O limite de tentativas é por IP: cada teste entra de um computador diferente.
test.beforeEach(async ({ page }) => page.setExtraHTTPHeaders({ "X-Forwarded-For": `10.9.${Math.floor(Math.random() * 250)}.${++n}` }));

const menuDe = async (page, nome) => { await expect(page.getByRole("complementary", { name: "Menu principal" })).toBeVisible(); await expect(page.getByText(nome).first()).toBeVisible(); };
async function entrar(page, caminho, e, senha) {
  await page.goto(caminho);
  await page.getByLabel("E-mail").fill(e);
  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}
/** Do e-mail que chegou, o endereço do convite (ou da senha nova), no caminho que o site abre. */
const linkDo = (m) => m.texto.match(/https?:\/\/\S+/g).map((x) => new URL(x)).map((u) => u.pathname + u.search + u.hash).find((x) => /convite=|redefinir=/.test(x));
async function aceitar(page, link, nome, { doc } = {}) {
  await page.goto(link);
  if (doc) await page.getByLabel("CNPJ da empresa").fill(doc);
  await page.getByLabel("Seu nome").fill(nome);
  await page.getByLabel("Crie uma senha").fill(SENHA);
  await page.getByLabel("Confirmar senha").fill(SENHA);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Aceitar e entrar" }).click();
}
/** Convite pronto pela API. `tipo`: cliente (na empresa do teste) ou equipe (com o cargo). Devolve o caminho do link. */
async function convite(e, cargo) {
  const corpo = cargo ? { nome: "Convidado", email: e, cargo_ids: [(await ok(api("GET", "/cargos", g.op.token))).dados.find((c) => c.nome === cargo).id] }
    : { nome: "Convidado", email: e, empresa_cliente_id: (await sql`select id from tickets.empresas_clientes where id_externo = 'ac-emp'`)[0].id };
  const r = await ok(api("POST", cargo ? "/equipe/convites" : "/convites-clientes", g.op.token, corpo), 201);
  const u = new URL(r.link);
  return u.pathname + u.search;
}
async function pessoaPronta(page, nome, cargo) {
  const e = email(nome);
  await aceitar(page, await convite(e, cargo), nome);
  await menuDe(page, nome);
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  return e;
}

test.describe("Convites", () => {
  test("cliente novo: recebe o e-mail, informa o CNPJ, cria a senha e entra", async ({ page }) => {
    const e = email("cliente");
    await entrarNaTela(page, g.op);
    const emails = await emailsDe(async () => {
      await page.getByRole("button", { name: "Clientes" }).first().click();
      await page.getByRole("button", { name: "Enviar convite" }).click();
      await page.getByLabel("Nome", { exact: true }).fill("Carla Convidada");
      await page.getByLabel("E-mail", { exact: true }).fill(e);
      await page.locator(".form-convite").getByRole("button", { name: /Enviar/ }).click();
      await expect(page.getByText(`Enviamos o convite para ${e}.`)).toBeVisible();
    });
    expect(emails.map((x) => x.para)).toEqual([e]);
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await aceitar(page, linkDo(emails[0]), "Carla Convidada", { doc: cnpj("112223330001") });
    await menuDe(page, "Carla Convidada");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Bem-vindo");
    // Para o Operador, o convite virou empresa.
    await entrarNaTela(page, g.op);
    await page.getByRole("button", { name: "Clientes" }).first().click();
    await expect(page.getByRole("row").filter({ hasText: "Carla Convidada" })).toContainText(/11\.222\.333/);
  });

  test("cliente de empresa já cadastrada: não pede CNPJ", async ({ page }) => {
    const link = await convite(email("colega"));
    await page.goto(link);
    await expect(page.getByText("Empresa do Convite")).toBeVisible();
    await expect(page.getByLabel("CNPJ da empresa")).toHaveCount(0);
    await aceitar(page, link, "Colega Novo");
    await menuDe(page, "Colega Novo");
  });

  for (const [tipo, cargo, menu] of [["Colaborador", "Project Manager", "Contatos"], ["Encarregado dos chamados", "Encarregado", "Chamados"]])
    test(`${tipo}: convite pela tela, aceite e menu certo`, async ({ page }) => {
      const e = email("equipe");
      await entrarNaTela(page, g.op);
      const emails = await emailsDe(async () => {
        await page.getByRole("button", { name: "Acessos" }).first().click();
        await page.getByRole("button", { name: new RegExp(`^${tipo}`) }).click();
        await page.getByLabel("Nome", { exact: true }).fill("Pessoa da Equipe");
        await page.getByLabel("E-mail", { exact: true }).fill(e);
        if (cargo !== "Encarregado") await page.getByLabel(cargo).check();
        await page.locator(".form-novo-usuario").getByRole("button", { name: /Enviar|Convidar/ }).click();
        await expect(page.getByText(`Convite enviado para ${e}.`)).toBeVisible();
      });
      expect(emails.map((x) => x.para)).toEqual([e]);
      await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
      await aceitar(page, linkDo(emails[0]), "Pessoa da Equipe");
      await menuDe(page, "Pessoa da Equipe");
      await expect(page.getByRole("button", { name: menu }).first()).toBeVisible();
      await expect(page.getByRole("button", { name: "Acessos" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Configurações" })).toHaveCount(0);
    });

  test("link usado, cancelado, vencido ou inventado não abre", async ({ page }) => {
    const usado = email("usado"), link = await convite(usado);
    await aceitar(page, link, "Pessoa Usada");
    await menuDe(page, "Pessoa Usada");
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    const vencido = await convite(email("vencido"), "Encarregado");
    await sql`update tickets.convites_equipe set expira_em = now() - interval '1 minute' where criado_em = (select max(criado_em) from tickets.convites_equipe)`;
    const cancelado = await convite(email("cancelado"), "Encarregado");
    const { dados } = await ok(api("GET", "/equipe/convites", g.op.token));
    await ok(api("DELETE", `/equipe/convites/${dados.find((c) => c.email.includes("cancelado")).id}`, g.op.token), 204);
    for (const l of [link, vencido, cancelado, "/?convite=inventado"]) {
      await page.goto(l);
      await expect(page.getByRole("heading", { name: "Convite indisponível" }), l).toBeVisible();
    }
  });

  test("senha fraca, senhas diferentes e termos: a tela diz o que falta", async ({ page }) => {
    await page.goto(await convite(email("fraca")));
    await page.getByLabel("Seu nome").fill("A");
    await page.getByLabel("Crie uma senha").fill("123");
    await page.getByLabel("Confirmar senha").fill("1234");
    await page.getByRole("button", { name: "Aceitar e entrar" }).click();
    for (const m of ["As senhas não conferem.", "Informe o seu nome.", "Para continuar, aceite os termos"])
      await expect(page.getByText(m)).toBeVisible();
    await expect(page.locator("#campo-senha-erro")).toBeVisible();
  });
});

test.describe("Entrar e sair", () => {
  test("senha errada, campos vazios e entrada errada avisam sem apagar o e-mail", async ({ page }) => {
    const e = await pessoaPronta(page, "Cliente Login");
    await page.goto("/entrar");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page.getByText("Informe o e-mail.")).toBeVisible();
    await expect(page.getByText("Informe a senha.")).toBeVisible();
    await entrar(page, "/entrar", e, "errada");
    await expect(page.getByRole("alert")).toHaveText("E-mail ou senha incorretos.");
    await expect(page.getByLabel("E-mail")).toHaveValue(e);
    await entrar(page, "/entrar/empresa", e, SENHA); // cliente na porta da equipe
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Menu principal" })).toHaveCount(0);
  });

  for (const [quem, caminho, cargo] of [["cliente", "/entrar", null], ["colaborador", "/entrar/colaborador", "Project Manager"]])
    test(`${quem}: entra, recarrega sem perder a sessão e sai para a página inicial`, async ({ page }) => {
      const e = await pessoaPronta(page, `Fulano ${quem}`, cargo);
      await entrar(page, caminho, e, SENHA);
      await menuDe(page, `Fulano ${quem}`);
      await page.reload();
      await menuDe(page, `Fulano ${quem}`);
      if (cargo) await page.locator(".botao-avatar").click();
      await page.getByRole(cargo ? "menuitem" : "button", { name: "Sair" }).or(page.getByRole("button", { name: "Sair" })).first().click();
      await expect(page).toHaveURL(/\/$/);
      await expect(page.locator("main#top")).toBeVisible();
      await page.goBack().catch(() => {});
      await expect(page.getByRole("complementary", { name: "Menu principal" })).toHaveCount(0);
    });

  test("esqueci a senha: o link do e-mail cria a nova, a antiga para de valer e o link não vale de novo", async ({ page }) => {
    const e = await pessoaPronta(page, "Esquecido");
    await page.goto("/entrar");
    await page.getByLabel("E-mail").fill(e);
    await page.getByRole("link", { name: "Esqueci a senha" }).click();
    await expect(page.getByLabel("E-mail")).toHaveValue(e);
    const emails = await emailsDe(async () => {
      await page.getByRole("button", { name: "Enviar link" }).click();
      await expect(page.getByText("Se este e-mail tiver cadastro")).toBeVisible();
    });
    expect(emails.map((x) => x.para)).toEqual([e]);
    await page.goto(linkDo(emails[0]));
    await expect(page).not.toHaveURL(/access_token/);
    await page.getByLabel("Nova senha").fill(NOVA);
    await page.getByLabel("Confirmar senha").fill(NOVA);
    await page.getByRole("button", { name: "Salvar senha" }).click();
    await expect(page.locator(".aviso-sucesso")).toBeVisible();
    await entrar(page, "/entrar", e, SENHA);
    await expect(page.getByRole("alert")).toHaveText("E-mail ou senha incorretos.");
    await entrar(page, "/entrar", e, NOVA);
    await menuDe(page, "Esquecido");
  });

  test("esqueci a senha com e-mail sem cadastro: mesma resposta e nenhum e-mail", async ({ page }) => {
    await page.goto("/esqueci-senha");
    await page.getByLabel("E-mail").fill("ninguem@exemplo.com");
    expect(await emailsDe(async () => {
      await page.getByRole("button", { name: "Enviar link" }).click();
      await expect(page.getByText("Se este e-mail tiver cadastro")).toBeVisible();
    })).toEqual([]);
  });

  test("cliente de duas empresas escolhe em qual entrar", async ({ page }) => {
    const e = await pessoaPronta(page, "Dona de Duas");
    await ok(api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: [{ id_externo: "ac-emp2", nome: "Segunda Empresa" }] }));
    const [{ id }] = await sql`select id from tickets.empresas_clientes where id_externo = 'ac-emp2'`;
    const r = await ok(api("POST", "/convites-clientes", g.op.token, { nome: "Dona de Duas", email: e, empresa_cliente_id: id }), 201);
    await page.goto(new URL(r.link).pathname + new URL(r.link).search);
    await page.getByLabel("Senha", { exact: true }).fill(SENHA);
    await page.getByRole("button", { name: "Aceitar e entrar" }).click();
    await menuDe(page, "Dona de Duas");
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await entrar(page, "/entrar", e, SENHA);
    await expect(page.getByRole("heading", { name: "Escolha a empresa" })).toBeVisible();
    await page.getByRole("button", { name: /Segunda Empresa/ }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Segunda Empresa");
  });
});

test("remover da equipe: a pessoa perde o acesso na hora", async ({ page, browser }) => {
  const e = await pessoaPronta(page, "Quem Sai", "Encarregado");
  const outra = await (await browser.newContext()).newPage();
  await outra.setExtraHTTPHeaders({ "X-Forwarded-For": "10.7.7.7" });
  await entrar(outra, "/entrar/colaborador", e, SENHA);
  await menuDe(outra, "Quem Sai");
  await entrarNaTela(page, g.op);
  await page.getByRole("button", { name: "Acessos" }).first().click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Remover Quem Sai da equipe" }).click();
  await expect(page.getByText("Pessoa removida da equipe.")).toBeVisible();
  await outra.reload();
  await expect(outra.getByRole("complementary", { name: "Menu principal" })).toHaveCount(0);
  await entrar(outra, "/entrar/colaborador", e, SENHA);
  await expect(outra.getByRole("alert")).toBeVisible();
  await outra.context().close();
});

test("plataforma: cadastra a empresa assinante, o Operador aceita e uma conta não vê a outra", async ({ page }) => {
  const { gestorProduto } = await importarPlataforma();
  const gestor = await gestorProduto("e2e");
  await entrar(page, "/entrar/empresa", gestor.email, "senha-teste-123!");
  await expect(page.getByRole("heading", { name: "Empresas assinantes" })).toBeVisible();
  const e = email("dono");
  const emails = await emailsDe(async () => {
    await page.getByRole("button", { name: "Nova empresa" }).click();
    await page.getByLabel("CNPJ").fill(cnpj("445556660001"));
    await page.getByLabel("Nome do operador").fill("Dona da Conta");
    await page.getByLabel("E-mail do operador").fill(e);
    await page.locator("form").getByRole("button", { name: /Cadastrar|Salvar|Criar/ }).click();
    await expect(page.getByLabel("Link do convite")).toBeVisible();
  });
  expect(emails.map((x) => x.para)).toEqual([e]);
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await aceitar(page, linkDo(emails[0]), "Dona da Conta");
  await menuDe(page, "Dona da Conta");
  await page.getByRole("button", { name: "Clientes" }).first().click();
  await expect(page.getByText("Nenhum cliente ainda.")).toBeVisible();
  await expect(page.getByText("Empresa do Convite")).toHaveCount(0);
});

/** Os ajudantes de tests/api guardam o endereço do banco e do login ao serem carregados: aqui, os do sistema de teste. */
async function importarPlataforma() {
  const { URL_BANCO, URL_CAIXA } = await import("./ambiente.mjs");
  Object.assign(process.env, { TESTE_SUPABASE_URL: URL_CAIXA, TESTE_SERVICE_ROLE_KEY: "sb_secret_teste", TESTE_DB_URL: URL_BANCO });
  return import("../tests/api/_plataforma.mjs").finally(() => delete process.env.TESTE_DB_URL);
}
