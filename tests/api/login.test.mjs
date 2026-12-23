// Login e cadastro interno (decisão 0018): rotas/acesso.js, rotas/plataforma.js e rotas/equipe-acesso.js.
//
// Não há cadastro público. O gestor do produto cadastra a empresa assinante e o Dono recebe um
// convite por e-mail; a equipe e os clientes finais também entram só por convite.
// Os testes de fluxo precisam de um Supabase com Auth e banco (ver tests/api/_plataforma.mjs:
// TESTE_SUPABASE_URL, TESTE_SERVICE_ROLE_KEY e TESTE_DB_URL) e do servidor com CNPJ_PROVEDOR=falso e
// TICKETS_PROXY_CONFIAVEL=1. Sem essas variáveis, só as validações rodam.
//   node --test tests/api/login.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { api, sufixo, TOKEN_CONTA } from "./_comum.mjs";
import {
  apiDeOutroIp, cnpj, comPlataforma, comSupabase, empresaNova, identidade, gestorProduto, R, SENHA, tokenDoLink,
} from "./_plataforma.mjs";

test("login exige o tipo", async () => {
  const r = await api("POST", "/auth/login", null, { email: "a@exemplo.com", senha: "x" });
  assert.equal(r.status, 400);
  assert.equal(r.corpo.erro.campo, "tipo");
});

test("as rotas do cadastro público e do código de cliente não existem mais", async () => {
  for (const caminho of ["/auth/cadastro/empresa", "/auth/cadastro/cliente", "/auth/confirmacao", "/auth/codigo", "/auth/codigo/consultar"]) {
    const r = await api("POST", caminho, null, {});
    assert.equal(r.status, 404, `${caminho}: ${r.status}`);
  }
});

test("painel da plataforma exige a sessão da plataforma", async () => {
  const sem = await api("GET", "/plataforma/contas", null);
  assert.equal(sem.status, 401);
  // Token de conta (servidor a servidor) não abre o painel.
  const conta = await api("GET", "/plataforma/contas", TOKEN_CONTA);
  assert.equal(conta.status, 401);
});

test("consulta de CNPJ exige sessão", async () => {
  const r = await api("POST", "/cnpj/consultar", null, { cnpj: "11.222.333/0001-81" });
  assert.equal(r.status, 401);
});

test("pessoa sem vínculo recebe sem_vinculo", { skip: !comSupabase && "sem projeto Supabase" }, async () => {
  const email = `solta-${sufixo}@exemplo.com`;
  await identidade(email, { nome: "Pessoa Solta" });
  for (const tipo of ["empresa", "cliente"]) {
    const r = await apiDeOutroIp("POST", "/auth/login", { tipo, email, senha: SENHA });
    assert.equal(r.status, 403, JSON.stringify(r.corpo));
    assert.equal(r.corpo.erro.codigo, "sem_vinculo");
  }
});

