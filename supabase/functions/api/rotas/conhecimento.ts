// Base de conhecimento (FAQ) por produto: produtos da conta, produtos da empresa cliente e
// artigos. O cliente vê só artigos publicados dos produtos da empresa dele (ou gerais).
// O time vê tudo, inclusive rascunhos, e pode filtrar por produto.
import type { ArtigoDoBot } from "../../_shared/chatbot.ts";
import { buscarArtigos, validarArtigo, visivelParaCliente } from "../../_shared/conhecimento.ts";
import { ErroApi, invalido, naoEncontrado } from "../../_shared/http.ts";
import type { Contexto } from "../auth.ts";
import { comConta, type Tx } from "../db.ts";
import { ehCliente, ehTime, exigir, exigirPerm } from "../permissoes.ts";
import { texto, UUID } from "../util.ts";

// deno-lint-ignore no-explicit-any
type Linha = Record<string, any>;

const CAMPOS_PRODUTO = ["id", "id_externo", "nome", "descricao", "ativo", "ordem"] as const;

// ---------------------------------------------------------------- produtos

/** Produtos que a empresa do cliente tem (ids). */
async function produtosDoCliente(tx: Tx, c: Contexto): Promise<string[]> {
  const linhas = await tx`select produto_id from tickets.empresa_produtos where empresa_cliente_id = ${c.usuario!.empresaClienteId}`;
  return linhas.map((l) => l.produto_id as string);
}

/** GET /produtos — time: todos; cliente: os da empresa dele. */
export async function listarProdutos(c: Contexto) {
  return await comConta(c.contaId, async (tx) => {
    const filtro = ehCliente(c)
      ? tx`where ativo and id in (select produto_id from tickets.empresa_produtos where empresa_cliente_id = ${c.usuario!.empresaClienteId})`
      : tx``;
    return { dados: await tx`select ${tx(CAMPOS_PRODUTO)} from tickets.produtos ${filtro} order by ordem, nome` };
  });
}

function validarProduto(i: Linha, parcial: boolean) {
  const v: Linha = {};
  if (!parcial || "id_externo" in i) v.id_externo = texto(i, "id_externo", { obrigatorio: true, max: 100 });
  if (!parcial || "nome" in i) v.nome = texto(i, "nome", { obrigatorio: true, max: 100 });
  if ("descricao" in i) v.descricao = texto(i, "descricao", { max: 500 }) ?? null;
  if ("ativo" in i) {
    if (typeof i.ativo !== "boolean") throw invalido("ativo", "ativo precisa ser verdadeiro ou falso.");
    v.ativo = i.ativo;
  }
  if ("ordem" in i) {
    if (!Number.isInteger(i.ordem)) throw invalido("ordem", "ordem precisa ser um número inteiro.");
    v.ordem = i.ordem;
  }
  return v;
}

/** POST /produtos — cria ou atualiza pelo id_externo (um item ou { dados: [...] }). */
export async function salvarProdutos(c: Contexto, corpo: Linha) {
  exigirPerm(c, "admin.estrutura");
  const itens = Array.isArray(corpo.dados) ? corpo.dados : [corpo];
  if (itens.length === 0 || itens.length > 100) throw invalido("dados", "Envie de 1 a 100 produtos.");
  const validos = itens.map((i: Linha) => validarProduto(i, false));
  return await comConta(c.contaId, async (tx) => {
    const dados = [];
    for (const v of validos) {
      const [p] = await tx`
        insert into tickets.produtos (conta_id, id_externo, nome, descricao, ativo, ordem)
        values (${c.contaId}, ${v.id_externo}, ${v.nome}, ${v.descricao ?? null}, ${v.ativo ?? true}, ${v.ordem ?? 0})
        on conflict (conta_id, id_externo) do update set nome = excluded.nome,
          descricao = coalesce(excluded.descricao, tickets.produtos.descricao),
          -- Campo não enviado mantém o valor atual.
          ativo = coalesce(${v.ativo ?? null}::boolean, tickets.produtos.ativo),
          ordem = coalesce(${v.ordem ?? null}::integer, tickets.produtos.ordem)
        returning ${tx(CAMPOS_PRODUTO)}`;
      dados.push(p);
    }
    return { status: 200, corpo: { dados } };
  });
}

