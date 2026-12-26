// O chamado pelas telas: abrir, achar, distribuir, responder, resolver, avaliar, e quem pode ver o quê.
import { api, darCargos, entrarNaTela, expect, haDias, mexerNoTempo, ok, pessoa, soEstaEquipe, sql, test, TOKEN_CONTA } from "./apoio.mjs";

const g = {};
let n = 0;
const rodada = Date.now().toString(36); // depois de uma falha o arquivo recomeça no mesmo banco
const PNG = { name: "print.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") };
async function chamado(ate = "novo", quem = g.cli, extra = {}) {
  const assunto = `Tela travada ${rodada}-${++n}.`; // com o ponto, o 1 não se confunde com o 10
  const t = await ok(api("POST", "/tickets", quem.token, { assunto, descricao: "A tela trava.", ...extra }), 201);
  if (ate !== "novo") await ok(api("POST", `/tickets/${t.id}/assumir`, g.enc.token));
  if (ate === "resolvido") await ok(api("POST", `/tickets/${t.id}/resolver`, g.enc.token, { mensagem: "Pronto." }));
  return { id: t.id, numero: t.numero, assunto };
}
const status = async (id) => (await sql`select status, prioridade, nivel, responsavel_id from tickets.tickets where id = ${id}`)[0];
const menu = (page, nome) => page.getByRole("complementary", { name: "Menu principal" }).getByRole("button", { name: nome }).click();
const linhas = (page) => page.locator("tbody tr:not(.linha-esqueleto)");

test.beforeAll(async () => {
  await ok(api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: [{ id_externo: "cm-a", nome: "Alfa Teste" }, { id_externo: "cm-b", nome: "Beta Teste" }] }));
  g.op = await pessoa("cm-operador", "operador");
  g.enc = await pessoa("cm-encarregado", "atendente");
  g.enc2 = await pessoa("cm-encarregado2", "atendente");
  g.pm = await pessoa("cm-pm", "atendente");
  await soEstaEquipe("cm-");
  await darCargos(g.pm, "Project Manager");
  g.cli = await pessoa("cm-cliente", "cliente", "cm-a");
  g.colega = await pessoa("cm-colega", "cliente", "cm-a");
  g.fora = await pessoa("cm-fora", "cliente", "cm-b");
});

