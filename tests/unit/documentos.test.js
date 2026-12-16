// Meus documentos: permissões, nomes, árvore (ordem e contagem recursiva) e ciclo. Rodar: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
    acessoDocumentos, arvoreDoModelo, compararPastas, criaCiclo, idsDaSubarvore, listaDeNomes, montarArvore, permissoesParaTela, validarNome,
} from "../../compartilhado/documentos.js";
import { TODAS_PERMISSOES } from "../../compartilhado/permissoes.js";

const EMP = { id: "e1", colaborador_responsavel_id: "u-resp" };
const equipe = (id, papel, permissoes = []) => ({ sistema: false, usuario: { id, perfil: "atendente", papel, permissoes } });
const cliente = (empresaClienteId) => ({ sistema: false, usuario: { id: "c1", perfil: "cliente", papel: null, permissoes: [], empresaClienteId } });

test("chaves de documentos existem no grupo Documentos", () => {
    assert.ok(TODAS_PERMISSOES.includes("documentos.ver"));
    assert.ok(TODAS_PERMISSOES.includes("documentos.gerenciar"));
});

test("token da conta não tem acesso a documentos", () => {
    const a = acessoDocumentos({ sistema: true, usuario: null }, EMP);
    assert.equal(a.ver, false);
    assert.equal(a.enviar, false);
});

test("cliente: só a própria empresa; sem pasta, lixeira nem restaurar", () => {
    const a = acessoDocumentos(cliente("e1"), EMP);
    assert.deepEqual([a.mesmaEmpresa, a.ver, a.enviar, a.organizarDocumentos], [true, true, true, true]);
    assert.deepEqual([a.criarPasta, a.verLixeira, a.restaurar, a.apagarDeVez], [false, false, false, false]);
    const outra = acessoDocumentos(cliente("e2"), EMP);
    assert.equal(outra.mesmaEmpresa, false);
    assert.equal(outra.ver, false);
});

test("Dono gerencia e é o único que apaga de vez", () => {
    const a = acessoDocumentos(equipe("u1", "Dono"), EMP);
    assert.equal(a.gerenciar, true);
    assert.equal(a.apagarDeVez, true);
    const g = acessoDocumentos(equipe("u2", "Gestor", ["documentos.ver", "documentos.gerenciar"]), EMP);
    assert.equal(g.gerenciar, true);
    assert.equal(g.apagarDeVez, false);
});

test("documentos.ver só vê (inclusive a lixeira); gerenciar implica ver", () => {
    const s = acessoDocumentos(equipe("u3", "Supervisor", ["documentos.ver"]), EMP);
    assert.deepEqual([s.ver, s.verLixeira, s.enviar, s.restaurar], [true, true, false, false]);
    const papelPersonalizado = acessoDocumentos(equipe("u4", "Arquivo", ["documentos.gerenciar"]), EMP);
    assert.equal(papelPersonalizado.ver, true);
});

test("colaborador responsável gerencia a empresa dele, sem a chave; nas outras, nada", () => {
    const r = acessoDocumentos(equipe("u-resp", "Atendente"), EMP);
    assert.deepEqual([r.responsavel, r.ver, r.gerenciar, r.verLixeira, r.restaurar, r.apagarDeVez], [true, true, true, true, true, false]);
    const outra = acessoDocumentos(equipe("u-resp", "Atendente"), { id: "e2", colaborador_responsavel_id: null });
    assert.equal(outra.ver, false);
    assert.equal(acessoDocumentos(equipe("u5", "Atendente"), EMP).ver, false);
});

test("permissoesParaTela resume em snake_case", () => {
    const p = permissoesParaTela(acessoDocumentos(cliente("e1"), EMP));
    assert.deepEqual(p, { enviar: true, organizar: true, criar_pasta: false, ver_lixeira: false, restaurar: false, apagar_de_vez: false, responsavel: false });
});

test("validarNome: apara, junta espaços e recusa barras, vazio e tamanho", () => {
    assert.deepEqual(validarNome("  Notas   fiscais "), { ok: true, valor: "Notas fiscais" });
    assert.equal(validarNome("").ok, false);
    assert.equal(validarNome("   ").ok, false);
    assert.equal(validarNome("..").ok, false);
    assert.equal(validarNome("a/b").ok, false);
    assert.equal(validarNome("a\\b").ok, false);
    assert.equal(validarNome("a\u0007b").ok, false);
    assert.equal(validarNome("x".repeat(121)).ok, false);
    assert.equal(validarNome("x".repeat(255), { max: 255 }).ok, true);
    assert.equal(validarNome(42).ok, false);
});

