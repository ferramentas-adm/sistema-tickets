// /me, /categorias, /notificacoes, /configuracoes e sincronização (/empresas-clientes, /usuarios).
import { ErroApi, invalido, naoEncontrado } from "../../_shared/http.ts";
import type { Contexto } from "../auth.ts";
import { comConta } from "../db.ts";
import { ehCliente, ehTime, exigir, exigirPerm, tem } from "../permissoes.ts";
import { email, paginacao, PERFIS, texto } from "../util.ts";
import { TODAS_PERMISSOES } from "../../_shared/permissoes.ts";
import { MODULOS } from "./fase1.ts";
import { definirProdutosDaEmpresa } from "./conhecimento.ts";

// deno-lint-ignore no-explicit-any
type Linha = Record<string, any>;

export async function me(c: Contexto) {
  return await comConta(c.contaId, async (tx) => {
    const [conta] = await tx`select id, nome, slug, marca_logo_url, marca_cor, fuso_padrao from tickets.contas`;
    const perfil = c.sistema ? "sistema" : c.usuario!.perfil;
    const [st] = c.usuario ? await tx`select status_atendimento from tickets.usuarios where id = ${c.usuario.id}` : [null];
    return {
      conta,
      perfil,
      papel: c.sistema ? "Sistema" : c.usuario!.papel,
      permissoes_sistema: c.sistema ? TODAS_PERMISSOES : c.usuario!.permissoes,
      status: st?.status_atendimento ?? "offline",
      modulos: MODULOS,
      usuario: c.usuario
        ? { id: c.usuario.id, nome: c.usuario.nome, email: c.usuario.email, empresa_cliente_id: c.usuario.empresaClienteId }
        : null,
      permissoes: {
        abrir_chamado: true,
        ver_notas_internas: ehTime(c),
        assumir: !!c.usuario && ehTime(c),
        escalar: ehTime(c),
        mudar_prioridade: ehTime(c),
        configurar: tem(c, "admin.estrutura"),
        reabrir_e_confirmar: ehCliente(c),
      },
    };
  });
}

export async function listarCategorias(c: Contexto, url: URL) {
  const todas = url.searchParams.get("incluir_inativas") === "true" && tem(c, "admin.estrutura");
  return await comConta(c.contaId, async (tx) => {
    const dados = await tx`
      select id, nome, descricao, nivel_padrao, fila_padrao_id, campos_extras_schema, artigos_sugeridos, ordem, ativa
      from tickets.categorias ${todas ? tx`` : tx`where ativa`}
      order by ordem, nome`;
    const [cfg] = await tx`select mensagem_deflexao from tickets.configuracoes_conta`;
    return { dados, mensagem_deflexao: cfg?.mensagem_deflexao ?? null };
  });
}

// ---------------------------------------------------------------- notificações

export async function listarNotificacoes(c: Contexto, url: URL) {
  exigir(!!c.usuario, "Notificações são de usuários; o token da conta não tem notificações.");
  const { pagina, porPagina, offset } = paginacao(url);
  const lida = url.searchParams.get("lida");
  return await comConta(c.contaId, async (tx) => {
    const dados = await tx`
      select n.id, n.tipo, n.lida, n.ticket_id, t.numero as ticket_numero, t.assunto as ticket_assunto, n.criado_em,
             count(*) over () as total
      from tickets.notificacoes n left join tickets.tickets t on t.id = n.ticket_id
      where n.usuario_id = ${c.usuario!.id}
        ${lida === "true" ? tx`and n.lida` : lida === "false" ? tx`and not n.lida` : tx``}
      order by n.criado_em desc
      limit ${porPagina} offset ${offset}`;
    const total = dados.length ? Number(dados[0].total) : 0;
    return { dados: dados.map(({ total: _t, ...n }) => n), pagina, por_pagina: porPagina, total };
  });
}

export async function marcarLida(c: Contexto, id: string) {
  exigir(!!c.usuario, "Notificações são de usuários.");
  return await comConta(c.contaId, async (tx) => {
    const [n] = await tx`
      update tickets.notificacoes set lida = true
      where id = ${id} and usuario_id = ${c.usuario!.id}
      returning id, lida`;
    if (!n) throw naoEncontrado("Notificação não encontrada.");
    return n;
  });
}

// ---------------------------------------------------------------- configurações

const CAMPOS_CONFIG = ["dias_encerramento_auto", "dias_reabertura", "tamanho_max_anexo_mb", "limite_requisicoes_min"] as const;

