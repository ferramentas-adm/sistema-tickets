// Todo acontecimento de um chamado: quem recebe e-mail, com que texto, e quem não pode receber.
// O que uma pessoa faz é feito na tela; o que o tempo faz (prazo, lembrete, encerramento) é adiantado no banco.
// Regras: docs/arquitetura.md (E-mails) e tickets.enfileirar_email / tickets.montar_email.
import {
  api, chegaEmail, conferirQuem, conferirVisual, CONTA_ID, DOMINIO_ENTRADA, emailsDe, entrarNaTela, entregar, expect, falharEnvios, haDias, lerCaixa,
  mexerNoTempo, ok, pessoa, rodarRelogio, sino, soEstaEquipe, sql, test, TOKEN_CONTA,
} from "./apoio.mjs";

const g = {};
let empresa, contador = 0;
const politica = (x) => ok(api("PUT", "/admin/politicas", g.op.token, x));
const TODAS_LIGADAS = {
  "email.notificar_criacao": true, "email.notificar_resposta": true, "email.notificar_status": true, "email.notificar_resolvido": true,
  "atendente.email_ao_ser_atribuido": true, "cliente.ver_prazo": true, "cliente.pode_encerrar": false,
};

/** Chamado pronto para o teste. `ate`: novo, em_atendimento, aguardando_cliente ou resolvido. */
async function chamado(ate = "novo", { quem = g.cli, ...extra } = {}) {
  const assunto = `Relatório não abre ${++contador}`;
  const t = await ok(api("POST", "/tickets", quem.token, { assunto, descricao: "Desde hoje cedo a tela fica branca.", ...extra }), 201);
  if (ate !== "novo")
    await ok(api("POST", `/tickets/${t.id}/assumir`, g.enc.token));
  if (ate === "aguardando_cliente")
    await ok(api("POST", `/tickets/${t.id}/mensagens`, g.enc.token, { corpo: "Qual é o navegador?", aguardar_cliente: true }), 201);
  if (ate === "resolvido")
    await ok(api("POST", `/tickets/${t.id}/resolver`, g.enc.token, { mensagem: "Pronto." }));
  return { id: t.id, numero: t.numero, assunto };
}
const doTime = (extra) => chamado("novo", { quem: g.op, empresa_cliente_id: empresa, ...extra });
/** Escreve na caixa de trâmite da tela e envia. */
async function escrever(page, texto, { nota, aguardar } = {}) {
  await page.getByRole("button", { name: /^Escrever/ }).click();
  if (nota)
    await page.getByRole("radio", { name: "Nota interna" }).click();
  await page.locator(".escrever-campo textarea").fill(texto);
  if (aguardar)
    await page.getByLabel("Aguardar resposta do cliente").check();
  await page.getByRole("button", { name: nota ? "Salvar nota" : "Enviar", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Escrever/ })).toBeVisible();
}

test.beforeAll(async () => {
  await ok(api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: [{ id_externo: "ch-emp-a", nome: "Padaria Teste" }, { id_externo: "ch-emp-b", nome: "Mercado Teste" }] }));
  g.op = await pessoa("ch-operador", "operador");
  g.enc = await pessoa("ch-encarregado", "atendente");
  g.enc2 = await pessoa("ch-encarregado2", "atendente");
  await soEstaEquipe("ch-");
  g.cli = await pessoa("ch-cliente", "cliente", "ch-emp-a");
  g.colega = await pessoa("ch-colega", "cliente", "ch-emp-a");
  g.fora = await pessoa("ch-outra-empresa", "cliente", "ch-emp-b");
  empresa = (await ok(api("GET", "/me", g.cli.token))).empresa_cliente.id;
});
test.beforeEach(async () => {
  await falharEnvios(0);
  await politica(TODAS_LIGADAS);
});

// ================================================================ o caminho do chamado, pelas telas