test("ordem: pastas do modelo pela ordem do modelo; extras no fim, por nome", () => {
    const lista = [
        { id: "1", nome: "Zeta extra", ordem_modelo: null },
        { id: "2", nome: "Contratos", ordem_modelo: 2 },
        { id: "3", nome: "Abacate extra", ordem_modelo: null },
        { id: "4", nome: "Notas", ordem_modelo: 1 },
    ];
    assert.deepEqual(lista.sort(compararPastas).map((p) => p.id), ["4", "2", "3", "1"]);
});

test("montarArvore: aninha, ordena e conta arquivos de forma recursiva", () => {
    const pastas = [
        { id: "a", pai_id: null, nome: "Contratos", modelo_id: "m1", ordem_modelo: 1 },
        { id: "b", pai_id: "a", nome: "Assinados", modelo_id: "m2", ordem_modelo: 1 },
        { id: "c", pai_id: "a", nome: "Extra", modelo_id: null, ordem_modelo: null },
        { id: "d", pai_id: null, nome: "Avulsa", modelo_id: null, ordem_modelo: null },
    ];
    const docs = [
        { id: "x", pasta_id: "a", nome: "b.pdf", criado_em: "2026-12-01T10:00:00.000Z" },
        { id: "y", pasta_id: "b", nome: "a.pdf", criado_em: "2026-12-10T10:00:00.000Z" },
        { id: "z", pasta_id: "c", nome: "c.pdf", criado_em: new Date("2026-12-05T10:00:00.000Z") },
    ];
    const arvore = montarArvore(pastas, docs);
    assert.deepEqual(arvore.map((p) => p.id), ["a", "d"]);
    const contratos = arvore[0];
    assert.equal(contratos.do_modelo, true);
    assert.equal(contratos.arquivos, 3);
    assert.equal(contratos.ultimo_envio_em, "2026-12-10T10:00:00.000Z");
    assert.deepEqual(contratos.subpastas.map((p) => p.id), ["b", "c"]);
    assert.equal(contratos.subpastas[0].arquivos, 1);
    assert.equal(arvore[1].arquivos, 0);
    assert.equal(arvore[1].ultimo_envio_em, null);
    assert.equal(arvore[1].do_modelo, false);
    assert.equal("ordem_modelo" in contratos, false);
});

test("montarArvore: pasta com pai fora da lista sobe para a raiz", () => {
    const arvore = montarArvore([{ id: "b", pai_id: "sumiu", nome: "Solta", modelo_id: null }]);
    assert.deepEqual(arvore.map((p) => p.id), ["b"]);
});

test("ciclo: mover para dentro de si ou de uma descendente é recusado", () => {
    const pastas = [
        { id: "a", pai_id: null }, { id: "b", pai_id: "a" }, { id: "c", pai_id: "b" }, { id: "d", pai_id: null },
    ];
    assert.deepEqual([...idsDaSubarvore(pastas, "a")].sort(), ["a", "b", "c"]);
    assert.equal(criaCiclo(pastas, "a", "c"), true);
    assert.equal(criaCiclo(pastas, "a", "a"), true);
    assert.equal(criaCiclo(pastas, "a", "d"), false);
    assert.equal(criaCiclo(pastas, "c", "a"), false);
    assert.equal(criaCiclo(pastas, "a", null), false);
});

test("arvoreDoModelo aninha por ordem e, no empate, por nome", () => {
    const arvore = arvoreDoModelo([
        { id: "1", pai_id: null, nome: "Notas", ordem: 2 },
        { id: "2", pai_id: null, nome: "Contratos", ordem: 1 },
        { id: "3", pai_id: "2", nome: "Pendentes", ordem: 1 },
        { id: "4", pai_id: "2", nome: "Assinados", ordem: 1 },
    ]);
    assert.deepEqual(arvore.map((p) => p.id), ["2", "1"]);
    assert.deepEqual(arvore[0].subpastas.map((p) => p.nome), ["Assinados", "Pendentes"]);
});

test("listaDeNomes corta a lista longa", () => {
    assert.equal(listaDeNomes(["A", "B", "A"]), "A, B");
    assert.equal(listaDeNomes(["A", "B", "C", "D", "E", "F", "G"], 5), "A, B, C, D, E e mais 2");
});