test("fluxo completo: gestor do produto cadastra a empresa, Dono, equipe e cliente entram por convite", { skip: !comPlataforma && "sem Supabase ou sem TESTE_DB_URL" }, async () => {
  // 1. Gestor do produto: login de empresa vira sessão da plataforma.
  const op = await gestorProduto("gp-login");
  const s = await api("GET", "/plataforma/sessao", op.token);
  assert.equal(s.status, 200, JSON.stringify(s.corpo));
  assert.equal(s.corpo.gestor.email, op.email);
  const renovada = await api("POST", "/plataforma/renovar", op.token);
  assert.equal(renovada.corpo.plataforma, true);
  // A sessão da plataforma não abre as rotas de uma conta.
  assert.equal((await api("GET", "/me", op.token)).status, 401);

  // 2. Validação do cadastro.
  const semDono = await api("POST", "/plataforma/contas", op.token, { cnpj: cnpj(`4${R}40001`), dono_nome: "Ana" });
  assert.equal(semDono.status, 400);
  assert.equal(semDono.corpo.erro.campo, "dono_email");
  const cnpjRuim = await api("POST", "/plataforma/contas", op.token, { cnpj: "123", dono_nome: "Ana", dono_email: "ana@exemplo.com" });
  assert.equal(cnpjRuim.corpo.erro.campo, "cnpj");

  // 3. Empresa nova: a Receita (falsa) preenche o nome; o Dono recebe o convite.
  const CNPJ_EMPRESA = cnpj(`4${R}40002`);
  const donoEmail = `dono-login-${sufixo}@exemplo.com`;
  const c = await api("POST", "/plataforma/contas", op.token, { cnpj: CNPJ_EMPRESA, dono_nome: "Dona Teste", dono_email: donoEmail });
  assert.equal(c.status, 201, JSON.stringify(c.corpo));
  assert.match(c.corpo.conta.nome, /EMPRESA EXEMPLO/);
  assert.ok(c.corpo.link);
  const dup = await api("POST", "/plataforma/contas", op.token, { cnpj: CNPJ_EMPRESA, dono_nome: "Outro", dono_email: `outro-${sufixo}@exemplo.com` });
  assert.equal(dup.status, 409);
  assert.equal(dup.corpo.erro.codigo, "cnpj_ja_cadastrado");

  const lista = await api("GET", "/plataforma/contas", op.token);
  const naLista = lista.corpo.dados.find((x) => x.id === c.corpo.conta.id);
  // Ficha da empresa no painel: nome de usuário, dados da Receita e o convite do Operador.
  const ficha = await api("GET", `/plataforma/contas/${c.corpo.conta.id}`, op.token);
  assert.equal(ficha.status, 200, JSON.stringify(ficha.corpo));
  assert.equal(ficha.corpo.cnpj, CNPJ_EMPRESA);
  assert.match(ficha.corpo.razao_social, /EMPRESA EXEMPLO/);
  assert.equal(ficha.corpo.endereco.municipio, "São Paulo");
  assert.equal(ficha.corpo.operador, null);
  assert.equal(ficha.corpo.convite.email, donoEmail);
  assert.equal((await api("GET", `/plataforma/contas/${crypto.randomUUID()}`, op.token)).status, 404);
  assert.equal(naLista.convite_email, donoEmail);
  assert.equal(naLista.dono_email, null);

  // Reenviar o convite troca o token: o antigo deixa de valer.
  const re = await api("POST", `/plataforma/contas/${c.corpo.conta.id}/convite-dono`, op.token, {});
  assert.equal(re.status, 201, JSON.stringify(re.corpo));
  const antigo = await apiDeOutroIp("POST", "/auth/convite/consultar", { token: tokenDoLink(c.corpo.link) });
  assert.equal(antigo.corpo.erro.codigo, "convite_invalido");

  // 4. Dono aceita criando a senha.
  const tokenDono = tokenDoLink(re.corpo.link);
  const consulta = await apiDeOutroIp("POST", "/auth/convite/consultar", { token: tokenDono });
  assert.equal(consulta.status, 200, JSON.stringify(consulta.corpo));
  assert.equal(consulta.corpo.tipo, "equipe");
  assert.equal(consulta.corpo.tem_login, false);
  const aceite = await apiDeOutroIp("POST", "/auth/convite/aceitar", { token: tokenDono, criar_conta: true, nome: "Dona Teste", senha: SENHA, aceite_termos: true });
  assert.equal(aceite.status, 200, JSON.stringify(aceite.corpo));
  const dona = aceite.corpo.sessao.token_sessao;
  assert.equal((await api("GET", "/me", dona)).corpo.papel, "Dono");
  // A sessão de uma conta não abre o painel.
  assert.equal((await api("GET", "/plataforma/contas", dona)).status, 401);
  // Com Dono, não há mais convite de Dono.
  assert.equal((await api("POST", `/plataforma/contas/${c.corpo.conta.id}/convite-dono`, op.token, {})).status, 409);
  const login = await apiDeOutroIp("POST", "/auth/login", { tipo: "empresa", email: donoEmail, senha: SENHA });
  assert.equal(login.corpo.resultado, "sessao", JSON.stringify(login.corpo));
  assert.equal(login.corpo.sessao.conta.id, c.corpo.conta.id);

  // 5. Convite de Colaborador.
  const papeis = (await api("GET", "/equipe/convites", dona)).corpo.papeis_convidaveis;
  const colabEmail = `colab-${sufixo}@exemplo.com`;
  const cargo_ids = [(await api("GET", "/cargos", dona)).corpo.dados[0].id];
  const conv = await api("POST", "/equipe/convites", dona, { email: colabEmail, papel_id: papeis.find((p) => p.nome === "Atendente").id, cargo_ids });
  assert.equal(conv.status, 201, JSON.stringify(conv.corpo));
  const tokenColab = tokenDoLink(conv.corpo.link);
  const okColab = await apiDeOutroIp("POST", "/auth/convite/aceitar", { token: tokenColab, criar_conta: true, nome: "Colab Teste", senha: SENHA, aceite_termos: true });
  assert.equal(okColab.status, 200, JSON.stringify(okColab.corpo));
  const reuso = await apiDeOutroIp("POST", "/auth/convite/aceitar", { token: tokenColab, senha: SENHA });
  assert.equal(reuso.corpo.erro.codigo, "convite_invalido");

  // 6. Outra empresa não convida o colaborador enquanto ele está ativo na primeira.
  const outra = await empresaNova(op.token, cnpj(`4${R}40003`));
  const papeis2 = (await api("GET", "/equipe/convites", outra.dono)).corpo.papeis_convidaveis;
  const cargosOutra = [(await api("GET", "/cargos", outra.dono)).corpo.dados[0].id];
  const recusado = await api("POST", "/equipe/convites", outra.dono, { email: colabEmail, papel_id: papeis2.find((p) => p.nome === "Atendente").id, cargo_ids: cargosOutra });
  assert.equal(recusado.status, 409);
  assert.equal(recusado.corpo.erro.codigo, "equipe_em_outra_empresa");
  // Nem o gestor do produto cadastra empresa com ele de Dono.
  const comColab = await api("POST", "/plataforma/contas", op.token, { cnpj: cnpj(`4${R}40004`), dono_nome: "Colab", dono_email: colabEmail });
  assert.equal(comColab.corpo.erro.codigo, "equipe_em_outra_empresa");

  const equipe = (await api("GET", "/admin/equipe", dona)).corpo.dados;
  const colab = equipe.find((u) => u.email === colabEmail);
  assert.equal((await api("POST", `/equipe/${colab.id}/desvincular`, dona)).status, 200);
  const depois = await api("POST", "/equipe/convites", outra.dono, { email: colabEmail, papel_id: papeis2.find((p) => p.nome === "Atendente").id, cargo_ids: cargosOutra });
  assert.equal(depois.status, 201, JSON.stringify(depois.corpo));
  const donaU = equipe.find((u) => u.email === donoEmail);
  assert.equal((await api("POST", `/equipe/${donaU.id}/desvincular`, dona)).corpo.erro.codigo, "dono_protegido");

  // 7. Cliente final: empresa cliente, convite por e-mail, aceite e sessão de cliente.
  const emp = await api("POST", "/empresas-clientes/nova", dona, { cnpj: cnpj(`5${R}50001`), nome: `Padaria ${sufixo}`, responsavel_email: "contato@exemplo.com" });
  assert.equal(emp.status, 201, JSON.stringify(emp.corpo));
  const clienteEmail = `cliente-${sufixo}@exemplo.com`;
  const cc = await api("POST", "/convites-clientes", dona, { empresa_cliente_id: emp.corpo.id, email: clienteEmail, nome: "Cliente Teste" });
  assert.equal(cc.status, 201, JSON.stringify(cc.corpo));
  assert.equal(cc.corpo.empresa, `Padaria ${sufixo}`);
  const acessos = await api("GET", "/convites-clientes", dona);
  assert.ok(acessos.corpo.convites.some((v) => v.id === cc.corpo.id && v.situacao === "pendente"), JSON.stringify(acessos.corpo));

  // Revogar invalida o link; um novo convite vale.
  assert.equal((await api("DELETE", `/convites-clientes/${cc.corpo.id}`, dona)).status, 204);
  assert.equal((await apiDeOutroIp("POST", "/auth/convite/consultar", { token: tokenDoLink(cc.corpo.link) })).corpo.erro.codigo, "convite_invalido");
  const cc2 = await api("POST", "/convites-clientes", dona, { empresa_cliente_id: emp.corpo.id, email: clienteEmail });
  const tokenCliente = tokenDoLink(cc2.corpo.link);
  const cons = await apiDeOutroIp("POST", "/auth/convite/consultar", { token: tokenCliente });
  assert.equal(cons.corpo.tipo, "cliente");
  assert.equal(cons.corpo.empresa, `Padaria ${sufixo}`);
  assert.equal(cons.corpo.papel, null);
  const entrou = await apiDeOutroIp("POST", "/auth/convite/aceitar", { token: tokenCliente, criar_conta: true, nome: "Cliente Teste", senha: SENHA, aceite_termos: true });
  assert.equal(entrou.status, 200, JSON.stringify(entrou.corpo));
  const meCliente = await api("GET", "/me", entrou.corpo.sessao.token_sessao);
  assert.equal(meCliente.corpo.perfil, "cliente");
  // Perfil do cliente: nome de usuário da empresa cliente em destaque e a razão social embaixo.
  assert.equal(meCliente.corpo.empresa_cliente.nome, `Padaria ${sufixo}`);
  assert.match(meCliente.corpo.empresa_cliente.razao_social ?? "", /EMPRESA EXEMPLO/);
  const ja = await api("POST", "/convites-clientes", dona, { empresa_cliente_id: emp.corpo.id, email: clienteEmail });
  assert.equal(ja.status, 409);

  // Cliente pode ter várias empresas: a segunda conta convida o mesmo e-mail, e ele aceita com a senha.
  const emp2 = await api("POST", "/empresas-clientes/nova", outra.dono, { cnpj: cnpj(`5${R}50002`), nome: `Mercado ${sufixo}`, responsavel_email: "contato@exemplo.com" });
  const cc3 = await api("POST", "/convites-clientes", outra.dono, { empresa_cliente_id: emp2.corpo.id, email: clienteEmail });
  const tokenCliente2 = tokenDoLink(cc3.corpo.link);
  assert.equal((await apiDeOutroIp("POST", "/auth/convite/consultar", { token: tokenCliente2 })).corpo.tem_login, true);
  const segunda = await apiDeOutroIp("POST", "/auth/convite/aceitar", { token: tokenCliente2, senha: SENHA });
  assert.equal(segunda.status, 200, JSON.stringify(segunda.corpo));
  const escolher = await apiDeOutroIp("POST", "/auth/login", { tipo: "cliente", email: clienteEmail, senha: SENHA });
  assert.equal(escolher.corpo.resultado, "escolher", JSON.stringify(escolher.corpo));
  assert.equal(escolher.corpo.vinculos.length, 2);
});
