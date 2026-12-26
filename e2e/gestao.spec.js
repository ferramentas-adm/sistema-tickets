// O que o Operador configura, e o efeito em quem usa: clientes, equipe, permissões, Configurações, FAQ, relatórios e documentos.
import { digitosCnpj } from "../compartilhado/cnpj.js";
import { api, darCargos, entrarNaTela, expect, ok, pessoa, soEstaEquipe, sql, test, TOKEN_CONTA } from "./apoio.mjs";

const g = {};
const menu = (page, nome) => page.getByRole("complementary", { name: "Menu principal" }).getByRole("button", { name: nome }).click();
async function secao(page, nome) {
  await entrarNaTela(page, g.op);
  await page.getByRole("button", { name: "Configurações", exact: true }).click();
  await page.getByRole("navigation", { name: "Seções de configuração" }).getByRole("button", { name: nome, exact: true }).click();
}
const daCategoria = async () => (await ok(api("GET", "/categorias", g.cli.token))).dados.map((c) => c.nome);

test.beforeAll(async () => {
  await ok(api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: [{ id_externo: "gt-a", nome: "Lavanderia Teste" }] }));
  g.op = await pessoa("gt-operador", "operador");
  g.enc = await pessoa("gt-encarregado", "atendente");
  g.pm = await pessoa("gt-pm", "atendente");
  await soEstaEquipe("gt-");
  await darCargos(g.pm, "Project Manager");
  g.cli = await pessoa("gt-cliente", "cliente", "gt-a");
  g.empresa = (await ok(api("GET", "/me", g.cli.token))).empresa_cliente.id;
});

test.describe("Clientes", () => {
  test("busca, escolha da PM na lista e filtro por PM", async ({ page }) => {
    await entrarNaTela(page, g.op);
    await menu(page, "Clientes");
    await page.getByLabel("Buscar clientes").fill("lavand");
    await expect(page.locator("tbody tr:not(.linha-esqueleto)")).toHaveCount(1);
    await page.getByLabel("PM de Lavanderia Teste").selectOption({ label: g.pm.nome });
    await expect(page.getByText(`${g.pm.nome} é a PM de Lavanderia Teste.`)).toBeVisible();
    await page.locator(".cli-seletor select").first().selectOption("sem");
    await expect(page.getByText("Nenhum cliente com esses filtros.")).toBeVisible();
    await page.getByRole("button", { name: "Ver todos os clientes" }).click();
    await expect(page.locator("tbody tr:not(.linha-esqueleto)").filter({ hasText: "Lavanderia Teste" })).toHaveCount(1);
  });

  test("ficha: guarda as informações do time e o cliente não vê as anotações", async ({ page }) => {
    await entrarNaTela(page, g.op);
    await menu(page, "Clientes");
    await page.locator("tbody tr:not(.linha-esqueleto)").filter({ hasText: "Lavanderia Teste" }).getByRole("cell").first().click({ position: { x: 20, y: 20 } });
    const ficha = page.getByRole("dialog");
    await ficha.getByRole("tab", { name: "Informações do time" }).click();
    await ficha.getByLabel("Produto").selectOption({ label: "Terceirização Comercial" });
    await ficha.getByLabel("Anotações internas").fill("Cliente sensível a atraso");
    await ficha.getByLabel(/^Cadência/).fill("7");
    await ficha.getByRole("button", { name: "Salvar informações" }).click();
    await expect(ficha.getByRole("button", { name: "Salvar informações" })).toBeDisabled();
    await page.reload();
    await menu(page, "Clientes");
    await expect(page.locator("tbody tr:not(.linha-esqueleto)").filter({ hasText: "Lavanderia Teste" })).toContainText("Terceirização Comercial");
    expect(JSON.stringify(await ok(api("GET", "/me", g.cli.token)))).not.toContain("sensível");
    expect((await api("GET", `/empresas-clientes/${g.empresa}`, g.cli.token)).status).toBeGreaterThanOrEqual(403);
  });
});

