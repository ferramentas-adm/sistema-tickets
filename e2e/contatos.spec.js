// Contato: a conversa do dia a dia entre o cliente e a PM dele. O Operador e a PM respondem e transferem.
import { api, darCargos, emailsDe, entrarNaTela, expect, ok, pessoa, soEstaEquipe, sql, test, TOKEN_CONTA } from "./apoio.mjs";

const g = {};
const PNG = { name: "print.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") };
const menu = (page, nome) => page.getByRole("complementary", { name: "Menu principal" }).getByRole("button", { name: nome }).click();
const conversa = (page) => page.getByRole("log", { name: "Mensagens" });
async function contato(quem = g.cli, texto = "Preciso do relatório da semana, por favor.") {
  const { dados } = await ok(api("GET", "/contatos/assuntos", quem.token));
  const corpo = new FormData();
  corpo.append("assunto_id", dados.find((a) => a.pede_briefing).id);
  corpo.append("briefing", texto);
  return ok(api("POST", "/contatos", quem.token, corpo), 201);
}
async function abrir(page, p, id) {
  await entrarNaTela(page, p);
  await menu(page, "Contatos");
  if (p !== g.cli && p !== g.semPm) await page.getByRole("tab", { name: "Todos" }).click();
  const numero = (await sql`select numero from tickets.contatos where id = ${id}`)[0].numero;
  if (p === g.cli || p === g.semPm) await page.locator("tbody tr:not(.linha-esqueleto)").first().click();
  else await page.locator("tbody tr:not(.linha-esqueleto)").filter({ has: page.getByRole("cell", { name: `#${numero}`, exact: true }) }).click();
  await expect(conversa(page)).toBeVisible();
}
async function dizer(page, texto) {
  await page.getByRole("textbox", { name: /^Mensagem para/ }).fill(texto);
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(conversa(page).getByText(texto)).toBeVisible();
  await expect(conversa(page).getByText("enviando…")).toHaveCount(0);
}

test.beforeAll(async () => {
  await ok(api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: [{ id_externo: "ct-a", nome: "Gama Teste" }, { id_externo: "ct-b", nome: "Delta sem PM" }] }));
  g.op = await pessoa("ct-operador", "operador");
  for (const [k, cargo] of [["pm", "Project Manager"], ["pm2", "Project Manager"], ["ti", "TI"], ["enc", "Encarregado"]]) {
    g[k] = await pessoa(`ct-${k}`, "atendente");
    await darCargos(g[k], cargo);
  }
  await soEstaEquipe("ct-");
  g.cli = await pessoa("ct-cliente", "cliente", "ct-a");
  g.semPm = await pessoa("ct-sempm", "cliente", "ct-b");
  const empresa = (await ok(api("GET", "/me", g.cli.token))).empresa_cliente.id;
  await ok(api("PUT", `/empresas-clientes/${empresa}/pm`, g.op.token, { usuario_id: g.pm.id }));
});