export async function lerConfiguracoes(c: Contexto) {
  exigirPerm(c, "admin.estrutura");
  return await comConta(c.contaId, async (tx) => {
    const [cfg] = await tx`
      select dias_encerramento_auto, dias_reabertura, tamanho_max_anexo_mb, limite_requisicoes_min, mensagem_deflexao, url_chamado_modelo, atualizado_em
      from tickets.configuracoes_conta`;
    return cfg ?? null;
  });
}

export async function salvarConfiguracoes(c: Contexto, corpo: Linha) {
  exigirPerm(c, "admin.estrutura");
  const dados: Linha = {};
  for (const campo of CAMPOS_CONFIG) {
    if (corpo[campo] === undefined) continue;
    if (!Number.isInteger(corpo[campo]) || corpo[campo] <= 0) throw invalido(campo, `${campo} precisa ser um inteiro positivo.`);
    dados[campo] = corpo[campo];
  }
  const mensagem = texto(corpo, "mensagem_deflexao", { min: 1, max: 1000 });
  if (mensagem !== undefined) dados.mensagem_deflexao = mensagem;
  // Link do chamado nos e-mails, ex.: https://app.exemplo.com/suporte/chamados/{id}. null remove.
  if (corpo.url_chamado_modelo === null) dados.url_chamado_modelo = null;
  else {
    const url = texto(corpo, "url_chamado_modelo", { max: 500 });
    if (url !== undefined) {
      if (!/^https?:\/\/\S+$/.test(url) || !url.includes("{id}")) {
        throw invalido("url_chamado_modelo", "Use uma URL http(s) com {id} no lugar do id do chamado.");
      }
      dados.url_chamado_modelo = url;
    }
  }
  if (Object.keys(dados).length === 0) throw invalido("corpo", "Nenhum campo de configuração enviado.");

  return await comConta(c.contaId, async (tx) => {
    await tx`insert into tickets.configuracoes_conta (conta_id) values (${c.contaId}) on conflict (conta_id) do nothing`;
    const [cfg] = await tx`
      update tickets.configuracoes_conta set ${tx(dados)} where conta_id = ${c.contaId}
      returning dias_encerramento_auto, dias_reabertura, tamanho_max_anexo_mb, limite_requisicoes_min, mensagem_deflexao, url_chamado_modelo, atualizado_em`;
    return cfg;
  });
}

// ---------------------------------------------------------------- sincronização (token da conta)

function lista(corpo: Linha): Linha[] {
  const itens = Array.isArray(corpo.dados) ? corpo.dados : [corpo];
  if (itens.length === 0 || itens.length > 500) throw invalido("dados", "Envie de 1 a 500 itens.");
  return itens;
}

/** POST /empresas-clientes — cria ou atualiza empresas clientes pelo id_externo. */
export async function sincronizarEmpresas(c: Contexto, corpo: Linha) {
  exigir(c.sistema, "Sincronização só com o token da conta.");
  const itens = lista(corpo).map((i, n) => ({
    id_externo: texto(i, "id_externo", { obrigatorio: true, max: 200 }) ?? `#${n}`,
    nome: texto(i, "nome", { obrigatorio: true, max: 300 })!,
    ativa: i.ativa === undefined ? true : i.ativa === true,
    // Opcional: códigos dos produtos contratados. Enviado, substitui a lista; omitido, mantém.
    produtos: i.produtos as unknown,
  }));
  return await comConta(c.contaId, async (tx) => {
    const dados = [];
    for (const i of itens) {
      const [e] = await tx`
        insert into tickets.empresas_clientes (conta_id, id_externo, nome, ativa)
        values (${c.contaId}, ${i.id_externo}, ${i.nome}, ${i.ativa})
        on conflict (conta_id, id_externo) do update set nome = excluded.nome, ativa = excluded.ativa
        returning id, id_externo, nome, ativa`;
      if (i.produtos !== undefined) await definirProdutosDaEmpresa(tx, c.contaId, e.id, i.produtos);
      const [p] = await tx`
        select coalesce(array_agg(p.id_externo order by p.ordem, p.nome), '{}') as produtos
        from tickets.empresa_produtos ep join tickets.produtos p on p.id = ep.produto_id
        where ep.empresa_cliente_id = ${e.id}`;
      dados.push({ ...e, produtos: p.produtos });
    }
    return { status: 200, corpo: { dados } };
  });
}

