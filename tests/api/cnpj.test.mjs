// Cadastro com CNPJ (rotas/cnpj.js, rotas/plataforma.js, docs/designs/cadastro-cnpj.md).
//
// Precisa do servidor rodando com CNPJ_PROVEDOR=falso (consulta sem rede, compartilhado/cnpj.js ›
// dadosFalsos: raiz começando com "99" volta BAIXADA) e TICKETS_PROXY_CONFIAVEL=1. O fluxo completo
// cadastra a empresa pelo painel da plataforma: precisa das variáveis de tests/api/_plataforma.mjs
// (TESTE_SUPABASE_URL, TESTE_SERVICE_ROLE_KEY e TESTE_DB_URL) e, para a rotina, de TESTE_CRON_SEGREDO.
//   node --test tests/api/cnpj.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { api, bancoCompartilhado, BASE, sufixo, TOKEN_CONTA } from "./_comum.mjs";
import { cnpj, comPlataforma, empresaNova, gestorProduto, R } from "./_plataforma.mjs";

const CRON = process.env.TESTE_CRON_SEGREDO;

const MATRIZ = cnpj(`1${R}10001`);
const FILIAL = cnpj(`1${R}10002`);
const OUTRA_RAIZ = cnpj(`2${R}20001`);
const BAIXADA = cnpj(`99${R}0001`);
const BAIXADA_2 = cnpj(`99${R}0002`);
const CONTA = cnpj(`3${R}30001`);
const SINCRONIZADA = cnpj(`6${R}60001`);

test("consulta sem sessão é recusada", async () => {
  const r = await api("POST", "/cnpj/consultar", null, { cnpj: MATRIZ });
  assert.equal(r.status, 401);
});

test("sincronização em lote: CNPJ inválido ou repetido recusa tudo e aponta o item", async () => {
  const invalido = await api("POST", "/empresas-clientes", TOKEN_CONTA, {
    dados: [{ id_externo: `l1-${sufixo}`, nome: "A" }, { id_externo: `l2-${sufixo}`, nome: "B", cnpj: "123" }],
  });
  assert.equal(invalido.status, 400);
  assert.equal(invalido.corpo.erro.codigo, "cnpj_invalido");
  assert.equal(invalido.corpo.erro.campo, "dados[1].cnpj");
  const repetido = await api("POST", "/empresas-clientes", TOKEN_CONTA, {
    dados: [{ id_externo: `l3-${sufixo}`, nome: "C", cnpj: OUTRA_RAIZ }, { id_externo: `l4-${sufixo}`, nome: "D", cnpj: OUTRA_RAIZ }],
  });
  assert.equal(repetido.status, 409);
  assert.equal(repetido.corpo.erro.codigo, "cnpj_ja_cadastrado");
  assert.equal(repetido.corpo.erro.campo, "dados[1].cnpj");
});

