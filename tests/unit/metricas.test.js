// Definições dos indicadores (compartilhado/metricas.js), com dados montados à mão.
// Rodar: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../../compartilhado/metricas.js";

const AGORA = Date.parse("2026-12-01T15:00:00Z");
const h = (horasAtras) => new Date(AGORA - horasAtras * 3600_000).toISOString();

function ticket(p) {
    return {
        id: crypto.randomUUID(), numero: 1, assunto: "Teste", status: "novo", prioridade: "normal", nivel: "N1",
        fila_id: "f1", categoria_id: "c1", empresa_cliente_id: "e1", aberto_por_id: "cli", responsavel_id: "ate",
        criado_em: h(10), primeira_resposta_em: null, resolvido_em: null, sla_vencido: false, sla_vence_em: null, reaberto_qtd: 0,
        respostas_time: 0, escalado: false, ...p,
    };
}

function base(d) {
    return {
        agora: AGORA, offsetMs: -3 * 3600_000,
        d: {
            tickets: [], escalacoes: [], usuarios: [{ id: "ate", nome: "Ana", perfil: "atendente", ativo: true, empresa_cliente_id: null, status: "online" }],
            empresas: [{ id: "e1", nome: "Empresa 1" }], categorias: [{ id: "c1", nome: "Acesso" }], filas: [{ id: "f1", nome: "Básico" }],
            chats: [], avaliacoes: [], pausas: [], logAcessos: [], emailsRecebidos: [], botResolvidos: [], ...d,
        },
    };
}

const valor = (ks, chave) => ks.find((k) => k.chave === chave).valor;

test("SLA, TMR, TMPR, FCR, reabertura e escalação", () => {
    const b = base({
        tickets: [
            // resolvido no prazo, 1 resposta, sem reabertura → FCR
            ticket({ status: "resolvido", criado_em: h(10), primeira_resposta_em: h(9.5), resolvido_em: h(6), respostas_time: 1 }),
            // resolvido com prazo vencido, reaberto
            ticket({ status: "resolvido", criado_em: h(30), primeira_resposta_em: h(29), resolvido_em: h(2), sla_vencido: true, reaberto_qtd: 1, respostas_time: 3, escalado: true }),
            // aberto (backlog)
            ticket({ status: "em_atendimento", criado_em: h(5) }),
        ],
    });
    const k = M.kpis(b, { dias: 7 });
    assert.equal(valor(k, "criados"), 3);
    assert.equal(valor(k, "resolvidos"), 2);
    assert.equal(valor(k, "backlog"), 1);
    assert.equal(valor(k, "sla"), 50);
    assert.equal(valor(k, "tmr"), 16); // (4h + 28h) / 2
    assert.equal(valor(k, "tmpr"), 45); // (30 + 60 min) / 2
    assert.equal(valor(k, "fcr"), 50);
    assert.equal(valor(k, "reabertura"), 50);
    assert.equal(valor(k, "escalacao"), 33.3);
    assert.equal(k.length, 16);
});

test("CSAT, nota média e NPS", () => {
    const av = (nota, nps) => ({ origem: "chamado", numero: 1, cliente_nome: "C", empresa: "Empresa 1", atendente_id: "ate", atendente_nome: "Ana", fila_nome: "Básico", nota, nps, comentario: null, criado_em: h(3) });
    const k = M.kpis(base({ avaliacoes: [av(5, 10), av(4, 9), av(2, 3), av(3, null)] }), { dias: 7 });
    assert.equal(valor(k, "csat"), 50);
    assert.equal(valor(k, "nota"), 3.5);
    assert.equal(valor(k, "nps"), 33.3); // (2 promotores − 1 detrator) / 3
});

test("chat: TME, TMA, abandono e autoatendimento", () => {
    const chat = (p) => ({ id: crypto.randomUUID(), numero: 1, cliente_id: "cli", fila_id: "f1", atendente_id: "ate", status: "encerrado", entrou_fila_em: h(5), atendido_em: null, encerrado_em: null, nota: null, ...p });
    const k = M.kpis(base({
        chats: [
            chat({ entrou_fila_em: h(5), atendido_em: h(4.9), encerrado_em: h(4.5) }), // espera 6 min, conversa 24 min
            chat({ status: "abandonado", entrou_fila_em: h(3), atendente_id: null }),
        ],
        botResolvidos: [{ em: h(1) }, { em: h(2) }],
    }), { dias: 7 });
    assert.equal(valor(k, "tme"), 6);
    assert.equal(valor(k, "tma"), 24);
    assert.equal(valor(k, "abandono"), 50);
    assert.equal(valor(k, "deflexao"), 50); // 2 do bot / (2 + 2 chats + 0 chamados)
});