/** POST /usuarios — cria ou atualiza usuários pelo id_externo. */
export async function sincronizarUsuarios(c: Contexto, corpo: Linha) {
  exigir(c.sistema, "Sincronização só com o token da conta.");
  const itens = lista(corpo).map((i) => {
    const perfil = i.perfil;
    if (!PERFIS.includes(perfil)) throw invalido("perfil", `perfil precisa ser: ${PERFIS.join(", ")}.`);
    const empresa = texto(i, "empresa_id_externo", { max: 200 });
    if (perfil === "cliente" && !empresa) throw invalido("empresa_id_externo", "Cliente precisa de empresa_id_externo.");
    return {
      id_externo: texto(i, "id_externo", { obrigatorio: true, max: 200 })!,
      nome: texto(i, "nome", { obrigatorio: true, max: 200 })!,
      email: email(i.email),
      perfil,
      empresa: perfil === "cliente" ? empresa! : null,
      ativo: i.ativo === undefined ? true : i.ativo === true,
    };
  });
  return await comConta(c.contaId, async (tx) => {
    const dados = [];
    for (const i of itens) {
      let empresaId: string | null = null;
      if (i.empresa) {
        const [e] = await tx`select id from tickets.empresas_clientes where id_externo = ${i.empresa}`;
        if (!e) throw new ErroApi(400, "empresa_nao_sincronizada", `Empresa ${i.empresa} não sincronizada.`, "empresa_id_externo");
        empresaId = e.id;
      }
      const [u] = await tx`
        insert into tickets.usuarios (conta_id, id_externo, empresa_cliente_id, nome, email, perfil, ativo)
        values (${c.contaId}, ${i.id_externo}, ${empresaId}, ${i.nome}, ${i.email}, ${i.perfil}, ${i.ativo})
        on conflict (conta_id, id_externo) do update set
          empresa_cliente_id = excluded.empresa_cliente_id, nome = excluded.nome, email = excluded.email,
          ativo = excluded.ativo,
          -- Perfil: a origem só diz se é cliente ou do time; dentro do time vale o papel do Ticket.
          perfil = case
            when excluded.perfil = 'cliente' then excluded.perfil
            when tickets.usuarios.perfil = 'cliente' then 'atendente'::tickets.perfil_usuario
            else tickets.usuarios.perfil end,
          papel_id = case when excluded.perfil = 'cliente' then null else tickets.usuarios.papel_id end
        returning id, id_externo, nome, email, perfil, empresa_cliente_id, ativo`;
      // Quem virou cliente sai das filas (não recebe mais chamados nem avisos do time).
      if (u.perfil === "cliente") await tx`delete from tickets.fila_membros where usuario_id = ${u.id}`;
      dados.push(u);
    }
    return { status: 200, corpo: { dados } };
  });
}

/** GET /empresas-clientes — lista para o time (ex.: filtro da fila). */
export async function listarEmpresas(c: Contexto) {
  exigir(ehTime(c));
  return await comConta(c.contaId, async (tx) => ({
    dados: await tx`
      select e.id, e.id_externo, e.nome, e.ativa,
        coalesce((select array_agg(p.id_externo order by p.ordem, p.nome) from tickets.empresa_produtos ep
          join tickets.produtos p on p.id = ep.produto_id where ep.empresa_cliente_id = e.id), '{}') as produtos
      from tickets.empresas_clientes e order by e.nome`,
  }));
}

/** GET /usuarios — lista para o time (ex.: escolher responsável). */
export async function listarUsuarios(c: Contexto, url: URL) {
  exigir(ehTime(c));
  const perfil = url.searchParams.get("perfil");
  if (perfil && !PERFIS.includes(perfil as never)) throw invalido("perfil", "perfil inválido.");
  const { pagina, porPagina, offset } = paginacao(url);
  return await comConta(c.contaId, async (tx) => {
    const dados = await tx`
      select id, id_externo, nome, email, perfil, empresa_cliente_id, ativo, ultimo_acesso_em, count(*) over () as total
      from tickets.usuarios
      where true ${perfil ? tx`and perfil = ${perfil}` : tx``}
      order by nome limit ${porPagina} offset ${offset}`;
    const total = dados.length ? Number(dados[0].total) : 0;
    return { dados: dados.map(({ total: _t, ...u }) => u), pagina, por_pagina: porPagina, total };
  });
}