test("cliente abre pela tela, chega na PM dele, os dois conversam e a PM encerra", async ({ page, browser }) => {
  await entrarNaTela(page, g.cli);
  await menu(page, "Contatos");
  await page.getByRole("button", { name: "Novo contato" }).click();
  const painel = page.getByRole("dialog", { name: "Novo contato" });
  await expect(painel.getByText("Falta escolher o assunto.")).toBeVisible();
  const { dados } = await ok(api("GET", "/contatos/assuntos", g.cli.token));
  await painel.getByRole("radio", { name: dados.find((a) => a.pede_briefing).nome, exact: true }).check();
  await painel.getByLabel("Conte o que você precisa").fill("curto");
  await expect(painel.getByText("Escreva mais 5 caracteres.")).toBeVisible();
  await painel.getByLabel("Conte o que você precisa").fill("Quero mudar o horário das ligações.");
  await painel.locator("input[type=file]").setInputFiles(PNG);
  await painel.getByRole("button", { name: "Iniciar chat" }).click();
  await expect(page.getByText("O atendente já foi notificado")).toBeVisible();
  await expect(conversa(page).getByText("Quero mudar o horário das ligações.")).toBeVisible();
  const [c] = await sql`select id, responsavel_id from tickets.contatos order by criado_em desc limit 1`;
  expect(c.responsavel_id).toBe(g.pm.id);

  const daPm = await (await browser.newContext({ locale: "pt-BR" })).newPage();
  await entrarNaTela(daPm, g.pm);
  await menu(daPm, "Contatos");
  await daPm.locator("tbody tr:not(.linha-esqueleto)").first().click(); // "Meus contatos" já é a aba de entrada
  await dizer(daPm, "Bom dia! Qual horário fica melhor?");
  // A conversa do cliente se atualiza sozinha.
  await expect(conversa(page).getByText("Bom dia! Qual horário fica melhor?")).toBeVisible({ timeout: 12_000 });
  await dizer(page, "Das 9h às 11h.");
  await expect(conversa(daPm).getByText("Das 9h às 11h.")).toBeVisible({ timeout: 12_000 });
  await daPm.getByRole("button", { name: "Encerrar atendimento" }).click();
  await expect(daPm.getByText(/Atendimento encerrado em/)).toBeVisible();
  await expect(page.getByText(/Atendimento encerrado em/)).toBeVisible({ timeout: 12_000 });
  await expect(page.getByRole("textbox", { name: /^Mensagem para/ })).toHaveCount(0);
  expect((await api("POST", `/contatos/${c.id}/tramites`, g.cli.token, { corpo: "Mais uma coisa" })).status).toBe(409);
  await page.getByRole("button", { name: "Abrir novo contato" }).click();
  await expect(page.getByRole("dialog", { name: "Novo contato" })).toBeVisible();
  await daPm.context().close();
});

test("quem não é a PM do cliente lê, mas só responde depois da transferência", async ({ page }) => {
  const c = await contato();
  await abrir(page, g.ti, c.id);
  await expect(page.getByText("Resposta bloqueada.")).toBeVisible();
  expect((await api("POST", `/contatos/${c.id}/tramites`, g.ti.token, { corpo: "Oi" })).status).toBe(403);
  await abrir(page, g.pm, c.id);
  await page.getByRole("button", { name: `Transferir o atendimento #${c.numero}` }).or(page.getByRole("button", { name: "Transferir" })).first().click();
  await page.getByRole("menuitemradio", { name: new RegExp(g.ti.nome) }).click();
  await expect.poll(async () => (await sql`select responsavel_id from tickets.contatos where id = ${c.id}`)[0].responsavel_id).toBe(g.ti.id);
  await abrir(page, g.ti, c.id);
  await dizer(page, "Aqui é a TI, já vejo.");
});

test("Encarregado não responde contatos", async ({ page }) => {
  const c = await contato();
  expect((await api("POST", `/contatos/${c.id}/tramites`, g.enc.token, { corpo: "Oi" })).status).toBe(403);
  await entrarNaTela(page, g.enc);
  await menu(page, "Contatos");
  await expect(page.getByRole("button", { name: "Novo contato" })).toHaveCount(0);
});

test("cliente sem PM: a lista avisa e o Operador responde", async ({ page }) => {
  const c = await contato(g.semPm);
  await entrarNaTela(page, g.op);
  await menu(page, "Contatos");
  await page.getByRole("tab", { name: "Todos" }).click();
  await expect(page.getByRole("row").filter({ hasText: "Delta sem PM" })).toContainText("Cliente sem PM");
  await abrir(page, g.op, c.id);
  await dizer(page, "Olá, cuido disso.");
});