test.describe("Pelas telas", () => {
  test("cliente abre o chamado: confirmação para ele e aviso para a equipe", async ({ page }, info) => {
    await entrarNaTela(page, g.cli);
    const emails = await emailsDe(async () => {
      await page.getByRole("button", { name: "Abrir chamado" }).first().click();
      await page.getByRole("radio", { name: "Dúvida de uso da plataforma" }).click();
      await page.getByRole("button", { name: "Continuar" }).click();
      await page.getByLabel("Assunto do chamado").fill("Aberto pela tela");
      await page.getByLabel("Descreva o que está acontecendo").fill("A tela do relatório fica branca desde cedo. ".repeat(6));
      await page.getByRole("button", { name: "Continuar" }).click();
      await page.locator("input[type=file]").setInputFiles({ name: "print.png", mimeType: "image/png",
        buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
      await page.getByRole("button", { name: "Enviar chamado" }).click();
      await expect(page.getByRole("heading", { name: "Chamado aberto" })).toBeVisible();
    });
    const [t] = await sql`select id, numero, assunto from tickets.tickets where assunto = 'Aberto pela tela' order by criado_em desc limit 1`;
    const titulo = `Chamado #${t.numero} aberto`;
    conferirQuem(emails, [[g.cli, titulo], [g.op, titulo], [g.enc, titulo], [g.enc2, titulo]]);
    await conferirVisual(page, info, emails.find((e) => e.para === g.cli.email), { titulo, chamado: t, contem: [`Recebemos o seu chamado #${t.numero}.`, "Previsão de retorno até"] });
    await conferirVisual(page, info, emails.find((e) => e.para === g.enc.email), { titulo, chamado: t, contem: [`Novo chamado #${t.numero} na fila. Prazo:`] });
  });

  test("equipe abre o chamado pela ficha da empresa: todos os clientes dela são avisados", async ({ page }, info) => {
    await entrarNaTela(page, g.op);
    const emails = await emailsDe(async () => {
      await page.getByRole("navigation").getByRole("button", { name: "Clientes" }).first().click();
      await page.getByText("Padaria Teste").first().click();
      await page.getByRole("tab", { name: "Contato e suporte" }).click();
      await page.getByRole("button", { name: "Abrir chamado" }).click();
      await page.getByRole("radio", { name: "Outros" }).click();
      await page.getByRole("button", { name: "Continuar" }).click();
      await page.getByLabel("Assunto do chamado").fill("Aberto pela equipe");
      await page.getByLabel("Descreva o que está acontecendo").fill("O cliente ligou e pediu ajuda com o relatório. ".repeat(6));
      await page.getByRole("button", { name: "Continuar" }).click();
      await page.getByRole("button", { name: "Enviar chamado" }).click();
      await expect(page.getByRole("heading", { name: "Chamado aberto" })).toBeVisible();
    });
    const [t] = await sql`select id, numero, assunto from tickets.tickets where assunto = 'Aberto pela equipe' order by criado_em desc limit 1`;
    const titulo = `Chamado #${t.numero} aberto`;
    conferirQuem(emails, [[g.cli, titulo], [g.colega, titulo], [g.enc, titulo], [g.enc2, titulo]]);
    await conferirVisual(page, info, emails.find((e) => e.para === g.colega.email), { titulo, chamado: t, contem: [`O nosso time abriu o chamado #${t.numero} para a sua empresa.`] });
  });

  test("Operador escolhe o responsável: só ele recebe", async ({ page }, info) => {
    const t = await chamado();
    await entrarNaTela(page, g.op, t.id);
    const emails = await emailsDe(async () => {
      await page.getByRole("button", { name: "Escolher responsável" }).click();
      await page.getByLabel("Novo responsável").selectOption({ label: g.enc.nome });
      await page.getByRole("button", { name: "Definir responsável" }).click();
      await expect(page.getByRole("button", { name: "Passar para outra pessoa" })).toBeVisible();
    });
    const titulo = `Chamado #${t.numero} com você`;
    conferirQuem(emails, [[g.enc, titulo]]);
    await conferirVisual(page, info, emails[0], { titulo, chamado: t, contem: ["Você é a pessoa responsável por este chamado. Prazo:"] });
  });

  test("Encarregado assume: ninguém recebe", async ({ page }) => {
    const t = await chamado();
    await entrarNaTela(page, g.enc, t.id);
    conferirQuem(await emailsDe(async () => {
      await page.getByRole("button", { name: "Assumir" }).click();
      await expect(page.getByRole("button", { name: "Resolver" })).toBeVisible();
    }), []);
  });

  test("resposta ao cliente: só quem abriu recebe, sem o texto da resposta", async ({ page }, info) => {
    const t = await chamado("em_atendimento");
    await entrarNaTela(page, g.enc, t.id);
    const emails = await emailsDe(() => escrever(page, "Limpe o cache do navegador."));
    const titulo = `Nova resposta no chamado #${t.numero}`;
    conferirQuem(emails, [[g.cli, titulo]]);
    await conferirVisual(page, info, emails[0], { titulo, chamado: t, contem: ["O nosso time respondeu ao seu chamado."], naoContem: ["Limpe o cache"] });
  });

  test("nota interna: ninguém recebe e o texto não vaza no e-mail seguinte", async ({ page }) => {
    const t = await chamado("em_atendimento");
    await entrarNaTela(page, g.enc, t.id);
    conferirQuem(await emailsDe(() => escrever(page, "SEGREDO da equipe", { nota: true })), []);
    const [e] = await emailsDe(() => escrever(page, "Oi!"));
    expect(e.texto + e.html).not.toContain("SEGREDO");
  });

  test("resposta que pede retorno: o cliente recebe a resposta e o pedido", async ({ page }, info) => {
    const t = await chamado("em_atendimento");
    await entrarNaTela(page, g.enc, t.id);
    const emails = await emailsDe(() => escrever(page, "Qual é o navegador?", { aguardar: true }));
    const titulo = `Chamado #${t.numero} aguardando a sua resposta`;
    conferirQuem(emails, [[g.cli, `Nova resposta no chamado #${t.numero}`], [g.cli, titulo]]);
    await conferirVisual(page, info, emails.find((e) => e.titulo === titulo), { titulo, chamado: t, contem: ["Precisamos de uma informação sua para continuar."] });
  });

  test("cliente responde: ninguém recebe e-mail, a equipe vê no sino", async ({ page }) => {
    const t = await chamado("aguardando_cliente");
    await entrarNaTela(page, g.cli, t.id);
    conferirQuem(await emailsDe(() => escrever(page, "Uso o Edge.")), []);
    expect(await sino(g.enc, t.id)).toContain("mensagem_cliente");
  });

  test("escalar: ninguém recebe e-mail, a equipe vê no sino", async ({ page }) => {
    const t = await chamado("em_atendimento");
    await entrarNaTela(page, g.enc, t.id);
    conferirQuem(await emailsDe(async () => {
      await page.getByRole("button", { name: "Escalar" }).click();
      await page.getByLabel("Motivo (vira nota interna)").fill("Precisa do nível seguinte.");
      await page.locator("form.painel-acao").getByRole("button", { name: "Escalar" }).click();
      await expect(page.getByRole("button", { name: "Assumir" })).toBeVisible();
    }), []);
    expect(await sino(g.enc2, t.id)).toContain("escalado");
  });

  test("resolver: o cliente recebe a solução para confirmar", async ({ page }, info) => {
    const t = await chamado("em_atendimento");
    await entrarNaTela(page, g.enc, t.id);
    const emails = await emailsDe(async () => {
      await page.getByRole("button", { name: "Resolver" }).click();
      await page.getByLabel("Mensagem de solução para o cliente").fill("Reiniciamos o relatório.");
      await page.getByRole("button", { name: "Marcar como resolvido" }).click();
      await expect(page.getByRole("button", { name: "Marcar como resolvido" })).toBeHidden();
    });
    const titulo = `Chamado #${t.numero} resolvido`;
    conferirQuem(emails, [[g.cli, titulo]]);
    await conferirVisual(page, info, emails[0], { titulo, chamado: t, contem: ["Acesse para confirmar.", "Sem confirmação em 7 dias"] });
  });

  test("cliente confirma a solução: ninguém recebe e-mail, o responsável vê no sino", async ({ page }) => {
    const t = await chamado("resolvido");
    await entrarNaTela(page, g.cli, t.id);
    conferirQuem(await emailsDe(async () => {
      await page.getByRole("button", { name: "Sim, confirmar solução" }).click();
      await expect(page.getByText("Este chamado está encerrado.")).toBeVisible();
    }), []);
    expect(await sino(g.enc, t.id)).toContain("confirmado");
  });

  test("Operador encerra: o cliente recebe, sem o motivo interno", async ({ page }, info) => {
    const t = await chamado("em_atendimento");
    await entrarNaTela(page, g.op, t.id);
    const emails = await emailsDe(async () => {
      await page.getByRole("button", { name: "Encerrar" }).click();
      await page.getByLabel(/Motivo do encerramento/).fill("Pedido duplicado do cliente");
      await page.getByRole("button", { name: "Encerrar chamado" }).click();
      await expect(page.getByRole("button", { name: /^Escrever/ })).toBeHidden();
    });
    const titulo = `Chamado #${t.numero} encerrado`;
    conferirQuem(emails, [[g.cli, titulo]]);
    await conferirVisual(page, info, emails[0], { titulo, chamado: t, contem: ["O nosso time encerrou este chamado."], naoContem: ["Pedido duplicado"] });
  });

  test("cliente encerra o próprio chamado: ninguém recebe e-mail, o responsável vê no sino", async ({ page }) => {
    await politica({ "cliente.pode_encerrar": true });
    const t = await chamado("em_atendimento");
    await entrarNaTela(page, g.cli, t.id);
    conferirQuem(await emailsDe(async () => {
      await page.getByRole("button", { name: "Encerrar chamado" }).click();
      await page.getByRole("button", { name: "Sim, encerrar" }).click();
      await expect(page.getByText("Este chamado está encerrado.")).toBeVisible();
    }), []);
    expect(await sino(g.enc, t.id)).toContain("encerrado_pelo_cliente");
  });
});

// ================================================================ sem botão na tela: só pela API

test.describe("Pela API", () => {
  test("prorrogar o prazo: o cliente recebe a data nova e o motivo", async ({ page }, info) => {
    const t = await chamado("em_atendimento");
    const emails = await emailsDe(() => ok(api("POST", `/tickets/${t.id}/prorrogar`, g.enc.token, { vence_em: new Date(Date.now() + 40 * 86_400_000).toISOString(), justificativa: "O fornecedor pediu mais tempo." })));
    const titulo = `Prazo do chamado #${t.numero} alterado`;
    conferirQuem(emails, [[g.cli, titulo]]);
    await conferirVisual(page, info, emails[0], { titulo, chamado: t, contem: ["Prazo de entrega alterado para", "Motivo: O fornecedor pediu mais tempo."] });
  });

  test("mudar a prioridade: ninguém recebe", async () => {
    const t = await chamado("em_atendimento");
    conferirQuem(await emailsDe(() => ok(api("PATCH", `/tickets/${t.id}`, g.op.token, { prioridade: "urgente" }))), []);
  });

  test("devolver o chamado para a fila: ninguém recebe", async () => {
    const t = await chamado("em_atendimento");
    conferirQuem(await emailsDe(() => ok(api("PATCH", `/tickets/${t.id}`, g.op.token, { responsavel_id: null }))), []);
  });
});

// ================================================================ o que o tempo faz

test.describe("Pelo relógio", () => {
  test("prazo perto de vencer: responsável e Operador recebem, uma vez só", async ({ page }, info) => {
    const t = await chamado("em_atendimento");
    await mexerNoTempo(t.id, { sla_alerta_em: haDias(0.01) });
    const emails = await emailsDe(rodarRelogio);
    const titulo = `Chamado #${t.numero} perto de vencer o prazo`;
    conferirQuem(emails, [[g.enc, titulo], [g.op, titulo]]);
    await conferirVisual(page, info, emails[0], { titulo, chamado: t, contem: [`O prazo do chamado #${t.numero} vence em`] });
    conferirQuem(await emailsDe(rodarRelogio), []);
  });

  test("prazo vencido: responsável e Operador recebem, uma vez só", async ({ page }, info) => {
    const t = await chamado("em_atendimento");
    await mexerNoTempo(t.id, { sla_alerta_enviado: true, sla_vence_em: haDias(0.01) });
    const emails = await emailsDe(rodarRelogio);
    const titulo = `Chamado #${t.numero} com prazo vencido`;
    conferirQuem(emails, [[g.enc, titulo], [g.op, titulo]]);
    await conferirVisual(page, info, emails[0], { titulo, chamado: t, contem: [`O prazo do chamado #${t.numero} venceu em`] });
    conferirQuem(await emailsDe(rodarRelogio), []);
  });

  test("prazo vencido sem responsável: só o Operador recebe", async () => {
    const t = await chamado();
    await mexerNoTempo(t.id, { sla_alerta_enviado: true, sla_vence_em: haDias(0.01) });
    conferirQuem(await emailsDe(rodarRelogio), [[g.op, `Chamado #${t.numero} com prazo vencido`]]);
  });

  test("aguardando o cliente, o prazo parado não gera alerta", async () => {
    const t = await chamado("aguardando_cliente");
    await mexerNoTempo(t.id, { sla_alerta_em: haDias(0.01), sla_vence_em: haDias(0.01) });
    conferirQuem(await emailsDe(rodarRelogio), []);
  });

  test("cliente não responde: lembrete e, depois, encerramento", async ({ page }, info) => {
    const t = await chamado("aguardando_cliente");
    await mexerNoTempo(t.id, { sla_pausado_em: haDias(6) });
    const lembrete = await emailsDe(rodarRelogio);
    const titulo = `Lembrete: chamado #${t.numero} aguardando a sua resposta`;
    conferirQuem(lembrete, [[g.cli, titulo]]);
    await conferirVisual(page, info, lembrete[0], { titulo, chamado: t, contem: ["Sem resposta em 5 dias úteis"] });
    conferirQuem(await emailsDe(rodarRelogio), []);

    await mexerNoTempo(t.id, { sla_pausado_em: haDias(20) });
    const fim = await emailsDe(rodarRelogio);
    conferirQuem(fim, [[g.cli, `Chamado #${t.numero} encerrado`]]);
    await conferirVisual(page, info, fim[0], { titulo: `Chamado #${t.numero} encerrado`, chamado: t, contem: ["O chamado foi encerrado automaticamente."] });
  });

  test("solução sem confirmação: encerra sozinho e avisa o cliente", async () => {
    const t = await chamado("resolvido");
    await mexerNoTempo(t.id, { resolvido_em: haDias(8) });
    conferirQuem(await emailsDe(rodarRelogio), [[g.cli, `Chamado #${t.numero} encerrado`]]);
  });

  test("chamado aberto pela equipe: o lembrete e o encerramento vão para os clientes da empresa", async () => {
    const t = await doTime();
    await ok(api("POST", `/tickets/${t.id}/assumir`, g.enc.token));
    await ok(api("POST", `/tickets/${t.id}/mensagens`, g.enc.token, { corpo: "Qual é o navegador?", aguardar_cliente: true }), 201);
    await mexerNoTempo(t.id, { sla_pausado_em: haDias(6) });
    const lembrete = `Lembrete: chamado #${t.numero} aguardando a sua resposta`;
    conferirQuem(await emailsDe(rodarRelogio), [[g.cli, lembrete], [g.colega, lembrete]]);
    await mexerNoTempo(t.id, { sla_pausado_em: haDias(20) });
    const fim = `Chamado #${t.numero} encerrado`;
    conferirQuem(await emailsDe(rodarRelogio), [[g.cli, fim], [g.colega, fim]]);
  });
});

// ================================================================ chaves de Configurações

test.describe("Com a chave desligada", () => {
  test("ao abrir pela equipe: o cliente não recebe, mas quem abre o próprio chamado recebe sempre", async () => {
    await politica({ "email.notificar_criacao": false });
    const daEquipe = await emailsDe(() => doTime());
    expect(daEquipe.filter((e) => [g.cli.email, g.colega.email].includes(e.para))).toEqual([]);
    const proprio = await emailsDe(() => chamado());
    expect(proprio.filter((e) => e.para === g.cli.email)).toHaveLength(1);
  });

  test("ao responder: o cliente não recebe e-mail, mas vê no sino", async () => {
    await politica({ "email.notificar_resposta": false });
    const t = await chamado("em_atendimento");
    conferirQuem(await emailsDe(() => ok(api("POST", `/tickets/${t.id}/mensagens`, g.enc.token, { corpo: "Oi" }), 201)), []);
    expect(await sino(g.cli, t.id)).toContain("mensagem_publica");
  });

  test("ao resolver: o cliente não recebe e-mail, mas vê no sino", async () => {
    await politica({ "email.notificar_resolvido": false });
    const t = await chamado("em_atendimento");
    conferirQuem(await emailsDe(() => ok(api("POST", `/tickets/${t.id}/resolver`, g.enc.token, { mensagem: "Pronto." }))), []);
    expect(await sino(g.cli, t.id)).toContain("resolvido");
  });

  test("ao mudar o status: pedido de resposta, lembrete, prazo alterado e encerramentos não saem", async () => {
    await politica({ "email.notificar_status": false, "email.notificar_resposta": false });
    const t = await chamado("em_atendimento"), r = await chamado("resolvido"), f = await chamado("em_atendimento");
    conferirQuem(await emailsDe(async () => {
      await ok(api("POST", `/tickets/${t.id}/prorrogar`, g.enc.token, { vence_em: new Date(Date.now() + 40 * 86_400_000).toISOString(), justificativa: "O fornecedor pediu mais tempo." }));
      await ok(api("POST", `/tickets/${t.id}/mensagens`, g.enc.token, { corpo: "Qual navegador?", aguardar_cliente: true }), 201);
      await mexerNoTempo(t.id, { sla_pausado_em: haDias(6) });
      await rodarRelogio();
      await mexerNoTempo(t.id, { sla_pausado_em: haDias(20) });
      await mexerNoTempo(r.id, { resolvido_em: haDias(8) });
      await rodarRelogio();
      await ok(api("PATCH", `/tickets/${f.id}`, g.op.token, { status: "fechado", motivo: "Duplicado" }));
    }), []);
    expect((await sino(g.cli, t.id)).sort()).toEqual(["aguardando_cliente", "chamado_aberto", "fechado_automaticamente", "lembrete_resposta", "mensagem_publica", "prazo_prorrogado"]);
  });

  test("ao virar responsável: a pessoa não recebe e-mail, mas vê no sino", async () => {
    await politica({ "atendente.email_ao_ser_atribuido": false });
    const t = await chamado();
    conferirQuem(await emailsDe(() => ok(api("PATCH", `/tickets/${t.id}`, g.op.token, { responsavel_id: g.enc.id }))), []);
    expect(await sino(g.enc, t.id)).toContain("atribuido");
  });

  test("previsão escondida: a data não aparece para o cliente e o prazo alterado não o avisa", async () => {
    await politica({ "cliente.ver_prazo": false });
    let t;
    const emails = await emailsDe(async () => { t = await chamado("em_atendimento"); });
    expect(emails.find((e) => e.para === g.cli.email).texto).not.toMatch(/Previsão|\d{2}\/\d{2}\/\d{4}/);
    conferirQuem(await emailsDe(() => ok(api("POST", `/tickets/${t.id}/prorrogar`, g.enc.token, { vence_em: new Date(Date.now() + 40 * 86_400_000).toISOString(), justificativa: "O fornecedor pediu mais tempo." }))), []);
  });
});

// ================================================================ chamado aberto e respondido por e-mail

test.describe("Por e-mail", () => {
  const ABERTURA = `suporte@${DOMINIO_ENTRADA}`;
  test.beforeAll(async () => {
    await sql`insert into tickets.enderecos_abertura (conta_id, endereco, categoria_id)
      select ${CONTA_ID}, ${ABERTURA}, id from tickets.categorias where conta_id = ${CONTA_ID} and nome = 'Outros' on conflict do nothing`;
  });
  async function abrirPorEmail() {
    const subject = `Boleto errado ${++contador}`;
    const r = await chegaEmail(g.cli.email, ABERTURA, { subject });
    expect(r.status).toBe("processado");
    const [t] = await sql`select id, numero, assunto from tickets.tickets where assunto = ${subject}`;
    return t;
  }

  test("abrir: confirmação com o número no assunto e endereço para responder", async ({ page }, info) => {
    let t;
    const emails = await emailsDe(async () => { t = await abrirPorEmail(); });
    const titulo = `Chamado #${t.numero} aberto`;
    conferirQuem(emails, [[g.cli, titulo], [g.op, titulo], [g.enc, titulo], [g.enc2, titulo]]);
    const e = emails.find((x) => x.para === g.cli.email);
    expect(e.assunto).toBe(`[#${t.numero}] ${t.assunto}`);
    expect(e.responderPara).toMatch(new RegExp(`^chamado\\+[a-z2-7]{26}@${DOMINIO_ENTRADA}$`));
    expect(e.cabecalhos["Auto-Submitted"]).toBe("auto-generated");
    expect(emails.find((x) => x.para === g.enc.email).responderPara).toBeNull();
    await conferirVisual(page, info, e, { titulo, chamado: t, contem: ["Para responder, basta responder a este e-mail."] });
  });

  test("resposta e solução levam o texto e saem mesmo com as chaves desligadas", async ({ page }, info) => {
    const t = await abrirPorEmail();
    await politica({ "email.notificar_resposta": false, "email.notificar_resolvido": false });
    await ok(api("POST", `/tickets/${t.id}/assumir`, g.enc.token));
    await entrarNaTela(page, g.enc, t.id);
    const [resposta, ...outros] = await emailsDe(() => escrever(page, "Segue o boleto corrigido."));
    expect(outros).toEqual([]);
    await conferirVisual(page, info, resposta, { titulo: `Nova resposta no chamado #${t.numero}`, chamado: t, contem: ["Segue o boleto corrigido."] });
    const [solucao] = await emailsDe(() => ok(api("POST", `/tickets/${t.id}/resolver`, g.enc.token, { mensagem: "Boleto trocado no sistema." })));
    await conferirVisual(page, info, solucao, { titulo: `Chamado #${t.numero} resolvido`, chamado: t, contem: ["Boleto trocado no sistema."] });
    expect(solucao.cabecalhos.References).toBeTruthy();
  });

  test("cliente responde o e-mail: entra no chamado e ninguém recebe e-mail", async () => {
    const t = await chamado("em_atendimento");
    const [aviso] = await emailsDe(() => ok(api("POST", `/tickets/${t.id}/mensagens`, g.enc.token, { corpo: "Qual navegador?" }), 201));
    conferirQuem(await emailsDe(async () => expect((await chegaEmail(g.cli.email, aviso.responderPara, { text: "Uso o Edge." })).status).toBe("processado")), []);
    const c = await ok(api("GET", `/tickets/${t.id}`, g.enc.token));
    expect(c.mensagens.some((m) => m.corpo === "Uso o Edge.")).toBe(true);
  });

  test("resposta em chamado encerrado: avisa que não foi registrada, uma vez em 24 horas", async ({ page }, info) => {
    const t = await chamado("em_atendimento");
    const [aviso] = await emailsDe(() => ok(api("POST", `/tickets/${t.id}/mensagens`, g.enc.token, { corpo: "Oi" }), 201));
    await ok(api("PATCH", `/tickets/${t.id}`, g.op.token, { status: "fechado", motivo: "Duplicado" }));
    const emails = await emailsDe(() => chegaEmail(g.cli.email, aviso.responderPara));
    const titulo = `Chamado #${t.numero} encerrado`;
    conferirQuem(emails, [[g.cli, titulo]]);
    await conferirVisual(page, info, emails[0], { titulo, contem: ["a resposta não foi registrada"] });
    conferirQuem(await emailsDe(() => chegaEmail(g.cli.email, aviso.responderPara)), []);
  });

  test("quem não é cliente: recebe o aviso, uma vez em 24 horas, e nada é aberto", async ({ page }, info) => {
    const estranho = { email: "estranho@exemplo.com" };
    const emails = await emailsDe(() => chegaEmail(estranho.email, ABERTURA, { subject: "Quero ajuda" }));
    expect(emails.map((e) => [e.para, e.assunto])).toEqual([[estranho.email, "Não conseguimos abrir seu chamado"]]);
    await conferirVisual(page, info, emails[0], { titulo: "Não conseguimos abrir seu chamado", contem: ["não está cadastrado"] });
    conferirQuem(await emailsDe(() => chegaEmail(estranho.email, ABERTURA, { subject: "Quero ajuda" })), []);
    expect(await sql`select 1 from tickets.tickets where assunto = 'Quero ajuda'`).toHaveLength(0);
  });

  test("resposta automática de férias: nada é aberto nem respondido", async () => {
    conferirQuem(await emailsDe(() => chegaEmail(g.cli.email, ABERTURA, { subject: "Estou de férias", headers: { "Auto-Submitted": "auto-replied" } })), []);
    expect(await sql`select 1 from tickets.tickets where assunto = 'Estou de férias'`).toHaveLength(0);
  });
});

// ================================================================ entrega e segurança

test.describe("Entrega", () => {
  test("provedor fora do ar: tenta de novo e entrega uma vez só", async () => {
    const t = await chamado("em_atendimento");
    await emailsDe(() => {});
    await falharEnvios(1);
    await ok(api("POST", `/tickets/${t.id}/mensagens`, g.enc.token, { corpo: "Oi" }), 201);
    expect(await entregar()).toMatchObject({ enviados: 0, falhas: 1 });
    expect(await entregar(), "espera antes de tentar de novo").toMatchObject({ enviados: 0, falhas: 0 });
    await sql`update tickets.email_envios set proxima_tentativa_em = now() where status = 'pendente'`;
    expect(await entregar()).toMatchObject({ enviados: 1, falhas: 0 });
    await entregar();
    conferirQuem(await lerCaixa(), [[g.cli, `Nova resposta no chamado #${t.numero}`]]);
  });

  test("os e-mails do mesmo chamado ficam na mesma conversa", async () => {
    let t;
    const abertura = (await emailsDe(async () => { t = await chamado("em_atendimento"); })).find((e) => e.para === g.cli.email);
    const [resposta] = await emailsDe(() => ok(api("POST", `/tickets/${t.id}/mensagens`, g.enc.token, { corpo: "Oi" }), 201));
    expect(resposta.assunto).toBe(abertura.assunto);
    expect(resposta.cabecalhos.References).toBe(abertura.cabecalhos["Message-ID"]);
  });

  test("assunto com código HTML aparece como texto, sem virar link nem imagem", async ({ page }) => {
    const assunto = `<img src=x onerror=alert(1)> <b>oi</b> ${++contador}`;
    const e = (await emailsDe(() => ok(api("POST", "/tickets", g.cli.token, { assunto, descricao: "Teste de segurança do e-mail." }), 201))).find((x) => x.para === g.cli.email);
    await page.setContent(e.html);
    await expect(page.locator("body")).toContainText(assunto);
    await expect(page.locator("img")).toHaveCount(0);
  });

  test("cliente desativado não recebe", async () => {
    const t = await chamado("em_atendimento");
    await sql`update tickets.usuarios set ativo = false where id = ${g.cli.id}`;
    try {
      conferirQuem(await emailsDe(() => ok(api("POST", `/tickets/${t.id}/mensagens`, g.enc.token, { corpo: "Oi" }), 201)), []);
    } finally {
      await sql`update tickets.usuarios set ativo = true where id = ${g.cli.id}`;
    }
  });
});

// ================================================================ distribuição e saída da equipe (mexem na fila: por último)

test.describe("Distribuição", () => {
  test("rodízio ligado: só quem recebeu o chamado é avisado, no lugar da fila toda", async () => {
    const [cat] = await sql`select id, fila_padrao_id from tickets.categorias where conta_id = ${CONTA_ID} and nivel_padrao = 'N3' limit 1`;
    await ok(api("POST", `/filas/${cat.fila_padrao_id}/membros`, g.op.token, { usuario_id: g.enc2.id }), 201);
    await ok(api("PUT", "/admin/distribuicao", g.op.token, { modo: "rodizio" }));
    try {
      let t;
      const emails = await emailsDe(async () => { t = await chamado("novo", { categoria_id: cat.id }); });
      conferirQuem(emails, [[g.cli, `Chamado #${t.numero} aberto`], [g.enc2, `Chamado #${t.numero} com você`]]);
      const n1 = await chamado("em_atendimento");
      conferirQuem(await emailsDe(() => ok(api("POST", `/tickets/${n1.id}/escalar`, g.enc.token, { nivel: "N3", motivo: "Precisa do avançado." }))), [[g.enc2, `Chamado #${n1.numero} com você`]]);
    } finally {
      await ok(api("PUT", "/admin/distribuicao", g.op.token, { modo: "desativada" }));
    }
  });

  test("responsável sai da equipe: o chamado volta para a fila e a equipe é avisada", async () => {
    const sai = await pessoa("ch-de-saida", "atendente");
    const t = await chamado();
    await ok(api("POST", `/tickets/${t.id}/assumir`, sai.token));
    const titulo = `Chamado #${t.numero} aberto`;
    conferirQuem(await emailsDe(() => ok(api("POST", `/equipe/${sai.id}/desvincular`, g.op.token))), [[g.op, titulo], [g.enc, titulo], [g.enc2, titulo]]);
  });
});