test("fluxo completo do CNPJ", { skip: !comPlataforma && "sem Supabase ou sem TESTE_DB_URL" }, async () => {
  const op = await gestorProduto("gp-cnpj");

  // 1. Consulta do gestor do produto: os campos que o cadastro grava (o formulário mostra antes de salvar).
  const r = await api("POST", "/cnpj/consultar", op.token, { cnpj: MATRIZ.replace(/^(..)(...)(...)(....)(..)$/, "$1.$2.$3/$4-$5") });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.cnpj, MATRIZ);
  assert.equal(r.corpo.situacao, "regular");
  assert.deepEqual(Object.keys(r.corpo).sort(), ["capital_social", "cnae_principal", "cnpj", "email_receita", "endereco", "natureza_juridica",
    "nome_fantasia", "porte", "razao_social", "situacao", "situacao_cadastral", "situacao_em", "telefone_receita"]);
  assert.equal(r.corpo.endereco.municipio, "São Paulo");
  assert.equal((await api("POST", "/cnpj/consultar", op.token, { cnpj: BAIXADA })).corpo.situacao, "irregular");
  const errado = MATRIZ.slice(0, 13) + ((Number(MATRIZ[13]) + 1) % 10);
  const e = await api("POST", "/cnpj/consultar", op.token, { cnpj: errado });
  assert.equal(e.status, 400);
  assert.equal(e.corpo.erro.codigo, "cnpj_invalido");
  assert.equal((await api("POST", "/cnpj/consultar", op.token, {})).corpo.erro.campo, "cnpj");

  // 2. Empresa assinante com CNPJ: nasce com os dados da Receita e o responsável.
  const { dono } = await empresaNova(op.token, CONTA, {
    responsavel_nome: "Rita Responsável", responsavel_telefone: "(11) 99999-0000",
  });
  const conta = await api("GET", "/conta", dono);
  assert.equal(conta.status, 200, JSON.stringify(conta.corpo));
  assert.equal(conta.corpo.cnpj, CONTA);
  assert.match(conta.corpo.razao_social, /EMPRESA EXEMPLO/);
  assert.equal(conta.corpo.situacao, "regular");
  assert.equal(conta.corpo.nicho, "Desenvolvimento de programas de computador sob encomenda");
  assert.equal(conta.corpo.responsavel_nome, "Rita Responsável");
  assert.ok(conta.corpo.dados_receita_em);
  assert.equal((await api("PATCH", "/conta", dono, { nicho: "Suporte de TI" })).corpo.nicho, "Suporte de TI");
  // O Dono também consulta (permissão clientes.editar).
  assert.equal((await api("POST", "/cnpj/consultar", dono, { cnpj: MATRIZ })).status, 200);

  // 3. Empresas clientes: matriz e filial separadas; a Receita preenche a razão social.
  const semEmail = await api("POST", "/empresas-clientes/nova", dono, { cnpj: MATRIZ });
  assert.deepEqual([semEmail.status, semEmail.corpo.erro.campo], [400, "responsavel_email"]);
  const m = await api("POST", "/empresas-clientes/nova", dono, { cnpj: MATRIZ, responsavel_email: "contato@exemplo.com" });
  assert.equal(m.status, 201, JSON.stringify(m.corpo));
  assert.match(m.corpo.nome, /EMPRESA EXEMPLO/);
  const f = await api("POST", "/empresas-clientes/nova", dono, { cnpj: FILIAL, nome: "Filial Dois", responsavel_email: "contato@exemplo.com" });
  assert.equal(f.corpo.nome, "Filial Dois");
  const dup = await api("POST", "/empresas-clientes/nova", dono, { cnpj: MATRIZ, responsavel_email: "contato@exemplo.com" });
  assert.equal(dup.status, 409);
  assert.equal(dup.corpo.erro.codigo, "cnpj_ja_cadastrado");
  const ficha = await api("GET", `/empresas-clientes/${m.corpo.id}`, dono);
  assert.equal(ficha.corpo.cnpj_origem, "administrador");
  assert.equal(ficha.corpo.endereco.municipio, "São Paulo");
  const pat = await api("PATCH", `/empresas-clientes/${m.corpo.id}`, dono, { nome: "Matriz", responsavel_email: "Compras@Exemplo.com" });
  assert.equal(pat.corpo.nome, "Matriz");
  assert.equal(pat.corpo.responsavel_email, "compras@exemplo.com");
  const atualizada = await api("POST", `/empresas-clientes/${m.corpo.id}/cnpj/atualizar`, dono);
  assert.equal(atualizada.status, 200, JSON.stringify(atualizada.corpo));

  // 4. CNPJ irregular: cadastra e convida (só aviso).
  const b = await api("POST", "/empresas-clientes/nova", dono, { cnpj: BAIXADA, responsavel_email: "contato@exemplo.com" });
  assert.equal(b.corpo.situacao, "irregular");
  const conv = await api("POST", "/convites-clientes", dono, { empresa_cliente_id: b.corpo.id, email: `rui-${sufixo}@exemplo.com` });
  assert.equal(conv.status, 201, JSON.stringify(conv.corpo));

  // 5. Bloqueio ligado: não cria empresa irregular nem convida para ela.
  assert.equal((await api("PUT", "/configuracoes", dono, { bloquear_cnpj_irregular: true })).corpo.bloquear_cnpj_irregular, true);
  const bloqueada = await api("POST", "/empresas-clientes/nova", dono, { cnpj: BAIXADA_2, responsavel_email: "contato@exemplo.com" });
  assert.equal(bloqueada.status, 409);
  assert.equal(bloqueada.corpo.erro.codigo, "cnpj_irregular");
  const semConvite = await api("POST", "/convites-clientes", dono, { empresa_cliente_id: b.corpo.id, email: `rui2-${sufixo}@exemplo.com` });
  assert.equal(semConvite.corpo.erro.codigo, "cnpj_irregular");

  // 6. A empresa assinante com CNPJ irregular entra com aviso (o bloqueio nunca vale para o assinante).
  const irregular = await api("POST", "/plataforma/contas", op.token, { cnpj: cnpj(`99${R}0003`), dono_nome: "Ana", dono_email: `ana-irr-${sufixo}@exemplo.com` });
  assert.equal(irregular.status, 201, JSON.stringify(irregular.corpo));
  assert.match(irregular.corpo.aviso ?? "", /baixada/i);
});

test("CNPJ vindo da sincronização: a rotina completa os dados da Receita", {
  skip: (!CRON && "sem TESTE_CRON_SEGREDO") ||
    // A rotina preenche os CNPJs pendentes de TODAS as contas: num banco compartilhado, gravaria os dados
    // falsos do CNPJ_PROVEDOR=falso nas contas de verdade.
    (bancoCompartilhado && "banco de TESTE_DB_URL não é local: a rotina de CNPJ mexe em todas as contas"),
}, async () => {
  const s = await api("POST", "/empresas-clientes", TOKEN_CONTA, { dados: [{ id_externo: `sinc-${sufixo}`, nome: `Sincronizada ${sufixo}`, cnpj: SINCRONIZADA }] });
  assert.equal(s.status, 200, JSON.stringify(s.corpo));
  const empresa = s.corpo.dados[0];
  const antes = await api("GET", `/empresas-clientes/${empresa.id}`, TOKEN_CONTA);
  assert.equal(antes.corpo.cnpj, SINCRONIZADA);
  assert.equal(antes.corpo.dados_receita_em, null);

  const r = await fetch(`${BASE}/interno/cnpj/revalidar`, { method: "POST", headers: { "x-tickets-cron": CRON } });
  assert.equal(r.status, 200);
  assert.ok((await r.json()).preenchidos >= 1);
  const depois = await api("GET", `/empresas-clientes/${empresa.id}`, TOKEN_CONTA);
  assert.match(depois.corpo.razao_social, /EMPRESA EXEMPLO/);
  assert.ok(depois.corpo.dados_receita_em);
});

test("rota interna de preenchimento exige o segredo do cron", async () => {
  const r = await fetch(`${BASE}/interno/cnpj/revalidar`, { method: "POST", headers: { "x-tickets-cron": "errado" } });
  assert.equal(r.status, 401);
});