/** PATCH /produtos/:id */
export async function alterarProduto(c: Contexto, id: string, corpo: Linha) {
  exigirPerm(c, "admin.estrutura");
  if (!UUID.test(id)) throw naoEncontrado("Produto não encontrado.");
  const v = validarProduto(corpo, true);
  if (Object.keys(v).length === 0) throw invalido("corpo", "Nada para alterar.");
  return await comConta(c.contaId, async (tx) => {
    const [p] = await tx`update tickets.produtos set ${tx(v)} where id = ${id} returning ${tx(CAMPOS_PRODUTO)}`;
    if (!p) throw naoEncontrado("Produto não encontrado.");
    return p;
  });
}

/**
 * Troca os produtos de uma empresa cliente. `produtos` aceita ids ou códigos (id_externo).
 * Usado pela sincronização (POST /empresas-clientes) e pela tela de clientes.
 */
export async function definirProdutosDaEmpresa(tx: Tx, contaId: string, empresaId: string, produtos: unknown): Promise<string[]> {
  if (!Array.isArray(produtos) || produtos.some((p) => typeof p !== "string") || produtos.length > 50) {
    throw invalido("produtos", "produtos precisa ser uma lista de códigos de produto.");
  }
  const ids: string[] = [];
  for (const p of new Set(produtos as string[])) {
    const [linha] = UUID.test(p)
      ? await tx`select id from tickets.produtos where id = ${p}`
      : await tx`select id from tickets.produtos where id_externo = ${p}`;
    if (!linha) throw new ErroApi(400, "produto_nao_encontrado", `Produto ${p} não cadastrado.`, "produtos");
    ids.push(linha.id);
  }
  await tx`delete from tickets.empresa_produtos where empresa_cliente_id = ${empresaId}`;
  for (const id of ids) {
    await tx`insert into tickets.empresa_produtos (conta_id, empresa_cliente_id, produto_id) values (${contaId}, ${empresaId}, ${id})`;
  }
  return ids;
}

/** PUT /empresas-clientes/:id/produtos — { produtos: [ids ou códigos] }. */
export async function trocarProdutosDaEmpresa(c: Contexto, empresaId: string, corpo: Linha) {
  exigirPerm(c, "clientes.editar");
  if (!UUID.test(empresaId)) throw naoEncontrado("Empresa não encontrada.");
  return await comConta(c.contaId, async (tx) => {
    const [e] = await tx`select id from tickets.empresas_clientes where id = ${empresaId}`;
    if (!e) throw naoEncontrado("Empresa não encontrada.");
    return { empresa_cliente_id: empresaId, produtos: await definirProdutosDaEmpresa(tx, c.contaId, empresaId, corpo.produtos) };
  });
}

// ---------------------------------------------------------------- artigos

async function carregarArtigos(tx: Tx, id?: string): Promise<Linha[]> {
  const linhas = await tx`
    select a.id, a.codigo, a.titulo, a.resposta, a.secao, a.url, a.categoria_id, a.palavras_chave,
           a.publicado, a.a_validar, a.ordem, a.visualizacoes, a.votos_util, a.votos_nao_util, a.atualizado_em,
           coalesce((select array_agg(ap.produto_id) from tickets.artigo_produtos ap where ap.artigo_id = a.id), '{}') as produtos
    from tickets.artigos a
    ${id ? tx`where a.id = ${id}` : tx``}
    order by a.ordem, a.titulo`;
  return linhas.map((a) => ({
    ...a,
    util: a.votos_util + a.votos_nao_util === 0 ? null : Math.round((100 * a.votos_util) / (a.votos_util + a.votos_nao_util)),
  }));
}

/**
 * Artigos citados nos blocos do chatbot. Com `clienteId`, só os que esse cliente pode ver
 * (publicados e do produto da empresa dele); sem cliente (simulação do time), todos.
 */
export async function artigosParaBot(tx: Tx, bot: { blocos: { tipo: string; artigo_id?: string | null }[] }, clienteId: string | null): Promise<ArtigoDoBot[]> {
  const ids = [...new Set(bot.blocos.filter((b) => b.tipo === "artigo" && b.artigo_id && UUID.test(b.artigo_id)).map((b) => b.artigo_id!))];
  if (ids.length === 0) return [];
  let lista = (await carregarArtigos(tx)).filter((a) => ids.includes(a.id));
  if (clienteId) {
    const [u] = await tx`select empresa_cliente_id from tickets.usuarios where id = ${clienteId}`;
    const meus = u?.empresa_cliente_id
      ? (await tx`select produto_id from tickets.empresa_produtos where empresa_cliente_id = ${u.empresa_cliente_id}`).map((l) => l.produto_id as string)
      : [];
    lista = lista.filter((a) => visivelParaCliente(a as never, meus));
  }
  return lista.map((a) => ({ id: a.id, titulo: a.titulo, resposta: a.resposta, url: a.url }));
}

