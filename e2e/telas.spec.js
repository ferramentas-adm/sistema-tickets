// Varredura: cada pessoa abre todas as telas, abas e seções que o menu dela mostra, no computador e no celular.
// Nenhuma pode quebrar, mostrar erro, pedir à API o que ela recusa ou passar da largura da tela.
import { mkdirSync, writeFileSync } from "node:fs";
import { api, contarPedidos, darCargos, entrarNaTela, expect, ok, pessoa, soEstaEquipe, sql, telaCarregada, test, TOKEN_CONTA, vigiar } from "./apoio.mjs";

test.describe.configure({ mode: "parallel" }); // só abrem telas: cada pessoa pode ir para um processo

const g = {};
const MENUS = {
  op: ["Início", "Clientes", "Acessos", "Contatos", "Chamados", "Relatórios", "FAQ"],
  enc: ["Início", "Clientes", "Contatos", "Chamados", "FAQ"],
  pm: ["Início", "Clientes", "Contatos", "Chamados", "FAQ"],
  cli: ["Início", "Solicitar serviço", "Solicitar chamado", "Contatos", "Meus documentos", "FAQ"],
};
const NOMES = { op: "Operador", enc: "Encarregado", pm: "Project Manager", cli: "Cliente" };

test.beforeAll(async () => {
  await ok(api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: [{ id_externo: "tl-emp", nome: "Oficina Teste" }] }));
  g.op = await pessoa("tl-operador", "operador");
  g.enc = await pessoa("tl-encarregado", "atendente");
  g.pm = await pessoa("tl-pm", "atendente");
  await soEstaEquipe("tl-");
  await darCargos(g.pm, "Project Manager");
  g.cli = await pessoa("tl-cliente", "cliente", "tl-emp");
  const empresa = (await ok(api("GET", "/me", g.cli.token))).empresa_cliente.id;
  await sql`update tickets.usuarios set nome = 'Maria Aparecida dos Santos de Albuquerque Cavalcanti' where id = ${g.cli.id}`;
  for (let i = 1; i <= 3; i++) {
    const t = await ok(api("POST", "/tickets", g.cli.token, { assunto: `Chamado ${i} com um assunto bem comprido para ver se a tela aguenta sem quebrar a linha errada`, descricao: "Descrição." }), 201);
    if (i > 1) await ok(api("POST", `/tickets/${t.id}/assumir`, g.enc.token));
    if (i > 2) await ok(api("POST", `/tickets/${t.id}/resolver`, g.enc.token, { mensagem: "Pronto." }));
  }
  await ok(api("PUT", "/me/status", g.pm.token, { status: "pausa", motivo: "Treinamento" }));
  g.empresa = empresa;
});

/** Confere a tela aberta. `onde` entra na mensagem de erro. */
async function conferir(page, onde, erros) {
  await telaCarregada(page);
  await expect(page.locator("main").getByRole("heading").first(), onde).toBeVisible();
  await expect(page.locator(".aviso-erro"), onde).toHaveCount(0);
  await expect(page.getByText("Carregando…"), onde).toHaveCount(0);
  const { sobra, semNome } = await page.evaluate(() => ({
    sobra: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    semNome: [...document.querySelectorAll("button, a[href], input:not([type=hidden]):not([hidden]), select, textarea")].filter((e) => e.offsetParent && !e.getAttribute("aria-label")
      && !e.getAttribute("aria-labelledby") && !e.title && !e.placeholder && !(e.labels?.length) && !e.textContent.trim() && !e.closest("label")).map((e) => e.outerHTML.slice(0, 120)),
  }));
  expect.soft(sobra, `${onde}: passa da largura da tela`).toBeLessThanOrEqual(1);
  expect.soft(semNome, `${onde}: controle sem nome para leitor de tela`).toEqual([]);
  expect.soft(erros.splice(0), `${onde}: pedido recusado ou erro`).toEqual([]);
  if (process.env.E2E_FOTOS) {
    mkdirSync(process.env.E2E_FOTOS, { recursive: true });
    const nome = `${process.env.E2E_FOTOS}/${onde.replace(/[^\p{L}\d]+/gu, "-")}`;
    await page.screenshot({ path: `${nome}.png`, fullPage: true });
    writeFileSync(`${nome}.txt`, await page.locator("main").ariaSnapshot());
  }
}

for (const [tela, tamanho] of [["computador", { width: 1366, height: 768 }], ["celular", { width: 390, height: 844 }]]) {
  for (const quem of Object.keys(MENUS)) {
    test(`${NOMES[quem]} no ${tela}: todas as telas do menu`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize(tamanho);
      contarPedidos(page);
      const erros = vigiar(page, 400);
      await entrarNaTela(page, g[quem]);
      const lateral = page.getByRole("complementary", { name: "Menu principal" });
      const itens = lateral.locator("nav, .pe-lateral").getByRole("listitem").getByRole("button");
      await expect(itens.first()).toBeAttached();
      expect((await itens.allInnerTexts()).map((x) => x.replace(/\d+$/, "").trim()), "itens do menu").toEqual(MENUS[quem]);
      for (const item of MENUS[quem]) {
        if (tela === "celular") await page.getByRole("button", { name: "Abrir menu" }).click();
        await itens.filter({ hasText: item }).first().click();
        await conferir(page, `${NOMES[quem]} ${tela} ${item}`, erros);
        const abas = page.locator("main").getByRole("tab");
        for (let i = 1; i < await abas.count(); i++) {
          const nome = await abas.nth(i).innerText();
          await abas.nth(i).click();
          await conferir(page, `${NOMES[quem]} ${tela} ${item} ${nome}`, erros);
        }
      }
      const engrenagem = page.getByRole("button", { name: "Configurações", exact: true });
      await expect(engrenagem).toHaveCount(quem === "op" ? 1 : 0);
      if (quem !== "op") return;
      await engrenagem.click();
      const secoes = page.getByRole("navigation", { name: "Seções de configuração" }).getByRole("button");
      await expect(secoes.first()).toBeVisible();
      for (const secao of await secoes.allInnerTexts()) {
        await secoes.filter({ hasText: secao }).first().click();
        await conferir(page, `${NOMES[quem]} ${tela} Configurações ${secao}`, erros);
        const abas = page.locator(".admin-conteudo").getByRole("tab");
        for (let i = 1; i < await abas.count(); i++) {
          await abas.nth(i).click();
          await conferir(page, `${NOMES[quem]} ${tela} Configurações ${secao} aba ${i + 1}`, erros);
        }
      }
    });
  }
}

for (const [tela, tamanho] of [["computador", { width: 1366, height: 768 }], ["celular", { width: 390, height: 844 }]])
  test(`páginas públicas no ${tela}`, async ({ page }) => {
    await page.setViewportSize(tamanho);
    contarPedidos(page);
    const erros = vigiar(page, 400);
    for (const caminho of ["/", "/entrar", "/entrar/colaborador", "/entrar/empresa", "/esqueci-senha", "/nova-senha", "/termos", "/entrar/escolher-empresa", "/convite", "/caminho-que-nao-existe"]) {
      await page.goto(caminho);
      await conferir(page, `Público ${tela} ${caminho}`, erros);
    }
  });