test.describe("Abrir", () => {
  test("cada etapa só libera a seguinte quando está completa", async ({ page }) => {
    await entrarNaTela(page, g.cli);
    await menu(page, "Solicitar chamado");
    await page.getByRole("button", { name: "Novo chamado" }).click();
    const continuar = page.getByRole("button", { name: "Continuar" });
    await expect(continuar).toBeDisabled();
    await page.getByRole("radio", { name: "Acesso ao Silva Connect" }).click();
    await continuar.click();
    await page.getByLabel("Assunto do chamado").fill("Oi");
    await expect(continuar).toBeDisabled();
    await page.getByLabel("Assunto do chamado").fill("Não consigo entrar");
    await page.getByLabel("Descreva o que está acontecendo").fill("Pouco texto.");
    await expect(page.getByText(/faltam \d+/)).toBeVisible();
    await expect(continuar).toBeDisabled();
    await page.getByLabel("Descreva o que está acontecendo").fill("Digito o e-mail e a senha e a tela volta para o começo. ".repeat(5));
    await continuar.click();
    const enviar = page.getByRole("button", { name: "Enviar chamado" });
    await expect(page.getByText("Anexe pelo menos uma foto ou vídeo")).toBeVisible();
    await expect(enviar).toBeDisabled();
    await page.locator("input[type=file]").setInputFiles({ name: "nota.txt", mimeType: "text/plain", buffer: Buffer.from("texto") });
    await expect(enviar).toBeDisabled();
    await page.locator("input[type=file]").setInputFiles(PNG);
    await page.getByLabel("E-mail usado").fill("eu@exemplo.com");
    await enviar.click();
    await expect(page.getByRole("heading", { name: "Chamado aberto" })).toBeVisible();
    await page.getByRole("button", { name: "Ver chamado" }).click();
    await expect(page.getByRole("heading", { name: /Não consigo entrar/ })).toBeVisible();
    await expect(page.getByText("print.png")).toBeVisible();
  });

  test("arquivo disfarçado de imagem é recusado, e o chamado continua aberto", async ({ page }) => {
    await entrarNaTela(page, g.cli);
    await menu(page, "Solicitar serviço");
    await page.getByRole("button", { name: /^Outros/ }).click();
    await page.getByLabel("Assunto do chamado").fill("Arquivo falso");
    await page.getByLabel("Descreva o que está acontecendo").fill("Mandei um arquivo que não é imagem de verdade. ".repeat(6));
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.locator("input[type=file]").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: Buffer.from("<script>alert(1)</script>") });
    await page.getByRole("button", { name: "Enviar chamado" }).click();
    await expect(page.getByText(/aberto, mas os anexos não foram enviados/)).toBeVisible();
  });

  test("senha escrita na descrição é escondida", async () => {
    const t = await ok(api("POST", "/tickets", g.cli.token, { assunto: "Minha conta não entra", descricao: "Uso a senha: Abacaxi@2026 e não entra." }), 201);
    const r = await ok(api("GET", `/tickets/${t.id}`, g.enc.token));
    expect(JSON.stringify(r)).not.toContain("Abacaxi@2026");
  });

  test("Encarregado também abre pela equipe; a PM não responde chamados", async ({ page }) => {
    const t = await chamado();
    await entrarNaTela(page, g.pm, t.id);
    await expect(page.getByRole("button", { name: "Assumir" })).toHaveCount(0);
    expect((await api("POST", `/tickets/${t.id}/assumir`, g.pm.token)).status).toBe(403);
    expect((await api("POST", `/tickets/${t.id}/mensagens`, g.pm.token, { corpo: "Oi" })).status).toBe(403);
  });
});

test.describe("Quem vê o quê", () => {
  test("cliente vê só os próprios; o colega e a outra empresa não veem, nem pelo endereço", async ({ page }) => {
    const t = await chamado();
    for (const p of [g.colega, g.fora]) {
      expect((await api("GET", `/tickets/${t.id}`, p.token)).status).toBe(404);
      expect((await ok(api("GET", "/tickets?por_pagina=100", p.token))).dados.map((x) => x.id)).not.toContain(t.id);
    }
    await page.goto("about:blank");
    await entrarNaTela(page, g.colega, t.id);
    await expect(page.getByText(t.assunto)).toHaveCount(0);
  });

  test("chamado que a equipe abriu para a empresa aparece para todos os clientes dela", async () => {
    const empresa = (await ok(api("GET", "/me", g.cli.token))).empresa_cliente.id;
    const t = await chamado("novo", g.op, { empresa_cliente_id: empresa });
    for (const p of [g.cli, g.colega]) await ok(api("GET", `/tickets/${t.id}`, p.token));
    expect((await api("GET", `/tickets/${t.id}`, g.fora.token)).status).toBe(404);
  });

  test("nota interna aparece para a equipe e nunca para o cliente", async ({ page }) => {
    const t = await chamado("em_atendimento");
    await entrarNaTela(page, g.enc, t.id);
    await page.getByRole("button", { name: /^Escrever/ }).click();
    await page.getByRole("radio", { name: "Nota interna" }).click();
    await page.locator(".escrever-campo textarea").fill("Cliente reclama muito");
    await page.getByRole("button", { name: "Salvar nota" }).click();
    await expect(page.getByText("Cliente reclama muito")).toBeVisible();
    expect(JSON.stringify(await ok(api("GET", `/tickets/${t.id}`, g.cli.token)))).not.toContain("reclama muito");
    await entrarNaTela(page, g.cli, t.id);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(t.assunto);
    await expect(page.getByText("Cliente reclama muito")).toHaveCount(0);
  });
});

