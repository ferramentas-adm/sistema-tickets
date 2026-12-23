// Meus documentos, fase 1 (servidor/rotas/documentos.js, docs/designs/meus-documentos.md).
// Precisa do Supabase com Auth, Storage e banco (local, de preferência) e das variáveis de
// tests/api/_plataforma.mjs (TESTE_SUPABASE_URL, TESTE_SERVICE_ROLE_KEY e TESTE_DB_URL); o servidor
// roda com CNPJ_PROVEDOR=falso e TICKETS_PROXY_CONFIAVEL=1. Sem elas, só a recusa do token da conta roda.
//   node --test tests/api/documentos.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";
import { api, sufixo, TOKEN_CONTA } from "./_comum.mjs";
import { apiDeOutroIp, cnpj, comPlataforma, empresaNova, gestorProduto, R, SENHA, tokenDoLink } from "./_plataforma.mjs";

const UUID_QUALQUER = "00000000-0000-4000-8000-000000000001";

function arquivo(texto = "conteudo de teste", nome = "nota.txt") {
  const f = new FormData();
  f.append("arquivo", new Blob([texto], { type: "text/plain" }), nome);
  return f;
}

async function convidarEquipe(dono, prefixo) {
  const email = `${prefixo}-${sufixo}@exemplo.com`;
  const cargo_ids = [(await api("GET", "/cargos", dono)).corpo.dados[0].id];
  const conv = await api("POST", "/equipe/convites", dono, { email, cargo_ids });
  assert.equal(conv.status, 201, JSON.stringify(conv.corpo));
  const a = await apiDeOutroIp("POST", "/auth/convite/aceitar", {
    token: tokenDoLink(conv.corpo.link), criar_conta: true, nome: "Colaborador Docs", senha: SENHA, aceite_termos: true,
  });
  assert.equal(a.status, 200, JSON.stringify(a.corpo));
  const token = a.corpo.sessao.token_sessao;
  return { token, id: (await api("GET", "/me", token)).corpo.usuario.id };
}

async function convidarCliente(dono, empresaId, prefixo) {
  const email = `${prefixo}-${sufixo}@exemplo.com`;
  const cc = await api("POST", "/convites-clientes", dono, { empresa_cliente_id: empresaId, email, nome: "Cliente Docs" });
  assert.equal(cc.status, 201, JSON.stringify(cc.corpo));
  const a = await apiDeOutroIp("POST", "/auth/convite/aceitar", {
    token: tokenDoLink(cc.corpo.link), criar_conta: true, nome: "Cliente Docs", senha: SENHA, aceite_termos: true,
  });
  assert.equal(a.status, 200, JSON.stringify(a.corpo));
  const token = a.corpo.sessao.token_sessao;
  return { token, id: (await api("GET", "/me", token)).corpo.usuario.id };
}

const acharPasta = (pastas, nome) => {
  for (const p of pastas) {
    if (p.nome === nome) return p;
    const f = acharPasta(p.subpastas, nome);
    if (f) return f;
  }
  return null;
};

test("token da conta é recusado nas rotas de documentos", async () => {
  for (const [metodo, caminho] of [
    ["GET", "/meus-documentos"],
    ["GET", "/documentos/modelo"],
    ["GET", `/empresas-clientes/${UUID_QUALQUER}/documentos`],
    ["GET", `/empresas-clientes/${UUID_QUALQUER}/documentos/lixeira`],
    ["GET", `/documentos/${UUID_QUALQUER}/link`],
    ["POST", `/documentos/${UUID_QUALQUER}/lixeira`],
    ["DELETE", `/pastas-documentos/${UUID_QUALQUER}`],
  ]) {
    const r = await api(metodo, caminho, TOKEN_CONTA);
    assert.equal(r.status, 403, `${metodo} ${caminho}: ${JSON.stringify(r.corpo)}`);
  }
});