/** Para o cliente: tira campos internos (a_validar, contadores). */
function paraCliente(a: Linha): Linha {
  const { a_validar: _a, visualizacoes: _v, votos_util: _u, votos_nao_util: _n, util: _p, publicado: _pub, ...resto } = a;
  return resto;
}

/** GET /artigos?busca=&produto=&secao=&categoria_id= */
export async function listarArtigos(c: Contexto, url: URL) {
  const busca = url.searchParams.get("busca")?.slice(0, 200) ?? "";
  const produto = url.searchParams.get("produto");
  const secao = url.searchParams.get("secao");
  const categoria = url.searchParams.get("categoria_id");
  return await comConta(c.contaId, async (tx) => {
    let lista = await carregarArtigos(tx);
    if (ehCliente(c)) {
      const meus = await produtosDoCliente(tx, c);
      lista = lista.filter((a) => visivelParaCliente(a as never, meus));
    } else {
      exigir(ehTime(c));
      if (produto) lista = lista.filter((a) => a.produtos.length === 0 || a.produtos.includes(produto));
    }
    if (secao) lista = lista.filter((a) => a.secao === secao);
    if (categoria) lista = lista.filter((a) => a.categoria_id === categoria);
    if (busca.trim()) lista = buscarArtigos(lista as never[], busca, 30);
    return { dados: ehCliente(c) ? lista.map(paraCliente) : lista };
  });
}

/** GET /artigos/:id — o cliente só abre o que pode ver (senão 404) e conta visualização. */
export async function verArtigo(c: Contexto, id: string, contarVisualizacao = true) {
  if (!UUID.test(id)) throw naoEncontrado("Artigo não encontrado.");
  return await comConta(c.contaId, async (tx) => {
    const [a] = await carregarArtigos(tx, id);
    if (!a) throw naoEncontrado("Artigo não encontrado.");
    if (ehCliente(c)) {
      if (!visivelParaCliente(a as never, await produtosDoCliente(tx, c))) throw naoEncontrado("Artigo não encontrado.");
      if (contarVisualizacao) await tx`update tickets.artigos set visualizacoes = visualizacoes + 1 where id = ${id}`;
      return paraCliente(a);
    }
    exigir(ehTime(c));
    return a;
  });
}

/** POST /artigos/:id/util — { util: true|false } (o cliente diz se a resposta ajudou). */
export async function votarArtigo(c: Contexto, id: string, corpo: Linha) {
  if (typeof corpo.util !== "boolean") throw invalido("util", "util precisa ser verdadeiro ou falso.");
  await verArtigo(c, id, false); // mesma regra de visibilidade, sem contar visualização
  return await comConta(c.contaId, async (tx) => {
    if (corpo.util) await tx`update tickets.artigos set votos_util = votos_util + 1 where id = ${id}`;
    else await tx`update tickets.artigos set votos_nao_util = votos_nao_util + 1 where id = ${id}`;
    return { ok: true };
  });
}

async function validarReferencias(tx: Tx, v: Linha) {
  if (v.categoria_id) {
    const [cat] = UUID.test(v.categoria_id) ? await tx`select id from tickets.categorias where id = ${v.categoria_id}` : [];
    if (!cat) throw invalido("categoria_id", "Categoria não encontrada.");
  }
  if (v.produtos) {
    const ids: string[] = [];
    for (const p of v.produtos as string[]) {
      const [linha] = UUID.test(p)
        ? await tx`select id from tickets.produtos where id = ${p}`
        : await tx`select id from tickets.produtos where id_externo = ${p}`;
      if (!linha) throw new ErroApi(400, "produto_nao_encontrado", `Produto ${p} não cadastrado.`, "produtos");
      ids.push(linha.id);
    }
    v.produtos = [...new Set(ids)];
  }
}

async function gravarProdutosDoArtigo(tx: Tx, contaId: string, artigoId: string, produtos: string[]) {
  await tx`delete from tickets.artigo_produtos where artigo_id = ${artigoId}`;
  for (const p of produtos) {
    await tx`insert into tickets.artigo_produtos (conta_id, artigo_id, produto_id) values (${contaId}, ${artigoId}, ${p})`;
  }
}