test.describe("Atender", () => {
  test("assumir, passar para outra pessoa e escalar", async ({ page }) => {
    const t = await chamado();
    await entrarNaTela(page, g.enc, t.id);
    await page.getByRole("button", { name: "Assumir" }).click();
    await expect(page.getByRole("button", { name: "Resolver" })).toBeVisible();
    expect(await status(t.id)).toMatchObject({ status: "em_atendimento", responsavel_id: g.enc.id });
    await page.getByRole("button", { name: "Passar para outra pessoa" }).click();
    await page.getByLabel("Novo responsável").selectOption({ label: g.enc2.nome });
    await page.getByRole("button", { name: "Passar chamado" }).click();
    await expect.poll(async () => (await status(t.id)).responsavel_id).toBe(g.enc2.id);
    await page.getByRole("button", { name: "Escalar" }).first().click();
    await page.getByLabel("Novo nível").selectOption({ label: "Avançado" });
    await page.getByLabel(/^Motivo/).fill("Precisa de quem conhece o banco.");
    await page.locator("form").getByRole("button", { name: "Escalar" }).click();
    await expect.poll(async () => (await status(t.id)).nivel).toBe("N3");
  });

  test("prazo vencido pede justificativa para resolver, e o cliente não a vê", async ({ page }) => {
    await ok(api("PUT", "/admin/politicas", g.op.token, { "atendente.justificar_prazo_vencido": true }));
    const t = await chamado("em_atendimento");
    await mexerNoTempo(t.id, { sla_vence_em: haDias(1), sla_situacao: "vencido" }).catch(() => mexerNoTempo(t.id, { sla_vence_em: haDias(1) }));
    await entrarNaTela(page, g.enc, t.id);
    await page.getByRole("button", { name: "Resolver" }).click();
    await page.getByLabel("Mensagem de solução para o cliente").fill("Corrigido, pode testar.");
    const marcar = page.getByRole("button", { name: "Marcar como resolvido" });
    await expect(marcar).toBeDisabled();
    await page.getByLabel(/Por que passou do prazo/).fill("Faltou gente no plantão");
    await marcar.click();
    await expect.poll(async () => (await status(t.id)).status).toBe("resolvido");
    expect(JSON.stringify(await ok(api("GET", `/tickets/${t.id}`, g.cli.token)))).not.toContain("Faltou gente");
    await ok(api("PUT", "/admin/politicas", g.op.token, { "atendente.justificar_prazo_vencido": false }));
  });

  test("cliente confirma, avalia, e o chamado encerrado não reabre", async ({ page }) => {
    const t = await chamado("resolvido");
    await entrarNaTela(page, g.cli, t.id);
    await page.getByRole("button", { name: "Sim, confirmar solução" }).click();
    await expect(page.getByText("Este chamado está encerrado.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Escrever/ })).toHaveCount(0);
    await page.getByRole("radio", { name: "5 estrelas" }).click();
    await page.getByLabel("Comentário (opcional)").fill("Muito bom");
    await page.getByRole("button", { name: "Enviar avaliação" }).click();
    await expect(page.getByText("Obrigado pela avaliação!")).toBeVisible();
    expect((await api("POST", `/tickets/${t.id}/mensagens`, g.cli.token, { corpo: "Voltou" })).status).toBe(409);
    await page.getByRole("button", { name: "Abrir novo chamado" }).click();
    await expect(page.getByRole("heading", { name: "Abrir chamado" })).toBeVisible();
  });

  test("cliente que não resolveu vai para um contato novo", async ({ page }) => {
    const t = await chamado("resolvido");
    await entrarNaTela(page, g.cli, t.id);
    await page.getByRole("button", { name: "Não, abrir novo contato" }).click();
    await expect(page.getByRole("dialog", { name: "Novo contato" })).toBeVisible();
  });

  test("anexo da conversa baixa para quem pode ver", async ({ page }) => {
    const t = await chamado("em_atendimento");
    await entrarNaTela(page, g.enc, t.id);
    await page.getByRole("button", { name: /^Escrever/ }).click();
    await page.locator(".escrever-campo textarea").fill("Segue o passo a passo.");
    await page.locator(".tela input[type=file], .pagina input[type=file]").first().setInputFiles(PNG);
    await page.getByRole("button", { name: "Enviar", exact: true }).click();
    await expect(page.getByRole("button", { name: /print\.png/ }).first()).toBeVisible();
    await entrarNaTela(page, g.cli, t.id);
    await page.evaluate(() => { window.open = (url) => { window.aberto = url; }; });
    await page.getByRole("button", { name: /print\.png/ }).first().click();
    const url = await (await page.waitForFunction(() => window.aberto)).jsonValue();
    const arquivo = await page.request.get(url);
    expect(arquivo.headers()["content-disposition"]).toContain("print.png");
    expect((await arquivo.body()).equals(PNG.buffer)).toBe(true);
  });
});

test.describe("Achar", () => {
  test("cartões, abas, filtros, busca e ordem da lista", async ({ page }) => {
    const novo = await chamado(), meu = await chamado("em_atendimento"), pronto = await chamado("resolvido");
    await entrarNaTela(page, g.enc);
    await menu(page, "Chamados");
    await page.getByRole("tab", { name: "Sem responsável" }).click();
    await expect(linhas(page).filter({ hasText: novo.assunto })).toHaveCount(1);
    await expect(linhas(page).filter({ hasText: meu.assunto })).toHaveCount(0);
    await page.getByRole("tab", { name: "Todos" }).click();
    await page.getByLabel("Situação").selectOption({ label: "Resolvido" });
    await expect(linhas(page).filter({ hasText: pronto.assunto })).toHaveCount(1);
    await expect(linhas(page).filter({ hasText: novo.assunto })).toHaveCount(0);
    await page.getByRole("button", { name: /^Limpar filtros/ }).click();
    const busca = page.getByRole("searchbox", { name: /Buscar/ }).last();
    await busca.fill(`#${meu.numero}`);
    await expect(linhas(page)).toHaveCount(1);
    await expect(linhas(page)).toContainText(meu.assunto);
    await busca.fill("nada parecido com isto");
    await expect(page.getByText("Nenhum chamado com estes filtros.")).toBeVisible();
    await busca.fill("");
    await page.getByLabel("Ordenar").selectOption({ label: "Mais novo primeiro" });
    await expect(linhas(page).first()).toContainText(pronto.assunto);
    await linhas(page).filter({ hasText: novo.assunto }).click();
    await expect(page.getByRole("heading", { name: `Chamado #${novo.numero}` })).toBeVisible();
  });

  test("busca do topo abre o chamado pelo número", async ({ page }) => {
    const t = await chamado();
    await entrarNaTela(page, g.enc);
    await page.getByLabel("Busca global").fill(`#${t.numero}`);
    await page.getByLabel("Busca global").press("Enter");
    await expect(page.getByRole("heading", { name: `Chamado #${t.numero}` })).toBeVisible();
  });

  test("quadro: mover o cartão muda a situação", async ({ page }) => {
    const t = await chamado("em_atendimento");
    await entrarNaTela(page, g.enc);
    await menu(page, "Chamados");
    await page.getByRole("tab", { name: "Todos" }).click();
    await page.getByRole("button", { name: "Quadro" }).click();
    const mover = page.getByLabel(`Mover #${t.numero}`);
    await mover.selectOption("resolvido");
    await page.getByLabel(/^Solução para o cliente/).fill("Resolvido pelo quadro.");
    await page.getByRole("button", { name: "Marcar como resolvido" }).click();
    await expect.poll(async () => (await status(t.id)).status).toBe("resolvido");
  });

  test("o sino leva ao chamado e o aviso clicado some", async ({ page }) => {
    const t = await chamado("em_atendimento");
    await ok(api("POST", `/tickets/${t.id}/mensagens`, g.enc.token, { corpo: "Já olhei." }), 201);
    await entrarNaTela(page, g.cli);
    await page.getByRole("button", { name: /^Notificações/ }).click();
    await page.getByRole("menuitem").filter({ hasText: `#${t.numero}` }).first().click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(t.assunto);
    await expect.poll(async () => (await sql`select lida from tickets.notificacoes where usuario_id = ${g.cli.id} and ticket_id = ${t.id} and tipo = 'mensagem_publica'`)[0].lida).toBe(true);
  });
});