test("período anterior entra em `anterior`", () => {
    const k = M.kpis(base({ tickets: [ticket({ criado_em: h(24 * 10) }), ticket({ criado_em: h(24 * 9) }), ticket({ criado_em: h(2) })] }), { dias: 7 });
    const criados = k.find((x) => x.chave === "criados");
    assert.equal(criados.valor, 1);
    assert.equal(criados.anterior, 2);
});

test("série diária usa o dia no fuso da conta", () => {
    // 02:00 UTC de 1/12 = 23:00 de 30/11 em São Paulo.
    const b = base({ tickets: [ticket({ criado_em: "2026-12-01T02:00:00Z" })] });
    const g = M.serieDiaria(b, { dias: 2 });
    assert.deepEqual(g.categorias, ["30/11", "01/12"]);
    assert.deepEqual(g.series[0].valores, [1, 0]);
});

test("todos os relatórios do catálogo respondem", () => {
    const b = base({ tickets: [ticket({ status: "resolvido", resolvido_em: h(1) })] });
    for (const item of M.CATALOGO) {
        const r = M.relatorio(b, item.id, { dias: 30 });
        assert.ok(r, item.id);
        assert.equal(r.id, item.id);
        assert.equal(r.grafico === null, !item.grafico, `${item.id}: gráfico`);
    }
    assert.equal(M.relatorio(b, "nao-existe", { dias: 30 }), null);
});

test("relatório personalizado: validação e agrupamento", () => {
    assert.match(M.validarPersonalizado({ fonte: "x" }), /Fonte/);
    assert.match(M.validarPersonalizado({ fonte: "chats", agrupar_por: "empresa", metrica: "quantidade", periodo_dias: 7 }), /Agrupamento/);
    assert.match(M.validarPersonalizado({ fonte: "chamados", agrupar_por: "empresa", metrica: "quantidade", periodo_dias: 91 }), /período/);
    assert.equal(M.validarPersonalizado({ fonte: "chamados", agrupar_por: "empresa", metrica: "quantidade", periodo_dias: 30 }), null);
    const r = M.relatorioPersonalizado(base({ tickets: [ticket({}), ticket({})] }), { nome: "X", fonte: "chamados", agrupar_por: "empresa", metrica: "quantidade", periodo_dias: 30 });
    assert.deepEqual(r.linhas, [{ grupo: "Empresa 1", valor: 2 }]);
});

test("relatório personalizado: grupo sem dados para a métrica fica vazio, não com a quantidade", () => {
    // 3 chamados abertos e nenhum resolvido: não existe TMR, e não "TMR 3 h".
    const r = M.relatorioPersonalizado(base({ tickets: [ticket({}), ticket({}), ticket({})] }), { nome: "X", fonte: "chamados", agrupar_por: "empresa", metrica: "tmr_horas", periodo_dias: 30 });
    assert.deepEqual(r.linhas, [{ grupo: "Empresa 1", valor: null }]);
});

test("fuso e CSV", () => {
    assert.equal(M.offsetDoFuso("America/Sao_Paulo", AGORA), -3 * 3600_000);
    assert.equal(M.offsetDoFuso("UTC", AGORA), 0);
    const c = M.csv([{ a: "=SOMA(1;2)", b: 'diz "oi"' }, { a: "+55 11", b: "ok" }]);
    assert.equal(c, `a;b\n"'=SOMA(1;2)";"diz ""oi"""\n'+55 11;ok`);
    assert.equal(M.csv([]), "");
});

test("prazo: separa o cumprido no original, o cumprido após prorrogação e o vencido", () => {
    const res = (p) => ticket({ status: "resolvido", criado_em: h(40), resolvido_em: h(5), ...p });
    const ts = [
        res({}),
        res({ sla_vence_original_em: h(2) }), // prorrogado, mas resolvido antes do prazo original
        res({ sla_vence_original_em: h(10) }),
        res({ sla_vence_original_em: h(10), sla_vencido: true }),
        res({ sla_vencido: true }),
    ];
    assert.deepEqual(ts.map(M.situacaoPrazo), ["original", "original", "prorrogado", "vencido", "vencido"]);
    assert.equal(M.situacaoPrazo(ticket({})), null);
    const b = base({ tickets: ts, prorrogacoes: [{ autor_id: "ate", criado_em: h(20) }, { autor_id: "ate", criado_em: h(21) }, { autor_id: null, criado_em: h(20) }] });
    const r = M.relatorio(b, "sla-atendentes", M.validarFiltros?.({ dias: 7 }) ?? { dias: 7 });
    assert.deepEqual(r.colunas.map((c) => c.chave), ["grupo", "prazo_original", "prazo_prorrogado", "vencidos", "prorrogacoes", "sla"]);
    const { prazo_original, prazo_prorrogado, vencidos, prorrogacoes, sla } = r.linhas[0];
    assert.deepEqual({ prazo_original, prazo_prorrogado, vencidos, prorrogacoes, sla }, { prazo_original: 2, prazo_prorrogado: 1, vencidos: 2, prorrogacoes: 2, sla: 60 });
});