test("a equipe abre o contato e escolhe avisar ou não por e-mail", async ({ page }) => {
  await entrarNaTela(page, g.pm);
  await menu(page, "Contatos");
  for (const avisar of [true, false]) {
    const emails = await emailsDe(async () => {
      await page.getByRole("button", { name: "Novo contato" }).click();
      const painel = page.getByRole("dialog", { name: "Novo contato" });
      await painel.getByLabel("Buscar cliente").fill("Gama");
      await painel.getByRole("button", { name: new RegExp(g.cli.nome) }).click();
      await painel.locator(".contato-assuntos label").first().click();
      await painel.getByLabel("Mensagem para o cliente").fill("Podemos marcar a reunião de amanhã?");
      if (!avisar) await painel.getByLabel("Avisar o cliente por e-mail").uncheck();
      await painel.getByRole("button", { name: "Criar contato" }).click();
      await expect(conversa(page).getByText("Podemos marcar a reunião de amanhã?")).toBeVisible();
    });
    expect(emails.map((e) => e.para)).toEqual(avisar ? [g.cli.email] : []);
    await page.getByRole("button", { name: "Voltar para Contatos" }).click();
  }
});

test("PM só abre contato com cliente da carteira dela", async ({ page }) => {
  await entrarNaTela(page, g.pm2);
  await menu(page, "Contatos");
  await page.getByRole("button", { name: "Novo contato" }).click();
  await expect(page.getByText("Nenhum cliente na sua carteira.")).toBeVisible();
  const { dados } = await ok(api("GET", "/contatos/assuntos", g.pm2.token));
  expect((await api("POST", "/contatos", g.pm2.token, { cliente_id: g.cli.id, assunto_id: dados[0].id, mensagem: "Oi, tudo bem por aí?" })).status).toBeGreaterThanOrEqual(400);
});

test("senha na conversa é escondida, com aviso antes de enviar", async ({ page }) => {
  const c = await contato();
  await abrir(page, g.pm, c.id);
  await page.getByRole("textbox", { name: /^Mensagem para/ }).fill("A senha: Abacaxi@2026 é a nova");
  await expect(page.getByText("O trecho será ocultado.")).toBeVisible();
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(conversa(page).getByText(/é a nova|senha/i).first()).toBeVisible();
  await expect.poll(async () => JSON.stringify(await ok(api("GET", `/contatos/${c.id}`, g.cli.token)))).not.toContain("Abacaxi@2026");
});

test("sem internet, a mensagem fica como não enviada e vai no Tentar de novo", async ({ page }) => {
  const c = await contato();
  await abrir(page, g.pm, c.id);
  await page.route("**/tramites", (r) => r.abort());
  await page.getByRole("textbox", { name: /^Mensagem para/ }).fill("Mensagem no túnel");
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(page.getByText(/Não enviado/)).toBeVisible();
  await page.unroute("**/tramites");
  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(page.getByText(/Não enviado/)).toHaveCount(0);
  await expect.poll(async () => (await sql`select count(*)::int as n from tickets.contato_tramites where contato_id = ${c.id} and corpo = 'Mensagem no túnel'`)[0].n).toBe(1);
});

test("filtros da lista", async ({ page }) => {
  const c = await contato(g.cli, "Texto único para a busca: jabuticaba.");
  await entrarNaTela(page, g.op);
  await menu(page, "Contatos");
  await page.getByRole("tab", { name: "Todos" }).click();
  await page.getByLabel("Buscar contatos").fill(`#${c.numero}`);
  await expect(page.locator("tbody tr:not(.linha-esqueleto)")).toHaveCount(1);
  await page.getByLabel("Quem pediu").selectOption("time");
  await expect(page.getByText("Nenhum contato com estes filtros.")).toBeVisible();
  await page.getByRole("button", { name: "Limpar filtros" }).first().click();
  await page.getByRole("tab", { name: "Encerrados" }).click();
  await expect(page.locator("tbody tr:not(.linha-esqueleto)").filter({ hasText: `#${c.numero}` })).toHaveCount(0);
});