test("Meus documentos: modelo, envio, isolamento, lixeira, apagar de vez e eventos", { skip: !comPlataforma && "sem Supabase ou sem TESTE_DB_URL" }, async () => {
  const op = await gestorProduto("docs");
  const { conta, dono } = await empresaNova(op.token, cnpj(`7${R}70001`));

  // 1. Empresa antiga (antes do modelo) e o modelo.
  const antiga = await api("POST", "/empresas-clientes/nova", dono, { cnpj: cnpj(`7${R}70002`), nome: `Antiga ${sufixo}`, responsavel_email: "contato@exemplo.com" });
  assert.equal(antiga.status, 201, JSON.stringify(antiga.corpo));
  const contratos = await api("POST", "/documentos/modelo/pastas", dono, { nome: "Contratos" });
  assert.equal(contratos.status, 201, JSON.stringify(contratos.corpo));
  assert.equal(contratos.corpo.pastas_criadas, 1, "materializa na empresa que já existia");
  const assinados = await api("POST", "/documentos/modelo/pastas", dono, { nome: "Assinados", pai_id: contratos.corpo.id });
  assert.equal(assinados.status, 201, JSON.stringify(assinados.corpo));
  assert.equal((await api("POST", "/documentos/modelo/pastas", dono, { nome: "contratos" })).corpo.erro.codigo, "nome_em_uso");
  const nova = await api("POST", "/empresas-clientes/nova", dono, { cnpj: cnpj(`7${R}70003`), nome: `Nova ${sufixo}`, responsavel_email: "contato@exemplo.com" });
  assert.equal(nova.status, 201, JSON.stringify(nova.corpo));
  const modelo = await api("GET", "/documentos/modelo", dono);
  assert.equal(modelo.status, 200, JSON.stringify(modelo.corpo));
  assert.equal(modelo.corpo.empresas_clientes, 2);
  assert.equal(modelo.corpo.pastas[0].nome, "Contratos");
  assert.equal(modelo.corpo.pastas[0].subpastas[0].nome, "Assinados");

  // 2. Equipe e clientes.
  const colab = await convidarEquipe(dono, "doc-colab");
  const cliA = await convidarCliente(dono, antiga.corpo.id, "doc-cli-a");
  const cliB = await convidarCliente(dono, nova.corpo.id, "doc-cli-b");
  assert.equal((await api("GET", "/documentos/modelo", colab.token)).status, 403, "modelo é só do Operador");

  // A empresa nova recebeu a árvore inteira do modelo.
  const arvNova = await api("GET", `/empresas-clientes/${nova.corpo.id}/documentos`, dono);
  assert.equal(arvNova.status, 200, JSON.stringify(arvNova.corpo));
  assert.equal(arvNova.corpo.pastas[0].nome, "Contratos");
  assert.equal(arvNova.corpo.pastas[0].do_modelo, true);
  assert.equal(arvNova.corpo.pastas[0].subpastas[0].nome, "Assinados");

  // 3. Cliente sobe e baixa.
  const meus = await api("GET", "/meus-documentos", cliA.token);
  assert.equal(meus.status, 200, JSON.stringify(meus.corpo));
  assert.equal(meus.corpo.empresa.id, antiga.corpo.id);
  assert.equal(meus.corpo.permissoes.criar_pasta, false);
  const contratosA = acharPasta(meus.corpo.pastas, "Contratos");
  const assinadosA = acharPasta(meus.corpo.pastas, "Assinados");
  const up = await api("POST", `/pastas-documentos/${assinadosA.id}/arquivos`, cliA.token, arquivo("contrato assinado", "contrato.txt"));
  assert.equal(up.status, 201, JSON.stringify(up.corpo));
  const doc = up.corpo.dados[0];
  assert.equal(doc.enviado_por.id, cliA.id);
  const link = await api("GET", `/documentos/${doc.id}/link`, cliA.token);
  assert.equal(link.status, 200, JSON.stringify(link.corpo));
  // O arquivo sai do banco igual ao enviado, só como download, e o link vale só para este documento.
  const baixado = await fetch(link.corpo.url);
  assert.equal(baixado.status, 200);
  assert.match(baixado.headers.get("content-disposition"), /^attachment; filename\*=UTF-8''contrato\.txt$/);
  assert.equal(baixado.headers.get("x-content-type-options"), "nosniff");
  assert.equal(await baixado.text(), "contrato assinado");
  const token = new URL(link.corpo.url).searchParams.get("token");
  assert.equal((await api("GET", `/documentos/${UUID_QUALQUER}/arquivo?token=${token}`)).status, 401, "token de outro documento");
  assert.equal((await api("GET", `/documentos/${doc.id}/arquivo`)).status, 401, "sem token");
  assert.equal((await api("GET", `/documentos/${doc.id}/arquivo?token=${cliA.token}`)).status, 401, "sessão não serve como link");
  assert.equal((await api("GET", "/me", token)).status, 401, "link não serve como sessão");
  const depois = await api("GET", "/meus-documentos", cliA.token);
  const contratosDepois = acharPasta(depois.corpo.pastas, "Contratos");
  assert.equal(contratosDepois.arquivos, 1, "contagem recursiva");
  assert.ok(contratosDepois.ultimo_envio_em);
  assert.equal(acharPasta(depois.corpo.pastas, "Assinados").documentos[0].nome, "contrato.txt");
  assert.equal((await api("GET", `/empresas-clientes/${antiga.corpo.id}/documentos/lixeira`, cliA.token)).status, 403);
  assert.equal((await api("GET", "/meus-documentos", colab.token)).status, 403, "rota só da pessoa da empresa cliente");

  // 4. Cliente de outra empresa: 404 em tudo da empresa antiga.
  assert.equal((await api("POST", `/pastas-documentos/${assinadosA.id}/arquivos`, cliB.token, arquivo())).status, 404);
  assert.equal((await api("GET", `/documentos/${doc.id}/link`, cliB.token)).status, 404);
  assert.equal((await api("PATCH", `/documentos/${doc.id}`, cliB.token, { nome: "x.txt" })).status, 404);
  assert.equal((await api("POST", `/documentos/${doc.id}/lixeira`, cliB.token)).status, 404);
  assert.equal((await api("GET", `/empresas-clientes/${antiga.corpo.id}/documentos`, cliB.token)).status, 404);
  const arvB = await api("GET", "/meus-documentos", cliB.token);
  assert.equal(acharPasta(arvB.corpo.pastas, "Contratos").arquivos, 0);
  // Mover documento para pasta de outra empresa: 404.
  const assinadosB = acharPasta(arvB.corpo.pastas, "Assinados");
  assert.equal((await api("PATCH", `/documentos/${doc.id}`, cliA.token, { pasta_id: assinadosB.id })).status, 404);

  // 5. Pasta do modelo não é editada na empresa.
  const renomearModelo = await api("PATCH", `/pastas-documentos/${contratosA.id}`, dono, { nome: "Outro" });
  assert.equal(renomearModelo.status, 409, JSON.stringify(renomearModelo.corpo));
  assert.equal(renomearModelo.corpo.erro.codigo, "pasta_do_modelo");
  assert.equal((await api("POST", `/pastas-documentos/${contratosA.id}/lixeira`, dono)).corpo.erro.codigo, "pasta_do_modelo");

  // 6. Com a chave documentos.ver, o Colaborador vê (inclusive a lixeira) e não sobe; sem ela, recebe 403.
  const papelColab = (await api("GET", "/admin/papeis", dono)).corpo.dados.find((p) => p.nome === "Atendente");
  const permissoes = (lista) => api("PUT", `/admin/papeis/${papelColab.id}`, dono, { permissoes: lista });
  assert.equal((await permissoes([...papelColab.permissoes, "documentos.ver"])).status, 200);
  assert.equal((await api("GET", `/empresas-clientes/${antiga.corpo.id}/documentos`, colab.token)).status, 200);
  assert.equal((await api("GET", `/empresas-clientes/${antiga.corpo.id}/documentos/lixeira`, colab.token)).status, 200);
  assert.equal((await api("POST", `/pastas-documentos/${assinadosA.id}/arquivos`, colab.token, arquivo())).status, 403);
  assert.equal((await permissoes(papelColab.permissoes)).status, 200);
  assert.equal((await api("GET", `/empresas-clientes/${antiga.corpo.id}/documentos`, colab.token)).status, 403);
  assert.equal((await api("POST", `/pastas-documentos/${assinadosA.id}/arquivos`, colab.token, arquivo())).status, 403);

  // 7. Colaborador responsável: só quem gerencia documentos (ou o Dono) define; precisa ser equipe ativa.
  const comCliente = await api("PATCH", `/empresas-clientes/${antiga.corpo.id}`, dono, { colaborador_responsavel_id: cliA.id });
  assert.equal(comCliente.status, 400, JSON.stringify(comCliente.corpo));
  assert.equal(comCliente.corpo.erro.campo, "colaborador_responsavel_id");
  const definiu = await api("PATCH", `/empresas-clientes/${antiga.corpo.id}`, dono, { colaborador_responsavel_id: colab.id });
  assert.equal(definiu.status, 200, JSON.stringify(definiu.corpo));
  assert.equal(definiu.corpo.colaborador_responsavel_id, colab.id);
  const ficha = await api("GET", `/empresas-clientes/${antiga.corpo.id}`, dono);
  assert.equal(ficha.corpo.colaborador_responsavel_id, colab.id);
  assert.equal(ficha.corpo.colaborador_responsavel_nome, "Colaborador Docs");
  const upColab = await api("POST", `/pastas-documentos/${assinadosA.id}/arquivos`, colab.token, arquivo("do responsável", "resp.txt"));
  assert.equal(upColab.status, 201, JSON.stringify(upColab.corpo));
  assert.equal((await api("GET", `/empresas-clientes/${nova.corpo.id}/documentos`, colab.token)).status, 403, "só na empresa dele");

  // 8. Pasta extra, ciclo e lixeira em cascata.
  const extra = await api("POST", `/empresas-clientes/${antiga.corpo.id}/pastas`, colab.token, { nome: "Extras", pai_id: contratosA.id });
  assert.equal(extra.status, 201, JSON.stringify(extra.corpo));
  assert.equal((await api("POST", `/empresas-clientes/${antiga.corpo.id}/pastas`, colab.token, { nome: "EXTRAS", pai_id: contratosA.id })).corpo.erro.codigo, "nome_em_uso");
  assert.equal((await api("POST", `/empresas-clientes/${antiga.corpo.id}/pastas`, cliA.token, { nome: "Minha" })).status, 403);
  const sub = await api("POST", `/empresas-clientes/${antiga.corpo.id}/pastas`, dono, { nome: "Sub", pai_id: extra.corpo.id });
  assert.equal(sub.status, 201, JSON.stringify(sub.corpo));
  const ciclo = await api("PATCH", `/pastas-documentos/${extra.corpo.id}`, dono, { pai_id: sub.corpo.id });
  assert.equal(ciclo.corpo.erro?.codigo, "movimento_invalido", JSON.stringify(ciclo.corpo));
  const doc2 = (await api("POST", `/pastas-documentos/${sub.corpo.id}/arquivos`, cliA.token, arquivo("na sub", "sub.txt"))).corpo.dados[0];
  const lix = await api("POST", `/pastas-documentos/${extra.corpo.id}/lixeira`, colab.token);
  assert.equal(lix.status, 200, JSON.stringify(lix.corpo));
  assert.deepEqual([lix.corpo.pastas, lix.corpo.documentos], [2, 1]);
  assert.equal(acharPasta((await api("GET", "/meus-documentos", cliA.token)).corpo.pastas, "Extras"), null);
  assert.equal((await api("POST", `/pastas-documentos/${sub.corpo.id}/arquivos`, cliA.token, arquivo())).status, 404, "pasta na lixeira");
  assert.equal((await api("POST", `/pastas-documentos/${extra.corpo.id}/arquivos`, dono, arquivo())).status, 404, "pasta na lixeira");
  const lixeira = await api("GET", `/empresas-clientes/${antiga.corpo.id}/documentos/lixeira`, dono);
  assert.equal(lixeira.status, 200, JSON.stringify(lixeira.corpo));
  assert.deepEqual(lixeira.corpo.pastas.map((p) => p.nome).sort(), ["Extras", "Sub"]);
  assert.equal(lixeira.corpo.documentos[0].id, doc2.id);
  assert.equal((await api("POST", `/pastas-documentos/${extra.corpo.id}/restaurar`, cliA.token)).status, 404);
  const rest = await api("POST", `/pastas-documentos/${extra.corpo.id}/restaurar`, colab.token);
  assert.equal(rest.status, 200, JSON.stringify(rest.corpo));
  assert.deepEqual([rest.corpo.pastas, rest.corpo.documentos], [2, 1]);
  assert.equal(acharPasta((await api("GET", "/meus-documentos", cliA.token)).corpo.pastas, "Sub").arquivos, 1);

  // Restaurar com o nome ocupado: 409 nome_em_uso.
  assert.equal((await api("POST", `/pastas-documentos/${extra.corpo.id}/lixeira`, dono)).status, 200);
  const ocupa = await api("POST", `/empresas-clientes/${antiga.corpo.id}/pastas`, dono, { nome: "Extras", pai_id: contratosA.id });
  assert.equal(ocupa.status, 201);
  const colide = await api("POST", `/pastas-documentos/${extra.corpo.id}/restaurar`, dono);
  assert.equal(colide.corpo.erro?.codigo, "nome_em_uso", JSON.stringify(colide.corpo));
  assert.equal((await api("PATCH", `/pastas-documentos/${ocupa.corpo.id}`, dono, { nome: "Extras novas" })).status, 200);

  // 9. Documento: cliente manda para a lixeira; só a equipe restaura; cadeia de pastas volta junto.
  assert.equal((await api("PATCH", `/documentos/${doc.id}`, cliA.token, { nome: "contrato final.txt" })).corpo.nome, "contrato final.txt");
  assert.equal((await api("POST", `/documentos/${doc.id}/lixeira`, cliA.token)).status, 200);
  assert.equal((await api("GET", `/documentos/${doc.id}/link`, cliA.token)).status, 404);
  assert.equal((await api("POST", `/documentos/${doc.id}/restaurar`, cliA.token)).status, 404);
  assert.equal((await api("POST", `/documentos/${doc.id}/restaurar`, dono)).status, 200);
  assert.equal((await api("POST", `/documentos/${doc.id}/restaurar`, dono)).corpo.erro.codigo, "fora_da_lixeira");
  // doc2 está na lixeira dentro de Sub e Extras (também na lixeira): restaurar o documento traz a cadeia de pastas.
  const restDoc2 = await api("POST", `/documentos/${doc2.id}/restaurar`, dono);
  assert.equal(restDoc2.status, 200, JSON.stringify(restDoc2.corpo));
  assert.equal(restDoc2.corpo.pastas_restauradas, 2);
  assert.equal(acharPasta((await api("GET", "/meus-documentos", cliA.token)).corpo.pastas, "Sub").arquivos, 1);

  // 10. Apagar de vez: só o Operador, só da lixeira.
  assert.equal((await api("DELETE", `/documentos/${doc.id}`, dono)).corpo.erro.codigo, "fora_da_lixeira");
  assert.equal((await api("DELETE", `/pastas-documentos/${extra.corpo.id}`, dono)).corpo.erro.codigo, "fora_da_lixeira");
  assert.equal((await api("POST", `/pastas-documentos/${extra.corpo.id}/lixeira`, dono)).status, 200);
  assert.equal((await api("POST", `/documentos/${doc.id}/lixeira`, dono)).status, 200);
  assert.equal((await api("DELETE", `/documentos/${doc.id}`, colab.token)).status, 403);
  const apagou = await api("DELETE", `/documentos/${doc.id}`, dono);
  assert.equal(apagou.status, 200, JSON.stringify(apagou.corpo));
  assert.equal((await api("GET", `/documentos/${doc.id}/link`, dono)).status, 404);
  assert.equal((await api("GET", `/documentos/${doc.id}/arquivo?token=${token}`)).status, 404, "o arquivo sai do banco junto com o documento");
  assert.equal((await api("DELETE", `/pastas-documentos/${extra.corpo.id}`, colab.token)).status, 403);
  const apagouPasta = await api("DELETE", `/pastas-documentos/${extra.corpo.id}`, dono);
  assert.equal(apagouPasta.status, 200, JSON.stringify(apagouPasta.corpo));
  assert.deepEqual([apagouPasta.corpo.pastas, apagouPasta.corpo.documentos], [2, 1]);

  // 11. Modelo: nome que colide com pasta extra (409 listando a empresa), ciclo, renomear e arquivar.
  assert.equal((await api("POST", `/empresas-clientes/${antiga.corpo.id}/pastas`, dono, { nome: "Notas" })).status, 201);
  const rascunho = await api("POST", "/documentos/modelo/pastas", dono, { nome: "Rascunho" });
  assert.equal(rascunho.corpo.pastas_criadas, 2);
  const colisao = await api("PATCH", `/documentos/modelo/pastas/${rascunho.corpo.id}`, dono, { nome: "Notas" });
  assert.equal(colisao.status, 409, JSON.stringify(colisao.corpo));
  assert.equal(colisao.corpo.erro.codigo, "nome_em_uso");
  assert.match(colisao.corpo.erro.mensagem, new RegExp(`Antiga ${sufixo}`));
  const cicloModelo = await api("PATCH", `/documentos/modelo/pastas/${contratos.corpo.id}`, dono, { pai_id: assinados.corpo.id });
  assert.equal(cicloModelo.corpo.erro?.codigo, "movimento_invalido", JSON.stringify(cicloModelo.corpo));
  const renomeou = await api("PATCH", `/documentos/modelo/pastas/${assinados.corpo.id}`, dono, { nome: "Assinados 2026" });
  assert.equal(renomeou.status, 200, JSON.stringify(renomeou.corpo));
  assert.ok(acharPasta((await api("GET", "/meus-documentos", cliB.token)).corpo.pastas, "Assinados 2026"), "renomeia em todas as empresas");
  const moveu = await api("PATCH", `/documentos/modelo/pastas/${rascunho.corpo.id}`, dono, { pai_id: contratos.corpo.id });
  assert.equal(moveu.status, 200, JSON.stringify(moveu.corpo));
  assert.ok(acharPasta(acharPasta((await api("GET", "/meus-documentos", cliB.token)).corpo.pastas, "Contratos").subpastas, "Rascunho"));
  const arquivou = await api("POST", `/documentos/modelo/pastas/${rascunho.corpo.id}/arquivar`, dono);
  assert.equal(arquivou.status, 200, JSON.stringify(arquivou.corpo));
  assert.deepEqual([arquivou.corpo.pastas_modelo, arquivou.corpo.para_lixeira, arquivou.corpo.viraram_extras], [1, 2, 0]);
  assert.equal(acharPasta((await api("GET", "/meus-documentos", cliB.token)).corpo.pastas, "Rascunho"), null);

  // 12. LGPD: a exportação lista os documentos que a pessoa enviou.
  const doc3 = (await api("POST", `/pastas-documentos/${assinadosA.id}/arquivos`, cliA.token, arquivo("lgpd", "lgpd.txt"))).corpo.dados[0];
  const exp = await api("GET", `/usuarios/${cliA.id}/exportacao`, dono);
  assert.equal(exp.status, 200, JSON.stringify(exp.corpo));
  assert.ok(exp.corpo.documentos_enviados.some((d) => d.id === doc3.id && d.pasta === "Assinados 2026"), JSON.stringify(exp.corpo.documentos_enviados));
  assert.ok(!exp.corpo.documentos_enviados.some((d) => d.id === doc2.id), "documento apagado de vez sai da exportação");

  // 13. Desvincular o responsável tira o campo.
  assert.equal((await api("POST", `/equipe/${colab.id}/desvincular`, dono)).status, 200);
  assert.equal((await api("GET", `/empresas-clientes/${antiga.corpo.id}`, dono)).corpo.colaborador_responsavel_id, null);

  // 14. Eventos gravados.
  const sql = postgres(process.env.TESTE_DB_URL, { prepare: false, max: 1 });
  try {
    const tipos = (await sql`select distinct tipo from tickets.documentos_eventos where conta_id = ${conta.id}`).map((x) => x.tipo).sort();
    for (const t of ["pasta_criada", "pasta_renomeada", "pasta_movida", "pasta_lixeira", "pasta_restaurada", "pasta_apagada",
      "documento_criado", "documento_renomeado", "documento_lixeira", "documento_restaurado", "documento_apagado"])
      assert.ok(tipos.includes(t), `evento ${t} não gravado: ${tipos.join(", ")}`);
    const [criado] = await sql`select autor_id, empresa_cliente_id from tickets.documentos_eventos where tipo = 'documento_criado' and alvo_id = ${doc.id}`;
    assert.equal(criado.autor_id, cliA.id);
    assert.equal(criado.empresa_cliente_id, antiga.corpo.id);
  } finally {
    await sql.end();
  }
});