/** Grava um artigo validado; com `codigo`, reimportar atualiza em vez de duplicar. */
async function gravarArtigo(tx: Tx, c: Contexto, v: Linha, id?: string): Promise<string> {
  await validarReferencias(tx, v);
  const { produtos, ...campos } = v;
  campos.atualizado_por = c.usuario?.id ?? null;
  let artigoId = id;
  if (id) {
    const [a] = await tx`update tickets.artigos set ${tx(campos)} where id = ${id} returning id`;
    if (!a) throw naoEncontrado("Artigo não encontrado.");
  } else if (campos.codigo) {
    const [a] = await tx`
      insert into tickets.artigos ${tx({ conta_id: c.contaId, ...campos })}
      on conflict (conta_id, codigo) do update set ${tx(campos)}
      returning id`;
    artigoId = a.id;
  } else {
    const [a] = await tx`insert into tickets.artigos ${tx({ conta_id: c.contaId, ...campos })} returning id`;
    artigoId = a.id;
  }
  if (produtos) await gravarProdutosDoArtigo(tx, c.contaId, artigoId!, produtos);
  return artigoId!;
}

function traduzirConflito(e: unknown): never {
  if ((e as { code?: string }).code === "23505") throw new ErroApi(409, "codigo_em_uso", "Já existe um artigo com este código.", "codigo");
  throw e;
}

/** POST /artigos */
export async function criarArtigo(c: Contexto, corpo: Linha) {
  exigirPerm(c, "artigos.editar");
  const v = validarArtigo(corpo);
  return await comConta(c.contaId, async (tx) => {
    const id = await gravarArtigo(tx, c, v);
    return { status: 201, corpo: (await carregarArtigos(tx, id))[0] };
  }).catch(traduzirConflito);
}

/** PATCH /artigos/:id */
export async function alterarArtigo(c: Contexto, id: string, corpo: Linha) {
  exigirPerm(c, "artigos.editar");
  if (!UUID.test(id)) throw naoEncontrado("Artigo não encontrado.");
  const v = validarArtigo(corpo, true);
  if (Object.keys(v).length === 0) throw invalido("corpo", "Nada para alterar.");
  return await comConta(c.contaId, async (tx) => {
    await gravarArtigo(tx, c, v, id);
    return (await carregarArtigos(tx, id))[0];
  }).catch(traduzirConflito);
}

/** DELETE /artigos/:id */
export async function apagarArtigo(c: Contexto, id: string) {
  exigirPerm(c, "artigos.editar");
  if (!UUID.test(id)) throw naoEncontrado("Artigo não encontrado.");
  return await comConta(c.contaId, async (tx) => {
    const [a] = await tx`delete from tickets.artigos where id = ${id} returning id`;
    if (!a) throw naoEncontrado("Artigo não encontrado.");
    return { status: 204, corpo: null };
  });
}

/**
 * POST /artigos/importar — { produtos?: [{id_externo, nome, ...}], artigos: [{codigo, titulo, resposta, produtos: [códigos], ...}] }
 * Cria ou atualiza pelos códigos, numa transação só. Artigo sem `codigo` é recusado (evita duplicar).
 */
export async function importarArtigos(c: Contexto, corpo: Linha) {
  exigirPerm(c, "artigos.editar");
  const produtos = Array.isArray(corpo.produtos) ? corpo.produtos.map((p: Linha) => validarProduto(p, false)) : [];
  if (produtos.length) exigirPerm(c, "admin.estrutura");
  if (!Array.isArray(corpo.artigos) || corpo.artigos.length === 0 || corpo.artigos.length > 1000) {
    throw invalido("artigos", "Envie de 1 a 1000 artigos.");
  }
  const artigos = corpo.artigos.map((a: Linha, n: number) => {
    const v = validarArtigo(a);
    if (!v.codigo) throw invalido(`artigos[${n}].codigo`, "Na importação, todo artigo precisa de codigo.");
    return v;
  });
  return await comConta(c.contaId, async (tx) => {
    for (const p of produtos) {
      await tx`
        insert into tickets.produtos (conta_id, id_externo, nome, descricao, ativo, ordem)
        values (${c.contaId}, ${p.id_externo}, ${p.nome}, ${p.descricao ?? null}, ${p.ativo ?? true}, ${p.ordem ?? 0})
        on conflict (conta_id, id_externo) do update set nome = excluded.nome, descricao = coalesce(excluded.descricao, tickets.produtos.descricao)`;
    }
    for (const a of artigos) await gravarArtigo(tx, c, a);
    return { importados: artigos.length, produtos: produtos.length };
  });
}