test.describe("Equipe e permissões", () => {
  test("mudar o cargo muda o que a pessoa responde", async ({ page }) => {
    await entrarNaTela(page, g.op);
    await menu(page, "Acessos");
    await page.getByRole("button", { name: `Ações de ${g.pm.nome}` }).click();
    await page.getByRole("menuitem", { name: "Mudar cargos" }).click();
    await page.getByRole("checkbox", { name: "Encarregado" }).check();
    await page.getByRole("button", { name: "Salvar cargos" }).or(page.locator("form").getByRole("button", { name: /^Salvar/ })).first().click();
    await expect.poll(async () => (await ok(api("GET", "/me", g.pm.token))).responde).toMatchObject({ chamados: true, contatos: true });
    await darCargos(g.pm, "Project Manager");
  });

  test("ligar Relatórios para os colaboradores faz a aba aparecer; desligar tira também na API", async ({ page }) => {
    const mudar = async (ligar) => {
      await entrarNaTela(page, g.op);
      await menu(page, "Acessos");
      await page.getByRole("tab", { name: "Papéis e permissões" }).click();
      await page.getByRole("button", { name: /^Colaborador/ }).click();
      const chave = page.getByRole("switch", { name: "Ver indicadores e relatórios" });
      await (ligar ? chave.check({ force: true }) : chave.uncheck({ force: true }));
      await page.getByRole("button", { name: "Salvar permissões" }).click();
      await expect(page.locator(".aviso-sucesso")).toBeVisible();
    };
    const pedido = () => api("GET", "/indicadores?dias=30", g.enc.token);
    const antes = (await pedido()).status;
    await mudar(true);
    await entrarNaTela(page, g.enc);
    await menu(page, "Relatórios");
    await expect(page.getByRole("heading", { name: "Relatórios", exact: true })).toBeVisible();
    await mudar(false);
    await entrarNaTela(page, g.enc);
    await expect(page.getByRole("button", { name: "Início" }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Relatórios" })).toHaveCount(0);
    expect((await pedido()).status).toBe(antes);
  });

  test("rotas de gestão recusam colaborador e cliente", async () => {
    for (const p of [g.enc, g.pm, g.cli])
      for (const [metodo, rota, corpo] of [["GET", "/admin/equipe"], ["PUT", "/admin/politicas", {}], ["GET", "/equipe/convites"], ["POST", "/convites-clientes", { nome: "X", email: "x@exemplo.com" }],
        ["GET", "/conta"], ["PUT", `/empresas-clientes/${g.empresa}/pm`, { usuario_id: null }], ["POST", "/categorias", { nome: "X" }], ["GET", "/admin/log-acessos"], ["POST", "/equipe/transferir-dono", { usuario_id: g.enc.id }]])
        expect((await api(metodo, rota, p.token, corpo)).status, `${metodo} ${rota} como ${p.nome}`).toBe(403);
  });

  test("sem entrar, nenhuma rota responde", async () => {
    for (const rota of ["/me", "/tickets", "/contatos", "/admin/equipe", "/notificacoes", "/artigos", "/empresas-clientes"])
      expect((await api("GET", rota)).status, rota).toBe(401);
  });

  test("situação da pessoa: pausa aparece para o Operador", async ({ page }) => {
    await entrarNaTela(page, g.enc);
    await page.locator(".botao-avatar").click();
    await page.getByRole("menuitem", { name: "Pausa: Almoço" }).click();
    await expect(page.locator(".botao-avatar")).toContainText("Em pausa (Almoço)");
    await entrarNaTela(page, g.op);
    await menu(page, "Acessos");
    await expect(page.getByRole("row").filter({ hasText: g.enc.nome })).toContainText("Em pausa");
  });
});

test.describe("Configurações", () => {
  test("categoria nova, com campo obrigatório, aparece para o cliente; desativada, some", async ({ page }) => {
    await secao(page, "Categorias");
    await page.getByRole("button", { name: /Nova categoria/ }).click();
    await page.getByLabel("Nome", { exact: true }).fill("Nota fiscal");
    await page.getByRole("button", { name: /^\+ Campo/ }).click();
    await page.getByLabel("Chave").fill("numero_nota");
    await page.getByLabel("Rótulo").fill("Número da nota");
    await page.getByRole("checkbox", { name: /obrigat/i }).check();
    await page.getByRole("button", { name: "Salvar categoria" }).click();
    await expect.poll(daCategoria).toContain("Nota fiscal");
    await page.getByRole("row").filter({ hasText: "Nota fiscal" }).getByRole("button", { name: "Editar" }).click();
    await page.getByRole("checkbox", { name: "Ativa" }).uncheck();
    await page.getByRole("button", { name: "Salvar categoria" }).click();
    await expect.poll(daCategoria).not.toContain("Nota fiscal");
  });

  test("prazo do nível: o chamado novo nasce com o prazo novo", async ({ page }) => {
    const abrir = async () => Date.parse((await ok(api("POST", "/tickets", g.cli.token, { assunto: "Prazo do nível", descricao: "Chamado do teste." }), 201)).sla_vence_em);
    const antes = await abrir();
    await secao(page, "Prazos (SLA)");
    const linha = page.getByRole("row").filter({ has: page.getByLabel("Prazo Básico") });
    await page.getByLabel("Prazo Básico").fill("8");
    await linha.getByRole("button", { name: "Salvar" }).click();
    await expect(page.locator(".aviso-sucesso")).toBeVisible();
    expect(await abrir()).toBeLessThan(antes);
    await page.getByLabel("Prazo Básico").fill("24");
    await linha.getByRole("button", { name: "Salvar" }).click();
    await expect.poll(async () => (await sql`select min(prazo_resolucao_min) as m from tickets.politicas_sla where conta_id = (select conta_id from tickets.usuarios where id = ${g.op.id})`)[0].m).toBe(24 * 60);
  });

  test("feriado e turno entram e saem", async ({ page }) => {
    await secao(page, "Turnos e feriados");
    await page.getByLabel("Data").fill("2027-07-09");
    await page.getByLabel("Descrição").fill("Feriado de teste");
    const caixa = page.locator("form").filter({ has: page.getByLabel("Data") });
    await caixa.getByRole("button", { name: "Adicionar" }).click();
    const item = page.getByRole("listitem").filter({ hasText: "Feriado de teste" });
    await expect(item).toBeVisible();
    await item.getByRole("button", { name: "remover" }).click();
    await expect(item).toHaveCount(0);
    await page.getByLabel("Dia", { exact: true }).selectOption({ index: 6 });
    await page.getByLabel("Início", { exact: true }).fill("08:00");
    await page.getByLabel("Fim", { exact: true }).fill("12:00");
    await page.getByRole("button", { name: "Adicionar turno" }).click();
    await expect(page.locator(".aviso-sucesso")).toBeVisible();
    await page.getByRole("listitem").filter({ hasText: /08:00.*12:00/ }).last().getByRole("button", { name: "remover" }).click();
    await expect(page.locator(".aviso-sucesso")).toBeVisible();
  });

  test("fila: criar e pôr alguém nela", async ({ page }) => {
    await secao(page, "Filas e membros");
    await page.getByLabel("Nome da fila").fill("Fila Teste");
    await page.getByRole("button", { name: "Criar fila" }).click();
    await page.getByRole("row").filter({ hasText: "Fila Teste" }).getByRole("button", { name: "Membros" }).click();
    await expect(page.getByRole("heading", { name: "Membros de Fila Teste" })).toBeVisible();
    await page.getByLabel("Atendente").selectOption({ label: g.enc.nome });
    await page.getByRole("button", { name: "Adicionar" }).click();
    const membro = page.getByRole("listitem").filter({ hasText: g.enc.nome });
    await expect(membro).toBeVisible();
    await membro.getByRole("button", { name: "remover" }).click();
    await expect(membro).toHaveCount(0);
  });

  test("assunto de contato novo aparece para o cliente", async ({ page }) => {
    await secao(page, "Assuntos de contato");
    await page.getByRole("button", { name: "Novo assunto" }).click();
    await page.getByLabel("Nome", { exact: true }).fill("Boleto do mês");
    await page.locator("form").getByRole("button", { name: /Salvar|Criar/ }).click();
    const assuntos = async () => (await ok(api("GET", "/contatos/assuntos", g.cli.token))).dados.map((a) => a.nome);
    await expect.poll(assuntos).toContain("Boleto do mês");
    await page.getByRole("button", { name: "Desativar Boleto do mês" }).click();
    await expect.poll(assuntos).not.toContain("Boleto do mês");
  });

  test("política ligada na tela muda a tela do cliente", async ({ page }) => {
    const t = await ok(api("POST", "/tickets", g.cli.token, { assunto: "Posso encerrar?", descricao: "Chamado do teste." }), 201);
    await secao(page, "Políticas de chamados");
    const abas = page.locator(".admin-conteudo").getByRole("tab");
    const chave = page.getByRole("switch", { name: /encerrar o próprio chamado|cliente.*encerrar/i });
    for (let i = 0; i < await abas.count() && !(await chave.count()); i++) await abas.nth(i).click();
    await chave.first().check({ force: true });
    await page.getByRole("button", { name: "Salvar modificações" }).click();
    await expect(page.getByRole("button", { name: "Salvar modificações" })).toBeDisabled();
    await entrarNaTela(page, g.cli, t.id);
    await page.getByRole("button", { name: "Encerrar chamado" }).click();
    await page.getByRole("button", { name: "Sim, encerrar" }).click();
    await expect(page.getByText("Este chamado está encerrado.")).toBeVisible();
    await ok(api("PUT", "/admin/politicas", g.op.token, { "cliente.pode_encerrar": false }));
  });

  test("conta: CNPJ errado avisa, certo busca a Receita", async ({ page }) => {
    await secao(page, "Conta");
    await page.getByRole("button", { name: "Editar" }).click();
    const campo = page.locator("form").getByLabel(/^CNPJ/);
    await campo.fill("11222333000199");
    await expect(page.getByText(/CNPJ inválido/)).toBeVisible();
    await campo.fill(`778889990001${digitosCnpj("778889990001")}`);
    await expect(page.getByText(/EMPRESA EXEMPLO 77888999/).first()).toBeVisible();
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByText("Alterações salvas.")).toBeVisible();
  });

  test("a auditoria mostra o que mudou nos chamados", async ({ page }) => {
    const t = await ok(api("POST", "/tickets", g.cli.token, { assunto: "Para a auditoria", descricao: "Chamado do teste." }), 201);
    await ok(api("POST", `/tickets/${t.id}/assumir`, g.enc.token));
    await secao(page, "Auditoria e acessos");
    await expect(page.locator(".admin-conteudo tbody tr").filter({ hasText: g.enc.nome }).first()).toBeVisible();
  });
});

test("FAQ: rascunho só a equipe vê; publicada, o cliente lê e vota", async ({ page }) => {
  await entrarNaTela(page, g.op);
  await menu(page, "FAQ");
  await page.getByRole("button", { name: "Nova pergunta" }).click();
  await page.getByLabel("Pergunta", { exact: true }).fill("Como troco a minha senha de teste?");
  await page.getByLabel("Resposta", { exact: true }).fill("Use Esqueci a senha.");
  const publicada = page.getByRole("checkbox", { name: /^Publicada/ });
  await publicada.uncheck();
  await page.locator("form").getByRole("button", { name: "Salvar" }).click();
  const doCliente = async () => (await ok(api("GET", "/artigos", g.cli.token))).dados.map((a) => a.titulo);
  await expect(page.getByRole("row").filter({ hasText: "minha senha de teste" })).toBeVisible();
  expect(await doCliente()).not.toContain("Como troco a minha senha de teste?");
  await page.getByRole("row").filter({ hasText: "minha senha de teste" }).getByRole("button", { name: "editar" }).click();
  await publicada.check();
  await page.locator("form").getByRole("button", { name: "Salvar" }).click();
  await expect.poll(doCliente).toContain("Como troco a minha senha de teste?");
  await entrarNaTela(page, g.cli);
  await menu(page, "FAQ");
  await page.locator("summary").filter({ hasText: "Outras perguntas" }).click();
  await page.getByText("Como troco a minha senha de teste?").click();
  await expect(page.getByText("Use Esqueci a senha.")).toBeVisible();
  await page.getByRole("button", { name: "Sim", exact: true }).first().click();
  await expect(page.getByText("Que bom! Obrigado pelo retorno.")).toBeVisible();
});

test("relatórios: todos abrem e a exportação baixa o arquivo", async ({ page }) => {
  test.setTimeout(90_000);
  await entrarNaTela(page, g.op);
  const abas = 3;
  for (let a = 0; a < abas; a++) {
    await menu(page, "Relatórios");
    await page.getByRole("tablist", { name: "Áreas" }).getByRole("tab").nth(a).click();
    const lista = page.getByRole("region", { name: "Relatórios desta área" }).getByRole("button");
    await page.waitForTimeout(300);
    const nomes = await lista.allInnerTexts();
    for (const nome of nomes) {
      await lista.filter({ hasText: nome }).first().click();
      await expect(page.getByRole("heading", { name: nome.trim() }).first(), nome).toBeVisible();
      await expect(page.getByText("Carregando…"), nome).toHaveCount(0);
      await expect(page.locator(".aviso-erro"), nome).toHaveCount(0);
      await menu(page, "Relatórios");
      await page.getByRole("tablist", { name: "Áreas" }).getByRole("tab").nth(a).click();
    }
  }
  await page.getByRole("button", { name: "Exportar dados" }).click();
  const baixado = page.waitForEvent("download");
  await page.getByRole("button", { name: /Baixar|Exportar/ }).last().click();
  expect((await baixado).suggestedFilename()).toMatch(/\.(csv|xlsx|json|zip)$/);
});

test.describe("Documentos", () => {
  const explorador = (page) => page.locator(".docs-explorador");
  test("modelo de pastas, envio pelo cliente, baixar, renomear, lixeira e restaurar", async ({ page }) => {
    await secao(page, "Modelo de pastas");
    await page.getByRole("button", { name: "Nova pasta" }).click();
    await page.locator("form.docs-acao input, .docs-acao input, form input").last().fill("Contratos");
    await page.getByRole("button", { name: /^(Criar|Salvar)/ }).last().click();
    await expect(page.getByText(/Pasta "Contratos" criada/)).toBeVisible();

    await entrarNaTela(page, g.cli);
    await menu(page, "Meus documentos");
    await explorador(page).getByRole("button", { name: /Contratos/ }).first().click();
    await page.locator("input[type=file]").setInputFiles({ name: "contrato.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF") });
    await expect(explorador(page).getByText("contrato.pdf")).toBeVisible();
    await page.locator("input[type=file]").setInputFiles({ name: "virus.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") });
    await expect(page.locator(".aviso-erro")).toBeVisible();
    const [chegou] = await Promise.all([new Promise((r) => page.context().on("page", (aba) => aba.on("download", r)).on("download", r) && page.on("download", r)), explorador(page).getByRole("button", { name: "contrato.pdf" }).first().click()]);
    expect(chegou.suggestedFilename()).toBe("contrato.pdf");

    await entrarNaTela(page, g.op);
    await menu(page, "Clientes");
    await page.getByRole("button", { name: "Ver pastas de Lavanderia Teste" }).click();
    await explorador(page).getByRole("button", { name: /Contratos/ }).first().click();
    await page.getByRole("button", { name: "Renomear contrato.pdf" }).click();
    await page.locator("form input").last().fill("contrato-assinado.pdf");
    await page.locator("form").getByRole("button", { name: /^(Salvar|Renomear)/ }).click();
    await expect(explorador(page).getByText("contrato-assinado.pdf")).toBeVisible();
    page.on("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Mandar contrato-assinado.pdf para a lixeira" }).click();
    await expect(explorador(page).getByText("contrato-assinado.pdf")).toHaveCount(0);
    await page.getByRole("button", { name: /^Voltar para Documentos/ }).click();
    await page.getByRole("button", { name: /Lixeira/ }).click();
    await page.getByRole("button", { name: "Restaurar" }).click();
    await page.getByRole("button", { name: "Voltar para as pastas" }).click();
    await explorador(page).getByRole("button", { name: /Contratos/ }).first().click();
    await expect(explorador(page).getByText("contrato-assinado.pdf")).toBeVisible();
  });
});
